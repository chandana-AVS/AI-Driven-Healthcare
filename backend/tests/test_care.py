"""Milestone 3: medication reminders, missed-dose alerts, caregivers, emergency alerts, notifications, voice and
recommendations. The local clock is frozen and OpenAI is never called."""
import json
from datetime import date, datetime, timezone

import pytest

from app.config import settings
from app.database import SessionLocal
from app.models import DocumentAnalysis, HealthcareContent, MedicationSchedule, Notification
from app.schemas import care as cs
from app.services import ai_service, medication_service, recommendation_service
from app.services.sms_service import get_sms_provider
from tests.conftest import API, grant, upload
from tests.test_ai import INSIGHT

TODAY = date(2026, 3, 10)
LONG_AGO = datetime(2026, 1, 1, tzinfo=timezone.utc)


@pytest.fixture
def clock(monkeypatch):
    """Frozen local clock; call clock.set(hour, minute) to move it."""
    class Clock:
        now = datetime(2026, 3, 10, 10, 30)

        def set(self, h, m=0, day=TODAY):
            self.now = datetime.combine(day, datetime.min.time()).replace(hour=h, minute=m)

    c = Clock()
    monkeypatch.setattr(medication_service, "local_now", lambda: c.now)
    return c


def add_med(client, headers, track_from=LONG_AGO, **overrides):
    payload = {"name": "Metformin", "dosage": "500 mg", "form": "tablet", "food": "after",
               "times": ["08:00", "20:00"], "start_date": TODAY.isoformat(), **overrides}
    res = client.post(f"{API}/patients/me/medications", headers=headers, json=payload)
    assert res.status_code == 201, res.text
    if track_from is not None:  # pretend the medicine was added long ago
        with SessionLocal() as db:
            db.get(MedicationSchedule, __import__("uuid").UUID(res.json()["id"])).tracking_from = track_from
            db.commit()
    return res.json()


def statuses(client, headers):
    res = client.get(f"{API}/patients/me/medications/today", headers=headers)
    assert res.status_code == 200, res.text
    return {(d["name"], d["dose_time"]): d["status"] for d in res.json()["doses"]}


def sms_to(phone_suffix):
    return [body for to, body in get_sms_provider().outbox if to.endswith(phone_suffix)]


# ----------------------------------------------------------------------------- schedules
def test_medication_crud_and_validation(client, patient, other_patient, worker, clock):
    h = patient["headers"]
    med = add_med(client, h, times=["8:00", "20:00", "08:00"], duration_days=5)
    assert med["times"] == ["08:00", "20:00"]
    assert med["end_date"] == "2026-03-14"

    bad = client.post(f"{API}/patients/me/medications", headers=h, json={"name": "X", "times": []})
    assert bad.status_code == 422
    assert client.post(f"{API}/patients/me/medications", headers=h, json={"name": "X", "times": ["25:00"]}).status_code == 422
    sos = add_med(client, h, name="Paracetamol", as_needed=True, times=["09:00"])
    assert sos["times"] == [] and sos["as_needed"] is True

    res = client.patch(f"{API}/patients/me/medications/{med['id']}", headers=h, json={"times": ["09:00"], "dosage": "1 g"})
    assert res.status_code == 200 and res.json()["times"] == ["09:00"] and res.json()["dosage"] == "1 g"
    assert client.patch(f"{API}/patients/me/medications/{med['id']}", headers=other_patient["headers"],
                        json={"dosage": "x"}).status_code == 404
    assert client.get(f"{API}/patients/me/medications", headers=worker["headers"]).status_code == 403
    assert len(client.get(f"{API}/patients/me/medications", headers=h).json()) == 2

    assert client.delete(f"{API}/patients/me/medications/{med['id']}", headers=h).status_code == 204
    assert len(client.get(f"{API}/patients/me/medications", headers=h).json()) == 1


def test_bulk_create(client, patient, clock):
    items = [{"name": "Augmentin", "dosage": "625 mg", "times": ["08:00", "20:00"], "duration_days": 5},
             {"name": "Pan-D", "times": ["07:30"], "food": "before"}]
    res = client.post(f"{API}/patients/me/medications/bulk", headers=patient["headers"], json={"items": items})
    assert res.status_code == 201, res.text
    assert [m["name"] for m in res.json()] == ["Augmentin", "Pan-D"]


