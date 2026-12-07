"""Voice providers (Sarvam AI first, OpenAI fallback), the speech cache and public article audio.
No real API is called: Sarvam's HTTP layer and the OpenAI functions are replaced with fakes."""
import base64
import shutil

import pytest

from app.config import settings
from app.database import SessionLocal
from app.models import AuditLog, HealthcareContent
from app.services import ai_service, voice_service
from app.services.ai_service import AIError
from tests.conftest import API


@pytest.fixture(autouse=True)
def fresh_cache():
    shutil.rmtree(settings.voice_cache_dir, ignore_errors=True)
    yield


@pytest.fixture
def sarvam(monkeypatch):
    """Sarvam switched on; records every request and answers like the real API."""
    monkeypatch.setattr(settings, "SARVAM_API_KEY", "sk_test")
    calls = []

    def post(path, **kwargs):
        calls.append((path, kwargs))
        if path == "/text-to-speech":
            return {"request_id": "r1", "audios": [base64.b64encode(b"ID3-sarvam").decode()]}
        return {"request_id": "r2", "transcript": "నాకు జ్వరం ఉంది", "language_code": "te-IN"}

    monkeypatch.setattr(voice_service, "_sarvam_post", post)
    return calls


def speak(client, headers, text="నమస్కారం", language="te"):
    return client.post(f"{API}/ai/voice/speak", headers=headers, json={"text": text, "language": language})


def ai_speak_count():
    with SessionLocal() as db:
        return db.query(AuditLog).filter(AuditLog.action == "AI_SPEAK").count()


def test_provider_choice(monkeypatch):
    monkeypatch.setattr(settings, "OPENAI_API_KEY", "")
    assert voice_service.provider() is None
    monkeypatch.setattr(settings, "OPENAI_API_KEY", "sk-openai")
    assert voice_service.provider() == "openai"
    monkeypatch.setattr(settings, "SARVAM_API_KEY", "sk_sarvam")
    assert voice_service.provider() == "sarvam"
    monkeypatch.setattr(settings, "VOICE_PROVIDER", "openai")
    assert voice_service.provider() == "openai"


def test_sarvam_speech_uses_calm_indian_voice_and_is_cached(client, patient, sarvam):
    res = speak(client, patient["headers"])
    assert res.status_code == 200, res.text
    assert res.headers["content-type"] == "audio/mpeg" and res.content == b"ID3-sarvam"
    path, kwargs = sarvam[0]
    body = kwargs["json"]
    assert path == "/text-to-speech"
    assert body["language_code"] == "te-IN" and body["model"] == "bulbul:v3" and body["speaker"] == "ishita"
    assert body["pace"] < 1 and body["temperature"] < 0.6 and body["output_audio_codec"] == "mp3"
    assert body["enable_preprocessing"] is True

    again = speak(client, patient["headers"])
    assert again.content == b"ID3-sarvam"
    assert len(sarvam) == 1  # served from the cache
    assert ai_speak_count() == 1  # and not counted against the daily AI limit


def test_sarvam_retries_with_older_language_field(client, patient, monkeypatch):
    monkeypatch.setattr(settings, "SARVAM_API_KEY", "sk_test")
    bodies = []

    def post(path, **kwargs):
        bodies.append(dict(kwargs["json"]))
        if "language_code" in kwargs["json"]:
            raise AIError(status_code=422, detail="bad field")
        return {"audios": [base64.b64encode(b"ok").decode()]}

    monkeypatch.setattr(voice_service, "_sarvam_post", post)
    assert speak(client, patient["headers"]).content == b"ok"
    assert bodies[1]["target_language_code"] == "te-IN"


def test_falls_back_to_openai_when_sarvam_fails(client, patient, monkeypatch):
    monkeypatch.setattr(settings, "SARVAM_API_KEY", "sk_test")
    monkeypatch.setattr(settings, "OPENAI_API_KEY", "sk-openai")

    def down(path, **kwargs):
        raise AIError(status_code=504, detail="Could not reach the voice service.")

    monkeypatch.setattr(voice_service, "_sarvam_post", down)
    monkeypatch.setattr(ai_service, "synthesize_speech", lambda text, lang: b"ID3-openai")
    assert speak(client, patient["headers"]).content == b"ID3-openai"


def test_sarvam_errors_are_clear(client, patient, monkeypatch):
    monkeypatch.setattr(settings, "SARVAM_API_KEY", "sk_test")
    monkeypatch.setattr(settings, "OPENAI_API_KEY", "")
    import httpx

    monkeypatch.setattr(httpx, "post", lambda *a, **k: httpx.Response(402, json={"error": {"message": "no credits"}}))
    res = speak(client, patient["headers"])
    assert res.status_code == 503 and "no credit" in res.json()["detail"]


