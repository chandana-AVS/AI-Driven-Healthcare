"""Medication reminders: daily dose plan, dose marking, adherence, and the missed-dose sweep.

Times are local wall-clock times ("08:00"). The local clock is UTC + LOCAL_UTC_OFFSET_MINUTES (IST by default).
A dose with no log entry is UPCOMING before its time, DUE for MISSED_DOSE_GRACE_MINUTES after it, then MISSED.
The sweep writes MISSED to the log, tells the patient in the app and SMSes caregivers once per dose time.
"""
import logging
import threading
import uuid
from collections import defaultdict
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta, timezone

from fastapi import HTTPException, status
from sqlalchemy import or_
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.config import settings
from app.models import Caregiver, DoseLog, MedicationSchedule, PatientProfile, User
from app.models.enums import DoseStatus
from app.models.mixins import utcnow
from app.schemas.care import (
    Adherence, AdherenceDay, AdherenceOut, DoseOut, MedicationCreate, MedicationOut, MedicationUpdate, TodayOut,
)
from app.services import notification_service

logger = logging.getLogger("reminders")
_sweep_lock = threading.Lock()
CAREGIVER_ALERT_WINDOW = timedelta(hours=6)  # after downtime, do not SMS about doses missed long ago


# ----------------------------------------------------------------------------- local clock
def _offset() -> timedelta:
    return timedelta(minutes=settings.LOCAL_UTC_OFFSET_MINUTES)


def local_now() -> datetime:
    """Current local time as a naive datetime (patched in tests)."""
    return (datetime.now(timezone.utc) + _offset()).replace(tzinfo=None)


def to_local(value: datetime) -> datetime:
    if value.tzinfo is None:  # SQLite returns naive datetimes; they are stored in UTC
        value = value.replace(tzinfo=timezone.utc)
    return (value.astimezone(timezone.utc) + _offset()).replace(tzinfo=None)


def _at(day: date, hhmm: str) -> datetime:
    h, m = hhmm.split(":")
    return datetime.combine(day, time(int(h), int(m)))


# ----------------------------------------------------------------------------- schedules
def _get_schedule(db: Session, patient: PatientProfile, schedule_id: uuid.UUID) -> MedicationSchedule:
    item = db.get(MedicationSchedule, schedule_id)
    if item is None or item.patient_id != patient.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Medicine not found")
    return item


def list_schedules(db: Session, patient: PatientProfile) -> list[MedicationSchedule]:
    return (db.query(MedicationSchedule).filter(MedicationSchedule.patient_id == patient.id)
            .order_by(MedicationSchedule.is_active.desc(), MedicationSchedule.created_at.desc()).all())


def _new_schedule(patient: PatientProfile, user: User, data: MedicationCreate) -> MedicationSchedule:
    start = data.start_date or local_now().date()
    end = data.end_date
    if data.duration_days and not end:
        end = start + timedelta(days=data.duration_days - 1)
    return MedicationSchedule(
        patient_id=patient.id, created_by=user.id, source_document_id=data.source_document_id,
        name=data.name, dosage=data.dosage, form=data.form.value, food=data.food, instructions=data.instructions,
        times=",".join(data.times), as_needed=data.as_needed, start_date=start, end_date=end,
        notify_caregivers=data.notify_caregivers, tracking_from=utcnow(),
    )


def create_schedules(db: Session, patient: PatientProfile, user: User, items: list[MedicationCreate]) -> list[MedicationSchedule]:
    rows = [_new_schedule(patient, user, data) for data in items]
    db.add_all(rows)
    db.commit()
    for row in rows:
        db.refresh(row)
    return rows


def update_schedule(db: Session, patient: PatientProfile, schedule_id: uuid.UUID, data: MedicationUpdate) -> MedicationSchedule:
    item = _get_schedule(db, patient, schedule_id)
    changes = data.model_dump(exclude_unset=True)
    if "times" in changes:
        changes["times"] = ",".join(changes["times"])
    if "form" in changes and changes["form"] is not None:
        changes["form"] = changes["form"].value
    retrack = any(k in changes and changes[k] != getattr(item, k) for k in ("times", "as_needed", "start_date")) or (
        changes.get("is_active") is True and not item.is_active)
    for field, value in changes.items():
        if value is None and field in ("name", "dosage", "form", "food", "times", "as_needed", "start_date",
                                       "is_active", "notify_caregivers"):
            continue
        setattr(item, field, value)
    if item.as_needed:
        item.times = ""
    elif not item.time_list:
        raise HTTPException(status_code=422, detail="Choose at least one time, or mark the medicine as 'only when needed'")
    if item.end_date and item.end_date < item.start_date:
        raise HTTPException(status_code=422, detail="The end date cannot be before the start date")
    if retrack:
        item.tracking_from = utcnow()
    db.commit()
    db.refresh(item)
    return item


def delete_schedule(db: Session, patient: PatientProfile, schedule_id: uuid.UUID) -> None:
    db.delete(_get_schedule(db, patient, schedule_id))
    db.commit()


