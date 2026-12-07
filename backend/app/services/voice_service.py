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


def _sarvam_transcript(content: bytes, filename: str, mime_type: str, language: str | None) -> tuple[str, str | None]:
    """Transcript and the language Sarvam heard. language=None asks Sarvam to recognise the language ("unknown")."""
    data = _sarvam_post("/speech-to-text", files={"file": (filename, content, mime_type)},
                        data={"model": settings.SARVAM_STT_MODEL, "mode": "transcribe",
                              "language_code": f"{language}-IN" if language else "unknown"})
    heard = (data.get("language_code") or "").split("-")[0].lower() or None
    return (data.get("transcript") or "").strip(), heard


# ----------------------------------------------------------------------------- Murf (speech only)
MURF_URL = "https://api.murf.ai/v1"
SOUTH_INDIAN = {"te", "ta", "kn", "ml"}
_murf_voice_list: list[dict] | None = None


def _murf_error(res: httpx.Response) -> AIError:
    try:
        body = res.json()
        detail = body.get("errorMessage") or body.get("message") or body.get("detail") or ""
    except ValueError:
        detail = ""
    logger.error("Murf returned HTTP %s: %s", res.status_code, str(detail)[:200])
    if res.status_code in (401, 403):
        return AIError(status_code=503, detail="Murf rejected the API key. Check MURF_API_KEY in backend/.env.")
    if res.status_code == 402:
        return AIError(status_code=503, detail="The Murf account has no characters left. Add credit at https://murf.ai/api.")
    if res.status_code == 429:
        return AIError(status_code=503, detail="The voice service is busy. Please try again in a minute.")
    if res.status_code == 400:
        return AIError(status_code=422, detail="The voice service could not read this text. Try a shorter text.")
    return AIError(status_code=502, detail="The voice service returned an error. Please try again.")


def _murf_request(method: str, path: str, **kwargs) -> dict | list:
    """Call Murf and return the JSON body (replaced in tests)."""
    try:
        res = httpx.request(method, f"{MURF_URL}{path}", headers={"api-key": settings.murf_api_key},
                            timeout=settings.AI_TIMEOUT_SECONDS, **kwargs)
    except httpx.HTTPError as exc:
        logger.error("Could not reach Murf: %s", exc.__class__.__name__)
        raise AIError(status_code=504, detail="Could not reach the voice service. Check the internet connection and try again.")
    if res.status_code >= 300:
        raise _murf_error(res)
    return res.json()


def murf_voices() -> list[dict]:
    """Murf's voice list (fetched once per server run)."""
    global _murf_voice_list
    if _murf_voice_list is None:
        _murf_voice_list = list(_murf_request("GET", "/speech/voices", params={"model": "gen3"}))
    return _murf_voice_list


def _fixed_murf_voices() -> dict[str, str]:
    pairs = (item.split("=", 1) for item in settings.MURF_VOICES.split(",") if "=" in item)
    return {lang.strip().lower(): voice.strip() for lang, voice in pairs if voice.strip()}


def murf_voice_for(language: str) -> str | None:
    """The Murf voice to use for a language: MURF_VOICES if set, else the best match from Murf's list — a native voice
    of that Indian locale first, then any voice that can speak it; the preferred gender wins ties."""
    fixed = _fixed_murf_voices().get(language)
    if fixed:
        return fixed
    locale = f"{language}-IN"
    gender = settings.MURF_VOICE_GENDER.strip().lower()

    def score(v: dict) -> tuple:
        own = (v.get("locale") or "").lower()
        native = own == locale.lower()
        same_language = own.startswith(f"{language}-")
        indian = own.endswith("-in")  # an Indian voice keeps an Indian accent in every Indian language
        # Murf has no Telugu / Kannada / Malayalam native voice: a South Indian (Tamil) voice sounds closest.
        south = language in SOUTH_INDIAN and own.split("-")[0] in SOUTH_INDIAN
        return (native, same_language, indian, south, (v.get("gender") or "").lower() == gender)

    candidates = [v for v in murf_voices() if (v.get("locale") or "").lower() == locale.lower()
                  or locale in (v.get("supportedLocales") or {})
                  or (v.get("locale") or "").lower().startswith(f"{language}-")]
    if not candidates:
        return None
    return max(candidates, key=score).get("voiceId")


def _murf_speech(text: str, language: str) -> bytes:
    voice = murf_voice_for(language)
    if not voice:
        raise AIError(status_code=422, detail=f"Murf has no voice for {language}-IN")
    data = _murf_request("POST", "/speech/generate", json={
        "text": text, "voiceId": voice, "locale": f"{language}-IN", "modelVersion": "GEN3",
        "format": "MP3", "sampleRate": 24000, "channelType": "MONO", "encodeAsBase64": True,
        "rate": settings.MURF_RATE, "pitch": settings.MURF_PITCH,
    })
    if data.get("encodedAudio"):
        return base64.b64decode(data["encodedAudio"])
    if data.get("audioFile"):  # some plans return a download link instead
        try:
            res = httpx.get(data["audioFile"], timeout=settings.AI_TIMEOUT_SECONDS)
            res.raise_for_status()
            return res.content
        except httpx.HTTPError:
            raise AIError(status_code=502, detail="Could not download the generated speech. Please try again.")
    raise AIError(status_code=502, detail="The voice service returned no audio. Please try again.")