def test_today_statuses_and_marking(client, patient, clock):
    h = patient["headers"]
    med = add_med(client, h, times=["08:00", "10:00", "20:00"])
    clock.set(10, 30)
    assert statuses(client, h) == {("Metformin", "08:00"): "MISSED", ("Metformin", "10:00"): "DUE",
                                   ("Metformin", "20:00"): "UPCOMING"}

    res = client.post(f"{API}/patients/me/medications/{med['id']}/doses", headers=h,
                      json={"dose_date": TODAY.isoformat(), "dose_time": "08:00", "status": "TAKEN"})
    assert res.status_code == 200, res.text
    day = res.json()
    assert {d["dose_time"]: d["status"] for d in day["doses"]}["08:00"] == "TAKEN"
    assert day["adherence"] == {"taken": 1, "skipped": 0, "missed": 0, "remaining": 2}

    wrong_time = client.post(f"{API}/patients/me/medications/{med['id']}/doses", headers=h,
                             json={"dose_date": TODAY.isoformat(), "dose_time": "09:00", "status": "TAKEN"})
    assert wrong_time.status_code == 422
    future = client.post(f"{API}/patients/me/medications/{med['id']}/doses", headers=h,
                         json={"dose_date": "2026-03-11", "dose_time": "08:00", "status": "TAKEN"})
    assert future.status_code == 422

    undo = client.delete(f"{API}/patients/me/medications/{med['id']}/doses", headers=h,
                         params={"dose_date": TODAY.isoformat(), "dose_time": "08:00"})
    assert {d["dose_time"]: d["status"] for d in undo.json()["doses"]}["08:00"] == "MISSED"


def test_new_medicine_does_not_count_doses_already_overdue(client, patient, clock):
    clock.set(10, 30)
    # Added "now" (10:30 IST = 05:00 UTC): the 08:00 dose was overdue before it existed, the 10:00 one is still due.
    add_med(client, patient["headers"], track_from=datetime(2026, 3, 10, 5, 0, tzinfo=timezone.utc),
            times=["08:00", "10:00"])
    assert statuses(client, patient["headers"]) == {("Metformin", "10:00"): "DUE"}


def test_course_dates_limit_the_plan(client, patient, clock):
    add_med(client, patient["headers"], start_date="2026-03-11")
    add_med(client, patient["headers"], name="Old", start_date="2026-03-01", end_date="2026-03-09")
    assert statuses(client, patient["headers"]) == {}


# ----------------------------------------------------------------------------- missed-dose sweep
def test_sweep_records_missed_dose_and_texts_caregivers(client, patient, clock):
    h = patient["headers"]
    cg = client.post(f"{API}/patients/me/caregivers", headers=h,
                     json={"name": "Ravi", "relation": "son", "phone": "9123456780", "language_code": "te"})
    assert cg.status_code == 201, cg.text
    client.post(f"{API}/patients/me/caregivers", headers=h,
                json={"name": "Quiet", "phone": "9123456781", "notify_missed_doses": False})
    add_med(client, h, times=["08:00"])
    add_med(client, h, name="Amlodipine", times=["08:00"])

    clock.set(8, 30)  # still inside the grace period
    with SessionLocal() as db:
        assert medication_service.sweep(db) == 0
    clock.set(9, 5)
    with SessionLocal() as db:
        assert medication_service.sweep(db) == 2
        assert medication_service.sweep(db) == 0  # never twice

    texts = sms_to("9123456780")
    assert len(texts) == 1  # one SMS per dose time, listing both medicines
    assert "Metformin" in texts[0] and "Amlodipine" in texts[0] and "08:00" in texts[0] and "మందు" in texts[0]
    assert sms_to("9123456781") == []

    notes = client.get(f"{API}/notifications", headers=h).json()
    assert notes["unread"] == 1
    assert notes["items"][0]["kind"] == "MISSED_DOSE"
    assert notes["items"][0]["params"]["caregivers"] == ["Ravi"]

    # A missed dose can still be marked as taken late.
    med_id = client.get(f"{API}/patients/me/medications", headers=h).json()[0]["id"]
    late = client.post(f"{API}/patients/me/medications/{med_id}/doses", headers=h,
                       json={"dose_date": TODAY.isoformat(), "dose_time": "08:00", "status": "TAKEN"})
    assert late.status_code == 200

    assert client.post(f"{API}/notifications/read", headers=h).status_code == 204
    assert client.get(f"{API}/notifications", headers=h).json()["unread"] == 0


