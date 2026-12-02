import { hueFor, id } from './db'

// The starter library: one deck per high-yield USMLE Step 1 subject. Each card
// is a term and a short, exam-shaped definition. Decks start with no progress,
// so mastery, due counts and the review schedule reflect only real studying.
//
// Section III organ-system decks are added in the book's order: Cardiovascular,
// Endocrine, Gastrointestinal, Hematology and Oncology, Musculoskeletal/Skin/
// Connective Tissue, Neurology and Special Senses, Psychiatry, Renal,
// Reproductive, Respiratory. ("Approaching the Organ Systems" is the guide
// chapter, not a deck.)
type SeedDeck = {
  title: string
  description: string
  cards: [string, string][]
  // Prompts an earlier shipment of this deck carried and the content has since
  // folded into another card. Only a library seeded before the version gate still
  // holds them; see syncDeck.
  retired?: string[]
}

// Every deck is filed under its book section, chapter and topic so the library
// can group them. Section I is the study guide, Section II the basic sciences,
// Section III the organ systems. No deck is left without a source section: the
// cross-cutting physiology and anatomy cards sit in the organ-system deck whose
// chapter teaches them, and the lab-values tables are one deck per table.
const FILING: Record<string, { section: string; chapter: string; topic: string }> = {
  'Molecular biology': { section: 'Section II', chapter: 'Biochemistry', topic: 'Molecular biology' },
  'Genetics': { section: 'Section II', chapter: 'Biochemistry', topic: 'Genetics' },
  'Laboratory techniques': { section: 'Section II', chapter: 'Biochemistry', topic: 'Laboratory techniques' },
  'Metabolism & nutrition': { section: 'Section II', chapter: 'Biochemistry', topic: 'Metabolism and nutrition' },
  'Microbiology': { section: 'Section II', chapter: 'Microbiology', topic: 'Bacteriology, mycology, parasitology, virology' },
  'Immunology': { section: 'Section II', chapter: 'Immunology', topic: 'Immune responses and immune disorders' },
  'Pathology': { section: 'Section II', chapter: 'Pathology', topic: 'Cell injury, inflammation and neoplasia' },
  'Pharmacology': { section: 'Section II', chapter: 'Pharmacology', topic: 'Kinetics, receptors and toxicities' },
  'Public health sciences': { section: 'Section II', chapter: 'Public health sciences', topic: 'Epidemiology, biostatistics, ethics' },
  'Lab values — blood and serum': { section: 'Section I', chapter: 'Guide to efficient exam preparation', topic: 'Blood, plasma and serum' },
  'Lab values — hematologic': { section: 'Section I', chapter: 'Guide to efficient exam preparation', topic: 'Hematologic' },
  'Lab values — CSF, urine and other': { section: 'Section I', chapter: 'Guide to efficient exam preparation', topic: 'CSF, urine and body mass index' },
  'Cardiovascular': { section: 'Section III', chapter: 'Cardiovascular', topic: 'Heart and vessels' },
  'Endocrine': { section: 'Section III', chapter: 'Endocrine', topic: 'Endocrine glands' },
  'Gastrointestinal': { section: 'Section III', chapter: 'Gastrointestinal', topic: 'Gut, liver and pancreas' },
  'Hematology & oncology': { section: 'Section III', chapter: 'Hematology and oncology', topic: 'Blood and tumors' },
  'MSK, skin & connective tissue': { section: 'Section III', chapter: 'Musculoskeletal, skin and connective tissue', topic: 'Bone, joint, skin and connective tissue' },
  'Neurology & special senses': { section: 'Section III', chapter: 'Neurology and special senses', topic: 'Nervous system, eye and ear' },
  'Psychiatry': { section: 'Section III', chapter: 'Psychiatry', topic: 'Psychiatric disorders and drugs' },
  'Renal': { section: 'Section III', chapter: 'Renal', topic: 'Kidney and urinary tract' },
  'Reproductive': { section: 'Section III', chapter: 'Reproductive', topic: 'Reproductive system' },
  'Respiratory': { section: 'Section III', chapter: 'Respiratory', topic: 'Lungs and pleura' },
}

