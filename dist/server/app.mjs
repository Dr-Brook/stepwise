import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join, resolve, sep } from "node:path";
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from "node:crypto";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { createReadStream, createWriteStream, existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import mysql from "mysql2/promise";
//#region src/worker/auth.ts
var LOOPBACK = /* @__PURE__ */ new Set([
	"localhost",
	"127.0.0.1",
	"[::1]"
]);
function isLoopback(request) {
	return LOOPBACK.has(new URL(request.url).hostname);
}
function authMode(env, request) {
	if (env.AUTH_MODE === "session") return "session";
	if (env.FREEBUFF_CLIENT_ID && env.APP_ORIGIN) return "freebuff";
	return !env.FREEBUFF_CLIENT_ID && !env.APP_ORIGIN && isLoopback(request) ? "development" : "off";
}
function privateJson(c, body, status = 200) {
	c.header("Cache-Control", "private, no-store");
	return c.json(body, status);
}
//#endregion
//#region src/worker/db.ts
var id = () => crypto.randomUUID();
var now = () => Date.now();
function hueFor(text) {
	let h = 0;
	for (const ch of text) h = (h * 31 + ch.charCodeAt(0)) % 360;
	return h;
}
var DECK_SELECT = `
  SELECT d.*,
    (SELECT COUNT(*) FROM cards c WHERE c.deck_id = d.id AND c.owner_sub = d.owner_sub) AS card_count,
    (SELECT COUNT(*) FROM card_progress p WHERE p.deck_id = d.id AND p.owner_sub = d.owner_sub AND p.mastery >= 80) AS mastered,
    (SELECT COALESCE(AVG(COALESCE(p.mastery, 0)), 0) FROM cards c LEFT JOIN card_progress p ON p.card_id = c.id WHERE c.deck_id = d.id AND c.owner_sub = d.owner_sub) AS mastery,
    (SELECT COUNT(*) FROM cards c LEFT JOIN card_progress p ON p.card_id = c.id WHERE c.deck_id = d.id AND c.owner_sub = d.owner_sub AND p.next_due <= ?) AS due_count,
    (SELECT COUNT(*) FROM cards c LEFT JOIN card_progress p ON p.card_id = c.id WHERE c.deck_id = d.id AND c.owner_sub = d.owner_sub AND p.next_due IS NULL) AS new_count
  FROM decks d`;
function mapDeck(r) {
	return {
		id: r.id,
		title: r.title,
		description: r.description ?? null,
		section: r.section ?? null,
		chapter: r.chapter ?? null,
		topic: r.topic ?? null,
		hue: Number(r.hue ?? 250),
		cardCount: Number(r.card_count ?? 0),
		mastered: Number(r.mastered ?? 0),
		mastery: Math.round(Number(r.mastery ?? 0)),
		dueCount: Number(r.due_count ?? 0),
		newCount: Number(r.new_count ?? 0),
		lastAccessedAt: r.last_accessed_at === null || r.last_accessed_at === void 0 ? null : Number(r.last_accessed_at),
		lastStudiedAt: r.last_studied_at === null || r.last_studied_at === void 0 ? null : Number(r.last_studied_at),
		createdAt: Number(r.created_at),
		updatedAt: Number(r.updated_at)
	};
}
var CARD_SELECT = `
  SELECT c.*, p.correct, p.incorrect, p.streak, p.mastery, p.next_due, p.last_seen
  FROM cards c LEFT JOIN card_progress p ON p.card_id = c.id`;
/** The cards missed most that are not yet mastered, worst first. Binds the owner. */
var MISSED_SELECT = `${CARD_SELECT} WHERE c.owner_sub = ? AND p.incorrect > 0 AND p.mastery < 80 ORDER BY p.incorrect DESC, p.mastery ASC, c.id ASC`;
function mapCard(r) {
	return {
		id: r.id,
		deckId: r.deck_id,
		term: r.term,
		definition: r.definition,
		hasImage: Boolean(r.image_key),
		position: Number(r.position ?? 0),
		progress: {
			correct: Number(r.correct ?? 0),
			incorrect: Number(r.incorrect ?? 0),
			streak: Number(r.streak ?? 0),
			mastery: Number(r.mastery ?? 0),
			nextDue: r.next_due === null || r.next_due === void 0 ? null : Number(r.next_due),
			lastSeen: r.last_seen === null || r.last_seen === void 0 ? null : Number(r.last_seen)
		}
	};
}
function mapSession(r) {
	const total = Number(r.total);
	const score = Number(r.score);
	return {
		id: r.id,
		deckId: r.deck_id,
		deckTitle: r.deck_title ?? void 0,
		mode: r.mode,
		score,
		total,
		accuracy: total ? Math.round(score / total * 100) : 0,
		durationMs: Number(r.duration_ms ?? 0),
		createdAt: Number(r.created_at)
	};
}
/** Consecutive days with at least one session, ending today or yesterday. */
function streakFrom(days) {
	const key = (d) => d.toISOString().slice(0, 10);
	const cursor = /* @__PURE__ */ new Date();
	cursor.setUTCHours(0, 0, 0, 0);
	if (!days.has(key(cursor))) cursor.setUTCDate(cursor.getUTCDate() - 1);
	let current = 0;
	while (days.has(key(cursor))) {
		current++;
		cursor.setUTCDate(cursor.getUTCDate() - 1);
	}
	const sorted = [...days].sort();
	let longest = 0;
	let run = 0;
	let previous = null;
	for (const day of sorted) {
		if (previous) {
			const prev = new Date(previous);
			prev.setUTCDate(prev.getUTCDate() + 1);
			run = key(prev) === day ? run + 1 : 1;
		} else run = 1;
		longest = Math.max(longest, run);
		previous = day;
	}
	return {
		current,
		longest: Math.max(longest, current)
	};
}
var DAY$2 = 864e5;
async function readSettings(db, owner) {
	const row = await db.prepare(`SELECT exam_date, new_per_day FROM users WHERE owner_sub = ?`).bind(owner).first();
	return {
		examDate: row?.exam_date ?? null,
		newPerDay: row?.new_per_day === null || row?.new_per_day === void 0 ? 20 : Number(row.new_per_day)
	};
}
/** The start of the exam day (UTC), or null when there is none. */
var examTime = (settings) => settings.examDate ? Date.parse(`${settings.examDate}T00:00:00Z`) : null;
/** A real calendar date in YYYY-MM-DD form. */
function validDate(value) {
	if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
	const time = Date.parse(`${value}T00:00:00Z`);
	return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value;
}
/**
* When the learner's day began. The browser sends its own midnight, because the
* server only knows UTC; anything that cannot be a midnight near now is ignored.
*/
function dayStart(value, at) {
	const time = Number(value);
	if (value && Number.isFinite(time) && time <= at && time > at - 2 * DAY$2) return time;
	return at - at % DAY$2;
}
async function newCardsSince(db, owner, since) {
	const row = await db.prepare(`SELECT COUNT(*) AS n FROM card_progress WHERE owner_sub = ? AND first_seen >= ?`).bind(owner, since).first();
	return Number(row?.n ?? 0);
}
//#endregion
//#region src/worker/seed.ts
var FILING = {
	"Molecular biology": {
		section: "Section II",
		chapter: "Biochemistry",
		topic: "Molecular biology"
	},
	"Genetics": {
		section: "Section II",
		chapter: "Biochemistry",
		topic: "Genetics"
	},
	"Laboratory techniques": {
		section: "Section II",
		chapter: "Biochemistry",
		topic: "Laboratory techniques"
	},
	"Metabolism & nutrition": {
		section: "Section II",
		chapter: "Biochemistry",
		topic: "Metabolism and nutrition"
	},
	"Microbiology": {
		section: "Section II",
		chapter: "Microbiology",
		topic: "Bacteriology, mycology, parasitology, virology"
	},
	"Immunology": {
		section: "Section II",
		chapter: "Immunology",
		topic: "Immune responses and immune disorders"
	},
	"Pathology": {
		section: "Section II",
		chapter: "Pathology",
		topic: "Cell injury, inflammation and neoplasia"
	},
	"Pharmacology": {
		section: "Section II",
		chapter: "Pharmacology",
		topic: "Kinetics, receptors and toxicities"
	},
	"Public health sciences": {
		section: "Section II",
		chapter: "Public health sciences",
		topic: "Epidemiology, biostatistics, ethics"
	},
	"Lab values — blood and serum": {
		section: "Section I",
		chapter: "Guide to efficient exam preparation",
		topic: "Blood, plasma and serum"
	},
	"Lab values — hematologic": {
		section: "Section I",
		chapter: "Guide to efficient exam preparation",
		topic: "Hematologic"
	},
	"Lab values — CSF, urine and other": {
		section: "Section I",
		chapter: "Guide to efficient exam preparation",
		topic: "CSF, urine and body mass index"
	},
	"Cardiovascular": {
		section: "Section III",
		chapter: "Cardiovascular",
		topic: "Heart and vessels"
	},
	"Endocrine": {
		section: "Section III",
		chapter: "Endocrine",
		topic: "Endocrine glands"
	},
	"Gastrointestinal": {
		section: "Section III",
		chapter: "Gastrointestinal",
		topic: "Gut, liver and pancreas"
	},
	"Hematology & oncology": {
		section: "Section III",
		chapter: "Hematology and oncology",
		topic: "Blood and tumors"
	},
	"MSK, skin & connective tissue": {
		section: "Section III",
		chapter: "Musculoskeletal, skin and connective tissue",
		topic: "Bone, joint, skin and connective tissue"
	},
	"Neurology & special senses": {
		section: "Section III",
		chapter: "Neurology and special senses",
		topic: "Nervous system, eye and ear"
	},
	"Psychiatry": {
		section: "Section III",
		chapter: "Psychiatry",
		topic: "Psychiatric disorders and drugs"
	},
	"Renal": {
		section: "Section III",
		chapter: "Renal",
		topic: "Kidney and urinary tract"
	},
	"Reproductive": {
		section: "Section III",
		chapter: "Reproductive",
		topic: "Reproductive system"
	},
	"Respiratory": {
		section: "Section III",
		chapter: "Respiratory",
		topic: "Lungs and pleura"
	}
};
var decks$1 = [
	{
		title: "Molecular biology",
		description: "Chromatin, DNA, replication and nucleotide synthesis from the Section II biochemistry chapter.",
		cards: [
			["Type I collagen", "Found in bone, skin and tendon; decreased in osteogenesis imperfecta type I"],
			["Type II collagen", "Found in cartilage"],
			["Type III collagen", "Found in arteries and reticulin"],
			["Type IV collagen", "Found in basement membrane"],
			["Nucleotide structure", "Purines (A, G) have 2 rings and pyrimidines (C, U, T) have 1; deamination converts cytosine to uracil, adenine to hypoxanthine, guanine to xanthine and 5-methylcytosine to thymine, and methylation of uracil makes thymine"],
			["DNA replication direction", "Synthesis proceeds 5′ to 3′ in a semiconservative fashion, continuously on the leading strand and discontinuously as Okazaki fragments on the lagging strand"],
			["Lac operon", "When glucose is absent and lactose is available, E coli switches to lactose metabolism by activating the lac operon"],
			["Heterochromatin", "Highly condensed chromatin that appears darker on electron microscopy and is transcriptionally inactive, with increased methylation and decreased acetylation; Barr bodies are heterochromatin visible at the nuclear periphery"],
			["Euchromatin", "Less condensed chromatin that appears lighter on electron microscopy, is sterically accessible and transcriptionally active"],
			["DNA methylation", "Reversibly changes expression without changing sequence: promoter CpG methylation usually silences transcription, and it underlies imprinting, transposable element repression, X inactivation (lyonization), aging and carcinogenesis, with dysregulation implicated in fragile X syndrome"],
			["Histone methylation", "Usually causes reversible transcriptional suppression, though it can activate depending on the location of the methyl groups; lysine and arginine residues of histones can be methylated"],
			["Histone acetylation", "Removal of the histone’s positive charge relaxes DNA coiling and increases transcription; thyroid hormone receptor acetylation alters thyroid hormone synthesis"],
			["Histone deacetylation", "Removal of acetyl groups tightens DNA coiling and decreases transcription; it may be responsible for altered gene expression in Huntington disease"],
			["Timing of DNA and histone synthesis", "Both occur during S phase; mitochondrial DNA is circular, does not bind histones and is inherited maternally"],
			["C-G versus A-T base pairs", "A C-G pair has 3 hydrogen bonds and an A-T pair has 2, so higher C-G content raises the melting temperature of DNA"],
			["Nucleoside versus nucleotide", "A nucleoside is a base plus a (deoxy)ribose; a nucleotide adds phosphate and is linked by a 3′-5′ phosphodiester bond, and the 5′ end of an incoming nucleotide bears the triphosphate that supplies the bond energy"],
			["Amino acids required for purine synthesis", "Glycine, aspartate and glutamine, with tetrahydrofolate also required"],
			["Rate-limiting enzyme of de novo pyrimidine synthesis", "Carbamoyl phosphate synthetase II (CPS2)"],
			["Orotic aciduria", "Impaired conversion of orotic acid to UMP causes excess orotic acid excretion with megaloblastic anemia and failure to thrive"],
			["Leflunomide", "Inhibits dihydroorotate dehydrogenase in pyrimidine synthesis"],
			["5-fluorouracil and capecitabine", "Capecitabine is a prodrug of 5-FU, which forms 5-F-dUMP and inhibits thymidylate synthase, lowering deoxythymidine monophosphate"],
			["6-mercaptopurine and azathioprine", "Converted to 6-thioguanine nucleotides for immunosuppression; concurrent xanthine oxidase inhibitors such as allopurinol raise their toxicity"],
			["Mycophenolate and ribavirin", "Inhibit inosine monophosphate dehydrogenase in purine synthesis"],
			["Hydroxyurea", "Inhibits ribonucleotide reductase"],
			["Methotrexate, trimethoprim and pyrimethamine", "Inhibit dihydrofolate reductase, reducing the tetrahydrofolate needed for nucleotide synthesis"]
		],
		retired: ["Collagen types I to IV"]
	},
	{
		title: "Genetics",
		description: "Inheritance patterns, mutations and imprinting from the Section II biochemistry chapter.",
		cards: [
			["Enzyme deficient in phenylketonuria", "Phenylalanine hydroxylase, so tyrosine becomes essential and phenyl ketones appear in urine; tetrahydrobiopterin (BH4) is a required cofactor"],
			["Enzyme deficient in classic homocystinuria", "Cystathionine-β-synthase, causing homocysteine buildup: Marfan-like habitus with decreased intellect, thrombosis and downward/nasal lens dislocation"],
			["Mismatch repair deficiency", "Mismatched nucleotides in the newly synthesized strand go unrepaired (normally repaired in S phase), causing Lynch syndrome (hereditary nonpolyposis colorectal cancer)"],
			["Mitochondrial inheritance", "Transmitted only through the mother; all offspring of an affected female may be affected, with variable expression from heteroplasmy (eg, Leber hereditary optic neuropathy)"],
			["Prader-Willi and Angelman syndromes", "Examples of uniparental disomy; most occurrences of UPD produce a normal phenotype, and isodisomy explains a recessive disorder when only one parent is a carrier"],
			["Anticipation", "Increased severity or earlier onset of disease in succeeding generations, as in the trinucleotide repeat diseases such as Huntington disease"],
			["Loss of heterozygosity", "For a tumor suppressor gene, the wild-type allele must also be deleted, mutated or eliminated before cancer develops (the two-hit hypothesis, as in retinoblastoma, Lynch syndrome and Li-Fraumeni syndrome); this is not true of oncogenes"],
			["Epistasis", "The allele of one gene affects the phenotypic expression of alleles in another gene, as in albinism and alopecia"],
			["Mosaicism", "Genetically distinct cell lines in the same individual: somatic mosaicism arises from mitotic errors after fertilization and propagates through tissues, while germline mosaicism is confined to egg or sperm and is suspected when parents and relatives are unaffected, as in McCune-Albright syndrome from a GNAS activating mutation"],
			["Osteogenesis imperfecta", "COL1A1 or COL1A2 defects; the most common form is autosomal dominant with decreased production of otherwise normal type I collagen, giving multiple fractures after minimal trauma, blue sclerae, opalescent teeth and hearing loss, and it may be mistaken for child abuse"],
			["Cystic fibrosis genetics", "Autosomal recessive defect in CFTR on chromosome 7 (ΔF508 deletion); the most common lethal genetic disease in patients of European ancestry"],
			["Linkage disequilibrium", "Alleles occur together more or less often than expected by chance; it is measured in a population rather than a family and varies between populations, as with HLA and CFTR"]
		]
	},
	{
		title: "Laboratory techniques",
		description: "The blots and immunoassays the exam expects you to tell apart, from the Section II biochemistry chapter.",
		cards: [
			["ELISA", "Detects a specific antigen (direct) or antibody (indirect) using an enzyme-linked antibody that produces a detectable signal; used to screen for HIV"],
			["Southwestern blot", "Detects DNA-binding proteins with labeled double-stranded DNA"],
			["Polymerase chain reaction", "Amplifies a DNA fragment: denaturation separates the strands, annealing lets primers bind the target sequence, and elongation extends them with a heat-stable DNA polymerase and deoxynucleotide triphosphates; used diagnostically for neonatal HIV and herpes encephalitis"],
			["Southern blot", "DNA is cleaved, separated by gel electrophoresis and transferred to a membrane, then a labeled DNA probe anneals to its complementary strand; it identifies the size of specific sequences, such as heterozygosity or the number of CGG repeats in FMR1 for fragile X syndrome"],
			["Northern blot", "RNA is electrophoresed and probed to study mRNA levels and size, which reflect gene expression and reveal splicing errors"],
			["Western blot", "Protein is separated by gel electrophoresis, transferred to a membrane and bound by a labeled antibody, identifying the protein and its quantity"],
			["Flow cytometry", "Assesses size, granularity and protein expression (immunophenotype) of individual cells"],
			["CRISPR-Cas9", "A guide RNA directs Cas9 to a sequence; nonhomologous end joining produces frameshift inactivation (knock-out), while a donor DNA template with homology-directed repair produces a knock-in"],
			["Spectral karyotyping", "Chromosomes are painted with fluorescent probes that distinguish each one, identifying aneuploidies and translocations, including unbalanced translocations, duplications and microdeletions"]
		],
		retired: ["Northern, Western and Southwestern blots"]
	},
	{
		title: "Metabolism & nutrition",
		description: "Storage diseases, fuel use and the regulated enzymes of metabolism, from the Section II biochemistry chapter.",
		cards: [
			["Enzyme deficient in von Gierke disease (type I)", "Glucose-6-phosphatase: severe fasting hypoglycemia, hepatomegaly, and elevated lactate, triglycerides and uric acid; treat with frequent glucose or cornstarch"],
			["Enzyme deficient in Tay-Sachs disease", "Hexosaminidase A, causing GM2 ganglioside accumulation: developmental regression, hyperacusis, a cherry-red macula, and no hepatosplenomegaly"],
			["Enzyme deficient in Gaucher disease", "Glucocerebrosidase (β-glucosidase), causing glucocerebroside accumulation: hepatosplenomegaly, bone crises and Gaucher cells resembling crumpled tissue paper"],
			["Enzyme deficient in Niemann-Pick disease", "Sphingomyelinase, causing sphingomyelin and cholesterol accumulation: hepatosplenomegaly, foam cells and a cherry-red macula"],
			["Hurler versus Hunter syndrome", "Hurler: α-L-iduronidase, autosomal recessive, with corneal clouding. Hunter: iduronate-2-sulfatase, X-linked recessive, no corneal clouding, aggressive behavior"],
			["Thiamine (B1) cofactors and deficiency", "Pyruvate dehydrogenase, α-ketoglutarate dehydrogenase and transketolase; deficiency causes Wernicke encephalopathy, Korsakoff syndrome and beriberi. Give thiamine before dextrose"],
			["Rate-limiting step of the urea cycle", "Carbamoyl phosphate synthetase I, allosterically activated by N-acetylglutamate"],
			["Regulation of cholesterol synthesis", "HMG-CoA reductase is increased by insulin, thyroxine and estrogen, and decreased by glucagon and cholesterol"],
			["Fuel use in prolonged starvation", "After day 3, ketone bodies become the brain’s main energy source; glycogen reserves are depleted after day 1, and RBCs cannot use ketone bodies"],
			["Fatty acid synthesis regulation", "Acetyl-CoA carboxylase is activated by insulin and citrate and inhibited by glucagon and palmitoyl-CoA"],
			["Ketogenesis", "HMG-CoA synthase is the regulated step, induced in the fasting state"]
		]
	},
	{
		title: "Pharmacology",
		description: "Kinetics, receptor pharmacology and the classic toxicities, from the Section II pharmacology chapter.",
		cards: [
			["First-order elimination", "A constant fraction of the drug is eliminated per unit time, so plasma concentration falls exponentially; most drugs follow this"],
			["Zero-order elimination", "A constant amount is eliminated per unit time regardless of concentration, so plasma concentration falls linearly: phenytoin, ethanol, and aspirin at high or toxic doses"],
			["Time to steady state on a constant infusion", "Four to five half-lives; 3.3 half-lives bring the drug to 90% of steady state, independent of dose and dosing frequency"],
			["Loading versus maintenance dose", "Loading dose = Cp × Vd / F; maintenance dose = Cp × CL × τ / F. In renal or liver disease the maintenance dose falls but the loading dose is usually unchanged"],
			["Reversible competitive inhibitor", "Raises Km, leaves Vmax unchanged, and can be overcome by increasing substrate concentration"],
			["Noncompetitive inhibitor", "Lowers Vmax, leaves Km unchanged, and cannot be overcome by increasing substrate concentration"],
			["Efficacy versus potency", "Efficacy is the maximal effect (Emax, the y-value); potency is the dose needed for a given effect (EC50, the x-value); the two are unrelated"],
			["Therapeutic index", "TD50 / ED50; a low index requires monitoring, as with warfarin, theophylline, digoxin, antiepileptic drugs and lithium"],
			["Additive versus synergistic effect", "Additive: the combined effect equals the sum (aspirin with acetaminophen). Synergistic: it exceeds the sum (clopidogrel with aspirin)"],
			["Organophosphate poisoning", "Irreversible AChE inhibition causing DUMBBELSS muscarinic effects, neuromuscular blockade and CNS effects; atropine for muscarinic symptoms, pralidoxime to regenerate AChE if given early"],
			["Atropine adverse effects", "Dry mouth, mydriasis and cycloplegia, tachycardia, flushed skin, constipation and disorientation; can precipitate angle-closure glaucoma and urinary retention with prostatic hyperplasia"],
			["Beta1-selective blockers", "Atenolol, betaxolol, bisoprolol, esmolol and metoprolol; nadolol, propranolol and timolol are nonselective"],
			["PDE-5 inhibitors", "Contraindicated with nitrates because of hypotension; sildenafil also causes cyanopsia by inhibiting PDE-6 in the retina"],
			["Drugs that prolong the QT interval", "Methadone, class IA and III antiarrhythmics, macrolides, fluoroquinolones, antipsychotics, TCAs, ondansetron and azole antifungals; risk of torsades de pointes"],
			["Malignant hyperthermia", "Triggered by inhaled anesthetics and succinylcholine in patients with a ryanodine receptor mutation; antidote is dantrolene"],
			["Bioavailability", "The fraction of an administered dose reaching systemic circulation: 100% for an IV dose, but typically under 100% orally because of incomplete absorption and first-pass metabolism"],
			["Cytochrome P-450 inducers", "St John’s wort, phenytoin, phenobarbital, modafinil, nevirapine, rifampin, griseofulvin, carbamazepine and chronic alcohol overuse induce CYP enzymes and lower levels of substrates such as warfarin, oral contraceptives and anti-epileptics"],
			["Physostigmine", "Raises acetylcholine and crosses the blood-brain barrier because it is uncharged, making it the antidote for anticholinergic toxicity such as atropine overdose"]
		]
	},
	{
		title: "Microbiology",
		description: "Bacteriology, mycology, parasitology and virology, from the Section II microbiology chapter.",
		cards: [
			["Exotoxins versus endotoxins", "Exotoxins are secreted polypeptides, often plasmid- or phage-encoded, highly toxic, heat-labile (except staphylococcal enterotoxin) and make good toxoid vaccines; endotoxin is lipid A of gram-negative LPS, released on lysis, poorly antigenic and causes fever, shock and DIC"],
			["Protein A", "Staphylococcus aureus surface protein that binds the Fc region of IgG, preventing opsonization and phagocytosis"],
			["M protein", "Group A streptococcal surface protein that prevents phagocytosis and shares homology with cardiac myosin, which may underlie acute rheumatic fever"],
			["IgA protease", "Cleaves IgA to allow colonization of mucous membranes; secreted by Streptococcus pneumoniae, Haemophilus influenzae type b and Neisseria (SHiN)"],
			["Encapsulated bacteria and asplenia", "Capsules resist phagocytosis, so asplenic patients need vaccines against Neisseria meningitidis, Streptococcus pneumoniae and Haemophilus influenzae type b"],
			["Special culture media", "Haemophilus influenzae grows on chocolate agar with factors V (NAD+) and X (hematin); Neisseria species grow on Thayer-Martin agar, which inhibits gram-positive organisms"],
			["Superantigens", "Cross-link the T-cell receptor β region to MHC II outside the antigen-binding site, causing overwhelming cytokine release: staphylococcal toxic shock syndrome toxin-1 and streptococcal erythrogenic exotoxin A"],
			["Lysogenic phage-encoded toxins", "Group A streptococcal erythrogenic toxin, botulinum toxin, cholera toxin, diphtheria toxin and Shiga toxin (ABCD’S)"],
			["Primary syphilis", "Painless chancre with regional lymphadenopathy"],
			["Secondary syphilis", "Fever, diffuse lymphadenopathy, generalized rash and condylomata lata"],
			["Tertiary syphilis", "Gummas, tabes dorsalis, general paresis, aortitis and Argyll Robertson pupil"],
			["Giardia lamblia", "Cysts in water cause bloating and foul-smelling, nonbloody, fatty diarrhea; diagnosis is by multinucleated trophozoites or cysts in stool"],
			["Plasmodium malariae", "Causes a 72-hour quartan fever; transmitted by the Anopheles mosquito"],
			["Plasmodium vivax and ovale", "Cause a 48-hour tertian fever with liver hypnozoites, which are treated with primaquine; transmitted by the Anopheles mosquito"],
			["Plasmodium falciparum", "Causes severe irregular fever with cerebral malaria; transmitted by the Anopheles mosquito"],
			["Prion disease", "PrPc converts to protease-resistant β-pleated PrPsc, which resists standard sterilizing procedures including autoclaving; causes spongiform encephalopathy with dementia, ataxia and startle myoclonus (Creutzfeldt-Jakob disease)"],
			["Opportunistic infections at CD4+ <200/mm3", "Histoplasma, HIV dementia and nephropathy, JC virus progressive multifocal leukoencephalopathy, HHV-8 Kaposi sarcoma, Pneumocystis jirovecii pneumonia and Bartonella bacillary angiomatosis"],
			["HSV-1 versus HSV-2", "HSV-1 spreads by respiratory secretions and saliva, causes gingivostomatitis, cold sores and temporal lobe encephalitis, and latently infects trigeminal ganglia; HSV-2 spreads sexually or perinatally, causes genital and neonatal herpes, and latently infects sacral ganglia"],
			["Antigenic shift versus drift", "Shift is reassortment of segmented influenza genomes, producing major pandemics; drift is random mutation in hemagglutinin or neuraminidase genes, producing seasonal epidemics"],
			["Cryptococcus neoformans", "Encapsulated yeast that stains with India ink, with mucicarmine staining the thick polysaccharide capsule red; urease positive"],
			["Candida albicans", "Oral thrush is a scrapable white plaque with pseudohyphae on microscopy, appearing at CD4+ counts below 500/mm3"],
			["Sterilization", "Autoclaving kills Bacillus and Clostridium spores; prions resist standard autoclaving and other standard sterilizing procedures"],
			["Antibiotic resistance mechanisms", "Enzymatic inactivation such as penicillinase cleaving penicillins, drug modification as with aminoglycosides and chloramphenicol, and altered ribosomal or other drug targets"]
		],
		retired: ["Stages of syphilis", "Plasmodium species"]
	},
	{
		title: "Immunology",
		description: "Lymphoid organs, antibodies, complement, hypersensitivity and immunodeficiency, from the Section II immunology chapter.",
		cards: [
			["Splenic dysfunction and encapsulated organisms", "Loss of splenic IgM and C3b opsonization raises susceptibility to encapsulated organisms, most often pneumococci, meningococci and Haemophilus influenzae type b; patients should be vaccinated against them"],
			["MHC I versus MHC II", "MHC I (HLA-A, -B, -C) is on all nucleated cells and presents endogenous antigen to CD8+ T cells; MHC II (HLA-DP, -DQ, -DR) is on APCs and presents exogenous antigen to CD4+ T cells"],
			["Natural killer cells", "Innate lymphoid cells that kill virally infected and tumor cells with perforin and granzymes, especially when MHC I is absent; CD16 mediates antibody-dependent cellular cytotoxicity and they secrete IFN-γ"],
			["Positive versus negative selection", "Positive selection in the thymic cortex keeps T cells that recognize self-peptide–MHC; negative selection in the medulla deletes those that bind self too strongly, driven by AIRE"],
			["IgG versus IgM", "IgG is the main antibody of the secondary response, the most abundant serum isotype, fixes complement, and is the only isotype that crosses the placenta; IgM is the first antibody produced, a pentamer with J chain, and fixes complement"],
			["IgA", "Dimer with J chain in secretions, transported across epithelium by transcytosis with a secretory component; does not fix complement and is the most produced antibody"],
			["IgE", "Binds mast cells and basophils; allergen cross-linking triggers immediate type I hypersensitivity with histamine release, and it contributes to parasite immunity by activating eosinophils"],
			["Complement effector functions", "C3b opsonizes; C3a, C4a and C5a cause anaphylaxis; C5a is chemotactic for neutrophils; C5b-9 forms the membrane attack complex that lyses gram-negative bacteria"],
			["C1 inhibitor deficiency", "Hereditary angioedema from unregulated kallikrein activity and bradykinin excess, with low C4; ACE inhibitors are contraindicated, and ecallantide or icatibant are treatments"],
			["Paroxysmal nocturnal hemoglobinuria", "An acquired PIGA mutation loses GPI anchors, so CD55 and CD59 are absent and complement causes intravascular hemolysis; triad of hemolytic anemia, pancytopenia and atypical venous thrombosis"],
			["Type I hypersensitivity", "IgE cross-links on presensitized mast cells, releasing histamine, tryptase and leukotrienes within minutes; a late phase hours later recruits eosinophils. Examples: anaphylaxis, allergic asthma"],
			["Type II hypersensitivity", "IgG or IgM binds cell-surface antigens or matrix, causing complement- and Fc-mediated destruction, inflammation, or receptor dysfunction (Goodpasture, myasthenia gravis, Graves disease, autoimmune hemolytic anemia)"],
			["Type III hypersensitivity", "Antigen–antibody complexes (mostly IgG) activate complement and attract neutrophils, whose enzymes damage endothelium (SLE, poststreptococcal glomerulonephritis, serum sickness)"],
			["Type IV hypersensitivity", "T-cell mediated and antibody-independent: CD8+ cytotoxicity and CD4+ cytokine-driven inflammation developing over hours to days (contact dermatitis, PPD, graft-versus-host disease)"],
			["X-linked (Bruton) agammaglobulinemia", "BTK mutation blocks B-cell maturation: recurrent bacterial and enteroviral infections after 6 months, absent B cells and all immunoglobulin classes, and no germinal centers; live vaccines are contraindicated"],
			["DiGeorge syndrome", "22q11 deletion with failure of the third and fourth pharyngeal pouches: thymic aplasia with T-cell deficiency, hypocalcemia from parathyroid aplasia, and conotruncal cardiac defects (CATCH-22)"],
			["Severe combined immunodeficiency", "Most commonly an X-linked IL-2 receptor gamma chain defect, with ADA deficiency and RAG mutations as other causes: recurrent viral, bacterial, fungal and protozoal infections, and low TRECs on newborn screening"],
			["Chronic granulomatous disease", "NADPH oxidase defect impairs the respiratory burst, raising susceptibility to catalase-positive organisms (Staphylococcus aureus, Aspergillus); confirmed by an abnormal dihydrorhodamine test"],
			["Hyperacute transplant rejection", "Caused by pre-existing antibodies, within minutes"],
			["Acute transplant rejection", "T-cell mediated, over weeks to months"],
			["Chronic transplant rejection", "CD4+ T cells respond to donor peptides over months to years, with arteriosclerosis and fibrosis"],
			["Calcineurin inhibitors", "Cyclosporine binds cyclophilin and tacrolimus binds FKBP, both blocking IL-2 transcription; both are nephrotoxic, with gingival hyperplasia and hirsutism from cyclosporine and more diabetes from tacrolimus"],
			["IL-10", "Attenuates the inflammatory response by decreasing MHC class II and Th1 cytokines and inhibiting activated macrophages and dendritic cells; also secreted by regulatory T cells"],
			["IL-13", "Promotes IgE production by B cells and induces alternative macrophage activation"],
			["TNF-α", "Activates endothelium, recruits white cells, causes vascular leak and cachexia in malignancy, and maintains granulomas in TB; with IL-1 and IL-6 it mediates fever and sepsis"],
			["IL-8", "Major chemotactic factor for neutrophils"],
			["NK cell killing", "NK cells kill via inhibitory signals lost from MHC I on the target cell and by antibody-dependent cell-mediated cytotoxicity, where CD16 binds the Fc of bound IgG"],
			["Testing for type I hypersensitivity", "Skin testing or blood ELISA for allergen-specific IgE, as in anaphylaxis to food, drugs or bee stings and in allergic asthma"]
		],
		retired: ["Transplant rejection"]
	},
	{
		title: "Pathology",
		description: "Cell injury, inflammation, neoplasia and aging, from the Section II pathology chapter.",
		cards: [
			["Reversible versus irreversible cell injury", "Reversible injury begins with ATP depletion and cellular swelling, the earliest morphologic change; irreversible injury adds plasma membrane breakdown with enzyme leak and Ca2+ influx, mitochondrial damage and lysosomal rupture"],
			["Coagulative necrosis", "Seen in ischemia, with preserved cell outlines"],
			["Liquefactive necrosis", "Seen in bacterial abscess and CNS infarct"],
			["Caseous necrosis", "Seen in TB and fungi"],
			["Fat necrosis", "Seen in pancreatitis"],
			["Fibrinoid necrosis", "Seen in vasculitis"],
			["Gangrenous necrosis", "Seen in an ischemic extremity"],
			["Apoptosis pathways", "Intrinsic: Bax/Bak release cytochrome c, restrained by Bcl-2. Extrinsic: Fas–FasL or TNF. Perforin/granzyme B from cytotoxic cells. Caspases execute, and DNA laddering appears in 180-bp multiples"],
			["Metaplasia", "Reprogramming of stem cells to a cell type that tolerates a new stress: Barrett esophagus (squamous to intestinal columnar with acid reflux) and squamous metaplasia of airway epithelium with smoking"],
			["Dysplasia versus carcinoma in situ", "Dysplasia is disordered growth with pleomorphism and loss of orientation, and is often reversible; carcinoma in situ is severe dysplasia involving the full epithelial thickness without crossing the basement membrane"],
			["Tumor suppressor genes", "Both alleles must be lost: APC (colorectal cancer, FAP), BRCA1/2 (breast, ovarian), CDKN2A (melanoma), RB1 (retinoblastoma), TP53 (most cancers, Li-Fraumeni), VHL (renal cell carcinoma) and WT1 (Wilms tumor)"],
			["Oncogenes", "One allele is enough: KRAS (pancreatic, colorectal, lung), HER2 (breast, gastric), BCR-ABL (CML, ALL), MYC (Burkitt lymphoma) and BCL-2 (follicular lymphoma)"],
			["Tumor grade versus stage", "Grade is differentiation and mitotic activity; stage is invasion and spread, scored by TNM (importance M > N > T), and carries more prognostic weight"],
			["Cancer linked to aflatoxin", "Hepatocellular carcinoma"],
			["Cancers linked to asbestos", "Bronchogenic carcinoma and mesothelioma"],
			["Cancer linked to vinyl chloride", "Hepatic angiosarcoma"],
			["Cancer linked to aromatic amines", "Bladder transitional cell carcinoma"],
			["Cancer linked to radon", "Lung cancer"],
			["AFP as a tumor marker", "Hepatocellular and yolk sac tumors"],
			["hCG as a tumor marker", "Gestational trophoblastic disease"],
			["CA-125 as a tumor marker", "Ovarian cancer"],
			["CA 19-9 as a tumor marker", "Pancreatic cancer"],
			["CEA as a tumor marker", "Colorectal cancer"],
			["Calcitonin as a tumor marker", "Medullary thyroid carcinoma"],
			["PSA as a tumor marker", "Prostate cancer"],
			["Paraneoplastic syndromes", "SIADH and ACTH with small cell lung cancer; PTHrP hypercalcemia with squamous cell lung, head and neck cancers; Trousseau thrombophlebitis with pancreatic adenocarcinoma; Lambert-Eaton with small cell lung cancer"],
			["Amyloidosis", "β-pleated fibrils stain with Congo red and show apple-green birefringence under polarized light; AL comes from light chains in plasma cell dyscrasias, AA from serum amyloid A in chronic inflammation"],
			["Cardinal signs of inflammation", "Rubor and calor from vasodilation (histamine, prostaglandins, bradykinin, NO); tumor from increased permeability (leukotrienes, histamine, serotonin); dolor from nerve sensitization (bradykinin, PGE2); functio laesa"],
			["Leukocyte extravasation", "Margination and rolling (selectins, Sialyl LewisX), adhesion (ICAM-1 with CD11/18 integrins), diapedesis (PECAM-1), then chemotactic migration (C5a, IL-8, LTB4)"],
			["Granulomatous inflammation", "Epithelioid macrophages with giant cells and lymphocytes; caseating in TB and fungi, noncaseating in sarcoidosis and Crohn disease. Anti-TNF therapy can break down granulomas, so test for latent TB first"],
			["Wound healing", "Inflammatory phase to day 3, proliferative phase with granulation tissue and type III collagen, remodeling with type I collagen; vitamin C, copper and zinc deficiencies delay healing"],
			["Acute-phase reactants", "IL-6 drives hepatic production of CRP, ferritin, fibrinogen, haptoglobin, hepcidin and serum amyloid A, while albumin and transferrin fall; fibrinogen raises the ESR"],
			["Lipofuscin and aging", "Lipofuscin is a yellow-brown wear-and-tear pigment of lipid peroxidation; normal aging also brings thymic involution with fewer naive T cells, lower GFR and presbycusis"],
			["Psammoma bodies", "Concentrically laminated calcified spherules in papillary thyroid carcinoma, papillary renal carcinoma, meningioma, somatostatinoma, mesothelioma and ovarian serous papillary cystadenocarcinoma"],
			["Free radical injury", "Free radicals damage membranes by lipid peroxidation, modify proteins and break DNA; sources include radiation, phase I drug metabolism, redox reactions, nitric oxide, transition metals via the Fenton reaction and the white cell oxidative burst, and defenses include catalase, superoxide dismutase, glutathione peroxidase and vitamins A, C and E"],
			["Red versus pale infarct", "Red infarcts occur with venous occlusion, in tissues with multiple blood supplies (liver, lung, intestine, testes) and after reperfusion; pale infarcts occur in solid organs with a single end-arterial supply such as heart and kidney"]
		],
		retired: [
			"Types of necrosis",
			"Selected carcinogens",
			"Serum tumor markers"
		]
	},
	{
		title: "Public health sciences",
		description: "Epidemiology, biostatistics, ethics and patient safety, from the Section II public health chapter.",
		cards: [
			["Case-control study", "Compares prior exposure in people with disease to people without it, retrospectively; the measure is the odds ratio"],
			["Cohort study", "Compares disease incidence in an exposed group with an unexposed group, prospectively or retrospectively; the measure is relative risk"],
			["Sensitivity", "TP / (TP + FN): the proportion of people with disease who test positive; a highly sensitive test that is negative rules out disease"],
			["Specificity", "TN / (TN + FP): the proportion of people without disease who test negative; a highly specific test that is positive rules in disease"],
			["PPV and prevalence", "PPV = TP / (TP + FP). It rises directly with prevalence while NPV falls; sensitivity and specificity are fixed properties of the test"],
			["Number needed to treat", "1 / absolute risk reduction; a lower NNT means a better treatment"],
			["Type I versus type II error", "Type I (alpha): concluding an effect exists when none does, a false positive. Type II (beta): failing to detect a real effect, a false negative; power = 1 - beta"],
			["Confounding versus effect modification", "Confounding: a third factor related to exposure and outcome distorts the association, which disappears after stratification. Effect modification: the association genuinely differs between subgroups and persists after stratification"],
			["Lead-time bias", "Earlier detection looks like longer survival although the disease course is unchanged; reduce it by measuring back-end survival"],
			["Length-time bias", "Screening preferentially detects slowly progressive disease; a randomized trial of screening versus no screening reduces it"],
			["Core ethical principles", "Autonomy, beneficence, nonmaleficence and justice"],
			["Capacity versus competency", "Capacity is determined by a physician for a specific decision; competency is a legal determination made by a judge"],
			["Informed consent", "Requires disclosure, understanding, capacity and voluntariness. Exceptions: waiver, legal incompetence, therapeutic privilege and emergency"],
			["Surrogate decision-makers", "Priority is spouse, then adult children, then parents, then adult siblings, then other relatives"],
			["SPIKES for breaking bad news", "Setting, Perception, Invitation, Knowledge, Emotions, Strategy"],
			["Never event versus sentinel event", "A never event is identifiable, serious and usually preventable; a sentinel event is a never event that causes death, permanent harm or severe temporary harm"],
			["Root cause analysis versus failure mode and effects analysis", "Root cause analysis is retrospective, after an event; failure mode and effects analysis is prospective, before a process is implemented"],
			["Positive and negative predictive value", "PPV = TP/(TP + FP) and NPV = TN/(TN + FN); test efficiency = (TP + TN)/(TP + FN + FP + TN)"]
		],
		retired: [
			"Case-control studies",
			"Cohort studies",
			"Sensitivity and specificity versus predictive values"
		]
	},
	{
		title: "Lab values — blood and serum",
		description: "Serum chemistries and arterial blood gases from the study guide’s lab-values table, one card per test, in conventional and SI units.",
		cards: [
			["Normal serum ALT (GPT at 30 °C)", "10–40 U/L"],
			["Normal serum alkaline phosphatase", "25–100 U/L"],
			["Normal serum amylase", "25–125 U/L"],
			["Normal serum AST (GOT at 30 °C)", "12–38 U/L"],
			["Normal serum bilirubin, total // direct", "0.1–1.0 mg/dL total // 0.0–0.3 mg/dL direct (2–17 // 0–5 μmol/L)"],
			["Normal total serum calcium", "8.4–10.2 mg/dL (2.1–2.6 mmol/L)"],
			["Normal total serum cholesterol", "Recommended < 200 mg/dL (< 5.2 mmol/L)"],
			["Normal serum creatinine", "0.6–1.2 mg/dL (53–106 μmol/L)"],
			["Normal serum sodium (Na+)", "136–146 mEq/L (136–146 mmol/L)"],
			["Normal serum chloride (Cl-)", "95–105 mEq/L (95–105 mmol/L)"],
			["Normal serum potassium (K+)", "3.5–5.0 mEq/L (3.5–5.0 mmol/L)"],
			["Normal serum bicarbonate (HCO3-)", "22–28 mEq/L (22–28 mmol/L)"],
			["Normal serum magnesium (Mg2+)", "1.5–2 mEq/L (0.75–1.0 mmol/L)"],
			["Normal arterial PO2 on room air", "75–105 mm Hg (10.0–14.0 kPa)"],
			["Normal arterial PCO2 on room air", "33–45 mm Hg (4.4–5.9 kPa)"],
			["Normal arterial pH", "7.35–7.45 ([H+] 36–44 nmol/L)"],
			["Normal fasting serum glucose", "70–100 mg/dL (3.8–6.1 mmol/L)"],
			["Normal growth hormone on arginine stimulation", "Fasting < 5 ng/mL; provocative > 7 ng/mL (< 5 and > 7 μg/L)"],
			["Normal serum osmolality", "275–295 mOsmol/kg H2O"],
			["Normal serum inorganic phosphorus", "3.0–4.5 mg/dL (1.0–1.5 mmol/L)"],
			["Normal serum prolactin (hPRL)", "Male < 17 ng/mL; female < 25 ng/mL (< 17 and < 25 μg/L)"],
			["Normal total serum protein (recumbent)", "6.0–7.8 g/dL (60–78 g/L)"],
			["Normal serum albumin", "3.5–5.5 g/dL (35–55 g/L)"],
			["Normal serum globulins", "2.3–3.5 g/dL (23–35 g/L)"],
			["Normal TSH, serum or plasma", "0.4–4.0 μU/mL (0.4–4.0 mIU/L)"],
			["Normal serum BUN", "7–22 mg/dL (2.5–8.0 mmol/L)"],
			["Normal serum uric acid", "3.0–8.2 mg/dL (0.18–0.48 mmol/L)"]
		]
	},
	{
		title: "Lab values — hematologic",
		description: "Cell counts, red cell indices, coagulation times and the ESR from the study guide’s hematologic table, in conventional and SI units.",
		cards: [
			["Normal erythrocyte count", "Male 4.3–5.9 million/mm3; female 3.5–5.5 million/mm3 (x 10^12/L)"],
			["Normal erythrocyte sedimentation rate (Westergren)", "Male 0–15 mm/hr; female 0–20 mm/hr"],
			["Normal hematocrit", "Male 41–53%; female 36–46% (0.41–0.53; 0.36–0.46)"],
			["Normal blood hemoglobin", "Male 13.5–17.5 g/dL; female 12.0–16.0 g/dL (135–175; 120–160 g/L)"],
			["Normal plasma hemoglobin", "< 4 mg/dL (< 0.62 μmol/L)"],
			["Normal leukocyte count", "4,500–11,000/mm3 (4.5–11.0 x 10^9/L)"],
			["Normal segmented neutrophils", "54–62% (0.54–0.62)"],
			["Normal band forms", "3–5% (0.03–0.05)"],
			["Normal eosinophils", "1–3% (0.01–0.03)"],
			["Normal basophils", "0–0.75% (0–0.0075)"],
			["Normal lymphocytes", "25–33% (0.25–0.33)"],
			["Normal monocytes", "3–7% (0.03–0.07)"],
			["Normal mean corpuscular hemoglobin (MCH)", "25–35 pg/cell (0.39–0.54 fmol/cell)"],
			["Normal mean corpuscular hemoglobin concentration (MCHC)", "31–36% Hb/cell (4.8–5.6 mmol Hb/L)"],
			["Normal mean corpuscular volume (MCV)", "80–100 μm3 (80–100 fL)"],
			["Normal activated partial thromboplastin time (aPTT)", "25–40 sec"],
			["Normal platelet count", "150,000–400,000/mm3 (150–400 x 10^9/L)"],
			["Normal prothrombin time (PT)", "11–15 sec"],
			["Normal reticulocyte count", "0.5–1.5% of RBCs (0.005–0.015)"]
		]
	},
	{
		title: "Lab values — CSF, urine and other",
		description: "Cerebrospinal fluid, urine and body mass index reference values from the study guide’s tables, in conventional and SI units.",
		cards: [
			["Normal CSF cell count", "0–5/mm3 (0–5 x 10^6/L)"],
			["Normal CSF glucose", "40–70 mg/dL (2.2–3.9 mmol/L)"],
			["Normal CSF total protein", "< 40 mg/dL (< 0.40 g/L)"],
			["Normal urine creatinine clearance", "Male 97–137 mL/min; female 88–128 mL/min"],
			["Normal urine osmolality", "50–1200 mOsmol/kg H2O"],
			["Normal 24-hour urine total protein", "< 150 mg/24 hr (< 0.15 g/24 hr)"],
			["Normal adult body mass index", "19–25 kg/m2"]
		]
	},
	{
		title: "Cardiovascular",
		description: "Embryology, anatomy, physiology, pathology and pharmacology of the heart and vessels, from the Section III cardiovascular chapter.",
		cards: [
			["Fetal structures and their postnatal remnants", "Ductus arteriosus → ligamentum arteriosum; ductus venosus → ligamentum venosum; foramen ovale → fossa ovalis; umbilical vein → ligamentum teres hepatis; umbilical arteries → medial umbilical ligaments; allantois → urachus (median umbilical ligament)"],
			["Right-to-left congenital shunts (the 5 T’s)", "Truncus arteriosus (1 vessel), transposition of the great arteries (2 switched vessels), tricuspid atresia (3 = Tri), tetralogy of Fallot (4 = Tetra) and total anomalous pulmonary venous return; they cause early cyanosis and usually need urgent surgery and/or prostaglandins to keep the PDA open"],
			["Tetralogy of Fallot", "Pulmonary stenosis, right ventricular hypertrophy, ventricular septal defect and an overriding aorta (PROVe); squatting raises SVR and reduces the right-to-left shunt, and tet spells are triggered by crying, fever and exercise. Associated with 22q11 syndromes"],
			["Most common congenital cardiac anomaly", "Ventricular septal defect, usually in the membranous septum; smaller defects may self-resolve, while larger untreated ones cause Eisenmenger syndrome"],
			["Wide, fixed split S2", "Atrial septal defect, most often ostium secundum; O2 saturation rises in the RA, RV and pulmonary artery, and paradoxical emboli can occur"],
			["Continuous machine-like murmur at the left infraclavicular area", "Patent ductus arteriosus, often from congenital rubella or prematurity; indomethacin, ibuprofen or acetaminophen close it, while prostaglandins E1 and E2 keep it open"],
			["Coarctation of the aorta", "Juxtaductal narrowing associated with bicuspid aortic valve and Turner syndrome: upper-extremity hypertension, brachiofemoral delay, rib notching from collaterals, and risk of cerebral hemorrhage from berry aneurysms"],
			["Aortic stenosis murmur", "Crescendo-decrescendo systolic ejection murmur, loudest at the base and radiating to the carotids, with a soft S2 and pulsus parvus et tardus; symptoms are syncope, angina and dyspnea on exertion (SAD)"],
			["Mitral stenosis", "Opening snap followed by a delayed rumbling mid-to-late diastolic murmur, usually a late sequel of rheumatic fever; a shorter S2–OS interval means more severe stenosis"],
			["Aortic regurgitation", "Early diastolic, decrescendo, high-pitched blowing murmur at the base or left sternal border, with wide pulse pressure, pistol-shot femoral pulse and head bobbing; causes include bicuspid valve, endocarditis, aortic root dilation and rheumatic fever (BEAR)"],
			["Murmurs that change with preload", "Standing and Valsalva reduce LV volume and increase hypertrophic cardiomyopathy and the MVP click (which comes earlier); passive leg raise increases most murmurs but decreases HCM and delays the MVP click"],
			["S3 and S4 heart sounds", "S3 is early diastolic rapid filling, best at the apex in left lateral decubitus, with raised filling pressures (MR, AR, HF, thyrotoxicosis) though normal in children, athletes and pregnancy; S4 is the late diastolic atrial kick into a stiff, noncompliant ventricle such as hypertrophy"],
			["Ejection fraction", "EF = SV/EDV = (EDV − ESV)/EDV, normally 50%–70%; it indexes contractility, falling in systolic HF and usually normal in diastolic HF"],
			["Preload and afterload drugs", "Nitrates dilate veins and reduce preload; hydralazine reduces afterload; ACE inhibitors and ARBs reduce both"],
			["Hypovolemic shock", "Cold and clammy skin, low CVP and PCWP, low CO"],
			["Cardiogenic shock", "High CVP and PCWP, low CO"],
			["Obstructive shock", "High CVP, low PCWP, low CO"],
			["Distributive shock", "Warm and dry skin, low SVR with high CO, as in early sepsis and anaphylaxis"],
			["Cardiac tamponade", "Beck triad (hypotension, distended neck veins, distant heart sounds), pulsus paradoxus, low-voltage QRS or electrical alternans, and an absent y descent on JVP; diastolic pressures equalize across all four chambers"],
			["Atherosclerosis", "Cholesterol plaque in the tunica intima of elastic and large/medium muscular arteries; most common in abdominal aorta > coronary > popliteal > carotid > circle of Willis, and statins reduce LDL, plaque progression and rupture risk"],
			["Acute coronary syndrome management", "Unstable angina/NSTEMI: anticoagulation, aspirin plus an ADP receptor inhibitor, β-blocker, ACE inhibitor and statin, with nitroglycerin ± morphine for symptoms. STEMI adds reperfusion, with PCI preferred over fibrinolysis; a right ventricular infarct needs preload, so avoid nitroglycerin"],
			["Hypertrophic cardiomyopathy", "60%–70% are familial and autosomal dominant from sarcomeric mutations (β-myosin heavy chain, myosin-binding protein C), causing exertional syncope and sudden death in young athletes; S4, systolic murmur ± MR, and drugs that lower preload such as diuretics and vasodilators are avoided"],
			["Rheumatic fever", "Nonsuppurative consequence of pharyngeal group A streptococcal infection; rheumatic heart disease affects mitral > aortic >> tricuspid, with early regurgitation and late stenosis, Aschoff bodies, Anitschkow cells and raised ASO and anti-DNase B titers"],
			["Acute versus subacute infective endocarditis", "Acute: Staphylococcus aureus, large destructive vegetations on previously normal valves, rapid onset. Subacute: viridans streptococci, smaller vegetations on abnormal or diseased valves, gradual onset, often after dental procedures"],
			["Nitrates", "Release NO, raising cGMP and relaxing vascular smooth muscle, with veins dilated more than arteries so preload falls; used in angina, ACS and pulmonary edema, with reflex tachycardia, methemoglobinemia, hypotension, flushing and headache as adverse effects"],
			["Amiodarone toxicity", "Pulmonary fibrosis, hepatotoxicity, hypothyroidism or hyperthyroidism (40% iodine by weight), corneal deposits and blue-gray skin discoloration; it prolongs action potential duration, ERP and QT interval"],
			["Atrial fibrillation", "Irregularly irregular rhythm with no discrete P waves, usually from automatic foci near the pulmonary vein ostia; risk factors are hypertension, coronary disease, advanced age and atrial dilation, and stasis predisposes to thromboembolism"],
			["Wolff-Parkinson-White syndrome", "Most common ventricular preexcitation syndrome: an accessory bundle of Kent bypasses the AV node, partially depolarizing the ventricles early to give a delta wave, wide QRS and short PR interval"],
			["Aortic aneurysm", "Localized pathologic dilation of the aorta; thoracic aneurysms involve cystic medial degeneration and risk factors include hypertension, bicuspid aortic valve and Marfan syndrome, while abdominal or back pain suggests leaking, dissection or imminent rupture"],
			["Pericarditis pain", "The pericardium is innervated by the phrenic nerve, so inflammation can refer pain to the neck, arms and one or both shoulders, often the left"],
			["Starling equation", "Net filtration = (capillary pressure - interstitial pressure) - (oncotic pressure - interstitial oncotic pressure)"],
			["Cardiac output and the Fick principle", "CO = heart rate x stroke volume; CO = oxygen consumption / arteriovenous oxygen difference"],
			["Frank-Starling relationship", "Increasing preload (ventricular filling) increases stroke volume up to a point"]
		],
		retired: ["Shock types by skin and hemodynamics"]
	},
	{
		title: "Endocrine",
		description: "Embryology, anatomy, physiology, pathology and pharmacology of the endocrine glands, from the Section III endocrine chapter.",
		cards: [
			["Thyroglossal duct cyst", "Anterior midline neck mass that moves with swallowing or tongue protrusion, from a persistent thyroglossal duct; the foramen cecum is its normal remnant, and the tongue (lingual thyroid) is the most common ectopic thyroid site"],
			["Anterior versus posterior pituitary", "Anterior (adenohypophysis) comes from oral ectoderm (Rathke pouch) and secretes FSH, LH, ACTH, TSH, prolactin and GH; posterior (neurohypophysis) is neuroectoderm and only stores and releases ADH and oxytocin made in the hypothalamus"],
			["Adrenal cortex zones", "GFR = salt, sugar, sex: glomerulosa makes aldosterone (angiotensin II), fasciculata cortisol (ACTH), reticularis androgens (ACTH); the medulla is neural crest chromaffin cells making epinephrine and norepinephrine"],
			["Hypothyroidism versus hyperthyroidism", "Hypo: cold intolerance, weight gain, dry cool skin, coarse hair, myxedema, constipation and bradycardia. Hyper: heat intolerance, weight loss, warm moist skin, fine hair, onycholysis, hyperdefecation and tachycardia"],
			["Hashimoto thyroiditis", "Most common cause of hypothyroidism in iodine-sufficient regions; moderately enlarged nontender gland, anti-TPO and antithyroglobulin antibodies, Hürthle cells with lymphoid germinal centers, HLA-DR3 association and higher risk of primary thyroid lymphoma"],
			["Graves disease findings", "TSI stimulates follicular cells: hyperthyroidism with exophthalmos and periorbital edema, lid lag and retraction, pretibial myxedema and onycholysis"],
			["Thyroid storm", "Untreated hyperthyroidism worsened by acute stress, with agitation, delirium, fever, diarrhea, coma and tachyarrhythmia; treat with the 4 P’s — propranolol, propylthiouracil, prednisolone and potassium iodide (Wolff-Chaikoff effect)"],
			["Papillary thyroid carcinoma", "Most common thyroid cancer: Orphan Annie nuclei with clearing, nuclear grooves and psammoma bodies; linked to RET/PTC rearrangements, BRAF mutations and childhood irradiation; spreads to lymph nodes but has a good prognosis"],
			["Follicular thyroid carcinoma", "Invades the tumor capsule and vasculature (unlike a follicular adenoma), spreads hematogenously, and is associated with RAS mutation and PAX8-PPAR-γ translocations; FNA cannot reliably distinguish it from adenoma"],
			["Medullary thyroid carcinoma", "From parafollicular C cells, secreting calcitonin with sheets of polygonal cells in an amyloid stroma that stains with Congo red; associated with MEN 2A and 2B (RET mutations)"],
			["Anaplastic thyroid carcinoma", "Older patients with a rapidly enlarging neck mass causing dyspnea, dysphagia and hoarseness; pleomorphic cells with frequent mitoses, often dedifferentiated from papillary or follicular cancer, and very poor prognosis"],
			["Primary hyperparathyroidism", "Usually adenoma or hyperplasia: hypercalcemia with hypophosphatemia, high PTH and high urinary cAMP; stones, bones, groans and psychiatric overtones, with osteitis fibrosa cystica and brown tumors"],
			["Diagnosing Cushing syndrome", "Screen with high 24-hour urine free cortisol, late-night salivary cortisol or failure to suppress on low-dose overnight dexamethasone; suppressed ACTH means an adrenal source, while high-dose dexamethasone suppresses Cushing disease but not ectopic ACTH"],
			["Addison disease", "Chronic primary adrenal insufficiency, usually autoimmune adrenalitis in high-income countries or TB in low-income countries: low cortisol with high ACTH and MSH causes hyperpigmentation, and aldosterone loss adds hyperkalemia; secondary and tertiary forms have neither"],
			["Primary hyperaldosteronism", "Bilateral adrenal hyperplasia or an adenoma (Conn syndrome): high aldosterone with low renin causes treatment-resistant hypertension"],
			["Pheochromocytoma", "Most common adrenal medulla tumor in adults, from chromaffin cells; rule of 10’s, episodic spells of hypertension, and α-blockade (phenoxybenzamine) must precede β-blockade to avoid hypertensive crisis"],
			["MEN 1", "Pituitary, pancreatic and parathyroid tumors (3 P’s)"],
			["MEN 2A", "Parathyroid hyperplasia, medullary thyroid carcinoma and pheochromocytoma"],
			["MEN 2B", "Medullary thyroid carcinoma, pheochromocytoma and mucosal neuromas with marfanoid habitus"],
			["SIADH", "Euvolemic hyponatremia from excess ADH: concentrated urine with low serum osmolality; causes include CNS disease, ectopic ADH from small cell lung cancer, lung disease and drugs, and fluid restriction is first-line treatment"],
			["Diabetes insipidus", "Large volumes of dilute urine (specific gravity <1.006, osmolality usually <300 mOsm/kg): central from low ADH, nephrogenic from ADH resistance, or primary polydipsia from excessive water intake"],
			["Diagnosing diabetes mellitus", "HbA1c ≥6.5%, fasting plasma glucose ≥126 mg/dL after more than 8 hours, 2-hour plasma glucose ≥200 mg/dL on a 75-g oral glucose tolerance test, or random glucose ≥200 mg/dL with hyperglycemic symptoms"],
			["DKA versus hyperosmolar hyperglycemic state", "DKA: insulin deficiency with ketones (β-hydroxybutyrate > acetoacetate), Kussmaul respirations, abdominal pain and delirium, typically type 1. HHS: profound hyperglycemia with insulin present and ketones absent, usually older type 2 patients"],
			["Acromegaly", "Excess GH in adults from a pituitary adenoma: large furrowed tongue, frontal bossing, coarsening features, diaphoresis, hypertension and impaired glucose tolerance; diagnose with high IGF-1 and failure to suppress GH on oral glucose tolerance testing"],
			["21-hydroxylase deficiency", "Most common congenital adrenal hyperplasia: low cortisol and aldosterone with high renin, high 17-hydroxyprogesterone and excess androgens; presents in infancy with salt wasting or childhood with precocious puberty, and XX patients are virilized"],
			["Type 2 diabetes first-line drug", "Metformin improves insulin sensitivity and is first line; it causes GI upset and bloating and is not recommended in renal insufficiency"],
			["Thionamides", "Propylthiouracil and methimazole block thyroid peroxidase; PTU also blocks 5′-deiodinase and is used in the first trimester, methimazole in the second and third; adverse effects include rash, agranulocytosis, aplastic anemia and hepatotoxicity"],
			["Insulin preparations by duration", "Rapid acting with no lag: lispro, aspart, glulisine. Short acting: regular. Intermediate: NPH. Long acting: detemir, glargine. Very long acting: degludec"],
			["Regular insulin indications", "Preferred intravenously for diabetic ketoacidosis, for hyperkalemia alongside glucose to prevent hypoglycemia, and for stress hyperglycemia"],
			["Nerve at risk during thyroidectomy", "Recurrent laryngeal nerve: hoarseness from vocal cord paralysis; the external branch of the superior laryngeal nerve affects pitch"],
			["Embryologic origin of the adrenal medulla", "Neural crest cells (chromaffin cells); the adrenal cortex derives from mesoderm"],
			["Third pharyngeal pouch derivatives", "Inferior parathyroid glands and thymus"],
			["Fourth pharyngeal pouch derivatives", "Superior parathyroid glands and the ultimobranchial body, which gives parafollicular C cells"]
		],
		retired: ["MEN syndromes"]
	},
	{
		title: "Gastrointestinal",
		description: "Embryology, anatomy, physiology, pathology and pharmacology of the gut, liver and pancreas, from the Section III gastrointestinal chapter.",
		cards: [
			["Tongue innervation by pharyngeal arch", "Anterior two-thirds from arches 1 and 2: general sensation CN V3, taste CN VII. Posterior third from arches 3 and 4: sensation and taste mainly CN IX, extreme posterior CN X. Motor is CN XII except palatoglossus (CN X)"],
			["Blood supply and rotation of the gut", "Foregut (to the ampulla of Vater) is the celiac trunk, midgut (to the proximal two-thirds of the transverse colon) the SMA, hindgut the IMA; the midgut herniates in week 6 and returns in week 10, rotating 270° counterclockwise around the SMA"],
			["Gastroschisis versus omphalocele", "Gastroschisis: paraumbilical, right-sided, bowel not covered by peritoneum or amnion, no chromosomal association and good prognosis. Omphalocele: midline, covered by peritoneum and amnion, associated with trisomies 13 and 18 and Beckwith-Wiedemann syndrome"],
			["Esophageal atresia with tracheoesophageal fistula", "Most common form (85%): polyhydramnios, drooling, choking and vomiting with the first feed, a prominent gastric bubble on chest x-ray and failure to pass a nasogastric tube; associated with VACTERL, and pure atresia shows a gasless abdomen"],
			["Meckel diverticulum", "Rule of 2’s: twice as likely in males, 2 inches long, 2 feet from the ileocecal valve, 2% of people, usually in the first 2 years; a true diverticulum that may contain heterotopic gastric or pancreatic mucosa"],
			["Hirschsprung disease", "Aganglionosis of the distal colon from failed neural crest migration, with RET loss-of-function mutations: bilious emesis, abdominal distention and failure to pass meconium within 48 hours, a transition zone with dilated proximal colon, and higher risk with Down syndrome"],
			["Intussusception", "Telescoping of proximal bowel into distal bowel, usually at the ileocecal junction in infants; often after a viral infection or rotavirus vaccine (Peyer patch as lead point), with intermittent pain, currant-jelly stools, a sausage-shaped mass and a target sign; in adults a tumor is the lead point"],
			["Achalasia", "Failure of the lower esophageal sphincter to relax from degeneration of inhibitory NO/VIP neurons in the myenteric plexus: progressive dysphagia to solids and liquids, bird’s beak on barium swallow, high LES resting pressure and higher esophageal cancer risk; Chagas disease is a secondary cause"],
			["Barrett esophagus", "Specialized intestinal metaplasia, replacing nonkeratinized stratified squamous epithelium with nonciliated columnar epithelium and goblet cells in the distal esophagus from chronic GERD; raises the risk of esophageal adenocarcinoma"],
			["Esophageal cancer by location", "Squamous cell carcinoma in the upper two-thirds (alcohol, hot liquids, caustic strictures, smoking, achalasia, nitrosamine-rich foods) and adenocarcinoma in the lower third; progressive dysphagia from solids to liquids, and poor prognosis because the wall lacks a serosa"],
			["Gastric versus duodenal ulcer", "Gastric: pain worse with meals and weight loss, about 70% H pylori, from reduced mucosal protection, and carries cancer risk so margins are biopsied. Duodenal: pain better with meals and weight gain, about 90% H pylori, and is not routinely biopsied"],
			["Zollinger-Ellison syndrome", "Gastrinoma: gastrin is markedly raised and drives gastric acid secretion and gastric mucosal growth, causing severe peptic ulcer disease; gastrinomas are pancreatic endocrine tumors of MEN1"],
			["Crohn disease versus ulcerative colitis", "Crohn: any GI segment, usually terminal ileum and colon, skip lesions with rectal sparing, transmural inflammation with fistulas, cobblestone mucosa, creeping fat and noncaseating granulomas. UC: continuous colonic disease always involving the rectum, mucosal and submucosal only, friable mucosa, and loss of haustra giving a lead-pipe appearance"],
			["Celiac disease", "Autoimmune intolerance of gliadin in wheat, barley and rye, with HLA-DQ2/DQ8: distal duodenum and proximal jejunum malabsorption with steatorrhea, positive IgA anti-tissue transglutaminase and anti-endomysial antibodies, dermatitis herpetiformis, iron deficiency and reduced bone density; treat with a gluten-free diet"],
			["Colorectal cancer by side", "Right-sided (cecal, ascending): occult bleeding, iron deficiency anemia, weight loss and an exophytic mass. Left-sided (rectosigmoid): hematochezia, colicky pain and obstruction from a narrower lumen with decreased stool caliber"],
			["Acute pancreatitis", "Autodigestion by pancreatic enzymes, from I GET SMASHED causes; diagnose with 2 of 3: epigastric pain radiating to the back, amylase or lipase (lipase more specific) to 3× the upper limit of normal, or characteristic imaging; complications include pseudocyst"],
			["Cholelithiasis", "Cholesterol stones (80%, radiolucent with 10%–20% opaque) from obesity, estrogen therapy, multiparity and rapid weight loss; pigment stones (black radiopaque with hemolysis, brown radiolucent with infection)"],
			["Cirrhosis and portal hypertension", "Bridging fibrosis and regenerative nodules raise portal pressure, giving varices, ascites, splenomegaly, caput medusae, hepatic encephalopathy with asterixis, thrombocytopenia, gynecomastia and hepatorenal syndrome; ascitic SAAG ≥1.1 indicates portal hypertension"],
			["Hepatocellular carcinoma", "Most common primary malignant liver tumor in adults, arising with HBV (with or without cirrhosis) and any cause of cirrhosis; anorexia, jaundice and tender hepatomegaly, spreads hematogenously, screened with ultrasound and monitored with AFP"],
			["Hemochromatosis", "Autosomal recessive HFE mutation with low hepcidin and increased intestinal iron absorption: cirrhosis, diabetes and skin pigmentation (bronze diabetes) after age 40, with hemosiderin on Prussian blue stain"],
			["Wilson disease", "Copper accumulation with low ceruloplasmin, Kayser-Fleischer rings, hemolytic anemia and renal disease; treat with penicillamine or trientine, oral zinc, or liver transplant in acute liver failure"],
			["Primary sclerosing cholangitis", "Concentric onion-skin fibrosis of bile ducts with alternating strictures and beading on ERCP or MRCP, classically middle-aged men with ulcerative colitis, p-ANCA positive and raised IgM; risk of cholangiocarcinoma"],
			["Gastrin", "From G cells of the antrum and duodenum: raises gastric acid and motility and grows gastric mucosa; stimulated by distention, amino acids and vagal GRP, suppressed by pH below 1.5, and markedly raised in Zollinger-Ellison syndrome"],
			["Proton pump inhibitors", "Irreversibly inhibit parietal cell H+/K+-ATPase for peptic ulcer, GERD, Zollinger-Ellison syndrome and H pylori regimens; adverse effects include C difficile infection, pneumonia, acute interstitial nephritis, B12 malabsorption and low magnesium and calcium"],
			["Ondansetron", "5-HT3 antagonist acting centrally at the chemoreceptor trigger zone and peripherally on vagal stimulation, for chemotherapy, radiotherapy and postoperative nausea; causes headache, constipation, QT prolongation and serotonin syndrome"],
			["Octreotide", "Somatostatin analog that inhibits gastric acid, pancreatic and intestinal secretion, gallbladder contraction and insulin and glucagon release; used for acromegaly, carcinoid syndrome, VIPoma and variceal bleeding"],
			["Portal hypertension collaterals", "Raised portal pressure opens esophageal, gastric and rectal varices plus anterior abdominal wall collaterals (caput medusae); a transjugular intrahepatic portosystemic shunt relieves the pressure by shunting blood to the systemic circulation, bypassing the liver"],
			["Pancreatic adenocarcinoma", "Very aggressive ductal tumor, often metastatic at presentation with about a 1-year average survival; tumors in the pancreatic head cause obstructive jaundice, and CA 19-9 is the associated marker"],
			["Contents of the porta hepatis", "Portal triad: portal vein posterior, proper hepatic artery anteromedial and common bile duct anterolateral"]
		]
	},
	{
		title: "Hematology & oncology",
		description: "Embryology, anatomy, physiology, pathology and pharmacology of blood and tumors, from the Section III hematology and oncology chapter.",
		cards: [
			["Sites of fetal erythropoiesis", "Yolk sac at 3–8 weeks, liver from 6 weeks to birth, spleen at 10–28 weeks, and bone marrow from 18 weeks onward; fetal hemoglobin (α2γ2) binds 2,3-BPG less avidly than adult hemoglobin (α2β2), so it captures oxygen across the placenta"],
			["ABO versus Rh hemolytic disease of the newborn", "ABO: a type O mother with preexisting anti-A or anti-B IgG, so it can affect the firstborn and is usually mild jaundice within 24 hours. Rh: an Rh-negative mother sensitized during a first delivery, with anti-D IgG attacking later Rh-positive fetuses, causing hydrops fetalis and kernicterus"],
			["Causes of microcytic versus macrocytic anemia", "Microcytic (MCV < 80 fL): iron deficiency, thalassemia, anemia of chronic disease and lead poisoning. Macrocytic (MCV > 100 fL): megaloblastic from folate or vitamin B12 deficiency, plus nonmegaloblastic causes such as liver disease and alcohol overuse"],
			["Iron deficiency anemia", "Low iron with high TIBC, low ferritin, high free erythrocyte protoporphyrin and high RDW; microcytic and hypochromic, with fatigue, restless legs, pica, koilonychia, glossitis and Plummer-Vinson syndrome"],
			["Iron studies in iron deficiency", "Low iron, high TIBC, low ferritin"],
			["Iron studies in anemia of chronic disease", "Low iron, low TIBC, high ferritin"],
			["Iron studies in hemochromatosis", "High iron, low TIBC, high ferritin"],
			["Iron studies in pregnancy or OCP use", "Raised transferrin with normal ferritin"],
			["α-thalassemia", "α-globin gene deletions on chromosome 16 with target cells and often a high RBC count; one deletion is silent, two cause minor anemia, three cause HbH disease and four cause Hb Barts"],
			["Sickle cell disease", "HbS replaces glutamic acid with valine, so sickling occurs with low oxygen, acidosis or dehydration; Howell-Jolly bodies reflect functional hyposplenia, and electrophoresis shows AS in trait versus SS in disease"],
			["G6PD deficiency smear", "Bite cells (degmacytes), from splenic macrophages removing Heinz bodies from red cells"],
			["Megaloblastic anemia", "Macro-ovalocytes with hypersegmented neutrophils and a low reticulocyte index, from defective DNA synthesis in vitamin B12 or folate deficiency"],
			["Intravascular versus extravascular hemolysis", "Intravascular: low haptoglobin, schistocytes, hemoglobinuria, hemosiderinuria and urobilinogen, as with prosthetic valves, PNH or microangiopathic hemolysis. Extravascular: splenomegaly and spherocytes, as in hereditary spherocytosis or autoimmune hemolysis"],
			["Hodgkin lymphoma", "Reed-Sternberg cells with bilobed owl-eye nuclei, CD15+ and CD30+, on a background of B symptoms and contiguous nodal spread; nodular sclerosis is the most common subtype and lymphocyte-depleted the worst prognosis"],
			["Burkitt lymphoma", "t(8;14) translocating c-myc to the immunoglobulin heavy-chain locus, with a starry-sky pattern of tingible-body macrophages; associated with EBV, causing a jaw lesion in endemic African disease and pelvic or abdominal disease in sporadic form"],
			["Chronic lymphocytic leukemia", "Most common adult leukemia, in patients over 60: a CD20+, CD23+, CD5+ B-cell neoplasm with smudge cells, often asymptomatic, and Richter transformation to diffuse large B-cell lymphoma"],
			["Acute myeloid leukemia and APL", "Auer rods with myeloperoxidase-positive blasts, median onset 65 years, and leukostasis risk; APL carries t(15;17) PML-RARα, responds to all-trans retinoic acid and arsenic trioxide, and commonly presents with DIC"],
			["Chronic myeloid leukemia", "Philadelphia chromosome t(9;22) with BCR-ABL driving myeloid stem cell proliferation: mature and maturing granulocytes with basophilia and splenomegaly, which may transform to AML or ALL in blast crisis; treated with imatinib"],
			["Multiple myeloma", "Clonal plasma cells over 10% of marrow with CRAB: hyperCalcemia, Renal insufficiency, Anemia and lytic Bone lesions; rouleaux on smear, Bence Jones proteinuria that is negative on urine dipstick, and AL amyloidosis as a complication"],
			["von Willebrand disease", "Most common inherited bleeding disorder, usually autosomal dominant, with defective platelet-to-vWF adhesion causing menorrhagia and epistaxis; ristocetin aggregation fails, and treatment is vWF concentrate or desmopressin"],
			["Hemophilia A versus B", "Both X-linked recessive: hemophilia A is factor VIII deficiency and hemophilia B factor IX deficiency; hemophilia C is autosomal recessive factor XI deficiency"],
			["Immune thrombocytopenia", "Anti-GpIIb/IIIa antibodies cause splenic platelet destruction with a low platelet count and increased megakaryocytes on marrow biopsy; treat with glucocorticoids, IVIG, rituximab, TPO receptor agonists or splenectomy"],
			["Disseminated intravascular coagulation", "Widespread clotting factor activation causes thrombosis with consumption and then bleeding from puncture sites; causes include sepsis, trauma, obstetric complications, malignancy and acute pancreatitis, with schistocytes and raised fibrin degradation products"],
			["Tumor lysis syndrome", "Massive tumor cell lysis after starting treatment, most often in lymphomas and leukemias: hyperkalemia, hyperphosphatemia, hypocalcemia and hyperuricemia, causing arrhythmias, seizures and acute kidney injury"],
			["Vincristine versus vinblastine toxicity", "Vincristine causes neurotoxicity with axonal neuropathy and constipation or ileus; vinblastine causes myelosuppression"],
			["Anthracycline toxicity", "Doxorubicin and daunorubicin cause dilated cardiomyopathy that is often irreversible, prevented with dexrazoxane, plus myelosuppression"],
			["Cisplatin toxicity", "Nephrotoxicity (including Fanconi syndrome, prevented with amifostine), peripheral neuropathy and ototoxicity"],
			["Imatinib", "Inhibits BCR-ABL and other tyrosine kinases for CML, ALL and GISTs; adverse effects are myelosuppression, raised liver enzymes, edema and myalgias"],
			["Cyclophosphamide toxicity", "Hemorrhagic cystitis and bladder cancer, prevented with mesna, along with myelosuppression, SIADH and Fanconi syndrome (ifosfamide)"],
			["Heparin versus warfarin mechanism", "Heparin, LMWH and direct thrombin inhibitors act through antithrombin III, while warfarin inhibits vitamin K epoxide reductase to reduce the vitamin K-dependent factors II, VII, IX, X, protein C and protein S"]
		],
		retired: ["Iron studies by condition"]
	},
	{
		title: "MSK, skin & connective tissue",
		description: "Anatomy, physiology, pathology, dermatology and pharmacology from both parts of the Section III musculoskeletal, skin and connective tissue chapter.",
		cards: [
			["Axillary nerve injury", "Fracture of the surgical neck of the humerus or anterior shoulder dislocation: flattened deltoid, loss of abduction beyond 15°, and lost sensation over the deltoid and lateral arm"],
			["Radial nerve injury", "Midshaft humeral fracture or axillary compression (crutch use, “Saturday night palsy”): wrist drop from loss of elbow, wrist and finger extension, with reduced grip strength"],
			["Median nerve injury", "Supracondylar fracture causes a proximal lesion, while carpal tunnel syndrome and wrist laceration cause a distal one: ape hand and hand of benediction, with loss of the LOAF muscles and sensation over the lateral 3½ fingers"],
			["Ulnar nerve injury", "Medial epicondyle fracture (proximal) or hook of hamate fracture (distal): ulnar claw on extension, with lost finger abduction and adduction, thumb adduction and sensation over the ulnar 1½ fingers"],
			["Erb versus Klumpke palsy", "Erb-Duchenne: upper trunk C5-C6 traction, arm hangs in the waiter’s tip position. Klumpke: lower trunk C8-T1 traction, claw hand with possible Horner syndrome"],
			["Osteoporosis", "Trabecular and cortical bone loss with normal mineralization and normal calcium and phosphate; diagnosed by DEXA T-score ≤ −2.5 or a fragility fracture, and treated with bisphosphonates, teriparatide, SERMs, denosumab or romosozumab"],
			["Osteopetrosis", "Thickened, dense bones that are prone to fracture, from defective osteoclast function"],
			["Osteoarthritis versus rheumatoid arthritis", "OA: mechanical cartilage loss with age, obesity and joint trauma, pain worse with use. RA: autoimmune pannus eroding cartilage and bone, in women with HLA-DR4, positive rheumatoid factor (80%) and more specific anti-CCP, with symmetric small-joint involvement"],
			["Gout crystals", "Needle-shaped, negatively birefringent monosodium urate crystals, with an asymmetric red swollen joint, classic podagra of the first MTP and tophi; serum uric acid may be normal during an attack"],
			["Gout drugs", "Acute: NSAIDs, glucocorticoids or colchicine, which stabilizes tubulin to impair neutrophil chemotaxis. Preventive: allopurinol or febuxostat inhibiting xanthine oxidase, probenecid blocking uric acid reabsorption, or pegloticase"],
			["Systemic lupus erythematosus", "Remitting autoimmune disease driven mainly by type III hypersensitivity, with early complement deficiency impairing immune complex clearance; malar rash sparing the nasolabial folds, joint pain and fever in a reproductive-age woman, plus Libman-Sacks endocarditis"],
			["Diffuse versus limited scleroderma", "Diffuse: widespread skin involvement with rapid progression and early visceral disease, anti-Scl-70. Limited: fingers and face only, with CREST (calcinosis, anti-centromere, Raynaud, esophageal dysmotility, sclerodactyly, telangiectasia) and a more benign course"],
			["Raynaud phenomenon", "Arteriolar vasospasm with cold or stress gives white (ischemia), then blue (hypoxia), then red (reperfusion) fingers and toes; primary Raynaud disease is idiopathic, secondary Raynaud syndrome occurs with SLE, mixed connective tissue disease or CREST, and calcium channel blockers treat it"],
			["Myasthenia gravis versus Lambert-Eaton", "MG: postsynaptic ACh receptor antibodies, fatigable weakness with ptosis and diplopia that worsens with use, normal reflexes, thymoma association, and pyridostigmine reverses symptoms. LEMS: presynaptic calcium channel antibodies with proximal weakness, autonomic symptoms, hyporeflexia, improvement with use, and small cell lung cancer"],
			["Dermatomyositis versus polymyositis", "Dermatomyositis adds Gottron papules, heliotrope eyelid edema, a shawl-and-face rash and mechanic’s hands, with perimysial CD4+ inflammation and a raised risk of occult malignancy. Polymyositis is symmetric proximal weakness with endomysial CD8+ inflammation"],
			["Ankylosing spondylitis", "Symmetric spine and sacroiliac inflammation progressing to ankylosis and bamboo spine, with uveitis and aortic regurgitation; more common in males aged 20–40, and costovertebral fusion can restrict breathing"],
			["Reactive arthritis", "Triad of conjunctivitis, urethritis and arthritis after infection with Shigella, Campylobacter, Salmonella, Chlamydia or Yersinia"],
			["Psoriasis", "Papules and plaques with silvery scale on knees and elbows: acanthosis with parakeratosis, Munro microabscesses, Auspitz sign, nail pitting and psoriatic arthritis"],
			["Pemphigus vulgaris versus bullous pemphigoid", "Pemphigus: IgG against desmoglein 3 ± 1, flaccid intraepidermal bullae with acantholysis, oral involvement and a positive Nikolsky sign. Bullous pemphigoid: IgG against hemidesmosomes, tense subepidermal blisters sparing oral mucosa with a negative Nikolsky sign"],
			["Atopic dermatitis", "Pruritic eruption with raised serum IgE, associated with ichthyosis vulgaris, asthma, allergic rhinitis and food allergy; facial in infancy and flexural in older children and adults"],
			["Basal cell carcinoma", "Most common skin cancer, on sun-exposed face: waxy pink pearly nodule with telangiectasias and rolled borders, locally invasive but rarely metastasizes"],
			["Squamous cell carcinoma", "Second most common skin cancer, associated with immunosuppression and actinic keratosis: keratin pearls on histology, with risk proportional to epithelial dysplasia"],
			["Melanoma", "ABCDe features (asymmetry, border irregularity, color variation, diameter, evolution), with Breslow depth predicting metastasis risk and S-100 as a marker; acral lentiginous melanoma is most prevalent in darker skin tones"],
			["TNF-α inhibitors", "Etanercept is a decoy receptor, while adalimumab and infliximab are monoclonal antibodies; used in rheumatoid arthritis, inflammatory bowel disease, ankylosing spondylitis and psoriasis, and they predispose to infection including reactivation of latent TB"],
			["Teriparatide", "Recombinant PTH analog that raises osteoblastic activity when given in pulses, growing more bone than antiresorptives; causes dizziness, tachycardia, transient hypercalcemia and muscle spasms"],
			["Psoriasis biologics", "Ustekinumab targets IL-12/IL-23, while ixekizumab and secukinumab target IL-17, brodalumab the IL-17 receptor, and guselkumab, risankizumab and tildrakizumab IL-23"],
			["Imiquimod", "Binds TLR-7 on macrophages, monocytes and dendritic cells to activate a topical antitumor immune response, used for anogenital warts and actinic keratosis; causes itching, burning and rash at the site"],
			["Nerve injured by a fibular neck fracture", "Common fibular (peroneal) nerve: foot drop, loss of dorsiflexion and eversion, sensory loss over the dorsum of the foot"]
		]
	},
	{
		title: "Neurology & special senses",
		description: "Embryology, anatomy, physiology, pathology, ophthalmology, otology and pharmacology from both parts of the Section III neurology and special senses chapter.",
		cards: [
			["Neural tube and neural crest derivatives", "Neural tube neuroepithelium makes CNS neurons and glia (astrocytes, oligodendrocytes, ependymal cells); neural crest makes PNS neurons and glia (dorsal root and autonomic ganglia, Schwann and satellite cells) plus the adrenal medulla; microglia come from mesoderm"],
			["Diagnosing neural tube defects", "Failure of closure by week 4, associated with maternal folate deficiency and teratogens such as valproate and carbamazepine; detected by ultrasound, maternal serum AFP and amniotic fluid acetylcholinesterase, which rises in open defects"],
			["Spina bifida spectrum", "Occulta: posterior arch fails to fuse with no herniation and a hair tuft or dimple. Meningocele: meninges only. Myelomeningocele: meninges plus neural tissue. Myeloschisis: exposed unfused neural tissue"],
			["Chiari I versus Chiari II", "Chiari I: cerebellar tonsils displaced through the foramen magnum, usually silent until adulthood, then headaches and cerebellar signs, with syringomyelia. Chiari II: cerebellum and medulla displaced with noncommunicating hydrocephalus, presenting early with dysphagia, stridor and apnea"],
			["Syringomyelia", "Fluid-filled cavity in the spinal cord damaging the crossing spinothalamic fibers first: cape-like loss of pain and temperature over both upper extremities with light touch preserved, later lower motor neuron weakness and spasticity as it expands"],
			["Middle cerebral artery stroke", "Contralateral paralysis and sensory loss of the lower face and upper limb, with aphasia if the dominant hemisphere is affected and hemineglect if the nondominant side is affected"],
			["Anterior cerebral artery stroke", "Contralateral paralysis and sensory loss of the lower limb, with urinary incontinence"],
			["Posterior cerebral artery stroke", "Contralateral hemianopia with macular sparing; alexia without agraphia when the dominant hemisphere and splenium are involved, and prosopagnosia with nondominant lesions"],
			["Wallenberg syndrome", "Lateral medullary infarct from PICA occlusion: dysphagia, hoarseness, reduced gag, hiccups, vertigo and nystagmus, crossed pain and temperature loss (ipsilateral face, contralateral body), ipsilateral Horner syndrome and ataxia"],
			["Weber syndrome", "Midbrain infarct from paramedian PCA branches: ipsilateral CN III palsy with contralateral hemiplegia"],
			["Brown-Séquard syndrome", "Cord hemisection: ipsilateral loss of all sensation at the level, lower motor neuron signs at the level and upper motor neuron signs below it, ipsilateral loss of proprioception, vibration and fine touch, and contralateral loss of pain, temperature and crude touch below the lesion"],
			["Multiple sclerosis", "Autoimmune CNS demyelination in females aged 20–40, more common farther from the equator: optic neuritis with a relative afferent pupillary defect, brainstem and cerebellar signs, internuclear ophthalmoplegia and pyramidal tract findings"],
			["Internuclear ophthalmoplegia", "Medial longitudinal fasciculus lesion: impaired adduction of the ipsilateral eye with nystagmus of the contralateral abducting eye, classically in multiple sclerosis"],
			["Wernicke-Korsakoff syndrome", "Bilateral mammillary body lesions from thiamine deficiency, with confusion, ophthalmoplegia and ataxia, then amnesia"],
			["Parkinson disease", "TRAP: resting pill-rolling tremor, cogwheel rigidity, bradykinesia with shuffling gait and micrographia, and postural instability; affected neurons contain Lewy bodies of α-synuclein, and dementia is usually late"],
			["Huntington disease", "Autosomal dominant CAG repeat expansion in HTT on chromosome 4 with loss of GABAergic striatal neurons: chorea, athetosis, aggression, depression and dementia at age 30–50, caudate and putamen atrophy, and anticipation"],
			["Amyotrophic lateral sclerosis", "Combined upper and lower motor neuron degeneration: flaccid weakness, fasciculations and atrophy with bulbar palsy alongside spasticity, hyperreflexia and clonus; familial cases may involve SOD1"],
			["Subarachnoid hemorrhage", "Trauma or rupture of a saccular aneurysm or AVM: sudden “worst headache of my life,” bloody or xanthochromic CSF, vasospasm 3–10 days later, and nimodipine to improve neurologic outcome"],
			["Migraine", "Unilateral pulsating headache lasting 4–72 hours with nausea, photophobia or phonophobia and possible aura; treat acutely with NSAIDs, triptans or dihydroergotamine, and prevent with β-blockers, amitriptyline, topiramate or valproate"],
			["Glioblastoma", "Common highly malignant primary brain tumor of astrocytes with about a 1-year median survival, crossing the corpus callosum as a butterfly glioma, with EGFR amplification and pseudopalisading cells around necrosis"],
			["Meningioma", "Common benign extra-axial tumor of arachnoid cells, more common in females, with a dural tail and whorled spindle cells with psammoma bodies; may cause seizures or focal signs"],
			["Glaucoma", "Optic neuropathy with progressive peripheral-to-central vision loss and optic disc cupping, usually from raised intraocular pressure; open-angle is most common in the US, and treatment lowers pressure"],
			["Cataract", "Painless, often bilateral lens opacification with glare, loss of the red reflex and worse night vision; risk factors include age, smoking, glucocorticoids, diabetes, galactosemia, rubella and trisomies 13, 18 and 21"],
			["Papilledema", "Bilateral optic disc swelling from raised intracranial pressure impairing axoplasmic flow, seen on funduscopy as an elevated disc with blurred margins"],
			["Benign paroxysmal positional vertigo", "Semicircular canal debris causing episodes of vertigo lasting under a minute, provoked by head movement; diagnosed with the Dix-Hallpike maneuver and treated with the Epley maneuver"],
			["Ménière disease", "Endolymphatic hydrops of the inner ear causing episodic vertigo"],
			["Levodopa/carbidopa", "Levodopa crosses the blood-brain barrier for conversion to dopamine, while carbidopa blocks peripheral DOPA decarboxylase to raise central levodopa and reduce peripheral nausea and vomiting"],
			["Valproate", "Broad-spectrum anticonvulsant blocking Na+ and Ca2+ channels and GABA transaminase; causes sedation, weight gain, hair loss, hepatotoxicity, pancreatitis and the highest teratogenic risk of the anticonvulsants"],
			["Frontal eye fields", "A lesion drives the eyes toward the side of the brain lesion, away from the hemiplegia, as seen in a middle cerebral artery stroke"],
			["Gerstmann syndrome", "Dominant parietal cortex lesion causing agraphia, acalculia, finger agnosia and left-right disorientation"],
			["Klüver-Bucy syndrome", "Bilateral amygdala lesions with disinhibition, hyperphagia, hypersexuality and hyperorality, seen in HSV-1 encephalitis"],
			["Parinaud syndrome", "Dorsal midbrain lesion, often from a pineal gland tumor, with impaired upward gaze"],
			["Epidural versus subdural hematoma", "Epidural: biconvex (lens-shaped) collection that does not cross suture lines. Subdural: crescent-shaped collection that crosses suture lines and can cause midline shift"],
			["Main determinant of resting membrane potential", "Potassium permeability; the Na+/K+ ATPase maintains the gradients that set it"],
			["Structure passing through the foramen ovale", "Mandibular division of the trigeminal nerve (V3), plus the lesser petrosal nerve and accessory meningeal artery"]
		]
	},
	{
		title: "Psychiatry",
		description: "Psychology, psychopathology and psychopharmacology from the Section III psychiatry chapter, focused on DSM criteria and drug toxidromes.",
		cards: [
			["Classical versus operant conditioning", "Classical: a natural response is elicited by a learned stimulus paired with an unconditioned one, as in Pavlov’s dogs, and usually involves involuntary responses. Operant: a voluntary action is followed by reward or punishment, as in Skinner’s quadrants of reinforcement and punishment"],
			["Major depressive disorder", "Recurrent episodes of at least 2 weeks with 5 or more of 9 symptoms including depressed mood or anhedonia (irritability in children): SIG E CAPS — sleep, interest, guilt, energy, concentration, appetite, psychomotor change, suicidal ideation. Screen for prior mania or hypomania"],
			["Bipolar I versus bipolar II", "Bipolar I requires at least one manic episode, with psychosis possible during mania or depression. Bipolar II requires hypomania plus a major depressive episode, with psychosis possible only during depression"],
			["Schizophrenia symptoms", "A chronic illness with profound functional impairment: positive symptoms (hallucinations, delusions, disorganized speech, bizarre behavior), negative symptoms (blunted affect, apathy, anhedonia, alogia, asociality) and cognitive symptoms"],
			["Schizoaffective disorder", "Psychosis overlaps with mood episodes but must also occur on its own for more than 2 weeks, unlike bipolar disorder or major depression with psychotic features"],
			["Generalized anxiety disorder", "Excessive worry about daily life on most days for 6 months or more with 3 or more CRIMES (concentration, restlessness, irritability, muscle tension, energy, sleep); treat with CBT, SSRIs or SNRIs first line"],
			["Obsessive-compulsive disorder", "Obsessions and/or compulsions that are egodystonic, unlike obsessive-compulsive personality disorder; associated with tic disorders, and treated with CBT plus SSRIs, with clomipramine or venlafaxine second line"],
			["Post-traumatic stress disorder", "Exposure to a life-threatening event followed by persistent Hyperarousal, Avoidance, intrusive Re-experiencing and changes in cognition or mood (HARD), lasting more than 1 month with impairment; CBT is first line"],
			["Anorexia nervosa", "Intense fear of weight gain with body image distortion and restriction to a BMI below 18.5: bradycardia, hypotension, hypothermia, hypothyroidism, osteoporosis, lanugo and amenorrhea from low leptin driving down GnRH, LH, FSH and estrogen; treat with nutritional rehabilitation, psychotherapy and olanzapine"],
			["Bulimia nervosa", "Weekly binge eating with compensatory purging for at least 3 months at a normal or slightly high BMI, with parotid hypertrophy, enamel erosion, Mallory-Weiss tears, hypokalemia and hypochloremia with metabolic alkalosis, and dorsal hand calluses"],
			["Typical versus atypical antipsychotics", "Typicals treat mainly positive symptoms; atypicals treat positive and negative symptoms. Both cause anti-HAM effects (antihistaminic sedation, anti-α1 orthostatic hypotension, antimuscarinic dry mouth and constipation), metabolic effects and hyperprolactinemia; clozapine is for treatment-resistant illness or persistent suicidality"],
			["Neuroleptic malignant syndrome", "Antipsychotic reaction with malignant FEVER: myoglobinuria, Fever, Encephalopathy, unstable Vitals, raised Enzymes such as CK and lead-pipe Rigidity; stop the drug and treat with dantrolene, dopaminergic agents or benzodiazepines"],
			["Lithium toxicity", "Narrow therapeutic window, precipitated by raised dose, reduced renal clearance and ACE inhibitors, thiazides or NSAIDs: nausea, vomiting, slurred speech, hyperreflexia, seizures, ataxia and nephrogenic diabetes insipidus; stop lithium, hydrate with isotonic saline and consider hemodialysis"],
			["Delirium tremens", "Alcohol withdrawal 2–4 days after the last drink, classically in a hospitalized patient who cannot drink, with autonomic instability and delirium"],
			["Panic disorder", "Recurrent attacks of intense fear peaking within 10 minutes with 4 or more symptoms such as palpitations, paresthesias, depersonalization, nausea, fear of dying or losing control, and lightheadedness; treat with CBT and SSRIs"],
			["Social anxiety disorder", "Exaggerated fear of embarrassment in social situations such as public speaking or using public restrooms; treat with CBT and SSRIs or SNRIs, with β-blockers or benzodiazepines as needed for performance-only anxiety"],
			["Agoraphobia", "Irrational fear and avoidance of crowds, transport, open or closed spaces and being outside home alone, driven by the concern that help or escape may be unavailable; associated with panic disorder and treated with CBT and SSRIs"],
			["Conversion disorder", "Unexplained loss of sensory or motor function such as psychogenic seizures, paralysis, blindness or mutism after an acute stressor, sometimes with la belle indifférence; more common in females, adolescents and young adults"],
			["Illness anxiety disorder", "Preoccupation with having or acquiring a serious illness despite medical evaluation and reassurance, with minimal to no somatic symptoms"],
			["Malingering, factitious disorder and somatic symptom disorders", "Malingering: intentional symptoms for external gain. Factitious disorder: intentional symptoms for the sick role. Somatic symptom disorders: physical symptoms that are not intentionally produced, with unconscious motivation"],
			["Cluster A personality disorders", "Paranoid: pervasive distrust and hypervigilance. Schizoid: social withdrawal, limited emotion and indifference to others. Schizotypal: eccentric appearance, odd beliefs or magical thinking and interpersonal awkwardness, on the schizophrenia spectrum"],
			["Cluster B personality disorders", "Borderline: instability, emptiness, suicidality and splitting, treated with dialectical behavior therapy. Histrionic: attention-seeking, dramatic and sexually provocative. Narcissistic: grandiosity, entitlement and fragile self-esteem that reacts to criticism with rage"],
			["ADHD", "Inattention and hyperactivity-impulsivity impairing function; treat with stimulants such as methylphenidate plus behavioral therapy, with atomoxetine or α2-agonists such as clonidine and guanfacine as alternatives"],
			["Autism spectrum disorder", "Onset in early childhood with social and communication deficits plus repetitive, ritualized behavior and restricted interests; more common in males, associated with increased head or brain size, and may coexist with intellectual disability or savant skills"],
			["Tourette syndrome", "Onset before 18 of sudden, recurrent, nonrhythmic motor and vocal tics lasting more than a year, sometimes with coprolalia; associated with OCD and ADHD, and intractable cases may need tetrabenazine, antipsychotics or α2-agonists"],
			["Serotonin syndrome", "Excess serotonergic activity from MAO inhibitors, SSRIs, SNRIs, TCAs, tramadol, ondansetron, triptans, linezolid or MDMA, producing the 3 A’s with neuromuscular hyperactivity such as clonus, hyperreflexia, hypertonia and tremor"],
			["Opioid intoxication and withdrawal", "Intoxication: pinpoint pupils, reduced GI motility, respiratory and CNS depression and euphoria, the most common cause of drug overdose death, reversed with naloxone. Withdrawal: mydriasis, diarrhea, rhinorrhea, yawning and flu-like symptoms"],
			["Alcohol use disorder", "Complications include thiamine deficiency, alcoholic cirrhosis and hepatitis, pancreatitis, peripheral neuropathy and testicular atrophy; treat with naltrexone (avoid in liver failure), acamprosate (contraindicated in renal failure) or disulfiram"],
			["Delirium", "Acute waxing and waning consciousness with reduced attention and arousal, disorganized thinking, often visual hallucinations, illusions and sleep-wake disturbance; reversible and usually secondary to another illness"],
			["Dementia versus delirium", "Dementia is a chronic, progressive cognitive decline with normal level of consciousness, whereas delirium is acute, fluctuating and reversible with impaired attention and arousal"]
		]
	},
	{
		title: "Renal",
		description: "Embryology, anatomy, physiology, pathology and pharmacology of the kidney from the Section III renal chapter.",
		cards: [
			["Kidney embryology", "Pronephros degenerates, mesonephros is the interim kidney in the first trimester (its duct persists as the Wolffian duct in males), and the metanephros is permanent from week 5 with nephrogenesis complete by week 36; the ureteric bud forms ureters, pelves, calyces and collecting ducts, while metanephric mesenchyme forms glomerulus to distal tubule"],
			["Most common cause of prenatal hydronephrosis", "Ureteropelvic junction obstruction, because the last part of the ureter fails to canalize fully; it can be unilateral or bilateral"],
			["Proximal tubule reabsorption", "Reabsorbs all glucose and amino acids plus most bicarbonate, sodium, chloride, phosphate, potassium, water and uric acid isotonically; angiotensin II stimulates Na+/H+ exchange and PTH inhibits phosphate reabsorption"],
			["Loop diuretic site and effect", "The thick ascending limb reabsorbs Na+, K+ and Cl− and drives paracellular Mg2+ and Ca2+ reabsorption, so loop diuretics cause hypomagnesemia and hypocalcemia as well as hypokalemia"],
			["Thiazide site and effect", "The distal convoluted tubule reabsorbs NaCl and Ca2+ under PTH, so thiazides cause hypocalciuria and are used for calcium stones"],
			["Anion gap metabolic acidosis", "Anion gap = Na+ − (Cl− + HCO3−), with causes remembered as GOLDMARK: glycols, oxoproline, L-lactate, D-lactate, methanol, aspirin, renal failure and ketones"],
			["Nephritic versus nephrotic syndrome", "Nephritic: glomerular inflammation with dysmorphic RBCs, RBC casts, oliguria, azotemia and hypertension, with proteinuria usually under 3.5 g/day. Nephrotic: podocyte damage with proteinuria over 3.5 g/day, edema, hypoalbuminemia, hyperlipidemia and fatty casts"],
			["Complications of nephrotic syndrome", "Hypercoagulability with renal vein thrombosis from urinary antithrombin loss, and infection from urinary IgG loss"],
			["Urine casts", "RBC casts in glomerulonephritis, granular muddy-brown casts in acute tubular necrosis, fatty casts with a Maltese cross in nephrotic syndrome, waxy casts in end-stage kidney disease and hyaline casts as a nonspecific finding"],
			["Indications for dialysis in AKI", "AEIOU: Acidosis, Electrolyte abnormalities such as hyperkalemia, Intoxication such as lithium, fluid Overload and Uremia"],
			["Autosomal dominant polycystic kidney disease", "Bilateral enlarged cystic kidneys causing flank pain, hematuria, hypertension and urinary infection, with progressive renal failure in about 50%; PKD1 on chromosome 16 causes 85% of cases and PKD2 on chromosome 4 the rest"],
			["Renal cell carcinoma", "Clear cells of proximal tubule origin: the classic triad of flank pain, palpable mass and hematuria, plus anemia or secondary polycythemia; it invades the renal vein (left-sided disease can cause a varicocele) and metastasizes to lung, bone and liver"],
			["Calcium oxalate stones", "Most common stones (about 80% of all stones are calcium): radiopaque and envelope or dumbbell shaped, associated with ethylene glycol, vitamin C overuse, hypocitraturia and malabsorption; treat with thiazides, citrate and a low-sodium diet"],
			["Radiolucent stones", "Cystine and uric acid stones are radiolucent on x-ray but hyperdense on CT; encourage fluid intake"],
			["Renal artery stenosis", "Reduced renal perfusion drives RAAS-mediated hypertension that can be severe or refractory, with flash pulmonary edema and an epigastric or flank bruit; ACE inhibitors and ARBs risk worsening renal function"],
			["Renal osteodystrophy", "Failing kidneys retain phosphate, which binds calcium and lowers serum calcium, while low 1,25-(OH)2 vitamin D reduces intestinal calcium absorption, causing subperiosteal bone thinning"],
			["Fanconi syndrome", "Generalized proximal tubule reabsorption defect with urinary loss of amino acids, glucose, bicarbonate and phosphate: proximal renal tubular acidosis, hypophosphatemia and hypokalemia"],
			["Loop diuretic adverse effects", "Ototoxicity, hypokalemia, hypomagnesemia, hypocalcemia, dehydration, sulfa allergy, metabolic alkalosis, interstitial nephritis and gout"],
			["Potassium-sparing diuretics", "Spironolactone and eplerenone block aldosterone, while amiloride and triamterene block the collecting duct sodium channel; they cause hyperkalemia and metabolic acidosis, and spironolactone adds gynecomastia and antiandrogen effects"],
			["Acetazolamide", "Carbonic anhydrase inhibitor acting in the proximal tubule, where bicarbonate reabsorption is blocked"],
			["Wilms tumor", "Also called nephroblastoma: the most common renal malignancy of early childhood, at ages 2–4, with a large palpable unilateral flank mass, hematuria and possible hypertension, linked to WT1 or WT2 loss of function"],
			["Determinants of GFR", "GFR = filtration coefficient (Kf) x net filtration pressure; angiotensin II constricts the efferent arteriole to preserve GFR"],
			["Hormone that drives sodium reabsorption in the collecting duct", "Aldosterone: increases ENaC and basolateral Na+/K+ ATPase activity"],
			["Site and receptor of ADH action", "Collecting duct V2 receptors: cAMP rises and aquaporin-2 inserts into the apical membrane"],
			["Renal threshold for glucose", "About 200 mg/dL, with transport maximum around 375 mg/dL; glucose appears in urine above the threshold"],
			["Main extracellular buffer", "Bicarbonate: pH = 6.1 + log([HCO3-] / (0.03 x PaCO2))"],
			["Substance whose clearance measures GFR", "Inulin: freely filtered and neither secreted nor reabsorbed"],
			["Substance whose clearance measures effective renal plasma flow", "PAH (para-aminohippurate): filtered and avidly secreted"]
		]
	},
	{
		title: "Reproductive",
		description: "Embryology, anatomy, physiology, pathology and pharmacology of the reproductive system from the Section III reproductive chapter.",
		cards: [
			["Gonadal venous drainage", "The right ovary and testis drain through the right gonadal vein into the IVC, while the left drains through the left gonadal vein into the left renal vein"],
			["Spermatogenesis", "Begins at puberty from spermatogonia in the seminiferous tubules and takes 2 months, producing spermatids that undergo spermiogenesis to become spermatozoa; tail mobility is impaired in ciliary dyskinesia and Kartagener syndrome"],
			["Estrogen effects", "Growth of the follicle and endometrial proliferation, upregulation of estrogen, LH and progesterone receptors, feedback inhibition of FSH and LH then the LH surge, raised SHBG, higher HDL and lower LDL; in pregnancy estriol rises 1000-fold and indicates fetal well-being"],
			["Menopause", "Amenorrhea for 12 months from age-linked loss of ovarian follicles, average onset 51 years and earlier in smokers; FSH rises markedly and estrone comes from peripheral conversion of androgens, so androgens rise and can cause hirsutism"],
			["Polycystic ovary syndrome", "Raised LH:FSH with excess theca-cell androgens and arrested follicular maturation causing unruptured cysts and anovulation; diagnosed by 2 of cystic ovaries, oligo-ovulation or anovulation, and hyperandrogenism"],
			["Endometriosis", "Endometrial tissue outside the uterus, from retrograde menses, lymphatics, blood vessels or metaplasia: dysmenorrhea, dyspareunia, infertility and abnormal uterine bleeding, with a usually normal exam"],
			["Gynecologic cancer incidence and prognosis", "US incidence is endometrial > ovarian > cervical, but cervical cancer is more common worldwide without screening or HPV vaccination; prognosis is best for cervical, then endometrial, worst for ovarian"],
			["Ectopic pregnancy", "Implantation outside the uterus, most often in the ampulla of the fallopian tube, with risk from tubal scarring after PID or surgery, previous ectopic, IUD or IVF; presents with first-trimester bleeding and lower abdominal pain and is often mistaken for appendicitis"],
			["Preeclampsia", "New-onset hypertension with proteinuria or end-organ dysfunction after 20 weeks (before 20 weeks suggests molar pregnancy), from abnormal placental spiral arteries causing endothelial dysfunction and ischemia; risk factors include prior preeclampsia, multifetal gestation, nulliparity, chronic hypertension and diabetes"],
			["Causes of delayed puberty", "Hypergonadotropic hypogonadism from Klinefelter syndrome, Turner syndrome or gonadal injury, versus hypogonadotropic hypogonadism from constitutional delay, Kallmann syndrome or CNS lesions; absent secondary sex characteristics by 13 years in females and 14 in males"],
			["Breastfeeding benefits", "Lowers the mother’s risk of breast and ovarian cancer and supports bonding; exclusively breastfed infants need vitamin D and possibly iron supplementation"],
			["Ethinyl estradiol", "Binds estrogen receptors for hypogonadism or ovarian failure, contraception combined with a progestin, and postmenopausal hormone therapy for under 5 years to limit adverse effects; without progesterone it raises endometrial cancer risk"],
			["Degarelix", "GnRH antagonist used in prostate cancer that, unlike agonists, causes no start-up flare; adverse effects are hot flashes and liver toxicity"],
			["Tanner staging", "Thelarche (breast bud) in females and testicular enlargement in males are the first signs; pubarche follows, then coarsening of pubic hair and growth of breasts, penis and testes through stages III to V"],
			["Gubernaculum remnants", "The gubernaculum anchors the testes in the scrotum and becomes the ovarian ligament and round ligament of the uterus in females; the processus vaginalis forms the tunica vaginalis, and a patent processus vaginalis causes a hydrocele"],
			["Causes of anovulation", "PCOS is the most common cause, followed by primary ovarian insufficiency, hypogonadotropic hypogonadism and hyperprolactinemia; anovulation is normal in pregnancy, breastfeeding and near menarche or menopause"],
			["Placenta accreta spectrum", "Abnormal trophoblast invasion into the uterine wall, from prior cesarean delivery or uterine surgery, placenta previa, older maternal age and multiparity; accreta, increta and percreta differ by depth of invasion"],
			["Hydatidiform mole", "Cystic swelling of chorionic villi with trophoblast proliferation, presenting with vaginal bleeding, emesis, uterine enlargement beyond dates and pelvic pressure, with hCG-mediated hyperthyroidism, theca lutein cysts and hyperemesis gravidarum"],
			["Progestins", "Bind progesterone receptors to limit endometrial growth and vascularization and thicken cervical mucus; used for contraception (pill, IUD, implant, depot), endometrial cancer and abnormal uterine bleeding"],
			["Bartholin cyst", "Blockage of the Bartholin gland duct causes fluid accumulation and a cyst in the vulva, which may become an abscess"],
			["Relationship of the ureter to the uterine artery", "The ureter passes under the uterine artery about 2 cm lateral to the cervix, so it is at risk during hysterectomy"]
		]
	},
	{
		title: "Respiratory",
		description: "Embryology, anatomy, physiology, pathology and pharmacology of the lungs from the Section III respiratory chapter.",
		cards: [
			["Lung compliance", "Change in lung volume for a change in pressure, inversely proportional to wall stiffness and increased by surfactant; compliance rises in emphysema and aging and falls in pulmonary fibrosis, pneumonia, ARDS and pulmonary edema"],
			["Causes of hypoxemia by mechanism", "Hypoventilation (opioid overdose, obesity hypoventilation, neuromuscular weakness), diffusion limitation (fibrosis), V/Q mismatch (pulmonary edema, pulmonary embolism) and right-to-left shunt, the extreme of mismatch, where deoxygenated blood bypasses ventilated alveoli"],
			["Obstructive versus restrictive lung disease", "Obstructive: reduced FEV1/FVC with air trapping and raised RV, FRC and TLC, including COPD, asthma and bronchiectasis. Restrictive: reduced lung volumes from interstitial disease"],
			["Chronic bronchitis", "Productive cough for at least 3 months in 2 consecutive years, part of COPD alongside emphysema; exacerbations are often triggered by viral or bacterial upper respiratory infection"],
			["Emphysema and α1-antitrypsin", "Elastase activity outweighs antiprotease defenses, destroying elastic fibers and alveoli; deficiency or absence of α1-antitrypsin, the antiprotease that inhibits neutrophil elastase, leaves elastase unopposed"],
			["Asthma", "Intermittent dyspnea, cough, wheezing and tachypnea triggered by allergens, viral infection, exercise or stress, associated with atopy; aspirin-exacerbated respiratory disease is asthma with nasal polyps and COX-inhibitor sensitivity (Samter triad)"],
			["Lobar versus bronchopneumonia", "Lobar: intra-alveolar exudate consolidating a lobe, most often Streptococcus pneumoniae, Legionella or Klebsiella. Bronchopneumonia: patchy acute inflammation spreading from bronchioles into adjacent alveoli"],
			["Small cell lung carcinoma", "Central, undifferentiated and very aggressive tumor of neuroendocrine Kulchitsky cells with chromogranin A, neuron-specific enolase and synaptophysin positivity, myc amplification and paraneoplastic syndromes such as Lambert-Eaton, Cushing syndrome and SIADH"],
			["Lung adenocarcinoma", "Peripheral and the most common primary lung cancer, most common in people who do not smoke and more common in females; KRAS, EGFR and ALK mutations, with hypertrophic osteoarthropathy and clubbing"],
			["Squamous cell lung carcinoma", "Central hilar mass arising from a bronchus with cavitation, linked to cigarettes and hypercalcemia from PTHrP; keratin pearls and intercellular bridges on histology"],
			["Large cell lung carcinoma", "Peripheral, highly anaplastic tumor strongly associated with tobacco smoking that may produce hCG and cause gynecomastia, with less response to chemotherapy"],
			["Mesothelioma", "Malignancy of the pleura associated with asbestosis, causing hemorrhagic exudative pleural effusion and pleural thickening; calretinin and cytokeratin 5/6 positive, and tobacco smoking is not a risk factor"],
			["Sarcoidosis", "Bilateral hilar lymphadenopathy with noncaseating granulomas, raised ACE and calcium, and a restrictive pattern with reduced DLCO and a raised A-a gradient"],
			["Bronchiectasis", "Most commonly associated with cystic fibrosis: chronic cough with daily purulent sputum and recurrent infections, with airway dilation and bronchial thickening on imaging and an obstructive pattern"],
			["Obstructive sleep apnea", "Respiratory effort against an obstructed airway, with daytime PaO2 usually normal, obesity, loud snoring and daytime sleepiness; caused by excess pharyngeal tissue in adults and adenotonsillar hypertrophy in children, and treated with weight loss, CPAP or surgery"],
			["Pleural effusion versus tension pneumothorax on exam", "Effusion: decreased breath sounds and dullness to percussion, with tracheal deviation away from the side if large. Tension pneumothorax: decreased breath sounds, hyperresonance and tracheal deviation away from the affected side"],
			["Primary spontaneous pneumothorax", "Rupture of apical subpleural blebs or cysts, most often in tall, thin young males, with dyspnea, chest pain, decreased tactile fremitus, hyperresonance and diminished breath sounds on the affected side"],
			["Silicosis", "Silica exposure in sandblasting, foundries and mines: macrophages releasing fibrogenic factors cause upper-lobe nodular fibrosis, with increased risk of TB, lung cancer, cor pulmonale and Caplan syndrome"],
			["Coal workers’ pneumoconiosis and anthracosis", "Pneumoconioses cause upper-lobe nodular opacities on imaging, with anthracosis being an asymptomatic soot deposition common in urban dwellers"],
			["Rightward shift of the oxygen-hemoglobin dissociation curve", "Increased CO2, H+, temperature or 2,3-BPG, which lowers hemoglobin affinity for oxygen"]
		]
	}
];
//#endregion
//#region src/worker/starter-sync.ts
function fingerprint(text) {
	let h = 2166136261;
	for (let i = 0; i < text.length; i++) {
		h ^= text.charCodeAt(i);
		h = Math.imul(h, 16777619);
	}
	return (h >>> 0).toString(36);
}
function starterHash(deck) {
	const filing = FILING[deck.title];
	return fingerprint(`${deck.cards.map(([term, definition]) => `${term}\u0000${definition}`).join("")}\u0002${[
		filing?.section,
		filing?.chapter,
		filing?.topic
	].join("\0")}`);
}
function insertCard(db, owner, deckId, term, definition, position, createdAt) {
	return db.prepare(`INSERT INTO cards (id, owner_sub, deck_id, term, definition, position, seed_key, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).bind(id(), owner, deckId, term, definition, position, term, createdAt);
}
var STARTERS = decks$1.map((deck) => {
	const filing = FILING[deck.title];
	return {
		deck,
		hash: starterHash(deck),
		section: filing?.section ?? null,
		chapter: filing?.chapter ?? null,
		topic: filing?.topic ?? null
	};
});
var STARTER_BY_TITLE = new Map(STARTERS.map((starter) => [starter.deck.title, starter]));
async function seedUser(db, owner) {
	const t = Date.now();
	const statements = [];
	STARTERS.forEach(({ deck, hash, section, chapter, topic }, di) => {
		const deckId = id();
		const createdAt = t - (STARTERS.length - di) * 6e4;
		statements.push(db.prepare(`INSERT INTO decks (id, owner_sub, title, description, section, chapter, topic, hue, seed_key, seed_hash, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(deckId, owner, deck.title, deck.description, section, chapter, topic, hueFor(deck.title), deck.title, hash, createdAt, createdAt));
		deck.cards.forEach(([term, definition], ci) => {
			statements.push(insertCard(db, owner, deckId, term, definition, ci, createdAt + ci));
		});
	});
	statements.push(db.prepare(`UPDATE users SET seeded_at = ? WHERE owner_sub = ?`).bind(t, owner));
	for (let i = 0; i < statements.length; i += 40) await db.batch(statements.slice(i, i + 40));
}
async function clearUser(db, owner) {
	await db.batch([
		"sessions",
		"card_progress",
		"cards",
		"decks"
	].map((table) => db.prepare(`DELETE FROM ${table} WHERE owner_sub = ?`).bind(owner)));
	await db.prepare(`UPDATE users SET seeded_at = NULL WHERE owner_sub = ?`).bind(owner).run();
}
var syncing = /* @__PURE__ */ new Map();
/**
* Brings an account's starter decks up to the content they were shipped with,
* touching only the decks whose content actually changed. Decks the learner made,
* imported or renamed away from a starter title are left alone, and so is a
* starter deck they deleted. Progress is kept: matching cards keep their ids. A
* single card deleted out of a starter deck returns with the next content change,
* and a prompt moved to a different starter deck starts over because a prompt only
* identifies a card within its own deck.
*/
function syncStarterDecks(db, owner) {
	const running = syncing.get(owner);
	if (running) return running;
	const task = syncDecks(db, owner).finally(() => syncing.delete(owner));
	syncing.set(owner, task);
	return task;
}
async function syncDecks(db, owner) {
	const rows = await db.prepare(`SELECT id, title, seed_key, seed_hash FROM decks WHERE owner_sub = ?`).bind(owner).all();
	for (const row of rows.results) {
		const starter = STARTER_BY_TITLE.get(row.seed_key ?? row.title);
		if (!starter) continue;
		if (row.seed_hash === starter.hash) continue;
		await syncDeck(db, owner, row, starter);
	}
}
async function syncDeck(db, owner, deck, starter) {
	const { deck: seed, hash } = starter;
	const t = Date.now();
	const existing = (await db.prepare(`SELECT id, term, seed_key FROM cards WHERE owner_sub = ? AND deck_id = ? ORDER BY created_at, id`).bind(owner, deck.id).all()).results;
	const keyed = /* @__PURE__ */ new Map();
	for (const card of existing) if (card.seed_key && !keyed.has(card.seed_key)) keyed.set(card.seed_key, card);
	const unknown = existing.filter((card) => !card.seed_key);
	const prompts = new Set(seed.cards.map(([term]) => term));
	const used = /* @__PURE__ */ new Set();
	const statements = [];
	const retired = deck.seed_key ? null : new Set(seed.retired ?? []);
	seed.cards.forEach(([term, definition], index) => {
		let row = keyed.get(term);
		if (!row) {
			const at = unknown.findIndex((card) => card.term === term);
			if (at >= 0) row = unknown.splice(at, 1)[0];
		}
		if (row) {
			used.add(row.id);
			statements.push(db.prepare(`UPDATE cards SET term = ?, definition = ?, position = ?, seed_key = ? WHERE owner_sub = ? AND id = ?`).bind(term, definition, index, term, owner, row.id));
		} else statements.push(insertCard(db, owner, deck.id, term, definition, index, t + index));
	});
	for (const card of existing) {
		if (used.has(card.id)) continue;
		if (!(Boolean(card.seed_key) || prompts.has(card.term) || retired?.has(card.term) === true)) continue;
		statements.push(db.prepare(`DELETE FROM card_progress WHERE owner_sub = ? AND card_id = ?`).bind(owner, card.id));
		statements.push(db.prepare(`DELETE FROM cards WHERE owner_sub = ? AND id = ?`).bind(owner, card.id));
	}
	statements.push(db.prepare(`UPDATE decks SET seed_key = ?, seed_hash = ?, section = ?, chapter = ?, topic = ? WHERE owner_sub = ? AND id = ?`).bind(seed.title, hash, starter.section, starter.chapter, starter.topic, owner, deck.id));
	await db.batch(statements);
}
//#endregion
//#region src/worker/routes/account.ts
var account = new Hono();
async function sessionDays(db, owner) {
	const rows = await db.prepare(`SELECT DISTINCT date(created_at / 1000, 'unixepoch') AS day FROM sessions WHERE owner_sub = ?`).bind(owner).all();
	return new Set(rows.results.map((r) => r.day));
}
account.get("/me", async (c) => {
	const user = c.get("user");
	const db = c.get("db");
	let row = await db.prepare(`SELECT seeded_at FROM users WHERE owner_sub = ?`).bind(user.sub).first();
	if (!row) {
		await db.prepare(`INSERT INTO users (owner_sub, created_at) VALUES (?, ?)`).bind(user.sub, now()).run();
		await seedUser(db, user.sub);
		row = { seeded_at: now() };
	}
	try {
		await syncStarterDecks(db, user.sub);
	} catch (error) {
		console.error("[stepwise] starter content refresh failed", error);
	}
	const mode = authMode(c.env, c.req.raw);
	const settings = await readSettings(db, user.sub);
	const t = now();
	return privateJson(c, {
		user: {
			sub: user.sub,
			name: user.name,
			email: user.email,
			picture: user.picture
		},
		streak: streakFrom(await sessionDays(db, user.sub)).current,
		seeded: Boolean(row.seeded_at),
		settings,
		newLeftToday: Math.max(0, settings.newPerDay - await newCardsSince(db, user.sub, dayStart(c.req.query("dayStart"), t))),
		capabilities: {
			database: true,
			files: Boolean(c.env.FILES),
			auth: mode === "freebuff" || mode === "session" ? mode : "development",
			tutor: Boolean(c.env.TUTOR_API_KEY || c.env.FIREWORKS_API_KEY || c.env.OPENAI_API_KEY)
		}
	});
});
account.get("/stats", async (c) => {
	const db = c.get("db");
	const owner = c.get("user").sub;
	const since = now() - 72576e5;
	const [totals, mastered, cards, days, recent, decks, missed] = await db.batch([
		db.prepare(`SELECT COUNT(*) AS n, COALESCE(SUM(duration_ms), 0) AS ms FROM sessions WHERE owner_sub = ?`).bind(owner),
		db.prepare(`SELECT COUNT(*) AS n FROM card_progress WHERE owner_sub = ? AND mastery >= 80`).bind(owner),
		db.prepare(`SELECT COUNT(*) AS n FROM cards WHERE owner_sub = ?`).bind(owner),
		db.prepare(`SELECT date(created_at / 1000, 'unixepoch') AS day, COUNT(*) AS n, SUM(score) AS s, SUM(total) AS t FROM sessions WHERE owner_sub = ? AND created_at >= ? GROUP BY day ORDER BY day`).bind(owner, since),
		db.prepare(`SELECT s.*, d.title AS deck_title FROM sessions s LEFT JOIN decks d ON d.id = s.deck_id WHERE s.owner_sub = ? ORDER BY s.created_at DESC LIMIT 12`).bind(owner),
		db.prepare(`SELECT d.id, d.title, d.hue,
          (SELECT COUNT(*) FROM cards c WHERE c.deck_id = d.id) AS card_count,
          (SELECT COALESCE(AVG(COALESCE(p.mastery, 0)), 0) FROM cards c LEFT JOIN card_progress p ON p.card_id = c.id WHERE c.deck_id = d.id) AS mastery
         FROM decks d WHERE d.owner_sub = ? ORDER BY mastery DESC`).bind(owner),
		db.prepare(`${MISSED_SELECT} LIMIT 10`).bind(owner)
	]);
	const byDay = new Map(days.results.map((r) => [r.day, r]));
	const series = [];
	const cursor = /* @__PURE__ */ new Date();
	cursor.setUTCHours(0, 0, 0, 0);
	cursor.setUTCDate(cursor.getUTCDate() - 83);
	for (let i = 0; i < 84; i++) {
		const key = cursor.toISOString().slice(0, 10);
		const row = byDay.get(key);
		series.push({
			date: key,
			sessions: Number(row?.n ?? 0),
			accuracy: row && Number(row.t) ? Math.round(Number(row.s) / Number(row.t) * 100) : null
		});
		cursor.setUTCDate(cursor.getUTCDate() + 1);
	}
	const streak = streakFrom(new Set(days.results.map((r) => r.day).concat([...await sessionDays(db, owner)])));
	return privateJson(c, {
		streak: streak.current,
		longestStreak: streak.longest,
		sessions: Number(totals.results[0].n),
		cardsMastered: Number(mastered.results[0].n),
		cardsTotal: Number(cards.results[0].n),
		minutes: Math.round(Number(totals.results[0].ms) / 6e4),
		days: series,
		recent: recent.results.map(mapSession),
		missed: missed.results.map(mapCard),
		decks: decks.results.map((d) => ({
			id: d.id,
			title: d.title,
			hue: Number(d.hue),
			cardCount: Number(d.card_count),
			mastery: Math.round(Number(d.mastery))
		}))
	});
});
account.post("/account/reset", async (c) => {
	const db = c.get("db");
	const owner = c.get("user").sub;
	await clearUser(db, owner);
	await seedUser(db, owner);
	return privateJson(c, { ok: true });
});
account.delete("/account/data", async (c) => {
	await clearUser(c.get("db"), c.get("user").sub);
	return privateJson(c, { ok: true });
});
//#endregion
//#region src/worker/schedule.ts
var DAY$1 = 864e5;
var MAX_INTERVAL = 30;
/**
* The longest a card may wait, in days. With an exam date set, no interval is more
* than half the time left, so every card reviewed today comes round again before
* the exam. This is the app's own pacing rule, not one taken from the book.
*/
function longestInterval(at, examAt) {
	if (examAt === null || examAt <= at) return MAX_INTERVAL;
	return Math.min(MAX_INTERVAL, Math.max(1, (examAt - at) / DAY$1 / 2));
}
/**
* The next state of a card after one attempt. Mastery and the interval grow only
* when the card was due (or new): answering it again in the same sitting is
* recorded, but it is not spaced recall and must not push the review further out.
* A miss always counts, and makes the card due again at once.
*
* How much a right answer earns depends on how hard it was to get right. Producing
* the answer earns full credit. Picking it from four options can be a guess, so
* Learn earns half the mastery and half the interval. A Match board narrows with
* every pair, so it only holds the card until tomorrow.
*/
function advance(previous, correct, at, mode = "flashcards", examAt = null) {
	if (!correct) return {
		...previous,
		incorrect: previous.incorrect + 1,
		streak: 0,
		mastery: Math.max(0, Math.round(previous.mastery * .5)),
		nextDue: at
	};
	const counted = {
		...previous,
		correct: previous.correct + 1
	};
	if (previous.nextDue !== null && previous.nextDue > at) return counted;
	const gain = Math.max(10, Math.round((100 - previous.mastery) * .35));
	if (mode === "match") return {
		...counted,
		mastery: Math.min(100, previous.mastery + Math.round(gain / 4)),
		nextDue: at + DAY$1
	};
	const share = mode === "learn" ? .5 : 1;
	const streak = previous.streak + 1;
	const days = Math.min(MAX_INTERVAL, Math.pow(2, streak)) * share;
	return {
		...counted,
		streak,
		mastery: Math.min(100, previous.mastery + Math.round(gain * share)),
		nextDue: Math.round(at + Math.min(days, longestInterval(at, examAt)) * DAY$1)
	};
}
//#endregion
//#region src/worker/record.ts
var ID_CHUNK = 90;
var MAX_RESULTS = 500;
/** Rounds that mix decks are filed under this id rather than under one deck. */
var MIXED = "mixed";
var reply = (sessionId, score, total) => ({
	id: sessionId,
	score,
	total,
	accuracy: total ? Math.round(score / total * 100) : 0
});
/**
* Records answers as the learner gives them. The client names the round and says
* how many of its answers came before the ones in this request, so a request sent
* again after a lost reply adds nothing twice. Returns null when there is nothing
* to record, and 'gap' when answers before these never arrived.
*/
async function recordAnswers(db, owner, deckId, input) {
	const sent = (Array.isArray(input.results) ? input.results : []).filter((r) => typeof r?.cardId === "string" && typeof r.correct === "boolean").slice(0, MAX_RESULTS);
	if (sent.length === 0) return null;
	const sessionId = typeof input.id === "string" && /^[\w-]{16,64}$/.test(input.id) ? input.id : id();
	const saved = await db.prepare(`SELECT score, total FROM sessions WHERE owner_sub = ? AND id = ?`).bind(owner, sessionId).first();
	const already = Number(saved?.total ?? 0);
	const offset = Math.max(0, Math.round(Number(input.offset) || 0));
	if (offset > already) return "gap";
	const results = sent.slice(already - offset);
	if (results.length === 0) return {
		created: false,
		session: reply(sessionId, Number(saved?.score ?? 0), already)
	};
	const ids = [...new Set(results.map((r) => r.cardId))];
	const cards = /* @__PURE__ */ new Map();
	for (let i = 0; i < ids.length; i += ID_CHUNK) {
		const chunk = ids.slice(i, i + ID_CHUNK);
		const owned = await db.prepare(`SELECT c.id, c.deck_id, p.correct, p.incorrect, p.streak, p.mastery, p.next_due, p.first_seen FROM cards c LEFT JOIN card_progress p ON p.card_id = c.id
         WHERE c.owner_sub = ? ${deckId === null ? "" : "AND c.deck_id = ? "}AND c.id IN (${chunk.map(() => "?").join(",")})`).bind(owner, ...deckId === null ? [] : [deckId], ...chunk).all();
		for (const row of owned.results) {
			const seenBefore = row.correct !== null;
			cards.set(row.id, {
				deckId: row.deck_id,
				firstSeen: row.first_seen === null ? seenBefore ? 0 : null : Number(row.first_seen),
				progress: {
					correct: Number(row.correct ?? 0),
					incorrect: Number(row.incorrect ?? 0),
					streak: Number(row.streak ?? 0),
					mastery: Number(row.mastery ?? 0),
					nextDue: row.next_due === null ? null : Number(row.next_due)
				}
			});
		}
	}
	if (cards.size === 0 && !saved) return null;
	const t = now();
	const examAt = examTime(await readSettings(db, owner));
	const statements = [];
	let score = Number(saved?.score ?? 0);
	const total = already + results.length;
	for (const r of results) {
		const card = cards.get(r.cardId);
		if (!card) continue;
		if (r.correct) score++;
		const next = advance(card.progress, r.correct, t, input.mode, examAt);
		card.progress = next;
		card.firstSeen ??= t;
		statements.push(db.prepare(`INSERT INTO card_progress (card_id, owner_sub, deck_id, correct, incorrect, streak, mastery, next_due, last_seen, first_seen) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(card_id) DO UPDATE SET correct = excluded.correct, incorrect = excluded.incorrect, streak = excluded.streak, mastery = excluded.mastery, next_due = excluded.next_due, last_seen = excluded.last_seen, first_seen = excluded.first_seen`).bind(r.cardId, owner, card.deckId, next.correct, next.incorrect, next.streak, next.mastery, next.nextDue, t, card.firstSeen));
	}
	const duration = Math.max(0, Math.round(Number(input.durationMs) || 0));
	statements.push(saved ? db.prepare(`UPDATE sessions SET score = ?, total = ?, duration_ms = ? WHERE owner_sub = ? AND id = ?`).bind(score, total, duration, owner, sessionId) : db.prepare(`INSERT INTO sessions (id, owner_sub, deck_id, mode, score, total, duration_ms, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).bind(sessionId, owner, deckId ?? "mixed", input.mode, score, total, duration, t));
	if (deckId !== null) statements.push(db.prepare(`UPDATE decks SET last_studied_at = ?, last_accessed_at = ?, updated_at = ? WHERE owner_sub = ? AND id = ?`).bind(t, t, t, owner, deckId));
	else for (const deck of new Set([...cards.values()].map((card) => card.deckId))) statements.push(db.prepare(`UPDATE decks SET last_studied_at = ? WHERE owner_sub = ? AND id = ?`).bind(t, owner, deck));
	for (let i = 0; i < statements.length; i += 40) await db.batch(statements.slice(i, i + 40));
	return {
		created: !saved,
		session: reply(sessionId, score, total)
	};
}
//#endregion
//#region src/worker/routes/decks.ts
var decks = new Hono();
var MODES$1 = /* @__PURE__ */ new Set([
	"flashcards",
	"learn",
	"match"
]);
decks.get("/", async (c) => {
	return privateJson(c, { items: (await c.get("db").prepare(`${DECK_SELECT} WHERE d.owner_sub = ? ORDER BY COALESCE(d.last_studied_at, d.updated_at) DESC`).bind(now(), c.get("user").sub).all()).results.map(mapDeck) });
});
decks.post("/", async (c) => {
	const db = c.get("db");
	const owner = c.get("user").sub;
	const input = await c.req.json();
	const title = input.title?.trim().slice(0, 80);
	if (!title) return c.json({ error: "Give the deck a title." }, 400);
	const deckId = id();
	const t = now();
	const filed = (value) => value?.trim().slice(0, 80) || null;
	const statements = [db.prepare(`INSERT INTO decks (id, owner_sub, title, description, section, chapter, topic, hue, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(deckId, owner, title, input.description?.trim().slice(0, 300) || null, filed(input.section), filed(input.chapter), filed(input.topic), hueFor(title), t, t)];
	const cardIds = cleanCards(input.cards).map((card, i) => {
		const cardId = id();
		statements.push(db.prepare(`INSERT INTO cards (id, owner_sub, deck_id, term, definition, position, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`).bind(cardId, owner, deckId, card.term, card.definition, i, t + i));
		return cardId;
	});
	for (let i = 0; i < statements.length; i += 40) await db.batch(statements.slice(i, i + 40));
	return privateJson(c, {
		deck: mapDeck(await db.prepare(`${DECK_SELECT} WHERE d.owner_sub = ? AND d.id = ?`).bind(t, owner, deckId).first()),
		cards: cardIds
	}, 201);
});
decks.get("/:id", async (c) => {
	const db = c.get("db");
	const owner = c.get("user").sub;
	const deckId = c.req.param("id");
	const [deck, cards, sessions] = await db.batch([
		db.prepare(`${DECK_SELECT} WHERE d.owner_sub = ? AND d.id = ?`).bind(now(), owner, deckId),
		db.prepare(`${CARD_SELECT} WHERE c.owner_sub = ? AND c.deck_id = ? ORDER BY c.position ASC, c.created_at ASC`).bind(owner, deckId),
		db.prepare(`SELECT * FROM sessions WHERE owner_sub = ? AND deck_id = ? ORDER BY created_at DESC LIMIT 10`).bind(owner, deckId)
	]);
	if (!deck.results[0]) return c.json({ error: "Not found." }, 404);
	return privateJson(c, {
		deck: mapDeck(deck.results[0]),
		cards: cards.results.map(mapCard),
		sessions: sessions.results.map(mapSession)
	});
});
decks.post("/:id/access", async (c) => {
	if (!(await c.get("db").prepare(`UPDATE decks SET last_accessed_at = ? WHERE owner_sub = ? AND id = ?`).bind(now(), c.get("user").sub, c.req.param("id")).run()).meta.changes) return c.json({ error: "Not found." }, 404);
	return privateJson(c, { ok: true });
});
decks.patch("/:id", async (c) => {
	const db = c.get("db");
	const owner = c.get("user").sub;
	const deckId = c.req.param("id");
	const input = await c.req.json();
	const existing = await db.prepare(`SELECT * FROM decks WHERE owner_sub = ? AND id = ?`).bind(owner, deckId).first();
	if (!existing) return c.json({ error: "Not found." }, 404);
	const title = (input.title ?? existing.title).trim().slice(0, 80);
	if (!title) return c.json({ error: "Give the deck a title." }, 400);
	const description = input.description === void 0 ? existing.description : input.description?.trim().slice(0, 300) || null;
	await db.prepare(`UPDATE decks SET title = ?, description = ?, updated_at = ? WHERE owner_sub = ? AND id = ?`).bind(title, description, now(), owner, deckId).run();
	return privateJson(c, { ok: true });
});
decks.delete("/:id", async (c) => {
	const db = c.get("db");
	const owner = c.get("user").sub;
	const deckId = c.req.param("id");
	const keys = await db.prepare(`SELECT image_key FROM cards WHERE owner_sub = ? AND deck_id = ? AND image_key IS NOT NULL`).bind(owner, deckId).all();
	await db.batch([
		db.prepare(`DELETE FROM sessions WHERE owner_sub = ? AND deck_id = ?`).bind(owner, deckId),
		db.prepare(`DELETE FROM card_progress WHERE owner_sub = ? AND deck_id = ?`).bind(owner, deckId),
		db.prepare(`DELETE FROM cards WHERE owner_sub = ? AND deck_id = ?`).bind(owner, deckId),
		db.prepare(`DELETE FROM decks WHERE owner_sub = ? AND id = ?`).bind(owner, deckId)
	]);
	if (c.env.FILES && keys.results.length) await c.env.FILES.delete(keys.results.map((r) => r.image_key));
	return privateJson(c, { ok: true });
});
function cleanCards(input) {
	return (input ?? []).map((card) => ({
		term: card.term?.trim().slice(0, 300) ?? "",
		definition: card.definition?.trim().slice(0, 600) ?? ""
	})).filter((card) => card.term && card.definition).slice(0, 500);
}
decks.post("/:id/cards", async (c) => {
	const db = c.get("db");
	const owner = c.get("user").sub;
	const deckId = c.req.param("id");
	if (!await db.prepare(`SELECT id FROM decks WHERE owner_sub = ? AND id = ?`).bind(owner, deckId).first()) return c.json({ error: "Not found." }, 404);
	const cards = cleanCards((await c.req.json()).cards);
	if (cards.length === 0) return c.json({ error: "Each card needs a term and a definition." }, 400);
	const top = await db.prepare(`SELECT COALESCE(MAX(position), -1) AS p FROM cards WHERE owner_sub = ? AND deck_id = ?`).bind(owner, deckId).first();
	const t = now();
	const cardIdsDefs = cards.map((card, i) => ({
		cardId: id(),
		card,
		i
	}));
	const statements = cardIdsDefs.map(({ cardId, card, i }) => db.prepare(`INSERT INTO cards (id, owner_sub, deck_id, term, definition, position, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`).bind(cardId, owner, deckId, card.term, card.definition, (top?.p ?? -1) + 1 + i, t + i));
	statements.push(db.prepare(`UPDATE decks SET updated_at = ? WHERE owner_sub = ? AND id = ?`).bind(t, owner, deckId));
	for (let i = 0; i < statements.length; i += 40) await db.batch(statements.slice(i, i + 40));
	return privateJson(c, {
		added: cards.length,
		cards: cardIdsDefs.map((entry) => entry.cardId)
	}, 201);
});
decks.patch("/:id/cards/:cardId", async (c) => {
	const db = c.get("db");
	const owner = c.get("user").sub;
	const input = await c.req.json();
	const [card] = cleanCards([{
		term: input.term,
		definition: input.definition
	}]);
	if (!card) return c.json({ error: "Each card needs a term and a definition." }, 400);
	if (!(await db.prepare(`UPDATE cards SET term = ?, definition = ? WHERE owner_sub = ? AND id = ? AND deck_id = ?`).bind(card.term, card.definition, owner, c.req.param("cardId"), c.req.param("id")).run()).meta.changes) return c.json({ error: "Not found." }, 404);
	return privateJson(c, { ok: true });
});
decks.delete("/:id/cards/:cardId", async (c) => {
	const db = c.get("db");
	const owner = c.get("user").sub;
	const cardId = c.req.param("cardId");
	const existing = await db.prepare(`SELECT image_key FROM cards WHERE owner_sub = ? AND id = ?`).bind(owner, cardId).first();
	if (!existing) return c.json({ error: "Not found." }, 404);
	await db.batch([db.prepare(`DELETE FROM card_progress WHERE owner_sub = ? AND card_id = ?`).bind(owner, cardId), db.prepare(`DELETE FROM cards WHERE owner_sub = ? AND id = ?`).bind(owner, cardId)]);
	if (existing.image_key && c.env.FILES) await c.env.FILES.delete(existing.image_key);
	return privateJson(c, { ok: true });
});
var IMAGE_TYPES = /* @__PURE__ */ new Set([
	"image/png",
	"image/jpeg",
	"image/webp",
	"image/gif"
]);
decks.put("/:id/cards/:cardId/image", async (c) => {
	const bucket = c.env.FILES;
	if (!bucket) return c.json({
		error: "storage_missing",
		message: "No file storage is attached yet. Add R2 storage named FILES and redeploy."
	}, 503);
	const db = c.get("db");
	const owner = c.get("user").sub;
	const cardId = c.req.param("cardId");
	const existing = await db.prepare(`SELECT image_key FROM cards WHERE owner_sub = ? AND id = ?`).bind(owner, cardId).first();
	if (!existing) return c.json({ error: "Not found." }, 404);
	const file = (await c.req.formData()).get("file");
	if (!(file instanceof File) || !IMAGE_TYPES.has(file.type)) return c.json({ error: "Choose a PNG, JPEG, WebP or GIF image." }, 400);
	if (file.size > 4194304) return c.json({ error: "Images are limited to 4 MB." }, 400);
	const key = `${owner}/cards/${cardId}/${crypto.randomUUID()}`;
	await bucket.put(key, file.stream(), { httpMetadata: { contentType: file.type } });
	await db.prepare(`UPDATE cards SET image_key = ? WHERE owner_sub = ? AND id = ?`).bind(key, owner, cardId).run();
	if (existing.image_key) await bucket.delete(existing.image_key);
	return privateJson(c, { ok: true });
});
decks.delete("/:id/cards/:cardId/image", async (c) => {
	const db = c.get("db");
	const owner = c.get("user").sub;
	const cardId = c.req.param("cardId");
	const existing = await db.prepare(`SELECT image_key FROM cards WHERE owner_sub = ? AND id = ?`).bind(owner, cardId).first();
	if (!existing) return c.json({ error: "Not found." }, 404);
	await db.prepare(`UPDATE cards SET image_key = NULL WHERE owner_sub = ? AND id = ?`).bind(owner, cardId).run();
	if (existing.image_key && c.env.FILES) await c.env.FILES.delete(existing.image_key);
	return privateJson(c, { ok: true });
});
decks.get("/:id/cards/:cardId/image", async (c) => {
	const bucket = c.env.FILES;
	if (!bucket) return c.json({ error: "Not found." }, 404);
	const owner = c.get("user").sub;
	const card = await c.get("db").prepare(`SELECT image_key FROM cards WHERE owner_sub = ? AND id = ?`).bind(owner, c.req.param("cardId")).first();
	if (!card?.image_key) return c.json({ error: "Not found." }, 404);
	const object = await bucket.get(card.image_key);
	if (!object) return c.json({ error: "Not found." }, 404);
	return new Response(object.body, { headers: {
		"Content-Type": object.httpMetadata?.contentType ?? "image/jpeg",
		"Cache-Control": "private, max-age=300",
		"X-Content-Type-Options": "nosniff"
	} });
});
decks.post("/:id/sessions", async (c) => {
	const db = c.get("db");
	const owner = c.get("user").sub;
	const deckId = c.req.param("id");
	const input = await c.req.json();
	if (!input.mode || !MODES$1.has(input.mode)) return c.json({ error: "Unknown study mode." }, 400);
	if (!await db.prepare(`SELECT id FROM decks WHERE owner_sub = ? AND id = ?`).bind(owner, deckId).first()) return c.json({ error: "Not found." }, 404);
	const recorded = await recordAnswers(db, owner, deckId, {
		...input,
		mode: input.mode
	});
	if (recorded === null) return c.json({ error: "Nothing to record." }, 400);
	if (recorded === "gap") return c.json({ error: "Earlier answers in this round are missing." }, 409);
	return privateJson(c, { session: recorded.session }, recorded.created ? 201 : 200);
});
//#endregion
//#region src/worker/routes/study.ts
var study = new Hono();
var DAY = 864e5;
/** One sitting. Anything left over is still due, and is offered in the next round. */
var SITTING = 60;
var MISSED = 20;
var isNew = `p.next_due IS NULL`;
study.get("/today", async (c) => {
	const db = c.get("db");
	const owner = c.get("user").sub;
	const t = now();
	const settings = await readSettings(db, owner);
	const introduced = await newCardsSince(db, owner, dayStart(c.req.query("dayStart"), t));
	const allowance = Math.max(0, settings.newPerDay - introduced);
	const count = (where, ...args) => db.prepare(`SELECT COUNT(*) AS n FROM cards c LEFT JOIN card_progress p ON p.card_id = c.id WHERE c.owner_sub = ? AND ${where}`).bind(owner, ...args).first();
	const due = Number((await count(`p.next_due <= ?`, t))?.n ?? 0);
	const unseen = Number((await count(isNew))?.n ?? 0);
	const reviews = await db.prepare(`${CARD_SELECT} WHERE c.owner_sub = ? AND p.next_due <= ? ORDER BY p.next_due ASC, c.id ASC LIMIT ${SITTING}`).bind(owner, t).all();
	const room = Math.min(allowance, SITTING - reviews.results.length);
	const fresh = room > 0 ? (await db.prepare(`${CARD_SELECT} WHERE c.owner_sub = ? AND ${isNew} ORDER BY c.position ASC, c.deck_id ASC LIMIT ${room}`).bind(owner).all()).results : [];
	return privateJson(c, {
		cards: [...reviews.results, ...fresh].map(mapCard),
		due,
		unseen,
		newToday: Math.min(allowance, unseen)
	});
});
study.get("/missed", async (c) => {
	return privateJson(c, { cards: (await c.get("db").prepare(`${MISSED_SELECT} LIMIT ${MISSED}`).bind(c.get("user").sub).all()).results.map(mapCard) });
});
study.post("/sessions", async (c) => {
	const input = await c.req.json();
	const recorded = await recordAnswers(c.get("db"), c.get("user").sub, null, {
		...input,
		mode: "review"
	});
	if (recorded === null) return c.json({ error: "Nothing to record." }, 400);
	if (recorded === "gap") return c.json({ error: "Earlier answers in this round are missing." }, 409);
	return privateJson(c, { session: recorded.session }, recorded.created ? 201 : 200);
});
study.patch("/settings", async (c) => {
	const db = c.get("db");
	const owner = c.get("user").sub;
	const input = await c.req.json();
	const settings = await readSettings(db, owner);
	if (input.examDate !== void 0) {
		if (input.examDate !== null && !validDate(input.examDate)) return c.json({ error: "Choose a valid exam date." }, 400);
		settings.examDate = input.examDate;
	}
	if (input.newPerDay !== void 0) {
		if (typeof input.newPerDay !== "number" || !Number.isInteger(input.newPerDay) || input.newPerDay < 0 || input.newPerDay > 200) return c.json({ error: `Choose between 0 and 200 new cards a day.` }, 400);
		settings.newPerDay = input.newPerDay;
	}
	const statements = [db.prepare(`UPDATE users SET exam_date = ?, new_per_day = ? WHERE owner_sub = ?`).bind(settings.examDate, settings.newPerDay, owner)];
	const t = now();
	const examAt = examTime(settings);
	if (examAt !== null && examAt > t) {
		const share = longestInterval(t, examAt) / 30;
		statements.push(db.prepare(`UPDATE card_progress SET next_due = ROUND(? + (next_due - ?) * ?) WHERE owner_sub = ? AND next_due >= ? AND next_due <= ?`).bind(t, t, share, owner, examAt, t + 30 * DAY));
	}
	await db.batch(statements);
	return privateJson(c, settings);
});
//#endregion
//#region src/worker/routes/transfer.ts
var transfer = new Hono();
var VERSION = 1;
var MAX_DECKS = 5e3;
var MAX_CARDS = 6e4;
var MAX_IMAGE_CHARS = 25165824;
var CHUNK = 40;
var MODES = /* @__PURE__ */ new Set([
	"flashcards",
	"learn",
	"match",
	"review"
]);
var text = (value, limit = 300) => typeof value === "string" ? value.slice(0, limit).trim() : "";
var optionalText = (value, limit = 300) => text(value, limit) || null;
var count = (value) => Number.isFinite(Number(value)) ? Math.max(0, Math.round(Number(value))) : 0;
var optionalCount = (value) => value === null || value === void 0 ? null : count(value);
function image(value) {
	if (!value || typeof value !== "object") return void 0;
	const raw = value;
	if (typeof raw.data !== "string" || raw.data.length === 0 || raw.data.length > MAX_IMAGE_CHARS) return void 0;
	return {
		type: typeof raw.type === "string" ? raw.type.slice(0, 64) : "image/jpeg",
		data: raw.data
	};
}
/** Validates an uploaded backup and keeps only the fields the schema knows. */
function parseBackup(input) {
	if (!input || typeof input !== "object") throw new Error("That file is not a Stepwise backup.");
	const raw = input;
	if (raw.version !== VERSION) throw new Error("That backup was made by a different version of Stepwise.");
	const decks = Array.isArray(raw.decks) ? raw.decks : [];
	const cards = Array.isArray(raw.cards) ? raw.cards : [];
	if (decks.length === 0) throw new Error("That backup has no decks in it.");
	if (decks.length > MAX_DECKS) throw new Error(`That backup has more than ${MAX_DECKS} decks.`);
	if (cards.length > MAX_CARDS) throw new Error(`That backup has more than ${MAX_CARDS} cards.`);
	return {
		version: VERSION,
		exportedAt: count(raw.exportedAt),
		decks: decks.map((deck, index) => ({
			id: text(deck.id, 64) || `deck-${index}`,
			title: text(deck.title, 80) || "Untitled deck",
			description: optionalText(deck.description),
			section: optionalText(deck.section, 80),
			chapter: optionalText(deck.chapter, 80),
			topic: optionalText(deck.topic, 80),
			hue: count(deck.hue) || 250,
			createdAt: count(deck.createdAt),
			updatedAt: count(deck.updatedAt),
			lastAccessedAt: optionalCount(deck.lastAccessedAt),
			lastStudiedAt: optionalCount(deck.lastStudiedAt)
		})),
		cards: cards.map((card, index) => ({
			id: text(card.id, 64) || `card-${index}`,
			deckId: text(card.deckId, 64),
			term: text(card.term, 300),
			definition: text(card.definition, 600),
			position: count(card.position),
			createdAt: count(card.createdAt),
			...image(card.image) ? { image: image(card.image) } : {}
		})),
		progress: (Array.isArray(raw.progress) ? raw.progress : []).map((entry) => ({
			cardId: text(entry.cardId, 64),
			deckId: text(entry.deckId, 64),
			correct: count(entry.correct),
			incorrect: count(entry.incorrect),
			streak: count(entry.streak),
			mastery: Math.min(100, count(entry.mastery)),
			nextDue: optionalCount(entry.nextDue),
			lastSeen: optionalCount(entry.lastSeen)
		})),
		sessions: (Array.isArray(raw.sessions) ? raw.sessions : []).filter((session) => MODES.has(session.mode)).map((session) => ({
			id: text(session.id, 64),
			deckId: text(session.deckId, 64),
			mode: session.mode,
			score: count(session.score),
			total: count(session.total),
			durationMs: count(session.durationMs),
			createdAt: count(session.createdAt)
		}))
	};
}
function toBase64(bytes) {
	let binary = "";
	for (let i = 0; i < bytes.length; i += 32768) binary += String.fromCharCode(...bytes.subarray(i, i + 32768));
	return btoa(binary);
}
function fromBase64(data) {
	const binary = atob(data);
	const bytes = new Uint8Array(binary.length);
	for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
	return bytes;
}
transfer.get("/export", async (c) => {
	const db = c.get("db");
	const owner = c.get("user").sub;
	const [deckRows, cardRows, progressRows, sessionRows] = await db.batch([
		db.prepare(`SELECT * FROM decks WHERE owner_sub = ?`).bind(owner),
		db.prepare(`SELECT * FROM cards WHERE owner_sub = ?`).bind(owner),
		db.prepare(`SELECT * FROM card_progress WHERE owner_sub = ?`).bind(owner),
		db.prepare(`SELECT * FROM sessions WHERE owner_sub = ?`).bind(owner)
	]);
	const bucket = c.env.FILES;
	let budget = MAX_IMAGE_CHARS;
	let imagesSkipped = 0;
	const cards = [];
	for (const row of cardRows.results) {
		const card = {
			id: String(row.id),
			deckId: String(row.deck_id),
			term: String(row.term ?? ""),
			definition: String(row.definition ?? ""),
			position: count(row.position),
			createdAt: count(row.created_at)
		};
		if (typeof row.image_key === "string" && bucket) {
			const object = await bucket.get(row.image_key);
			if (object) {
				const encoded = toBase64(new Uint8Array(await new Response(object.body).arrayBuffer()));
				if (encoded.length <= budget) {
					budget -= encoded.length;
					card.image = {
						type: object.httpMetadata?.contentType ?? "image/jpeg",
						data: encoded
					};
				} else imagesSkipped++;
			} else imagesSkipped++;
		}
		cards.push(card);
	}
	const backup = {
		version: VERSION,
		exportedAt: now(),
		decks: deckRows.results.map((row) => ({
			id: String(row.id),
			title: String(row.title ?? ""),
			description: row.description ?? null,
			section: row.section ?? null,
			chapter: row.chapter ?? null,
			topic: row.topic ?? null,
			hue: count(row.hue),
			createdAt: count(row.created_at),
			updatedAt: count(row.updated_at),
			lastAccessedAt: optionalCount(row.last_accessed_at),
			lastStudiedAt: optionalCount(row.last_studied_at)
		})),
		cards,
		progress: progressRows.results.map((row) => ({
			cardId: String(row.card_id),
			deckId: String(row.deck_id),
			correct: count(row.correct),
			incorrect: count(row.incorrect),
			streak: count(row.streak),
			mastery: count(row.mastery),
			nextDue: optionalCount(row.next_due),
			lastSeen: optionalCount(row.last_seen)
		})),
		sessions: sessionRows.results.map((row) => ({
			id: String(row.id),
			deckId: String(row.deck_id),
			mode: row.mode,
			score: count(row.score),
			total: count(row.total),
			durationMs: count(row.duration_ms),
			createdAt: count(row.created_at)
		}))
	};
	if (imagesSkipped) backup.imagesSkipped = imagesSkipped;
	return privateJson(c, backup);
});
transfer.post("/import", async (c) => {
	const db = c.get("db");
	const owner = c.get("user").sub;
	const bucket = c.env.FILES;
	let backup;
	try {
		backup = parseBackup(await c.req.json());
	} catch (error) {
		return c.json({ error: error instanceof Error ? error.message : "That file is not a Stepwise backup." }, 400);
	}
	const t = now();
	const deckIds = /* @__PURE__ */ new Map();
	const cardIds = /* @__PURE__ */ new Map();
	const statements = [];
	backup.decks.forEach((deck, index) => {
		const deckId = id();
		deckIds.set(deck.id, deckId);
		statements.push(db.prepare(`INSERT INTO decks (id, owner_sub, title, description, section, chapter, topic, hue, last_studied_at, last_accessed_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(deckId, owner, deck.title, deck.description, deck.section, deck.chapter, deck.topic, deck.hue, deck.lastStudiedAt, deck.lastAccessedAt ?? deck.lastStudiedAt, deck.createdAt || t + index, deck.updatedAt || deck.createdAt || t + index));
	});
	let images = 0;
	let skippedCards = 0;
	for (const card of backup.cards) {
		const deckId = deckIds.get(card.deckId);
		if (!deckId || !card.term || !card.definition) {
			skippedCards++;
			continue;
		}
		const cardId = id();
		cardIds.set(card.id, cardId);
		let imageKey = null;
		if (card.image && bucket) try {
			const key = `${owner}/cards/${cardId}/${crypto.randomUUID()}`;
			await bucket.put(key, fromBase64(card.image.data), { httpMetadata: { contentType: card.image.type } });
			imageKey = key;
			images++;
		} catch (error) {
			console.error("[transfer] could not store an imported image", error);
		}
		statements.push(db.prepare(`INSERT INTO cards (id, owner_sub, deck_id, term, definition, image_key, position, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).bind(cardId, owner, deckId, card.term, card.definition, imageKey, card.position, card.createdAt || t));
	}
	let progress = 0;
	for (const entry of backup.progress) {
		const cardId = cardIds.get(entry.cardId);
		const deckId = deckIds.get(entry.deckId);
		if (!cardId || !deckId) continue;
		statements.push(db.prepare(`INSERT INTO card_progress (card_id, owner_sub, deck_id, correct, incorrect, streak, mastery, next_due, last_seen) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(cardId, owner, deckId, entry.correct, entry.incorrect, entry.streak, entry.mastery, entry.nextDue, entry.lastSeen));
		progress++;
	}
	let sessions = 0;
	for (const session of backup.sessions) {
		const deckId = session.deckId === "mixed" ? MIXED : deckIds.get(session.deckId);
		if (!deckId) continue;
		statements.push(db.prepare(`INSERT INTO sessions (id, owner_sub, deck_id, mode, score, total, duration_ms, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).bind(id(), owner, deckId, session.mode, session.score, session.total, session.durationMs, session.createdAt || t));
		sessions++;
	}
	for (let i = 0; i < statements.length; i += CHUNK) await db.batch(statements.slice(i, i + CHUNK));
	return privateJson(c, {
		decks: deckIds.size,
		cards: cardIds.size,
		progress,
		sessions,
		images,
		skippedCards
	}, 201);
});
//#endregion
//#region src/app/content/guide.ts
var GUIDE = [
	{
		slug: "how-to-use-stepwise",
		number: 1,
		title: "How to use Stepwise",
		summary: "Start early, keep one annotation hub, test yourself on every topic, and prime what you already own before exam day.",
		minutes: 4,
		sections: [
			{
				title: "Start early",
				blocks: [
					{
						kind: "p",
						text: "Use this material as early as possible while you learn the basic sciences: the first semester of your first year is not too early."
					},
					{
						kind: "p",
						text: "Stepwise is neither a textbook nor a comprehensive review, and it is not a panacea for inadequate preparation."
					},
					{
						kind: "callout",
						title: "Decide the plan and the resources early",
						text: "Make a study plan first, then decide early which resources you will use."
					}
				]
			},
			{
				title: "Make it your annotation hub",
				blocks: [{
					kind: "p",
					text: "Annotate in one place. Add material from other resources, such as class notes or comprehensive textbooks, to the same hub, so all the high-yield information you need stays in one place instead of scattered across margins and files."
				}, {
					kind: "list",
					items: [
						"Use ink colours to record where a fact came from; the book’s example is blue for Boards & Beyond and green for UWorld Step 1 Qbank.",
						"Choose highlighters that are bright and dry quickly, so they smudge and bleed through the page less.",
						"Many students de-spine the book and hole-punch it so material from other sources, including coursework, can be inserted."
					]
				}]
			},
			{
				title: "Integrate cases, flashcards and questions",
				blocks: [
					{
						kind: "p",
						text: "Reading on its own does not test comprehension. After you cover a topic, test it with cases, flash cards and questions that cover the same material."
					},
					{
						kind: "steps",
						items: [
							{
								title: "Learn",
								text: "Work the topic as one-best-answer multiple choice, the format the exam uses."
							},
							{
								title: "Flashcards",
								text: "Say the answer before you flip. If you needed a hint, mark it wrong; the review schedule is only useful if the signal is honest."
							},
							{
								title: "Match",
								text: "Finish a round of unaided recall at speed."
							}
						]
					},
					{
						kind: "p",
						text: "Keep access to more comprehensive resources for deeper review when a topic needs it."
					}
				]
			},
			{
				title: "Prime your memory",
				blocks: [{
					kind: "p",
					text: "Return to your annotated material several days before the exam. Seeing it again is a useful way to retain key associations and keep high-yield facts fresh going into the test."
				}]
			},
			{
				title: "Close the loop",
				blocks: [{
					kind: "p",
					text: "After the exam, review what was genuinely high and low yield, and use that judgement to prune the deck."
				}, {
					kind: "p",
					text: "Do not pass on exam content: examinees agree with the NBME not to disclose the specific details of copyrighted test material."
				}]
			}
		],
		takeaways: [
			"Start in your first semester; adding material as you learn is not too early.",
			"Keep one hub for high-yield facts from every source.",
			"After reading a topic, test it with cases, flashcards and questions.",
			"Several days before the exam, return to what you have annotated."
		],
		provenance: "Adapted from “How to Use This Book,” the introduction to First Aid for the USMLE Step 1 2026. The deck-and-app framing is Stepwise’s, not the book’s."
	},
	{
		slug: "lab-values",
		number: 2,
		title: "Selected USMLE laboratory values",
		summary: "Serum chemistries, CSF, hematology, urine and BMI, with conventional and SI intervals.",
		minutes: 3,
		sections: [
			{
				title: "Blood, plasma and serum",
				blocks: [{
					kind: "table",
					columns: [
						"Test",
						"Reference range",
						"SI intervals"
					],
					rows: [
						[
							"Alanine aminotransferase (ALT, GPT at 30 °C)*",
							"10–40 U/L",
							"10–40 U/L"
						],
						[
							"Alkaline phosphatase*",
							"25–100 U/L",
							"25–100 U/L"
						],
						[
							"Amylase, serum",
							"25–125 U/L",
							"25–125 U/L"
						],
						[
							"Aspartate aminotransferase (AST, GOT at 30 °C)*",
							"12–38 U/L",
							"12–38 U/L"
						],
						[
							"Bilirubin, serum (adult), total // direct",
							"0.1–1.0 mg/dL // 0.0–0.3 mg/dL",
							"2–17 μmol/L // 0–5 μmol/L"
						],
						[
							"Calcium, serum (total)*",
							"8.4–10.2 mg/dL",
							"2.1–2.6 mmol/L"
						],
						[
							"Cholesterol, serum (total)*",
							"Recommended: < 200 mg/dL",
							"< 5.2 mmol/L"
						],
						[
							"Creatinine, serum*",
							"0.6–1.2 mg/dL",
							"53–106 μmol/L"
						],
						[
							"Sodium (Na⁺)",
							"136–146 mEq/L",
							"136–146 mmol/L"
						],
						[
							"Chloride (Cl⁻)",
							"95–105 mEq/L",
							"95–105 mmol/L"
						],
						[
							"Potassium (K⁺)*",
							"3.5–5.0 mEq/L",
							"3.5–5.0 mmol/L"
						],
						[
							"Bicarbonate (HCO₃⁻)",
							"22–28 mEq/L",
							"22–28 mmol/L"
						],
						[
							"Magnesium (Mg²⁺)",
							"1.5–2 mEq/L",
							"0.75–1.0 mmol/L"
						],
						[
							"PO₂, arterial (room air)",
							"75–105 mm Hg",
							"10.0–14.0 kPa"
						],
						[
							"PCO₂, arterial (room air)",
							"33–45 mm Hg",
							"4.4–5.9 kPa"
						],
						[
							"pH, arterial",
							"7.35–7.45",
							"[H⁺] 36–44 nmol/L"
						],
						[
							"Glucose, serum, fasting*",
							"70–100 mg/dL",
							"3.8–6.1 mmol/L"
						],
						[
							"Growth hormone, arginine stimulation",
							"Fasting: < 5 ng/mL; provocative: > 7 ng/mL",
							"< 5 μg/L; > 7 μg/L"
						],
						[
							"Osmolality, serum",
							"275–295 mOsmol/kg H₂O",
							"275–295 mOsmol/kg H₂O"
						],
						[
							"Phosphorus (inorganic), serum*",
							"3.0–4.5 mg/dL",
							"1.0–1.5 mmol/L"
						],
						[
							"Prolactin, serum (hPRL)",
							"Male: < 17 ng/mL; female: < 25 ng/mL",
							"< 17 μg/L; < 25 μg/L"
						],
						[
							"Proteins, serum, total (recumbent)*",
							"6.0–7.8 g/dL",
							"60–78 g/L"
						],
						[
							"Albumin",
							"3.5–5.5 g/dL",
							"35–55 g/L"
						],
						[
							"Globulins",
							"2.3–3.5 g/dL",
							"23–35 g/L"
						],
						[
							"Thyroid-stimulating hormone, serum or plasma",
							"0.4–4.0 μU/mL",
							"0.4–4.0 mIU/L"
						],
						[
							"Urea nitrogen, serum (BUN)*",
							"7–22 mg/dL",
							"2.5–8.0 mmol/L"
						],
						[
							"Uric acid, serum*",
							"3.0–8.2 mg/dL",
							"0.18–0.48 mmol/L"
						]
					],
					note: "* Included in the biochemical profile (SMA-12)."
				}]
			},
			{
				title: "Cerebrospinal fluid",
				blocks: [{
					kind: "table",
					columns: [
						"Test",
						"Reference range",
						"SI intervals"
					],
					rows: [
						[
							"Cell count",
							"0–5/mm³",
							"0–5 × 10⁶/L"
						],
						[
							"Glucose",
							"40–70 mg/dL",
							"2.2–3.9 mmol/L"
						],
						[
							"Proteins, total",
							"< 40 mg/dL",
							"< 0.40 g/L"
						]
					]
				}]
			},
			{
				title: "Hematologic",
				blocks: [{
					kind: "table",
					columns: [
						"Test",
						"Reference range",
						"SI intervals"
					],
					rows: [
						[
							"Erythrocyte count",
							"Male: 4.3–5.9 million/mm³; female: 3.5–5.5 million/mm³",
							"4.3–5.9 × 10¹²/L; 3.5–5.5 × 10¹²/L"
						],
						[
							"Erythrocyte sedimentation rate (Westergren)",
							"Male: 0–15 mm/hr; female: 0–20 mm/hr",
							"0–15 mm/hr; 0–20 mm/hr"
						],
						[
							"Hematocrit",
							"Male: 41–53%; female: 36–46%",
							"0.41–0.53; 0.36–0.46"
						],
						[
							"Hemoglobin, blood",
							"Male: 13.5–17.5 g/dL; female: 12.0–16.0 g/dL",
							"135–175 g/L; 120–160 g/L"
						],
						[
							"Hemoglobin, plasma",
							"< 4 mg/dL",
							"< 0.62 μmol/L"
						],
						[
							"Leukocyte count",
							"4,500–11,000/mm³",
							"4.5–11.0 × 10⁹/L"
						],
						[
							"Segmented neutrophils",
							"54–62%",
							"0.54–0.62"
						],
						[
							"Band forms",
							"3–5%",
							"0.03–0.05"
						],
						[
							"Eosinophils",
							"1–3%",
							"0.01–0.03"
						],
						[
							"Basophils",
							"0–0.75%",
							"0–0.0075"
						],
						[
							"Lymphocytes",
							"25–33%",
							"0.25–0.33"
						],
						[
							"Monocytes",
							"3–7%",
							"0.03–0.07"
						],
						[
							"Mean corpuscular hemoglobin (MCH)",
							"25–35 pg/cell",
							"0.39–0.54 fmol/cell"
						],
						[
							"Mean corpuscular hemoglobin concentration (MCHC)",
							"31–36% Hb/cell",
							"4.8–5.6 mmol Hb/L"
						],
						[
							"Mean corpuscular volume (MCV)",
							"80–100 μm³",
							"80–100 fL"
						],
						[
							"Partial thromboplastin time (activated)",
							"25–40 sec",
							"25–40 sec"
						],
						[
							"Platelet count",
							"150,000–400,000/mm³",
							"150–400 × 10⁹/L"
						],
						[
							"Prothrombin time",
							"11–15 sec",
							"11–15 sec"
						],
						[
							"Reticulocyte count",
							"0.5–1.5% of RBCs",
							"0.005–0.015"
						]
					]
				}]
			},
			{
				title: "Urine",
				blocks: [{
					kind: "table",
					columns: [
						"Test",
						"Reference range",
						"SI intervals"
					],
					rows: [
						[
							"Creatinine clearance",
							"Male: 97–137 mL/min; female: 88–128 mL/min",
							"97–137 mL/min; 88–128 mL/min"
						],
						[
							"Osmolality",
							"50–1200 mOsmol/kg H₂O",
							"50–1200 mOsmol/kg H₂O"
						],
						[
							"Proteins, total",
							"< 150 mg/24 hr",
							"< 0.15 g/24 hr"
						]
					]
				}]
			},
			{
				title: "Other",
				blocks: [{
					kind: "table",
					columns: [
						"Measure",
						"Reference range",
						"SI intervals"
					],
					rows: [[
						"Body mass index (adult)",
						"19–25 kg/m²",
						"19–25 kg/m²"
					]]
				}]
			}
		],
		provenance: "Adapted from the “Selected USMLE Laboratory Values” reference tables in First Aid for the USMLE Step 1 2026."
	},
	{
		slug: "usmle-step-1-basics",
		number: 3,
		title: "USMLE Step 1: the basics",
		summary: "What the exam is, how it is built, how to register and what the score means.",
		minutes: 7,
		sections: [
			{
				title: "The test at a glance",
				blocks: [
					{
						kind: "list",
						items: [
							"8-hour exam with up to 280 multiple-choice items",
							"7 question blocks timed at 60 minutes each, up to 40 items per block",
							"45 minutes of break time, plus 15 more if you skip the tutorial",
							"Every item is one-best-answer with four or more options: no “except”, “not” or matching questions",
							"Nearly three quarters of items begin with a patient description"
						]
					},
					{
						kind: "p",
						text: "Step 1 is pass/fail. The USMLE does not publish the number of correct answers needed, but the book estimates it at roughly 60%. A number of items are experimental and unscored, so some questions will feel unreasonably hard for reasons that have nothing to do with you."
					},
					{
						kind: "callout",
						title: "One best answer, always",
						text: "Several options may be partially right. Your job is to pick the option that best answers the question or completes the statement, not the only true one."
					}
				]
			},
			{
				title: "What gets tested",
				blocks: [
					{
						kind: "p",
						text: "Items are grouped by competency, discipline and organ system. The ranges below show how often each area is tested; pathology and physiology carry the largest share by discipline, and reproductive/endocrine and respiratory/renal by system."
					},
					{
						kind: "table",
						title: "Competency",
						columns: ["Area", "Range"],
						rows: [
							["Medical knowledge: applying foundational science concepts", "60–70%"],
							["Patient care: diagnosis", "20–25%"],
							["Communication and interpersonal skills", "6–9%"],
							["Practice-based learning & improvement", "4–6%"]
						]
					},
					{
						kind: "table",
						title: "Discipline",
						columns: ["Discipline", "Range"],
						rows: [
							["Pathology", "45–55%"],
							["Physiology", "30–40%"],
							["Pharmacology", "10–20%"],
							["Microbiology", "10–20%"],
							["Gross anatomy & embryology", "10–20%"],
							["Behavioral sciences", "10–15%"],
							["Biochemistry & nutrition", "5–15%"],
							["Immunology", "5–15%"],
							["Histology & cell biology", "5–15%"],
							["Genetics", "5–10%"]
						],
						note: "Percentages can change; the USMLE publishes the current content outline."
					},
					{
						kind: "table",
						title: "Organ system",
						columns: ["System", "Range"],
						rows: [
							["Reproductive & endocrine", "12–16%"],
							["Respiratory & renal/urinary", "11–15%"],
							["Behavioral health & nervous systems/special senses", "10–14%"],
							["Blood & lymphoreticular/immune", "9–13%"],
							["Multisystem processes & disorders", "8–12%"],
							["Musculoskeletal, skin & subcutaneous tissue", "8–12%"],
							["Cardiovascular", "7–11%"],
							["Gastrointestinal", "6–10%"],
							["Social sciences: communication & interpersonal skills", "6–9%"],
							["Biostatistics & epidemiology/population health", "4–6%"],
							["Human development", "1–3%"]
						]
					}
				]
			},
			{
				title: "How the computer-based test works",
				blocks: [
					{
						kind: "list",
						items: [
							"A running question list sits on the left of the screen; a countdown timer sits in the lower left.",
							"You can mark questions for review, highlight or cross out text, and write yourself notes.",
							"The “Lab” icon opens normal values by group: blood, cerebrospinal, hematologic, and sweat and urine. The window can cover the question, so memorising common values saves time.",
							"Text magnification and reverse colour (white on black) are available if you need them.",
							"Keyboard shortcuts: the letter keys pick answer choices, Esc closes the calculator and notes windows.",
							"Heart sounds appear as media items, sometimes with a digital stethoscope you place on a torso. Test the headphones during the tutorial even if you skip the rest."
						]
					},
					{
						kind: "callout",
						title: "The lab window is in the exam",
						text: "Hb, WBC, calcium, sodium and potassium are worth knowing: the three lab-values decks cover those values."
					},
					{
						kind: "p",
						text: "Nothing personal goes into the testing room: no phones, watches, tablets or calculators, and no books, notes or pens. Most centres give you a locker for snacks and belongings outside the secure area, and laminated note boards with a dry-erase pen inside it."
					}
				]
			},
			{
				title: "Time and breaks",
				blocks: [{
					kind: "p",
					text: "The computer shows only how much time is left in the current block, not the day. Pace yourself at about 90 seconds per question, and track your own break time: nothing warns you when it runs out."
				}, {
					kind: "list",
					items: [
						"Unused time at the end of a block is added to your break, but skipping the tutorial is the reliable way to gain 15 minutes.",
						"Once you start a new block you cannot break until it ends; doing so is recorded as an unauthorised break.",
						"Checking out of and back into the secure room costs a few minutes (fingerprints, pocket checks, metal detector), so budget for it.",
						"If you finish a block and do not click through within 30 seconds, the exam puts you into a break automatically."
					]
				}]
			},
			{
				title: "Registration and scheduling",
				blocks: [
					{
						kind: "p",
						text: "Apply through the NBME and choose one of 12 overlapping three-month eligibility periods. Your school certifies the photo ID form, then the NBME sends a scheduling permit with your USMLE ID, your eligibility period, your scheduling number and your candidate identification number (CIN)."
					},
					{
						kind: "list",
						items: [
							"Book Prometric as soon as the permit arrives: dates are first-come, first-served.",
							"Reschedule at least 46 calendar days ahead to avoid a fee, and keep the new date inside your three-month period.",
							"Arrive 30 minutes before your appointment; more than 30 minutes late and you cannot sit the exam.",
							"Bring the permit and an unexpired government photo ID whose name matches it exactly. You will copy your CIN onto the note board.",
							"Results take three to four weeks, and pass rates have fallen across all groups since 2020."
						]
					},
					{
						kind: "p",
						text: "Testing agencies: the NBME (www.nbme.org) runs the USMLE, and the ECFMG (www.ecfmg.org) is the agency for foreign medical graduates. Special situations, including test accommodations, are covered in the book’s online Section I supplement."
					}
				]
			},
			{
				title: "Scoring and practice tests",
				blocks: [
					{
						kind: "p",
						text: "Step 1 moved to pass/fail on 26 January 2022. A failing report shows how far you were from the passing standard plus content-area feedback comparing you with low-pass examinees; a passing report shows only the result and the topic breakdown of your form."
					},
					{
						kind: "table",
						title: "Pass rates, 2023–2024",
						columns: [
							"Group",
							"2023",
							"2024"
						],
						rows: [
							[
								"Allopathic first takers",
								"92%",
								"91%"
							],
							[
								"Allopathic repeaters",
								"70%",
								"70%"
							],
							[
								"Osteopathic first takers",
								"87%",
								"86%"
							],
							[
								"IMG first takers",
								"72%",
								"73%"
							],
							[
								"IMG repeaters",
								"47%",
								"52%"
							],
							[
								"Total US/Canadian",
								"90%",
								"88%"
							],
							[
								"IMG total",
								"68%",
								"70%"
							],
							[
								"All Step 1 examinees",
								"80%",
								"80%"
							]
						]
					},
					{
						kind: "p",
						text: "The CBSE is a shorter practice exam (four blocks of 50) that many schools use to judge readiness; the CBSSA offers six forms of 200 items, either standard-paced at 75 minutes per section or self-paced in five hours. Newer forms resemble the real exam most closely, but no NBME assessment contains live USMLE questions, and the interface is not the real one."
					}
				]
			}
		],
		takeaways: [
			"Seven 60-minute blocks, 280 items, 45 minutes of break: about 90 seconds a question.",
			"Pathology and physiology carry the most weight; so do reproductive/endocrine and respiratory/renal.",
			"Normal lab values are one click away on test day, but knowing them saves minutes.",
			"Step 1 is pass/fail, and the estimated cut is around 60% correct."
		],
		provenance: "Adapted from “Guide to Efficient Exam Preparation,” Section I of First Aid for the USMLE Step 1 2026. App-specific framing is Stepwise’s, not the book’s."
	},
	{
		slug: "learning-strategies",
		number: 4,
		title: "Learning strategies that work",
		summary: "Practice testing and spaced repetition do most of the work. Rereading and highlighting do very little.",
		minutes: 5,
		sections: [
			{
				title: "The two high-efficacy strategies",
				blocks: [
					{
						kind: "p",
						text: "Practice testing, or retrieval practice, has the highest efficacy in the book’s table. Effortful recall does not just show you what you do not know; it strengthens long-term retention directly, and the harder the retrieval, the bigger the gain. The number of boards-style questions a student completes correlates with Step 1 performance."
					},
					{
						kind: "p",
						text: "Test with interleaving: mix topics within a session instead of finishing all of cardiology before touching dermatology. Massed blocks feel intuitive, but interleaving correlates with longer-term retention and better problem solving. Flashcards shuffled out of order give you the same benefit; reading through a Q&A without answering does not."
					},
					{
						kind: "p",
						text: "Distributed practice, or spaced repetition, is the opposite of cramming: review at intervals that stretch from days to weeks to months. Massed study feels more productive and fades faster. Flash cards combine the two: the app spaces the reviews, and each card is a retrieval test."
					},
					{
						kind: "callout",
						title: "Do not drown in cards",
						text: "Fifty new cards per lecture is not sustainable, and thousands of cards become their own full-time job. Keep your own cards to high-yield gaps, check them against a trusted source, and otherwise use cards someone has curated."
					}
				]
			},
			{
				title: "The middle tier",
				blocks: [
					{
						kind: "p",
						text: "Mnemonics — acronyms, keywords, mental imagery — beat rote memorisation on memorisation-heavy, keyword-friendly topics. They may not produce lasting retention alone, so pair them with spaced retrieval. Make your own when the material is simple; use pre-made ones when accuracy is hard to guarantee."
					},
					{
						kind: "p",
						text: "Elaborative interrogation and self-explanation mean asking why a fact is true and explaining it to yourself. Against rereading, they improve both recall and problem solving, which is why they suit dense lists of facts."
					},
					{
						kind: "p",
						text: "Concept mapping — boxes for concepts, lines for relationships — may beat writing summaries, but the evidence is mixed and the effect is small."
					}
				]
			},
			{
				title: "The low-efficacy habits",
				blocks: [
					{
						kind: "list",
						items: [
							"Rereading is the most common method among students and has not been shown to correlate with GPA.",
							"Highlighting and underlining are passive, and lower-performing students are more likely to rely on them.",
							"Summarisation helps free recall and essays more than the recognition questions this exam asks."
						]
					},
					{
						kind: "table",
						title: "Strategies by efficacy",
						columns: [
							"Strategy",
							"Efficacy",
							"Book examples"
						],
						rows: [
							[
								"Practice testing (retrieval)",
								"High",
								"UWorld, USMLE-Rx QMax, Amboss, NBME self-assessments"
							],
							[
								"Distributed practice (spacing)",
								"High",
								"Anki, Firecracker, Osmosis"
							],
							[
								"Mnemonics",
								"Moderate",
								"Sketchy, Picmonic, AI-generated or self-made"
							],
							[
								"Elaborative interrogation / self-explanation",
								"Moderate",
								"“Why” questions, self-explanation"
							],
							[
								"Concept mapping",
								"Moderate",
								"Coggle, XMind, MindNode"
							],
							[
								"Rereading",
								"Low",
								"—"
							],
							[
								"Highlighting / underlining",
								"Low",
								"—"
							],
							[
								"Summarisation",
								"Low",
								"—"
							]
						]
					},
					{
						kind: "callout",
						title: "The real foundation",
						text: "Whatever mix you choose, the knowledge you build during your basic science years is the most important resource for Step 1. The decks are where that knowledge should accumulate."
					}
				]
			}
		],
		takeaways: [
			"Answer questions; do not read answers. Retrieval is the mechanism.",
			"Mix topics in a session; massed blocks feel better and retain worse.",
			"Space reviews over days and weeks instead of cramming them.",
			"Keep cards scarce and high yield; a curated deck beats a huge one."
		],
		provenance: "Adapted from “Guide to Efficient Exam Preparation,” Section I of First Aid for the USMLE Step 1 2026. App-specific framing is Stepwise’s, not the book’s."
	},
	{
		slug: "timeline-for-study",
		number: 5,
		title: "Timeline for study",
		summary: "Start in year one, plan backwards from the test date, and spend the last week on review and sleep.",
		minutes: 8,
		sections: [
			{
				title: "Before you start",
				blocks: [{
					kind: "p",
					text: "Preparation begins when you enter medical school, not when dedicated time begins. Organise and study from the first semester so that the foundation is already there. Customise the plan to your own gaps and start with your weakest subject."
				}]
			},
			{
				title: "Make a schedule",
				blocks: [{
					kind: "p",
					text: "Map a schedule that fits your goals, your vacation time, your coursework and your life. Decide whether you prefer study spread across months or concentrated into long days at the end, then factor in how you have handled standardised exams before. Ask students a year ahead of you, especially ones with similar habits, for their schedules."
				}, {
					kind: "list",
					items: [
						"US schools typically allow four to eight weeks of dedicated preparation.",
						"Keep one catch-up day a week, and do not let it become a reason to fall behind.",
						"Revise the plan regularly against your actual progress.",
						"Study at a realistic level of detail: reading a full anatomy text in a few days is not a plan.",
						"Protect sleep, food and exercise, and avoid comparing your schedule with your peers’ schedules."
					]
				}]
			},
			{
				title: "Years prior",
				blocks: [{
					kind: "p",
					text: "Shelf exam scores correlate strongly with later Step 1 performance, as do undergraduate science GPA and MCAT scores. Buy your main review resources early in first year and use them alongside coursework, so the books are familiar and annotated by the time dedicated study starts."
				}]
			},
			{
				title: "Months prior",
				blocks: [{
					kind: "list",
					items: [
						"Check test dates and the application process; request accommodations as early as possible if you need them.",
						"Simulate a full-length exam under real conditions before dedicated study begins.",
						"Plan to finish at least one question bank, and leave time to redo missed and flagged questions — which can be half the bank.",
						"Do blocks under timed conditions; avoid tutor mode until you can finish blocks on pace."
					]
				}]
			},
			{
				title: "Dedicated weeks",
				blocks: [{
					kind: "p",
					text: "Go in with a working plan. Start with a full-length simulation: one NBME CBSSA plus the free NBME questions, or seven randomised blocks from a commercial bank. Reviewing a block properly can take two hours or more, so budget for it, and let the feedback decide what you study next."
				}, {
					kind: "callout",
					title: "The last two weeks",
					text: "Shift from learning new material to review, practice questions and endurance. Keep your confidence: the final stretch is about consolidating what you have, not discovering what you have not."
				}]
			},
			{
				title: "The final week",
				blocks: [{
					kind: "list",
					items: [
						"Sleep on the schedule you will use on test day and start waking at that hour.",
						"Review the CBT tutorial once more and confirm your date and time with Prometric.",
						"Check your CIN, your photo ID and the name match between them.",
						"Confirm the centre location, the route, parking and public transport, and check the closures page.",
						"Plan lunch and pack what you need for the break."
					]
				}]
			},
			{
				title: "Day before and morning of",
				blocks: [{
					kind: "p",
					text: "Rest. Review only short-term material you already know; at this point reviewing familiar material is more effective than trying to learn something new. Do not change your routine or your caffeine, and do not go to bed hours earlier than usual; that is a common cause of a sleepless night."
				}, {
					kind: "p",
					text: "Eat a normal breakfast, wear loose clothing with few pockets, and arrive 30 minutes early — not much earlier, which only builds anxiety. Test the headphones during the tutorial. If you are ill, reschedule: the centre may stop your exam if you are visibly unwell, and an incomplete attempt still counts toward your limit."
				}]
			},
			{
				title: "After the test",
				blocks: [{
					kind: "p",
					text: "Relax regardless of how it felt; most examinees pass, and uncertainty afterwards is normal. Expect a few days of re-entry, and send the book’s authors feedback if you have it. Results arrive in three to four weeks."
				}]
			}
		],
		takeaways: [
			"Begin in first year; dedicated time is for consolidation, not first contact.",
			"Build the plan backwards from the test date, with one catch-up day a week.",
			"Simulate full-length exams early and let the feedback set your priorities.",
			"In the last week: sleep, confirm logistics, review what you know."
		],
		provenance: "Adapted from “Guide to Efficient Exam Preparation,” Section I of First Aid for the USMLE Step 1 2026. App-specific framing is Stepwise’s, not the book’s."
	},
	{
		slug: "study-materials",
		number: 6,
		title: "Study materials",
		summary: "Fewer, better resources. Use questions to find conceptual gaps, and treat AI as a supplement.",
		minutes: 6,
		sections: [
			{
				title: "Choosing review books",
				blocks: [{
					kind: "p",
					text: "Quality varies widely. Some books are too detailed to finish, some question books have not been updated for years, and some banks test a level of detail the exam does not. Read reviews, look through the book before buying, and weigh opinions against each other."
				}, {
					kind: "list",
					items: [
						"If a book is not working, stop using it, however well rated or expensive it was.",
						"There is no perfect book for most subjects; students differ in what format they can use.",
						"Charts and diagrams suit physiology and biochemistry; tables and outlines suit microbiology.",
						"Series books share a style, which may not suit every subject; check how recent each edition really is.",
						"Supplement with your own notes from question banks and coursework."
					]
				}]
			},
			{
				title: "Question banks and practice tests",
				blocks: [{
					kind: "p",
					text: "Subscribe to at least one high-quality question bank. Practice exams are usually shorter and less clinical than the real thing. Use them for information about your strengths and weaknesses: they show which concepts are weak and how your test-taking holds up under time."
				}, {
					kind: "p",
					text: "After a practice test, go through every question and every answer choice, right or wrong. Knowing why a distractor is wrong matters as much as knowing why the answer is right. Do not panic at a low score; many questions are built to distract. Feed the misses and the guesses into your catch-up days."
				}]
			},
			{
				title: "Apps and AI",
				blocks: [
					{
						kind: "p",
						text: "Apps make short review sessions possible away from a desk, and most major resources have one. AI is now a practical study companion, but it is a supplement to question banks and spaced repetition, not a replacement."
					},
					{
						kind: "list",
						items: [
							"Tailored mnemonics: “Create a food-related mnemonic for remembering adverse effects 1, 2 and 3 of drug A.”",
							"Compression: “Summarise this lecture into bullet points and cut the length by 80%.”",
							"Simplification: “Explain the complement pathway step by step, as if to a first-year student.”",
							"Exam-style items: “Write three multiple-choice questions, one vignette-style, on how renal tubular acidosis is tested.”",
							"Case practice: “Give me an exercise analysing acid–base disorders with Winter’s formula, with worked steps.”",
							"Planning: “Prepare a schedule to review this book over four weeks.”"
						]
					},
					{
						kind: "callout",
						title: "Check everything",
						text: "AI output can be inaccurate, outdated or biased. Cross-check facts against a trusted resource, and keep the actual retrieval work — questions and cards — in your own hands."
					}
				]
			},
			{
				title: "What to limit",
				blocks: [{
					kind: "p",
					text: "Textbooks and course syllabi are poor Step 1 review: textbooks carry detail the exam does not test (dosages, complex structures), and syllabi reflect individual faculty emphases and vary between schools. Use them to fill a specific gap, not as your main pass through the material."
				}]
			}
		],
		takeaways: [
			"Pick few resources and finish them; drop anything that is not working.",
			"Review every answer choice, not just the ones you missed.",
			"Use AI for mnemonics, summaries and practice items — then verify.",
			"Keep textbooks and syllabi for targeted gaps only."
		],
		provenance: "Adapted from “Guide to Efficient Exam Preparation,” Section I of First Aid for the USMLE Step 1 2026. App-specific framing is Stepwise’s, not the book’s."
	},
	{
		slug: "test-taking-strategies",
		number: 7,
		title: "Test-taking strategies",
		summary: "Pace at a minute a question, never leave a blank, and know whether you are a good second-guesser.",
		minutes: 4,
		sections: [
			{
				title: "Pacing",
				blocks: [{
					kind: "p",
					text: "Seven hours for up to 280 questions works out to about 90 seconds each, and 40 questions in a 60-minute block. Follow the one-minute rule: if you are still unsure after a minute, mark the question, make an educated guess and move on. That leaves roughly 20 minutes at the end to revisit everything you marked."
				}, {
					kind: "p",
					text: "Pacing errors have hurt well-prepared examinees. Keep an eye on the clock throughout, and remember that some items are experimental and unscored, which can make them feel unreasonably difficult."
				}]
			},
			{
				title: "Approaching a question",
				blocks: [{
					kind: "p",
					text: "One useful technique is triage: label each question easy, workable or impossible, answer every easy one, resolve the workable ones in reasonable time, and guess quickly on the impossible ones."
				}, {
					kind: "p",
					text: "Another is to skim the answer choices for context, read the lead-in sentence at the end of the stem, then read the passage for only the information that bears on the question. That helps most on long vignettes. Try both on practice exams; if you freeze, take 30 seconds to reset rather than pushing through in a fog."
				}]
			},
			{
				title: "Guessing and changing answers",
				blocks: [{
					kind: "list",
					items: [
						"There is no penalty for a wrong answer, so never leave a question blank: eliminate, then guess.",
						"Studies show answer changes go from wrong to right more often than from right to wrong.",
						"Question banks report how many changes you made in each direction; use that to judge your own second-guessing.",
						"Go with your first hunch unless you know from that data that you are a good second-guesser.",
						"With spare time, reread the stem to check you did not misread the question rather than second-guessing the medicine."
					]
				}]
			}
		],
		takeaways: [
			"One minute per question; mark, guess and move.",
			"Triage: easy, workable, impossible — and never leave a blank.",
			"Go with your first hunch unless you know you are a good second-guesser.",
			"Keep 20 minutes for marked questions."
		],
		provenance: "Adapted from “Guide to Efficient Exam Preparation,” Section I of First Aid for the USMLE Step 1 2026. App-specific framing is Stepwise’s, not the book’s."
	},
	{
		slug: "clinical-vignettes",
		number: 8,
		title: "Clinical vignette strategies",
		summary: "Vignettes describe classic presentations. Read the lead-in first and assume every detail matters.",
		minutes: 3,
		sections: [{
			title: "What a vignette is",
			blocks: [{
				kind: "p",
				text: "A clinical vignette is a short description of a patient: demographics, presenting symptoms, signs and often a list of examination or laboratory findings. Step 1 has become increasingly clinical, and nearly three quarters of items open with a patient description, so be prepared to read quickly and think on your feet."
			}, {
				kind: "p",
				text: "A pseudovignette ends in a declarative recall question that does not need the case at all. Question writers try to avoid them, so treat every detail as necessary until proven otherwise."
			}]
		}, {
			title: "How to read one",
			blocks: [{
				kind: "list",
				items: [
					"Expect the classic presentation of a disease, not a zebra: malar rash for lupus, nuchal rigidity for meningitis.",
					"Look for cardinal signs and symptoms rather than buzzwords.",
					"Use the labs and examination findings to rule diagnoses in or out; sometimes they give the answer away.",
					"The diagnosis is often stated near the end, with the question asking about a related aspect — do not stop reading once you have named the disease.",
					"Skim the choices and lead-in first if the stem is long, but not so fast that you misread what is being asked."
				]
			}]
		}],
		takeaways: [
			"Assume every line of the vignette is there for a reason.",
			"Classic presentations, cardinal findings, no buzzwords.",
			"Read the lead-in before the long stem when time is tight.",
			"The question often asks about the disease after you have diagnosed it."
		],
		provenance: "Adapted from “Guide to Efficient Exam Preparation,” Section I of First Aid for the USMLE Step 1 2026. App-specific framing is Stepwise’s, not the book’s."
	},
	{
		slug: "if-you-think-you-failed",
		number: 9,
		title: "If you think you failed",
		summary: "Most examinees who feel unsure passed. Know the retake rules and keep your materials.",
		minutes: 2,
		sections: [{
			title: "First, the odds",
			blocks: [{
				kind: "p",
				text: "Feeling unsure after the exam is normal, and the majority of examinees pass. Results arrive in three to four weeks."
			}]
		}, {
			title: "If you need to retake",
			blocks: [{
				kind: "list",
				items: [
					"Save and organise your materials: review books, practice tests, notes and your decks.",
					"Learn the reapplication procedure, including deadlines and available dates.",
					"You may take Step 1 no more than three times in 12 months, with four attempts allowed in total.",
					"A fourth attempt must be at least 12 months after your first and at least 6 months after your most recent.",
					"If you passed, you cannot retake; check both your school’s and the NBME’s policies.",
					"Use the performance profile in a failing report to target weak areas without abandoning high-yield subjects.",
					"If anxiety becomes a problem, get counselling rather than pushing through alone."
				]
			}, {
				kind: "callout",
				title: "An incomplete exam still counts",
				text: "Once you enter your CIN the exam has started. Leaving early or skipping a block means no score is reported, and the attempt still counts toward your limit."
			}]
		}],
		takeaways: [
			"Uncertainty after the exam is normal; most people pass.",
			"Four attempts total, at most three in 12 months.",
			"A failing report tells you which content areas to target.",
			"Keep your materials and your decks either way."
		],
		provenance: "Adapted from “Guide to Efficient Exam Preparation,” Section I of First Aid for the USMLE Step 1 2026. App-specific framing is Stepwise’s, not the book’s."
	},
	{
		slug: "approaching-the-organ-systems",
		number: 10,
		title: "Approaching the organ systems",
		summary: "The second half of the book is organised by organ system, each with the same five subsections. Here is how to work through them.",
		minutes: 4,
		sections: [
			{
				title: "One framework, repeated per system",
				blocks: [
					{
						kind: "p",
						text: "The high-yield facts are divided into the major organ systems. Within each organ system are several subsections, including embryology, anatomy, physiology, pathology and pharmacology."
					},
					{
						kind: "p",
						text: "As you progress through an organ system, refer back to information in the previous subsections. That is how the basic science subsections become a vertically integrated framework for learning rather than five separate subjects."
					},
					{
						kind: "table",
						title: "The organ systems, in book order",
						columns: ["System"],
						rows: [
							["Cardiovascular"],
							["Endocrine"],
							["Gastrointestinal"],
							["Hematology and Oncology"],
							["Musculoskeletal, Skin, and Connective Tissue"],
							["Neurology and Special Senses"],
							["Psychiatry"],
							["Renal"],
							["Reproductive"],
							["Respiratory"]
						]
					},
					{
						kind: "p",
						text: "Each system becomes its own deck in Stepwise. The cards are grouped by subsection, so a system can be studied as one integrated module or subsection by subsection."
					}
				]
			},
			{
				title: "Embryology",
				blocks: [{
					kind: "p",
					text: "Relevant embryology is included in each organ system subsection. It tends to correspond well with the relevant anatomy, especially with regard to congenital malformations."
				}]
			},
			{
				title: "Anatomy",
				blocks: [
					{
						kind: "p",
						text: "Several topics fall under this heading, including gross anatomy, histology and neuroanatomy. Do not memorise all the small details, but do not ignore anatomy altogether: review what you have already learned and what you wish you had learned."
					},
					{
						kind: "p",
						text: "Many questions require two or more steps. The first is to identify a structure on an anatomic cross section, electron micrograph or photomicrograph; the second may require its clinical significance. While studying, emphasise clinically relevant material."
					},
					{
						kind: "list",
						items: [
							"Gross and radiologic anatomy related to specific diseases, such as Pancoast tumor and Horner syndrome.",
							"Traumatic injuries, such as fractures and sensory or motor nerve deficits.",
							"Procedures, such as lumbar puncture, and common surgeries, such as cholecystectomy.",
							"Basic anatomy at key levels, such as a sagittal brain MRI or an axial CT of the midthorax, abdomen and pelvis.",
							"Basic neuroanatomy, especially pathways, blood supply and functional anatomy, along with its neuropathology and neurophysiology, which have good yield."
						]
					},
					{
						kind: "callout",
						title: "Images in the book are not a blueprint",
						text: "Many of the photographic images are for illustrative purposes and are not necessarily reflective of Step 1 emphasis."
					}
				]
			},
			{
				title: "Physiology",
				blocks: [
					{
						kind: "p",
						text: "Physiology is broad and concept oriented, so it does not lend itself as well to fact-based review. Graphs and diagrams are often the best study aids, especially given the number of questions that require interpreting them."
					},
					{
						kind: "p",
						text: "Learn to apply basic physiologic relationships in a variety of ways, such as the Fick equation and clearance equations. Complex calculations are seldom required, but simple calculations and key relationships are important to grasp."
					},
					{
						kind: "p",
						text: "Hormones are the focus of many questions: learn where, why and how they are synthesised and released, their regulatory mechanisms and their sites of action."
					},
					{
						kind: "p",
						text: "Much of the tested physiology is clinically relevant and involves physiologic changes associated with pathologic processes, such as changes in pulmonary function with COPD. Review the physiologic changes found with common pathologies of the major organ systems, including the heart, lungs, kidneys, GI tract and endocrine glands."
					}
				]
			},
			{
				title: "Pathology",
				blocks: [
					{
						kind: "p",
						text: "Pathology questions are difficult to prepare for because of the volume of material. Review the underlying physiology, the basic principles and the hallmark characteristics of the key diseases."
					},
					{
						kind: "p",
						text: "Knowing only buzzword associations is no longer sufficient. Recognise the clinical descriptions of high-yield physical exam findings, the classic presenting signs and symptoms, and the associated laboratory findings."
					},
					{
						kind: "list",
						items: [
							"Delve into the signs, symptoms and pathophysiology of diseases with high prevalence in the United States, such as alcohol use disorder, diabetes, hypertension, heart failure, ischemic heart disease and infectious disease.",
							"Be prepared to think one step beyond the simple diagnosis, to treatment or complications.",
							"When a question includes a photomicrograph or gross specimen, read the question and choices carefully before looking at the illustration; the history helps identify the process.",
							"Pay attention to clues such as age, sex, ethnicity, occupation, recent activities and exposures, and specialised lab tests."
						]
					}
				]
			},
			{
				title: "Pharmacology",
				blocks: [
					{
						kind: "p",
						text: "Learn the key drugs and their characteristics, including mechanisms, clinical use and important adverse effects. Focus on the prototype drugs in each class, avoid memorising obscure derivatives, and learn the classic and distinguishing toxicities of the major drugs."
					},
					{
						kind: "callout",
						title: "Skip dosages and brand names",
						text: "Drug dosages and brand names are not worth memorising for this exam."
					},
					{
						kind: "p",
						text: "Reviewing associated biochemistry, physiology and microbiology is useful while studying pharmacology. There is a strong emphasis on autonomic, CNS, antimicrobial and cardiovascular agents as well as NSAIDs, and newer drugs on the market are fair game."
					}
				]
			}
		],
		takeaways: [
			"Every organ system repeats the same five subsections; read them against each other.",
			"Anatomy questions usually take two steps: name the structure, then explain its clinical significance.",
			"Physiology is concept- and graph-based; hormones and pathologic changes are high yield.",
			"Pathology rewards classic presentations and labs, not buzzwords alone."
		],
		provenance: "Adapted from “Approaching the Organ Systems,” the introduction to Section III of First Aid for the USMLE Step 1 2026. The deck mapping described in the first section is Stepwise’s framing, not the book’s."
	}
];
//#endregion
//#region src/worker/routes/tutor.ts
var tutor = new Hono();
var DAY_LIMIT = 60;
var MAX_CHARS = 2e3;
var MAX_TOKENS = 700;
var TIMEOUT_MS = 45e3;
var DEFAULT_BASE_URL = "https://api.fireworks.ai/inference/v1";
var STOP = /* @__PURE__ */ new Set([
	"about",
	"after",
	"again",
	"against",
	"also",
	"answer",
	"another",
	"because",
	"before",
	"being",
	"between",
	"could",
	"does",
	"doing",
	"during",
	"every",
	"explain",
	"from",
	"have",
	"having",
	"into",
	"just",
	"know",
	"like",
	"more",
	"most",
	"much",
	"need",
	"only",
	"other",
	"please",
	"question",
	"really",
	"should",
	"since",
	"some",
	"such",
	"than",
	"that",
	"their",
	"them",
	"then",
	"there",
	"these",
	"they",
	"thing",
	"think",
	"this",
	"those",
	"through",
	"under",
	"until",
	"very",
	"want",
	"well",
	"were",
	"what",
	"when",
	"where",
	"which",
	"while",
	"will",
	"with",
	"would",
	"your",
	"quiz",
	"cards",
	"card",
	"deck",
	"decks"
]);
var today = () => (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
/** The key, model and endpoint, from the server environment only. */
function config(env) {
	const key = (env.TUTOR_API_KEY ?? env.FIREWORKS_API_KEY ?? env.OPENAI_API_KEY ?? "").trim() || void 0;
	const baseUrl = (env.TUTOR_BASE_URL ?? DEFAULT_BASE_URL).trim().replace(/\/+$/, "");
	return {
		key,
		model: (env.TUTOR_MODEL ?? "").trim(),
		baseUrl
	};
}
function keywords(text) {
	const words = /* @__PURE__ */ new Set();
	for (const word of text.toLowerCase().match(/[a-z][a-z-]{3,}/g) ?? []) {
		if (!STOP.has(word)) words.add(word);
		if (words.size === 6) break;
	}
	return [...words];
}
/** Only real turns from the client, capped so one request cannot be expensive. */
function clean(messages) {
	if (!Array.isArray(messages)) return [];
	const out = [];
	for (const item of messages.slice(-12)) {
		const role = item?.role;
		const content = item?.content;
		if (role !== "user" && role !== "assistant" || typeof content !== "string") continue;
		const text = content.trim().slice(0, MAX_CHARS);
		if (text) out.push({
			role,
			content: text
		});
	}
	return out;
}
async function messagesToday(db, owner) {
	const row = await db.prepare(`SELECT messages FROM tutor_usage WHERE owner_sub = ? AND day = ?`).bind(owner, today()).first();
	return {
		count: row ? Number(row.messages) : 0,
		exists: Boolean(row)
	};
}
/** One statement either way, so the same SQL runs on D1 and on MySQL. */
async function countMessage(db, owner, usage) {
	const day = today();
	if (usage.exists) await db.prepare(`UPDATE tutor_usage SET messages = messages + 1 WHERE owner_sub = ? AND day = ?`).bind(owner, day).run();
	else await db.prepare(`INSERT INTO tutor_usage (owner_sub, day, messages) VALUES (?, ?, 1)`).bind(owner, day).run();
}
async function ground(db, owner, question) {
	const decks = await db.prepare(`SELECT d.title, d.section, d.chapter,
        (SELECT COUNT(*) FROM cards c WHERE c.deck_id = d.id AND c.owner_sub = d.owner_sub) AS n,
        (SELECT COUNT(*) FROM cards c LEFT JOIN card_progress p ON p.card_id = c.id
          WHERE c.deck_id = d.id AND c.owner_sub = d.owner_sub AND p.next_due <= ?) AS due
       FROM decks d WHERE d.owner_sub = ? ORDER BY d.updated_at DESC LIMIT 40`).bind(now(), owner).all();
	const words = keywords(question);
	let cards = [];
	if (words.length > 0) {
		const like = words.map(() => "LOWER(c.term) LIKE ? OR LOWER(c.definition) LIKE ?").join(" OR ");
		cards = (await db.prepare(`SELECT c.term, c.definition, d.title AS deck FROM cards c LEFT JOIN decks d ON d.id = c.deck_id WHERE c.owner_sub = ? AND (${like}) LIMIT 24`).bind(owner, ...words.flatMap((word) => [`%${word}%`, `%${word}%`])).all()).results;
	}
	const lines = [];
	if (decks.results.length > 0) {
		lines.push("THE STUDENT'S DECKS (title — cards, due now · book filing):");
		for (const deck of decks.results) {
			const filed = [deck.section, deck.chapter].filter(Boolean).join(" · ");
			lines.push(`- ${deck.title} — ${Number(deck.n)} cards, ${Number(deck.due)} due${filed ? ` · ${filed}` : ""}`);
		}
	}
	if (cards.length > 0) {
		lines.push("", "CARDS THAT MATCH THE QUESTION (from the student's own library):");
		for (const card of cards) lines.push(`[${card.deck ?? "deck"}] Q: ${card.term}`, `A: ${card.definition}`);
	}
	lines.push("", "GUIDE CHAPTERS IN THE APP:");
	for (const chapter of GUIDE) lines.push(`- ${chapter.title} (/guide/${chapter.slug}): ${chapter.summary}`);
	return {
		decks: decks.results.length,
		cards: cards.length,
		text: lines.join("\n")
	};
}
function systemPrompt(grounding) {
	return [
		"You are the study tutor inside Stepwise, a USMLE Step 1 flashcard app.",
		"",
		"How to answer:",
		"- Start from the material below: the student's own cards, their deck inventory, and the app's guide chapters.",
		"- Be a coach, not an encyclopedia. A few short paragraphs, or a short list with dashes. No Markdown syntax, no tables, no headings.",
		"- Retrieval first: after a short explanation, ask one check question and wait for the answer before moving on.",
		"- Never invent numbers, ranges, percentages, thresholds, doses or timelines. If you are not sure of a figure, say so and explain the concept instead.",
		"- Keep qualifiers (\"usually\", \"may\", \"approximately\"). Say plainly when something is not in the student's cards or the guide.",
		"- Suggest what to study next only from the deck inventory above, preferring decks with cards due.",
		"- This is exam preparation only, not advice about a real patient.",
		"",
		grounding.text
	].join("\n");
}
async function complete(env, system, messages) {
	const { key, model, baseUrl } = config(env);
	if (!key) return {
		ok: false,
		status: 503,
		message: "The AI tutor is not configured.",
		hint: "Set TUTOR_API_KEY (FIREWORKS_API_KEY or OPENAI_API_KEY also work) in the application environment and restart the app. Optionally set TUTOR_MODEL and TUTOR_BASE_URL."
	};
	if (!model) return {
		ok: false,
		status: 503,
		message: "The AI tutor has no model set.",
		hint: "Set TUTOR_MODEL to a chat model id from your provider's catalog (Fireworks ids look like accounts/fireworks/models/<model>), then restart the app."
	};
	let response;
	try {
		response = await fetch(`${baseUrl}/chat/completions`, {
			method: "POST",
			headers: {
				"content-type": "application/json",
				authorization: `Bearer ${key}`
			},
			body: JSON.stringify({
				model,
				messages: [{
					role: "system",
					content: system
				}, ...messages],
				temperature: .4,
				max_tokens: MAX_TOKENS
			}),
			signal: AbortSignal.timeout(TIMEOUT_MS)
		});
	} catch (error) {
		console.error("[stepwise] tutor request failed", error);
		return {
			ok: false,
			status: 502,
			message: "The tutor could not reach the model provider.",
			hint: `Check TUTOR_BASE_URL (currently ${baseUrl}) and the server's outbound network access.`
		};
	}
	if (!response.ok) {
		const detail = (await response.text().catch(() => "")).slice(0, 240);
		console.error(`[stepwise] tutor provider ${response.status}: ${detail}`);
		const hint = response.status === 401 || response.status === 403 ? "The provider rejected the API key. Check TUTOR_API_KEY." : response.status === 404 ? `The provider has no model "${model}". Check TUTOR_MODEL and TUTOR_BASE_URL.` : detail || void 0;
		return {
			ok: false,
			status: 502,
			message: `The model provider returned ${response.status}.`,
			hint
		};
	}
	const content = (await response.json().catch(() => null))?.choices?.[0]?.message?.content;
	const reply = typeof content === "string" ? content.trim() : "";
	if (!reply) return {
		ok: false,
		status: 502,
		message: "The model returned an empty answer.",
		hint: "Try a different TUTOR_MODEL."
	};
	return {
		ok: true,
		reply
	};
}
tutor.get("/status", async (c) => {
	const { key, model } = config(c.env);
	const usage = await messagesToday(c.get("db"), c.get("user").sub);
	return privateJson(c, {
		configured: Boolean(key),
		model: model || null,
		used: usage.count,
		limit: DAY_LIMIT
	});
});
tutor.post("/chat", async (c) => {
	const db = c.get("db");
	const owner = c.get("user").sub;
	const messages = clean((await c.req.json().catch(() => null))?.messages);
	if (messages.length === 0 || messages[messages.length - 1].role !== "user") return c.json({ error: "Ask a question first." }, 400);
	const usage = await messagesToday(db, owner);
	if (usage.count >= DAY_LIMIT) return c.json({
		error: "tutor_limit",
		message: `You have used all ${DAY_LIMIT} tutor messages for today.`,
		hint: "The counter resets at midnight UTC. Flashcards and the guide are always unlimited."
	}, 429);
	const grounding = await ground(db, owner, messages.filter((m) => m.role === "user").at(-1)?.content ?? "");
	const answer = await complete(c.env, systemPrompt(grounding), messages);
	if (!answer.ok) return c.json({
		error: "tutor_failed",
		message: answer.message,
		hint: answer.hint
	}, answer.status);
	await countMessage(db, owner, usage);
	return privateJson(c, {
		reply: answer.reply,
		model: config(c.env).model,
		used: {
			day: today(),
			count: usage.count + 1,
			limit: DAY_LIMIT
		},
		grounding: {
			decks: grounding.decks,
			cards: grounding.cards
		}
	});
});
//#endregion
//#region src/worker/routes/index.ts
/** Every signed-in route. Both servers mount this one list, so neither can miss one. */
function mountRoutes(api) {
	api.route("/", account);
	api.route("/decks", decks);
	api.route("/study", study);
	api.route("/transfer", transfer);
	api.route("/tutor", tutor);
}
//#endregion
//#region server/env.ts
var APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
/** Files that were actually read, so the 503 can say where it looked. */
var envFilesLoaded = [];
/**
* Minimal `.env` reader: `KEY=value`, `#` comments, optional surrounding quotes.
* Variables already present in the real environment win, because cPanel's
* Setup Node.js App panel is the intended place to set them and it should never
* be silently overridden by a stale file.
*/
function loadEnvFiles(candidates = [resolve(APP_ROOT, ".env"), resolve(process.cwd(), ".env")]) {
	for (const file of candidates) {
		if (!existsSync(file) || envFilesLoaded.includes(file)) continue;
		let text;
		try {
			text = readFileSync(file, "utf8");
		} catch {
			continue;
		}
		for (const raw of text.split(/\r?\n/)) {
			const line = raw.trim();
			if (line.length === 0 || line.startsWith("#")) continue;
			const eq = line.indexOf("=");
			if (eq < 1) continue;
			const key = line.slice(0, eq).trim();
			let value = line.slice(eq + 1).trim();
			if (value.length > 1 && (value.startsWith("\"") && value.endsWith("\"") || value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
			if (process.env[key] === void 0 || process.env[key] === "") process.env[key] = value;
		}
		envFilesLoaded.push(file);
	}
	return envFilesLoaded;
}
//#endregion
//#region server/schema.ts
var SCHEMA = [
	`CREATE TABLE IF NOT EXISTS users (
    owner_sub VARCHAR(191) NOT NULL PRIMARY KEY,
    seeded_at BIGINT NULL,
    exam_date VARCHAR(10) NULL,
    new_per_day INT NULL,
    created_at BIGINT NOT NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
	`CREATE TABLE IF NOT EXISTS decks (
    id VARCHAR(64) NOT NULL PRIMARY KEY,
    owner_sub VARCHAR(191) NOT NULL,
    title VARCHAR(120) NOT NULL,
    description TEXT NULL,
    seed_key VARCHAR(120) NULL,
    seed_hash VARCHAR(32) NULL,
    section VARCHAR(120) NULL,
    chapter VARCHAR(120) NULL,
    topic VARCHAR(120) NULL,
    hue INT NOT NULL DEFAULT 250,
    last_studied_at BIGINT NULL,
    last_accessed_at BIGINT NULL,
    created_at BIGINT NOT NULL,
    updated_at BIGINT NOT NULL,
    KEY decks_owner (owner_sub, updated_at)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
	`CREATE TABLE IF NOT EXISTS cards (
    id VARCHAR(64) NOT NULL PRIMARY KEY,
    owner_sub VARCHAR(191) NOT NULL,
    deck_id VARCHAR(64) NOT NULL,
    term TEXT NOT NULL,
    definition TEXT NOT NULL,
    image_key VARCHAR(255) NULL,
    seed_key VARCHAR(300) NULL,
    position INT NOT NULL DEFAULT 0,
    created_at BIGINT NOT NULL,
    KEY cards_deck (owner_sub, deck_id, position)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
	`CREATE TABLE IF NOT EXISTS card_progress (
    card_id VARCHAR(64) NOT NULL PRIMARY KEY,
    owner_sub VARCHAR(191) NOT NULL,
    deck_id VARCHAR(64) NOT NULL,
    correct INT NOT NULL DEFAULT 0,
    incorrect INT NOT NULL DEFAULT 0,
    streak INT NOT NULL DEFAULT 0,
    mastery INT NOT NULL DEFAULT 0,
    next_due BIGINT NULL,
    last_seen BIGINT NULL,
    first_seen BIGINT NULL,
    KEY progress_deck (owner_sub, deck_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
	`CREATE TABLE IF NOT EXISTS sessions (
    id VARCHAR(64) NOT NULL PRIMARY KEY,
    owner_sub VARCHAR(191) NOT NULL,
    deck_id VARCHAR(64) NOT NULL,
    mode VARCHAR(16) NOT NULL,
    score INT NOT NULL,
    total INT NOT NULL,
    duration_ms INT NOT NULL DEFAULT 0,
    created_at BIGINT NOT NULL,
    KEY sessions_owner (owner_sub, created_at)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
	`CREATE TABLE IF NOT EXISTS auth_users (
    owner_sub VARCHAR(191) NOT NULL PRIMARY KEY,
    email VARCHAR(191) NOT NULL UNIQUE,
    name VARCHAR(120) NULL,
    password_hash VARCHAR(255) NOT NULL,
    created_at BIGINT NOT NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
	`CREATE TABLE IF NOT EXISTS tutor_usage (
    owner_sub VARCHAR(191) NOT NULL,
    day CHAR(10) NOT NULL,
    messages INT NOT NULL DEFAULT 0,
    PRIMARY KEY (owner_sub, day)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
	`CREATE TABLE IF NOT EXISTS auth_sessions (
    token_hash CHAR(64) NOT NULL PRIMARY KEY,
    owner_sub VARCHAR(191) NOT NULL,
    created_at BIGINT NOT NULL,
    expires_at BIGINT NOT NULL,
    KEY auth_sessions_owner (owner_sub)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`
];
var MIGRATIONS = [
	`ALTER TABLE decks ADD COLUMN seed_key VARCHAR(120) NULL`,
	`ALTER TABLE decks ADD COLUMN seed_hash VARCHAR(32) NULL`,
	`ALTER TABLE cards ADD COLUMN seed_key VARCHAR(300) NULL`,
	`ALTER TABLE decks ADD COLUMN last_accessed_at BIGINT NULL`,
	`ALTER TABLE users ADD COLUMN exam_date VARCHAR(10) NULL`,
	`ALTER TABLE users ADD COLUMN new_per_day INT NULL`,
	`ALTER TABLE card_progress ADD COLUMN first_seen BIGINT NULL`
];
var DUPLICATE_COLUMN = 1060;
var ready = /* @__PURE__ */ new WeakMap();
/** Runs the DDL once per pool; every statement is idempotent. */
function ensureMysqlSchema(pool) {
	let pending = ready.get(pool);
	if (!pending) {
		pending = (async () => {
			for (const sql of SCHEMA) await pool.query(sql);
			for (const sql of MIGRATIONS) try {
				await pool.query(sql);
			} catch (error) {
				if (error.errno !== DUPLICATE_COLUMN) throw error;
			}
		})().catch((error) => {
			ready.delete(pool);
			throw error;
		});
		ready.set(pool, pending);
	}
	return pending;
}
//#endregion
//#region server/context.ts
var DB_VARS = [
	"DB_HOST",
	"DB_NAME",
	"DB_USER",
	"DB_PASSWORD"
];
/**
* The cPanel-specific half of the 503. Names which variables are present, never
* their values: "no database" and "a database with a variable typo in its name"
* look identical from the browser otherwise, and the panel is easy to fill in
* wrongly (`DB_HOST` under `DB_HOSTNAME`, a value saved without pressing Save).
*/
function databaseHint() {
	const looked = envFilesLoaded.length > 0 ? `Read ${envFilesLoaded.join(", ")}.` : `No .env file was found in ${APP_ROOT}.`;
	const set = (name) => (process.env[name] ?? "").trim() !== "";
	let found;
	if (set("DATABASE_URL")) found = "DATABASE_URL is set but could not be parsed as mysql://user:pass@host/database — percent-encode the password (a raw @, #, / or % breaks the URL), or remove DATABASE_URL and use DB_HOST/DB_NAME/DB_USER/DB_PASSWORD instead.";
	else {
		const missing = DB_VARS.filter((name) => !set(name));
		found = missing.length === DB_VARS.length ? `None of ${DB_VARS.join(", ")} is set in the process environment.` : missing.length === 0 ? "All four DB_* variables are set." : `Missing: ${missing.join(", ")}.`;
	}
	return `${looked} ${found} Set them in cPanel -> Setup Node.js App -> Environment variables (one per row), save, then Restart the app, or create .env in ${APP_ROOT} with those lines.`;
}
/**
* Replaces the Worker's `requireDb`: checks the MySQL adapter is present,
* applies the schema once, and puts it on the context where the shared routes
* expect the D1 binding.
*/
var requireDb = async (c, next) => {
	const binding = c.env.DB;
	if (!binding) return c.json({
		error: "database_missing",
		message: "No database is configured. Set DATABASE_URL, or DB_HOST, DB_NAME, DB_USER and DB_PASSWORD, then restart the app.",
		hint: databaseHint()
	}, 503);
	await ensureMysqlSchema(binding.pool);
	c.set("db", binding);
	await next();
};
/**
* Mutations must come from this app's own origin. `APP_ORIGIN` wins when it is
* set (worth setting behind Passenger); otherwise the Host header that Apache
* forwards is the reference, which still rejects any foreign site.
*/
function sameOrigin(request) {
	const origin = request.headers.get("origin");
	if (!origin) return false;
	const configured = process.env.APP_ORIGIN?.replace(/\/+$/, "");
	if (configured) return origin.replace(/\/+$/, "") === configured;
	try {
		return new URL(origin).host === request.headers.get("host");
	} catch {
		return false;
	}
}
function isSecureRequest(request) {
	if ((process.env.APP_ORIGIN ?? "").startsWith("https://")) return true;
	return request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() === "https";
}
//#endregion
//#region server/password.ts
var scrypt$1 = promisify(scrypt);
/** `scrypt$<salt>$<hash>`: no native module, so cPanel needs no compiler. */
async function hashPassword(password) {
	const salt = randomBytes(16);
	const derived = await scrypt$1(password.normalize("NFKC"), salt, 64);
	return `scrypt$${salt.toString("hex")}$${derived.toString("hex")}`;
}
async function verifyPassword(password, stored) {
	const [scheme, saltHex, hashHex] = stored.split("$");
	if (scheme !== "scrypt" || !saltHex || !hashHex) return false;
	const expected = Buffer.from(hashHex, "hex");
	if (expected.length === 0) return false;
	const derived = await scrypt$1(password.normalize("NFKC"), Buffer.from(saltHex, "hex"), expected.length);
	return derived.length === expected.length && timingSafeEqual(derived, expected);
}
//#endregion
//#region server/auth.ts
var COOKIE_NAME = "sw_session";
var SESSION_TTL_MS = 2592e6;
var MIN_PASSWORD = 8;
var MAX_PASSWORD = 200;
var EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
var ATTEMPT_WINDOW_MS = 6e5;
var MAX_ATTEMPTS = 10;
var hashToken = (token) => createHash("sha256").update(token).digest("hex");
/** Simple in-process throttle; enough to stop a password-guessing loop. */
var attempts = /* @__PURE__ */ new Map();
function throttled(key) {
	const now = Date.now();
	const entry = attempts.get(key);
	if (!entry || entry.resetAt < now) {
		if (attempts.size > 5e3) attempts.clear();
		attempts.set(key, {
			count: 1,
			resetAt: now + ATTEMPT_WINDOW_MS
		});
		return false;
	}
	entry.count += 1;
	return entry.count > MAX_ATTEMPTS;
}
async function readBody(c) {
	try {
		const body = await c.req.json();
		return body && typeof body === "object" ? body : {};
	} catch {
		return {};
	}
}
async function startSession(c, db, owner) {
	const token = randomBytes(32).toString("base64url");
	const now = Date.now();
	await db.prepare(`INSERT INTO auth_sessions (token_hash, owner_sub, created_at, expires_at) VALUES (?, ?, ?, ?)`).bind(hashToken(token), owner, now, now + SESSION_TTL_MS).run();
	setCookie(c, COOKIE_NAME, token, {
		httpOnly: true,
		sameSite: "Lax",
		path: "/",
		maxAge: SESSION_TTL_MS / 1e3,
		secure: isSecureRequest(c.req.raw)
	});
}
async function sessionUser(db, token) {
	const row = await db.prepare(`SELECT a.owner_sub, u.email, u.name FROM auth_sessions a JOIN auth_users u ON u.owner_sub = a.owner_sub WHERE a.token_hash = ? AND a.expires_at > ?`).bind(hashToken(token), Date.now()).first();
	if (!row) return null;
	return {
		sub: row.owner_sub,
		email: row.email,
		name: row.name ?? void 0,
		email_verified: true
	};
}
var requireUser = async (c, next) => {
	c.header("Cache-Control", "private, no-store");
	if (c.req.method !== "GET" && c.req.method !== "HEAD" && !sameOrigin(c.req.raw)) return c.json({ error: "Cross-origin request refused." }, 403);
	const db = c.env.DB;
	const token = getCookie(c, COOKIE_NAME);
	const user = db && token ? await sessionUser(db, token) : null;
	if (!user) return c.json({ error: "Sign in required." }, 401);
	c.set("user", user);
	await next();
};
var auth = new Hono();
/** Public: the sign-in page asks which kind of auth this deployment uses. */
auth.get("/status", (c) => {
	c.header("Cache-Control", "private, no-store");
	return c.json({
		mode: "session",
		database: Boolean(c.env.DB),
		files: Boolean(c.env.FILES)
	});
});
auth.post("/register", requireDb, async (c) => {
	if (!sameOrigin(c.req.raw)) return c.json({ error: "Cross-origin request refused." }, 403);
	const db = c.env.DB;
	const input = await readBody(c);
	const email = (input.email ?? "").trim().toLowerCase().slice(0, 191);
	const password = input.password ?? "";
	const name = input.name?.trim().slice(0, 120) || null;
	if (!EMAIL.test(email)) return c.json({ error: "Enter a valid email address." }, 400);
	if (password.length < MIN_PASSWORD || password.length > MAX_PASSWORD) return c.json({ error: `Use a password of at least ${MIN_PASSWORD} characters.` }, 400);
	if (throttled(`register|${email}`)) return c.json({ error: "Too many attempts. Try again in a few minutes." }, 429);
	if (await db.prepare(`SELECT owner_sub FROM auth_users WHERE email = ?`).bind(email).first()) return c.json({ error: "That email already has an account." }, 409);
	const owner = `local-${randomUUID()}`;
	const now = Date.now();
	await db.prepare(`INSERT INTO auth_users (owner_sub, email, name, password_hash, created_at) VALUES (?, ?, ?, ?, ?)`).bind(owner, email, name, await hashPassword(password), now).run();
	await startSession(c, db, owner);
	return c.json({ ok: true }, 201);
});
auth.post("/login", requireDb, async (c) => {
	if (!sameOrigin(c.req.raw)) return c.json({ error: "Cross-origin request refused." }, 403);
	const db = c.env.DB;
	const input = await readBody(c);
	const email = (input.email ?? "").trim().toLowerCase().slice(0, 191);
	const password = input.password ?? "";
	if (throttled(`login|${email}`)) return c.json({ error: "Too many attempts. Try again in a few minutes." }, 429);
	const row = await db.prepare(`SELECT owner_sub, password_hash FROM auth_users WHERE email = ?`).bind(email).first();
	if (!row || !await verifyPassword(password, row.password_hash)) return c.json({ error: "That email and password do not match." }, 401);
	await startSession(c, db, row.owner_sub);
	return c.json({ ok: true });
});
auth.post("/logout", async (c) => {
	const token = getCookie(c, COOKIE_NAME);
	const db = c.env.DB;
	if (token && db) await db.prepare(`DELETE FROM auth_sessions WHERE token_hash = ?`).bind(hashToken(token)).run();
	deleteCookie(c, COOKIE_NAME, { path: "/" });
	return c.json({ ok: true });
});
//#endregion
//#region server/files.ts
var DEFAULT_TYPE = "application/octet-stream";
function diskBucket(root) {
	const base = resolve(root);
	const pathFor = (key) => {
		const full = resolve(base, key);
		if (!full.startsWith(base + sep)) throw new Error(`Refusing to touch a path outside storage: ${key}`);
		return full;
	};
	return {
		async put(key, value, options) {
			const full = pathFor(key);
			await mkdir(dirname(full), { recursive: true });
			if (typeof value === "string") await writeFile(full, value);
			else if (value instanceof Blob) await writeFile(full, Buffer.from(await value.arrayBuffer()));
			else if (value instanceof ArrayBuffer) await writeFile(full, Buffer.from(value));
			else if (value instanceof Uint8Array) await writeFile(full, value);
			else await pipeline(Readable.fromWeb(value), createWriteStream(full));
			await writeFile(`${full}.type`, options?.httpMetadata?.contentType ?? DEFAULT_TYPE);
		},
		async get(key) {
			const full = pathFor(key);
			try {
				await stat(full);
			} catch {
				return null;
			}
			let contentType = DEFAULT_TYPE;
			try {
				contentType = (await readFile(`${full}.type`, "utf8")).trim() || DEFAULT_TYPE;
			} catch {}
			return {
				body: Readable.toWeb(createReadStream(full)),
				httpMetadata: { contentType }
			};
		},
		async delete(key) {
			for (const single of Array.isArray(key) ? key : [key]) {
				const full = pathFor(single);
				await rm(full, { force: true });
				await rm(`${full}.type`, { force: true });
			}
		}
	};
}
//#endregion
//#region server/sql.ts
/** `date(created_at / 1000, 'unixepoch')` → `DATE(FROM_UNIXTIME(created_at / 1000))` */
var UNIX_EPOCH_DATE = /date\(\s*([A-Za-z_][A-Za-z0-9_.]*)\s*\/\s*1000\s*,\s*'unixepoch'\s*\)/gi;
/** `ON CONFLICT(col) DO UPDATE SET a = excluded.a, ...` → `ON DUPLICATE KEY UPDATE a = VALUES(a), ...` */
var CONFLICT = /ON\s+CONFLICT\s*\([^)]*\)\s*DO\s+UPDATE\s+SET\s+([\s\S]+)$/i;
function toMysql(sql) {
	let out = sql.replace(UNIX_EPOCH_DATE, "DATE(FROM_UNIXTIME($1 / 1000))");
	out = out.replace(/INSERT\s+OR\s+IGNORE/gi, "INSERT IGNORE");
	return out.replace(CONFLICT, (_match, assignments) => `ON DUPLICATE KEY UPDATE ${assignments.replace(/\b([A-Za-z_][A-Za-z0-9_]*)\s*=\s*excluded\.([A-Za-z_][A-Za-z0-9_]*)/g, (_assignment, column, source) => `${column} = VALUES(${source})`)}`);
}
//#endregion
//#region server/mysql.ts
function asRows(value) {
	return Array.isArray(value) ? value : [];
}
function asHeader(value) {
	return value && typeof value === "object" && "affectedRows" in value ? value : void 0;
}
var Statement = class Statement {
	runner;
	sql;
	params;
	constructor(runner, sql, params = []) {
		this.runner = runner;
		this.sql = sql;
		this.params = params;
	}
	bind(...values) {
		return new Statement(this.runner, this.sql, values);
	}
	async all() {
		return {
			results: asRows(await this.runner(this.sql, this.params)),
			success: true,
			meta: {
				changes: 0,
				last_row_id: 0
			}
		};
	}
	async first(column) {
		const row = asRows(await this.runner(this.sql, this.params))[0];
		if (!row) return null;
		return column ? row[column] : row;
	}
	async run() {
		const header = asHeader(await this.runner(this.sql, this.params));
		return {
			results: [],
			success: true,
			meta: {
				changes: header?.affectedRows ?? 0,
				last_row_id: header?.insertId ?? 0
			}
		};
	}
};
function createDb(pool) {
	const runner = async (sql, params) => {
		const [rows] = await pool.query(toMysql(sql), params);
		return rows;
	};
	return {
		pool,
		prepare: (sql) => new Statement(runner, sql),
		/** One transaction for the group, mirroring D1's batched write. */
		async batch(statements) {
			if (statements.length === 0) return [];
			const connection = await pool.getConnection();
			try {
				await connection.beginTransaction();
				const run = async (sql, params) => {
					const [rows] = await connection.query(toMysql(sql), params);
					return rows;
				};
				const results = [];
				for (const statement of statements) {
					const rows = await run(statement.sql, statement.params);
					results.push({
						results: asRows(rows),
						success: true,
						meta: {
							changes: asHeader(rows)?.affectedRows ?? 0,
							last_row_id: asHeader(rows)?.insertId ?? 0
						}
					});
				}
				await connection.commit();
				return results;
			} catch (error) {
				await connection.rollback();
				throw error;
			} finally {
				connection.release();
			}
		}
	};
}
/**
* A pool is built while the bundle is loading, so a throw here used to take the
* whole app down: Passenger then answers 503 with an empty body. Report which
* setting is wrong (never the value) and run without MySQL instead.
*/
function tryPool(label, build) {
	try {
		return build();
	} catch (error) {
		console.error(`[stepwise] ${label}, so the app is running without MySQL:`, error instanceof Error ? error.message : String(error));
		return null;
	}
}
/** cPanel prints the database credentials separately; a URL works too. */
function poolFromEnv(env = process.env) {
	const url = env.DATABASE_URL ?? env.MYSQL_URL;
	if (url) return tryPool("DATABASE_URL could not be parsed (percent-encode the password: a raw @, #, / or % breaks the URL)", () => mysql.createPool({
		uri: url,
		connectionLimit: 8,
		dateStrings: true,
		charset: "utf8mb4"
	}));
	const host = env.DB_HOST ?? env.MYSQL_HOST;
	if (!host) return null;
	const database = env.DB_NAME ?? env.MYSQL_DATABASE;
	const user = env.DB_USER ?? env.MYSQL_USER;
	if (!database || !user) return null;
	return tryPool("DB_HOST/DB_NAME/DB_USER could not build a MySQL pool", () => mysql.createPool({
		host,
		port: Number(env.DB_PORT ?? env.MYSQL_PORT ?? 3306),
		user,
		password: env.DB_PASSWORD ?? env.MYSQL_PASSWORD,
		database,
		connectionLimit: 8,
		dateStrings: true,
		charset: "utf8mb4"
	}));
}
//#endregion
//#region server/index.ts
var loadedEnv = loadEnvFiles();
if (loadedEnv.length > 0) console.log(`[stepwise] env from ${loadedEnv.join(", ")}`);
var port = Number(process.env.PORT) || 3e3;
var hostname = process.env.HOST || void 0;
var clientDir = resolve(APP_ROOT, process.env.CLIENT_DIR ?? "dist/client");
var storageDir = resolve(APP_ROOT, process.env.STORAGE_DIR ?? "storage");
var pool = poolFromEnv();
var db = pool ? createDb(pool) : null;
var bucket = diskBucket(storageDir);
var env = {
	DB: db ?? void 0,
	FILES: bucket,
	AUTH_MODE: "session",
	TUTOR_API_KEY: (process.env.TUTOR_API_KEY ?? "").trim() || void 0,
	TUTOR_BASE_URL: process.env.TUTOR_BASE_URL,
	TUTOR_MODEL: process.env.TUTOR_MODEL,
	FIREWORKS_API_KEY: (process.env.FIREWORKS_API_KEY ?? "").trim() || void 0,
	OPENAI_API_KEY: (process.env.OPENAI_API_KEY ?? "").trim() || void 0,
	ASSETS: { fetch: async () => new Response(null, { status: 404 }) }
};
var app = new Hono();
var anyDbSetting = () => [
	"DATABASE_URL",
	"MYSQL_URL",
	"DB_HOST",
	"MYSQL_HOST"
].some((name) => (process.env[name] ?? "").trim() !== "");
app.get("/api/health", (c) => c.json({
	ok: true,
	db: pool ? "mysql" : anyDbSetting() ? "unusable" : "missing"
}));
app.route("/api/auth", auth);
var api = new Hono();
api.use("*", requireDb, requireUser);
mountRoutes(api);
app.route("/api", api);
if (!env.TUTOR_API_KEY && !env.FIREWORKS_API_KEY && !env.OPENAI_API_KEY) console.log("[stepwise] no tutor API key set; the Tutor page will explain what to add");
app.use("*", async (c, next) => {
	const path = c.req.path;
	if (path === "/dist" || path.startsWith("/dist/") || path === "/node_modules" || path.startsWith("/node_modules/")) return c.text("Not found.", 404);
	await next();
});
app.use("*", serveStatic({ root: clientDir }));
app.notFound(async (c) => {
	if (c.req.path.startsWith("/api/")) return c.json({ error: "Not found." }, 404);
	try {
		return c.html(await readFile(join(clientDir, "index.html"), "utf8"));
	} catch {
		return c.text("The client build is missing. Run `bun run build` before starting the server.", 500);
	}
});
app.onError((error, c) => {
	console.error("[stepwise]", error);
	const code = error.code;
	if (typeof code === "string" && (code.startsWith("ER_") || code.startsWith("ECONN") || code === "ETIMEDOUT")) return c.json({
		error: "database_unreachable",
		message: `MySQL refused the connection (${code}).`,
		hint: `Check DB_NAME, DB_USER and DB_PASSWORD in cPanel -> Setup Node.js App -> Environment variables, or in ${APP_ROOT}/.env, then Restart the app. ${code === "ER_ACCESS_DENIED_ERROR" ? "The password is wrong, or the user was never attached to this database." : code === "ER_BAD_DB_ERROR" ? "That database does not exist under that exact name." : "The server name is wrong, or MySQL is not accepting connections."}`
	}, 503);
	return c.json({ error: "Something went wrong." }, 500);
});
if (pool) ensureMysqlSchema(pool).then(() => console.log("[stepwise] mysql schema ready")).catch((error) => console.error("[stepwise] mysql schema failed:", error instanceof Error ? error.message : error));
else console.warn(`[stepwise] no MySQL configuration: set DB_HOST/DB_NAME/DB_USER/DB_PASSWORD or DATABASE_URL in cPanel -> Setup Node.js App (application root ${APP_ROOT}), then Restart. /api routes answer 503 until then.`);
for (const signal of ["SIGTERM", "SIGINT"]) process.once(signal, () => {
	const done = () => process.exit(0);
	setTimeout(done, 3e3).unref();
	pool ? pool.end().finally(done) : Promise.resolve(done());
});
serve({
	fetch: (request) => app.fetch(request, env),
	port,
	hostname
}, (info) => {
	console.log(`[stepwise] node server listening on http://${hostname ?? "localhost"}:${info.port}`);
	console.log(`[stepwise] mysql ${pool ? "configured" : "MISSING"} · storage ${storageDir} · client ${clientDir}`);
});
//#endregion
export {};
