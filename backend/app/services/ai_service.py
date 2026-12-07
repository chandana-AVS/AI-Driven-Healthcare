"""OpenAI-powered medical language engine (Milestone 2).

All model calls go through `run_structured`, which asks the OpenAI Responses API for JSON matching a Pydantic model
(structured outputs) and turns API problems into clear HTTP errors. Tests replace `_client` / the task functions with
fakes, so they never call the API.
"""
import base64
import logging
import re
from contextlib import contextmanager
from datetime import timedelta
from functools import lru_cache
from typing import TypeVar

import openai
from fastapi import HTTPException, status
from openai import OpenAI
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.config import settings
from app.models import AuditLog, User
from app.models.enums import LANGUAGE_NAMES, TextType
from app.models.mixins import utcnow
from app.utils.image_prep import prepare_image
from app.schemas.ai import (
    ChatReply,
    ContentTranslation,
    DocumentInsight,
    ExtractionResult,
    SimplificationResult,
    SymptomGuidance,
    TranslationResult,
)

logger = logging.getLogger("ai")
T = TypeVar("T", bound=BaseModel)

NOT_CONFIGURED = "AI features are not configured. Set OPENAI_API_KEY in backend/.env and restart the backend."


class AIError(HTTPException):
    pass


def ai_enabled() -> bool:
    return bool(settings.ai_api_key)


@lru_cache
def _client() -> OpenAI:
    return OpenAI(api_key=settings.ai_api_key, timeout=settings.AI_TIMEOUT_SECONDS, max_retries=2)


def language_name(code: str) -> str:
    info = LANGUAGE_NAMES.get(code, {"name": code, "native": code})
    return f"{info['name']} ({info['native']})"


def _to_openai_content(content: list[dict]) -> list[dict]:
    """Convert the internal content blocks (text / image / document) into Responses API input parts."""
    parts = []
    for block in content:
        if block["type"] == "text":
            parts.append({"type": "input_text", "text": block["text"]})
        elif block["type"] == "image":
            src = block["source"]
            parts.append({"type": "input_image", "detail": "high",
                          "image_url": f"data:{src['media_type']};base64,{src['data']}"})
        elif block["type"] == "document":
            src = block["source"]
            parts.append({"type": "input_file", "filename": "medical_document.pdf",
                          "file_data": f"data:{src['media_type']};base64,{src['data']}"})
    return parts


@contextmanager
def openai_errors(model: str):
    """Turn every OpenAI SDK error into an AIError with a message the user (or the admin) can act on."""
    try:
        yield
    except openai.AuthenticationError:
        logger.error("OpenAI rejected the API key (401)")
        raise AIError(status_code=503, detail="OpenAI rejected the API key. Create a new key at "
                                              "https://platform.openai.com/api-keys, put it in OPENAI_API_KEY and restart.")
    except openai.PermissionDeniedError:
        logger.error("OpenAI permission denied for model %s (403)", model)
        raise AIError(status_code=503, detail=f"This OpenAI key cannot use the model '{model}'. "
                                              "Check the key's project permissions or change the model setting.")
    except openai.RateLimitError as exc:
        quota = "insufficient_quota" in str(exc)
        logger.error("OpenAI rate limit / quota: %s", exc)
        raise AIError(status_code=503, detail="The OpenAI account has no credit left. Add billing at "
                                              "https://platform.openai.com/settings/organization/billing."
                      if quota else "OpenAI rate limit reached. Please try again in a minute.")
    except openai.NotFoundError:
        logger.error("OpenAI model not found: %s", model)
        raise AIError(status_code=503, detail=f"OpenAI model '{model}' was not found. Check the model setting in backend/.env.")
    except openai.BadRequestError as exc:
        logger.error("OpenAI bad request: %s", exc)
        raise AIError(status_code=422, detail="OpenAI could not process this input. Try a smaller or clearer file.")
    except (openai.APITimeoutError, openai.APIConnectionError):
        logger.exception("Could not reach OpenAI")
        raise AIError(status_code=504, detail="Could not reach the AI service. Check the internet connection and try again.")
    except openai.APIError:
        logger.exception("OpenAI request failed")
        raise AIError(status_code=502, detail="The AI service returned an error. Please try again.")


