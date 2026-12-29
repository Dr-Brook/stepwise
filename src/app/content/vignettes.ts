// Clinical vignettes for Learn. Each one restates findings already on a starter
// card, so the learner reads a presentation and names the condition, the way the
// exam asks. Nothing here is a new fact: a stem may use only what its card says,
// which tests/vignettes.test.ts checks for figures and prompts. Do not add an age,
// a value or a finding the card does not give.
//
// `card` is the prompt of the card the vignette belongs to. `answer` is the option
// text when the prompt itself would not read as an answer. Wrong options come from
// vignettes with the same `ask`.
export type Ask = 'diagnosis' | 'enzyme' | 'nerve' | 'lesion' | 'drug'

export type Vignette = { card: string; ask: Ask; stem: string; answer?: string }

export const ASK: Record<Ask, string> = {
  diagnosis: 'Which diagnosis is most likely?',
  enzyme: 'Which enzyme is deficient?',
  nerve: 'Which nerve or trunk is injured?',
  lesion: 'Which lesion best explains these findings?',
  drug: 'Which drug is the most likely cause?',
}

export const VIGNETTES: Vignette[] = [
  // Enzyme deficiencies
  { card: 'Enzyme deficient in phenylketonuria', ask: 'enzyme', answer: 'Phenylalanine hydroxylase', stem: 'A patient has phenyl ketones in the urine, and tyrosine has become an essential amino acid.' },
  { card: 'Enzyme deficient in classic homocystinuria', ask: 'enzyme', answer: 'Cystathionine-β-synthase', stem: 'A patient has a Marfan-like habitus with decreased intellect, thrombosis and downward and nasal lens dislocation.' },
  { card: 'Enzyme deficient in von Gierke disease (type I)', ask: 'enzyme', answer: 'Glucose-6-phosphatase', stem: 'A patient has severe fasting hypoglycemia and hepatomegaly, with elevated lactate, triglycerides and uric acid.' },
  { card: 'Enzyme deficient in Tay-Sachs disease', ask: 'enzyme', answer: 'Hexosaminidase A', stem: 'A patient has developmental regression, hyperacusis and a cherry-red macula, without hepatosplenomegaly.' },
  { card: 'Enzyme deficient in Gaucher disease', ask: 'enzyme', answer: 'Glucocerebrosidase (β-glucosidase)', stem: 'A patient has hepatosplenomegaly and bone crises. Affected cells resemble crumpled tissue paper.' },
  { card: 'Enzyme deficient in Niemann-Pick disease', ask: 'enzyme', answer: 'Sphingomyelinase', stem: 'A patient has hepatosplenomegaly, foam cells and a cherry-red macula.' },

  // Genetics, immunology and microbiology
  { card: 'Osteogenesis imperfecta', ask: 'diagnosis', stem: 'A patient has multiple fractures after minimal trauma, blue sclerae, opalescent teeth and hearing loss. Child abuse had been suspected.' },
  { card: 'Giardia lamblia', ask: 'diagnosis', answer: 'Giardiasis', stem: 'A patient has bloating and foul-smelling, nonbloody, fatty diarrhea. Stool shows multinucleated trophozoites.' },
  { card: 'Primary syphilis', ask: 'diagnosis', stem: 'A patient has a painless chancre with regional lymphadenopathy.' },
  { card: 'Secondary syphilis', ask: 'diagnosis', stem: 'A patient has fever, diffuse lymphadenopathy, a generalized rash and condylomata lata.' },
  { card: 'C1 inhibitor deficiency', ask: 'diagnosis', stem: 'A patient has hereditary angioedema with low C4, caused by unregulated kallikrein activity and bradykinin excess.' },
  { card: 'Paroxysmal nocturnal hemoglobinuria', ask: 'diagnosis', stem: 'A patient has hemolytic anemia, pancytopenia and atypical venous thrombosis. Red cells lack CD55 and CD59.' },
  { card: 'X-linked (Bruton) agammaglobulinemia', ask: 'diagnosis', stem: 'A patient has had recurrent bacterial and enteroviral infections since the age of 6 months. B cells and all immunoglobulin classes are absent, and there are no germinal centers.' },
  { card: 'DiGeorge syndrome', ask: 'diagnosis', stem: 'A patient has T-cell deficiency with thymic aplasia, hypocalcemia and a conotruncal cardiac defect.' },
  { card: 'Severe combined immunodeficiency', ask: 'diagnosis', stem: 'A patient has recurrent viral, bacterial, fungal and protozoal infections. Newborn screening showed low TRECs.' },
  { card: 'Chronic granulomatous disease', ask: 'diagnosis', stem: 'A patient has repeated infections with catalase-positive organisms, including Staphylococcus aureus and Aspergillus. The dihydrorhodamine test is abnormal.' },

  // Cardiovascular
  { card: 'Tetralogy of Fallot', ask: 'diagnosis', stem: 'A patient has spells triggered by crying, fever and exercise. Squatting raises SVR and reduces the right-to-left shunt.' },
  { card: 'Wide, fixed split S2', ask: 'diagnosis', answer: 'Atrial septal defect', stem: 'Auscultation reveals a wide, fixed split S2. O2 saturation rises in the RA, RV and pulmonary artery.' },
  { card: 'Continuous machine-like murmur at the left infraclavicular area', ask: 'diagnosis', answer: 'Patent ductus arteriosus', stem: 'A patient born prematurely has a continuous machine-like murmur at the left infraclavicular area.' },
  { card: 'Coarctation of the aorta', ask: 'diagnosis', stem: 'A patient with Turner syndrome has upper-extremity hypertension, brachiofemoral delay and rib notching.' },
  { card: 'Aortic stenosis murmur', ask: 'diagnosis', answer: 'Aortic stenosis', stem: 'A patient has syncope, angina and dyspnea on exertion. A crescendo-decrescendo systolic ejection murmur is loudest at the base and radiates to the carotids.' },
  { card: 'Mitral stenosis', ask: 'diagnosis', stem: 'A patient with a history of rheumatic fever has an opening snap followed by a delayed rumbling mid-to-late diastolic murmur.' },
  { card: 'Aortic regurgitation', ask: 'diagnosis', stem: 'A patient has an early diastolic, high-pitched blowing murmur at the left sternal border, with wide pulse pressure, a pistol-shot femoral pulse and head bobbing.' },
  { card: 'Cardiac tamponade', ask: 'diagnosis', stem: 'A patient has hypotension, distended neck veins, distant heart sounds and pulsus paradoxus. The ECG shows electrical alternans.' },
  { card: 'Hypertrophic cardiomyopathy', ask: 'diagnosis', stem: 'A young athlete has exertional syncope, an S4 and a systolic murmur. The condition is familial.' },
  { card: 'Atrial fibrillation', ask: 'diagnosis', stem: 'A patient with hypertension has an irregularly irregular rhythm with no discrete P waves.' },
  { card: 'Wolff-Parkinson-White syndrome', ask: 'diagnosis', stem: 'An ECG shows a delta wave, a wide QRS and a short PR interval.' },

  // Endocrine
  { card: 'Thyroglossal duct cyst', ask: 'diagnosis', stem: 'A patient has an anterior midline neck mass that moves with swallowing and tongue protrusion.' },
  { card: 'Hashimoto thyroiditis', ask: 'diagnosis', stem: 'A patient with hypothyroidism has a moderately enlarged, nontender thyroid. Anti-TPO antibodies are present, and histology shows Hürthle cells with lymphoid germinal centers.' },
  { card: 'Graves disease findings', ask: 'diagnosis', answer: 'Graves disease', stem: 'A patient has hyperthyroidism with exophthalmos, lid lag, pretibial myxedema and onycholysis.' },
  { card: 'Papillary thyroid carcinoma', ask: 'diagnosis', stem: 'A patient with a history of childhood irradiation has a thyroid tumor. Histology shows nuclei with clearing, nuclear grooves and psammoma bodies.' },
  { card: 'Medullary thyroid carcinoma', ask: 'diagnosis', stem: 'A thyroid tumor secretes calcitonin. Histology shows sheets of polygonal cells in an amyloid stroma that stains with Congo red.' },
  { card: 'Anaplastic thyroid carcinoma', ask: 'diagnosis', stem: 'An older patient has a rapidly enlarging neck mass causing dyspnea, dysphagia and hoarseness. Histology shows pleomorphic cells with frequent mitoses.' },
  { card: 'Primary hyperparathyroidism', ask: 'diagnosis', stem: 'A patient has hypercalcemia with hypophosphatemia, high PTH and high urinary cAMP, with osteitis fibrosa cystica.' },
  { card: 'Addison disease', ask: 'diagnosis', stem: 'A patient has hyperpigmentation and hyperkalemia, with low cortisol and high ACTH.' },
  { card: 'Primary hyperaldosteronism', ask: 'diagnosis', stem: 'A patient has treatment-resistant hypertension with high aldosterone and low renin.' },
  { card: 'Pheochromocytoma', ask: 'diagnosis', stem: 'A patient has episodic spells of hypertension from a tumor of adrenal chromaffin cells.' },
  { card: 'SIADH', ask: 'diagnosis', stem: 'A patient with small cell lung cancer has euvolemic hyponatremia, with concentrated urine and low serum osmolality.' },
  { card: 'Acromegaly', ask: 'diagnosis', stem: 'An adult has a large furrowed tongue, frontal bossing, coarsening features and impaired glucose tolerance. IGF-1 is high.' },
  { card: '21-hydroxylase deficiency', ask: 'diagnosis', stem: 'A virilized XX infant has salt wasting, with low cortisol and aldosterone and high 17-hydroxyprogesterone.' },

  // Gastrointestinal
  { card: 'Hirschsprung disease', ask: 'diagnosis', stem: 'A newborn has bilious emesis, abdominal distention and failure to pass meconium within 48 hours. Imaging shows a transition zone with a dilated proximal colon.' },
  { card: 'Intussusception', ask: 'diagnosis', stem: 'An infant has intermittent pain, currant-jelly stools and a sausage-shaped mass after a viral infection. Imaging shows a target sign.' },
  { card: 'Achalasia', ask: 'diagnosis', stem: 'A patient has progressive dysphagia to solids and liquids. Barium swallow shows a bird’s beak, and LES resting pressure is high.' },
  { card: 'Zollinger-Ellison syndrome', ask: 'diagnosis', stem: 'A patient has severe peptic ulcer disease with gastric mucosal growth and markedly raised gastrin.' },
  { card: 'Celiac disease', ask: 'diagnosis', stem: 'A patient has steatorrhea, iron deficiency and dermatitis herpetiformis. IgA anti-tissue transglutaminase antibodies are positive.' },
  { card: 'Acute pancreatitis', ask: 'diagnosis', stem: 'A patient has epigastric pain radiating to the back, with lipase at 3× the upper limit of normal.' },
  { card: 'Hemochromatosis', ask: 'diagnosis', stem: 'A patient over 40 has cirrhosis, diabetes and skin pigmentation. Hemosiderin is seen on Prussian blue stain.' },
  { card: 'Wilson disease', ask: 'diagnosis', stem: 'A patient has Kayser-Fleischer rings, hemolytic anemia and renal disease, with low ceruloplasmin.' },
  { card: 'Primary sclerosing cholangitis', ask: 'diagnosis', stem: 'A middle-aged man with ulcerative colitis has alternating strictures and beading of the bile ducts on MRCP. p-ANCA is positive and IgM is raised.' },

  // Hematology and oncology
  { card: 'Iron deficiency anemia', ask: 'diagnosis', stem: 'A patient has fatigue, restless legs, pica and koilonychia. Iron and ferritin are low, and TIBC is high.' },
  { card: 'G6PD deficiency smear', ask: 'diagnosis', answer: 'G6PD deficiency', stem: 'A blood smear shows bite cells, formed as splenic macrophages remove Heinz bodies from red cells.' },
  { card: 'Megaloblastic anemia', ask: 'diagnosis', stem: 'A blood smear shows macro-ovalocytes with hypersegmented neutrophils, and the reticulocyte index is low.' },
  { card: 'Hodgkin lymphoma', ask: 'diagnosis', stem: 'A patient has B symptoms and contiguous nodal spread. Biopsy shows CD15+ and CD30+ cells with bilobed owl-eye nuclei.' },
  { card: 'Burkitt lymphoma', ask: 'diagnosis', stem: 'A patient has a jaw lesion associated with EBV. Biopsy shows a starry-sky pattern of tingible-body macrophages.' },
  { card: 'Chronic lymphocytic leukemia', ask: 'diagnosis', stem: 'An asymptomatic patient over 60 has a CD20+, CD23+, CD5+ B-cell neoplasm with smudge cells.' },
  { card: 'Chronic myeloid leukemia', ask: 'diagnosis', stem: 'A patient has splenomegaly and a proliferation of mature and maturing granulocytes with basophilia. Testing shows t(9;22).' },
  { card: 'Multiple myeloma', ask: 'diagnosis', stem: 'A patient has hypercalcemia, renal insufficiency, anemia and lytic bone lesions, with rouleaux on smear.' },
  { card: 'von Willebrand disease', ask: 'diagnosis', stem: 'A patient has menorrhagia and epistaxis, and ristocetin aggregation fails.' },
  { card: 'Tumor lysis syndrome', ask: 'diagnosis', stem: 'After starting treatment for lymphoma, a patient has hyperkalemia, hyperphosphatemia, hypocalcemia, hyperuricemia and acute kidney injury.' },
  { card: 'Cyclophosphamide toxicity', ask: 'drug', answer: 'Cyclophosphamide', stem: 'A patient has hemorrhagic cystitis, which mesna would have helped prevent.' },
  { card: 'Cisplatin toxicity', ask: 'drug', answer: 'Cisplatin', stem: 'A patient has nephrotoxicity, peripheral neuropathy and ototoxicity.' },
  { card: 'Anthracycline toxicity', ask: 'drug', answer: 'Doxorubicin', stem: 'A patient has dilated cardiomyopathy and myelosuppression, which dexrazoxane might have limited.' },
  { card: 'Amiodarone toxicity', ask: 'drug', answer: 'Amiodarone', stem: 'A patient has pulmonary fibrosis, hypothyroidism, corneal deposits and blue-gray skin discoloration.' },
  { card: 'Lithium toxicity', ask: 'drug', answer: 'Lithium', stem: 'After starting a thiazide, a patient has vomiting, slurred speech, hyperreflexia, ataxia and nephrogenic diabetes insipidus.' },
  { card: 'Valproate', ask: 'drug', stem: 'A patient taking an anticonvulsant has sedation, weight gain, hair loss, hepatotoxicity and pancreatitis.' },

  // Musculoskeletal, skin and connective tissue
  { card: 'Axillary nerve injury', ask: 'nerve', answer: 'Axillary nerve', stem: 'After an anterior shoulder dislocation, a patient has a flattened deltoid and lost sensation over the lateral arm.' },
  { card: 'Radial nerve injury', ask: 'nerve', answer: 'Radial nerve', stem: 'After a midshaft humeral fracture, a patient has wrist drop and reduced grip strength.' },
  { card: 'Median nerve injury', ask: 'nerve', answer: 'Median nerve', stem: 'After a supracondylar fracture, a patient has a hand of benediction and lost sensation over the lateral 3½ fingers.' },
  { card: 'Ulnar nerve injury', ask: 'nerve', answer: 'Ulnar nerve', stem: 'After a hook of hamate fracture, a patient has lost finger abduction and adduction and sensation over the medial 1½ fingers.' },
  { card: 'Nerve injured by a fibular neck fracture', ask: 'nerve', answer: 'Common fibular (peroneal) nerve', stem: 'After a fracture, a patient has foot drop, with loss of dorsiflexion and eversion and sensory loss over the dorsum of the foot.' },
  { card: 'Gout crystals', ask: 'diagnosis', answer: 'Gout', stem: 'A patient has a red, swollen first MTP joint. Joint fluid shows needle-shaped, negatively birefringent crystals.' },
  { card: 'Systemic lupus erythematosus', ask: 'diagnosis', stem: 'A reproductive-age woman has fever, joint pain and a malar rash that spares the nasolabial folds.' },
  { card: 'Ankylosing spondylitis', ask: 'diagnosis', stem: 'A male patient aged 20–40 has symmetric spine and sacroiliac inflammation with uveitis. Imaging shows a bamboo spine.' },
  { card: 'Reactive arthritis', ask: 'diagnosis', stem: 'After a Chlamydia infection, a patient has conjunctivitis, urethritis and arthritis.' },
  { card: 'Psoriasis', ask: 'diagnosis', stem: 'A patient has papules and plaques with silvery scale on the knees and elbows, with nail pitting and a positive Auspitz sign.' },
  { card: 'Basal cell carcinoma', ask: 'diagnosis', stem: 'A patient has a waxy pink pearly nodule with telangiectasias and rolled borders on the sun-exposed face.' },

  // Neurology
  { card: 'Syringomyelia', ask: 'diagnosis', stem: 'A patient has a cape-like loss of pain and temperature over both upper extremities, with light touch preserved.' },
  { card: 'Middle cerebral artery stroke', ask: 'lesion', stem: 'A patient has contralateral paralysis and sensory loss of the lower face and upper limb, with aphasia.' },
  { card: 'Anterior cerebral artery stroke', ask: 'lesion', stem: 'A patient has contralateral paralysis and sensory loss of the lower limb, with urinary incontinence.' },
  { card: 'Posterior cerebral artery stroke', ask: 'lesion', stem: 'A patient has contralateral hemianopia with macular sparing.' },
  { card: 'Wallenberg syndrome', ask: 'lesion', answer: 'Lateral medullary infarct from PICA occlusion', stem: 'A patient has dysphagia, hoarseness, vertigo, ataxia and ipsilateral Horner syndrome, with pain and temperature loss in the ipsilateral face and contralateral body.' },
  { card: 'Weber syndrome', ask: 'lesion', answer: 'Midbrain infarct from paramedian PCA branches', stem: 'A patient has an ipsilateral CN III palsy with contralateral hemiplegia.' },
  { card: 'Brown-Séquard syndrome', ask: 'lesion', answer: 'Cord hemisection', stem: 'Below the lesion, a patient has ipsilateral loss of proprioception, vibration and fine touch and contralateral loss of pain and temperature.' },
  { card: 'Internuclear ophthalmoplegia', ask: 'lesion', answer: 'Medial longitudinal fasciculus lesion', stem: 'A patient with multiple sclerosis has impaired adduction of one eye with nystagmus of the other, abducting eye.' },
  { card: 'Gerstmann syndrome', ask: 'lesion', answer: 'Dominant parietal cortex lesion', stem: 'A patient has agraphia, acalculia, finger agnosia and left-right disorientation.' },
  { card: 'Klüver-Bucy syndrome', ask: 'lesion', answer: 'Bilateral amygdala lesions', stem: 'A patient with HSV-1 encephalitis has disinhibition, hyperphagia, hypersexuality and hyperorality.' },
  { card: 'Parinaud syndrome', ask: 'lesion', answer: 'Dorsal midbrain lesion', stem: 'A patient with a pineal gland tumor has impaired upward gaze.' },
  { card: 'Multiple sclerosis', ask: 'diagnosis', stem: 'A female patient aged 20–40 has optic neuritis with a relative afferent pupillary defect, cerebellar signs and internuclear ophthalmoplegia.' },
  { card: 'Parkinson disease', ask: 'diagnosis', stem: 'A patient has a resting pill-rolling tremor, cogwheel rigidity, shuffling gait and postural instability.' },
  { card: 'Huntington disease', ask: 'diagnosis', stem: 'A patient aged 30–50 has chorea, aggression, depression and dementia, with caudate and putamen atrophy.' },
  { card: 'Amyotrophic lateral sclerosis', ask: 'diagnosis', stem: 'A patient has flaccid weakness, fasciculations and atrophy alongside spasticity, hyperreflexia and clonus.' },
  { card: 'Subarachnoid hemorrhage', ask: 'diagnosis', stem: 'A patient has a sudden “worst headache of my life,” and the CSF is xanthochromic.' },
  { card: 'Migraine', ask: 'diagnosis', stem: 'A patient has unilateral pulsating headaches lasting 4–72 hours, with nausea, photophobia and aura.' },
  { card: 'Benign paroxysmal positional vertigo', ask: 'diagnosis', stem: 'A patient has episodes of vertigo lasting under a minute, provoked by head movement. The Dix-Hallpike maneuver is positive.' },

  // Psychiatry
  { card: 'Bulimia nervosa', ask: 'diagnosis', stem: 'A patient with a normal BMI has parotid hypertrophy, enamel erosion, dorsal hand calluses and hypokalemia with metabolic alkalosis.' },
  { card: 'Anorexia nervosa', ask: 'diagnosis', stem: 'A patient with an intense fear of weight gain has a BMI below 18.5, bradycardia, hypothermia, lanugo and amenorrhea.' },
  { card: 'Neuroleptic malignant syndrome', ask: 'diagnosis', stem: 'A patient taking an antipsychotic has fever, encephalopathy, unstable vitals, raised CK and lead-pipe rigidity.' },
  { card: 'Serotonin syndrome', ask: 'diagnosis', stem: 'A patient taking an SSRI and linezolid has clonus, hyperreflexia, hypertonia and tremor.' },
  { card: 'Delirium tremens', ask: 'diagnosis', stem: 'A hospitalized patient has autonomic instability and delirium 2–4 days after the last drink.' },
  { card: 'Panic disorder', ask: 'diagnosis', stem: 'A patient has recurrent attacks of intense fear that peak within 10 minutes, with palpitations, paresthesias and fear of dying.' },
  { card: 'Tourette syndrome', ask: 'diagnosis', stem: 'A patient under 18 has had sudden, recurrent, nonrhythmic motor and vocal tics for more than a year.' },
  { card: 'Illness anxiety disorder', ask: 'diagnosis', stem: 'A patient remains preoccupied with having a serious illness despite medical evaluation and reassurance, with minimal somatic symptoms.' },

  // Renal
  { card: 'Autosomal dominant polycystic kidney disease', ask: 'diagnosis', stem: 'A patient has flank pain, hematuria, hypertension and urinary infection, with bilateral enlarged cystic kidneys.' },
  { card: 'Renal cell carcinoma', ask: 'diagnosis', stem: 'A patient has flank pain, a palpable mass and hematuria, with secondary polycythemia and a varicocele.' },
  { card: 'Wilms tumor', ask: 'diagnosis', stem: 'A child aged 2–4 has a large palpable unilateral flank mass, hematuria and hypertension.' },
  { card: 'Renal artery stenosis', ask: 'diagnosis', stem: 'A patient has refractory hypertension with flash pulmonary edema and an epigastric bruit.' },
  { card: 'Fanconi syndrome', ask: 'diagnosis', stem: 'A patient has urinary loss of amino acids, glucose, bicarbonate and phosphate, with hypophosphatemia and hypokalemia.' },

  // Reproductive
  { card: 'Polycystic ovary syndrome', ask: 'diagnosis', stem: 'A patient has anovulation and hyperandrogenism, with a raised LH:FSH.' },
  { card: 'Endometriosis', ask: 'diagnosis', stem: 'A patient has dysmenorrhea, dyspareunia, infertility and abnormal uterine bleeding, with a normal exam.' },
  { card: 'Ectopic pregnancy', ask: 'diagnosis', stem: 'A patient with tubal scarring after PID has first-trimester bleeding and lower abdominal pain.' },
  { card: 'Preeclampsia', ask: 'diagnosis', stem: 'After 20 weeks of pregnancy, a patient has new-onset hypertension with proteinuria.' },
  { card: 'Hydatidiform mole', ask: 'diagnosis', stem: 'A patient has vaginal bleeding, emesis and uterine enlargement beyond dates, with theca lutein cysts and hCG-mediated hyperthyroidism.' },

  // Respiratory
  { card: 'Chronic bronchitis', ask: 'diagnosis', stem: 'A patient has had a productive cough for at least 3 months in 2 consecutive years.' },
  { card: 'Asthma', ask: 'diagnosis', stem: 'A patient with atopy has intermittent dyspnea, cough and wheezing triggered by allergens and exercise.' },
  { card: 'Small cell lung carcinoma', ask: 'diagnosis', stem: 'A patient with SIADH has a central, undifferentiated lung tumor that is positive for chromogranin A and synaptophysin.' },
  { card: 'Squamous cell lung carcinoma', ask: 'diagnosis', stem: 'A patient who uses cigarettes has a central hilar mass with cavitation and hypercalcemia. Histology shows keratin pearls and intercellular bridges.' },
  { card: 'Mesothelioma', ask: 'diagnosis', stem: 'A patient with asbestosis has a hemorrhagic exudative pleural effusion and pleural thickening. The tumor is calretinin positive.' },
  { card: 'Sarcoidosis', ask: 'diagnosis', stem: 'A patient has bilateral hilar lymphadenopathy with noncaseating granulomas, and raised ACE and calcium.' },
  { card: 'Bronchiectasis', ask: 'diagnosis', stem: 'A patient with cystic fibrosis has a chronic cough with daily purulent sputum. Imaging shows airway dilation and bronchial thickening.' },
  { card: 'Obstructive sleep apnea', ask: 'diagnosis', stem: 'A patient with obesity has loud snoring and daytime sleepiness, with normal daytime PaO2.' },
  { card: 'Primary spontaneous pneumothorax', ask: 'diagnosis', stem: 'A tall, thin young male has dyspnea and chest pain, with hyperresonance and diminished breath sounds on one side.' },
  { card: 'Silicosis', ask: 'diagnosis', stem: 'A patient who worked in sandblasting has upper-lobe nodular fibrosis.' },
]
