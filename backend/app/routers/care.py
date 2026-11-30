"""Milestone 3: medication reminders, caregivers, emergency alerts and in-app notifications."""
import uuid
from datetime import date, timedelta
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from sqlalchemy.orm import Session

from app.config import settings
from app.database import get_db
from app.dependencies import get_current_patient, get_current_user
from app.models import AuditLog, Caregiver, PatientProfile, User
from app.models.mixins import utcnow
from app.schemas.care import (
    AdherenceOut, AlertRecipient, CaregiverCreate, CaregiverOut, CaregiverUpdate, DoseMark, EmergencyAlertOut,
    EmergencyAlertRequest, EmergencyContacts, MedicationBulkCreate, MedicationCreate, MedicationOut, MedicationUpdate,
    NotificationList, NotificationOut, TodayOut,
)
from app.services import access_service, medication_service, notification_service
from app.services.audit_service import log_event

router = APIRouter(tags=["Medication & Care"])


# ----------------------------------------------------------------------------- medicines
@router.get("/patients/me/medications", response_model=list[MedicationOut])
def list_my_medications(patient: PatientProfile = Depends(get_current_patient), db: Session = Depends(get_db)):
    return medication_service.list_schedules(db, patient)


@router.post("/patients/me/medications", response_model=MedicationOut, status_code=status.HTTP_201_CREATED)
def add_medication(data: MedicationCreate, request: Request, patient: PatientProfile = Depends(get_current_patient),
                   db: Session = Depends(get_db)):
    [item] = medication_service.create_schedules(db, patient, patient.user, [data])
    log_event(db, action="MEDICATION_CREATE", resource_type="MEDICATION", actor=patient.user, resource_id=item.id,
              patient_id=patient.id, request=request)
    return item


@router.post("/patients/me/medications/bulk", response_model=list[MedicationOut], status_code=status.HTTP_201_CREATED)
def add_medications(data: MedicationBulkCreate, request: Request, patient: PatientProfile = Depends(get_current_patient),
                    db: Session = Depends(get_db)):
    """Add several medicines at once, e.g. every medicine the AI found in a prescription."""
    items = medication_service.create_schedules(db, patient, patient.user, data.items)
    log_event(db, action="MEDICATION_CREATE", resource_type="MEDICATION", actor=patient.user, patient_id=patient.id,
              request=request, details=f"bulk={len(items)}")
    return items


@router.patch("/patients/me/medications/{schedule_id}", response_model=MedicationOut)
def update_medication(schedule_id: uuid.UUID, data: MedicationUpdate, request: Request,
                      patient: PatientProfile = Depends(get_current_patient), db: Session = Depends(get_db)):
    item = medication_service.update_schedule(db, patient, schedule_id, data)
    log_event(db, action="MEDICATION_UPDATE", resource_type="MEDICATION", actor=patient.user, resource_id=item.id,
              patient_id=patient.id, request=request)
    return item


@router.delete("/patients/me/medications/{schedule_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_medication(schedule_id: uuid.UUID, request: Request, patient: PatientProfile = Depends(get_current_patient),
                      db: Session = Depends(get_db)):
    medication_service.delete_schedule(db, patient, schedule_id)
    log_event(db, action="MEDICATION_DELETE", resource_type="MEDICATION", actor=patient.user, resource_id=schedule_id,
              patient_id=patient.id, request=request)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/patients/me/medications/today", response_model=TodayOut)
def my_doses_today(day: Optional[date] = Query(None, alias="date"), patient: PatientProfile = Depends(get_current_patient),
                   db: Session = Depends(get_db)):
    """Today's doses with status (TAKEN / SKIPPED / MISSED / DUE / UPCOMING). The app polls this for reminders."""
    medication_service.sweep(db, patient_id=patient.id)  # missed-dose alerts even if the background sweep is off
    return medication_service.today(db, patient, day)


@router.get("/patients/me/medications/adherence", response_model=AdherenceOut)
def my_adherence(days: int = Query(7, ge=1, le=60), patient: PatientProfile = Depends(get_current_patient),
                 db: Session = Depends(get_db)):
    return medication_service.adherence(db, patient, days)


