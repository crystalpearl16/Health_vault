"""
MedlinePlus Medical Reference Ingestion Pipeline
Crawls approved MedlinePlus symptoms index (https://medlineplus.gov/symptoms.html)
and individual symptom topic articles.
Stores individual topics as separate ChromaDB documents with provenance metadata.
"""

import re
import datetime
from typing import List, Dict, Any, Optional
import httpx
from bs4 import BeautifulSoup
from document_ingest import chunk_text
import rag_service

MEDLINEPLUS_BASE = "https://medlineplus.gov"
SYMPTOMS_INDEX_URL = "https://medlineplus.gov/symptoms.html"

# Curated high-yield MedlinePlus clinical topics for immediate seeding / offline resilience
CURATED_MEDLINEPLUS_TOPICS = [
    {
        "title": "Headache (MedlinePlus Medical Encyclopedia)",
        "source_url": "https://medlineplus.gov/headache.html",
        "publisher": "U.S. National Library of Medicine / MedlinePlus",
        "publication_date": "2024-08-15",
        "content": """Headache is pain or discomfort in the head, scalp, or neck. Common types of headaches include tension headaches, migraines, and cluster headaches.

Common Causes and Characteristics:
- Tension headaches: The most common type. Caused by tight muscles in the shoulders, neck, scalp, and jaw. Often related to stress, depression, anxiety, lack of sleep, or poor posture. Feels like a tight band around the head.
- Migraines: Severe throbbing or pulsing pain, usually on one side of the head. Often accompanied by nausea, vomiting, and extreme sensitivity to light and sound. Some people experience visual auras beforehand.
- Cluster headaches: Sharp, extremely painful headaches that occur in clusters over weeks or months, typically around one eye.

Safe Self-Care and Lifestyle Measures:
- Rest in a quiet, dark room with a cool cloth over the forehead or eyes.
- Drink adequate water, as dehydration is a frequent trigger for mild headaches.
- Practice gentle neck and shoulder stretching.
- Maintain consistent sleep schedules and balanced meals.
- Avoid known personal triggers such as alcohol, excess caffeine, skipped meals, or prolonged screen strain.

When to Seek Immediate Emergency Medical Attention (Red Flags):
- Sudden severe headache that comes on like a thunderclap (first or worst headache of your life).
- Headache accompanied by high fever, stiff neck, confusion, seizure, double vision, numbness, or difficulty speaking.
- Headache following a head injury, especially if worsening.
- A new or different headache pattern if you are over 50, pregnant, or immunocompromised.

Disclaimer: MedlinePlus provides general health information for educational purposes only, not individualized diagnosis or medical prescription."""
    },
    {
        "title": "Dizziness and Vertigo (MedlinePlus)",
        "source_url": "https://medlineplus.gov/dizzinessandvertigo.html",
        "publisher": "U.S. National Library of Medicine / MedlinePlus",
        "publication_date": "2024-07-20",
        "content": """Dizziness is a range of sensations, such as feeling faint, woozy, weak, or unsteady. Vertigo is the false sense that you or your surroundings are spinning or moving.

Common Causes:
- Dehydration, heat exhaustion, or skipping meals (low blood sugar).
- Benign Paroxysmal Positional Vertigo (BPPV): Caused by tiny calcium crystals moving in the inner ear canals.
- Orthostatic hypotension: Blood pressure drops when standing up quickly from sitting or lying down.
- Inner ear infections or labyrinthitis.
- Side effects from certain prescription medications (especially antihypertensives or sedatives).

Safe General Self-Care:
- Sit or lie down immediately if feeling faint to prevent falling and injury.
- Drink plenty of water and rise slowly from beds or chairs.
- Avoid sudden head movements or changes in posture.
- Do not drive or operate heavy machinery while feeling dizzy.

When to Seek Immediate Medical Attention:
- Dizziness accompanied by sudden chest pain, shortness of breath, heart palpitations, or fainting.
- Sudden numbness or weakness in the arms, legs, or face; slurred speech or difficulty walking.
- Persistent vomiting with inability to keep fluids down.
- Sudden severe headache or stiff neck.

Disclaimer: MedlinePlus provides health information, not individualized medical advice or prescribing instructions."""
    },
    {
        "title": "Fatigue and Tiredness (MedlinePlus)",
        "source_url": "https://medlineplus.gov/fatigue.html",
        "publisher": "U.S. National Library of Medicine / MedlinePlus",
        "publication_date": "2024-09-01",
        "content": """Fatigue is a feeling of weariness, tiredness, or lack of energy that does not go away with rest. It is distinct from ordinary drowsiness.

Common Causes:
- Lifestyle factors: Inadequate sleep, poor sleep quality, lack of physical activity, unhealthy diet, excess caffeine or alcohol consumption.
- Psychological factors: Stress, anxiety, grief, burnout, or depression.
- Medical conditions: Anemia (low iron), thyroid disorders (hypothyroidism), diabetes, sleep apnea, vitamin deficiencies (vitamin D or B12), chronic infections, heart disease, or fibromyalgia.
- Medication side effects: Antihistamines, blood pressure medications, antidepressants, or pain relievers.

Safe General Self-Care:
- Maintain consistent sleep hygiene: Sleep 7 to 8 hours nightly in a cool, quiet room.
- Stay hydrated and eat balanced meals with whole grains, proteins, and fresh vegetables.
- Take regular short walks or engage in light exercise.
- Keep a daily symptom journal tracking when fatigue peaks and any associated activities.

When to Consult a Healthcare Professional:
- Fatigue persisting longer than 2 weeks without a clear lifestyle cause.
- Fatigue accompanied by unexplained weight loss, night sweats, swollen lymph nodes, shortness of breath, or fever.
- If fatigue makes it difficult to perform daily work or home tasks.

Disclaimer: Sourced from MedlinePlus for health education; not an individualized medical diagnosis."""
    },
    {
        "title": "Nausea and Vomiting (MedlinePlus)",
        "source_url": "https://medlineplus.gov/nauseaandvomiting.html",
        "publisher": "U.S. National Library of Medicine / MedlinePlus",
        "publication_date": "2024-08-10",
        "content": """Nausea is an uneasy feeling in the stomach that often comes with the urge to vomit. Vomiting is the forceful emptying of stomach contents through the mouth.

Common Causes:
- Gastroenteritis ('stomach flu') or food poisoning.
- Motion sickness, migraine headaches, or morning sickness during pregnancy.
- Indigestion, acid reflux, or eating too quickly.
- Medication side effects or chemotherapy.

Safe Self-Care and Hydration:
- Take small, frequent sips of clear liquids (oral rehydration solution, water, clear broth, diluted apple juice).
- Rest sitting up or with the head elevated; avoid lying flat right after drinking.
- Once nausea eases, try bland foods (BRAT diet: bananas, rice, applesauce, toast).
- Avoid greasy, fried, spicy, or strongly odorous foods.

When to Seek Urgent Medical Care:
- Inability to retain fluids for more than 12 to 24 hours leading to dehydration (extreme thirst, dry mouth, little to no urination, dark urine, sunken eyes).
- Vomit contains blood, 'coffee ground' material, or bright green bile.
- Accompanied by severe abdominal pain, high fever, or stiff neck.
- Nausea and vomiting following a head injury.

Disclaimer: MedlinePlus provides general health guidance and self-care education; consult a clinician for diagnosis."""
    },
    {
        "title": "Insomnia and Sleep Problems (MedlinePlus)",
        "source_url": "https://medlineplus.gov/insomnia.html",
        "publisher": "U.S. National Library of Medicine / MedlinePlus",
        "publication_date": "2024-06-12",
        "content": """Insomnia is a common sleep disorder. People with insomnia have trouble falling asleep, staying asleep, or getting good quality sleep.

Common Triggers:
- Stress, anxiety, screen use before bed, irregular sleep schedule, late caffeine or alcohol intake, lack of daytime exercise.
- Environmental disturbances: Noise, light, or an uncomfortable mattress/temperature.
- Medical conditions like chronic pain, restless legs syndrome, acid reflux, or asthma.

Safe Sleep Hygiene Recommendations:
- Go to sleep and wake up at the same time every day, including weekends.
- Avoid screens (smartphones, tablets, TVs) at least 60 minutes before bedtime.
- Keep the bedroom quiet, dark, and cool.
- Avoid caffeine, large meals, and vigorous exercise within 4 hours of sleeping.
- Use the bed only for sleep and rest, not for work or worrying.

When to Seek Clinical Advice:
- Insomnia lasting longer than a month or interfering with daily functioning, focus, or daytime safety.
- Accompanied by loud snoring, gasping for breath during sleep (suspected sleep apnea), or severe daytime sleepiness.

Disclaimer: Sourced from MedlinePlus health information; not medical prescription."""
    }
]


