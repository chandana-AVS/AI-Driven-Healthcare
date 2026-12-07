"""Application configuration loaded from environment variables / .env file."""
from functools import lru_cache
from pathlib import Path

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

BASE_DIR = Path(__file__).resolve().parent.parent  # backend/


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=BASE_DIR / ".env", extra="ignore")

    APP_NAME: str = "AI Healthcare Assistant API"
    API_V1_PREFIX: str = "/api/v1"

    DATABASE_URL: str = "postgresql+psycopg2://postgres:postgres@localhost:5432/healthcare_assistant"

    JWT_SECRET_KEY: str = "CHANGE_ME_DEV_ONLY_SECRET_KEY_32_BYTES_MIN"
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 30

    MAX_UPLOAD_SIZE_MB: int = 10
    STORAGE_PATH: str = "storage/medical_documents"

    CORS_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173"

    # --- SMS / phone verification -------------------------------------------------------------
    # "static"  : no SMS is sent and the code is always OTP_STATIC_CODE (temporary, until SMS is integrated).
    # "console" : random code printed in the backend log (development).
    # "twilio"  : random code sent as a real SMS.
    SMS_PROVIDER: str = "static"
    OTP_STATIC_CODE: str = "123456"
    SMS_DEFAULT_COUNTRY_CODE: str = "+91"  # prefixed to numbers saved without a leading "+"
    TWILIO_ACCOUNT_SID: str = ""
    TWILIO_AUTH_TOKEN: str = ""
    TWILIO_FROM_NUMBER: str = ""
    OTP_LENGTH: int = 6
    OTP_EXPIRE_MINUTES: int = 5
    OTP_MAX_ATTEMPTS: int = 5            # wrong guesses allowed per code
    OTP_RESEND_COOLDOWN_SECONDS: int = 60
    OTP_MAX_PER_HOUR: int = 5            # codes sent per account per hour

    # --- AI (Milestone 2): translation, simplification, entity extraction, symptom guidance -------
    # OpenAI API key from https://platform.openai.com/api-keys (starts with "sk-"). repr=False keeps it out of logs.
    OPENAI_API_KEY: str = Field(default="", repr=False)
    AI_MODEL: str = "gpt-4o-mini"         # text translation / simplification / symptoms
    AI_VISION_MODEL: str = "gpt-4o"       # reading uploaded documents; much better at handwriting
    AI_MAX_OUTPUT_TOKENS: int = 16000    # gpt-4o-mini allows at most 16,384 output tokens
    AI_TIMEOUT_SECONDS: int = 300
    AI_DAILY_LIMIT_PER_USER: int = 100   # AI requests per user per 24 hours

    # --- Voice (Milestone 3): speech-to-text and text-to-speech -----------------------------------
    AI_TRANSCRIBE_MODEL: str = "gpt-4o-mini-transcribe"
    AI_TTS_MODEL: str = "gpt-4o-mini-tts"
    AI_TTS_VOICE: str = "coral"
    VOICE_MAX_UPLOAD_MB: int = 10

    # Sarvam AI (https://dashboard.sarvam.ai): Indian voices that sound like local speakers, and speech-to-text
    # built for Indian languages. When SARVAM_API_KEY is set it is used for voice; OpenAI stays as the fallback.
    VOICE_PROVIDER: str = "auto"          # auto = sarvam if SARVAM_API_KEY is set, else openai
    SARVAM_API_KEY: str = Field(default="", repr=False)
    SARVAM_TTS_MODEL: str = "bulbul:v3"   # v3 covers all six languages (v4-flash has no Malayalam voices yet)
    SARVAM_TTS_SPEAKER: str = "ishita"    # calm female voice; any bulbul:v3 speaker name works
    SARVAM_TTS_PACE: float = 0.9          # slightly slower than normal: easier for elderly listeners
    SARVAM_TTS_TEMPERATURE: float = 0.35  # lower = steadier, more composed delivery
    SARVAM_STT_MODEL: str = "saaras:v4"
    # Murf AI (https://murf.ai/api): studio-quality speaking voices. When MURF_API_KEY is set it reads answers aloud;
    # listening (speech-to-text) stays with Sarvam / OpenAI, because Murf only makes speech.
    MURF_API_KEY: str = Field(default="", repr=False)
    MURF_VOICE_GENDER: str = "Female"     # preferred voice when picking one per language automatically
    MURF_VOICES: str = ""                 # optional fixed voices, e.g. "te=te-IN-xyz,hi=hi-IN-abc" (see /v1/speech/voices)
    MURF_RATE: int = -8                   # -50..50; slightly slower than normal is easier for elderly listeners
    MURF_PITCH: int = 0                   # -50..50
    VOICE_CACHE_DIR: str = "storage/voice_cache"  # generated speech, reused for identical text

    # --- Medication reminders (Milestone 3) -------------------------------------------------------
    # Reminder times are wall-clock times for the patient. India has one time zone and no daylight saving,
    # so a fixed offset (IST = UTC+5:30) is exact and needs no time-zone database.
    LOCAL_UTC_OFFSET_MINUTES: int = 330
    MISSED_DOSE_GRACE_MINUTES: int = 60   # a dose not marked within this time is "missed"; caregivers are told
    REMINDER_SWEEP_SECONDS: int = 60      # how often the background check runs; 0 switches it off
    EMERGENCY_ALERTS_PER_HOUR: int = 5

    @property
    def ai_api_key(self) -> str:
        return self.OPENAI_API_KEY.strip().strip('"').strip("'")

    @property
    def sarvam_api_key(self) -> str:
        return self.SARVAM_API_KEY.strip().strip('"').strip("'")

    @property
    def murf_api_key(self) -> str:
        return self.MURF_API_KEY.strip().strip('"').strip("'")

    @property
    def voice_cache_dir(self) -> Path:
        path = Path(self.VOICE_CACHE_DIR)
        return path if path.is_absolute() else BASE_DIR / path

    @property
    def cors_origins_list(self) -> list[str]:
        return [o.strip() for o in self.CORS_ORIGINS.split(",") if o.strip()]

    @property
    def max_upload_bytes(self) -> int:
        return self.MAX_UPLOAD_SIZE_MB * 1024 * 1024

    @property
    def storage_dir(self) -> Path:
        path = Path(self.STORAGE_PATH)
        return path if path.is_absolute() else BASE_DIR / path


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