# ----------------------------------------------------------------------------- daily plan
def _runs_on(item: MedicationSchedule, day: date) -> bool:
    return (item.is_active and not item.as_needed and item.start_date <= day
            and (item.end_date is None or item.end_date >= day))


@dataclass
class Slot:
    schedule: MedicationSchedule
    day: date
    hhmm: str
    status: str
    log: DoseLog | None


def _slots(items: list[MedicationSchedule], day: date, now: datetime, logs: dict) -> list[Slot]:
    """Every dose of `day` that counts, with its status. `logs` maps (schedule_id, date, "HH:MM") -> DoseLog."""
    grace = timedelta(minutes=settings.MISSED_DOSE_GRACE_MINUTES)
    out = []
    for item in items:
        if not _runs_on(item, day):
            continue
        tracked_from = to_local(item.tracking_from)
        for hhmm in item.time_list:
            due = _at(day, hhmm)
            log = logs.get((item.id, day, hhmm))
            if log is None and due + grace <= tracked_from:
                continue  # was already overdue when the medicine was added or its times changed
            if log is not None:
                state = log.status
            elif now >= due + grace:
                state = DoseStatus.MISSED.value
            elif now >= due:
                state = DoseStatus.DUE.value
            else:
                state = DoseStatus.UPCOMING.value
            out.append(Slot(item, day, hhmm, state, log))
    out.sort(key=lambda s: (s.hhmm, s.schedule.name.lower()))
    return out


def _logs_between(db: Session, patient_ids, first: date, last: date) -> dict:
    rows = db.query(DoseLog).filter(DoseLog.patient_id.in_(list(patient_ids)), DoseLog.dose_date >= first,
                                    DoseLog.dose_date <= last).all()
    return {(r.schedule_id, r.dose_date, r.dose_time): r for r in rows}


def _active(db: Session, patient_id: uuid.UUID) -> list[MedicationSchedule]:
    return db.query(MedicationSchedule).filter(MedicationSchedule.patient_id == patient_id,
                                               MedicationSchedule.is_active.is_(True)).all()


def today(db: Session, patient: PatientProfile, day: date | None = None) -> TodayOut:
    now = local_now()
    day = day or now.date()
    items = _active(db, patient.id)
    slots = _slots(items, day, now, _logs_between(db, [patient.id], day, day))
    counts = defaultdict(int)
    for s in slots:
        counts[s.status] += 1
    as_needed = [i for i in items if i.as_needed and i.start_date <= day and (i.end_date is None or i.end_date >= day)]
    return TodayOut(
        date=day, now=now.strftime("%H:%M"),
        doses=[DoseOut(schedule_id=s.schedule.id, name=s.schedule.name, dosage=s.schedule.dosage, form=s.schedule.form,
                       food=s.schedule.food, instructions=s.schedule.instructions, dose_date=s.day, dose_time=s.hhmm,
                       status=s.status, recorded_at=s.log.recorded_at if s.log else None) for s in slots],
        as_needed=[MedicationOut.model_validate(i) for i in as_needed],
        adherence=Adherence(taken=counts["TAKEN"], skipped=counts["SKIPPED"], missed=counts["MISSED"],
                            remaining=counts["DUE"] + counts["UPCOMING"]),
    )


def adherence(db: Session, patient: PatientProfile, days: int = 7) -> AdherenceOut:
    now = local_now()
    first = now.date() - timedelta(days=days - 1)
    items = db.query(MedicationSchedule).filter(MedicationSchedule.patient_id == patient.id).all()
    logs = _logs_between(db, [patient.id], first, now.date())
    out, done, taken_total = [], 0, 0
    for offset in range(days):
        day = first + timedelta(days=offset)
        slots = [s for s in _slots(items, day, now, logs)]
        c = defaultdict(int)
        for s in slots:
            c[s.status] += 1
        out.append(AdherenceDay(date=day, scheduled=len(slots), taken=c["TAKEN"], skipped=c["SKIPPED"], missed=c["MISSED"]))
        done += c["TAKEN"] + c["SKIPPED"] + c["MISSED"]
        taken_total += c["TAKEN"]
    return AdherenceOut(days=out, percent=round(100 * taken_total / done) if done else None)


def mark_dose(db: Session, patient: PatientProfile, user: User, schedule_id: uuid.UUID,
              dose_date: date, dose_time: str, new_status: str) -> DoseLog:
    item = _get_schedule(db, patient, schedule_id)
    now = local_now()
    if dose_date > now.date() or dose_date < now.date() - timedelta(days=7):
        raise HTTPException(status_code=422, detail="You can only mark doses from the last 7 days")
    if not item.as_needed and dose_time not in item.time_list:
        raise HTTPException(status_code=422, detail="This medicine is not scheduled at that time")
    log = db.query(DoseLog).filter(DoseLog.schedule_id == item.id, DoseLog.dose_date == dose_date,
                                   DoseLog.dose_time == dose_time).first()
    if log is None:
        log = DoseLog(schedule_id=item.id, patient_id=patient.id, dose_date=dose_date, dose_time=dose_time,
                      status=new_status, recorded_by=user.id)
        db.add(log)
    else:  # e.g. a MISSED dose taken late
        log.status, log.recorded_by, log.recorded_at = new_status, user.id, utcnow()
    db.commit()
    db.refresh(log)
    return log