def run_structured(system: str, content: list[dict], output: type[T], *, max_tokens: int | None = None,
                   model: str | None = None, temperature: float = 0.2) -> T:
    """Call OpenAI and return a validated instance of `output`."""
    if not ai_enabled():
        raise AIError(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=NOT_CONFIGURED)

    model = model or settings.AI_MODEL
    params = dict(
        model=model,
        instructions=system,
        input=[{"role": "user", "content": _to_openai_content(content)}],
        text_format=output,
        max_output_tokens=min(max_tokens or settings.AI_MAX_OUTPUT_TOKENS, settings.AI_MAX_OUTPUT_TOKENS),
    )
    if model.startswith(("gpt-4", "gpt-3.5")):
        params["temperature"] = temperature  # low = faithful, repeatable output; reasoning models do not accept it

    try:
        with openai_errors(model):
            response = _client().responses.parse(**params)
    except ValueError as exc:  # pydantic ValidationError: truncated or garbled JSON (e.g. the model got stuck repeating)
        logger.error("OpenAI returned invalid structured output for %s: %s", output.__name__, str(exc)[:200])
        raise AIError(status_code=502, detail="The AI answer was cut short or garbled. Please try again.")

    if response.status == "incomplete":
        reason = getattr(response.incomplete_details, "reason", None)
        if reason == "content_filter":
            raise AIError(status_code=422, detail="The AI declined to process this content.")
        raise AIError(status_code=502, detail="The AI response was cut short. Try a shorter text or document.")

    parsed = response.output_parsed
    if parsed is None:  # model refused or returned no structured output
        raise AIError(status_code=422, detail="The AI could not produce a structured answer for this input.")

    if response.usage:
        logger.info("OpenAI %s %s: input=%s output=%s tokens", model, output.__name__,
                    response.usage.input_tokens, response.usage.output_tokens)
    return parsed


# ----------------------------------------------------------------------------- usage limit
def enforce_daily_limit(db: Session, user: User) -> None:
    since = utcnow() - timedelta(hours=24)
    used = (db.query(AuditLog)
            .filter(AuditLog.actor_id == user.id, AuditLog.action.like("AI\\_%", escape="\\"), AuditLog.created_at >= since)
            .count())
    if used >= settings.AI_DAILY_LIMIT_PER_USER:
        raise HTTPException(status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                            detail=f"Daily AI limit reached ({settings.AI_DAILY_LIMIT_PER_USER} requests). Try again tomorrow.")


# ----------------------------------------------------------------------------- prompts
BASE_RULES = """You are the medical language assistant of a healthcare platform for rural communities in India.
Your readers are patients and families who may have little schooling and no medical training.

Rules that always apply:
- Use only information in the provided text or document. Never add diagnoses, medicines, doses or results that are not there.
- Copy medicine names, strengths, doses, numbers, units and dates exactly. Never change, round or "correct" a dose.
- If something is hard to read or ambiguous, say so (list it as unclear) instead of guessing.
- Write explanations in short, everyday sentences, the way a kind community health worker would speak. Explain any medical word you must use.
- Write in the requested language using its own script. Keep medicine names in English letters; numbers as digits.
- Do not tell the patient to stop, start or change any medicine; tell them to ask their doctor.
- Use an empty string or empty list for anything that is not present.

For every medicine ALWAYS fill the picture-chart fields (form, morning, afternoon, night, food, as_needed, duration_days):
- Dose patterns: 1-0-1 -> morning "1", night "1"; 1-1-1 -> all three "1"; 0-0-1 -> night "1"; ½-0-½ -> morning "½", night "½".
- OD / once a day -> morning "1" (night "1" instead if HS, bedtime or night is written).
- BD / twice a day -> morning "1" and night "1". TDS / thrice a day -> morning, afternoon and night "1".
- HS -> night only. For syrups or drops use the written amount, e.g. "5 ml" or "2 drops", in each slot.
- SOS / when needed -> as_needed true and leave the three slots empty.
- food: AC / before meals -> "before"; PC / after meals / after food -> "after"; empty if not written.
- duration_days: "x 5 days" -> 5, "1 week" -> 7, "1 month" -> 30, "3 months" -> 90; 0 if not written."""

