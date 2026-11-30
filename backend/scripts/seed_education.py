"""Seed the Health Education library (Milestone 3): preventive care, maternal health, child health and elderly care.

Usage (from backend/):
    python -m scripts.seed_education                         # insert as DRAFT (review, then publish in the admin panel)
    python -m scripts.seed_education --publish               # insert as PUBLISHED
    python -m scripts.seed_education --publish --translate te hi ta kn ml   # also AI translations (needs OPENAI_API_KEY)

Entries whose English title already exists are skipped, so the script is safe to run again. The text follows common
public-health guidance in India (MoHFW, WHO) for awareness only; have it reviewed by a health professional before real use.
"""
import argparse
import sys

from app.database import SessionLocal
from app.models import HealthcareContent, User
from app.models.enums import ContentStatus, ContentType, UserRole

ARTICLES = [
    # ------------------------------------------------------------------ maternal health
    ("Check-ups during pregnancy", "MATERNAL_HEALTH",
     "Register your pregnancy early with the ASHA worker, ANM or the nearest health centre, ideally in the first 3 months.\n\n"
     "Have at least 4 check-ups during pregnancy. At each visit your blood pressure, weight, blood (haemoglobin) and urine "
     "are checked, and the growth of the baby is measured.\n"
     "- Take the iron and folic acid tablets and calcium tablets given at the health centre, every day, as told.\n"
     "- Take the 2 tetanus-diphtheria (Td) injections.\n"
     "- Free check-ups for pregnant women are held at government health centres on the 9th of every month.\n\n"
     "Keep your Mother and Child Protection (MCP) card safe and bring it to every visit. Plan early where you will "
     "deliver, and keep the 102 or 108 ambulance number ready."),
    ("Danger signs in pregnancy", "MATERNAL_HEALTH",
     "Go to the hospital at once, or call 108 or 102, if a pregnant woman has any of these:\n"
     "- bleeding from the vagina, at any time in pregnancy\n"
     "- severe headache, blurred vision or fits\n"
     "- swelling of the face and hands\n"
     "- high fever, or severe pain in the belly\n"
     "- water leaking from the vagina before labour pains start\n"
     "- the baby moving much less than usual, or not at all\n"
     "- labour pains for more than 12 hours\n\n"
     "Do not wait to see if it gets better. Quick care saves the lives of mother and baby."),
    ("Eating well in pregnancy and while breastfeeding", "MATERNAL_HEALTH",
     "A pregnant or breastfeeding mother needs more food: eat one extra meal every day.\n"
     "- Eat green leafy vegetables, dal, pulses, milk or curd, eggs, fish or meat if you eat them, fruits and whole grains.\n"
     "- Use iodised salt.\n"
     "- Drink plenty of clean water.\n"
     "- Take the iron, folic acid and calcium tablets from the health centre as told.\n"
     "- Rest for at least 2 hours in the day and sleep 8 hours at night. Lying on the left side is best in late pregnancy.\n"
     "- Do not use tobacco, gutka or alcohol, and avoid smoke from the kitchen fire when you can.\n\n"
     "Family members can help by sharing heavy work and making sure she eats well."),
    ("Breastfeeding: the first six months", "MATERNAL_HEALTH",
     "Start breastfeeding within the first hour after birth. The first thick yellow milk (colostrum) is the baby's first "
     "vaccine: always give it.\n\n"
     "For the first 6 months give only breast milk: no water, honey, ghutti, animal milk or other food. Breast milk has all "
     "the water and food the baby needs, even in hot weather.\n"
     "- Feed whenever the baby wants, day and night, at least 8 times in 24 hours.\n"
     "- From 6 months, start soft home foods and keep breastfeeding until 2 years or more.\n\n"
     "If feeding is painful, or the baby is not passing urine at least 6 times a day, ask the ASHA worker or ANM for help."),

    # ------------------------------------------------------------------ child health
    ("Vaccines for children: keep them on time", "CHILD_HEALTHCARE",
     "Vaccines protect children from serious diseases such as TB, polio, measles, diphtheria, whooping cough, tetanus, "
     "hepatitis B, pneumonia and diarrhoea. They are free at government health centres and on village health days.\n\n"
     "Main visits in the first two years:\n"
     "- At birth: BCG, polio drops and hepatitis B.\n"
     "- At 6, 10 and 14 weeks: polio drops, pentavalent, rotavirus and other vaccines.\n"
     "- At 9 months: measles-rubella (MR) and vitamin A.\n"
     "- At 16 to 24 months: second MR, DPT and polio boosters.\n"
     "- Later boosters at 5 to 6 years, and Td at 10 and 16 years.\n\n"
     "Keep the Mother and Child Protection card and ask the ANM which vaccine is due next. A mild fever after a vaccine is "
     "common. If a dose was missed, it can still be given: do not stop the schedule."),
    ("Diarrhoea in children: ORS and zinc", "CHILD_HEALTHCARE",
     "Diarrhoea takes water out of the body. The most important treatment is to give back that water.\n"
     "- Give ORS after every loose stool: small sips from a cup or spoon.\n"
     "- Give the zinc tablets from the health worker for all 14 days, even after the diarrhoea stops.\n"
     "- Keep breastfeeding, and keep giving normal food in small, frequent meals.\n"
     "- Wash hands with soap before feeding the child and after cleaning the child.\n\n"
     "Go to the health centre or hospital quickly if the child cannot drink or breastfeed, is very sleepy, has sunken eyes, "
     "has blood in the stool, keeps vomiting, or has not passed urine for 6 hours."),
    ("Good food for growing children", "CHILD_HEALTHCARE",
     "From 6 months, a child needs other food along with breast milk.\n"
     "- Start with thick mashed foods: rice with dal, khichdi, ragi porridge, mashed banana or vegetables, egg if you eat it.\n"
     "- Feed 2 to 3 times a day at 6 to 8 months, and 3 to 4 meals plus snacks from 9 months.\n"
     "- Add a little oil or ghee for energy. Thin watery food is not enough.\n"
     "- Wash hands and use clean bowls and spoons.\n\n"
     "Weigh the child every month at the anganwadi to see that they are growing well. Children also receive vitamin A "
     "and deworming tablets there."),
    ("Danger signs in a newborn or a sick child", "CHILD_HEALTHCARE",
     "Take the child to the hospital at once, or call 108, if they:\n"
     "- cannot drink or breastfeed, or vomit everything\n"
     "- have fits (convulsions), or are very sleepy and hard to wake\n"
     "- breathe very fast, or the chest pulls in when they breathe\n"
     "- are a newborn with fever, or feel cold to touch\n"
     "- are a newborn with yellow palms and soles\n"
     "- have blood in the stool\n\n"
     "Keep the baby warm with skin-to-skin contact and a cap, and keep breastfeeding on the way."),

    # ------------------------------------------------------------------ elderly care
    ("Preventing falls in older people", "ELDERLY_CARE",
     "Falls are a common cause of injury in older people, but many can be prevented.\n"
     "- Keep floors dry and free of clutter, wires and loose mats.\n"
     "- Put a light near the bed and on the way to the toilet.\n"
     "- Fix a handle in the toilet and bathroom, and use a non-slip mat.\n"
     "- Wear slippers that fit and have a good grip.\n"
     "- Get up slowly from bed or a chair; sit for a moment before standing.\n"
     "- Use a walking stick if balance is weak, and get eyes checked.\n"
     "- Ask the doctor if any medicine causes dizziness or sleepiness.\n\n"
     "After a fall, check for pain, swelling or trouble standing. A fall with a head injury needs a doctor quickly."),
    ("Taking many medicines safely in old age", "ELDERLY_CARE",
     "Many older people take medicines for blood pressure, sugar, heart or joint pain. Taking them right keeps them working.\n"
     "- Take each medicine at the same time every day. Use a pill box with morning, afternoon and night sections.\n"
     "- Set reminders in this app, and add a family member as a caregiver so they are told if a dose is missed.\n"
     "- Keep a list of all medicines and show it, with the medicines, at every doctor visit.\n"
     "- Do not stop a medicine, double a missed dose or take someone else's medicine without asking the doctor.\n"
     "- Tell the doctor about dizziness, falls, stomach upset or confusion after starting a medicine."),
    ("Memory, mood and staying connected", "ELDERLY_CARE",
     "Some forgetfulness is normal with age. But see a doctor if a person often gets lost in familiar places, cannot "
     "manage money or daily tasks they used to do, repeats the same questions, or their behaviour changes.\n\n"
     "Sadness that lasts for weeks, loss of interest, poor sleep or not wanting to eat can be depression, which is treatable.\n"
     "- Keep a daily routine, and keep the mind busy: talking, prayer, music, games, light work.\n"
     "- Visit, call and include older family members. Loneliness affects health.\n"
     "- For free mental health support, call Tele-MANAS on 14416."),
    ("Staying strong and active after 60", "ELDERLY_CARE",
     "- Walk for 30 minutes on most days, or do light work and stretching. Start slowly.\n"
     "- Eat dal, pulses, milk or curd, eggs if you eat them, vegetables and fruits. Use less salt, sugar and oil.\n"
     "- Drink water regularly: older people often do not feel thirsty, especially in summer.\n"
     "- Check blood pressure and sugar regularly, and eyes, hearing and teeth once a year.\n"
     "- Ask the health centre about vaccines for older people, such as the flu vaccine.\n\n"
     "Go to hospital at once for sudden weakness of one side, slurred speech, chest pain or sudden confusion."),

    # ------------------------------------------------------------------ preventive healthcare
    ("Handwashing: simple protection from illness", "PREVENTIVE_HEALTHCARE",
     "Washing hands with soap and water stops many infections, including diarrhoea and colds.\n\n"
     "Wash your hands:\n"
     "- before cooking and eating, and before feeding a child\n"
     "- after using the toilet and after cleaning a child\n"
     "- after touching animals or rubbish, and after coughing or sneezing\n\n"
     "Rub all parts of the hands, between the fingers and under the nails, for about 20 seconds, then rinse with running "
     "water and dry on a clean cloth."),
    ("Stop mosquitoes: prevent dengue and malaria", "PREVENTIVE_HEALTHCARE",
     "Dengue and malaria spread through mosquito bites, especially in and after the rainy season.\n"
     "- Once a week, empty and scrub water containers, coolers, pots, old tyres and flower vases. Dengue mosquitoes breed "
     "in clean, still water.\n"
     "- Cover water tanks and drums with a lid.\n"
     "- Sleep under a mosquito net, and wear full-sleeved clothes in the evening and early morning.\n"
     "- Use mosquito repellent if you can.\n\n"
     "With fever, get a blood test at the health centre. Do not take painkillers like ibuprofen or aspirin for fever unless "
     "a doctor says so; they are risky in dengue."),
    ("Free check-ups after 30: blood pressure, sugar and cancer", "PREVENTIVE_HEALTHCARE",
     "High blood pressure and diabetes often cause no symptoms for years, but they can damage the heart, kidneys, eyes and brain.\n\n"
     "Everyone aged 30 or more should be checked for blood pressure and sugar at least once a year. Government health "
     "centres also screen for mouth, breast and cervical cancer, free of cost. Ask your ASHA worker when screening happens "
     "in your village.\n"
     "- Eat less salt, sugar and fried food.\n"
     "- Walk or be active for 30 minutes a day.\n"
     "- Do not use tobacco in any form, and avoid alcohol.\n"
     "- If you are told you have high BP or sugar, take the medicines every day, even when you feel well."),
    ("Safe water and food", "PREVENTIVE_HEALTHCARE",
     "Dirty water and food cause diarrhoea, typhoid, cholera and jaundice.\n"
     "- Drink boiled, filtered or chlorinated water. Store it in a clean, covered pot and take it out with a ladle, not hands.\n"
     "- Wash fruits and vegetables in clean water.\n"
     "- Eat food while it is hot and freshly cooked. Cover food to keep flies away.\n"
     "- Use a toilet, and keep it clean. Keep the area around the hand pump or well clean.\n\n"
     "In the rainy season and during floods, take extra care: boil drinking water."),
    ("Quit tobacco for good health", "PREVENTIVE_HEALTHCARE",
     "Smoking, beedi, gutka, khaini and other tobacco cause mouth and lung cancer, heart attacks, strokes and TB getting worse. "
     "It is never too late to stop: the body starts healing within days.\n"
     "- Pick a quit date and tell your family.\n"
     "- Remove tobacco from your home and pocket.\n"
     "- When the urge comes, drink water, chew fennel (saunf) or walk for a few minutes. The urge passes.\n"
     "- Call the free National Tobacco Quit Line on 1800-112-356 for help.\n\n"
     "See a doctor for any white or red patch or wound in the mouth that does not heal in 2 weeks."),
]


