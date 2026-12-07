# Milestone 3 — Voice-Based Healthcare Guidance & Medication Management (Weeks 5–6)

Milestone 3 turns the platform into a daily companion: patients can ask health questions by voice in their own
language, get reminded to take their medicines (and have family told by SMS if they miss one), find emergency help
and first aid in seconds, learn about mother, child, elder and preventive care, and see personal health suggestions.

## Requirement coverage

| Requirement | Where it is implemented |
|---|---|
| **Voice assistance** | |
| Speech-to-text | Browser speech recognition (Chrome/Edge/Android, all six languages, live words while speaking); server fallback `POST /ai/voice/transcribe` (OpenAI transcription) for other browsers — `components/voice.jsx` `useVoiceInput` |
| Text-to-speech | `POST /ai/voice/speak` returns MP3 from OpenAI (`gpt-4o-mini-tts`, automatic fallback to `tts-1`); cached in the browser; falls back to the device voice. “Listen” buttons on answers, articles, first aid, reminders |
| Voice-based health queries | **Voice** page (`/voice`): tap the orb, speak, hear the answer. `POST /ai/chat` with `mode: "voice"` gives short, spoken-style answers; emergencies show a call-108 banner. A mic button is also in the chat widget |
| Regional language support | Speak in English, Telugu, Hindi, Tamil, Kannada or Malayalam (chips on the voice stage); answers and speech in the same language; whole new interface translated; caregiver SMS in the caregiver's own language |
| **Medication reminders** | |
| Medicine scheduling | **Medicines** page (`/medications`): name, dose, type, times, food, start/end date, “only when needed”. `GET/POST/PATCH/DELETE /patients/me/medications`. **Set reminders** on an explained prescription imports every AI-found medicine (`POST …/medications/bulk`) after the patient checks the times |
| Reminder notifications | On every page a calm reminder card with a soft chime appears when a dose is due (Taken / Later / Skip, read aloud); system notifications when allowed. The app polls `GET /patients/me/medications/today` each minute |
| Missed medication alerts | A dose not marked within `MISSED_DOSE_GRACE_MINUTES` (60) is **missed**: a background sweep records it, adds an in-app notification (bell in the header) and shows it on the timeline; it can still be marked “taken late”. 7-day adherence chart |
| Caregiver notifications | Caregivers (name, relation, phone, SMS language, two switches) get one SMS per missed dose time, in their language. Per-medicine opt-out. Verified health workers with an active grant can view adherence (`GET /patients/{id}/medications/today`) |
| **Emergency information** | **Emergency** page (`/emergency`), public — no login needed |
| First aid guidance | 12 guides (heart attack, stroke, CPR, bleeding, choking, burns, snake bite, fits, heat stroke, poisoning, fractures, animal bites) with do / don't steps, read aloud |
| Emergency contact information | National helplines (108, 112, 102, 104, 1098, 181, 14416, 101) as one-tap calls; the patient's own emergency contact and caregivers |
| Nearby healthcare facilities | “Find near me”: hospitals, clinics and pharmacies from OpenStreetMap, nearest first, with call and directions, plus a map |
| Ambulance contact assistance | Large call-108 button; “what to tell the operator” checklist with your location (copy / share by SMS); **Alert my family** sends an SMS with a map link to caregivers and the emergency contact (`POST /patients/me/emergency/alert`, max 5 per hour) |
| **Health education** | **Learn** page (`/learn`) with four topics: Preventive care, Mother's health, Child health, Elder care — key messages plus articles from the knowledge base, each with “Listen”. 17 new reviewed-style articles (`scripts/seed_education.py`) translated into all five Indian languages |
| **AI recommendation engine** | “For you” on the patient dashboard (`GET /recommendations`) |
| Personalized health content | Knowledge-base articles ranked for the patient's conditions (from their AI-read documents), age, gender and season, each with the reason it was picked |
| Relevant health awareness tips | 4–6 AI-written personal tips in the patient's language (`POST /recommendations/refresh`), cached per day and refreshed when the signals change; seasonal tips when AI is off |
| Follow-up recommendations | Doctor's follow-up advice from documents, medicine courses ending soon, low adherence, medicines not yet set as reminders, missing caregiver / emergency contact, yearly BP & sugar screening after 30 |

## How it works