@router.post("/patients/me/medications/{schedule_id}/doses", response_model=TodayOut)
def mark_dose(schedule_id: uuid.UUID, data: DoseMark, patient: PatientProfile = Depends(get_current_patient),
              db: Session = Depends(get_db)):
    """Mark one dose as TAKEN or SKIPPED (also a missed dose taken late). Returns the updated day."""
    medication_service.mark_dose(db, patient, patient.user, schedule_id, data.dose_date, data.dose_time, data.status)
    return medication_service.today(db, patient, data.dose_date)


@router.delete("/patients/me/medications/{schedule_id}/doses", response_model=TodayOut)
def undo_dose(schedule_id: uuid.UUID, dose_date: date = Query(...), dose_time: str = Query(..., pattern=r"^\d\d:\d\d$"),
              patient: PatientProfile = Depends(get_current_patient), db: Session = Depends(get_db)):
    medication_service.undo_dose(db, patient, schedule_id, dose_date, dose_time)
    return medication_service.today(db, patient, dose_date)


# Healthcare workers with an active grant can follow a patient's adherence (read-only).
@router.get("/patients/{patient_id}/medications/today", response_model=TodayOut)
def patient_doses_today(patient_id: uuid.UUID, request: Request, user: User = Depends(get_current_user),
                        db: Session = Depends(get_db)):
    patient = access_service.authorize_patient_access(db, user, patient_id)
    log_event(db, action="MEDICATION_VIEW", resource_type="MEDICATION", actor=user, patient_id=patient.id, request=request)
    return medication_service.today(db, patient)


@router.get("/patients/{patient_id}/medications/adherence", response_model=AdherenceOut)
def patient_adherence(patient_id: uuid.UUID, days: int = Query(7, ge=1, le=60), user: User = Depends(get_current_user),
                      db: Session = Depends(get_db)):
    patient = access_service.authorize_patient_access(db, user, patient_id)
    return medication_service.adherence(db, patient, days)


# ----------------------------------------------------------------------------- caregivers
def _caregiver(db: Session, patient: PatientProfile, caregiver_id: uuid.UUID) -> Caregiver:
    item = db.get(Caregiver, caregiver_id)
    if item is None or item.patient_id != patient.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Caregiver not found")
    return item


@router.get("/patients/me/caregivers", response_model=list[CaregiverOut])
def list_caregivers(patient: PatientProfile = Depends(get_current_patient), db: Session = Depends(get_db)):
    return db.query(Caregiver).filter(Caregiver.patient_id == patient.id).order_by(Caregiver.created_at).all()


@router.post("/patients/me/caregivers", response_model=CaregiverOut, status_code=status.HTTP_201_CREATED)
def add_caregiver(data: CaregiverCreate, request: Request, patient: PatientProfile = Depends(get_current_patient),
                  db: Session = Depends(get_db)):
    if db.query(Caregiver).filter(Caregiver.patient_id == patient.id).count() >= 10:
        raise HTTPException(status_code=422, detail="You can add up to 10 caregivers")
    item = Caregiver(patient_id=patient.id, **data.model_dump())
    db.add(item)
    db.commit()
    db.refresh(item)
    log_event(db, action="CAREGIVER_CREATE", resource_type="CAREGIVER", actor=patient.user, resource_id=item.id,
              patient_id=patient.id, request=request)
    return item


@router.patch("/patients/me/caregivers/{caregiver_id}", response_model=CaregiverOut)
def update_caregiver(caregiver_id: uuid.UUID, data: CaregiverUpdate, patient: PatientProfile = Depends(get_current_patient),
                     db: Session = Depends(get_db)):
    item = _caregiver(db, patient, caregiver_id)
    for field, value in data.model_dump(exclude_unset=True).items():
        if value is not None or field == "relation":
            setattr(item, field, value)
    db.commit()
    db.refresh(item)
    return item


