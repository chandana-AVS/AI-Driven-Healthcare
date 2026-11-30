"""Voice: text-to-speech and speech-to-text with a choice of provider.

- Sarvam AI (preferred when SARVAM_API_KEY is set): Bulbul voices trained on Indian speakers, so Telugu, Tamil,
  Kannada, Malayalam and Hindi sound like a local person talking; Saaras speech-to-text is built for Indian languages
  and code-mixed speech (e.g. Telugu with English medicine names).
- OpenAI (fallback): used when Sarvam is not configured, or when a Sarvam call fails.

Generated speech is cached on disk by (voice settings, language, text), so a sentence is synthesised once and then
served free: repeated "Listen" taps, every visitor of the same article, etc.
"""
import base64
import hashlib
import logging
import re
from pathlib import Path

import httpx
from fastapi import status

from app.config import settings
from app.services import ai_service
from app.services.ai_service import AIError

logger = logging.getLogger("voice")

SARVAM_URL = "https://api.sarvam.ai"
NOT_CONFIGURED = ("Voice is not configured. Set SARVAM_API_KEY (recommended for Indian languages) or OPENAI_API_KEY "
                  "in backend/.env and restart the backend.")


def provider() -> str | None:
    """The voice provider to use: 'sarvam', 'openai' or None when neither is configured."""
    choice = settings.VOICE_PROVIDER.strip().lower()
    if choice == "sarvam" or (choice == "auto" and settings.sarvam_api_key):
        return "sarvam" if settings.sarvam_api_key else ("openai" if ai_service.ai_enabled() else None)
    return "openai" if ai_service.ai_enabled() else None


def _fallback_available() -> bool:
    return provider() == "sarvam" and ai_service.ai_enabled()


# ----------------------------------------------------------------------------- Sarvam
def _sarvam_error(res: httpx.Response) -> AIError:
    try:
        body = res.json()
        detail = (body.get("error") or {}).get("message") or body.get("detail") or ""
    except ValueError:
        detail = ""
    logger.error("Sarvam returned HTTP %s: %s", res.status_code, str(detail)[:200])
    if res.status_code == 403:
        return AIError(status_code=503, detail="Sarvam rejected the API key. Check SARVAM_API_KEY in backend/.env.")
    if res.status_code == 402:
        return AIError(status_code=503, detail="The Sarvam account has no credit left. Add credit at https://dashboard.sarvam.ai.")
    if res.status_code == 429:
        return AIError(status_code=503, detail="The voice service is busy. Please try again in a minute.")
    if res.status_code in (400, 422):
        return AIError(status_code=422, detail="The voice service could not process this. Try a shorter text or recording.")
    return AIError(status_code=502, detail="The voice service returned an error. Please try again.")


def _sarvam_post(path: str, **kwargs) -> dict:
    """POST to Sarvam and return the JSON body (replaced in tests)."""
    try:
        res = httpx.post(f"{SARVAM_URL}{path}", headers={"api-subscription-key": settings.sarvam_api_key},
                         timeout=settings.AI_TIMEOUT_SECONDS, **kwargs)
    except httpx.HTTPError as exc:
        logger.error("Could not reach Sarvam: %s", exc.__class__.__name__)
        raise AIError(status_code=504, detail="Could not reach the voice service. Check the internet connection and try again.")
    if res.status_code >= 300:
        raise _sarvam_error(res)
    return res.json()


def _sarvam_speech(text: str, language: str) -> bytes:
    body = {
        "text": text,
        "language_code": f"{language}-IN",
        "model": settings.SARVAM_TTS_MODEL,
        "speaker": settings.SARVAM_TTS_SPEAKER,
        "pace": settings.SARVAM_TTS_PACE,
        "temperature": settings.SARVAM_TTS_TEMPERATURE,
        "pitch": 0.0,
        "loudness": 1.0,
        "speech_sample_rate": 24000,
        "enable_preprocessing": True,  # reads numbers, dates and English words (medicine names) naturally
        "output_audio_codec": "mp3",
    }
    try:
        data = _sarvam_post("/text-to-speech", json=body)
    except AIError as exc:
        if exc.status_code != 422:
            raise
        # Older API versions name the language field "target_language_code".
        body["target_language_code"] = body.pop("language_code")
        data = _sarvam_post("/text-to-speech", json=body)
    audios = data.get("audios") or []
    if not audios:
        raise AIError(status_code=502, detail="The voice service returned no audio. Please try again.")
    return b"".join(base64.b64decode(a) for a in audios)