const decks: SeedDeck[] = [
  {
    title: 'Molecular biology',
    description: 'Chromatin, DNA, replication and nucleotide synthesis from the Section II biochemistry chapter.',
    cards: [
      ['Collagen types I to IV', 'Type I: bone, skin and tendon (decreased in osteogenesis imperfecta type I). Type II: cartilage. Type III: arteries and reticulin. Type IV: basement membrane'],
      ['Nucleotide structure', 'Purines (A, G) have 2 rings and pyrimidines (C, U, T) have 1; deamination converts cytosine to uracil, adenine to hypoxanthine, guanine to xanthine and 5-methylcytosine to thymine, and methylation of uracil makes thymine'],
      ['DNA replication direction', 'Synthesis proceeds 5′ to 3′ in a semiconservative fashion, continuously on the leading strand and discontinuously as Okazaki fragments on the lagging strand'],
      ['Lac operon', 'When glucose is absent and lactose is available, E coli switches to lactose metabolism by activating the lac operon'],
      ['Heterochromatin', 'Highly condensed chromatin that appears darker on electron microscopy and is transcriptionally inactive, with increased methylation and decreased acetylation; Barr bodies are heterochromatin visible at the nuclear periphery'],
      ['Euchromatin', 'Less condensed chromatin that appears lighter on electron microscopy, is sterically accessible and transcriptionally active'],
      ['DNA methylation', 'Reversibly changes expression without changing sequence: promoter CpG methylation usually silences transcription, and it underlies imprinting, transposable element repression, X inactivation (lyonization), aging and carcinogenesis, with dysregulation implicated in fragile X syndrome'],
      ['Histone methylation', 'Usually causes reversible transcriptional suppression, though it can activate depending on the location of the methyl groups; lysine and arginine residues of histones can be methylated'],
      ['Histone acetylation', 'Removal of the histone’s positive charge relaxes DNA coiling and increases transcription; thyroid hormone receptor acetylation alters thyroid hormone synthesis'],
      ['Histone deacetylation', 'Removal of acetyl groups tightens DNA coiling and decreases transcription; it may be responsible for altered gene expression in Huntington disease'],
      ['Timing of DNA and histone synthesis', 'Both occur during S phase; mitochondrial DNA is circular, does not bind histones and is inherited maternally'],
      ['C-G versus A-T base pairs', 'A C-G pair has 3 hydrogen bonds and an A-T pair has 2, so higher C-G content raises the melting temperature of DNA'],
      ['Nucleoside versus nucleotide', 'A nucleoside is a base plus a (deoxy)ribose; a nucleotide adds phosphate and is linked by a 3′-5′ phosphodiester bond, and the 5′ end of an incoming nucleotide bears the triphosphate that supplies the bond energy'],
      ['Amino acids required for purine synthesis', 'Glycine, aspartate and glutamine, with tetrahydrofolate also required'],
      ['Rate-limiting enzyme of de novo pyrimidine synthesis', 'Carbamoyl phosphate synthetase II (CPS2)'],
      ['Orotic aciduria', 'Impaired conversion of orotic acid to UMP causes excess orotic acid excretion with megaloblastic anemia and failure to thrive'],
      ['Leflunomide', 'Inhibits dihydroorotate dehydrogenase in pyrimidine synthesis'],
      ['5-fluorouracil and capecitabine', 'Capecitabine is a prodrug of 5-FU, which forms 5-F-dUMP and inhibits thymidylate synthase, lowering deoxythymidine monophosphate'],
      ['6-mercaptopurine and azathioprine', 'Converted to 6-thioguanine nucleotides for immunosuppression; concurrent xanthine oxidase inhibitors such as allopurinol raise their toxicity'],
      ['Mycophenolate and ribavirin', 'Inhibit inosine monophosphate dehydrogenase in purine synthesis'],
      ['Hydroxyurea', 'Inhibits ribonucleotide reductase'],
      ['Methotrexate, trimethoprim and pyrimethamine', 'Inhibit dihydrofolate reductase, reducing the tetrahydrofolate needed for nucleotide synthesis'],
    ],
  },
  {
    title: 'Genetics',
    description: 'Inheritance patterns, mutations and imprinting from the Section II biochemistry chapter.',
    cards: [
      ['Enzyme deficient in phenylketonuria', 'Phenylalanine hydroxylase, so tyrosine becomes essential and phenyl ketones appear in urine; tetrahydrobiopterin (BH4) is a required cofactor'],
      ['Enzyme deficient in classic homocystinuria', 'Cystathionine-β-synthase, causing homocysteine buildup: Marfan-like habitus with decreased intellect, thrombosis and downward/nasal lens dislocation'],
      ['Mismatch repair deficiency', 'Mismatched nucleotides in the newly synthesized strand go unrepaired (normally repaired in S phase), causing Lynch syndrome (hereditary nonpolyposis colorectal cancer)'],
      ['Mitochondrial inheritance', 'Transmitted only through the mother; all offspring of an affected female may be affected, with variable expression from heteroplasmy (eg, Leber hereditary optic neuropathy)'],
      ['Prader-Willi and Angelman syndromes', 'Examples of uniparental disomy; most occurrences of UPD produce a normal phenotype, and isodisomy explains a recessive disorder when only one parent is a carrier'],
      ['Anticipation', 'Increased severity or earlier onset of disease in succeeding generations, as in the trinucleotide repeat diseases such as Huntington disease'],
      ['Loss of heterozygosity', 'For a tumor suppressor gene, the wild-type allele must also be deleted, mutated or eliminated before cancer develops (the two-hit hypothesis, as in retinoblastoma, Lynch syndrome and Li-Fraumeni syndrome); this is not true of oncogenes'],
      ['Epistasis', 'The allele of one gene affects the phenotypic expression of alleles in another gene, as in albinism and alopecia'],
      ['Mosaicism', 'Genetically distinct cell lines in the same individual: somatic mosaicism arises from mitotic errors after fertilization and propagates through tissues, while germline mosaicism is confined to egg or sperm and is suspected when parents and relatives are unaffected, as in McCune-Albright syndrome from a GNAS activating mutation'],
      ['Osteogenesis imperfecta', 'COL1A1 or COL1A2 defects; the most common form is autosomal dominant with decreased production of otherwise normal type I collagen, giving multiple fractures after minimal trauma, blue sclerae, opalescent teeth and hearing loss, and it may be mistaken for child abuse'],
      ['Cystic fibrosis genetics', 'Autosomal recessive defect in CFTR on chromosome 7 (ΔF508 deletion); the most common lethal genetic disease in patients of European ancestry'],
      ['Linkage disequilibrium', 'Alleles occur together more or less often than expected by chance; it is measured in a population rather than a family and varies between populations, as with HLA and CFTR'],
    ],
  },
  {
    title: 'Laboratory techniques',
    description: 'The blots and immunoassays the exam expects you to tell apart, from the Section II biochemistry chapter.',
    cards: [
      ['ELISA', 'Detects a specific antigen (direct) or antibody (indirect) using an enzyme-linked antibody that produces a detectable signal; used to screen for HIV'],
      ['Northern, Western and Southwestern blots', 'Northern detects RNA (mRNA levels, splicing errors); Western detects protein with a labeled antibody; Southwestern detects DNA-binding proteins with labeled double-stranded DNA'],
      ['Polymerase chain reaction', 'Amplifies a DNA fragment: denaturation separates the strands, annealing lets primers bind the target sequence, and elongation extends them with a heat-stable DNA polymerase and deoxynucleotide triphosphates; used diagnostically for neonatal HIV and herpes encephalitis'],
      ['Southern blot', 'DNA is cleaved, separated by gel electrophoresis and transferred to a membrane, then a labeled DNA probe anneals to its complementary strand; it identifies the size of specific sequences, such as heterozygosity or the number of CGG repeats in FMR1 for fragile X syndrome'],
      ['Northern blot', 'RNA is electrophoresed and probed to study mRNA levels and size, which reflect gene expression and reveal splicing errors'],
      ['Western blot', 'Protein is separated by gel electrophoresis, transferred to a membrane and bound by a labeled antibody, identifying the protein and its quantity'],
      ['Flow cytometry', 'Assesses size, granularity and protein expression (immunophenotype) of individual cells'],
      ['CRISPR-Cas9', 'A guide RNA directs Cas9 to a sequence; nonhomologous end joining produces frameshift inactivation (knock-out), while a donor DNA template with homology-directed repair produces a knock-in'],
      ['Spectral karyotyping', 'Chromosomes are painted with fluorescent probes that distinguish each one, identifying aneuploidies and translocations, including unbalanced translocations, duplications and microdeletions'],
    ],
  },
  {
    title: 'Metabolism & nutrition',
    description: 'Storage diseases, fuel use and the regulated enzymes of metabolism, from the Section II biochemistry chapter.',
    cards: [
      ['Enzyme deficient in von Gierke disease (type I)', 'Glucose-6-phosphatase: severe fasting hypoglycemia, hepatomegaly, and elevated lactate, triglycerides and uric acid; treat with frequent glucose or cornstarch'],
      ['Enzyme deficient in Tay-Sachs disease', 'Hexosaminidase A, causing GM2 ganglioside accumulation: developmental regression, hyperacusis, a cherry-red macula, and no hepatosplenomegaly'],
      ['Enzyme deficient in Gaucher disease', 'Glucocerebrosidase (β-glucosidase), causing glucocerebroside accumulation: hepatosplenomegaly, bone crises and Gaucher cells resembling crumpled tissue paper'],
      ['Enzyme deficient in Niemann-Pick disease', 'Sphingomyelinase, causing sphingomyelin and cholesterol accumulation: hepatosplenomegaly, foam cells and a cherry-red macula'],
      ['Hurler versus Hunter syndrome', 'Hurler: α-L-iduronidase, autosomal recessive, with corneal clouding. Hunter: iduronate-2-sulfatase, X-linked recessive, no corneal clouding, aggressive behavior'],
      ['Thiamine (B1) cofactors and deficiency', 'Pyruvate dehydrogenase, α-ketoglutarate dehydrogenase and transketolase; deficiency causes Wernicke encephalopathy, Korsakoff syndrome and beriberi. Give thiamine before dextrose'],
      ['Rate-limiting step of the urea cycle', 'Carbamoyl phosphate synthetase I, allosterically activated by N-acetylglutamate'],
      ['Regulation of cholesterol synthesis', 'HMG-CoA reductase is increased by insulin, thyroxine and estrogen, and decreased by glucagon and cholesterol'],
      ['Fuel use in prolonged starvation', 'After day 3, ketone bodies become the brain’s main energy source; glycogen reserves are depleted after day 1, and RBCs cannot use ketone bodies'],
      ['Fatty acid synthesis regulation', 'Acetyl-CoA carboxylase is activated by insulin and citrate and inhibited by glucagon and palmitoyl-CoA'],
      ['Ketogenesis', 'HMG-CoA synthase is the regulated step, induced in the fasting state'],
    ],
  },
  {
    title: 'Pharmacology',
    description: 'Kinetics, receptor pharmacology and the classic toxicities, from the Section II pharmacology chapter.',
    cards: [
      ['First-order elimination', 'A constant fraction of the drug is eliminated per unit time, so plasma concentration falls exponentially; most drugs follow this'],
      ['Zero-order elimination', 'A constant amount is eliminated per unit time regardless of concentration, so plasma concentration falls linearly: phenytoin, ethanol, and aspirin at high or toxic doses'],
      ['Time to steady state on a constant infusion', 'Four to five half-lives; 3.3 half-lives bring the drug to 90% of steady state, independent of dose and dosing frequency'],
      ['Loading versus maintenance dose', 'Loading dose = Cp × Vd / F; maintenance dose = Cp × CL × τ / F. In renal or liver disease the maintenance dose falls but the loading dose is usually unchanged'],
      ['Reversible competitive inhibitor', 'Raises Km, leaves Vmax unchanged, and can be overcome by increasing substrate concentration'],
      ['Noncompetitive inhibitor', 'Lowers Vmax, leaves Km unchanged, and cannot be overcome by increasing substrate concentration'],
      ['Efficacy versus potency', 'Efficacy is the maximal effect (Emax, the y-value); potency is the dose needed for a given effect (EC50, the x-value); the two are unrelated'],
      ['Therapeutic index', 'TD50 / ED50; a low index requires monitoring, as with warfarin, theophylline, digoxin, antiepileptic drugs and lithium'],
      ['Additive versus synergistic effect', 'Additive: the combined effect equals the sum (aspirin with acetaminophen). Synergistic: it exceeds the sum (clopidogrel with aspirin)'],
      ['Organophosphate poisoning', 'Irreversible AChE inhibition causing DUMBBELSS muscarinic effects, neuromuscular blockade and CNS effects; atropine for muscarinic symptoms, pralidoxime to regenerate AChE if given early'],
      ['Atropine adverse effects', 'Dry mouth, mydriasis and cycloplegia, tachycardia, flushed skin, constipation and disorientation; can precipitate angle-closure glaucoma and urinary retention with prostatic hyperplasia'],
      ['Beta1-selective blockers', 'Atenolol, betaxolol, bisoprolol, esmolol and metoprolol; nadolol, propranolol and timolol are nonselective'],
      ['PDE-5 inhibitors', 'Contraindicated with nitrates because of hypotension; sildenafil also causes cyanopsia by inhibiting PDE-6 in the retina'],
      ['Drugs that prolong the QT interval', 'Methadone, class IA and III antiarrhythmics, macrolides, fluoroquinolones, antipsychotics, TCAs, ondansetron and azole antifungals; risk of torsades de pointes'],
      ['Malignant hyperthermia', 'Triggered by inhaled anesthetics and succinylcholine in patients with a ryanodine receptor mutation; antidote is dantrolene'],
      ['Bioavailability', 'The fraction of an administered dose reaching systemic circulation: 100% for an IV dose, but typically under 100% orally because of incomplete absorption and first-pass metabolism'],
      ['Cytochrome P-450 inducers', 'St John’s wort, phenytoin, phenobarbital, modafinil, nevirapine, rifampin, griseofulvin, carbamazepine and chronic alcohol overuse induce CYP enzymes and lower levels of substrates such as warfarin, oral contraceptives and anti-epileptics'],
      ['Physostigmine', 'Raises acetylcholine and crosses the blood-brain barrier because it is uncharged, making it the antidote for anticholinergic toxicity such as atropine overdose'],
    ],
  },
  {
    title: 'Microbiology',
    description: 'Bacteriology, mycology, parasitology and virology, from the Section II microbiology chapter.',
    cards: [
      ['Exotoxins versus endotoxins', 'Exotoxins are secreted polypeptides, often plasmid- or phage-encoded, highly toxic, heat-labile (except staphylococcal enterotoxin) and make good toxoid vaccines; endotoxin is lipid A of gram-negative LPS, released on lysis, poorly antigenic and causes fever, shock and DIC'],
      ['Protein A', 'Staphylococcus aureus surface protein that binds the Fc region of IgG, preventing opsonization and phagocytosis'],
      ['M protein', 'Group A streptococcal surface protein that prevents phagocytosis and shares homology with cardiac myosin, which may underlie acute rheumatic fever'],
      ['IgA protease', 'Cleaves IgA to allow colonization of mucous membranes; secreted by Streptococcus pneumoniae, Haemophilus influenzae type b and Neisseria (SHiN)'],
      ['Encapsulated bacteria and asplenia', 'Capsules resist phagocytosis, so asplenic patients need vaccines against Neisseria meningitidis, Streptococcus pneumoniae and Haemophilus influenzae type b'],
      ['Special culture media', 'Haemophilus influenzae grows on chocolate agar with factors V (NAD+) and X (hematin); Neisseria species grow on Thayer-Martin agar, which inhibits gram-positive organisms'],
      ['Superantigens', 'Cross-link the T-cell receptor β region to MHC II outside the antigen-binding site, causing overwhelming cytokine release: staphylococcal toxic shock syndrome toxin-1 and streptococcal erythrogenic exotoxin A'],
      ['Lysogenic phage-encoded toxins', 'Group A streptococcal erythrogenic toxin, botulinum toxin, cholera toxin, diphtheria toxin and Shiga toxin (ABCD’S)'],
      ['Stages of syphilis', 'Primary: painless chancre with regional lymphadenopathy. Secondary: fever, diffuse lymphadenopathy, generalized rash and condylomata lata. Tertiary: gummas, tabes dorsalis, general paresis, aortitis and Argyll Robertson pupil'],
      ['Giardia lamblia', 'Cysts in water cause bloating and foul-smelling, nonbloody, fatty diarrhea; diagnosis is by multinucleated trophozoites or cysts in stool'],
      ['Plasmodium species', 'Anopheles mosquito transmission; P malariae causes a 72-hour quartan fever, P vivax/ovale a 48-hour tertian fever with liver hypnozoites (treat with primaquine), and P falciparum severe irregular fever with cerebral malaria'],
      ['Prion disease', 'PrPc converts to protease-resistant β-pleated PrPsc, which resists standard sterilizing procedures including autoclaving; causes spongiform encephalopathy with dementia, ataxia and startle myoclonus (Creutzfeldt-Jakob disease)'],
      ['Opportunistic infections at CD4+ <200/mm3', 'Histoplasma, HIV dementia and nephropathy, JC virus progressive multifocal leukoencephalopathy, HHV-8 Kaposi sarcoma, Pneumocystis jirovecii pneumonia and Bartonella bacillary angiomatosis'],
      ['HSV-1 versus HSV-2', 'HSV-1 spreads by respiratory secretions and saliva, causes gingivostomatitis, cold sores and temporal lobe encephalitis, and latently infects trigeminal ganglia; HSV-2 spreads sexually or perinatally, causes genital and neonatal herpes, and latently infects sacral ganglia'],
      ['Antigenic shift versus drift', 'Shift is reassortment of segmented influenza genomes, producing major pandemics; drift is random mutation in hemagglutinin or neuraminidase genes, producing seasonal epidemics'],
      ['Cryptococcus neoformans', 'Encapsulated yeast that stains with India ink, with mucicarmine staining the thick polysaccharide capsule red; urease positive'],
      ['Candida albicans', 'Oral thrush is a scrapable white plaque with pseudohyphae on microscopy, appearing at CD4+ counts below 500/mm3'],
      ['Sterilization', 'Autoclaving kills Bacillus and Clostridium spores; prions resist standard autoclaving and other standard sterilizing procedures'],
      ['Antibiotic resistance mechanisms', 'Enzymatic inactivation such as penicillinase cleaving penicillins, drug modification as with aminoglycosides and chloramphenicol, and altered ribosomal or other drug targets'],
    ],
  },
  {
    title: 'Immunology',
    description: 'Lymphoid organs, antibodies, complement, hypersensitivity and immunodeficiency, from the Section II immunology chapter.',
    cards: [
      ['Splenic dysfunction and encapsulated organisms', 'Loss of splenic IgM and C3b opsonization raises susceptibility to encapsulated organisms, most often pneumococci, meningococci and Haemophilus influenzae type b; patients should be vaccinated against them'],
      ['MHC I versus MHC II', 'MHC I (HLA-A, -B, -C) is on all nucleated cells and presents endogenous antigen to CD8+ T cells; MHC II (HLA-DP, -DQ, -DR) is on APCs and presents exogenous antigen to CD4+ T cells'],
      ['Natural killer cells', 'Innate lymphoid cells that kill virally infected and tumor cells with perforin and granzymes, especially when MHC I is absent; CD16 mediates antibody-dependent cellular cytotoxicity and they secrete IFN-γ'],
      ['Positive versus negative selection', 'Positive selection in the thymic cortex keeps T cells that recognize self-peptide–MHC; negative selection in the medulla deletes those that bind self too strongly, driven by AIRE'],
      ['IgG versus IgM', 'IgG is the main antibody of the secondary response, the most abundant serum isotype, fixes complement, and is the only isotype that crosses the placenta; IgM is the first antibody produced, a pentamer with J chain, and fixes complement'],
      ['IgA', 'Dimer with J chain in secretions, transported across epithelium by transcytosis with a secretory component; does not fix complement and is the most produced antibody'],
      ['IgE', 'Binds mast cells and basophils; allergen cross-linking triggers immediate type I hypersensitivity with histamine release, and it contributes to parasite immunity by activating eosinophils'],
      ['Complement effector functions', 'C3b opsonizes; C3a, C4a and C5a cause anaphylaxis; C5a is chemotactic for neutrophils; C5b-9 forms the membrane attack complex that lyses gram-negative bacteria'],
      ['C1 inhibitor deficiency', 'Hereditary angioedema from unregulated kallikrein activity and bradykinin excess, with low C4; ACE inhibitors are contraindicated, and ecallantide or icatibant are treatments'],
      ['Paroxysmal nocturnal hemoglobinuria', 'An acquired PIGA mutation loses GPI anchors, so CD55 and CD59 are absent and complement causes intravascular hemolysis; triad of hemolytic anemia, pancytopenia and atypical venous thrombosis'],
      ['Type I hypersensitivity', 'IgE cross-links on presensitized mast cells, releasing histamine, tryptase and leukotrienes within minutes; a late phase hours later recruits eosinophils. Examples: anaphylaxis, allergic asthma'],
      ['Type II hypersensitivity', 'IgG or IgM binds cell-surface antigens or matrix, causing complement- and Fc-mediated destruction, inflammation, or receptor dysfunction (Goodpasture, myasthenia gravis, Graves disease, autoimmune hemolytic anemia)'],
      ['Type III hypersensitivity', 'Antigen–antibody complexes (mostly IgG) activate complement and attract neutrophils, whose enzymes damage endothelium (SLE, poststreptococcal glomerulonephritis, serum sickness)'],
      ['Type IV hypersensitivity', 'T-cell mediated and antibody-independent: CD8+ cytotoxicity and CD4+ cytokine-driven inflammation developing over hours to days (contact dermatitis, PPD, graft-versus-host disease)'],
      ['X-linked (Bruton) agammaglobulinemia', 'BTK mutation blocks B-cell maturation: recurrent bacterial and enteroviral infections after 6 months, absent B cells and all immunoglobulin classes, and no germinal centers; live vaccines are contraindicated'],
      ['DiGeorge syndrome', '22q11 deletion with failure of the third and fourth pharyngeal pouches: thymic aplasia with T-cell deficiency, hypocalcemia from parathyroid aplasia, and conotruncal cardiac defects (CATCH-22)'],
      ['Severe combined immunodeficiency', 'Most commonly an X-linked IL-2 receptor gamma chain defect, with ADA deficiency and RAG mutations as other causes: recurrent viral, bacterial, fungal and protozoal infections, and low TRECs on newborn screening'],
      ['Chronic granulomatous disease', 'NADPH oxidase defect impairs the respiratory burst, raising susceptibility to catalase-positive organisms (Staphylococcus aureus, Aspergillus); confirmed by an abnormal dihydrorhodamine test'],
      ['Transplant rejection', 'Hyperacute: pre-existing antibodies, within minutes. Acute: T-cell mediated, weeks to months. Chronic: CD4+ T cells respond to donor peptides over months to years, with arteriosclerosis and fibrosis'],
      ['Calcineurin inhibitors', 'Cyclosporine binds cyclophilin and tacrolimus binds FKBP, both blocking IL-2 transcription; both are nephrotoxic, with gingival hyperplasia and hirsutism from cyclosporine and more diabetes from tacrolimus'],
      ['IL-10', 'Attenuates the inflammatory response by decreasing MHC class II and Th1 cytokines and inhibiting activated macrophages and dendritic cells; also secreted by regulatory T cells'],
      ['IL-13', 'Promotes IgE production by B cells and induces alternative macrophage activation'],
      ['TNF-α', 'Activates endothelium, recruits white cells, causes vascular leak and cachexia in malignancy, and maintains granulomas in TB; with IL-1 and IL-6 it mediates fever and sepsis'],
      ['IL-8', 'Major chemotactic factor for neutrophils'],
      ['NK cell killing', 'NK cells kill via inhibitory signals lost from MHC I on the target cell and by antibody-dependent cell-mediated cytotoxicity, where CD16 binds the Fc of bound IgG'],
      ['Testing for type I hypersensitivity', 'Skin testing or blood ELISA for allergen-specific IgE, as in anaphylaxis to food, drugs or bee stings and in allergic asthma'],
    ],
  },
  {
    title: 'Pathology',
    description: 'Cell injury, inflammation, neoplasia and aging, from the Section II pathology chapter.',
    cards: [
      ['Reversible versus irreversible cell injury', 'Reversible injury begins with ATP depletion and cellular swelling, the earliest morphologic change; irreversible injury adds plasma membrane breakdown with enzyme leak and Ca2+ influx, mitochondrial damage and lysosomal rupture'],
      ['Types of necrosis', 'Coagulative: ischemia, with preserved cell outlines. Liquefactive: bacterial abscess and CNS infarct. Caseous: TB and fungi. Fat: pancreatitis. Fibrinoid: vasculitis. Gangrenous: ischemic extremity'],
      ['Apoptosis pathways', 'Intrinsic: Bax/Bak release cytochrome c, restrained by Bcl-2. Extrinsic: Fas–FasL or TNF. Perforin/granzyme B from cytotoxic cells. Caspases execute, and DNA laddering appears in 180-bp multiples'],
      ['Metaplasia', 'Reprogramming of stem cells to a cell type that tolerates a new stress: Barrett esophagus (squamous to intestinal columnar with acid reflux) and squamous metaplasia of airway epithelium with smoking'],
      ['Dysplasia versus carcinoma in situ', 'Dysplasia is disordered growth with pleomorphism and loss of orientation, and is often reversible; carcinoma in situ is severe dysplasia involving the full epithelial thickness without crossing the basement membrane'],
      ['Tumor suppressor genes', 'Both alleles must be lost: APC (colorectal cancer, FAP), BRCA1/2 (breast, ovarian), CDKN2A (melanoma), RB1 (retinoblastoma), TP53 (most cancers, Li-Fraumeni), VHL (renal cell carcinoma) and WT1 (Wilms tumor)'],
      ['Oncogenes', 'One allele is enough: KRAS (pancreatic, colorectal, lung), HER2 (breast, gastric), BCR-ABL (CML, ALL), MYC (Burkitt lymphoma) and BCL-2 (follicular lymphoma)'],
      ['Tumor grade versus stage', 'Grade is differentiation and mitotic activity; stage is invasion and spread, scored by TNM (importance M > N > T), and carries more prognostic weight'],
      ['Selected carcinogens', 'Aflatoxin: hepatocellular carcinoma. Asbestos: bronchogenic carcinoma and mesothelioma. Vinyl chloride: hepatic angiosarcoma. Aromatic amines: bladder transitional cell carcinoma. Radon: lung cancer'],
      ['Serum tumor markers', 'AFP: hepatocellular and yolk sac tumors. hCG: gestational trophoblastic disease. CA-125: ovarian. CA 19-9: pancreatic. CEA: colorectal. Calcitonin: medullary thyroid. PSA: prostate'],
      ['Paraneoplastic syndromes', 'SIADH and ACTH with small cell lung cancer; PTHrP hypercalcemia with squamous cell lung, head and neck cancers; Trousseau thrombophlebitis with pancreatic adenocarcinoma; Lambert-Eaton with small cell lung cancer'],
      ['Amyloidosis', 'β-pleated fibrils stain with Congo red and show apple-green birefringence under polarized light; AL comes from light chains in plasma cell dyscrasias, AA from serum amyloid A in chronic inflammation'],
      ['Cardinal signs of inflammation', 'Rubor and calor from vasodilation (histamine, prostaglandins, bradykinin, NO); tumor from increased permeability (leukotrienes, histamine, serotonin); dolor from nerve sensitization (bradykinin, PGE2); functio laesa'],
      ['Leukocyte extravasation', 'Margination and rolling (selectins, Sialyl LewisX), adhesion (ICAM-1 with CD11/18 integrins), diapedesis (PECAM-1), then chemotactic migration (C5a, IL-8, LTB4)'],
      ['Granulomatous inflammation', 'Epithelioid macrophages with giant cells and lymphocytes; caseating in TB and fungi, noncaseating in sarcoidosis and Crohn disease. Anti-TNF therapy can break down granulomas, so test for latent TB first'],
      ['Wound healing', 'Inflammatory phase to day 3, proliferative phase with granulation tissue and type III collagen, remodeling with type I collagen; vitamin C, copper and zinc deficiencies delay healing'],
      ['Acute-phase reactants', 'IL-6 drives hepatic production of CRP, ferritin, fibrinogen, haptoglobin, hepcidin and serum amyloid A, while albumin and transferrin fall; fibrinogen raises the ESR'],
      ['Lipofuscin and aging', 'Lipofuscin is a yellow-brown wear-and-tear pigment of lipid peroxidation; normal aging also brings thymic involution with fewer naive T cells, lower GFR and presbycusis'],
      ['Psammoma bodies', 'Concentrically laminated calcified spherules in papillary thyroid carcinoma, papillary renal carcinoma, meningioma, somatostatinoma, mesothelioma and ovarian serous papillary cystadenocarcinoma'],
      ['Free radical injury', 'Free radicals damage membranes by lipid peroxidation, modify proteins and break DNA; sources include radiation, phase I drug metabolism, redox reactions, nitric oxide, transition metals via the Fenton reaction and the white cell oxidative burst, and defenses include catalase, superoxide dismutase, glutathione peroxidase and vitamins A, C and E'],
      ['Red versus pale infarct', 'Red infarcts occur with venous occlusion, in tissues with multiple blood supplies (liver, lung, intestine, testes) and after reperfusion; pale infarcts occur in solid organs with a single end-arterial supply such as heart and kidney'],
    ],
  },
  {
    title: 'Public health sciences',
    description: 'Epidemiology, biostatistics, ethics and patient safety, from the Section II public health chapter.',
    cards: [
      ['Case-control study', 'Compares prior exposure in people with disease to people without it, retrospectively; the measure is the odds ratio'],
      ['Cohort study', 'Compares disease incidence in an exposed group with an unexposed group, prospectively or retrospectively; the measure is relative risk'],
      ['Sensitivity', 'TP / (TP + FN): the proportion of people with disease who test positive; a highly sensitive test that is negative rules out disease'],
      ['Specificity', 'TN / (TN + FP): the proportion of people without disease who test negative; a highly specific test that is positive rules in disease'],
      ['PPV and prevalence', 'PPV = TP / (TP + FP). It rises directly with prevalence while NPV falls; sensitivity and specificity are fixed properties of the test'],
      ['Number needed to treat', '1 / absolute risk reduction; a lower NNT means a better treatment'],
      ['Type I versus type II error', 'Type I (alpha): concluding an effect exists when none does, a false positive. Type II (beta): failing to detect a real effect, a false negative; power = 1 - beta'],
      ['Confounding versus effect modification', 'Confounding: a third factor related to exposure and outcome distorts the association, which disappears after stratification. Effect modification: the association genuinely differs between subgroups and persists after stratification'],
      ['Lead-time bias', 'Earlier detection looks like longer survival although the disease course is unchanged; reduce it by measuring back-end survival'],
      ['Length-time bias', 'Screening preferentially detects slowly progressive disease; a randomized trial of screening versus no screening reduces it'],
      ['Core ethical principles', 'Autonomy, beneficence, nonmaleficence and justice'],
      ['Capacity versus competency', 'Capacity is determined by a physician for a specific decision; competency is a legal determination made by a judge'],
      ['Informed consent', 'Requires disclosure, understanding, capacity and voluntariness. Exceptions: waiver, legal incompetence, therapeutic privilege and emergency'],
      ['Surrogate decision-makers', 'Priority is spouse, then adult children, then parents, then adult siblings, then other relatives'],
      ['SPIKES for breaking bad news', 'Setting, Perception, Invitation, Knowledge, Emotions, Strategy'],
      ['Never event versus sentinel event', 'A never event is identifiable, serious and usually preventable; a sentinel event is a never event that causes death, permanent harm or severe temporary harm'],
      ['Root cause analysis versus failure mode and effects analysis', 'Root cause analysis is retrospective, after an event; failure mode and effects analysis is prospective, before a process is implemented'],
      ['Positive and negative predictive value', 'PPV = TP/(TP + FP) and NPV = TN/(TN + FN); test efficiency = (TP + TN)/(TP + FN + FP + TN)'],
    ],
    retired: ['Case-control studies', 'Cohort studies', 'Sensitivity and specificity versus predictive values'],
  },
  {
    title: 'Lab values — blood and serum',
    description: 'Serum chemistries and arterial blood gases from the study guide’s lab-values table, one card per test, in conventional and SI units.',
    cards: [
      ['Normal serum ALT (GPT at 30 °C)', '10–40 U/L'],
      ['Normal serum alkaline phosphatase', '25–100 U/L'],
      ['Normal serum amylase', '25–125 U/L'],
      ['Normal serum AST (GOT at 30 °C)', '12–38 U/L'],
      ['Normal serum bilirubin, total // direct', '0.1–1.0 mg/dL total // 0.0–0.3 mg/dL direct (2–17 // 0–5 μmol/L)'],
      ['Normal total serum calcium', '8.4–10.2 mg/dL (2.1–2.6 mmol/L)'],
      ['Normal total serum cholesterol', 'Recommended < 200 mg/dL (< 5.2 mmol/L)'],
      ['Normal serum creatinine', '0.6–1.2 mg/dL (53–106 μmol/L)'],
      ['Normal serum sodium (Na+)', '136–146 mEq/L (136–146 mmol/L)'],
      ['Normal serum chloride (Cl-)', '95–105 mEq/L (95–105 mmol/L)'],
      ['Normal serum potassium (K+)', '3.5–5.0 mEq/L (3.5–5.0 mmol/L)'],
      ['Normal serum bicarbonate (HCO3-)', '22–28 mEq/L (22–28 mmol/L)'],
      ['Normal serum magnesium (Mg2+)', '1.5–2 mEq/L (0.75–1.0 mmol/L)'],
      ['Normal arterial PO2 on room air', '75–105 mm Hg (10.0–14.0 kPa)'],
      ['Normal arterial PCO2 on room air', '33–45 mm Hg (4.4–5.9 kPa)'],
      ['Normal arterial pH', '7.35–7.45 ([H+] 36–44 nmol/L)'],
      ['Normal fasting serum glucose', '70–100 mg/dL (3.8–6.1 mmol/L)'],
      ['Normal growth hormone on arginine stimulation', 'Fasting < 5 ng/mL; provocative > 7 ng/mL (< 5 and > 7 μg/L)'],
      ['Normal serum osmolality', '275–295 mOsmol/kg H2O'],
      ['Normal serum inorganic phosphorus', '3.0–4.5 mg/dL (1.0–1.5 mmol/L)'],
      ['Normal serum prolactin (hPRL)', 'Male < 17 ng/mL; female < 25 ng/mL (< 17 and < 25 μg/L)'],
      ['Normal total serum protein (recumbent)', '6.0–7.8 g/dL (60–78 g/L)'],
      ['Normal serum albumin', '3.5–5.5 g/dL (35–55 g/L)'],
      ['Normal serum globulins', '2.3–3.5 g/dL (23–35 g/L)'],
      ['Normal TSH, serum or plasma', '0.4–4.0 μU/mL (0.4–4.0 mIU/L)'],
      ['Normal serum BUN', '7–22 mg/dL (2.5–8.0 mmol/L)'],
      ['Normal serum uric acid', '3.0–8.2 mg/dL (0.18–0.48 mmol/L)'],
    ],
  },
  {
    title: 'Lab values — hematologic',
    description: 'Cell counts, red cell indices, coagulation times and the ESR from the study guide’s hematologic table, in conventional and SI units.',
    cards: [
      ['Normal erythrocyte count', 'Male 4.3–5.9 million/mm3; female 3.5–5.5 million/mm3 (x 10^12/L)'],
      ['Normal erythrocyte sedimentation rate (Westergren)', 'Male 0–15 mm/hr; female 0–20 mm/hr'],
      ['Normal hematocrit', 'Male 41–53%; female 36–46% (0.41–0.53; 0.36–0.46)'],
      ['Normal blood hemoglobin', 'Male 13.5–17.5 g/dL; female 12.0–16.0 g/dL (135–175; 120–160 g/L)'],
      ['Normal plasma hemoglobin', '< 4 mg/dL (< 0.62 μmol/L)'],
      ['Normal leukocyte count', '4,500–11,000/mm3 (4.5–11.0 x 10^9/L)'],
      ['Normal segmented neutrophils', '54–62% (0.54–0.62)'],
      ['Normal band forms', '3–5% (0.03–0.05)'],
      ['Normal eosinophils', '1–3% (0.01–0.03)'],
      ['Normal basophils', '0–0.75% (0–0.0075)'],
      ['Normal lymphocytes', '25–33% (0.25–0.33)'],
      ['Normal monocytes', '3–7% (0.03–0.07)'],
      ['Normal mean corpuscular hemoglobin (MCH)', '25–35 pg/cell (0.39–0.54 fmol/cell)'],
      ['Normal mean corpuscular hemoglobin concentration (MCHC)', '31–36% Hb/cell (4.8–5.6 mmol Hb/L)'],
      ['Normal mean corpuscular volume (MCV)', '80–100 μm3 (80–100 fL)'],
      ['Normal activated partial thromboplastin time (aPTT)', '25–40 sec'],
      ['Normal platelet count', '150,000–400,000/mm3 (150–400 x 10^9/L)'],
      ['Normal prothrombin time (PT)', '11–15 sec'],
      ['Normal reticulocyte count', '0.5–1.5% of RBCs (0.005–0.015)'],
    ],
  },
  {
    title: 'Lab values — CSF, urine and other',
    description: 'Cerebrospinal fluid, urine and body mass index reference values from the study guide’s tables, in conventional and SI units.',
    cards: [
      ['Normal CSF cell count', '0–5/mm3 (0–5 x 10^6/L)'],
      ['Normal CSF glucose', '40–70 mg/dL (2.2–3.9 mmol/L)'],
      ['Normal CSF total protein', '< 40 mg/dL (< 0.40 g/L)'],
      ['Normal urine creatinine clearance', 'Male 97–137 mL/min; female 88–128 mL/min'],
      ['Normal urine osmolality', '50–1200 mOsmol/kg H2O'],
      ['Normal 24-hour urine total protein', '< 150 mg/24 hr (< 0.15 g/24 hr)'],
      ['Normal adult body mass index', '19–25 kg/m2'],
    ],
  },
  {
    title: 'Cardiovascular',
    description: 'Embryology, anatomy, physiology, pathology and pharmacology of the heart and vessels, from the Section III cardiovascular chapter.',
    cards: [
      ['Fetal structures and their postnatal remnants', 'Ductus arteriosus → ligamentum arteriosum; ductus venosus → ligamentum venosum; foramen ovale → fossa ovalis; umbilical vein → ligamentum teres hepatis; umbilical arteries → medial umbilical ligaments; allantois → urachus (median umbilical ligament)'],
      ['Right-to-left congenital shunts (the 5 T’s)', 'Truncus arteriosus (1 vessel), transposition of the great arteries (2 switched vessels), tricuspid atresia (3 = Tri), tetralogy of Fallot (4 = Tetra) and total anomalous pulmonary venous return; they cause early cyanosis and usually need urgent surgery and/or prostaglandins to keep the PDA open'],
      ['Tetralogy of Fallot', 'Pulmonary stenosis, right ventricular hypertrophy, ventricular septal defect and an overriding aorta (PROVe); squatting raises SVR and reduces the right-to-left shunt, and tet spells are triggered by crying, fever and exercise. Associated with 22q11 syndromes'],
      ['Most common congenital cardiac anomaly', 'Ventricular septal defect, usually in the membranous septum; smaller defects may self-resolve, while larger untreated ones cause Eisenmenger syndrome'],
      ['Wide, fixed split S2', 'Atrial septal defect, most often ostium secundum; O2 saturation rises in the RA, RV and pulmonary artery, and paradoxical emboli can occur'],
      ['Continuous machine-like murmur at the left infraclavicular area', 'Patent ductus arteriosus, often from congenital rubella or prematurity; indomethacin, ibuprofen or acetaminophen close it, while prostaglandins E1 and E2 keep it open'],
      ['Coarctation of the aorta', 'Juxtaductal narrowing associated with bicuspid aortic valve and Turner syndrome: upper-extremity hypertension, brachiofemoral delay, rib notching from collaterals, and risk of cerebral hemorrhage from berry aneurysms'],
      ['Aortic stenosis murmur', 'Crescendo-decrescendo systolic ejection murmur, loudest at the base and radiating to the carotids, with a soft S2 and pulsus parvus et tardus; symptoms are syncope, angina and dyspnea on exertion (SAD)'],
      ['Mitral stenosis', 'Opening snap followed by a delayed rumbling mid-to-late diastolic murmur, usually a late sequel of rheumatic fever; a shorter S2–OS interval means more severe stenosis'],
      ['Aortic regurgitation', 'Early diastolic, decrescendo, high-pitched blowing murmur at the base or left sternal border, with wide pulse pressure, pistol-shot femoral pulse and head bobbing; causes include bicuspid valve, endocarditis, aortic root dilation and rheumatic fever (BEAR)'],
      ['Murmurs that change with preload', 'Standing and Valsalva reduce LV volume and increase hypertrophic cardiomyopathy and the MVP click (which comes earlier); passive leg raise increases most murmurs but decreases HCM and delays the MVP click'],
      ['S3 and S4 heart sounds', 'S3 is early diastolic rapid filling, best at the apex in left lateral decubitus, with raised filling pressures (MR, AR, HF, thyrotoxicosis) though normal in children, athletes and pregnancy; S4 is the late diastolic atrial kick into a stiff, noncompliant ventricle such as hypertrophy'],
      ['Ejection fraction', 'EF = SV/EDV = (EDV − ESV)/EDV, normally 50%–70%; it indexes contractility, falling in systolic HF and usually normal in diastolic HF'],
      ['Preload and afterload drugs', 'Nitrates dilate veins and reduce preload; hydralazine reduces afterload; ACE inhibitors and ARBs reduce both'],
      ['Shock types by skin and hemodynamics', 'Hypovolemic: cold and clammy, low CVP and PCWP, low CO. Cardiogenic: high CVP and PCWP, low CO. Obstructive: high CVP, low PCWP, low CO. Distributive (early sepsis, anaphylaxis): warm and dry, low SVR with high CO'],
      ['Cardiac tamponade', 'Beck triad (hypotension, distended neck veins, distant heart sounds), pulsus paradoxus, low-voltage QRS or electrical alternans, and an absent y descent on JVP; diastolic pressures equalize across all four chambers'],
      ['Atherosclerosis', 'Cholesterol plaque in the tunica intima of elastic and large/medium muscular arteries; most common in abdominal aorta > coronary > popliteal > carotid > circle of Willis, and statins reduce LDL, plaque progression and rupture risk'],
      ['Acute coronary syndrome management', 'Unstable angina/NSTEMI: anticoagulation, aspirin plus an ADP receptor inhibitor, β-blocker, ACE inhibitor and statin, with nitroglycerin ± morphine for symptoms. STEMI adds reperfusion, with PCI preferred over fibrinolysis; a right ventricular infarct needs preload, so avoid nitroglycerin'],
      ['Hypertrophic cardiomyopathy', '60%–70% are familial and autosomal dominant from sarcomeric mutations (β-myosin heavy chain, myosin-binding protein C), causing exertional syncope and sudden death in young athletes; S4, systolic murmur ± MR, and drugs that lower preload such as diuretics and vasodilators are avoided'],
      ['Rheumatic fever', 'Nonsuppurative consequence of pharyngeal group A streptococcal infection; rheumatic heart disease affects mitral > aortic >> tricuspid, with early regurgitation and late stenosis, Aschoff bodies, Anitschkow cells and raised ASO and anti-DNase B titers'],
      ['Acute versus subacute infective endocarditis', 'Acute: Staphylococcus aureus, large destructive vegetations on previously normal valves, rapid onset. Subacute: viridans streptococci, smaller vegetations on abnormal or diseased valves, gradual onset, often after dental procedures'],
      ['Nitrates', 'Release NO, raising cGMP and relaxing vascular smooth muscle, with veins dilated more than arteries so preload falls; used in angina, ACS and pulmonary edema, with reflex tachycardia, methemoglobinemia, hypotension, flushing and headache as adverse effects'],
      ['Amiodarone toxicity', 'Pulmonary fibrosis, hepatotoxicity, hypothyroidism or hyperthyroidism (40% iodine by weight), corneal deposits and blue-gray skin discoloration; it prolongs action potential duration, ERP and QT interval'],
      ['Atrial fibrillation', 'Irregularly irregular rhythm with no discrete P waves, usually from automatic foci near the pulmonary vein ostia; risk factors are hypertension, coronary disease, advanced age and atrial dilation, and stasis predisposes to thromboembolism'],
      ['Wolff-Parkinson-White syndrome', 'Most common ventricular preexcitation syndrome: an accessory bundle of Kent bypasses the AV node, partially depolarizing the ventricles early to give a delta wave, wide QRS and short PR interval'],
      ['Aortic aneurysm', 'Localized pathologic dilation of the aorta; thoracic aneurysms involve cystic medial degeneration and risk factors include hypertension, bicuspid aortic valve and Marfan syndrome, while abdominal or back pain suggests leaking, dissection or imminent rupture'],
      ['Pericarditis pain', 'The pericardium is innervated by the phrenic nerve, so inflammation can refer pain to the neck, arms and one or both shoulders, often the left'],
      ['Starling equation', 'Net filtration = (capillary pressure - interstitial pressure) - (oncotic pressure - interstitial oncotic pressure)'],
      ['Cardiac output and the Fick principle', 'CO = heart rate x stroke volume; CO = oxygen consumption / arteriovenous oxygen difference'],
      ['Frank-Starling relationship', 'Increasing preload (ventricular filling) increases stroke volume up to a point'],
    ],
  },
  {
    title: 'Endocrine',
    description: 'Embryology, anatomy, physiology, pathology and pharmacology of the endocrine glands, from the Section III endocrine chapter.',
    cards: [
      ['Thyroglossal duct cyst', 'Anterior midline neck mass that moves with swallowing or tongue protrusion, from a persistent thyroglossal duct; the foramen cecum is its normal remnant, and the tongue (lingual thyroid) is the most common ectopic thyroid site'],
      ['Anterior versus posterior pituitary', 'Anterior (adenohypophysis) comes from oral ectoderm (Rathke pouch) and secretes FSH, LH, ACTH, TSH, prolactin and GH; posterior (neurohypophysis) is neuroectoderm and only stores and releases ADH and oxytocin made in the hypothalamus'],
      ['Adrenal cortex zones', 'GFR = salt, sugar, sex: glomerulosa makes aldosterone (angiotensin II), fasciculata cortisol (ACTH), reticularis androgens (ACTH); the medulla is neural crest chromaffin cells making epinephrine and norepinephrine'],
      ['Hypothyroidism versus hyperthyroidism', 'Hypo: cold intolerance, weight gain, dry cool skin, coarse hair, myxedema, constipation and bradycardia. Hyper: heat intolerance, weight loss, warm moist skin, fine hair, onycholysis, hyperdefecation and tachycardia'],
      ['Hashimoto thyroiditis', 'Most common cause of hypothyroidism in iodine-sufficient regions; moderately enlarged nontender gland, anti-TPO and antithyroglobulin antibodies, Hürthle cells with lymphoid germinal centers, HLA-DR3 association and higher risk of primary thyroid lymphoma'],
      ['Graves disease findings', 'TSI stimulates follicular cells: hyperthyroidism with exophthalmos and periorbital edema, lid lag and retraction, pretibial myxedema and onycholysis'],
      ['Thyroid storm', 'Untreated hyperthyroidism worsened by acute stress, with agitation, delirium, fever, diarrhea, coma and tachyarrhythmia; treat with the 4 P’s — propranolol, propylthiouracil, prednisolone and potassium iodide (Wolff-Chaikoff effect)'],
      ['Papillary thyroid carcinoma', 'Most common thyroid cancer: Orphan Annie nuclei with clearing, nuclear grooves and psammoma bodies; linked to RET/PTC rearrangements, BRAF mutations and childhood irradiation; spreads to lymph nodes but has a good prognosis'],
      ['Follicular thyroid carcinoma', 'Invades the tumor capsule and vasculature (unlike a follicular adenoma), spreads hematogenously, and is associated with RAS mutation and PAX8-PPAR-γ translocations; FNA cannot reliably distinguish it from adenoma'],
      ['Medullary thyroid carcinoma', 'From parafollicular C cells, secreting calcitonin with sheets of polygonal cells in an amyloid stroma that stains with Congo red; associated with MEN 2A and 2B (RET mutations)'],
      ['Anaplastic thyroid carcinoma', 'Older patients with a rapidly enlarging neck mass causing dyspnea, dysphagia and hoarseness; pleomorphic cells with frequent mitoses, often dedifferentiated from papillary or follicular cancer, and very poor prognosis'],
      ['Primary hyperparathyroidism', 'Usually adenoma or hyperplasia: hypercalcemia with hypophosphatemia, high PTH and high urinary cAMP; stones, bones, groans and psychiatric overtones, with osteitis fibrosa cystica and brown tumors'],
      ['Diagnosing Cushing syndrome', 'Screen with high 24-hour urine free cortisol, late-night salivary cortisol or failure to suppress on low-dose overnight dexamethasone; suppressed ACTH means an adrenal source, while high-dose dexamethasone suppresses Cushing disease but not ectopic ACTH'],
      ['Addison disease', 'Chronic primary adrenal insufficiency, usually autoimmune adrenalitis in high-income countries or TB in low-income countries: low cortisol with high ACTH and MSH causes hyperpigmentation, and aldosterone loss adds hyperkalemia; secondary and tertiary forms have neither'],
      ['Primary hyperaldosteronism', 'Bilateral adrenal hyperplasia or an adenoma (Conn syndrome): high aldosterone with low renin causes treatment-resistant hypertension'],
      ['Pheochromocytoma', 'Most common adrenal medulla tumor in adults, from chromaffin cells; rule of 10’s, episodic spells of hypertension, and α-blockade (phenoxybenzamine) must precede β-blockade to avoid hypertensive crisis'],
      ['MEN syndromes', 'MEN1: pituitary, pancreatic and parathyroid tumors (3 P’s). MEN2A: parathyroid hyperplasia, medullary thyroid carcinoma and pheochromocytoma. MEN2B: medullary thyroid carcinoma, pheochromocytoma and mucosal neuromas with marfanoid habitus'],
      ['SIADH', 'Euvolemic hyponatremia from excess ADH: concentrated urine with low serum osmolality; causes include CNS disease, ectopic ADH from small cell lung cancer, lung disease and drugs, and fluid restriction is first-line treatment'],
      ['Diabetes insipidus', 'Large volumes of dilute urine (specific gravity <1.006, osmolality usually <300 mOsm/kg): central from low ADH, nephrogenic from ADH resistance, or primary polydipsia from excessive water intake'],
      ['Diagnosing diabetes mellitus', 'HbA1c ≥6.5%, fasting plasma glucose ≥126 mg/dL after more than 8 hours, 2-hour plasma glucose ≥200 mg/dL on a 75-g oral glucose tolerance test, or random glucose ≥200 mg/dL with hyperglycemic symptoms'],
      ['DKA versus hyperosmolar hyperglycemic state', 'DKA: insulin deficiency with ketones (β-hydroxybutyrate > acetoacetate), Kussmaul respirations, abdominal pain and delirium, typically type 1. HHS: profound hyperglycemia with insulin present and ketones absent, usually older type 2 patients'],
      ['Acromegaly', 'Excess GH in adults from a pituitary adenoma: large furrowed tongue, frontal bossing, coarsening features, diaphoresis, hypertension and impaired glucose tolerance; diagnose with high IGF-1 and failure to suppress GH on oral glucose tolerance testing'],
      ['21-hydroxylase deficiency', 'Most common congenital adrenal hyperplasia: low cortisol and aldosterone with high renin, high 17-hydroxyprogesterone and excess androgens; presents in infancy with salt wasting or childhood with precocious puberty, and XX patients are virilized'],
      ['Type 2 diabetes first-line drug', 'Metformin improves insulin sensitivity and is first line; it causes GI upset and bloating and is not recommended in renal insufficiency'],
      ['Thionamides', 'Propylthiouracil and methimazole block thyroid peroxidase; PTU also blocks 5′-deiodinase and is used in the first trimester, methimazole in the second and third; adverse effects include rash, agranulocytosis, aplastic anemia and hepatotoxicity'],
      ['Insulin preparations by duration', 'Rapid acting with no lag: lispro, aspart, glulisine. Short acting: regular. Intermediate: NPH. Long acting: detemir, glargine. Very long acting: degludec'],
      ['Regular insulin indications', 'Preferred intravenously for diabetic ketoacidosis, for hyperkalemia alongside glucose to prevent hypoglycemia, and for stress hyperglycemia'],
      ['Nerve at risk during thyroidectomy', 'Recurrent laryngeal nerve: hoarseness from vocal cord paralysis; the external branch of the superior laryngeal nerve affects pitch'],
      ['Embryologic origin of the adrenal medulla', 'Neural crest cells (chromaffin cells); the adrenal cortex derives from mesoderm'],
      ['Third pharyngeal pouch derivatives', 'Inferior parathyroid glands and thymus'],
      ['Fourth pharyngeal pouch derivatives', 'Superior parathyroid glands and the ultimobranchial body, which gives parafollicular C cells'],
    ],
  },
  {
    title: 'Gastrointestinal',
    description: 'Embryology, anatomy, physiology, pathology and pharmacology of the gut, liver and pancreas, from the Section III gastrointestinal chapter.',
    cards: [
      ['Tongue innervation by pharyngeal arch', 'Anterior two-thirds from arches 1 and 2: general sensation CN V3, taste CN VII. Posterior third from arches 3 and 4: sensation and taste mainly CN IX, extreme posterior CN X. Motor is CN XII except palatoglossus (CN X)'],
      ['Blood supply and rotation of the gut', 'Foregut (to the ampulla of Vater) is the celiac trunk, midgut (to the proximal two-thirds of the transverse colon) the SMA, hindgut the IMA; the midgut herniates in week 6 and returns in week 10, rotating 270° counterclockwise around the SMA'],
      ['Gastroschisis versus omphalocele', 'Gastroschisis: paraumbilical, right-sided, bowel not covered by peritoneum or amnion, no chromosomal association and good prognosis. Omphalocele: midline, covered by peritoneum and amnion, associated with trisomies 13 and 18 and Beckwith-Wiedemann syndrome'],
      ['Esophageal atresia with tracheoesophageal fistula', 'Most common form (85%): polyhydramnios, drooling, choking and vomiting with the first feed, a prominent gastric bubble on chest x-ray and failure to pass a nasogastric tube; associated with VACTERL, and pure atresia shows a gasless abdomen'],
      ['Meckel diverticulum', 'Rule of 2’s: twice as likely in males, 2 inches long, 2 feet from the ileocecal valve, 2% of people, usually in the first 2 years; a true diverticulum that may contain heterotopic gastric or pancreatic mucosa'],
      ['Hirschsprung disease', 'Aganglionosis of the distal colon from failed neural crest migration, with RET loss-of-function mutations: bilious emesis, abdominal distention and failure to pass meconium within 48 hours, a transition zone with dilated proximal colon, and higher risk with Down syndrome'],
      ['Intussusception', 'Telescoping of proximal bowel into distal bowel, usually at the ileocecal junction in infants; often after a viral infection or rotavirus vaccine (Peyer patch as lead point), with intermittent pain, currant-jelly stools, a sausage-shaped mass and a target sign; in adults a tumor is the lead point'],
      ['Achalasia', 'Failure of the lower esophageal sphincter to relax from degeneration of inhibitory NO/VIP neurons in the myenteric plexus: progressive dysphagia to solids and liquids, bird’s beak on barium swallow, high LES resting pressure and higher esophageal cancer risk; Chagas disease is a secondary cause'],
      ['Barrett esophagus', 'Specialized intestinal metaplasia, replacing nonkeratinized stratified squamous epithelium with nonciliated columnar epithelium and goblet cells in the distal esophagus from chronic GERD; raises the risk of esophageal adenocarcinoma'],
      ['Esophageal cancer by location', 'Squamous cell carcinoma in the upper two-thirds (alcohol, hot liquids, caustic strictures, smoking, achalasia, nitrosamine-rich foods) and adenocarcinoma in the lower third; progressive dysphagia from solids to liquids, and poor prognosis because the wall lacks a serosa'],
      ['Gastric versus duodenal ulcer', 'Gastric: pain worse with meals and weight loss, about 70% H pylori, from reduced mucosal protection, and carries cancer risk so margins are biopsied. Duodenal: pain better with meals and weight gain, about 90% H pylori, and is not routinely biopsied'],
      ['Zollinger-Ellison syndrome', 'Gastrinoma: gastrin is markedly raised and drives gastric acid secretion and gastric mucosal growth, causing severe peptic ulcer disease; gastrinomas are pancreatic endocrine tumors of MEN1'],
      ['Crohn disease versus ulcerative colitis', 'Crohn: any GI segment, usually terminal ileum and colon, skip lesions with rectal sparing, transmural inflammation with fistulas, cobblestone mucosa, creeping fat and noncaseating granulomas. UC: continuous colonic disease always involving the rectum, mucosal and submucosal only, friable mucosa, and loss of haustra giving a lead-pipe appearance'],
      ['Celiac disease', 'Autoimmune intolerance of gliadin in wheat, barley and rye, with HLA-DQ2/DQ8: distal duodenum and proximal jejunum malabsorption with steatorrhea, positive IgA anti-tissue transglutaminase and anti-endomysial antibodies, dermatitis herpetiformis, iron deficiency and reduced bone density; treat with a gluten-free diet'],
      ['Colorectal cancer by side', 'Right-sided (cecal, ascending): occult bleeding, iron deficiency anemia, weight loss and an exophytic mass. Left-sided (rectosigmoid): hematochezia, colicky pain and obstruction from a narrower lumen with decreased stool caliber'],
      ['Acute pancreatitis', 'Autodigestion by pancreatic enzymes, from I GET SMASHED causes; diagnose with 2 of 3: epigastric pain radiating to the back, amylase or lipase (lipase more specific) to 3× the upper limit of normal, or characteristic imaging; complications include pseudocyst'],
      ['Cholelithiasis', 'Cholesterol stones (80%, radiolucent with 10%–20% opaque) from obesity, estrogen therapy, multiparity and rapid weight loss; pigment stones (black radiopaque with hemolysis, brown radiolucent with infection)'],
      ['Cirrhosis and portal hypertension', 'Bridging fibrosis and regenerative nodules raise portal pressure, giving varices, ascites, splenomegaly, caput medusae, hepatic encephalopathy with asterixis, thrombocytopenia, gynecomastia and hepatorenal syndrome; ascitic SAAG ≥1.1 indicates portal hypertension'],
      ['Hepatocellular carcinoma', 'Most common primary malignant liver tumor in adults, arising with HBV (with or without cirrhosis) and any cause of cirrhosis; anorexia, jaundice and tender hepatomegaly, spreads hematogenously, screened with ultrasound and monitored with AFP'],
      ['Hemochromatosis', 'Autosomal recessive HFE mutation with low hepcidin and increased intestinal iron absorption: cirrhosis, diabetes and skin pigmentation (bronze diabetes) after age 40, with hemosiderin on Prussian blue stain'],
      ['Wilson disease', 'Copper accumulation with low ceruloplasmin, Kayser-Fleischer rings, hemolytic anemia and renal disease; treat with penicillamine or trientine, oral zinc, or liver transplant in acute liver failure'],
      ['Primary sclerosing cholangitis', 'Concentric onion-skin fibrosis of bile ducts with alternating strictures and beading on ERCP or MRCP, classically middle-aged men with ulcerative colitis, p-ANCA positive and raised IgM; risk of cholangiocarcinoma'],
      ['Gastrin', 'From G cells of the antrum and duodenum: raises gastric acid and motility and grows gastric mucosa; stimulated by distention, amino acids and vagal GRP, suppressed by pH below 1.5, and markedly raised in Zollinger-Ellison syndrome'],
      ['Proton pump inhibitors', 'Irreversibly inhibit parietal cell H+/K+-ATPase for peptic ulcer, GERD, Zollinger-Ellison syndrome and H pylori regimens; adverse effects include C difficile infection, pneumonia, acute interstitial nephritis, B12 malabsorption and low magnesium and calcium'],
      ['Ondansetron', '5-HT3 antagonist acting centrally at the chemoreceptor trigger zone and peripherally on vagal stimulation, for chemotherapy, radiotherapy and postoperative nausea; causes headache, constipation, QT prolongation and serotonin syndrome'],
      ['Octreotide', 'Somatostatin analog that inhibits gastric acid, pancreatic and intestinal secretion, gallbladder contraction and insulin and glucagon release; used for acromegaly, carcinoid syndrome, VIPoma and variceal bleeding'],
      ['Portal hypertension collaterals', 'Raised portal pressure opens esophageal, gastric and rectal varices plus anterior abdominal wall collaterals (caput medusae); a transjugular intrahepatic portosystemic shunt relieves the pressure by shunting blood to the systemic circulation, bypassing the liver'],
      ['Pancreatic adenocarcinoma', 'Very aggressive ductal tumor, often metastatic at presentation with about a 1-year average survival; tumors in the pancreatic head cause obstructive jaundice, and CA 19-9 is the associated marker'],
      ['Contents of the porta hepatis', 'Portal triad: portal vein posterior, proper hepatic artery anteromedial and common bile duct anterolateral'],
    ],
  },
  {
    title: 'Hematology & oncology',
    description: 'Embryology, anatomy, physiology, pathology and pharmacology of blood and tumors, from the Section III hematology and oncology chapter.',
    cards: [
      ['Sites of fetal erythropoiesis', 'Yolk sac at 3–8 weeks, liver from 6 weeks to birth, spleen at 10–28 weeks, and bone marrow from 18 weeks onward; fetal hemoglobin (α2γ2) binds 2,3-BPG less avidly than adult hemoglobin (α2β2), so it captures oxygen across the placenta'],
      ['ABO versus Rh hemolytic disease of the newborn', 'ABO: a type O mother with preexisting anti-A or anti-B IgG, so it can affect the firstborn and is usually mild jaundice within 24 hours. Rh: an Rh-negative mother sensitized during a first delivery, with anti-D IgG attacking later Rh-positive fetuses, causing hydrops fetalis and kernicterus'],
      ['Causes of microcytic versus macrocytic anemia', 'Microcytic (MCV < 80 fL): iron deficiency, thalassemia, anemia of chronic disease and lead poisoning. Macrocytic (MCV > 100 fL): megaloblastic from folate or vitamin B12 deficiency, plus nonmegaloblastic causes such as liver disease and alcohol overuse'],
      ['Iron deficiency anemia', 'Low iron with high TIBC, low ferritin, high free erythrocyte protoporphyrin and high RDW; microcytic and hypochromic, with fatigue, restless legs, pica, koilonychia, glossitis and Plummer-Vinson syndrome'],
      ['Iron studies by condition', 'Iron deficiency: low iron, high TIBC, low ferritin. Anemia of chronic disease: low iron, low TIBC, high ferritin. Hemochromatosis: high iron, low TIBC, high ferritin. Pregnancy or OCP use raises transferrin with normal ferritin'],
      ['α-thalassemia', 'α-globin gene deletions on chromosome 16 with target cells and often a high RBC count; one deletion is silent, two cause minor anemia, three cause HbH disease and four cause Hb Barts'],
      ['Sickle cell disease', 'HbS replaces glutamic acid with valine, so sickling occurs with low oxygen, acidosis or dehydration; Howell-Jolly bodies reflect functional hyposplenia, and electrophoresis shows AS in trait versus SS in disease'],
      ['G6PD deficiency smear', 'Bite cells (degmacytes), from splenic macrophages removing Heinz bodies from red cells'],
      ['Megaloblastic anemia', 'Macro-ovalocytes with hypersegmented neutrophils and a low reticulocyte index, from defective DNA synthesis in vitamin B12 or folate deficiency'],
      ['Intravascular versus extravascular hemolysis', 'Intravascular: low haptoglobin, schistocytes, hemoglobinuria, hemosiderinuria and urobilinogen, as with prosthetic valves, PNH or microangiopathic hemolysis. Extravascular: splenomegaly and spherocytes, as in hereditary spherocytosis or autoimmune hemolysis'],
      ['Hodgkin lymphoma', 'Reed-Sternberg cells with bilobed owl-eye nuclei, CD15+ and CD30+, on a background of B symptoms and contiguous nodal spread; nodular sclerosis is the most common subtype and lymphocyte-depleted the worst prognosis'],
      ['Burkitt lymphoma', 't(8;14) translocating c-myc to the immunoglobulin heavy-chain locus, with a starry-sky pattern of tingible-body macrophages; associated with EBV, causing a jaw lesion in endemic African disease and pelvic or abdominal disease in sporadic form'],
      ['Chronic lymphocytic leukemia', 'Most common adult leukemia, in patients over 60: a CD20+, CD23+, CD5+ B-cell neoplasm with smudge cells, often asymptomatic, and Richter transformation to diffuse large B-cell lymphoma'],
      ['Acute myeloid leukemia and APL', 'Auer rods with myeloperoxidase-positive blasts, median onset 65 years, and leukostasis risk; APL carries t(15;17) PML-RARα, responds to all-trans retinoic acid and arsenic trioxide, and commonly presents with DIC'],
      ['Chronic myeloid leukemia', 'Philadelphia chromosome t(9;22) with BCR-ABL driving myeloid stem cell proliferation: mature and maturing granulocytes with basophilia and splenomegaly, which may transform to AML or ALL in blast crisis; treated with imatinib'],
      ['Multiple myeloma', 'Clonal plasma cells over 10% of marrow with CRAB: hyperCalcemia, Renal insufficiency, Anemia and lytic Bone lesions; rouleaux on smear, Bence Jones proteinuria that is negative on urine dipstick, and AL amyloidosis as a complication'],
      ['von Willebrand disease', 'Most common inherited bleeding disorder, usually autosomal dominant, with defective platelet-to-vWF adhesion causing menorrhagia and epistaxis; ristocetin aggregation fails, and treatment is vWF concentrate or desmopressin'],
      ['Hemophilia A versus B', 'Both X-linked recessive: hemophilia A is factor VIII deficiency and hemophilia B factor IX deficiency; hemophilia C is autosomal recessive factor XI deficiency'],
      ['Immune thrombocytopenia', 'Anti-GpIIb/IIIa antibodies cause splenic platelet destruction with a low platelet count and increased megakaryocytes on marrow biopsy; treat with glucocorticoids, IVIG, rituximab, TPO receptor agonists or splenectomy'],
      ['Disseminated intravascular coagulation', 'Widespread clotting factor activation causes thrombosis with consumption and then bleeding from puncture sites; causes include sepsis, trauma, obstetric complications, malignancy and acute pancreatitis, with schistocytes and raised fibrin degradation products'],
      ['Tumor lysis syndrome', 'Massive tumor cell lysis after starting treatment, most often in lymphomas and leukemias: hyperkalemia, hyperphosphatemia, hypocalcemia and hyperuricemia, causing arrhythmias, seizures and acute kidney injury'],
      ['Vincristine versus vinblastine toxicity', 'Vincristine causes neurotoxicity with axonal neuropathy and constipation or ileus; vinblastine causes myelosuppression'],
      ['Anthracycline toxicity', 'Doxorubicin and daunorubicin cause dilated cardiomyopathy that is often irreversible, prevented with dexrazoxane, plus myelosuppression'],
      ['Cisplatin toxicity', 'Nephrotoxicity (including Fanconi syndrome, prevented with amifostine), peripheral neuropathy and ototoxicity'],
      ['Imatinib', 'Inhibits BCR-ABL and other tyrosine kinases for CML, ALL and GISTs; adverse effects are myelosuppression, raised liver enzymes, edema and myalgias'],
      ['Cyclophosphamide toxicity', 'Hemorrhagic cystitis and bladder cancer, prevented with mesna, along with myelosuppression, SIADH and Fanconi syndrome (ifosfamide)'],
      ['Heparin versus warfarin mechanism', 'Heparin, LMWH and direct thrombin inhibitors act through antithrombin III, while warfarin inhibits vitamin K epoxide reductase to reduce the vitamin K-dependent factors II, VII, IX, X, protein C and protein S'],
    ],
  },
  {
    title: 'MSK, skin & connective tissue',
    description: 'Anatomy, physiology, pathology, dermatology and pharmacology from both parts of the Section III musculoskeletal, skin and connective tissue chapter.',
    cards: [
      ['Axillary nerve injury', 'Fracture of the surgical neck of the humerus or anterior shoulder dislocation: flattened deltoid, loss of abduction beyond 15°, and lost sensation over the deltoid and lateral arm'],
      ['Radial nerve injury', 'Midshaft humeral fracture or axillary compression (crutch use, “Saturday night palsy”): wrist drop from loss of elbow, wrist and finger extension, with reduced grip strength'],
      ['Median nerve injury', 'Supracondylar fracture causes a proximal lesion, while carpal tunnel syndrome and wrist laceration cause a distal one: ape hand and hand of benediction, with loss of the LOAF muscles and sensation over the lateral 3½ fingers'],
      ['Ulnar nerve injury', 'Medial epicondyle fracture (proximal) or hook of hamate fracture (distal): ulnar claw on extension, with lost finger abduction and adduction, thumb adduction and sensation over the ulnar 1½ fingers'],
      ['Erb versus Klumpke palsy', 'Erb-Duchenne: upper trunk C5-C6 traction, arm hangs in the waiter’s tip position. Klumpke: lower trunk C8-T1 traction, claw hand with possible Horner syndrome'],
      ['Osteoporosis', 'Trabecular and cortical bone loss with normal mineralization and normal calcium and phosphate; diagnosed by DEXA T-score ≤ −2.5 or a fragility fracture, and treated with bisphosphonates, teriparatide, SERMs, denosumab or romosozumab'],
      ['Osteopetrosis', 'Thickened, dense bones that are prone to fracture, from defective osteoclast function'],
      ['Osteoarthritis versus rheumatoid arthritis', 'OA: mechanical cartilage loss with age, obesity and joint trauma, pain worse with use. RA: autoimmune pannus eroding cartilage and bone, in women with HLA-DR4, positive rheumatoid factor (80%) and more specific anti-CCP, with symmetric small-joint involvement'],
      ['Gout crystals', 'Needle-shaped, negatively birefringent monosodium urate crystals, with an asymmetric red swollen joint, classic podagra of the first MTP and tophi; serum uric acid may be normal during an attack'],
      ['Gout drugs', 'Acute: NSAIDs, glucocorticoids or colchicine, which stabilizes tubulin to impair neutrophil chemotaxis. Preventive: allopurinol or febuxostat inhibiting xanthine oxidase, probenecid blocking uric acid reabsorption, or pegloticase'],
      ['Systemic lupus erythematosus', 'Remitting autoimmune disease driven mainly by type III hypersensitivity, with early complement deficiency impairing immune complex clearance; malar rash sparing the nasolabial folds, joint pain and fever in a reproductive-age woman, plus Libman-Sacks endocarditis'],
      ['Diffuse versus limited scleroderma', 'Diffuse: widespread skin involvement with rapid progression and early visceral disease, anti-Scl-70. Limited: fingers and face only, with CREST (calcinosis, anti-centromere, Raynaud, esophageal dysmotility, sclerodactyly, telangiectasia) and a more benign course'],
      ['Raynaud phenomenon', 'Arteriolar vasospasm with cold or stress gives white (ischemia), then blue (hypoxia), then red (reperfusion) fingers and toes; primary Raynaud disease is idiopathic, secondary Raynaud syndrome occurs with SLE, mixed connective tissue disease or CREST, and calcium channel blockers treat it'],
      ['Myasthenia gravis versus Lambert-Eaton', 'MG: postsynaptic ACh receptor antibodies, fatigable weakness with ptosis and diplopia that worsens with use, normal reflexes, thymoma association, and pyridostigmine reverses symptoms. LEMS: presynaptic calcium channel antibodies with proximal weakness, autonomic symptoms, hyporeflexia, improvement with use, and small cell lung cancer'],
      ['Dermatomyositis versus polymyositis', 'Dermatomyositis adds Gottron papules, heliotrope eyelid edema, a shawl-and-face rash and mechanic’s hands, with perimysial CD4+ inflammation and a raised risk of occult malignancy. Polymyositis is symmetric proximal weakness with endomysial CD8+ inflammation'],
      ['Ankylosing spondylitis', 'Symmetric spine and sacroiliac inflammation progressing to ankylosis and bamboo spine, with uveitis and aortic regurgitation; more common in males aged 20–40, and costovertebral fusion can restrict breathing'],
      ['Reactive arthritis', 'Triad of conjunctivitis, urethritis and arthritis after infection with Shigella, Campylobacter, Salmonella, Chlamydia or Yersinia'],
      ['Psoriasis', 'Papules and plaques with silvery scale on knees and elbows: acanthosis with parakeratosis, Munro microabscesses, Auspitz sign, nail pitting and psoriatic arthritis'],
      ['Pemphigus vulgaris versus bullous pemphigoid', 'Pemphigus: IgG against desmoglein 3 ± 1, flaccid intraepidermal bullae with acantholysis, oral involvement and a positive Nikolsky sign. Bullous pemphigoid: IgG against hemidesmosomes, tense subepidermal blisters sparing oral mucosa with a negative Nikolsky sign'],
      ['Atopic dermatitis', 'Pruritic eruption with raised serum IgE, associated with ichthyosis vulgaris, asthma, allergic rhinitis and food allergy; facial in infancy and flexural in older children and adults'],
      ['Basal cell carcinoma', 'Most common skin cancer, on sun-exposed face: waxy pink pearly nodule with telangiectasias and rolled borders, locally invasive but rarely metastasizes'],
      ['Squamous cell carcinoma', 'Second most common skin cancer, associated with immunosuppression and actinic keratosis: keratin pearls on histology, with risk proportional to epithelial dysplasia'],
      ['Melanoma', 'ABCDe features (asymmetry, border irregularity, color variation, diameter, evolution), with Breslow depth predicting metastasis risk and S-100 as a marker; acral lentiginous melanoma is most prevalent in darker skin tones'],
      ['TNF-α inhibitors', 'Etanercept is a decoy receptor, while adalimumab and infliximab are monoclonal antibodies; used in rheumatoid arthritis, inflammatory bowel disease, ankylosing spondylitis and psoriasis, and they predispose to infection including reactivation of latent TB'],
      ['Teriparatide', 'Recombinant PTH analog that raises osteoblastic activity when given in pulses, growing more bone than antiresorptives; causes dizziness, tachycardia, transient hypercalcemia and muscle spasms'],
      ['Psoriasis biologics', 'Ustekinumab targets IL-12/IL-23, while ixekizumab and secukinumab target IL-17, brodalumab the IL-17 receptor, and guselkumab, risankizumab and tildrakizumab IL-23'],
      ['Imiquimod', 'Binds TLR-7 on macrophages, monocytes and dendritic cells to activate a topical antitumor immune response, used for anogenital warts and actinic keratosis; causes itching, burning and rash at the site'],
      ['Nerve injured by a fibular neck fracture', 'Common fibular (peroneal) nerve: foot drop, loss of dorsiflexion and eversion, sensory loss over the dorsum of the foot'],
    ],
  },
  {
    title: 'Neurology & special senses',
    description: 'Embryology, anatomy, physiology, pathology, ophthalmology, otology and pharmacology from both parts of the Section III neurology and special senses chapter.',
    cards: [
      ['Neural tube and neural crest derivatives', 'Neural tube neuroepithelium makes CNS neurons and glia (astrocytes, oligodendrocytes, ependymal cells); neural crest makes PNS neurons and glia (dorsal root and autonomic ganglia, Schwann and satellite cells) plus the adrenal medulla; microglia come from mesoderm'],
      ['Diagnosing neural tube defects', 'Failure of closure by week 4, associated with maternal folate deficiency and teratogens such as valproate and carbamazepine; detected by ultrasound, maternal serum AFP and amniotic fluid acetylcholinesterase, which rises in open defects'],
      ['Spina bifida spectrum', 'Occulta: posterior arch fails to fuse with no herniation and a hair tuft or dimple. Meningocele: meninges only. Myelomeningocele: meninges plus neural tissue. Myeloschisis: exposed unfused neural tissue'],
      ['Chiari I versus Chiari II', 'Chiari I: cerebellar tonsils displaced through the foramen magnum, usually silent until adulthood, then headaches and cerebellar signs, with syringomyelia. Chiari II: cerebellum and medulla displaced with noncommunicating hydrocephalus, presenting early with dysphagia, stridor and apnea'],
      ['Syringomyelia', 'Fluid-filled cavity in the spinal cord damaging the crossing spinothalamic fibers first: cape-like loss of pain and temperature over both upper extremities with light touch preserved, later lower motor neuron weakness and spasticity as it expands'],
      ['Middle cerebral artery stroke', 'Contralateral paralysis and sensory loss of the lower face and upper limb, with aphasia if the dominant hemisphere is affected and hemineglect if the nondominant side is affected'],
      ['Anterior cerebral artery stroke', 'Contralateral paralysis and sensory loss of the lower limb, with urinary incontinence'],
      ['Posterior cerebral artery stroke', 'Contralateral hemianopia with macular sparing; alexia without agraphia when the dominant hemisphere and splenium are involved, and prosopagnosia with nondominant lesions'],
      ['Wallenberg syndrome', 'Lateral medullary infarct from PICA occlusion: dysphagia, hoarseness, reduced gag, hiccups, vertigo and nystagmus, crossed pain and temperature loss (ipsilateral face, contralateral body), ipsilateral Horner syndrome and ataxia'],
      ['Weber syndrome', 'Midbrain infarct from paramedian PCA branches: ipsilateral CN III palsy with contralateral hemiplegia'],
      ['Brown-Séquard syndrome', 'Cord hemisection: ipsilateral loss of all sensation at the level, lower motor neuron signs at the level and upper motor neuron signs below it, ipsilateral loss of proprioception, vibration and fine touch, and contralateral loss of pain, temperature and crude touch below the lesion'],
      ['Multiple sclerosis', 'Autoimmune CNS demyelination in females aged 20–40, more common farther from the equator: optic neuritis with a relative afferent pupillary defect, brainstem and cerebellar signs, internuclear ophthalmoplegia and pyramidal tract findings'],
      ['Internuclear ophthalmoplegia', 'Medial longitudinal fasciculus lesion: impaired adduction of the ipsilateral eye with nystagmus of the contralateral abducting eye, classically in multiple sclerosis'],
      ['Wernicke-Korsakoff syndrome', 'Bilateral mammillary body lesions from thiamine deficiency, with confusion, ophthalmoplegia and ataxia, then amnesia'],
      ['Parkinson disease', 'TRAP: resting pill-rolling tremor, cogwheel rigidity, bradykinesia with shuffling gait and micrographia, and postural instability; affected neurons contain Lewy bodies of α-synuclein, and dementia is usually late'],
      ['Huntington disease', 'Autosomal dominant CAG repeat expansion in HTT on chromosome 4 with loss of GABAergic striatal neurons: chorea, athetosis, aggression, depression and dementia at age 30–50, caudate and putamen atrophy, and anticipation'],
      ['Amyotrophic lateral sclerosis', 'Combined upper and lower motor neuron degeneration: flaccid weakness, fasciculations and atrophy with bulbar palsy alongside spasticity, hyperreflexia and clonus; familial cases may involve SOD1'],
      ['Subarachnoid hemorrhage', 'Trauma or rupture of a saccular aneurysm or AVM: sudden “worst headache of my life,” bloody or xanthochromic CSF, vasospasm 3–10 days later, and nimodipine to improve neurologic outcome'],
      ['Migraine', 'Unilateral pulsating headache lasting 4–72 hours with nausea, photophobia or phonophobia and possible aura; treat acutely with NSAIDs, triptans or dihydroergotamine, and prevent with β-blockers, amitriptyline, topiramate or valproate'],
      ['Glioblastoma', 'Common highly malignant primary brain tumor of astrocytes with about a 1-year median survival, crossing the corpus callosum as a butterfly glioma, with EGFR amplification and pseudopalisading cells around necrosis'],
      ['Meningioma', 'Common benign extra-axial tumor of arachnoid cells, more common in females, with a dural tail and whorled spindle cells with psammoma bodies; may cause seizures or focal signs'],
      ['Glaucoma', 'Optic neuropathy with progressive peripheral-to-central vision loss and optic disc cupping, usually from raised intraocular pressure; open-angle is most common in the US, and treatment lowers pressure'],
      ['Cataract', 'Painless, often bilateral lens opacification with glare, loss of the red reflex and worse night vision; risk factors include age, smoking, glucocorticoids, diabetes, galactosemia, rubella and trisomies 13, 18 and 21'],
      ['Papilledema', 'Bilateral optic disc swelling from raised intracranial pressure impairing axoplasmic flow, seen on funduscopy as an elevated disc with blurred margins'],
      ['Benign paroxysmal positional vertigo', 'Semicircular canal debris causing episodes of vertigo lasting under a minute, provoked by head movement; diagnosed with the Dix-Hallpike maneuver and treated with the Epley maneuver'],
      ['Ménière disease', 'Endolymphatic hydrops of the inner ear causing episodic vertigo'],
      ['Levodopa/carbidopa', 'Levodopa crosses the blood-brain barrier for conversion to dopamine, while carbidopa blocks peripheral DOPA decarboxylase to raise central levodopa and reduce peripheral nausea and vomiting'],
      ['Valproate', 'Broad-spectrum anticonvulsant blocking Na+ and Ca2+ channels and GABA transaminase; causes sedation, weight gain, hair loss, hepatotoxicity, pancreatitis and the highest teratogenic risk of the anticonvulsants'],
      ['Frontal eye fields', 'A lesion drives the eyes toward the side of the brain lesion, away from the hemiplegia, as seen in a middle cerebral artery stroke'],
      ['Gerstmann syndrome', 'Dominant parietal cortex lesion causing agraphia, acalculia, finger agnosia and left-right disorientation'],
      ['Klüver-Bucy syndrome', 'Bilateral amygdala lesions with disinhibition, hyperphagia, hypersexuality and hyperorality, seen in HSV-1 encephalitis'],
      ['Parinaud syndrome', 'Dorsal midbrain lesion, often from a pineal gland tumor, with impaired upward gaze'],
      ['Epidural versus subdural hematoma', 'Epidural: biconvex (lens-shaped) collection that does not cross suture lines. Subdural: crescent-shaped collection that crosses suture lines and can cause midline shift'],
      ['Main determinant of resting membrane potential', 'Potassium permeability; the Na+/K+ ATPase maintains the gradients that set it'],
      ['Structure passing through the foramen ovale', 'Mandibular division of the trigeminal nerve (V3), plus the lesser petrosal nerve and accessory meningeal artery'],
    ],
  },
  {
    title: 'Psychiatry',
    description: 'Psychology, psychopathology and psychopharmacology from the Section III psychiatry chapter, focused on DSM criteria and drug toxidromes.',
    cards: [
      ['Classical versus operant conditioning', 'Classical: a natural response is elicited by a learned stimulus paired with an unconditioned one, as in Pavlov’s dogs, and usually involves involuntary responses. Operant: a voluntary action is followed by reward or punishment, as in Skinner’s quadrants of reinforcement and punishment'],
      ['Major depressive disorder', 'Recurrent episodes of at least 2 weeks with 5 or more of 9 symptoms including depressed mood or anhedonia (irritability in children): SIG E CAPS — sleep, interest, guilt, energy, concentration, appetite, psychomotor change, suicidal ideation. Screen for prior mania or hypomania'],
      ['Bipolar I versus bipolar II', 'Bipolar I requires at least one manic episode, with psychosis possible during mania or depression. Bipolar II requires hypomania plus a major depressive episode, with psychosis possible only during depression'],
      ['Schizophrenia symptoms', 'A chronic illness with profound functional impairment: positive symptoms (hallucinations, delusions, disorganized speech, bizarre behavior), negative symptoms (blunted affect, apathy, anhedonia, alogia, asociality) and cognitive symptoms'],
      ['Schizoaffective disorder', 'Psychosis overlaps with mood episodes but must also occur on its own for more than 2 weeks, unlike bipolar disorder or major depression with psychotic features'],
      ['Generalized anxiety disorder', 'Excessive worry about daily life on most days for 6 months or more with 3 or more CRIMES (concentration, restlessness, irritability, muscle tension, energy, sleep); treat with CBT, SSRIs or SNRIs first line'],
      ['Obsessive-compulsive disorder', 'Obsessions and/or compulsions that are egodystonic, unlike obsessive-compulsive personality disorder; associated with tic disorders, and treated with CBT plus SSRIs, with clomipramine or venlafaxine second line'],
      ['Post-traumatic stress disorder', 'Exposure to a life-threatening event followed by persistent Hyperarousal, Avoidance, intrusive Re-experiencing and changes in cognition or mood (HARD), lasting more than 1 month with impairment; CBT is first line'],
      ['Anorexia nervosa', 'Intense fear of weight gain with body image distortion and restriction to a BMI below 18.5: bradycardia, hypotension, hypothermia, hypothyroidism, osteoporosis, lanugo and amenorrhea from low leptin driving down GnRH, LH, FSH and estrogen; treat with nutritional rehabilitation, psychotherapy and olanzapine'],
      ['Bulimia nervosa', 'Weekly binge eating with compensatory purging for at least 3 months at a normal or slightly high BMI, with parotid hypertrophy, enamel erosion, Mallory-Weiss tears, hypokalemia and hypochloremia with metabolic alkalosis, and dorsal hand calluses'],
      ['Typical versus atypical antipsychotics', 'Typicals treat mainly positive symptoms; atypicals treat positive and negative symptoms. Both cause anti-HAM effects (antihistaminic sedation, anti-α1 orthostatic hypotension, antimuscarinic dry mouth and constipation), metabolic effects and hyperprolactinemia; clozapine is for treatment-resistant illness or persistent suicidality'],
      ['Neuroleptic malignant syndrome', 'Antipsychotic reaction with malignant FEVER: myoglobinuria, Fever, Encephalopathy, unstable Vitals, raised Enzymes such as CK and lead-pipe Rigidity; stop the drug and treat with dantrolene, dopaminergic agents or benzodiazepines'],
      ['Lithium toxicity', 'Narrow therapeutic window, precipitated by raised dose, reduced renal clearance and ACE inhibitors, thiazides or NSAIDs: nausea, vomiting, slurred speech, hyperreflexia, seizures, ataxia and nephrogenic diabetes insipidus; stop lithium, hydrate with isotonic saline and consider hemodialysis'],
      ['Delirium tremens', 'Alcohol withdrawal 2–4 days after the last drink, classically in a hospitalized patient who cannot drink, with autonomic instability and delirium'],
      ['Panic disorder', 'Recurrent attacks of intense fear peaking within 10 minutes with 4 or more symptoms such as palpitations, paresthesias, depersonalization, nausea, fear of dying or losing control, and lightheadedness; treat with CBT and SSRIs'],
      ['Social anxiety disorder', 'Exaggerated fear of embarrassment in social situations such as public speaking or using public restrooms; treat with CBT and SSRIs or SNRIs, with β-blockers or benzodiazepines as needed for performance-only anxiety'],
      ['Agoraphobia', 'Irrational fear and avoidance of crowds, transport, open or closed spaces and being outside home alone, driven by the concern that help or escape may be unavailable; associated with panic disorder and treated with CBT and SSRIs'],
      ['Conversion disorder', 'Unexplained loss of sensory or motor function such as psychogenic seizures, paralysis, blindness or mutism after an acute stressor, sometimes with la belle indifférence; more common in females, adolescents and young adults'],
      ['Illness anxiety disorder', 'Preoccupation with having or acquiring a serious illness despite medical evaluation and reassurance, with minimal to no somatic symptoms'],
      ['Malingering, factitious disorder and somatic symptom disorders', 'Malingering: intentional symptoms for external gain. Factitious disorder: intentional symptoms for the sick role. Somatic symptom disorders: physical symptoms that are not intentionally produced, with unconscious motivation'],
      ['Cluster A personality disorders', 'Paranoid: pervasive distrust and hypervigilance. Schizoid: social withdrawal, limited emotion and indifference to others. Schizotypal: eccentric appearance, odd beliefs or magical thinking and interpersonal awkwardness, on the schizophrenia spectrum'],
      ['Cluster B personality disorders', 'Borderline: instability, emptiness, suicidality and splitting, treated with dialectical behavior therapy. Histrionic: attention-seeking, dramatic and sexually provocative. Narcissistic: grandiosity, entitlement and fragile self-esteem that reacts to criticism with rage'],
      ['ADHD', 'Inattention and hyperactivity-impulsivity impairing function; treat with stimulants such as methylphenidate plus behavioral therapy, with atomoxetine or α2-agonists such as clonidine and guanfacine as alternatives'],
      ['Autism spectrum disorder', 'Onset in early childhood with social and communication deficits plus repetitive, ritualized behavior and restricted interests; more common in males, associated with increased head or brain size, and may coexist with intellectual disability or savant skills'],
      ['Tourette syndrome', 'Onset before 18 of sudden, recurrent, nonrhythmic motor and vocal tics lasting more than a year, sometimes with coprolalia; associated with OCD and ADHD, and intractable cases may need tetrabenazine, antipsychotics or α2-agonists'],
      ['Serotonin syndrome', 'Excess serotonergic activity from MAO inhibitors, SSRIs, SNRIs, TCAs, tramadol, ondansetron, triptans, linezolid or MDMA, producing the 3 A’s with neuromuscular hyperactivity such as clonus, hyperreflexia, hypertonia and tremor'],
      ['Opioid intoxication and withdrawal', 'Intoxication: pinpoint pupils, reduced GI motility, respiratory and CNS depression and euphoria, the most common cause of drug overdose death, reversed with naloxone. Withdrawal: mydriasis, diarrhea, rhinorrhea, yawning and flu-like symptoms'],
      ['Alcohol use disorder', 'Complications include thiamine deficiency, alcoholic cirrhosis and hepatitis, pancreatitis, peripheral neuropathy and testicular atrophy; treat with naltrexone (avoid in liver failure), acamprosate (contraindicated in renal failure) or disulfiram'],
      ['Delirium', 'Acute waxing and waning consciousness with reduced attention and arousal, disorganized thinking, often visual hallucinations, illusions and sleep-wake disturbance; reversible and usually secondary to another illness'],
      ['Dementia versus delirium', 'Dementia is a chronic, progressive cognitive decline with normal level of consciousness, whereas delirium is acute, fluctuating and reversible with impaired attention and arousal'],
    ],
  },
  {
    title: 'Renal',
    description: 'Embryology, anatomy, physiology, pathology and pharmacology of the kidney from the Section III renal chapter.',
    cards: [
      ['Kidney embryology', 'Pronephros degenerates, mesonephros is the interim kidney in the first trimester (its duct persists as the Wolffian duct in males), and the metanephros is permanent from week 5 with nephrogenesis complete by week 36; the ureteric bud forms ureters, pelves, calyces and collecting ducts, while metanephric mesenchyme forms glomerulus to distal tubule'],
      ['Most common cause of prenatal hydronephrosis', 'Ureteropelvic junction obstruction, because the last part of the ureter fails to canalize fully; it can be unilateral or bilateral'],
      ['Proximal tubule reabsorption', 'Reabsorbs all glucose and amino acids plus most bicarbonate, sodium, chloride, phosphate, potassium, water and uric acid isotonically; angiotensin II stimulates Na+/H+ exchange and PTH inhibits phosphate reabsorption'],
      ['Loop diuretic site and effect', 'The thick ascending limb reabsorbs Na+, K+ and Cl− and drives paracellular Mg2+ and Ca2+ reabsorption, so loop diuretics cause hypomagnesemia and hypocalcemia as well as hypokalemia'],
      ['Thiazide site and effect', 'The distal convoluted tubule reabsorbs NaCl and Ca2+ under PTH, so thiazides cause hypocalciuria and are used for calcium stones'],
      ['Anion gap metabolic acidosis', 'Anion gap = Na+ − (Cl− + HCO3−), with causes remembered as GOLDMARK: glycols, oxoproline, L-lactate, D-lactate, methanol, aspirin, renal failure and ketones'],
      ['Nephritic versus nephrotic syndrome', 'Nephritic: glomerular inflammation with dysmorphic RBCs, RBC casts, oliguria, azotemia and hypertension, with proteinuria usually under 3.5 g/day. Nephrotic: podocyte damage with proteinuria over 3.5 g/day, edema, hypoalbuminemia, hyperlipidemia and fatty casts'],
      ['Complications of nephrotic syndrome', 'Hypercoagulability with renal vein thrombosis from urinary antithrombin loss, and infection from urinary IgG loss'],
      ['Urine casts', 'RBC casts in glomerulonephritis, granular muddy-brown casts in acute tubular necrosis, fatty casts with a Maltese cross in nephrotic syndrome, waxy casts in end-stage kidney disease and hyaline casts as a nonspecific finding'],
      ['Indications for dialysis in AKI', 'AEIOU: Acidosis, Electrolyte abnormalities such as hyperkalemia, Intoxication such as lithium, fluid Overload and Uremia'],
      ['Autosomal dominant polycystic kidney disease', 'Bilateral enlarged cystic kidneys causing flank pain, hematuria, hypertension and urinary infection, with progressive renal failure in about 50%; PKD1 on chromosome 16 causes 85% of cases and PKD2 on chromosome 4 the rest'],
      ['Renal cell carcinoma', 'Clear cells of proximal tubule origin: the classic triad of flank pain, palpable mass and hematuria, plus anemia or secondary polycythemia; it invades the renal vein (left-sided disease can cause a varicocele) and metastasizes to lung, bone and liver'],
      ['Calcium oxalate stones', 'Most common stones (about 80% of all stones are calcium): radiopaque and envelope or dumbbell shaped, associated with ethylene glycol, vitamin C overuse, hypocitraturia and malabsorption; treat with thiazides, citrate and a low-sodium diet'],
      ['Radiolucent stones', 'Cystine and uric acid stones are radiolucent on x-ray but hyperdense on CT; encourage fluid intake'],
      ['Renal artery stenosis', 'Reduced renal perfusion drives RAAS-mediated hypertension that can be severe or refractory, with flash pulmonary edema and an epigastric or flank bruit; ACE inhibitors and ARBs risk worsening renal function'],
      ['Renal osteodystrophy', 'Failing kidneys retain phosphate, which binds calcium and lowers serum calcium, while low 1,25-(OH)2 vitamin D reduces intestinal calcium absorption, causing subperiosteal bone thinning'],
      ['Fanconi syndrome', 'Generalized proximal tubule reabsorption defect with urinary loss of amino acids, glucose, bicarbonate and phosphate: proximal renal tubular acidosis, hypophosphatemia and hypokalemia'],
      ['Loop diuretic adverse effects', 'Ototoxicity, hypokalemia, hypomagnesemia, hypocalcemia, dehydration, sulfa allergy, metabolic alkalosis, interstitial nephritis and gout'],
      ['Potassium-sparing diuretics', 'Spironolactone and eplerenone block aldosterone, while amiloride and triamterene block the collecting duct sodium channel; they cause hyperkalemia and metabolic acidosis, and spironolactone adds gynecomastia and antiandrogen effects'],
      ['Acetazolamide', 'Carbonic anhydrase inhibitor acting in the proximal tubule, where bicarbonate reabsorption is blocked'],
      ['Wilms tumor', 'Also called nephroblastoma: the most common renal malignancy of early childhood, at ages 2–4, with a large palpable unilateral flank mass, hematuria and possible hypertension, linked to WT1 or WT2 loss of function'],
      ['Determinants of GFR', 'GFR = filtration coefficient (Kf) x net filtration pressure; angiotensin II constricts the efferent arteriole to preserve GFR'],
      ['Hormone that drives sodium reabsorption in the collecting duct', 'Aldosterone: increases ENaC and basolateral Na+/K+ ATPase activity'],
      ['Site and receptor of ADH action', 'Collecting duct V2 receptors: cAMP rises and aquaporin-2 inserts into the apical membrane'],
      ['Renal threshold for glucose', 'About 200 mg/dL, with transport maximum around 375 mg/dL; glucose appears in urine above the threshold'],
      ['Main extracellular buffer', 'Bicarbonate: pH = 6.1 + log([HCO3-] / (0.03 x PaCO2))'],
      ['Substance whose clearance measures GFR', 'Inulin: freely filtered and neither secreted nor reabsorbed'],
      ['Substance whose clearance measures effective renal plasma flow', 'PAH (para-aminohippurate): filtered and avidly secreted'],
    ],
  },
  {
    title: 'Reproductive',
    description: 'Embryology, anatomy, physiology, pathology and pharmacology of the reproductive system from the Section III reproductive chapter.',
    cards: [
      ['Gonadal venous drainage', 'The right ovary and testis drain through the right gonadal vein into the IVC, while the left drains through the left gonadal vein into the left renal vein'],
      ['Spermatogenesis', 'Begins at puberty from spermatogonia in the seminiferous tubules and takes 2 months, producing spermatids that undergo spermiogenesis to become spermatozoa; tail mobility is impaired in ciliary dyskinesia and Kartagener syndrome'],
      ['Estrogen effects', 'Growth of the follicle and endometrial proliferation, upregulation of estrogen, LH and progesterone receptors, feedback inhibition of FSH and LH then the LH surge, raised SHBG, higher HDL and lower LDL; in pregnancy estriol rises 1000-fold and indicates fetal well-being'],
      ['Menopause', 'Amenorrhea for 12 months from age-linked loss of ovarian follicles, average onset 51 years and earlier in smokers; FSH rises markedly and estrone comes from peripheral conversion of androgens, so androgens rise and can cause hirsutism'],
      ['Polycystic ovary syndrome', 'Raised LH:FSH with excess theca-cell androgens and arrested follicular maturation causing unruptured cysts and anovulation; diagnosed by 2 of cystic ovaries, oligo-ovulation or anovulation, and hyperandrogenism'],
      ['Endometriosis', 'Endometrial tissue outside the uterus, from retrograde menses, lymphatics, blood vessels or metaplasia: dysmenorrhea, dyspareunia, infertility and abnormal uterine bleeding, with a usually normal exam'],
      ['Gynecologic cancer incidence and prognosis', 'US incidence is endometrial > ovarian > cervical, but cervical cancer is more common worldwide without screening or HPV vaccination; prognosis is best for cervical, then endometrial, worst for ovarian'],
      ['Ectopic pregnancy', 'Implantation outside the uterus, most often in the ampulla of the fallopian tube, with risk from tubal scarring after PID or surgery, previous ectopic, IUD or IVF; presents with first-trimester bleeding and lower abdominal pain and is often mistaken for appendicitis'],
      ['Preeclampsia', 'New-onset hypertension with proteinuria or end-organ dysfunction after 20 weeks (before 20 weeks suggests molar pregnancy), from abnormal placental spiral arteries causing endothelial dysfunction and ischemia; risk factors include prior preeclampsia, multifetal gestation, nulliparity, chronic hypertension and diabetes'],
      ['Causes of delayed puberty', 'Hypergonadotropic hypogonadism from Klinefelter syndrome, Turner syndrome or gonadal injury, versus hypogonadotropic hypogonadism from constitutional delay, Kallmann syndrome or CNS lesions; absent secondary sex characteristics by 13 years in females and 14 in males'],
      ['Breastfeeding benefits', 'Lowers the mother’s risk of breast and ovarian cancer and supports bonding; exclusively breastfed infants need vitamin D and possibly iron supplementation'],
      ['Ethinyl estradiol', 'Binds estrogen receptors for hypogonadism or ovarian failure, contraception combined with a progestin, and postmenopausal hormone therapy for under 5 years to limit adverse effects; without progesterone it raises endometrial cancer risk'],
      ['Degarelix', 'GnRH antagonist used in prostate cancer that, unlike agonists, causes no start-up flare; adverse effects are hot flashes and liver toxicity'],
      ['Tanner staging', 'Thelarche (breast bud) in females and testicular enlargement in males are the first signs; pubarche follows, then coarsening of pubic hair and growth of breasts, penis and testes through stages III to V'],
      ['Gubernaculum remnants', 'The gubernaculum anchors the testes in the scrotum and becomes the ovarian ligament and round ligament of the uterus in females; the processus vaginalis forms the tunica vaginalis, and a patent processus vaginalis causes a hydrocele'],
      ['Causes of anovulation', 'PCOS is the most common cause, followed by primary ovarian insufficiency, hypogonadotropic hypogonadism and hyperprolactinemia; anovulation is normal in pregnancy, breastfeeding and near menarche or menopause'],
      ['Placenta accreta spectrum', 'Abnormal trophoblast invasion into the uterine wall, from prior cesarean delivery or uterine surgery, placenta previa, older maternal age and multiparity; accreta, increta and percreta differ by depth of invasion'],
      ['Hydatidiform mole', 'Cystic swelling of chorionic villi with trophoblast proliferation, presenting with vaginal bleeding, emesis, uterine enlargement beyond dates and pelvic pressure, with hCG-mediated hyperthyroidism, theca lutein cysts and hyperemesis gravidarum'],
      ['Progestins', 'Bind progesterone receptors to limit endometrial growth and vascularization and thicken cervical mucus; used for contraception (pill, IUD, implant, depot), endometrial cancer and abnormal uterine bleeding'],
      ['Bartholin cyst', 'Blockage of the Bartholin gland duct causes fluid accumulation and a cyst in the vulva, which may become an abscess'],
      ['Relationship of the ureter to the uterine artery', 'The ureter passes under the uterine artery about 2 cm lateral to the cervix, so it is at risk during hysterectomy'],
    ],
  },
  {
    title: 'Respiratory',
    description: 'Embryology, anatomy, physiology, pathology and pharmacology of the lungs from the Section III respiratory chapter.',
    cards: [
      ['Lung compliance', 'Change in lung volume for a change in pressure, inversely proportional to wall stiffness and increased by surfactant; compliance rises in emphysema and aging and falls in pulmonary fibrosis, pneumonia, ARDS and pulmonary edema'],
      ['Causes of hypoxemia by mechanism', 'Hypoventilation (opioid overdose, obesity hypoventilation, neuromuscular weakness), diffusion limitation (fibrosis), V/Q mismatch (pulmonary edema, pulmonary embolism) and right-to-left shunt, the extreme of mismatch, where deoxygenated blood bypasses ventilated alveoli'],
      ['Obstructive versus restrictive lung disease', 'Obstructive: reduced FEV1/FVC with air trapping and raised RV, FRC and TLC, including COPD, asthma and bronchiectasis. Restrictive: reduced lung volumes from interstitial disease'],
      ['Chronic bronchitis', 'Productive cough for at least 3 months in 2 consecutive years, part of COPD alongside emphysema; exacerbations are often triggered by viral or bacterial upper respiratory infection'],
      ['Emphysema and α1-antitrypsin', 'Elastase activity outweighs antiprotease defenses, destroying elastic fibers and alveoli; deficiency or absence of α1-antitrypsin, the antiprotease that inhibits neutrophil elastase, leaves elastase unopposed'],
      ['Asthma', 'Intermittent dyspnea, cough, wheezing and tachypnea triggered by allergens, viral infection, exercise or stress, associated with atopy; aspirin-exacerbated respiratory disease is asthma with nasal polyps and COX-inhibitor sensitivity (Samter triad)'],
      ['Lobar versus bronchopneumonia', 'Lobar: intra-alveolar exudate consolidating a lobe, most often Streptococcus pneumoniae, Legionella or Klebsiella. Bronchopneumonia: patchy acute inflammation spreading from bronchioles into adjacent alveoli'],
      ['Small cell lung carcinoma', 'Central, undifferentiated and very aggressive tumor of neuroendocrine Kulchitsky cells with chromogranin A, neuron-specific enolase and synaptophysin positivity, myc amplification and paraneoplastic syndromes such as Lambert-Eaton, Cushing syndrome and SIADH'],
      ['Lung adenocarcinoma', 'Peripheral and the most common primary lung cancer, most common in people who do not smoke and more common in females; KRAS, EGFR and ALK mutations, with hypertrophic osteoarthropathy and clubbing'],
      ['Squamous cell lung carcinoma', 'Central hilar mass arising from a bronchus with cavitation, linked to cigarettes and hypercalcemia from PTHrP; keratin pearls and intercellular bridges on histology'],
      ['Large cell lung carcinoma', 'Peripheral, highly anaplastic tumor strongly associated with tobacco smoking that may produce hCG and cause gynecomastia, with less response to chemotherapy'],
      ['Mesothelioma', 'Malignancy of the pleura associated with asbestosis, causing hemorrhagic exudative pleural effusion and pleural thickening; calretinin and cytokeratin 5/6 positive, and tobacco smoking is not a risk factor'],
      ['Sarcoidosis', 'Bilateral hilar lymphadenopathy with noncaseating granulomas, raised ACE and calcium, and a restrictive pattern with reduced DLCO and a raised A-a gradient'],
      ['Bronchiectasis', 'Most commonly associated with cystic fibrosis: chronic cough with daily purulent sputum and recurrent infections, with airway dilation and bronchial thickening on imaging and an obstructive pattern'],
      ['Obstructive sleep apnea', 'Respiratory effort against an obstructed airway, with daytime PaO2 usually normal, obesity, loud snoring and daytime sleepiness; caused by excess pharyngeal tissue in adults and adenotonsillar hypertrophy in children, and treated with weight loss, CPAP or surgery'],
      ['Pleural effusion versus tension pneumothorax on exam', 'Effusion: decreased breath sounds and dullness to percussion, with tracheal deviation away from the side if large. Tension pneumothorax: decreased breath sounds, hyperresonance and tracheal deviation away from the affected side'],
      ['Primary spontaneous pneumothorax', 'Rupture of apical subpleural blebs or cysts, most often in tall, thin young males, with dyspnea, chest pain, decreased tactile fremitus, hyperresonance and diminished breath sounds on the affected side'],
      ['Silicosis', 'Silica exposure in sandblasting, foundries and mines: macrophages releasing fibrogenic factors cause upper-lobe nodular fibrosis, with increased risk of TB, lung cancer, cor pulmonale and Caplan syndrome'],
      ['Coal workers’ pneumoconiosis and anthracosis', 'Pneumoconioses cause upper-lobe nodular opacities on imaging, with anthracosis being an asymptomatic soot deposition common in urban dwellers'],
      ['Rightward shift of the oxygen-hemoglobin dissociation curve', 'Increased CO2, H+, temperature or 2,3-BPG, which lowers hemoglobin affinity for oxygen'],
    ],
  },
]