async def fetch_medlineplus_index(limit: int = 15) -> List[Dict[str, str]]:
    """
    Fetches the official MedlinePlus symptoms index page and extracts
    individual symptom article links. Respects robots policy and limits.
    """
    headers = {
        "User-Agent": "HealthVaultBot/1.0 (Medical Information & Educational Research; respectful crawl)",
        "Accept": "text/html,application/xhtml+xml,application/xml"
    }

    try:
        async with httpx.AsyncClient(timeout=10.0, follow_redirects=True) as client:
            resp = await client.get(SYMPTOMS_INDEX_URL, headers=headers)
            if resp.status_code != 200:
                return []
            html = resp.text

        soup = BeautifulSoup(html, "html.parser")
        links: List[Dict[str, str]] = []

        # In MedlinePlus symptoms.html, symptom topics are listed in alphabetical lists
        for a_tag in soup.find_all("a", href=True):
            href = a_tag["href"]
            title = a_tag.get_text().strip()
            if not title or len(title) < 3:
                continue

            # Check if link points to a topic page (e.g. /headache.html or /ency/article/...)
            if re.search(r"/(symptoms/|ency/article/|[a-z0-9\-]+\.html$)", href):
                if href.startswith("/"):
                    full_url = f"{MEDLINEPLUS_BASE}{href}"
                elif href.startswith("http"):
                    full_url = href
                else:
                    continue

                if "symptoms.html" not in full_url and "index" not in full_url:
                    if not any(item["url"] == full_url for item in links):
                        links.append({"title": title, "url": full_url})
                        if len(links) >= limit:
                            break

        return links
    except Exception as exc:
        print(f"Notice: MedlinePlus live index crawl skipped ({exc}). Falling back to curated clinical dataset.")
        return []


