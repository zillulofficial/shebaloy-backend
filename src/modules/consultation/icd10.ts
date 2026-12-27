import { searchPattern } from "../../utils/query.js";

/**
 * Common diagnoses with their WHO ICD-10 codes, for searching while typing.
 * A doctor can still enter any other valid code. The full list can replace this one later.
 */
const LIST = `
A00.9|Cholera, unspecified
A01.0|Typhoid fever
A09|Gastroenteritis and colitis of infectious or unspecified origin
A15.0|Tuberculosis of lung, confirmed by sputum microscopy
A16.9|Respiratory tuberculosis, without bacteriological confirmation
A30.9|Leprosy, unspecified
A35|Tetanus
A36.9|Diphtheria, unspecified
A41.9|Sepsis, unspecified
A82.9|Rabies, unspecified
A92.0|Chikungunya virus disease
A97.0|Dengue without warning signs
A97.1|Dengue with warning signs
A97.2|Severe dengue
A97.9|Dengue, unspecified
B01.9|Chickenpox (varicella) without complication
B02.9|Shingles (zoster) without complication
B05.9|Measles without complication
B15.9|Hepatitis A without hepatic coma
B16.9|Acute hepatitis B, without delta-agent and hepatic coma
B18.1|Chronic viral hepatitis B without delta-agent
B18.2|Chronic viral hepatitis C
B34.9|Viral infection, unspecified
B35.9|Ringworm (dermatophytosis), unspecified
B37.9|Candidiasis, unspecified
B50.9|Plasmodium falciparum malaria, unspecified
B54|Malaria, unspecified
B55.0|Kala-azar (visceral leishmaniasis)
B82.9|Intestinal parasites, unspecified
B86|Scabies
C06.9|Cancer of the mouth, unspecified
C16.9|Cancer of the stomach, unspecified
C18.9|Cancer of the colon, unspecified
C22.0|Liver cell carcinoma
C34.9|Cancer of the bronchus or lung, unspecified
C50.9|Cancer of the breast, unspecified
C53.9|Cancer of the cervix, unspecified
C61|Cancer of the prostate
C73|Cancer of the thyroid gland
C91.0|Acute lymphoblastic leukaemia
D25.9|Uterine fibroid (leiomyoma), unspecified
D50.9|Iron deficiency anaemia, unspecified
D56.1|Beta thalassaemia
D64.9|Anaemia, unspecified
D69.6|Low platelets (thrombocytopenia), unspecified
E03.9|Underactive thyroid (hypothyroidism), unspecified
E04.9|Goitre, nontoxic, unspecified
E05.9|Overactive thyroid (thyrotoxicosis), unspecified
E10.9|Type 1 diabetes mellitus without complications
E11.1|Type 2 diabetes mellitus with ketoacidosis
E11.2|Type 2 diabetes mellitus with renal complications
E11.4|Type 2 diabetes mellitus with neurological complications
E11.5|Type 2 diabetes mellitus with peripheral circulatory complications
E11.9|Type 2 diabetes mellitus without complications
E16.2|Low blood sugar (hypoglycaemia), unspecified
E28.2|Polycystic ovarian syndrome
E46|Protein-energy malnutrition, unspecified
E55.9|Vitamin D deficiency, unspecified
E66.9|Obesity, unspecified
E78.0|High cholesterol (pure hypercholesterolaemia)
E78.5|Hyperlipidaemia, unspecified
E86|Dehydration (volume depletion)
E87.1|Low sodium (hyponatraemia)
E87.6|Low potassium (hypokalaemia)
F03|Dementia, unspecified
F20.9|Schizophrenia, unspecified
F31.9|Bipolar affective disorder, unspecified
F32.9|Depressive episode, unspecified
F41.0|Panic disorder
F41.1|Generalized anxiety disorder
F41.9|Anxiety disorder, unspecified
F43.1|Post-traumatic stress disorder
F51.0|Nonorganic insomnia
F84.0|Childhood autism
G03.9|Meningitis, unspecified
G20|Parkinson disease
G30.9|Alzheimer disease, unspecified
G35|Multiple sclerosis
G40.9|Epilepsy, unspecified
G43.9|Migraine, unspecified
G44.2|Tension-type headache
G45.9|Transient ischaemic attack, unspecified
G47.3|Sleep apnoea
G51.0|Bell palsy
G56.0|Carpal tunnel syndrome
G62.9|Polyneuropathy, unspecified
G80.9|Cerebral palsy, unspecified
H00.0|Stye and other deep inflammation of the eyelid
H10.9|Conjunctivitis, unspecified
H25.9|Senile cataract, unspecified
H26.9|Cataract, unspecified
H40.9|Glaucoma, unspecified
H52.1|Short sight (myopia)
H52.4|Presbyopia
H60.9|Otitis externa, unspecified
H61.2|Impacted ear wax
H66.9|Otitis media, unspecified
H81.1|Benign paroxysmal vertigo
H91.9|Hearing loss, unspecified
I10|High blood pressure (essential hypertension)
I11.9|Hypertensive heart disease without heart failure
I20.0|Unstable angina
I20.9|Angina pectoris, unspecified
I21.9|Heart attack (acute myocardial infarction), unspecified
I25.1|Atherosclerotic heart disease
I25.9|Chronic ischaemic heart disease, unspecified
I26.9|Pulmonary embolism without acute cor pulmonale
I42.9|Cardiomyopathy, unspecified
I48.9|Atrial fibrillation and flutter, unspecified
I50.0|Congestive heart failure
I50.9|Heart failure, unspecified
I61.9|Bleeding in the brain (intracerebral haemorrhage), unspecified
I63.9|Cerebral infarction, unspecified
I64|Stroke, not specified as haemorrhage or infarction
I73.9|Peripheral vascular disease, unspecified
I83.9|Varicose veins of the legs without ulcer or inflammation
I95.9|Low blood pressure (hypotension), unspecified
J00|Common cold (acute nasopharyngitis)
J01.9|Acute sinusitis, unspecified
J02.9|Acute pharyngitis, unspecified
J03.9|Acute tonsillitis, unspecified
J06.9|Acute upper respiratory infection, unspecified
J11.1|Influenza with other respiratory manifestations, virus not identified
J18.0|Bronchopneumonia, unspecified
J18.9|Pneumonia, unspecified
J20.9|Acute bronchitis, unspecified
J21.9|Acute bronchiolitis, unspecified
J30.4|Allergic rhinitis, unspecified
J32.9|Chronic sinusitis, unspecified
J35.0|Chronic tonsillitis
J44.1|COPD with acute exacerbation, unspecified
J44.9|COPD, unspecified
J45.9|Asthma, unspecified
J46|Status asthmaticus
J47|Bronchiectasis
J90|Pleural effusion
J93.9|Pneumothorax, unspecified
J96.9|Respiratory failure, unspecified
K01.1|Impacted teeth
K02.9|Dental caries, unspecified
K04.0|Pulpitis
K04.7|Tooth abscess (periapical abscess without sinus)
K05.1|Chronic gingivitis
K05.3|Chronic periodontitis
K12.0|Recurrent mouth ulcers (oral aphthae)
K21.0|Acid reflux disease with oesophagitis
K21.9|Acid reflux disease without oesophagitis
K25.9|Gastric ulcer, without haemorrhage or perforation
K26.9|Duodenal ulcer, without haemorrhage or perforation
K27.9|Peptic ulcer, without haemorrhage or perforation
K29.7|Gastritis, unspecified
K30|Functional dyspepsia
K35.8|Acute appendicitis, other and unspecified
K40.9|Inguinal hernia without obstruction or gangrene
K42.9|Umbilical hernia without obstruction or gangrene
K52.9|Noninfective gastroenteritis and colitis, unspecified
K56.6|Intestinal obstruction, other and unspecified
K58.9|Irritable bowel syndrome without diarrhoea
K59.0|Constipation
K60.2|Anal fissure, unspecified
K60.3|Anal fistula
K64.9|Haemorrhoids, unspecified
K74.6|Cirrhosis of the liver, other and unspecified
K75.0|Liver abscess
K76.0|Fatty liver
K80.2|Gallstones without cholecystitis
K81.0|Acute cholecystitis
K85.9|Acute pancreatitis, unspecified
K92.0|Vomiting blood (haematemesis)
K92.1|Black stool (melaena)
K92.2|Gastrointestinal haemorrhage, unspecified
L01.0|Impetigo
L02.9|Skin abscess, unspecified
L03.9|Cellulitis, unspecified
L20.9|Atopic dermatitis, unspecified
L23.9|Allergic contact dermatitis, unspecified cause
L30.9|Dermatitis, unspecified
L40.9|Psoriasis, unspecified
L50.9|Urticaria, unspecified
L60.0|Ingrowing nail
L70.0|Acne vulgaris
L80|Vitiligo
M06.9|Rheumatoid arthritis, unspecified
M10.9|Gout, unspecified
M13.9|Arthritis, unspecified
M16.9|Osteoarthritis of the hip, unspecified
M17.9|Osteoarthritis of the knee, unspecified
M25.5|Pain in a joint
M32.9|Systemic lupus erythematosus, unspecified
M45|Ankylosing spondylitis
M47.9|Spondylosis, unspecified
M51.2|Slipped disc, other specified intervertebral disc displacement
M54.2|Neck pain (cervicalgia)
M54.3|Sciatica
M54.5|Low back pain
M62.6|Muscle strain
M72.2|Plantar fasciitis
M75.0|Frozen shoulder (adhesive capsulitis)
M79.1|Muscle pain (myalgia)
M79.7|Fibromyalgia
M81.9|Osteoporosis, unspecified
M86.9|Osteomyelitis, unspecified
N04.9|Nephrotic syndrome, unspecified
N17.9|Acute renal failure, unspecified
N18.5|Chronic kidney disease, stage 5
N18.9|Chronic kidney disease, unspecified
N20.0|Kidney stone
N20.1|Ureter stone
N23|Renal colic, unspecified
N30.0|Acute cystitis
N39.0|Urinary tract infection, site not specified
N40|Enlarged prostate (hyperplasia of prostate)
N43.3|Hydrocele, unspecified
N46|Male infertility
N63|Lump in the breast, unspecified
N73.9|Female pelvic inflammatory disease, unspecified
N76.0|Acute vaginitis
N80.9|Endometriosis, unspecified
N83.2|Ovarian cysts, other and unspecified
N91.2|Absent periods (amenorrhoea), unspecified
N92.0|Heavy or frequent periods with regular cycle
N93.9|Abnormal uterine and vaginal bleeding, unspecified
N94.6|Painful periods (dysmenorrhoea), unspecified
N95.1|Menopausal and female climacteric states
N97.9|Female infertility, unspecified
O00.9|Ectopic pregnancy, unspecified
O13|Gestational hypertension
O14.9|Pre-eclampsia, unspecified
O15.9|Eclampsia, unspecified as to time period
O20.0|Threatened abortion
O21.0|Mild hyperemesis gravidarum
O23.4|Urinary tract infection in pregnancy, unspecified
O24.4|Diabetes arising in pregnancy
O80.9|Single spontaneous delivery, unspecified
O82.9|Delivery by caesarean section, unspecified
O99.0|Anaemia complicating pregnancy, childbirth and the puerperium
P07.3|Other preterm infants
P21.9|Birth asphyxia, unspecified
P36.9|Bacterial sepsis of newborn, unspecified
P59.9|Neonatal jaundice, unspecified
Q21.0|Ventricular septal defect
Q21.1|Atrial septal defect
Q66.0|Clubfoot (talipes equinovarus)
Q90.9|Down syndrome, unspecified
R00.2|Palpitations
R04.0|Nosebleed (epistaxis)
R05|Cough
R06.0|Breathlessness (dyspnoea)
R07.4|Chest pain, unspecified
R10.4|Abdominal pain, other and unspecified
R11|Nausea and vomiting
R17|Jaundice, unspecified
R21|Rash and other nonspecific skin eruption
R31|Blood in urine, unspecified
R33|Retention of urine
R42|Dizziness and giddiness
R50.9|Fever, unspecified
R51|Headache
R53|Malaise and fatigue
R55|Fainting (syncope and collapse)
R56.0|Febrile convulsions
R60.9|Oedema, unspecified
R63.4|Abnormal weight loss
S06.0|Concussion
S06.9|Intracranial injury, unspecified
S42.0|Fracture of clavicle
S52.5|Fracture of lower end of radius
S52.9|Fracture of forearm, part unspecified
S62.6|Fracture of a finger
S72.0|Fracture of neck of femur
S82.9|Fracture of lower leg, part unspecified
S92.9|Fracture of foot, unspecified
S93.4|Ankle sprain
T14.1|Open wound, body region unspecified
T30.0|Burn, body region and degree unspecified
T60.0|Organophosphate and carbamate insecticide poisoning
T63.0|Snake bite (toxic effect of snake venom)
T78.2|Anaphylactic shock, unspecified
T78.4|Allergy, unspecified
U07.1|COVID-19, virus identified
Z00.0|General medical examination
Z00.1|Routine child health examination
Z30.9|Contraceptive management, unspecified
Z34.9|Supervision of normal pregnancy, unspecified
Z35.9|Supervision of high-risk pregnancy, unspecified
Z39.2|Routine postpartum follow-up
`;
const CODES = LIST.trim().split("\n").map((line) => {
  const [code, title] = line.split("|") as [string, string];
  return { code, title };
});
const titles = new Map(CODES.map((c) => [c.code, c.title]));

/** The official title when we know the code, so every record says the same. */
export const titleOf = (code: string, written: string) => titles.get(code) ?? written;

export function searchCodes(search: string) {
  const words = search.split(/\s+/).filter(Boolean).map(searchPattern);
  return CODES.filter((c) => words.every((word) => word.test(`${c.code} ${c.title}`))).slice(0, 12);
}