def test_sweep_respects_medicine_opt_out(client, patient, clock):
    h = patient["headers"]
    client.post(f"{API}/patients/me/caregivers", headers=h, json={"name": "Ravi", "phone": "9123456782"})
    add_med(client, h, times=["08:00"], notify_caregivers=False)
    clock.set(12, 0)
    with SessionLocal() as db:
        assert medication_service.sweep(db) == 1
    assert sms_to("9123456782") == []
    assert client.get(f"{API}/notifications", headers=h).json()["items"][0]["params"]["caregivers"] == []


def test_adherence(client, patient, clock):
    h = patient["headers"]
    med = add_med(client, h, times=["08:00", "20:00"], start_date="2026-03-09")
    clock.set(21, 30)  # both of today's doses are past
    for t in ("08:00", "20:00"):
        client.post(f"{API}/patients/me/medications/{med['id']}/doses", headers=h,
                    json={"dose_date": TODAY.isoformat(), "dose_time": t, "status": "TAKEN"})
    res = client.get(f"{API}/patients/me/medications/adherence", headers=h, params={"days": 3}).json()
    assert [d["scheduled"] for d in res["days"]] == [0, 2, 2]
    assert res["days"][1]["missed"] == 2 and res["days"][2]["taken"] == 2
    assert res["percent"] == 50


def test_worker_needs_grant_to_see_adherence(client, patient, worker, clock):
    add_med(client, patient["headers"])
    url = f"{API}/patients/{patient['patient_id']}/medications/today"
    assert client.get(url, headers=worker["headers"]).status_code == 403
    grant(client, patient, worker)
    assert client.get(url, headers=worker["headers"]).status_code == 200


# ----------------------------------------------------------------------------- caregivers & emergency
def test_caregiver_validation_and_ownership(client, patient, other_patient):
    h = patient["headers"]
    assert client.post(f"{API}/patients/me/caregivers", headers=h, json={"name": "A", "phone": "12"}).status_code == 422
    assert client.post(f"{API}/patients/me/caregivers", headers=h,
                       json={"name": "A", "phone": "9123456789", "language_code": "fr"}).status_code == 422
    cg = client.post(f"{API}/patients/me/caregivers", headers=h, json={"name": "A", "phone": "9123456789"}).json()
    assert client.patch(f"{API}/patients/me/caregivers/{cg['id']}", headers=h, json={"language_code": "hi"}).json()["language_code"] == "hi"
    assert client.delete(f"{API}/patients/me/caregivers/{cg['id']}", headers=other_patient["headers"]).status_code == 404


def test_emergency_alert(client, patient, monkeypatch):
    h = patient["headers"]
    assert client.post(f"{API}/patients/me/emergency/alert", headers=h, json={}).status_code == 422

    client.patch(f"{API}/patients/me", headers=h, json={"emergency_contact_name": "Lakshmi", "emergency_contact_phone": "9000000001"})
    client.post(f"{API}/patients/me/caregivers", headers=h, json={"name": "Ravi", "phone": "9000000002", "language_code": "hi"})
    client.post(f"{API}/patients/me/caregivers", headers=h,
                json={"name": "NoAlerts", "phone": "9000000003", "notify_emergency": False})

    res = client.post(f"{API}/patients/me/emergency/alert", headers=h, json={"latitude": 17.385, "longitude": 78.4867})
    assert res.status_code == 200, res.text
    body = res.json()
    assert {r["name"] for r in body["recipients"]} == {"Ravi", "Lakshmi"}
    assert all(r["sent"] for r in body["recipients"])
    assert body["location_link"] == "https://maps.google.com/?q=17.38500,78.48670"
    assert "आपातकाल" in sms_to("9000000002")[0] and "maps.google.com" in sms_to("9000000002")[0]
    assert "maps.google.com" in sms_to("9000000001")[0]
    assert sms_to("9000000003") == []

    contacts = client.get(f"{API}/patients/me/emergency-contacts", headers=h).json()
    assert contacts["emergency_contact_name"] == "Lakshmi" and len(contacts["caregivers"]) == 2

    monkeypatch.setattr(settings, "EMERGENCY_ALERTS_PER_HOUR", 2)
    assert client.post(f"{API}/patients/me/emergency/alert", headers=h, json={}).status_code == 200
    assert client.post(f"{API}/patients/me/emergency/alert", headers=h, json={}).status_code == 429