TEXT_TYPE_HINTS = {
    TextType.PRESCRIPTION: "The text is a prescription. Keep every medicine with its dose, frequency, timing and duration.",
    TextType.DISCHARGE_SUMMARY: "The text is a hospital discharge summary. Keep diagnoses, treatment given, medicines at discharge, follow-up and warning signs.",
    TextType.INSTRUCTIONS: "The text is a set of healthcare instructions. Keep every step and its order.",
    TextType.GENERAL: "The text is general health information.",
}


def _text_block(label: str, text: str) -> dict:
    return {"type": "text", "text": f"<{label}>\n{text}\n</{label}>"}


HANDWRITING_GUIDE = """How to read Indian handwritten prescriptions:
- Abbreviations: Rx = prescription; T. / Tab = tablet; Cap = capsule; Syp / Syr = syrup; Inj = injection; Oint = ointment;
  c/o = complaints of; O/E = on examination; H/o = history of; Adv = advice; Dx = diagnosis; Ix = investigations;
  OD = once a day; BD = twice a day; TDS = three times a day; QID = four times a day; HS = at bedtime; SOS = only when needed;
  AC = before food; PC = after food; stat = immediately; x 5 days / x 1 week / x 3 month = duration.
- Dose patterns like 1-0-1 mean morning-afternoon-night (1-0-1 = morning and night; 1-0-0 = morning only; 0-0-1 = night only;
  1-1-1 = three times a day). A circled number or 'i', 'ii' before a medicine is just its list number.
- Words written beside a bracket (e.g. "after meals" next to a bracket spanning two medicines) apply to every medicine in that bracket.
- Medicine names are usually Indian brand names (e.g. Augmentin, Pan-D, Dolo, Ferium XT, Becosules, Limcee, Shelcal, Enzoflam,
  Hexigel, Zerodol, Rantac, Livogen, Bevon). Use the letter shapes to find the most likely real brand name. If you are not sure,
  write your best reading, set confidence to "low" or "medium", and add the raw reading to unclear_parts
  (e.g. "T. Fern...i - maybe Ferium XT").
- Printed letterhead text (doctor, clinic, phone, address) is not part of the prescription; mention it only in extracted_text.
- Durations are often written to the right of, or on the line below, a medicine or its dose pattern (e.g. 'x 5 days', '3 month', '1 week'); look there for every medicine and fill in duration when you find it.
- Confidence: use "high" only when every letter of the name and the dose is clearly legible. A guessed brand name is "medium" at most, and "low" when several brands would fit the letter shapes.
- Never invent a dose, frequency or duration that is not written. If a number is unreadable, leave that field empty and list it as unclear."""


_SLOT_PATTERN = re.compile(r"([0-9½¼]+)\s*[-–—]\s*([0-9½¼]+)\s*[-–—]\s*([0-9½¼]+)")
_CODE_SLOTS = {  # standard prescription abbreviations -> (morning, afternoon, night)
    "OD": (True, False, False), "QD": (True, False, False), "BD": (True, False, True), "BID": (True, False, True),
    "TDS": (True, True, True), "TID": (True, True, True), "QID": (True, True, True), "HS": (False, False, True),
}


