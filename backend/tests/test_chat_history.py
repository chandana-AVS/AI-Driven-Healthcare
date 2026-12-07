"""Chat history per account and automatic spoken-language recognition. No real AI or voice API is called."""
import pytest

from app.config import settings
from app.schemas.ai import ChatReply
from app.services import ai_service, voice_service
from app.services.ai_service import AIError
from tests.conftest import API

AUDIO = b"\x1aE\xdf\xa3" + b"\x00" * 600


@pytest.fixture
def fake_ai(monkeypatch):
    monkeypatch.setattr(settings, "OPENAI_API_KEY", "test-key")
    seen = []

    def fake_chat(messages, language, knowledge, voice=False, auto_language=False):
        seen.append({"messages": messages, "language": language, "voice": voice, "auto": auto_language})
        return ChatReply(reply_language="hi", reply="पानी पीजिए।", is_emergency=False, suggestions=["और बताइए?"])

    monkeypatch.setattr(ai_service, "chat_reply", fake_chat)
    return seen


def ask(client, headers, text, conversation_id=None, **extra):
    body = {"messages": [{"role": "user", "content": text}], "language": "te", "mode": "voice", **extra}
    if conversation_id:
        body["conversation_id"] = conversation_id
    return client.post(f"{API}/ai/chat", headers=headers, json=body)


def test_chat_is_saved_and_continued(client, patient, fake_ai):
    h = patient["headers"]
    first = ask(client, h, "मुझे बुखार है", auto_language=True, question_language="hi")
    assert first.status_code == 200, first.text
    cid = first.json()["conversation_id"]
    assert fake_ai[0]["auto"] is True

    second = ask(client, h, "और क्या करूँ?", conversation_id=cid)
    assert second.json()["conversation_id"] == cid

    listing = client.get(f"{API}/ai/conversations", headers=h).json()
    assert len(listing) == 1
    assert listing[0]["title"] == "मुझे बुखार है" and listing[0]["mode"] == "voice" and listing[0]["message_count"] == 4

    convo = client.get(f"{API}/ai/conversations/{cid}", headers=h).json()
    assert [m["role"] for m in convo["messages"]] == ["user", "assistant", "user", "assistant"]
    assert convo["messages"][0]["language"] == "hi"
    assert convo["messages"][1]["content"] == "पानी पीजिए।" and convo["messages"][1]["language"] == "hi"
    assert convo["messages"][1]["suggestions"] == ["और बताइए?"]

    # A new conversation does not touch the old one.
    third = ask(client, h, "headache")
    assert third.json()["conversation_id"] != cid
    assert len(client.get(f"{API}/ai/conversations", headers=h).json()) == 2
    assert client.get(f"{API}/ai/conversations?mode=text", headers=h).json() == []


def test_history_is_private_to_the_account(client, patient, other_patient, fake_ai):
    cid = ask(client, patient["headers"], "fever").json()["conversation_id"]
    o = other_patient["headers"]
    assert client.get(f"{API}/ai/conversations", headers=o).json() == []
    assert client.get(f"{API}/ai/conversations/{cid}", headers=o).status_code == 404
    assert client.delete(f"{API}/ai/conversations/{cid}", headers=o).status_code == 404
    calls = len(fake_ai)
    assert ask(client, o, "hi", conversation_id=cid).status_code == 404  # cannot write into someone else's chat
    assert len(fake_ai) == calls  # and no AI call was spent

    assert client.delete(f"{API}/ai/conversations/{cid}", headers=patient["headers"]).status_code == 204
    assert client.get(f"{API}/ai/conversations", headers=patient["headers"]).json() == []


def test_auto_transcription_with_sarvam(client, patient, monkeypatch):
    monkeypatch.setattr(settings, "SARVAM_API_KEY", "sk_test")
    sent = []

    def post(path, **kwargs):
        sent.append(kwargs["data"])
        return {"transcript": "मुझे बुखार है", "language_code": "hi-IN"}

    monkeypatch.setattr(voice_service, "_sarvam_post", post)
    res = client.post(f"{API}/ai/voice/transcribe", headers=patient["headers"], data={"language": "auto", "fallback": "te"},
                      files={"file": ("clip.webm", AUDIO, "audio/webm")})
    assert res.status_code == 200, res.text
    assert res.json() == {"text": "मुझे बुखार है", "language": "hi", "detected": True}
    assert sent[0]["language_code"] == "unknown"


def test_auto_transcription_falls_back_when_detection_is_rejected(client, patient, monkeypatch):
    monkeypatch.setattr(settings, "SARVAM_API_KEY", "sk_test")
    sent = []

    def post(path, **kwargs):
        sent.append(kwargs["data"]["language_code"])
        if kwargs["data"]["language_code"] == "unknown":
            raise AIError(status_code=422, detail="bad language")
        return {"transcript": "నాకు జ్వరం ఉంది"}

    monkeypatch.setattr(voice_service, "_sarvam_post", post)
    res = client.post(f"{API}/ai/voice/transcribe", headers=patient["headers"], data={"language": "auto", "fallback": "te"},
                      files={"file": ("clip.webm", AUDIO, "audio/webm")})
    assert res.json()["language"] == "te" and sent == ["unknown", "te-IN"]


def test_auto_transcription_with_openai(client, patient, monkeypatch):
    monkeypatch.setattr(settings, "OPENAI_API_KEY", "test-key")
    seen = {}

    def fake(content, filename, mime, language):
        seen["language"] = language
        return "எனக்கு காய்ச்சல்"

    monkeypatch.setattr(ai_service, "transcribe_audio", fake)
    res = client.post(f"{API}/ai/voice/transcribe", headers=patient["headers"], data={"language": "auto"},
                      files={"file": ("clip.webm", AUDIO, "audio/webm")})
    assert res.json() == {"text": "எனக்கு காய்ச்சல்", "language": "ta", "detected": True}
    assert seen["language"] is None  # the model recognises the language itself


def test_spoken_language():
    assert voice_service.spoken_language("నాకు జ్వరం", None, "en") == "te"
    assert voice_service.spoken_language("I have fever", "hi", "te") == "hi"  # Sarvam heard Hindi in English letters
    assert voice_service.spoken_language("I have fever", None, "te") == "en"
    assert voice_service.spoken_language("", None, "te") == "te"


def test_auto_language_instruction_prefers_the_message_language():
    text = ai_service._language_instruction("mujhe bukhar hai", "te", None, auto=True)
    assert "English letters" in text and "Telugu" in text
    assert "selected app language" not in text