def main() -> None:
    parser = argparse.ArgumentParser(description="Seed health education articles")
    parser.add_argument("--publish", action="store_true", help="insert as PUBLISHED instead of DRAFT")
    parser.add_argument("--translate", nargs="*", metavar="LANG", help="also create AI translations (te hi ta kn ml)")
    args = parser.parse_args()
    status = ContentStatus.PUBLISHED.value if args.publish else ContentStatus.DRAFT.value

    db = SessionLocal()
    try:
        admin = db.query(User).filter(User.role == UserRole.ADMIN.value, User.is_verified.is_(True)).first()
        created = []
        for title, category, body in ARTICLES:
            if db.query(HealthcareContent).filter(HealthcareContent.title == title, HealthcareContent.language_code == "en").first():
                continue
            item = HealthcareContent(title=title, body=body, category=category, content_type=ContentType.ARTICLE.value,
                                     language_code="en", status=status, created_by=admin.id if admin else None)
            db.add(item)
            created.append(item)
        db.commit()
        print(f"Inserted {len(created)} English articles as {status} (existing titles skipped).")

        if args.translate:
            if admin is None:
                sys.exit("Error: translations need a verified admin account (scripts.create_admin).")
            from fastapi import HTTPException

            from app.services import knowledge_service
            langs = [lang for lang in args.translate if lang != "en"]
            titles = [title for title, _, _ in ARTICLES]
            for item in db.query(HealthcareContent).filter(HealthcareContent.language_code == "en",
                                                           HealthcareContent.title.in_(titles)).all():
                try:
                    copies = knowledge_service.translate_item(db, item, langs, admin)
                except HTTPException as exc:
                    print(f"  skip '{item.title}': {exc.detail}")
                    continue
                for c in copies:
                    c.status = status
                db.commit()
                print(f"  translated '{item.title}' -> {', '.join(c.language_code for c in copies)}")
    finally:
        db.close()


if __name__ == "__main__":
    main()