def test_sarvam_transcription(client, patient, sarvam):
    res = client.post(f"{API}/ai/voice/transcribe", headers=patient["headers"], data={"language": "te"},
                      files={"file": ("clip.webm", b"\x1aE\xdf\xa3" + b"\x00" * 600, "audio/webm")})
    assert res.status_code == 200, res.text
    assert res.json()["text"] == "నాకు జ్వరం ఉంది"
    path, kwargs = sarvam[0]
    assert path == "/speech-to-text"
    assert kwargs["data"] == {"model": "saaras:v4", "mode": "transcribe", "language_code": "te-IN"}
    assert kwargs["files"]["file"][2] == "audio/webm"


def test_status_tells_the_app_who_listens(client, patient, sarvam):
    status = client.get(f"{API}/ai/status", headers=patient["headers"]).json()
    assert status["voice_provider"] == "sarvam" and status["voice_input"] == "server" and status["voice_output"] is True


def _article(status="PUBLISHED", language="ta"):
    with SessionLocal() as db:
        item = HealthcareContent(title="கை கழுவுதல்", body="சோப்பால் கழுவுங்கள்:\n- சாப்பிடும் முன்\n- கழிவறைக்குப் பின்",
                                 category="PREVENTIVE_HEALTHCARE", language_code=language, status=status, content_type="ARTICLE")
        db.add(item)
        db.commit()
        return str(item.id)


def test_public_article_audio(client, sarvam):
    item = _article()
    res = client.get(f"{API}/content/{item}/audio")  # no login: Learn works for every visitor
    assert res.status_code == 200 and res.content == b"ID3-sarvam"
    body = sarvam[0][1]["json"]
    assert body["language_code"] == "ta-IN"
    assert "-" not in body["text"] and body["text"].startswith("கை கழுவுதல்.")
    assert client.get(f"{API}/content/{item}/audio").status_code == 200
    assert len(sarvam) == 1  # cached for everyone after the first listen

    assert client.get(f"{API}/content/{_article(status='DRAFT')}/audio").status_code == 404


def test_long_articles_are_split(sarvam):
    text = "ఇది ఒక వాక్యం. " * 400
    audio = voice_service.synthesize_long(text, "te")
    assert len(sarvam) >= 2 and all(len(c[1]["json"]["text"]) <= 2500 for c in sarvam)
    assert audio == b"ID3-sarvam" * len(voice_service._chunks(text))  # identical pieces come from the cache


# ----------------------------------------------------------------------------- Murf (speaking voice)
MURF_VOICES = [
    {"voiceId": "en-US-natalie", "locale": "en-US", "gender": "Female", "supportedLocales": {"en-US": {}}},
    {"voiceId": "hi-IN-kabir", "locale": "hi-IN", "gender": "Male", "supportedLocales": {"hi-IN": {}}},
    {"voiceId": "hi-IN-ayushi", "locale": "hi-IN", "gender": "Female", "supportedLocales": {"hi-IN": {}, "en-IN": {}}},
    {"voiceId": "en-IN-isha", "locale": "en-IN", "gender": "Female", "supportedLocales": {"en-IN": {}, "te-IN": {}}},
]


@pytest.fixture
def murf(monkeypatch):
    monkeypatch.setattr(settings, "MURF_API_KEY", "murf_test")
    monkeypatch.setattr(voice_service, "_murf_voice_list", None)
    calls = []

    def request(method, path, **kwargs):
        calls.append((method, path, kwargs))
        if path == "/speech/voices":
            return MURF_VOICES
        return {"encodedAudio": base64.b64encode(b"ID3-murf").decode(), "audioLengthInSeconds": 2}

    monkeypatch.setattr(voice_service, "_murf_request", request)
    return calls


def test_murf_reads_answers_aloud(client, patient, murf, sarvam):
    res = speak(client, patient["headers"], text="नमस्ते", language="hi")
    assert res.status_code == 200 and res.content == b"ID3-murf"
    body = [c for c in murf if c[1] == "/speech/generate"][0][2]["json"]
    assert body["voiceId"] == "hi-IN-ayushi"  # native Hindi voice, preferred (female) gender
    assert body["locale"] == "hi-IN" and body["format"] == "MP3" and body["encodeAsBase64"] is True
    assert not [c for c in sarvam if c[0] == "/text-to-speech"]  # Sarvam is not used for speech
    assert voice_service.murf_voice_for("te") == "en-IN-isha"  # a voice that lists te-IN
    assert speak(client, patient["headers"], text="नमस्ते", language="hi").content == b"ID3-murf"
    assert len([c for c in murf if c[1] == "/speech/generate"]) == 1  # cached


def test_murf_without_a_voice_falls_back_to_sarvam(client, patient, murf, sarvam):
    res = speak(client, patient["headers"], text="வணக்கம்", language="ta")  # no Tamil voice in the list
    assert res.status_code == 200 and res.content == b"ID3-sarvam"


def test_fixed_murf_voice(monkeypatch, murf):
    monkeypatch.setattr(settings, "MURF_VOICES", "ta=ta-IN-iniya, hi=hi-IN-kabir")
    assert voice_service.murf_voice_for("ta") == "ta-IN-iniya"
    assert voice_service.murf_voice_for("hi") == "hi-IN-kabir"