def undo_dose(db: Session, patient: PatientProfile, schedule_id: uuid.UUID, dose_date: date, dose_time: str) -> None:
    item = _get_schedule(db, patient, schedule_id)
    log = db.query(DoseLog).filter(DoseLog.schedule_id == item.id, DoseLog.dose_date == dose_date,
                                   DoseLog.dose_time == dose_time).first()
    if log is not None and log.status != DoseStatus.MISSED.value:
        db.delete(log)
        db.commit()


# ----------------------------------------------------------------------------- missed-dose sweep
def sweep(db: Session, patient_id: uuid.UUID | None = None) -> int:
    """Record newly missed doses and send the alerts. Safe to run often and from several processes. Returns the count."""
    with _sweep_lock:
        now = local_now()
        first = now.date() - timedelta(days=1)
        q = db.query(MedicationSchedule).filter(MedicationSchedule.is_active.is_(True),
                                                MedicationSchedule.as_needed.is_(False),
                                                MedicationSchedule.start_date <= now.date(),
                                                or_(MedicationSchedule.end_date.is_(None), MedicationSchedule.end_date >= first))
        if patient_id:
            q = q.filter(MedicationSchedule.patient_id == patient_id)
        items = q.all()
        if not items:
            return 0
        by_patient: dict[uuid.UUID, list[MedicationSchedule]] = defaultdict(list)
        for item in items:
            by_patient[item.patient_id].append(item)
        logs = _logs_between(db, by_patient.keys(), first, now.date())

        total = 0
        for pid, schedules in by_patient.items():
            groups: dict[tuple[date, str], list[Slot]] = defaultdict(list)
            for day in (first, now.date()):
                for slot in _slots(schedules, day, now, logs):
                    if slot.status == DoseStatus.MISSED.value and slot.log is None:
                        groups[(day, slot.hhmm)].append(slot)
            for (day, hhmm), slots in sorted(groups.items()):
                total += _record_missed(db, pid, day, hhmm, slots, now)
        return total


def _record_missed(db: Session, patient_id: uuid.UUID, day: date, hhmm: str, slots: list[Slot], now: datetime) -> int:
    rows = [DoseLog(schedule_id=s.schedule.id, patient_id=patient_id, dose_date=day, dose_time=hhmm,
                    status=DoseStatus.MISSED.value) for s in slots]
    db.add_all(rows)
    try:
        db.commit()
    except IntegrityError:  # another process recorded (and alerted) this dose first
        db.rollback()
        return 0

    patient = db.get(PatientProfile, patient_id)
    names = ", ".join(s.schedule.name for s in slots)
    alerted: list[str] = []
    recent = now - _at(day, hhmm) <= CAREGIVER_ALERT_WINDOW
    if recent and any(s.schedule.notify_caregivers for s in slots):
        caregivers = db.query(Caregiver).filter(Caregiver.patient_id == patient_id,
                                                Caregiver.notify_missed_doses.is_(True)).all()
        for cg in caregivers:
            body = notification_service.missed_dose_sms(cg.language_code, patient.user.full_name, names, hhmm)
            if notification_service.try_send_sms(cg.phone, body):
                alerted.append(cg.name)
        if alerted:
            for row in rows:
                row.caregivers_notified = True
    notification_service.notify(db, patient.user_id, "MISSED_DOSE",
                                {"medicines": names, "time": hhmm, "date": day.isoformat(), "caregivers": alerted},
                                link="/medications")
    db.commit()
    logger.info("missed dose recorded patient=%s time=%s %s count=%d caregivers_alerted=%d",
                patient_id, day, hhmm, len(rows), len(alerted))
    return len(rows)


def start_background_sweeper() -> threading.Event | None:
    """Run `sweep` every REMINDER_SWEEP_SECONDS in a daemon thread. Returns the event that stops it."""
    if settings.REMINDER_SWEEP_SECONDS <= 0:
        return None
    from app.database import SessionLocal

    stop = threading.Event()

    def loop():
        while not stop.wait(settings.REMINDER_SWEEP_SECONDS):
            try:
                with SessionLocal() as db:
                    sweep(db)
            except Exception:  # noqa: BLE001 - keep the loop alive (e.g. database briefly down)
                logger.exception("Reminder sweep failed")

    threading.Thread(target=loop, name="reminder-sweeper", daemon=True).start()
    logger.info("Medication reminder sweep every %ss", settings.REMINDER_SWEEP_SECONDS)
    return stop