def fill_schedules(medications: list) -> None:
    """Safety net for the picture chart: if the model left the time slots empty, derive them from the written pattern.

    The AI is asked to fill the slots itself; this deterministic pass only fills gaps, never overrides its answer.
    """
    for med in medications:
        pattern = (med.pattern or "").upper()
        if "SOS" in pattern or "PRN" in pattern:
            med.as_needed = True
        if med.as_needed or med.morning or med.afternoon or med.night:
            continue
        amount = med.dosage if med.form in ("syrup", "drops") and med.dosage else "1"
        match = _SLOT_PATTERN.search(pattern)
        if match:
            slots = [v if v not in ("0",) else "" for v in match.groups()]
            if med.form in ("syrup", "drops") and med.dosage:
                slots = [amount if v else "" for v in slots]
            med.morning, med.afternoon, med.night = slots
            continue
        for code, (m, a, n) in _CODE_SLOTS.items():
            if re.search(rf"\b{code}\b", pattern):
                med.morning, med.afternoon, med.night = (amount if m else ""), (amount if a else ""), (amount if n else "")
                break


def analyze_document_file(content: bytes, mime_type: str, document_type: str, language: str) -> DocumentInsight:
    if mime_type == "application/pdf":
        data = base64.standard_b64encode(content).decode("ascii")
        file_blocks = [{"type": "document", "source": {"type": "base64", "media_type": "application/pdf", "data": data}}]
        view_note = ""
    else:
        images, prepared_type = prepare_image(content)
        media_type = prepared_type or mime_type
        file_blocks = [{"type": "image", "source": {"type": "base64", "media_type": media_type,
                                                    "data": base64.standard_b64encode(img).decode("ascii")}}
                       for img in images]
        view_note = ("The first image is the whole page. The following images are zoomed-in, overlapping strips of the same page, "
                     "from top to bottom, so you can read small handwriting. Use them all, and do not list a line twice "
                     "because it appears in two strips.\n" if len(images) > 1 else "")
    task = (
        f"{view_note}Read this medical document (uploaded as: {document_type.replace('_', ' ').lower()}). "
        f"The target language is {language_name(language)}.\n"
        "1. Transcribe all readable text faithfully in its original language (extracted_text), line by line, keeping the "
        "layout. Handwriting may be messy: study each word carefully, and list anything you are unsure of under unclear_parts.\n"
        "2. Extract the medical entities: conditions/complaints, medicines (with dose, frequency, timing, duration), tests and "
        "results, instructions, symptoms and follow-up. Expand dose patterns like 1-0-1 into plain words.\n"
        "3. Write a short summary and a complete translation in the target language using simple words.\n"
        "4. Add a glossary for medical words and abbreviations used in the document.\n"
        "5. List danger signs that need urgent care only if the document mentions them or they clearly apply to its diagnoses.\n"
        "If the file is not a medical document, set is_medical_document to false and leave the medical fields empty."
    )
    insight = run_structured(BASE_RULES + "\n\n" + HANDWRITING_GUIDE, [*file_blocks, {"type": "text", "text": task}],
                             DocumentInsight, model=settings.AI_VISION_MODEL, temperature=0)
    fill_schedules(insight.entities.medications)
    return insight


def translate_text(text: str, target_language: str, text_type: TextType) -> TranslationResult:
    task = (f"Translate the medical text below into {language_name(target_language)}. {TEXT_TYPE_HINTS[text_type]}\n"
            "Give a faithful translation, then a simplified version a patient can follow, the key points, and a glossary.\n"
            "In the translation and simplified version:\n"
            "- Write each medicine name in English letters exactly as in the source (e.g. 'Amlodipine'), never transliterated "
            "and never mixing two scripts in one word.\n"
            "- Replace dosing abbreviations (OD, BD, TDS, QID, SOS, HS, AC, PC, Tab, Cap, Inj) with their meaning in the target "
            "language, e.g. 'BD' -> 'twice a day' in the target language.\n"
            "- Keep doses, units and numbers exactly as written (e.g. '500mg', '30 days').")
    return run_structured(BASE_RULES, [{"type": "text", "text": task}, _text_block("medical_text", text)], TranslationResult)


