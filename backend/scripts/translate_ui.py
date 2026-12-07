"""Translate the frontend interface text (frontend/src/i18n/en/*.json) into the supported Indian languages.

Usage (from backend/, needs OPENAI_API_KEY):
    python -m scripts.translate_ui                 # translate only keys that are missing in each language
    python -m scripts.translate_ui --langs te hi   # only some languages
    python -m scripts.translate_ui --force         # re-translate everything

Output: frontend/src/i18n/locales/<lang>.json. Placeholders such as {name} are checked after translation; a string
whose placeholders do not match is retried once and otherwise left out (the app then falls back to English).
"""
import argparse
import json
import re
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from openai import OpenAI

from app.config import settings
from app.models.enums import LANGUAGE_NAMES

FRONTEND = Path(__file__).resolve().parents[2] / "frontend" / "src" / "i18n"
BATCH = 70
PLACEHOLDER = re.compile(r"\{[a-zA-Z_]+\}")

SYSTEM = """You translate the user interface of a healthcare app for rural patients, ASHA workers and nurses in India.
Translate each JSON value into {language}. Rules:
- Use simple, warm, everyday words that a villager with little schooling understands. Prefer common spoken words over
  formal or Sanskritised vocabulary. Keep it short: these are buttons, labels and short messages.
- Use the {language} script. Keep these exactly as they are: placeholders in curly braces like {{name}}, numbers,
  the phone number 108, medicine abbreviations (OD, BD, TDS, SOS, ORS, HbA1c), "AI", "PDF", "OTP", "SMS", emojis,
  technical names like OPENAI_API_KEY and backend/.env, and example medicine names.
- "Sehat Saathi" is the app name: write it in the target script as it sounds (do not translate it).
- Keep the same keys. Return only a JSON object mapping each key to its translation."""


def load_english() -> dict[str, str]:
    english: dict[str, str] = {}
    for path in sorted((FRONTEND / "en").glob("*.json")):
        english.update(json.loads(path.read_text(encoding="utf-8")))
    return english


def placeholders_ok(source: str, translated: str) -> bool:
    return sorted(PLACEHOLDER.findall(source)) == sorted(PLACEHOLDER.findall(translated))


def translate_batch(client: OpenAI, language: str, batch: dict[str, str]) -> dict[str, str]:
    response = client.chat.completions.create(
        model=settings.AI_VISION_MODEL,  # gpt-4o: noticeably better than mini for natural Indian-language wording
        temperature=0.2,
        response_format={"type": "json_object"},
        messages=[{"role": "system", "content": SYSTEM.format(language=language)},
                  {"role": "user", "content": json.dumps(batch, ensure_ascii=False)}],
    )
    data = json.loads(response.choices[0].message.content)
    return {k: v for k, v in data.items() if k in batch and isinstance(v, str) and v.strip()}


def translate_language(client: OpenAI, code: str, english: dict[str, str], force: bool) -> tuple[str, int, list[str]]:
    out_path = FRONTEND / "locales" / f"{code}.json"
    existing = {} if force or not out_path.exists() else json.loads(out_path.read_text(encoding="utf-8"))
    existing = {k: v for k, v in existing.items() if k in english}  # drop keys that no longer exist
    todo = {k: v for k, v in english.items() if k not in existing}
    language = f"{LANGUAGE_NAMES[code]['name']} ({LANGUAGE_NAMES[code]['native']})"
    rejected: list[str] = []
    items = list(todo.items())
    for start in range(0, len(items), BATCH):
        batch = dict(items[start:start + BATCH])
        result = translate_batch(client, language, batch)
        retry = {k: v for k, v in batch.items() if k not in result or not placeholders_ok(v, result[k])}
        if retry:
            result.update(translate_batch(client, language, retry))
        for key, source in batch.items():
            if key in result and placeholders_ok(source, result[key]):
                existing[key] = result[key]
            else:
                rejected.append(key)
    ordered = {k: existing[k] for k in english if k in existing}
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(ordered, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return code, len(todo) - len(rejected), rejected


def main() -> None:
    parser = argparse.ArgumentParser(description="Translate the frontend interface text")
    parser.add_argument("--langs", nargs="*", default=["te", "hi", "ta", "kn", "ml"])
    parser.add_argument("--force", action="store_true")
    args = parser.parse_args()
    if not settings.ai_api_key:
        sys.exit("OPENAI_API_KEY is not set in backend/.env")
    client = OpenAI(api_key=settings.ai_api_key, timeout=settings.AI_TIMEOUT_SECONDS, max_retries=2)
    english = load_english()
    print(f"{len(english)} English strings")
    with ThreadPoolExecutor(max_workers=len(args.langs)) as pool:
        for code, done, rejected in pool.map(lambda c: translate_language(client, c, english, args.force), args.langs):
            print(f"  {code}: translated {done} new strings" + (f"; kept English for {rejected}" if rejected else ""))


if __name__ == "__main__":
    main()