// A starter deck carries a fingerprint of everything a sync writes: its cards and
// its filing. When the content changes, the fingerprint stored on a learner's deck
// stops matching and that one deck is brought up to date in place.
//
// A card's identity is its prompt. That is what lets a definition edit update the
// row a learner has been studying, so mastery, due dates and history stay attached.
// A hand-written id per card would also survive a reworded prompt, but it means an
// id on all 488 cards and one forgotten edit silently merges two cards' progress,
// so a reworded prompt is treated as a new card instead.
function fingerprint(text: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return (h >>> 0).toString(36)
}

function starterHash(deck: SeedDeck): string {
  const filing = FILING[deck.title]
  const cards = deck.cards.map(([term, definition]) => `${term}\u0000${definition}`).join('\u0001')
  return fingerprint(`${cards}\u0002${filing?.section}\u0000${filing?.chapter}\u0000${filing?.topic}`)
}

type Starter = { deck: SeedDeck; hash: string }

const STARTERS: Starter[] = decks.map((deck) => ({ deck, hash: starterHash(deck) }))
// Keyed by the starter's title, which is also the deck's seed key.
const STARTER_BY_TITLE = new Map(STARTERS.map((starter) => [starter.deck.title, starter]))

export async function seedUser(db: D1Database, owner: string) {
  const t = Date.now()
  const statements: D1PreparedStatement[] = []

  STARTERS.forEach(({ deck, hash }, di) => {
    const deckId = id()
    const createdAt = t - (STARTERS.length - di) * 60_000
    statements.push(
      db
        .prepare(`INSERT INTO decks (id, owner_sub, title, description, section, chapter, topic, hue, seed_key, seed_hash, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .bind(deckId, owner, deck.title, deck.description, FILING[deck.title]?.section ?? null, FILING[deck.title]?.chapter ?? null, FILING[deck.title]?.topic ?? null, hueFor(deck.title), deck.title, hash, createdAt, createdAt),
    )
    deck.cards.forEach(([term, definition], ci) => {
      statements.push(
        db
          .prepare(`INSERT INTO cards (id, owner_sub, deck_id, term, definition, position, seed_key, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
          .bind(id(), owner, deckId, term, definition, ci, term, createdAt + ci),
      )
    })
  })

  statements.push(db.prepare(`UPDATE users SET seeded_at = ? WHERE owner_sub = ?`).bind(t, owner))
  for (let i = 0; i < statements.length; i += 40) await db.batch(statements.slice(i, i + 40))
}