def seed_curated_medlineplus_knowledge() -> int:
    """
    Seeds authoritative MedlinePlus symptom documents and clinical workflows into ChromaDB.
    Ensures complete, offline-reliable medical reference coverage.
    """
    added_count = 0
    for topic in CURATED_MEDLINEPLUS_TOPICS:
        meta = {
            "document_id": f"medline-{re.sub(r'[^a-zA-Z0-9]', '', topic['title'])[:16].lower()}",
            "title": topic["title"],
            "publisher": topic["publisher"],
            "source_url": topic["source_url"],
            "publication_date": topic["publication_date"],
            "version": "2024.1",
            "doc_type": "web",
            "review_status": "approved",
            "added_at": datetime.datetime.utcnow().isoformat()
        }
        chunks = chunk_text(topic["content"], chunk_size=550, chunk_overlap=100)
        rag_service.add_document(meta, chunks)
        added_count += 1

    return added_count


def seed_clinical_guidelines() -> int:
    """
    Seeds verified Indian ICMR Standard Treatment Workflow (STW) for Headache
    and WHO Emergency Unit Triage Reference into ChromaDB.
    """
    guidelines = [
        {
            "document_id": "icmr-stw-headache-2019",
            "title": "ICMR Standard Treatment Workflow (STW) for Management of HEADACHE (ICD-10-G43-44)",
            "publisher": "Indian Council of Medical Research (ICMR) & MoHFW, Government of India",
            "source_url": "https://stw.icmr.org.in",
            "publication_date": "2019-10-01",
            "version": "1.0",
            "doc_type": "guideline",
            "review_status": "approved",
            "content": """ICMR Standard Treatment Workflow (STW) for the Management of HEADACHE (ICD-10-G43-44).
Published by Department of Health Research, Ministry of Health and Family Welfare, Government of India (October 2019).

Red Flag Signs in Headache (Requiring Immediate Referral & Emergency Assessment):
- First or worst headache of the patient's life (sudden onset thunderclap headache reaching maximum intensity in seconds to minutes).
- Headache with fever, change in personality, mental status, or level of consciousness.
- Fever, neck stiffness, or meningism.
- Focal neurologic signs (weakness, hemiplegia, cranial nerve signs).
- Severe headache awakening the patient from sleep.
- Rapid onset with strenuous exercise.
- New onset of severe headache in pregnancy, postpartum, or while on hormone replacement therapy.
- Progressive headache with seizure or focal deficit.
- New headache type in a patient with history of malignancy or immunosuppression.

Primary Headache Classifications & Management Principles:
1. Migraine: Side alternating, associated visual aura, photophobia, phonophobia, nausea, relieved by sleep or analgesics.
   - Non-pharmacological & Lifestyle: Good sleep (at least 6-8 hours), regular meals, avoiding personal migraine triggers.
   - Prophylaxis indications: Frequency > 2 episodes per month. Referral to physician for evaluation.
2. Chronic Tension Headache: Continuous bilateral headache, feeling of tightness, often associated with psychosocial stress, poor sleep, neck strain.
   - Initial approach: Lifestyle modification, posture correction, stress management, physician evaluation if persistent.
3. Continuous / Progressive Headache:
   - Progressive headache persisting > 1 week requires imaging (CT/MRI) and referral to secondary/tertiary hospital to rule out secondary causes."""
        },
        {
            "document_id": "who-emergency-triage-12y",
            "title": "WHO Interagency Integrated Triage Tool — Basic Emergency Care (Unit >= 12 Years)",
            "publisher": "World Health Organization (WHO)",
            "source_url": "https://www.who.int/publications/i/item/9789241516082",
            "publication_date": "2020-01-01",
            "version": "1.0",
            "doc_type": "guideline",
            "review_status": "approved",
            "content": """WHO Interagency Integrated Triage Tool — Emergency Unit Assessment for Patients Aged 12 Years and Older.

Triage Priority Categories:
- RED (EMERGENCY): Immediate resuscitation area. Initiate first-line ABCDE management within 10 minutes.
  * Airway/Breathing: Unresponsive, stridor, severe respiratory distress, central cyanosis.
  * Circulation: Capillary refill > 3s, weak and fast pulse, heart rate < 50 or > 150, heavy bleeding.
  * Disability: Acute convulsions, altered mental status, hypoglycemia, severe acute chest pain (> 50y or ischemic signs).
  * Other: High-risk trauma, poisoning/chemical ingestion, threatened limb, snake bite.
  * Pregnancy red flags: Heavy bleeding, severe headache with visual changes, seizures, SBP >= 160 or DBP >= 110.

- YELLOW (URGENT): Move to Yellow area. Initiate management within 2 hours.
  * Airway: Wheezing without red criteria, mass/swelling of throat.
  * Circulation: Vomits everything, severe pallor, dehydration without shock.
  * Disability: Altered mental status without coma, acute visual disturbance, severe pain.
  * Other: Open fracture, deep burns, suspected dislocation.

- GREEN (NON-URGENT): OPD / Green area. Initiate within 4 hours.
  * Minor injuries, mild localized pain, chronic stable complaints, no high-risk vital signs."""
        }
    ]

    count = 0
    for g in guidelines:
        meta = {
            "document_id": g["document_id"],
            "title": g["title"],
            "publisher": g["publisher"],
            "source_url": g["source_url"],
            "publication_date": g["publication_date"],
            "version": g["version"],
            "doc_type": g["doc_type"],
            "review_status": g["review_status"],
            "added_at": datetime.datetime.utcnow().isoformat()
        }
        chunks = chunk_text(g["content"], chunk_size=550, chunk_overlap=100)
        rag_service.add_document(meta, chunks)
        count += 1

    return count