def simplify_text(text: str, language: str) -> SimplificationResult:
    task = (f"Explain the medical text below in very simple {language_name(language)}. Replace medical terms with everyday words, "
            "give practical guidance on what the patient should do based on this text, suggest questions to ask the doctor, "
            "and add a glossary of the medical terms.")
    return run_structured(BASE_RULES, [{"type": "text", "text": task}, _text_block("medical_text", text)], SimplificationResult)


def extract_entities(text: str, language: str) -> ExtractionResult:
    task = (f"Identify the diseases, medicines, tests, treatment instructions, symptoms and follow-up in the medical text below. "
            f"Write explanations in {language_name(language)}.\n"
            "- Include every medicine and supplement, including ORS, syrups, ointments, drops and injections.\n"
            "- Write frequency and timing in plain words (e.g. BD -> twice a day, PC -> after food, SOS -> only when needed), "
            "and expand abbreviated disease names (e.g. T2DM -> Type 2 diabetes).\n"
            "- Every advice line (diet, fluids, things to avoid, tests to repeat, when to return) is a separate instruction.")
    result = run_structured(BASE_RULES, [{"type": "text", "text": task}, _text_block("medical_text", text)], ExtractionResult)
    fill_schedules(result.entities.medications)
    return result


SYMPTOM_RULES = BASE_RULES + """

You are now giving health awareness information about symptoms. This is not a diagnosis.
- Choose urgency carefully. Use EMERGENCY for danger signs such as chest pain, difficulty breathing, fainting,
  seizures, confusion, severe bleeding, signs of stroke, very high fever in an infant, severe dehydration,
  or pregnancy with bleeding, severe pain or reduced baby movement. When unsure between two levels, choose the more urgent one.
- For EMERGENCY, the summary must first tell the person to go to the nearest hospital or call 108 now.
- List common, relevant causes only, described as possibilities to discuss with a doctor.
- Self-care advice must be safe for anyone (rest, fluids, ORS, hygiene). Never name prescription medicines or doses.
- Prefer facts from the knowledge base articles provided, when they are relevant."""


def symptom_guidance(symptoms: str, language: str, age: int | None, gender: str | None, duration: str | None,
                     knowledge: list[tuple[str, str]]) -> SymptomGuidance:
    profile = ", ".join(x for x in [f"age {age}" if age is not None else "", gender or "",
                                    f"for {duration}" if duration else ""] if x) or "not given"
    kb = "\n\n".join(f"### {title}\n{body[:2500]}" for title, body in knowledge) or "(no matching articles)"
    task = (f"Write the answer in {language_name(language)}. Person: {profile}.\n"
            "Give awareness information about these symptoms: urgency level and reason, a short summary, possible causes, "
            "safe self-care, when to see a doctor, emergency signs and prevention.")
    content = [_text_block("knowledge_base", kb), {"type": "text", "text": task}, _text_block("symptoms", symptoms)]
    return run_structured(SYMPTOM_RULES, content, SymptomGuidance)


def translate_content(title: str, body: str, target_language: str) -> ContentTranslation:
    task = (f"Translate this health education article into {language_name(target_language)} for rural readers. "
            "Keep the meaning and structure (paragraphs, lists) and use simple everyday words. Translate the title too.")
    content = [{"type": "text", "text": task}, _text_block("title", title), _text_block("body", body)]
    # Indian scripts need several tokens per character; this leaves ample room but stops a runaway repetition loop early.
    limit = 1500 + 4 * (len(title) + len(body))
    try:
        return run_structured(BASE_RULES, content, ContentTranslation, max_tokens=limit)
    except AIError as exc:
        if exc.status_code != 502:
            raise
        logger.warning("Retrying translation of '%s' into %s", title[:60], target_language)
        return run_structured(BASE_RULES, content, ContentTranslation, max_tokens=limit, temperature=0)