export async function clearUser(db: D1Database, owner: string) {
  await db.batch(['sessions', 'card_progress', 'cards', 'decks'].map((table) => db.prepare(`DELETE FROM ${table} WHERE owner_sub = ?`).bind(owner)))
  await db.prepare(`UPDATE users SET seeded_at = NULL WHERE owner_sub = ?`).bind(owner).run()
}

type StarterDeckRow = { id: string; title: string; seed_key: string | null; seed_hash: string | null }
type StarterCardRow = { id: string; term: string; seed_key: string | null }

// Two loads of the app can ask for /api/me at the same time; without this, both
// would see the same stale fingerprint and insert the same new cards twice.
const syncing = new Map<string, Promise<void>>()

/**
 * Brings an account's starter decks up to the content they were shipped with,
 * touching only the decks whose content actually changed. Decks the learner made,
 * imported or renamed away from a starter title are left alone, and so is a
 * starter deck they deleted. Progress is kept: matching cards keep their ids. A
 * single card deleted out of a starter deck returns with the next content change.
 */
export function syncStarterDecks(db: D1Database, owner: string): Promise<void> {
  const running = syncing.get(owner)
  if (running) return running
  const task = syncDecks(db, owner).finally(() => syncing.delete(owner))
  syncing.set(owner, task)
  return task
}