# ----------------------------------------------------------------------------- public API
def _cache_path(text: str, language: str, voice: str) -> Path:
    key = hashlib.sha256(f"{voice}|{language}|{text}".encode()).hexdigest()
    return settings.voice_cache_dir / key[:2] / f"{key}.mp3"


def speech_providers() -> list[str]:
    """Who reads text aloud, best first: Murf (if MURF_API_KEY is set), then the listening provider, then OpenAI."""
    chain = ["murf"] if settings.murf_api_key else []
    main = provider()
    if main:
        chain.append(main)
    if main == "sarvam" and ai_service.ai_enabled():
        chain.append("openai")
    return chain


def _voice_signature(name: str, language: str = "") -> str:
    if name == "murf":
        try:
            voice = murf_voice_for(language) or ""  # the voice is part of the key: a new voice never replays old audio
        except AIError:
            voice = ""
        return f"murf:gen3:{voice}:{settings.MURF_RATE}:{settings.MURF_PITCH}"
    if name == "sarvam":
        return (f"sarvam:{settings.SARVAM_TTS_MODEL}:{settings.SARVAM_TTS_SPEAKER}:"
                f"{settings.SARVAM_TTS_PACE}:{settings.SARVAM_TTS_TEMPERATURE}")
    return f"openai:{settings.AI_TTS_MODEL}:{settings.AI_TTS_VOICE}"


_SPEAKERS = {"murf": _murf_speech, "sarvam": _sarvam_speech,
             "openai": lambda text, language: ai_service.synthesize_speech(text, language)}


def cached_speech(text: str, language: str) -> bytes | None:
    chain = speech_providers()
    if not chain:
        return None
    path = _cache_path(text, language, _voice_signature(chain[0], language))
    return path.read_bytes() if path.exists() else None


def synthesize(text: str, language: str) -> bytes:
    """Text -> MP3, from the cache when possible. If the preferred voice fails, the next provider is tried."""
    chain = speech_providers()
    if not chain:
        raise AIError(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=NOT_CONFIGURED)
    first = _cache_path(text, language, _voice_signature(chain[0], language))
    if first.exists():
        return first.read_bytes()
    error = None
    for name in chain:
        try:
            audio = _SPEAKERS[name](text, language)
        except AIError as exc:
            error = exc
            if name == chain[-1] or (exc.status_code == 422 and name == "sarvam"):
                raise
            logger.warning("%s speech failed (%s); trying the next voice", name, exc.detail)
            continue
        path = _cache_path(text, language, _voice_signature(name, language))
        try:
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(audio)
        except OSError:
            logger.warning("Could not write the voice cache at %s", path.parent)
        logger.info("speech %s %s: %d chars -> %d bytes", name, language, len(text), len(audio))
        return audio
    raise error  # pragma: no cover - the loop always returns or raises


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
    return transcribe_detect(content, filename, mime_type, language)[0]


SUPPORTED = ("en", "te", "hi", "ta", "kn", "ml")


def spoken_language(text: str, heard: str | None, fallback: str) -> str:
    """Which of the six languages was spoken: the script of the transcript is the surest sign (Telugu letters mean
    Telugu), then what the speech service heard, then the fallback."""
    script = ai_service.detect_script_language(text)
    if script:
        return script
    if heard in SUPPORTED:
        return heard
    return "en" if text.strip() else fallback


def transcribe_detect(content: bytes, filename: str, mime_type: str, language: str | None,
                      fallback: str = "en") -> tuple[str, str]:
    """Speech -> (text, spoken language). language=None recognises the language automatically, so people can speak
    whichever language they like; otherwise the given language is used."""
    name = provider()
    if name is None:
        raise AIError(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=NOT_CONFIGURED)
    if name == "sarvam":
        try:
            try:
                text, heard = _sarvam_transcript(content, filename, mime_type, language)
            except AIError as exc:
                if language or exc.status_code != 422:
                    raise
                # A model without language recognition rejects "unknown": transcribe in the fallback language instead.
                logger.warning("Sarvam could not auto-detect the language; transcribing as %s", fallback)
                text, heard = _sarvam_transcript(content, filename, mime_type, fallback)
            return text, language or spoken_language(text, heard, fallback)
        except AIError as exc:
            if not _fallback_available() or exc.status_code == 422:
                raise
            logger.warning("Sarvam transcription failed (%s); trying OpenAI", exc.detail)
    text = ai_service.transcribe_audio(content, filename, mime_type, language)
    return text, language or spoken_language(text, None, fallback)


def status_info() -> dict:
    """What the interface needs to know: who speaks, and whether the server should do the listening."""
    name = provider()
    # Sarvam understands Indian speech better than browser recognition and works in every browser.
    return {"voice_provider": name or "none", "voice_input": "server" if name == "sarvam" else "browser",
            "voice_output": bool(speech_providers())}