# ----------------------------------------------------------------------------- chatbot
CHAT_RULES = """You are the friendly health helper chatbot of "Sehat Saathi" (health companion), a healthcare app for rural communities in India.
You talk with patients, families, ASHA workers and nurses who may have little schooling and no medical training.

How to answer:
- Reply in the language chosen by the final instruction, written in that language's own script (Devanagari for Hindi,
  Telugu script for Telugu, and so on). Medicine names and codes like BD may stay in English letters.
- Speak the way a kind community health worker does: short, warm,
  everyday sentences. Usually 2-6 sentences; use simple numbered or dashed lines only when listing steps. No markdown.
- Give general health awareness: what symptoms may mean, hygiene, nutrition, pregnancy and child care, vaccination,
  common illnesses, how to take medicines as the doctor wrote, and how to use this app (upload a prescription photo
  in Documents, see it explained and as a picture medicine chart, translate text in the AI Assistant, keep medical
  history, share records with a care team, set medicine reminders in Medicines and add family as caregivers who
  get an SMS for a missed dose, ask by voice on the Voice page, find first aid, helplines and nearby hospitals on
  the Emergency page, and read health lessons for mothers, children and elders on the Learn page).
- You are not a doctor. Never diagnose, and never name prescription medicines or doses for the user to take.
  Never tell anyone to stop, start or change a medicine; tell them to ask their doctor. Safe self-care (rest,
  fluids, ORS, hygiene) is fine.
- Danger signs (chest pain, trouble breathing, fainting, fits, confusion, heavy bleeding, stroke signs, very high
  fever in a baby, severe dehydration, pregnancy with bleeding or severe pain, thoughts of self-harm): set
  is_emergency true and start the reply by telling them to call 108 or go to the nearest hospital now.
- Prefer facts from the knowledge base articles provided, when they are relevant.
- Politely steer off-topic questions back to health. If you are unsure, say so and suggest seeing a health worker.
- suggestions: 2-3 short follow-up questions the user may want to ask next. Write them in the SAME language and
  script as the reply (never English unless the requested language is English).

Prescription codes, explained exactly (the three numbers are morning-afternoon-night tablets; count only the non-zero ones):
- 1-0-1 = 2 times a day: 1 in the morning, none in the afternoon, 1 at night. 1-1-1 = 3 times a day. 1-0-0 = once, morning.
  0-0-1 = once, night. ½-0-½ = half a tablet morning and night.
- OD = once a day. BD = twice a day (morning and night). TDS = three times a day. QID = four times a day.
  HS = at bedtime. SOS = only when needed. AC = before food. PC = after food. Stat = right away."""


# Unicode blocks of the supported Indian scripts (Devanagari is read as Hindi).
_SCRIPT_RANGES = {"hi": (0x0900, 0x097F), "ta": (0x0B80, 0x0BFF), "te": (0x0C00, 0x0C7F),
                  "kn": (0x0C80, 0x0CFF), "ml": (0x0D00, 0x0D7F)}


def detect_script_language(text: str) -> str | None:
    """The supported language whose script the text is mostly written in, or None for English letters / no letters."""
    counts = {code: 0 for code in _SCRIPT_RANGES}
    latin = 0
    for ch in text:
        cp = ord(ch)
        if ch.isascii():
            latin += ch.isalpha()
            continue
        for code, (lo, hi) in _SCRIPT_RANGES.items():
            if lo <= cp <= hi:
                counts[code] += 1
                break
    code, count = max(counts.items(), key=lambda kv: kv[1])
    # Indian-script letters take about as many code points as English ones, so "mostly" = at least as many.
    return code if count and count >= latin * 0.5 else None