async function syncDecks(db: D1Database, owner: string) {
  const rows = await db
    .prepare(`SELECT id, title, seed_key, seed_hash FROM decks WHERE owner_sub = ?`)
    .bind(owner)
    .all<StarterDeckRow>()
  for (const row of rows.results) {
    // A library seeded before this gate has no key yet; its title is the key.
    const starter = STARTER_BY_TITLE.get(row.seed_key ?? row.title)
    if (!starter) continue
    if (row.seed_hash === starter.hash) continue
    await syncDeck(db, owner, row, starter)
  }
}

async function syncDeck(db: D1Database, owner: string, deck: StarterDeckRow, starter: Starter) {
  const { deck: seed, hash } = starter
  const t = Date.now()
  const rows = await db
    .prepare(`SELECT id, term, seed_key FROM cards WHERE owner_sub = ? AND deck_id = ?`)
    .bind(owner, deck.id)
    .all<StarterCardRow>()
  const existing = rows.results
  const keyed = new Map(existing.filter((card) => card.seed_key).map((card) => [card.seed_key as string, card]))
  const unknown = existing.filter((card) => !card.seed_key)
  const prompts = new Set(seed.cards.map(([term]) => term))
  const used = new Set<string>()
  const statements: D1PreparedStatement[] = []
  // A deck from before this gate still holds prompts the content later folded
  // away. They are not the learner's, so adoption drops them; once the deck has a
  // key, an unkeyed card can only be one the learner wrote.
  const retired = deck.seed_key ? null : new Set(seed.retired ?? [])

  seed.cards.forEach(([term, definition], index) => {
    // The row this prompt created, else an unkeyed row with the same prompt —
    // which is how a library seeded before this gate adopts its own cards and
    // keeps their ids, so progress carries over.
    let row = keyed.get(term)
    if (!row) {
      const at = unknown.findIndex((card) => card.term === term)
      if (at >= 0) row = unknown.splice(at, 1)[0]
    }
    if (row) {
      used.add(row.id)
      statements.push(
        db.prepare(`UPDATE cards SET term = ?, definition = ?, position = ?, seed_key = ? WHERE owner_sub = ? AND id = ?`).bind(term, definition, index, term, owner, row.id),
      )
    } else {
      statements.push(
        db
          .prepare(`INSERT INTO cards (id, owner_sub, deck_id, term, definition, position, seed_key, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
          .bind(id(), owner, deck.id, term, definition, index, term, t + index),
      )
    }
  })

  // Cards the content no longer has, plus pre-gate leftovers whose prompt the
  // content now owns (the duplicate prompts that were removed from a deck). A
  // card with no seed key and wording of its own belongs to the learner and stays.
  for (const card of existing) {
    if (used.has(card.id)) continue
    const stale = card.seed_key ? !prompts.has(card.seed_key) : prompts.has(card.term) || retired?.has(card.term) === true
    if (!stale) continue
    statements.push(db.prepare(`DELETE FROM card_progress WHERE owner_sub = ? AND card_id = ?`).bind(owner, card.id))
    statements.push(db.prepare(`DELETE FROM cards WHERE owner_sub = ? AND id = ?`).bind(owner, card.id))
  }

  const filing = FILING[seed.title]
  statements.push(
    db
      .prepare(`UPDATE decks SET seed_key = ?, seed_hash = ?, section = ?, chapter = ?, topic = ? WHERE owner_sub = ? AND id = ?`)
      .bind(seed.title, hash, filing?.section ?? null, filing?.chapter ?? null, filing?.topic ?? null, owner, deck.id),
  )

  for (let i = 0; i < statements.length; i += 40) await db.batch(statements.slice(i, i + 40))
}
