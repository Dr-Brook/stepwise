// The how-to-study guide. Each chapter is plain data so new chapters (sent as
// book sections) can be added without touching the page components. The first
// chapter follows the method in "How to Use This Book" from First Aid for the
// USMLE Step 1, adapted to studying with decks.

export type GuideBlock =
  | { kind: 'p'; text: string }
  | { kind: 'list'; items: string[] }
  | { kind: 'callout'; title: string; text: string }
  | { kind: 'steps'; items: { title: string; text: string }[] }
  | { kind: 'table'; title?: string; columns: string[]; rows: string[][]; note?: string }

export interface GuideSection {
  title: string
  blocks: GuideBlock[]
}

export interface GuideChapter {
  slug: string
  number: number
  title: string
  summary: string
  minutes: number
  sections: GuideSection[]
  takeaways?: string[]
  provenance?: string
}

export const GUIDE: GuideChapter[] = [
  {
    slug: 'how-to-use-stepwise',
    number: 1,
    title: 'How to use Stepwise',
    summary: 'Start early, keep one annotation hub, test yourself on every topic, and prime what you already own before exam day.',
    minutes: 4,
    sections: [
      {
        title: 'Start early',
        blocks: [
          {
            kind: 'p',
            text: 'Use this material as early as possible while you learn the basic sciences: the first semester of your first year is not too early.',
          },
          {
            kind: 'p',
            text: 'Stepwise is neither a textbook nor a comprehensive review, and it is not a panacea for inadequate preparation.',
          },
          {
            kind: 'callout',
            title: 'Decide the plan and the resources early',
            text: 'Make a study plan first, then decide early which resources you will use.',
          },
        ],
      },
      {
        title: 'Make it your annotation hub',
        blocks: [
          {
            kind: 'p',
            text: 'Annotate in one place. Add material from other resources, such as class notes or comprehensive textbooks, to the same hub, so all the high-yield information you need stays in one place instead of scattered across margins and files.',
          },
          {
            kind: 'list',
            items: [
              'Use ink colours to record where a fact came from; the book’s example is blue for Boards & Beyond and green for UWorld Step 1 Qbank.',
              'Choose highlighters that are bright and dry quickly, so they smudge and bleed through the page less.',
              'Many students de-spine the book and hole-punch it so material from other sources, including coursework, can be inserted.',
            ],
          },
        ],
      },
      {
        title: 'Integrate cases, flashcards and questions',
        blocks: [
          {
            kind: 'p',
            text: 'Reading on its own does not test comprehension. After you cover a topic, test it with cases, flash cards and questions that cover the same material.',
          },
          {
            kind: 'steps',
            items: [
              { title: 'Learn', text: 'Work the topic as one-best-answer multiple choice, the format the exam uses.' },
              { title: 'Flashcards', text: 'Say the answer before you flip. If you needed a hint, mark it wrong; the review schedule is only useful if the signal is honest.' },
              { title: 'Match', text: 'Finish a round of unaided recall at speed.' },
            ],
          },
          {
            kind: 'p',
            text: 'Keep access to more comprehensive resources for deeper review when a topic needs it.',
          },
        ],
      },
      {
        title: 'Prime your memory',
        blocks: [
          {
            kind: 'p',
            text: 'Return to your annotated material several days before the exam. Seeing it again is a useful way to retain key associations and keep high-yield facts fresh going into the test.',
          },

        ],
      },
      {
        title: 'Close the loop',
        blocks: [
          {
            kind: 'p',
            text: 'After the exam, review what was genuinely high and low yield, and use that judgement to prune the deck.',
          },
          {
            kind: 'p',
            text: 'Do not pass on exam content: examinees agree with the NBME not to disclose the specific details of copyrighted test material.',
          },
        ],
      },
    ],
    takeaways: [
      'Start in your first semester; adding material as you learn is not too early.',
      'Keep one hub for high-yield facts from every source.',
      'After reading a topic, test it with cases, flashcards and questions.',
      'Several days before the exam, return to what you have annotated.',
    ],
    provenance: 'Adapted from “How to Use This Book,” the introduction to First Aid for the USMLE Step 1 2026. The deck-and-app framing is Stepwise’s, not the book’s.',
  },
  {
    slug: 'lab-values',
    number: 2,
    title: 'Selected USMLE laboratory values',
    summary: 'Serum chemistries, CSF, hematology, urine and BMI, with conventional and SI intervals.',
    minutes: 3,
    sections: [
      {
        title: 'Blood, plasma and serum',
        blocks: [
          {
            kind: 'table',
            columns: ['Test', 'Reference range', 'SI intervals'],
            rows: [
              ['Alanine aminotransferase (ALT, GPT at 30 °C)*', '10–40 U/L', '10–40 U/L'],
              ['Alkaline phosphatase*', '25–100 U/L', '25–100 U/L'],
              ['Amylase, serum', '25–125 U/L', '25–125 U/L'],
              ['Aspartate aminotransferase (AST, GOT at 30 °C)*', '12–38 U/L', '12–38 U/L'],
              ['Bilirubin, serum (adult), total // direct', '0.1–1.0 mg/dL // 0.0–0.3 mg/dL', '2–17 μmol/L // 0–5 μmol/L'],
              ['Calcium, serum (total)*', '8.4–10.2 mg/dL', '2.1–2.6 mmol/L'],
              ['Cholesterol, serum (total)*', 'Recommended: < 200 mg/dL', '< 5.2 mmol/L'],
              ['Creatinine, serum*', '0.6–1.2 mg/dL', '53–106 μmol/L'],
              ['Sodium (Na⁺)', '136–146 mEq/L', '136–146 mmol/L'],
              ['Chloride (Cl⁻)', '95–105 mEq/L', '95–105 mmol/L'],
              ['Potassium (K⁺)*', '3.5–5.0 mEq/L', '3.5–5.0 mmol/L'],
              ['Bicarbonate (HCO₃⁻)', '22–28 mEq/L', '22–28 mmol/L'],
              ['Magnesium (Mg²⁺)', '1.5–2 mEq/L', '0.75–1.0 mmol/L'],
              ['PO₂, arterial (room air)', '75–105 mm Hg', '10.0–14.0 kPa'],
              ['PCO₂, arterial (room air)', '33–45 mm Hg', '4.4–5.9 kPa'],
              ['pH, arterial', '7.35–7.45', '[H⁺] 36–44 nmol/L'],
              ['Glucose, serum, fasting*', '70–100 mg/dL', '3.8–6.1 mmol/L'],
              ['Growth hormone, arginine stimulation', 'Fasting: < 5 ng/mL; provocative: > 7 ng/mL', '< 5 μg/L; > 7 μg/L'],
              ['Osmolality, serum', '275–295 mOsmol/kg H₂O', '275–295 mOsmol/kg H₂O'],
              ['Phosphorus (inorganic), serum*', '3.0–4.5 mg/dL', '1.0–1.5 mmol/L'],
              ['Prolactin, serum (hPRL)', 'Male: < 17 ng/mL; female: < 25 ng/mL', '< 17 μg/L; < 25 μg/L'],
              ['Proteins, serum, total (recumbent)*', '6.0–7.8 g/dL', '60–78 g/L'],
              ['Albumin', '3.5–5.5 g/dL', '35–55 g/L'],
              ['Globulins', '2.3–3.5 g/dL', '23–35 g/L'],
              ['Thyroid-stimulating hormone, serum or plasma', '0.4–4.0 μU/mL', '0.4–4.0 mIU/L'],
              ['Urea nitrogen, serum (BUN)*', '7–22 mg/dL', '2.5–8.0 mmol/L'],
              ['Uric acid, serum*', '3.0–8.2 mg/dL', '0.18–0.48 mmol/L'],
            ],
            note: '* Included in the biochemical profile (SMA-12).',
          },
        ],
      },
      {
        title: 'Cerebrospinal fluid',
        blocks: [
          {
            kind: 'table',
            columns: ['Test', 'Reference range', 'SI intervals'],
            rows: [
              ['Cell count', '0–5/mm³', '0–5 × 10⁶/L'],
              ['Glucose', '40–70 mg/dL', '2.2–3.9 mmol/L'],
              ['Proteins, total', '< 40 mg/dL', '< 0.40 g/L'],
            ],
          },
        ],
      },
      {
        title: 'Hematologic',
        blocks: [
          {
            kind: 'table',
            columns: ['Test', 'Reference range', 'SI intervals'],
            rows: [
              ['Erythrocyte count', 'Male: 4.3–5.9 million/mm³; female: 3.5–5.5 million/mm³', '4.3–5.9 × 10¹²/L; 3.5–5.5 × 10¹²/L'],
              ['Erythrocyte sedimentation rate (Westergren)', 'Male: 0–15 mm/hr; female: 0–20 mm/hr', '0–15 mm/hr; 0–20 mm/hr'],
              ['Hematocrit', 'Male: 41–53%; female: 36–46%', '0.41–0.53; 0.36–0.46'],
              ['Hemoglobin, blood', 'Male: 13.5–17.5 g/dL; female: 12.0–16.0 g/dL', '135–175 g/L; 120–160 g/L'],
              ['Hemoglobin, plasma', '< 4 mg/dL', '< 0.62 μmol/L'],
              ['Leukocyte count', '4,500–11,000/mm³', '4.5–11.0 × 10⁹/L'],
              ['Segmented neutrophils', '54–62%', '0.54–0.62'],
              ['Band forms', '3–5%', '0.03–0.05'],
              ['Eosinophils', '1–3%', '0.01–0.03'],
              ['Basophils', '0–0.75%', '0–0.0075'],
              ['Lymphocytes', '25–33%', '0.25–0.33'],
              ['Monocytes', '3–7%', '0.03–0.07'],
              ['Mean corpuscular hemoglobin (MCH)', '25–35 pg/cell', '0.39–0.54 fmol/cell'],
              ['Mean corpuscular hemoglobin concentration (MCHC)', '31–36% Hb/cell', '4.8–5.6 mmol Hb/L'],
              ['Mean corpuscular volume (MCV)', '80–100 μm³', '80–100 fL'],
              ['Partial thromboplastin time (activated)', '25–40 sec', '25–40 sec'],
              ['Platelet count', '150,000–400,000/mm³', '150–400 × 10⁹/L'],
              ['Prothrombin time', '11–15 sec', '11–15 sec'],
              ['Reticulocyte count', '0.5–1.5% of RBCs', '0.005–0.015'],
            ],
          },
        ],
      },
      {
        title: 'Urine',
        blocks: [
          {
            kind: 'table',
            columns: ['Test', 'Reference range', 'SI intervals'],
            rows: [
              ['Creatinine clearance', 'Male: 97–137 mL/min; female: 88–128 mL/min', '97–137 mL/min; 88–128 mL/min'],
              ['Osmolality', '50–1200 mOsmol/kg H₂O', '50–1200 mOsmol/kg H₂O'],
              ['Proteins, total', '< 150 mg/24 hr', '< 0.15 g/24 hr'],
            ],
          },
        ],
      },
      {
        title: 'Other',
        blocks: [
          {
            kind: 'table',
            columns: ['Measure', 'Reference range', 'SI intervals'],
            rows: [['Body mass index (adult)', '19–25 kg/m²', '19–25 kg/m²']],
          },
        ],
      },
    ],
    provenance: 'Adapted from the “Selected USMLE Laboratory Values” reference tables in First Aid for the USMLE Step 1 2026.',
  },
  {
    slug: 'usmle-step-1-basics',
    number: 3,
    title: 'USMLE Step 1: the basics',
    summary: 'What the exam is, how it is built, how to register and what the score means.',
    minutes: 7,
    sections: [
      {
        title: 'The test at a glance',
        blocks: [
          {
            kind: 'list',
            items: [
              '8-hour exam with up to 280 multiple-choice items',
              '7 question blocks timed at 60 minutes each, up to 40 items per block',
              '45 minutes of break time, plus 15 more if you skip the tutorial',
              'Every item is one-best-answer with four or more options: no “except”, “not” or matching questions',
              'Nearly three quarters of items begin with a patient description',
            ],
          },
          {
            kind: 'p',
            text: 'Step 1 is pass/fail. The USMLE does not publish the number of correct answers needed, but the book estimates it at roughly 60%. A number of items are experimental and unscored, so some questions will feel unreasonably hard for reasons that have nothing to do with you.',
          },
          {
            kind: 'callout',
            title: 'One best answer, always',
            text: 'Several options may be partially right. Your job is to pick the option that best answers the question or completes the statement, not the only true one.',
          },
        ],
      },
      {
        title: 'What gets tested',
        blocks: [
          {
            kind: 'p',
            text: 'Items are grouped by competency, discipline and organ system. The ranges below show how often each area is tested; pathology and physiology carry the largest share by discipline, and reproductive/endocrine and respiratory/renal by system.',
          },
          {
            kind: 'table',
            title: 'Competency',
            columns: ['Area', 'Range'],
            rows: [
              ['Medical knowledge: applying foundational science concepts', '60–70%'],
              ['Patient care: diagnosis', '20–25%'],
              ['Communication and interpersonal skills', '6–9%'],
              ['Practice-based learning & improvement', '4–6%'],
            ],
          },
          {
            kind: 'table',
            title: 'Discipline',
            columns: ['Discipline', 'Range'],
            rows: [
              ['Pathology', '45–55%'],
              ['Physiology', '30–40%'],
              ['Pharmacology', '10–20%'],
              ['Microbiology', '10–20%'],
              ['Gross anatomy & embryology', '10–20%'],
              ['Behavioral sciences', '10–15%'],
              ['Biochemistry & nutrition', '5–15%'],
              ['Immunology', '5–15%'],
              ['Histology & cell biology', '5–15%'],
              ['Genetics', '5–10%'],
            ],
            note: 'Percentages can change; the USMLE publishes the current content outline.',
          },
          {
            kind: 'table',
            title: 'Organ system',
            columns: ['System', 'Range'],
            rows: [
              ['Reproductive & endocrine', '12–16%'],
              ['Respiratory & renal/urinary', '11–15%'],
              ['Behavioral health & nervous systems/special senses', '10–14%'],
              ['Blood & lymphoreticular/immune', '9–13%'],
              ['Multisystem processes & disorders', '8–12%'],
              ['Musculoskeletal, skin & subcutaneous tissue', '8–12%'],
              ['Cardiovascular', '7–11%'],
              ['Gastrointestinal', '6–10%'],
              ['Social sciences: communication & interpersonal skills', '6–9%'],
              ['Biostatistics & epidemiology/population health', '4–6%'],
              ['Human development', '1–3%'],
            ],
          },
        ],
      },
      {
        title: 'How the computer-based test works',
        blocks: [
          {
            kind: 'list',
            items: [
              'A running question list sits on the left of the screen; a countdown timer sits in the lower left.',
              'You can mark questions for review, highlight or cross out text, and write yourself notes.',
              'The “Lab” icon opens normal values by group: blood, cerebrospinal, hematologic, and sweat and urine. The window can cover the question, so memorising common values saves time.',
              'Text magnification and reverse colour (white on black) are available if you need them.',
              'Keyboard shortcuts: the letter keys pick answer choices, Esc closes the calculator and notes windows.',
              'Heart sounds appear as media items, sometimes with a digital stethoscope you place on a torso. Test the headphones during the tutorial even if you skip the rest.',
            ],
          },
          {
            kind: 'callout',
            title: 'The lab window is in the exam',
            text: 'Hb, WBC, calcium, sodium and potassium are worth knowing: the three lab-values decks cover those values.',
          },
          {
            kind: 'p',
            text: 'Nothing personal goes into the testing room: no phones, watches, tablets or calculators, and no books, notes or pens. Most centres give you a locker for snacks and belongings outside the secure area, and laminated note boards with a dry-erase pen inside it.',
          },
        ],
      },
      {
        title: 'Time and breaks',
        blocks: [
          {
            kind: 'p',
            text: 'The computer shows only how much time is left in the current block, not the day. Pace yourself at about 90 seconds per question, and track your own break time: nothing warns you when it runs out.',
          },
          {
            kind: 'list',
            items: [
              'Unused time at the end of a block is added to your break, but skipping the tutorial is the reliable way to gain 15 minutes.',
              'Once you start a new block you cannot break until it ends; doing so is recorded as an unauthorised break.',
              'Checking out of and back into the secure room costs a few minutes (fingerprints, pocket checks, metal detector), so budget for it.',
              'If you finish a block and do not click through within 30 seconds, the exam puts you into a break automatically.',
            ],
          },
        ],
      },
      {
        title: 'Registration and scheduling',
        blocks: [
          {
            kind: 'p',
            text: 'Apply through the NBME and choose one of 12 overlapping three-month eligibility periods. Your school certifies the photo ID form, then the NBME sends a scheduling permit with your USMLE ID, your eligibility period, your scheduling number and your candidate identification number (CIN).',
          },
          {
            kind: 'list',
            items: [
              'Book Prometric as soon as the permit arrives: dates are first-come, first-served.',
              'Reschedule at least 46 calendar days ahead to avoid a fee, and keep the new date inside your three-month period.',
              'Arrive 30 minutes before your appointment; more than 30 minutes late and you cannot sit the exam.',
              'Bring the permit and an unexpired government photo ID whose name matches it exactly. You will copy your CIN onto the note board.',
              'Results take three to four weeks, and pass rates have fallen across all groups since 2020.',
            ],
          },
          {
            kind: 'p',
            text: 'Testing agencies: the NBME (www.nbme.org) runs the USMLE, and the ECFMG (www.ecfmg.org) is the agency for foreign medical graduates. Special situations, including test accommodations, are covered in the book’s online Section I supplement.',
          },
        ],
      },
      {
        title: 'Scoring and practice tests',
        blocks: [
          {
            kind: 'p',
            text: 'Step 1 moved to pass/fail on 26 January 2022. A failing report shows how far you were from the passing standard plus content-area feedback comparing you with low-pass examinees; a passing report shows only the result and the topic breakdown of your form.',
          },
          {
            kind: 'table',
            title: 'Pass rates, 2023–2024',
            columns: ['Group', '2023', '2024'],
            rows: [
              ['Allopathic first takers', '92%', '91%'],
              ['Allopathic repeaters', '70%', '70%'],
              ['Osteopathic first takers', '87%', '86%'],
              ['IMG first takers', '72%', '73%'],
              ['IMG repeaters', '47%', '52%'],
              ['Total US/Canadian', '90%', '88%'],
              ['IMG total', '68%', '70%'],
              ['All Step 1 examinees', '80%', '80%'],
            ],
          },
          {
            kind: 'p',
            text: 'The CBSE is a shorter practice exam (four blocks of 50) that many schools use to judge readiness; the CBSSA offers six forms of 200 items, either standard-paced at 75 minutes per section or self-paced in five hours. Newer forms resemble the real exam most closely, but no NBME assessment contains live USMLE questions, and the interface is not the real one.',
          },
        ],
      },
    ],
    takeaways: [
      'Seven 60-minute blocks, 280 items, 45 minutes of break: about 90 seconds a question.',
      'Pathology and physiology carry the most weight; so do reproductive/endocrine and respiratory/renal.',
      'Normal lab values are one click away on test day, but knowing them saves minutes.',
      'Step 1 is pass/fail, and the estimated cut is around 60% correct.',
    ],
    provenance: 'Adapted from “Guide to Efficient Exam Preparation,” Section I of First Aid for the USMLE Step 1 2026. App-specific framing is Stepwise’s, not the book’s.',
  },
  {
    slug: 'learning-strategies',
    number: 4,
    title: 'Learning strategies that work',
    summary: 'Practice testing and spaced repetition do most of the work. Rereading and highlighting do very little.',
    minutes: 5,
    sections: [
      {
        title: 'The two high-efficacy strategies',
        blocks: [
          {
            kind: 'p',
            text: 'Practice testing, or retrieval practice, has the highest efficacy in the book’s table. Effortful recall does not just show you what you do not know; it strengthens long-term retention directly, and the harder the retrieval, the bigger the gain. The number of boards-style questions a student completes correlates with Step 1 performance.',
          },
          {
            kind: 'p',
            text: 'Test with interleaving: mix topics within a session instead of finishing all of cardiology before touching dermatology. Massed blocks feel intuitive, but interleaving correlates with longer-term retention and better problem solving. Flashcards shuffled out of order give you the same benefit; reading through a Q&A without answering does not.',
          },
          {
            kind: 'p',
            text: 'Distributed practice, or spaced repetition, is the opposite of cramming: review at intervals that stretch from days to weeks to months. Massed study feels more productive and fades faster. Flash cards combine the two: the app spaces the reviews, and each card is a retrieval test.',
          },
          {
            kind: 'callout',
            title: 'Do not drown in cards',
            text: 'Fifty new cards per lecture is not sustainable, and thousands of cards become their own full-time job. Keep your own cards to high-yield gaps, check them against a trusted source, and otherwise use cards someone has curated.',
          },
        ],
      },
      {
        title: 'The middle tier',
        blocks: [
          {
            kind: 'p',
            text: 'Mnemonics — acronyms, keywords, mental imagery — beat rote memorisation on memorisation-heavy, keyword-friendly topics. They may not produce lasting retention alone, so pair them with spaced retrieval. Make your own when the material is simple; use pre-made ones when accuracy is hard to guarantee.',
          },
          {
            kind: 'p',
            text: 'Elaborative interrogation and self-explanation mean asking why a fact is true and explaining it to yourself. Against rereading, they improve both recall and problem solving, which is why they suit dense lists of facts.',
          },
          {
            kind: 'p',
            text: 'Concept mapping — boxes for concepts, lines for relationships — may beat writing summaries, but the evidence is mixed and the effect is small.',
          },
        ],
      },
      {
        title: 'The low-efficacy habits',
        blocks: [
          {
            kind: 'list',
            items: [
              'Rereading is the most common method among students and has not been shown to correlate with GPA.',
              'Highlighting and underlining are passive, and lower-performing students are more likely to rely on them.',
              'Summarisation helps free recall and essays more than the recognition questions this exam asks.',
            ],
          },
          {
            kind: 'table',
            title: 'Strategies by efficacy',
            columns: ['Strategy', 'Efficacy', 'Book examples'],
            rows: [
              ['Practice testing (retrieval)', 'High', 'UWorld, USMLE-Rx QMax, Amboss, NBME self-assessments'],
              ['Distributed practice (spacing)', 'High', 'Anki, Firecracker, Osmosis'],
              ['Mnemonics', 'Moderate', 'Sketchy, Picmonic, AI-generated or self-made'],
              ['Elaborative interrogation / self-explanation', 'Moderate', '“Why” questions, self-explanation'],
              ['Concept mapping', 'Moderate', 'Coggle, XMind, MindNode'],
              ['Rereading', 'Low', '—'],
              ['Highlighting / underlining', 'Low', '—'],
              ['Summarisation', 'Low', '—'],
            ],
          },
          {
            kind: 'callout',
            title: 'The real foundation',
            text: 'Whatever mix you choose, the knowledge you build during your basic science years is the most important resource for Step 1. The decks are where that knowledge should accumulate.',
          },
        ],
      },
    ],
    takeaways: [
      'Answer questions; do not read answers. Retrieval is the mechanism.',
      'Mix topics in a session; massed blocks feel better and retain worse.',
      'Space reviews over days and weeks instead of cramming them.',
      'Keep cards scarce and high yield; a curated deck beats a huge one.',
    ],
    provenance: 'Adapted from “Guide to Efficient Exam Preparation,” Section I of First Aid for the USMLE Step 1 2026. App-specific framing is Stepwise’s, not the book’s.',
  },
  {
    slug: 'timeline-for-study',
    number: 5,
    title: 'Timeline for study',
    summary: 'Start in year one, plan backwards from the test date, and spend the last week on review and sleep.',
    minutes: 8,
    sections: [
      {
        title: 'Before you start',
        blocks: [
          {
            kind: 'p',
            text: 'Preparation begins when you enter medical school, not when dedicated time begins. Organise and study from the first semester so that the foundation is already there. Customise the plan to your own gaps and start with your weakest subject.',
          },
        ],
      },
      {
        title: 'Make a schedule',
        blocks: [
          {
            kind: 'p',
            text: 'Map a schedule that fits your goals, your vacation time, your coursework and your life. Decide whether you prefer study spread across months or concentrated into long days at the end, then factor in how you have handled standardised exams before. Ask students a year ahead of you, especially ones with similar habits, for their schedules.',
          },
          {
            kind: 'list',
            items: [
              'US schools typically allow four to eight weeks of dedicated preparation.',
              'Keep one catch-up day a week, and do not let it become a reason to fall behind.',
              'Revise the plan regularly against your actual progress.',
              'Study at a realistic level of detail: reading a full anatomy text in a few days is not a plan.',
              'Protect sleep, food and exercise, and avoid comparing your schedule with your peers’ schedules.',
            ],
          },
        ],
      },
      {
        title: 'Years prior',
        blocks: [
          {
            kind: 'p',
            text: 'Shelf exam scores correlate strongly with later Step 1 performance, as do undergraduate science GPA and MCAT scores. Buy your main review resources early in first year and use them alongside coursework, so the books are familiar and annotated by the time dedicated study starts.',
          },
        ],
      },
      {
        title: 'Months prior',
        blocks: [
          {
            kind: 'list',
            items: [
              'Check test dates and the application process; request accommodations as early as possible if you need them.',
              'Simulate a full-length exam under real conditions before dedicated study begins.',
              'Plan to finish at least one question bank, and leave time to redo missed and flagged questions — which can be half the bank.',
              'Do blocks under timed conditions; avoid tutor mode until you can finish blocks on pace.',
            ],
          },
        ],
      },
      {
        title: 'Dedicated weeks',
        blocks: [
          {
            kind: 'p',
            text: 'Go in with a working plan. Start with a full-length simulation: one NBME CBSSA plus the free NBME questions, or seven randomised blocks from a commercial bank. Reviewing a block properly can take two hours or more, so budget for it, and let the feedback decide what you study next.',
          },
          {
            kind: 'callout',
            title: 'The last two weeks',
            text: 'Shift from learning new material to review, practice questions and endurance. Keep your confidence: the final stretch is about consolidating what you have, not discovering what you have not.',
          },
        ],
      },
      {
        title: 'The final week',
        blocks: [
          {
            kind: 'list',
            items: [
              'Sleep on the schedule you will use on test day and start waking at that hour.',
              'Review the CBT tutorial once more and confirm your date and time with Prometric.',
              'Check your CIN, your photo ID and the name match between them.',
              'Confirm the centre location, the route, parking and public transport, and check the closures page.',
              'Plan lunch and pack what you need for the break.',
            ],
          },
        ],
      },
      {
        title: 'Day before and morning of',
        blocks: [
          {
            kind: 'p',
            text: 'Rest. Review only short-term material you already know; at this point reviewing familiar material is more effective than trying to learn something new. Do not change your routine or your caffeine, and do not go to bed hours earlier than usual; that is a common cause of a sleepless night.',
          },
          {
            kind: 'p',
            text: 'Eat a normal breakfast, wear loose clothing with few pockets, and arrive 30 minutes early — not much earlier, which only builds anxiety. Test the headphones during the tutorial. If you are ill, reschedule: the centre may stop your exam if you are visibly unwell, and an incomplete attempt still counts toward your limit.',
          },
        ],
      },
      {
        title: 'After the test',
        blocks: [
          {
            kind: 'p',
            text: 'Relax regardless of how it felt; most examinees pass, and uncertainty afterwards is normal. Expect a few days of re-entry, and send the book’s authors feedback if you have it. Results arrive in three to four weeks.',
          },
        ],
      },
    ],
    takeaways: [
      'Begin in first year; dedicated time is for consolidation, not first contact.',
      'Build the plan backwards from the test date, with one catch-up day a week.',
      'Simulate full-length exams early and let the feedback set your priorities.',
      'In the last week: sleep, confirm logistics, review what you know.',
    ],
    provenance: 'Adapted from “Guide to Efficient Exam Preparation,” Section I of First Aid for the USMLE Step 1 2026. App-specific framing is Stepwise’s, not the book’s.',
  },
  {
    slug: 'study-materials',
    number: 6,
    title: 'Study materials',
    summary: 'Fewer, better resources. Use questions to find conceptual gaps, and treat AI as a supplement.',
    minutes: 6,
    sections: [
      {
        title: 'Choosing review books',
        blocks: [
          {
            kind: 'p',
            text: 'Quality varies widely. Some books are too detailed to finish, some question books have not been updated for years, and some banks test a level of detail the exam does not. Read reviews, look through the book before buying, and weigh opinions against each other.',
          },
          {
            kind: 'list',
            items: [
              'If a book is not working, stop using it, however well rated or expensive it was.',
              'There is no perfect book for most subjects; students differ in what format they can use.',
              'Charts and diagrams suit physiology and biochemistry; tables and outlines suit microbiology.',
              'Series books share a style, which may not suit every subject; check how recent each edition really is.',
              'Supplement with your own notes from question banks and coursework.',
            ],
          },
        ],
      },
      {
        title: 'Question banks and practice tests',
        blocks: [
          {
            kind: 'p',
            text: 'Subscribe to at least one high-quality question bank. Practice exams are usually shorter and less clinical than the real thing. Use them for information about your strengths and weaknesses: they show which concepts are weak and how your test-taking holds up under time.',
          },
          {
            kind: 'p',
            text: 'After a practice test, go through every question and every answer choice, right or wrong. Knowing why a distractor is wrong matters as much as knowing why the answer is right. Do not panic at a low score; many questions are built to distract. Feed the misses and the guesses into your catch-up days.',
          },
        ],
      },
      {
        title: 'Apps and AI',
        blocks: [
          {
            kind: 'p',
            text: 'Apps make short review sessions possible away from a desk, and most major resources have one. AI is now a practical study companion, but it is a supplement to question banks and spaced repetition, not a replacement.',
          },
          {
            kind: 'list',
            items: [
              'Tailored mnemonics: “Create a food-related mnemonic for remembering adverse effects 1, 2 and 3 of drug A.”',
              'Compression: “Summarise this lecture into bullet points and cut the length by 80%.”',
              'Simplification: “Explain the complement pathway step by step, as if to a first-year student.”',
              'Exam-style items: “Write three multiple-choice questions, one vignette-style, on how renal tubular acidosis is tested.”',
              'Case practice: “Give me an exercise analysing acid–base disorders with Winter’s formula, with worked steps.”',
              'Planning: “Prepare a schedule to review this book over four weeks.”',
            ],
          },
          {
            kind: 'callout',
            title: 'Check everything',
            text: 'AI output can be inaccurate, outdated or biased. Cross-check facts against a trusted resource, and keep the actual retrieval work — questions and cards — in your own hands.',
          },
        ],
      },
      {
        title: 'What to limit',
        blocks: [
          {
            kind: 'p',
            text: 'Textbooks and course syllabi are poor Step 1 review: textbooks carry detail the exam does not test (dosages, complex structures), and syllabi reflect individual faculty emphases and vary between schools. Use them to fill a specific gap, not as your main pass through the material.',
          },
        ],
      },
    ],
    takeaways: [
      'Pick few resources and finish them; drop anything that is not working.',
      'Review every answer choice, not just the ones you missed.',
      'Use AI for mnemonics, summaries and practice items — then verify.',
      'Keep textbooks and syllabi for targeted gaps only.',
    ],
    provenance: 'Adapted from “Guide to Efficient Exam Preparation,” Section I of First Aid for the USMLE Step 1 2026. App-specific framing is Stepwise’s, not the book’s.',
  },
  {
    slug: 'test-taking-strategies',
    number: 7,
    title: 'Test-taking strategies',
    summary: 'Pace at a minute a question, never leave a blank, and know whether you are a good second-guesser.',
    minutes: 4,
    sections: [
      {
        title: 'Pacing',
        blocks: [
          {
            kind: 'p',
            text: 'Seven hours for up to 280 questions works out to about 90 seconds each, and 40 questions in a 60-minute block. Follow the one-minute rule: if you are still unsure after a minute, mark the question, make an educated guess and move on. That leaves roughly 20 minutes at the end to revisit everything you marked.',
          },
          {
            kind: 'p',
            text: 'Pacing errors have hurt well-prepared examinees. Keep an eye on the clock throughout, and remember that some items are experimental and unscored, which can make them feel unreasonably difficult.',
          },
        ],
      },
      {
        title: 'Approaching a question',
        blocks: [
          {
            kind: 'p',
            text: 'One useful technique is triage: label each question easy, workable or impossible, answer every easy one, resolve the workable ones in reasonable time, and guess quickly on the impossible ones.',
          },
          {
            kind: 'p',
            text: 'Another is to skim the answer choices for context, read the lead-in sentence at the end of the stem, then read the passage for only the information that bears on the question. That helps most on long vignettes. Try both on practice exams; if you freeze, take 30 seconds to reset rather than pushing through in a fog.',
          },
        ],
      },
      {
        title: 'Guessing and changing answers',
        blocks: [
          {
            kind: 'list',
            items: [
              'There is no penalty for a wrong answer, so never leave a question blank: eliminate, then guess.',
              'Studies show answer changes go from wrong to right more often than from right to wrong.',
              'Question banks report how many changes you made in each direction; use that to judge your own second-guessing.',
              'Go with your first hunch unless you know from that data that you are a good second-guesser.',
              'With spare time, reread the stem to check you did not misread the question rather than second-guessing the medicine.',
            ],
          },
        ],
      },
    ],
    takeaways: [
      'One minute per question; mark, guess and move.',
      'Triage: easy, workable, impossible — and never leave a blank.',
      'Go with your first hunch unless you know you are a good second-guesser.',
      'Keep 20 minutes for marked questions.',
    ],
    provenance: 'Adapted from “Guide to Efficient Exam Preparation,” Section I of First Aid for the USMLE Step 1 2026. App-specific framing is Stepwise’s, not the book’s.',
  },
  {
    slug: 'clinical-vignettes',
    number: 8,
    title: 'Clinical vignette strategies',
    summary: 'Vignettes describe classic presentations. Read the lead-in first and assume every detail matters.',
    minutes: 3,
    sections: [
      {
        title: 'What a vignette is',
        blocks: [
          {
            kind: 'p',
            text: 'A clinical vignette is a short description of a patient: demographics, presenting symptoms, signs and often a list of examination or laboratory findings. Step 1 has become increasingly clinical, and nearly three quarters of items open with a patient description, so be prepared to read quickly and think on your feet.',
          },
          {
            kind: 'p',
            text: 'A pseudovignette ends in a declarative recall question that does not need the case at all. Question writers try to avoid them, so treat every detail as necessary until proven otherwise.',
          },
        ],
      },
      {
        title: 'How to read one',
        blocks: [
          {
            kind: 'list',
            items: [
              'Expect the classic presentation of a disease, not a zebra: malar rash for lupus, nuchal rigidity for meningitis.',
              'Look for cardinal signs and symptoms rather than buzzwords.',
              'Use the labs and examination findings to rule diagnoses in or out; sometimes they give the answer away.',
              'The diagnosis is often stated near the end, with the question asking about a related aspect — do not stop reading once you have named the disease.',
              'Skim the choices and lead-in first if the stem is long, but not so fast that you misread what is being asked.',
            ],
          },
        ],
      },
    ],
    takeaways: [
      'Assume every line of the vignette is there for a reason.',
      'Classic presentations, cardinal findings, no buzzwords.',
      'Read the lead-in before the long stem when time is tight.',
      'The question often asks about the disease after you have diagnosed it.',
    ],
    provenance: 'Adapted from “Guide to Efficient Exam Preparation,” Section I of First Aid for the USMLE Step 1 2026. App-specific framing is Stepwise’s, not the book’s.',
  },
  {
    slug: 'if-you-think-you-failed',
    number: 9,
    title: 'If you think you failed',
    summary: 'Most examinees who feel unsure passed. Know the retake rules and keep your materials.',
    minutes: 2,
    sections: [
      {
        title: 'First, the odds',
        blocks: [
          {
            kind: 'p',
            text: 'Feeling unsure after the exam is normal, and the majority of examinees pass. Results arrive in three to four weeks.',
          },
        ],
      },
      {
        title: 'If you need to retake',
        blocks: [
          {
            kind: 'list',
            items: [
              'Save and organise your materials: review books, practice tests, notes and your decks.',
              'Learn the reapplication procedure, including deadlines and available dates.',
              'You may take Step 1 no more than three times in 12 months, with four attempts allowed in total.',
              'A fourth attempt must be at least 12 months after your first and at least 6 months after your most recent.',
              'If you passed, you cannot retake; check both your school’s and the NBME’s policies.',
              'Use the performance profile in a failing report to target weak areas without abandoning high-yield subjects.',
              'If anxiety becomes a problem, get counselling rather than pushing through alone.',
            ],
          },
          {
            kind: 'callout',
            title: 'An incomplete exam still counts',
            text: 'Once you enter your CIN the exam has started. Leaving early or skipping a block means no score is reported, and the attempt still counts toward your limit.',
          },
        ],
      },
    ],
    takeaways: [
      'Uncertainty after the exam is normal; most people pass.',
      'Four attempts total, at most three in 12 months.',
      'A failing report tells you which content areas to target.',
      'Keep your materials and your decks either way.',
    ],
    provenance: 'Adapted from “Guide to Efficient Exam Preparation,” Section I of First Aid for the USMLE Step 1 2026. App-specific framing is Stepwise’s, not the book’s.',
  },
  {
    slug: 'approaching-the-organ-systems',
    number: 10,
    title: 'Approaching the organ systems',
    summary: 'The second half of the book is organised by organ system, each with the same five subsections. Here is how to work through them.',
    minutes: 4,
    sections: [
      {
        title: 'One framework, repeated per system',
        blocks: [
          {
            kind: 'p',
            text: 'The high-yield facts are divided into the major organ systems. Within each organ system are several subsections, including embryology, anatomy, physiology, pathology and pharmacology.',
          },
          {
            kind: 'p',
            text: 'As you progress through an organ system, refer back to information in the previous subsections. That is how the basic science subsections become a vertically integrated framework for learning rather than five separate subjects.',
          },
          {
            kind: 'table',
            title: 'The organ systems, in book order',
            columns: ['System'],
            rows: [
              ['Cardiovascular'],
              ['Endocrine'],
              ['Gastrointestinal'],
              ['Hematology and Oncology'],
              ['Musculoskeletal, Skin, and Connective Tissue'],
              ['Neurology and Special Senses'],
              ['Psychiatry'],
              ['Renal'],
              ['Reproductive'],
              ['Respiratory'],
            ],
          },
          {
            kind: 'p',
            text: 'Each system becomes its own deck in Stepwise. The cards are grouped by subsection, so a system can be studied as one integrated module or subsection by subsection.',
          },
        ],
      },
      {
        title: 'Embryology',
        blocks: [
          {
            kind: 'p',
            text: 'Relevant embryology is included in each organ system subsection. It tends to correspond well with the relevant anatomy, especially with regard to congenital malformations.',
          },
        ],
      },
      {
        title: 'Anatomy',
        blocks: [
          {
            kind: 'p',
            text: 'Several topics fall under this heading, including gross anatomy, histology and neuroanatomy. Do not memorise all the small details, but do not ignore anatomy altogether: review what you have already learned and what you wish you had learned.',
          },
          {
            kind: 'p',
            text: 'Many questions require two or more steps. The first is to identify a structure on an anatomic cross section, electron micrograph or photomicrograph; the second may require its clinical significance. While studying, emphasise clinically relevant material.',
          },
          {
            kind: 'list',
            items: [
              'Gross and radiologic anatomy related to specific diseases, such as Pancoast tumor and Horner syndrome.',
              'Traumatic injuries, such as fractures and sensory or motor nerve deficits.',
              'Procedures, such as lumbar puncture, and common surgeries, such as cholecystectomy.',
              'Basic anatomy at key levels, such as a sagittal brain MRI or an axial CT of the midthorax, abdomen and pelvis.',
              'Basic neuroanatomy, especially pathways, blood supply and functional anatomy, along with its neuropathology and neurophysiology, which have good yield.',
            ],
          },
          {
            kind: 'callout',
            title: 'Images in the book are not a blueprint',
            text: 'Many of the photographic images are for illustrative purposes and are not necessarily reflective of Step 1 emphasis.',
          },
        ],
      },
      {
        title: 'Physiology',
        blocks: [
          {
            kind: 'p',
            text: 'Physiology is broad and concept oriented, so it does not lend itself as well to fact-based review. Graphs and diagrams are often the best study aids, especially given the number of questions that require interpreting them.',
          },
          {
            kind: 'p',
            text: 'Learn to apply basic physiologic relationships in a variety of ways, such as the Fick equation and clearance equations. Complex calculations are seldom required, but simple calculations and key relationships are important to grasp.',
          },
          {
            kind: 'p',
            text: 'Hormones are the focus of many questions: learn where, why and how they are synthesised and released, their regulatory mechanisms and their sites of action.',
          },
          {
            kind: 'p',
            text: 'Much of the tested physiology is clinically relevant and involves physiologic changes associated with pathologic processes, such as changes in pulmonary function with COPD. Review the physiologic changes found with common pathologies of the major organ systems, including the heart, lungs, kidneys, GI tract and endocrine glands.',
          },
        ],
      },
      {
        title: 'Pathology',
        blocks: [
          {
            kind: 'p',
            text: 'Pathology questions are difficult to prepare for because of the volume of material. Review the underlying physiology, the basic principles and the hallmark characteristics of the key diseases.',
          },
          {
            kind: 'p',
            text: 'Knowing only buzzword associations is no longer sufficient. Recognise the clinical descriptions of high-yield physical exam findings, the classic presenting signs and symptoms, and the associated laboratory findings.',
          },
          {
            kind: 'list',
            items: [
              'Delve into the signs, symptoms and pathophysiology of diseases with high prevalence in the United States, such as alcohol use disorder, diabetes, hypertension, heart failure, ischemic heart disease and infectious disease.',
              'Be prepared to think one step beyond the simple diagnosis, to treatment or complications.',
              'When a question includes a photomicrograph or gross specimen, read the question and choices carefully before looking at the illustration; the history helps identify the process.',
              'Pay attention to clues such as age, sex, ethnicity, occupation, recent activities and exposures, and specialised lab tests.',
            ],
          },
        ],
      },
      {
        title: 'Pharmacology',
        blocks: [
          {
            kind: 'p',
            text: 'Learn the key drugs and their characteristics, including mechanisms, clinical use and important adverse effects. Focus on the prototype drugs in each class, avoid memorising obscure derivatives, and learn the classic and distinguishing toxicities of the major drugs.',
          },
          {
            kind: 'callout',
            title: 'Skip dosages and brand names',
            text: 'Drug dosages and brand names are not worth memorising for this exam.',
          },
          {
            kind: 'p',
            text: 'Reviewing associated biochemistry, physiology and microbiology is useful while studying pharmacology. There is a strong emphasis on autonomic, CNS, antimicrobial and cardiovascular agents as well as NSAIDs, and newer drugs on the market are fair game.',
          },
        ],
      },
    ],
    takeaways: [
      'Every organ system repeats the same five subsections; read them against each other.',
      'Anatomy questions usually take two steps: name the structure, then explain its clinical significance.',
      'Physiology is concept- and graph-based; hormones and pathologic changes are high yield.',
      'Pathology rewards classic presentations and labs, not buzzwords alone.',
    ],
    provenance: 'Adapted from “Approaching the Organ Systems,” the introduction to Section III of First Aid for the USMLE Step 1 2026. The deck mapping described in the first section is Stepwise’s framing, not the book’s.',
  },
]