def _sarvam_transcript(content: bytes, filename: str, mime_type: str, language: str) -> str:
    data = _sarvam_post("/speech-to-text", files={"file": (filename, content, mime_type)},
                        data={"model": settings.SARVAM_STT_MODEL, "mode": "transcribe", "language_code": f"{language}-IN"})
    return (data.get("transcript") or "").strip()


# ----------------------------------------------------------------------------- public API
def _cache_path(text: str, language: str, voice: str) -> Path:
    key = hashlib.sha256(f"{voice}|{language}|{text}".encode()).hexdigest()
    return settings.voice_cache_dir / key[:2] / f"{key}.mp3"


def _voice_signature(name: str) -> str:
    if name == "sarvam":
        return (f"sarvam:{settings.SARVAM_TTS_MODEL}:{settings.SARVAM_TTS_SPEAKER}:"
                f"{settings.SARVAM_TTS_PACE}:{settings.SARVAM_TTS_TEMPERATURE}")
    return f"openai:{settings.AI_TTS_MODEL}:{settings.AI_TTS_VOICE}"


def cached_speech(text: str, language: str) -> bytes | None:
    name = provider()
    if name is None:
        return None
    path = _cache_path(text, language, _voice_signature(name))
    return path.read_bytes() if path.exists() else None


def synthesize(text: str, language: str) -> bytes:
    """Text -> MP3, from the cache when possible."""
    name = provider()
    if name is None:
        raise AIError(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=NOT_CONFIGURED)
    path = _cache_path(text, language, _voice_signature(name))
    if path.exists():
        return path.read_bytes()
    if name == "sarvam":
        try:
            audio = _sarvam_speech(text, language)
        except AIError as exc:
            if not _fallback_available() or exc.status_code == 422:
                raise
            logger.warning("Sarvam speech failed (%s); using OpenAI instead", exc.detail)
            audio, path = ai_service.synthesize_speech(text, language), _cache_path(text, language, _voice_signature("openai"))
    else:
        audio = ai_service.synthesize_speech(text, language)
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(audio)
    except OSError:
        logger.warning("Could not write the voice cache at %s", path.parent)
    logger.info("speech %s %s: %d chars -> %d bytes", name, language, len(text), len(audio))
    return audio


MAX_CHUNK = 2400  # Sarvam accepts 2,500 characters per request


def speakable(text: str) -> str:
    """Article text -> text that reads well aloud: no list dashes or bullets, lines become sentences."""
    lines = []
    for raw in text.splitlines():
        line = raw.strip().lstrip("-*•").strip()
        if line:
            lines.append(line if line[-1] in ".!?।:;" else f"{line}.")
    return " ".join(lines)


def _chunks(text: str) -> list[str]:
    """Split at sentence ends so each piece fits in one request."""
    if len(text) <= MAX_CHUNK:
        return [text]
    out, current = [], ""
    for sentence in re.split(r"(?<=[.!?।])\s+", text):
        while len(sentence) > MAX_CHUNK:  # a single very long sentence
            out.append(sentence[:MAX_CHUNK])
            sentence = sentence[MAX_CHUNK:]
        if len(current) + len(sentence) + 1 > MAX_CHUNK:
            out.append(current)
            current = sentence
        else:
            current = f"{current} {sentence}".strip()
    if current:
        out.append(current)
    return out


def synthesize_long(text: str, language: str) -> bytes:
    """Speech for text of any length (MP3 pieces join seamlessly)."""
    return b"".join(synthesize(chunk, language) for chunk in _chunks(text))


def is_cached_long(text: str, language: str) -> bool:
    return all(cached_speech(chunk, language) is not None for chunk in _chunks(text))


def transcribe(content: bytes, filename: str, mime_type: str, language: str) -> str:
    """Speech -> text in the speaker's language and script."""
    name = provider()
    if name is None:
        raise AIError(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=NOT_CONFIGURED)
    if name == "sarvam":
        try:
            return _sarvam_transcript(content, filename, mime_type, language)
        except AIError as exc:
            if not _fallback_available() or exc.status_code == 422:
                raise
            logger.warning("Sarvam transcription failed (%s); trying OpenAI", exc.detail)
    return ai_service.transcribe_audio(content, filename, mime_type, language)


def status_info() -> dict:
    """What the interface needs to know: who speaks, and whether the server should do the listening."""
    name = provider()
    # Sarvam understands Indian speech better than browser recognition and works in every browser.
    return {"voice_provider": name or "none", "voice_input": "server" if name == "sarvam" else "browser",
            "voice_output": name is not None}