@router.delete("/patients/me/caregivers/{caregiver_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_caregiver(caregiver_id: uuid.UUID, request: Request, patient: PatientProfile = Depends(get_current_patient),
                     db: Session = Depends(get_db)):
    db.delete(_caregiver(db, patient, caregiver_id))
    db.commit()
    log_event(db, action="CAREGIVER_DELETE", resource_type="CAREGIVER", actor=patient.user, resource_id=caregiver_id,
              patient_id=patient.id, request=request)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ----------------------------------------------------------------------------- emergency
@router.get("/patients/me/emergency-contacts", response_model=EmergencyContacts)
def emergency_contacts(patient: PatientProfile = Depends(get_current_patient), db: Session = Depends(get_db)):
    caregivers = db.query(Caregiver).filter(Caregiver.patient_id == patient.id).order_by(Caregiver.created_at).all()
    return EmergencyContacts(emergency_contact_name=patient.emergency_contact_name,
                             emergency_contact_phone=patient.emergency_contact_phone,
                             caregivers=[CaregiverOut.model_validate(c) for c in caregivers])


@router.post("/patients/me/emergency/alert", response_model=EmergencyAlertOut)
def emergency_alert(data: EmergencyAlertRequest, request: Request, patient: PatientProfile = Depends(get_current_patient),
                    db: Session = Depends(get_db)):
    """Send an SMS with the patient's location to their caregivers and emergency contact."""
    user = patient.user
    recent = (db.query(AuditLog).filter(AuditLog.actor_id == user.id, AuditLog.action == "EMERGENCY_ALERT",
                                        AuditLog.created_at >= utcnow() - timedelta(hours=1)).count())
    if recent >= settings.EMERGENCY_ALERTS_PER_HOUR:
        raise HTTPException(status_code=429, detail="Alerts were already sent several times in the last hour. Please call 108 or your family directly.")

    link = (f"https://maps.google.com/?q={data.latitude:.5f},{data.longitude:.5f}"
            if data.latitude is not None and data.longitude is not None else None)
    targets: list[tuple[str, str, str]] = [
        (c.name, c.phone, c.language_code)
        for c in db.query(Caregiver).filter(Caregiver.patient_id == patient.id, Caregiver.notify_emergency.is_(True))
    ]
    if patient.emergency_contact_phone and patient.emergency_contact_phone not in {p for _, p, _ in targets}:
        targets.append((patient.emergency_contact_name or "Emergency contact", patient.emergency_contact_phone,
                        user.preferred_language))
    if not targets:
        raise HTTPException(status_code=422, detail="Add a caregiver or an emergency contact first, then try again.")

    recipients = []
    for name, phone, lang in targets:
        sent = notification_service.try_send_sms(phone, notification_service.emergency_sms(lang, user.full_name, link))
        recipients.append(AlertRecipient(name=name, phone=phone, sent=sent))
    notification_service.notify(db, user.id, "EMERGENCY_ALERT_SENT",
                                {"names": [r.name for r in recipients if r.sent], "failed": [r.name for r in recipients if not r.sent]},
                                link="/emergency")
    # Identifiers only: the location itself is not stored.
    log_event(db, action="EMERGENCY_ALERT", resource_type="EMERGENCY", actor=user, patient_id=patient.id, request=request,
              details=f"recipients={len(recipients)} sent={sum(r.sent for r in recipients)} location={'yes' if link else 'no'}")
    return EmergencyAlertOut(recipients=recipients, location_link=link)


# ----------------------------------------------------------------------------- notifications
@router.get("/notifications", response_model=NotificationList)
def my_notifications(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    items, unread = notification_service.list_for(db, user.id)
    return NotificationList(items=[NotificationOut.model_validate(i) for i in items], unread=unread)


@router.post("/notifications/read", status_code=status.HTTP_204_NO_CONTENT)
def mark_notifications_read(notification_id: Optional[uuid.UUID] = Query(None), user: User = Depends(get_current_user),
                            db: Session = Depends(get_db)):
    """Mark one notification (or all, without an id) as read."""
    notification_service.mark_read(db, user.id, notification_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