# ----------------------------------------------------------------------------- voice
@pytest.fixture
def ai_key(monkeypatch):
    monkeypatch.setattr(settings, "OPENAI_API_KEY", "test-key")


def test_transcribe(client, patient, ai_key, monkeypatch):
    seen = {}

    def fake(content, filename, mime, language):
        seen.update(filename=filename, mime=mime, language=language)
        return "నాకు జ్వరం ఉంది"

    monkeypatch.setattr(ai_service, "transcribe_audio", fake)
    audio = b"\x1aE\xdf\xa3" + b"\x00" * 600
    res = client.post(f"{API}/ai/voice/transcribe", headers=patient["headers"], data={"language": "te"},
                      files={"file": ("clip.webm", audio, "audio/webm;codecs=opus")})
    assert res.status_code == 200, res.text
    assert res.json() == {"text": "నాకు జ్వరం ఉంది", "language": "te", "detected": False}
    assert seen == {"filename": "voice.webm", "mime": "audio/webm", "language": "te"}

    h = patient["headers"]
    assert client.post(f"{API}/ai/voice/transcribe", headers=h, files={"file": ("a.txt", audio, "text/plain")}).status_code == 415
    assert client.post(f"{API}/ai/voice/transcribe", headers=h, files={"file": ("a.webm", b"x", "audio/webm")}).status_code == 422
    assert client.post(f"{API}/ai/voice/transcribe", headers=h, data={"language": "xx"},
                       files={"file": ("a.webm", audio, "audio/webm")}).status_code == 422


def test_voice_needs_ai_key(client, patient, monkeypatch):
    monkeypatch.setattr(settings, "OPENAI_API_KEY", "")
    res = client.post(f"{API}/ai/voice/speak", headers=patient["headers"], json={"text": "Hello", "language": "en"})
    assert res.status_code == 503


def test_speak_and_voice_chat(client, patient, ai_key, monkeypatch):
    monkeypatch.setattr(ai_service, "synthesize_speech", lambda text, lang: b"ID3fake-mp3")
    res = client.post(f"{API}/ai/voice/speak", headers=patient["headers"], json={"text": "నమస్కారం", "language": "te"})
    assert res.status_code == 200
    assert res.headers["content-type"] == "audio/mpeg" and res.content == b"ID3fake-mp3"

    seen = {}

    def fake_chat(messages, language, knowledge, voice=False, auto_language=False):
        seen["voice"] = voice
        from app.schemas.ai import ChatReply
        return ChatReply(reply_language="en", reply="Drink water.", is_emergency=False, suggestions=[])

    monkeypatch.setattr(ai_service, "chat_reply", fake_chat)
    res = client.post(f"{API}/ai/chat", headers=patient["headers"],
                      json={"messages": [{"role": "user", "content": "fever"}], "language": "en", "mode": "voice"})
    assert res.status_code == 200 and seen["voice"] is True


# ----------------------------------------------------------------------------- recommendations
def _publish(title, category, body="", language="en"):
    with SessionLocal() as db:
        db.add(HealthcareContent(title=title, body=body or title, category=category, language_code=language,
                                 status="PUBLISHED", content_type="ARTICLE"))
        db.commit()