**Reminders and missed doses.** Times are local wall-clock times (`LOCAL_UTC_OFFSET_MINUTES`, IST by default; India
has no daylight saving, so no time-zone database is needed). A dose is *upcoming* before its time, *due* for the
grace period, then *missed*. `medication_service.sweep()` runs every `REMINDER_SWEEP_SECONDS` in a background thread
(and also whenever the patient's day is loaded). It is idempotent: a unique key per dose and an `IntegrityError` guard
mean that several workers never send the same SMS twice. Adding a medicine — or changing its times — never counts
doses that were already overdue (`tracking_from`), so nobody gets an alert for a dose that did not exist yet. After
server downtime, SMS are only sent for doses missed in the last 6 hours.

**Voice.** Browser recognition is preferred because it is free, instant and shows the words as you speak. If the
browser has none (e.g. Firefox), the audio is recorded and sent to the server. Recording stops by itself after a
pause in speech. Speech output uses the server's neural voice, so Indian languages sound natural even on phones with
no Telugu or Kannada voice installed.

**Recommendations.** Rules always work without AI. The AI only sees de-identified signals (age, gender, condition and
medicine names, season, adherence %), never names or documents.

## Data model (migration 0005)

- `medication_schedules`: patient, name, dosage, form, food, instructions, `times` ("08:00,20:00"), as_needed,
  start/end date, is_active, notify_caregivers, tracking_from, source_document_id.
- `medication_dose_logs`: schedule, date, time, status TAKEN / SKIPPED / MISSED, caregivers_notified. Unique per dose.
- `caregivers`: patient, name, relation, phone, language_code, notify_missed_doses, notify_emergency.
- `notifications`: user, kind, params (the interface writes the sentence in the reader's language), read_at.
- `health_recommendations`: cached AI tips per user and language.

## Setup

```powershell
cd backend
.\venv\Scripts\alembic upgrade head
.\venv\Scripts\python -m scripts.seed_education --publish --translate te hi ta kn ml
```

Real SMS to caregivers needs `SMS_PROVIDER=twilio` (with the `TWILIO_*` values); with `static` or `console` the
messages are only written to the backend log. New settings are listed in `backend/.env.example`.

**Voice provider: Sarvam AI (recommended).** Add `SARVAM_API_KEY` to `backend/.env` and restart. Speech then uses
Sarvam's Bulbul voices (`bulbul:v3`, speaker `ishita`, pace 0.9, low temperature for a calm, steady delivery), which
are trained on Indian speakers and sound natural in all six languages; listening uses Saaras speech-to-text in every
browser. OpenAI remains the automatic fallback. Try other voices with `SARVAM_TTS_SPEAKER` (e.g. `kavya`, `priya`,
`shruti`, or a male voice such as `shubh`); the voice cache is keyed by these settings, so a change takes effect at once.

**Speech cache.** Generated speech is stored in `backend/storage/voice_cache` and reused for identical text, so
replaying a reply or an article costs nothing and does not count against the daily AI limit. Learn articles are read
by `GET /content/{id}/audio`, which is public (like the articles), so logged-out visitors hear every language too.

**OpenAI model access.** The current OpenAI project can use `tts-1` but no speech-to-text model. Speech output falls
back to `tts-1` automatically. Voice input works in Chrome / Edge / Android through the browser; to support other
browsers, enable `gpt-4o-mini-transcribe` (or `whisper-1`) for the project under *Settings → Limits → Model access*.

## Privacy

- Voice recordings are sent to OpenAI only for transcription and are not stored. Browser recognition is handled by
  the browser vendor (Google for Chrome).
- “Find near me” sends the location to OpenStreetMap's Overpass service; the app does not store it. Emergency alerts
  include the location only in the SMS; the audit log records that an alert was sent, not where.
- Caregivers should agree before being added.

## Visual identity: "Sehat Saathi"

The interface follows the Sehat Saathi design (sehat-saathi-rural-care.lovable.app): bold, friendly and readable at arm's length.

- **Shell:** a forest-green sidebar with the turmeric logo, the current page as a yellow pill and an always-visible
  red *Ambulance · 108* card. The top bar has the language, text-size and theme switches, the notification bell, a red
  **SOS** button and the profile avatar. On phones it becomes a menu button plus a bottom tab bar (Home, My Records,
  Ask by Voice, Medicines, Emergency).
- **Blocks:** every card and button has a 2px forest-ink outline and an offset "sticker" shadow that lifts on hover and
  presses in on tap. Buttons are chunky pills; page titles sit under a small yellow badge.
- **Colour:** cream dotted canvas, forest green for primary actions, turmeric for the accent, and pastel tiles (leaf,
  sky, sun, rose, clay) so each kind of thing is easy to spot. For example, a dose card is green when taken, pink
  when missed and yellow when it is next.
- **Type:** Baloo 2 for headings and Mukta for text, with Noto Sans for Telugu, Tamil, Kannada and Malayalam.
- **Dark mode** uses matching deep-green steps; text on pastels flips with the theme, while text on turmeric always
  stays dark ink. Large text and `prefers-reduced-motion` are supported.

All tokens and the `card` / `tile` / `btn-*` / `chip` / `eyebrow` / `input` utilities are in
`frontend/src/index.css`. The home illustration is `frontend/public/hero-village-care.jpg`.

## Tests

`backend/tests/test_care.py` (18 tests, OpenAI never called, clock frozen): schedule validation and ownership, daily
statuses, marking and undo, no back-counting of overdue doses, course dates, the missed-dose sweep and caregiver SMS
(once, in the caregiver's language, respecting opt-outs), adherence, worker access, emergency alerts and rate limit,
voice endpoints and the speech-model fallback, and recommendations with and without AI (including cache and refresh).