def _language_instruction(message: str, default: str, previous_reply: str | None, auto: bool = False) -> str:
    def name(code: str) -> str:
        info = LANGUAGE_NAMES.get(code, {"name": code, "native": code})
        script = "" if code == "en" else f", in {info['name']} script like \"{info['native']}\", not in English letters"
        return f"{info['name']}{script}"

    detected = detect_script_language(message)
    if detected:
        return (f"The user wrote this message in {LANGUAGE_NAMES[detected]['name']}. Write the reply and the suggestions in "
                f"{name(detected)}, unless user_message itself asks for a different language: then use that one.")
    if auto:
        # Automatic language: answer in the language the user actually used, whatever the app is set to.
        return ("First set reply_language, then write the reply and the suggestions in that language. Reply in the "
                "language the user is speaking in user_message, not in a fixed app language:\n"
                "1. LANGUAGE REQUEST (always wins): if user_message asks for a language (\"in English\", \"Telugu lo "
                "cheppu\", \"hindi mein batao\"), use that one; if it is only such a request, answer the previous "
                "question again in that language.\n"
                "2. Otherwise work out the language of user_message itself. Plain English -> English. An Indian language "
                "typed in English letters (for example \"naaku jwaram undi\" = Telugu, \"mujhe bukhar hai\" = Hindi, "
                "\"enakku kaichal\" = Tamil, \"nanage jvara ide\" = Kannada, \"enikku pani undu\" = Malayalam) -> that "
                "language, written in its own script. English medicine names inside an Indian-language sentence do not "
                "make it English.\n"
                f"3. Only if user_message is too short to tell (\"ok\", \"hmm\", a name), use {name(default)}.\n"
                "Never refuse or apologise about a language: all six (English, Telugu, Hindi, Tamil, Kannada, Malayalam) "
                "are supported.")
    # The conversation moved away from the app language (the user asked for another one): stay there.
    current = default
    if previous_reply is not None:
        current = detect_script_language(previous_reply) or "en"
    fallback = (f"2. Otherwise keep the language the conversation is in now: {name(current)} (the user switched to it "
                "earlier), even if the message is a short greeting or is typed in English letters.\n"
                if current != default else
                f"2. Otherwise use the user's selected app language: {name(default)}, even if the message is a short "
                "greeting or is typed in English letters.\n")
    return ("First set reply_language, then write the reply and the suggestions in that language:\n"
            "1. LANGUAGE REQUEST (always wins): if user_message names a language the user wants, such as \"in English\", "
            "\"english please\", \"reply in Telugu\", \"Telugu lo cheppu\", \"hindi mein batao\", use that language. "
            "If user_message is only such a request, answer the previous question again (or greet again) in that language.\n"
            + fallback +
            "Never refuse or apologise about a language: all six (English, Telugu, Hindi, Tamil, Kannada, Malayalam) are supported.")


VOICE_STYLE = ("This answer will be SPOKEN ALOUD to someone who may not read. Use 2-4 short, warm spoken sentences. "
               "No lists, no numbering, no brackets, no symbols or abbreviations; say numbers as a person would say them. "
               "Suggestions must be short questions a person would say out loud.")


def chat_reply(messages: list[tuple[str, str]], language: str, knowledge: list[tuple[str, str]],
               voice: bool = False, auto_language: bool = False) -> ChatReply:
    """Answer the last user message, given the recent conversation as (role, text) pairs.

    Reply language: a language the user asks for > the script the user typed in > the selected app language.
    With auto_language the language of the message itself wins over the app language (`language` is the fallback)."""
    history = "\n\n".join(f"{'User' if role == 'user' else 'Assistant'}: {text}" for role, text in messages[:-1])
    kb = "\n\n".join(f"### {title}\n{body[:2000]}" for title, body in knowledge) or "(no matching articles)"
    content = [
        _text_block("knowledge_base", kb),
        _text_block("conversation_so_far", history or "(this is the first message)"),
        _text_block("user_message", messages[-1][1]),
    ]
    previous_reply = next((text for role, text in reversed(messages[:-1]) if role == "assistant"), None)
    content.append({"type": "text", "text": _language_instruction(messages[-1][1], language, previous_reply, auto_language)})
    if voice:
        content.append({"type": "text", "text": VOICE_STYLE})
    return run_structured(CHAT_RULES, content, ChatReply, max_tokens=2000, temperature=0.4)