def test_recommendations_without_ai(client, patient, clock, monkeypatch):
    monkeypatch.setattr(settings, "OPENAI_API_KEY", "")
    h = patient["headers"]
    client.patch(f"{API}/patients/me", headers=h, json={"date_of_birth": "1950-05-01", "gender": "Female"})
    _publish("Living with hypertension", "COMMON_DISEASES", "Eat less salt to control blood pressure.")
    _publish("Caring for elders at home", "ELDERLY_CARE")
    _publish("Keep cool in the heat", "PREVENTIVE_HEALTHCARE", "Drink water and ORS in summer heat.")
    _publish("Unrelated draft", "GENERAL_HEALTH")

    doc = upload(client, h).json()
    with SessionLocal() as db:
        db.add(DocumentAnalysis(document_id=__import__("uuid").UUID(doc["id"]), language_code="te", status="COMPLETED",
                                result_json=INSIGHT.model_dump_json(), completed_at=datetime.now(timezone.utc)))
        db.commit()

    res = client.get(f"{API}/recommendations", headers=h)
    assert res.status_code == 200, res.text
    rec = res.json()
    assert rec["season"] == "summer"
    assert {"AGE_60_PLUS", "CONDITIONS", "SEASON"} <= set(rec["signals"])
    assert rec["tips"] == [] and rec["tips_source"] == "none" and rec["tips_stale"] is False

    kinds = [f["kind"] for f in rec["follow_ups"]]
    assert kinds[0] == "DOCTOR_ADVICE" and rec["follow_ups"][0]["params"]["text"] == "Review after 1 month"
    assert "ADD_MEDICINES" in kinds and "NCD_SCREENING" in kinds and "ADD_EMERGENCY_CONTACT" in kinds

    picks = {c["title"]: (c["reason"], c["reason_param"]) for c in rec["content"]}
    assert picks["Living with hypertension"] == ("CONDITION", "Hypertension")
    assert picks["Caring for elders at home"][0] == "AGE"
    assert picks["Keep cool in the heat"][0] == "SEASON"
    assert rec["content"][0]["title"] == "Living with hypertension"


def test_recommendations_ai_tips_are_cached(client, patient, clock, ai_key, monkeypatch):
    calls = []

    def fake_tips(signals, language):
        calls.append((signals.season, language))
        return cs.PersonalTips(tips=[cs.PersonalTip(title="Drink water", body="Carry water.", category="PREVENTIVE_HEALTHCARE",
                                                    reason="Summer")])

    monkeypatch.setattr(recommendation_service, "generate_tips", fake_tips)
    h = patient["headers"]
    first = client.get(f"{API}/recommendations", headers=h).json()
    assert first["tips_stale"] is True and first["tips"] == []

    refreshed = client.post(f"{API}/recommendations/refresh", headers=h, params={"language": "hi"})
    assert refreshed.status_code == 200, refreshed.text
    assert refreshed.json()["tips"][0]["title"] == "Drink water"
    assert calls == [("summer", "hi")]

    cached = client.get(f"{API}/recommendations", headers=h, params={"language": "hi"}).json()
    assert cached["tips_source"] == "ai" and cached["tips_stale"] is False
    assert calls == [("summer", "hi")]  # no new AI call

    # A new medicine changes the signals, so the tips are offered for refresh again.
    add_med(client, h)
    assert client.get(f"{API}/recommendations", headers=h, params={"language": "hi"}).json()["tips_stale"] is True


def test_recommendations_are_patient_only(client, worker):
    assert client.get(f"{API}/recommendations", headers=worker["headers"]).status_code == 403


def test_speech_falls_back_to_an_allowed_model(ai_key, monkeypatch):
    """A project without access to the newest voice model still speaks, using tts-1 (without `instructions`)."""
    from types import SimpleNamespace
    calls = []

    def create(**params):
        calls.append(params)
        if params["model"] != "tts-1":
            raise ai_service.AIError(status_code=503, detail=f"This OpenAI key cannot use the model '{params['model']}'.")
        return SimpleNamespace(read=lambda: b"mp3")

    fake = SimpleNamespace(audio=SimpleNamespace(speech=SimpleNamespace(create=create)))
    monkeypatch.setattr(ai_service, "_client", lambda: fake)
    monkeypatch.setattr(ai_service, "_working_audio_model", {})
    assert ai_service.synthesize_speech("Hello", "en") == b"mp3"
    assert [c["model"] for c in calls] == ["gpt-4o-mini-tts", "tts-1-hd", "tts-1"]  # -hd tried first: clearer audio
    assert "instructions" in calls[0] and "instructions" not in calls[2]
    calls.clear()
    assert ai_service.synthesize_speech("Hello again", "en") == b"mp3"
    assert [c["model"] for c in calls] == ["tts-1"]  # remembered