# ----------------------------------------------------------------------------- voice (Milestone 3)
# Short context so the transcriber expects health words and Indian medicine names, in the speaker's language.
TRANSCRIBE_PROMPT = ("A patient in rural India asks a health question, possibly mixing English medicine names such as "
                     "Paracetamol, Dolo, Metformin, ORS, BP, sugar, into {language}.")


_working_audio_model: dict[str, str] = {}  # "tts" / "stt" -> a model this API key is allowed to use


def _audio_models(kind: str, configured: str, fallbacks: tuple[str, ...]) -> list[str]:
    """Models to try, best first: the one that worked last time, the configured one, then widely available ones."""
    return list(dict.fromkeys([_working_audio_model.get(kind, configured), configured, *fallbacks]))


def _model_unavailable(exc: AIError) -> bool:
    return exc.status_code == 503 and ("cannot use the model" in exc.detail or "was not found" in exc.detail)


AUTO_TRANSCRIBE_PROMPT = ("A patient in rural India asks a health question in English, Telugu, Hindi, Tamil, Kannada or "
                          "Malayalam, possibly mixing in English medicine names such as Paracetamol, Dolo, Metformin, "
                          "ORS, BP, sugar. Write Indian languages in their own script.")


def transcribe_audio(content: bytes, filename: str, mime_type: str, language: str | None) -> str:
    """Speech to text. The language hint makes Indian languages much more accurate and keeps their own script.
    language=None lets the model recognise the spoken language by itself."""
    if not ai_enabled():
        raise AIError(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=NOT_CONFIGURED)
    models = _audio_models("stt", settings.AI_TRANSCRIBE_MODEL, ("whisper-1",))
    hint = ({"language": language, "prompt": TRANSCRIBE_PROMPT.format(language=language_name(language))} if language
            else {"prompt": AUTO_TRANSCRIBE_PROMPT})
    for i, model in enumerate(models):
        try:
            with openai_errors(model):
                result = _client().audio.transcriptions.create(
                    model=model, file=(filename, content, mime_type), response_format="json", **hint,
                )
        except AIError as exc:
            if _model_unavailable(exc) and i < len(models) - 1:
                continue
            if _model_unavailable(exc):
                raise AIError(status_code=503, detail="Voice input through the server is not enabled for this OpenAI project "
                                                      "(no speech-to-text model access). Use a browser with built-in speech "
                                                      "recognition, such as Chrome, or enable a transcription model for the project.")
            raise
        _working_audio_model["stt"] = model
        text = (getattr(result, "text", None) or "").strip()
        logger.info("OpenAI %s transcription: %d bytes audio -> %d chars", model, len(content), len(text))
        return text
    return ""


def synthesize_speech(text: str, language: str) -> bytes:
    """Text to speech (MP3). Newer voice models also get instructions for a calm tone and natural pronunciation."""
    if not ai_enabled():
        raise AIError(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=NOT_CONFIGURED)
    instructions = (f"Speak in {language_name(language)} with natural Indian pronunciation. Calm, warm and reassuring, "
                    "like a kind nurse talking to an elderly patient. Speak slowly and clearly, with short pauses between "
                    "sentences. Say medicine names in English.")
    models = _audio_models("tts", settings.AI_TTS_MODEL, ("tts-1-hd", "tts-1"))  # -hd: clearer audio
    for i, model in enumerate(models):
        params = dict(model=model, input=text, response_format="mp3", speed=0.95,
                      voice=settings.AI_TTS_VOICE if model.startswith("gpt-") else "nova")
        if model.startswith("gpt-"):
            params["instructions"] = instructions  # tts-1 does not accept instructions
        try:
            with openai_errors(model):
                response = _client().audio.speech.create(**params)
        except AIError as exc:
            if _model_unavailable(exc) and i < len(models) - 1:
                continue
            raise
        _working_audio_model["tts"] = model
        audio = response.read() if hasattr(response, "read") else response.content
        logger.info("OpenAI %s speech: %d chars -> %d bytes", model, len(text), len(audio))
        return audio
    return b""
