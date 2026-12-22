-- Medicines doctors can search when writing a prescription. Rows with no doctor_id are the
-- shared dermatology list; the rest were added by a doctor and are only shown to that doctor.
-- Source and review copy: data/dermatology-medicines.txt
create table if not exists public.medicines (
  id uuid primary key default gen_random_uuid(),
  doctor_id uuid references public.doctors(id) on delete cascade,
  category text not null default '',
  name text not null check (length(name) between 2 and 160),
  form text not null check (length(form) between 2 and 40),
  strengths text[] not null default '{}',
  brands text[] not null default '{}',
  caution text not null default '',
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index if not exists medicines_unique on public.medicines (doctor_id, lower(name), lower(form)) nulls not distinct;
alter table public.medicines enable row level security;

-- "#Category" lines, then: name|form|strengths|brands|caution
with raw as (
  select ord, line from string_to_table($list$
#Acne
Adapalene|gel|0.1%;0.3%|Adaferin,Deriva,Adapen|Avoid in pregnancy
Adapalene|cream|0.1%|Deriva|Avoid in pregnancy
Adapalene + Benzoyl peroxide|gel|0.1% + 2.5%;0.3% + 2.5%|Epiduo,Deriva-BPO|Avoid in pregnancy
Adapalene + Clindamycin|gel|0.1% + 1%|Deriva-C,Deriva-CMS|Avoid in pregnancy
Azelaic acid|cream|10%;20%|Aziderm
Azelaic acid|gel|15%|Aziderm
Benzoyl peroxide|gel|2.5%;4%;5%;10%|Benzac AC,Persol AC,Brevoxyl
Benzoyl peroxide|face wash|2.5%;4%;5%|Benzac
Clindamycin|gel|1%|Clindac A,Faceclin
Clindamycin|lotion|1%|Clindac A
Clindamycin + Benzoyl peroxide|gel|1% + 2.5%;1% + 5%
Clindamycin + Nicotinamide|gel|1% + 4%|Clear Gel,Faceclin-NC
Clindamycin + Tretinoin|gel|1% + 0.025%||Avoid in pregnancy
Dapsone|gel|5%;7.5%|Acnedap
Glycolic acid|cream|6%;10%;12%|Glyco 6,Glyco-A
Glycolic acid|face wash|1%
Minocycline|gel|4%||Avoid in pregnancy
Nadifloxacin|cream|1%|Nadibact,Nadoxin
Nicotinamide|gel|4%|Nicogel
Salicylic acid|face wash|1%;2%|Saslic,Salicylix
Salicylic acid|gel|1%;2%
Tazarotene|gel|0.05%;0.1%|Tazret,Latez|Not in pregnancy
Tazarotene|cream|0.05%;0.1%|Tazret|Not in pregnancy
Tretinoin|cream|0.025%;0.05%;0.1%|Retino-A,A-Ret|Avoid in pregnancy
Tretinoin|gel|0.025%;0.04%;0.05%;0.1%|A-Ret,Retino-A Micro|Avoid in pregnancy
Isotretinoin|capsule|5 mg;10 mg;20 mg;30 mg;40 mg|Sotret,Isotroin,Tretiva|Not in pregnancy. Contraception and blood tests needed
Azithromycin|tablet|250 mg;500 mg|Azithral,Azee,Zithrox
Doxycycline|capsule|100 mg|Doxy-1|Avoid in pregnancy and under 8 years
Doxycycline|tablet|100 mg|Doxt|Avoid in pregnancy and under 8 years
Doxycycline (modified release)|capsule|40 mg||Avoid in pregnancy and under 8 years
Doxycycline + Lactobacillus|capsule|100 mg + 5 billion spores|Doxt-SL,Doxy-1 L-DR|Avoid in pregnancy and under 8 years
Minocycline|capsule|50 mg;100 mg|Minoz|Avoid in pregnancy and under 8 years
Minocycline (extended release)|tablet|45 mg;65 mg;90 mg|Minoz ER|Avoid in pregnancy and under 8 years
Lymecycline|capsule|408 mg|Lymzit,Lymerite|Avoid in pregnancy and under 8 years
Ethinylestradiol + Cyproterone|tablet|35 mcg + 2 mg|Diane-35,Ginette-35|Not in pregnancy. Check clot risk
Ethinylestradiol + Drospirenone|tablet|30 mcg + 3 mg;20 mcg + 3 mg|Yasmin,Yaz,Dronis|Not in pregnancy. Check clot risk
Spironolactone|tablet|25 mg;50 mg;100 mg|Aldactone|Not in pregnancy. Check potassium
Zinc|tablet|50 mg
#Rosacea
Metronidazole|gel|0.75%;1%|Metrogyl,Rozex
Ivermectin|cream|1%
#Pigmentation
Hydroquinone|cream|2%;3%;4%;5%|Eukroma,Melalite|Short courses only
Hydroquinone + Tretinoin + Mometasone|cream|2% + 0.025% + 0.1%|Melacare,Skinlite,Elosone HT|Contains a steroid. Short courses only. Avoid in pregnancy
Hydroquinone + Tretinoin + Fluocinolone|cream|2% + 0.025% + 0.01%;4% + 0.05% + 0.01%|Tri-Luma|Contains a steroid. Short courses only. Avoid in pregnancy
Kojic acid|cream|2%|Kojivit
Arbutin|cream|2%;5%
Tranexamic acid|cream|3%;5%
Tranexamic acid|serum|3%;5%
Tranexamic acid|tablet|250 mg;500 mg|Pause,Trapic,Texakind|Check clot risk
Vitamin C (Ascorbic acid)|serum|10%;15%;20%
Glutathione|tablet|250 mg;500 mg
#Steroid cream
Hydrocortisone acetate|cream|1%||Mild steroid
Hydrocortisone butyrate|cream|0.1%
Desonide|cream|0.05%|Desowen|Mild steroid
Desonide|lotion|0.05%|Desowen|Mild steroid
Clobetasone butyrate|cream|0.05%|Eumosone
Fluticasone propionate|cream|0.05%|Flutivate
Fluticasone propionate|ointment|0.005%|Flutivate
Mometasone furoate|cream|0.1%|Momate,Elocon,Elosone
Mometasone furoate|ointment|0.1%|Momate,Elocon
Mometasone furoate|lotion|0.1%|Momate,Elocon
Methylprednisolone aceponate|cream|0.1%|Advantan
Fluocinolone acetonide|cream|0.01%;0.025%|Flucort
Fluocinolone acetonide|scalp oil|0.01%
Triamcinolone acetonide|cream|0.1%
Triamcinolone acetonide|oral paste|0.1%|Kenacort,Tess
Betamethasone valerate|cream|0.05%;0.1%;0.12%|Betnovate
Betamethasone dipropionate|cream|0.05%;0.064%|Diprovate
Betamethasone dipropionate|lotion|0.05%|Diprovate
Beclomethasone dipropionate|cream|0.025%
Halometasone|cream|0.05%|Halovate|Strong steroid
Clobetasol propionate|cream|0.05%|Tenovate,Clobetamil,Lobate|Very strong steroid. Not for face or folds
Clobetasol propionate|ointment|0.05%|Tenovate|Very strong steroid. Not for face or folds
Clobetasol propionate|lotion|0.05%||Very strong steroid. Not for face or folds
Clobetasol propionate|shampoo|0.05%||Very strong steroid
Halobetasol propionate|cream|0.05%|Halox|Very strong steroid. Not for face or folds
Halobetasol propionate|ointment|0.05%|Halox|Very strong steroid. Not for face or folds
#Steroid combination
Mometasone + Fusidic acid|cream|0.1% + 2%|Momate-F|Contains a steroid
Mometasone + Salicylic acid|ointment|0.1% + 5%|Momate-S|Contains a steroid
Betamethasone valerate + Fusidic acid|cream|0.1% + 2%;0.12% + 2%|Fucibet,Fusiwal-B|Contains a steroid
Betamethasone + Neomycin|cream|0.1% + 0.5%;0.12% + 0.5%|Betnovate-N|Contains a steroid
Betamethasone dipropionate + Salicylic acid|ointment|0.05% + 3%;0.064% + 3%|Diprosalic|Contains a steroid
Betamethasone dipropionate + Salicylic acid|lotion|0.05% + 2%|Diprosalic|Contains a steroid
Clobetasol + Salicylic acid|ointment|0.05% + 3%;0.05% + 6%|Tenovate-S,Clobetamil-S|Very strong steroid
Halobetasol + Salicylic acid|ointment|0.05% + 3%;0.05% + 6%|Halox-S|Very strong steroid
Hydrocortisone + Fusidic acid|cream|1% + 2%|Fucidin-H|Contains a steroid
#Eczema
Tacrolimus|ointment|0.03%;0.1%|Tacroz,Protopic,Tacrovate,Talimus|0.1% from age 16 only
Pimecrolimus|cream|1%|Elidel,Pacroma
Crisaborole|ointment|2%
Tofacitinib|cream|2%
Tofacitinib|tablet|5 mg;11 mg|Tofajak,Jaktofa|Screen for TB and infection. Not in pregnancy
Baricitinib|tablet|2 mg;4 mg|Olumiant|Screen for TB and infection. Not in pregnancy
Upadacitinib|tablet|15 mg;30 mg|Rinvoq|Screen for TB and infection. Not in pregnancy
Abrocitinib|tablet|50 mg;100 mg;200 mg|Cibinqo|Screen for TB and infection. Not in pregnancy
Dupilumab|injection|200 mg;300 mg|Dupixent
#Psoriasis
Calcipotriol|ointment|0.005%|Daivonex
Calcipotriol + Betamethasone dipropionate|ointment|0.005% + 0.05%|Daivobet|Contains a steroid
Calcipotriol + Betamethasone dipropionate|gel|0.005% + 0.05%|Daivobet|Contains a steroid
Calcitriol|ointment|3 mcg/g
Tapinarof|cream|1%|Psorituf
Dithranol + Salicylic acid + Coal tar|ointment|1.15% + 1.15% + 5.3%|Derobin|Stains skin and clothes
Coal tar + Salicylic acid|shampoo|1% + 3%
Coal tar + Salicylic acid|ointment|6% + 3%|Salytar
Coal tar + Salicylic acid|scalp solution|1% + 3%|Ionax-T,Protar
Methotrexate|tablet|2.5 mg;5 mg;7.5 mg;10 mg;15 mg|Folitrax,Imutrex|ONCE A WEEK only. Not in pregnancy. Blood tests needed
Methotrexate|injection|7.5 mg;10 mg;15 mg;20 mg;25 mg|Folitrax|ONCE A WEEK only. Not in pregnancy. Blood tests needed
Acitretin|capsule|10 mg;25 mg|Acitrin,Acetec|Not in pregnancy, or for 3 years after
Cyclosporine|capsule|25 mg;50 mg;100 mg|Sandimmun Neoral,Panimun Bioral,Imusporin|Check blood pressure and kidneys
Apremilast|tablet|10 mg;20 mg;30 mg|Apraize,Aprezo|Avoid in pregnancy
Methoxsalen|tablet|10 mg|Melanocyl,Macsoralen|Only with supervised light treatment
Secukinumab|injection|150 mg|Scapho|Screen for TB and infection
Ixekizumab|injection|80 mg|Copellor|Screen for TB and infection
Adalimumab|injection|40 mg|Exemptia|Screen for TB and infection
Etanercept|injection|25 mg;50 mg|Etacept,Enbrel,Intacept|Screen for TB and infection
Infliximab|injection|100 mg|Remicade,Infimab|Screen for TB and infection
Ustekinumab|injection|45 mg;90 mg|Stelara|Screen for TB and infection
Guselkumab|injection|100 mg|Tremfya|Screen for TB and infection
Tildrakizumab|injection|100 mg|Ilumya|Screen for TB and infection
Itolizumab|injection|25 mg|Alzumab|Screen for TB and infection
#Fungal infection
Clotrimazole|cream|1%|Candid,Canesten,Surfaz
Clotrimazole|lotion|1%|Candid
Clotrimazole|dusting powder|1%|Candid,Abzorb
Clotrimazole|mouth paint|1%|Candid
Clotrimazole|vaginal tablet|100 mg;200 mg;500 mg|Candid-V6,Canesten
Miconazole|cream|2%|Daktarin,Zole
Ketoconazole|cream|2%|Nizral,Phytoral,Ketostar
Ketoconazole|soap|2%|Ketostar,Phytoral
Ketoconazole|tablet|200 mg|Nizral,Phytoral|Liver risk. Rarely first choice
Luliconazole|cream|1%|Lulifin,Lulican,Luliz,Lulibet
Luliconazole|lotion|1%|Lulifin,Luliz
Luliconazole|nail solution|5%
Sertaconazole|cream|2%|Onabet,Sertacide
Sertaconazole|lotion|2%|Onabet
Eberconazole|cream|1%|Ebernet
Oxiconazole|cream|1%|Zoderm
Efinaconazole|nail solution|10%
Terbinafine|cream|1%|Lamisil,Terbicip,Sebifin,Zimig
Terbinafine|dusting powder|1%
Butenafine|cream|1%|Butop,Fintop
Amorolfine|cream|0.25%|Amrolstar,Loceryl
Amorolfine|nail lacquer|5%|Loceryl
Ciclopirox olamine|cream|1%|Onylac,Olamin
Ciclopirox|nail lacquer|8%|Onylac
Tolnaftate|cream|1%|Tinaderm
Whitfield (Benzoic acid + Salicylic acid)|ointment|6% + 3%|Ringcutter
Nystatin|oral suspension|1 lakh IU/ml|Mycostatin
Selenium sulfide|shampoo|1%;2.5%|Selsun
Itraconazole|capsule|100 mg;200 mg|Canditral,Itaspor,Candiforce,Itrasys|Check interactions. Avoid in heart failure and pregnancy
Itraconazole (super bioavailable)|capsule|50 mg;65 mg;100 mg;130 mg||Check interactions. Avoid in heart failure and pregnancy
Terbinafine|tablet|250 mg;500 mg|Lamisil,Terbicip,Sebifin,Zimig|Check liver
Fluconazole|tablet|50 mg;100 mg;150 mg;200 mg;300 mg;400 mg|Forcan,Zocon,Syscan,Flucos|Check interactions. Avoid in pregnancy
Fluconazole|capsule|150 mg|Zocon|Check interactions. Avoid in pregnancy
Griseofulvin|tablet|125 mg;250 mg;375 mg;500 mg|Grisovin FP|Not in pregnancy
Voriconazole|tablet|50 mg;200 mg|Vfend,Voritek|Check liver and interactions
#Bacterial infection
Mupirocin|ointment|2%|T-Bact,Bactroban,Mupinase
Mupirocin|cream|2%|T-Bact
Fusidic acid|cream|2%|Fucidin,Fusiwal
Sodium fusidate|ointment|2%|Fucidin
Ozenoxacin|cream|1%
Framycetin|cream|1%|Soframycin
Neomycin + Polymyxin B + Bacitracin|ointment|3400 IU + 5000 IU + 400 IU|Neosporin
Neomycin + Polymyxin B + Bacitracin|dusting powder|3400 IU + 5000 IU + 400 IU|Neosporin
Silver sulfadiazine|cream|1%|Silverex,Burnheal
Silver nitrate|gel|0.2%|Silverex Ionic,Megaheal
Povidone iodine|ointment|5%;10%|Betadine,Wokadine
Povidone iodine|solution|5%;10%|Betadine
Povidone iodine|surgical scrub|7.5%|Betadine
Chlorhexidine|solution|2%;4%
Potassium permanganate|soak|1 in 10,000||For soaking only, not to swallow
Amoxicillin + Clavulanic acid|tablet|375 mg;625 mg;1000 mg|Augmentin,Clavam,Moxikind-CV|Ask about penicillin allergy
Amoxicillin + Clavulanic acid|oral suspension|228.5 mg/5 ml;457 mg/5 ml|Augmentin Duo,Clavam|Ask about penicillin allergy
Amoxicillin|capsule|250 mg;500 mg|Mox,Novamox|Ask about penicillin allergy
Cloxacillin|capsule|250 mg;500 mg||Ask about penicillin allergy
Cephalexin|capsule|250 mg;500 mg|Phexin,Sporidex|Ask about penicillin allergy
Cefadroxil|tablet|250 mg;500 mg|Droxyl,Cefadrox|Ask about penicillin allergy
Cefuroxime|tablet|250 mg;500 mg|Ceftum,Zocef|Ask about penicillin allergy
Cefixime|tablet|100 mg;200 mg|Taxim-O,Zifi|Ask about penicillin allergy
Cefpodoxime|tablet|100 mg;200 mg|Cepodem,Monocef-O|Ask about penicillin allergy
Clindamycin|capsule|150 mg;300 mg|Dalacin C,Dalcap
Linezolid|tablet|600 mg|Lizolid,Linospan
Erythromycin|tablet|250 mg;500 mg|Althrocin,Erythrocin
Roxithromycin|tablet|150 mg;300 mg|Roxid
Clarithromycin|tablet|250 mg;500 mg|Claribid,Crixan
Faropenem|tablet|200 mg;300 mg|Farobact
Trimethoprim + Sulfamethoxazole|tablet|80 mg + 400 mg;160 mg + 800 mg|Septran,Bactrim|Ask about sulfa allergy
Levofloxacin|tablet|250 mg;500 mg;750 mg|Levoflox,Loxof
Ciprofloxacin|tablet|250 mg;500 mg|Ciplox,Cifran
#Viral infection
Aciclovir|cream|5%|Zovirax,Acivir,Herpex
Aciclovir|tablet|200 mg;400 mg;800 mg|Zovirax,Acivir,Herpex
Valaciclovir|tablet|500 mg;1000 mg|Valcivir,Zimivir,Valtrex
Famciclovir|tablet|250 mg;500 mg|Famtrex,Virovir
#Warts and corns
Salicylic acid + Lactic acid|paint|16.7% + 16.7%|Duofilm,Salactin
Imiquimod|cream|5%|Imiquad,Nilwart
Podophyllotoxin|solution|0.5%||Not in pregnancy
Podophyllin resin|solution|20%;25%|Podowart|Applied by the doctor. Not in pregnancy
Fluorouracil|cream|1%;5%|Flonida|Not in pregnancy
Potassium hydroxide|solution|5%;10%
Trichloroacetic acid|solution|30%;50%;80%||Applied by the doctor
#Scabies and lice
Permethrin|cream|5%|Permite,Scabper,Elimite
Permethrin|lotion|1%;5%|Permite,Perlice
Ivermectin|tablet|3 mg;6 mg;12 mg|Ivermectol,Iverheal,Ivecop|Avoid in pregnancy and under 15 kg
Ivermectin|lotion|0.5%
Benzyl benzoate|lotion|25%|Ascabiol
Crotamiton|cream|10%|Eurax,Crotorax
Sulphur|ointment|5%;10%
Gamma benzene hexachloride|lotion|1%|Gab|Not in children, pregnancy or epilepsy
Albendazole|tablet|400 mg|Zentel,Bandy|Avoid in pregnancy
#Itching and allergy
Cetirizine|tablet|5 mg;10 mg|Cetzine,Okacet,Alerid|May cause sleepiness
Cetirizine|syrup|5 mg/5 ml|Cetzine,Alerid|May cause sleepiness
Levocetirizine|tablet|5 mg;10 mg|Levocet,Xyzal,Teczine,Vozet|May cause sleepiness
Levocetirizine|syrup|2.5 mg/5 ml|Levocet,Teczine|May cause sleepiness
Levocetirizine + Montelukast|tablet|5 mg + 10 mg|Montair-LC,Montek-LC,Levocet-M|May cause sleepiness
Fexofenadine|tablet|30 mg;120 mg;180 mg|Allegra,Fexova
Fexofenadine|oral suspension|30 mg/5 ml|Allegra
Loratadine|tablet|10 mg|Lorfast
Desloratadine|tablet|5 mg|Deslor
Ebastine|tablet|10 mg;20 mg|Ebast
Bilastine|tablet|20 mg|Bilasure,Bilaxten|Empty stomach
Rupatadine|tablet|10 mg|Rupahist,Rupanex
Olopatadine|tablet|5 mg||May cause sleepiness
Bepotastine|tablet|10 mg|Talion
Hydroxyzine|tablet|10 mg;25 mg|Atarax|Causes sleepiness
Hydroxyzine|syrup|10 mg/5 ml|Atarax|Causes sleepiness
Chlorpheniramine|tablet|4 mg|Cadistin|Causes sleepiness
Pheniramine|tablet|25 mg;50 mg|Avil|Causes sleepiness
Cyproheptadine|tablet|4 mg|Practin,Ciplactin|Causes sleepiness
Doxepin|capsule|10 mg;25 mg|Doxin,Spectra|Causes sleepiness
Doxepin|cream|5%||May cause sleepiness
Montelukast|tablet|4 mg;5 mg;10 mg|Montair,Singulair
Famotidine|tablet|20 mg;40 mg|Famocid
Omalizumab|injection|150 mg|Xolair|Given under supervision
Calamine|lotion|IP|Lacto Calamine
Pramoxine + Calamine|lotion|1% + 8%
Gabapentin|capsule|100 mg;300 mg|Gabapin,Neurontin|Causes sleepiness
Pregabalin|capsule|50 mg;75 mg;150 mg|Lyrica,Pregalin|Causes sleepiness
#Hair and scalp
Minoxidil|scalp solution|2%;5%;10%|Tugain,Mintop,Morr,Hair4U|Avoid in pregnancy
Minoxidil|foam|5%|Tugain|Avoid in pregnancy
Minoxidil|tablet|2.5 mg;5 mg;10 mg|Loniten|Check blood pressure and heart. Avoid in pregnancy
Minoxidil + Finasteride|scalp solution|5% + 0.1%|Morr-F,Mintop-F|Men only. Must not be handled in pregnancy
Finasteride|tablet|1 mg|Finpecia,Finax,Fincar 1|Men only. Must not be handled in pregnancy
Dutasteride|capsule|0.5 mg|Dutas,Duprost,Avodart|Men only. Must not be handled in pregnancy
Redensyl + Capixyl + Procapil|hair serum|as labelled
Bimatoprost|eyelash solution|0.03%|Careprost
Ketoconazole|shampoo|1%;2%|Nizral,Ketomac,Scalpe,KZ
Ketoconazole + Zinc pyrithione|shampoo|2% + 1%|Scalpe Plus,Ketomac-Z
Ciclopirox + Zinc pyrithione|shampoo|1% + 1%
Coal tar|shampoo|1%;4%
Salicylic acid|scalp lotion|3%
Piroctone olamine|shampoo|0.5%;1%
Eflornithine|cream|11.5%;13.9%|Eflora|Avoid in pregnancy
Biotin|tablet|5 mg;10 mg||Stop before blood tests
#Vitiligo
Methoxsalen|lotion|0.75%;1%|Melanocyl|Can burn skin. Only with supervised sun or light
Trioxsalen|tablet|5 mg;25 mg|Neosoralen|Only with supervised sun or light
Human placental extract|gel|0.1 g/g|Placentrex
Decapeptide (bFGF)|lotion|as labelled|Melgain
#Sweating
Aluminium chloride hexahydrate|solution|20%
Glycopyrrolate|tablet|1 mg;2 mg
Oxybutynin|tablet|2.5 mg;5 mg|Oxyspas
#Moisturiser
Urea|cream|5%;10%;20%;40%|Cotaryl
Urea + Lactic acid|cream|10% + 5%;12% + 6%|Cotaryl
Ammonium lactate|lotion|12%
Salicylic acid|ointment|3%;6%;12%|Salicylix SF
White soft paraffin + Light liquid paraffin|cream|13.2% + 10.2%|Moisturex Soft,Venusia,Emolene
White soft paraffin|ointment|100%|Vaseline
Liquid paraffin|lotion|as labelled
Ceramide moisturiser|cream|as labelled|CeraVe,Cetaphil Restoraderm,Atoderm
Ceramide moisturiser|lotion|as labelled|CeraVe,Cetaphil
Colloidal oatmeal|cream|1%|Aveeno
Glycerin|lotion|as labelled
Zinc oxide|cream|10%;20%;25%|Siloderm,Zinderm
Dimethicone|cream|as labelled
Gentle cleanser|lotion|as labelled|Cetaphil
Petroleum lip balm|balm|as labelled
#Sunscreen
Sunscreen SPF 30|cream|SPF 30
Sunscreen SPF 50|gel|SPF 50;SPF 50+|La Shield,Photostable,Suncros,UV Doux
Sunscreen SPF 50|lotion|SPF 50;SPF 50+|Suncros,Sunstop
Mineral sunscreen (Zinc oxide + Titanium dioxide)|cream|SPF 30;SPF 50
#Scars
Silicone|gel|as labelled|Dermatix,Kelo-cote
Silicone|sheet|as labelled
Heparin + Allantoin + Onion extract|gel|as labelled|Contractubex,Hexilak
Triamcinolone acetonide|injection|10 mg/ml;40 mg/ml|Kenacort,Tricort|Injected by the doctor
#Oral steroid
Prednisolone|tablet|5 mg;10 mg;20 mg;40 mg|Omnacortil,Wysolone|Don't stop suddenly. Check sugar and BP
Methylprednisolone|tablet|4 mg;8 mg;16 mg|Medrol,Ivepred|Don't stop suddenly. Check sugar and BP
Deflazacort|tablet|6 mg;12 mg;18 mg;24 mg;30 mg|Defcort,Defza|Don't stop suddenly. Check sugar and BP
Betamethasone|tablet|0.5 mg;1 mg|Betnesol,Betnelan|Don't stop suddenly. Check sugar and BP
Dexamethasone|tablet|0.5 mg;4 mg|Dexona,Decdan|Don't stop suddenly. Check sugar and BP
Triamcinolone acetonide (into muscle)|injection|40 mg/ml|Kenacort|Injected by the doctor
#Autoimmune
Azathioprine|tablet|25 mg;50 mg|Imuran,Azoran|Blood tests needed
Mycophenolate mofetil|tablet|250 mg;500 mg|Cellcept,Mycept|Not in pregnancy. Blood tests needed
Hydroxychloroquine|tablet|200 mg;300 mg;400 mg|HCQS,Plaquenil|Yearly eye check
Cyclophosphamide|tablet|50 mg|Endoxan|Not in pregnancy. Blood tests needed
Dapsone|tablet|25 mg;50 mg;100 mg||Check G6PD first
Colchicine|tablet|0.5 mg|Zycolchin,Goutnil
Thalidomide|capsule|50 mg;100 mg||NEVER in pregnancy. Contraception needed
Rituximab|injection|100 mg;500 mg|Reditux,Mabthera|Screen for TB and hepatitis B
Pentoxifylline|tablet|400 mg|Trental
Nicotinamide|tablet|250 mg;500 mg
Sulfasalazine|tablet|500 mg;1000 mg|Saaz|Ask about sulfa allergy
#Leprosy
Rifampicin|capsule|150 mg;300 mg;450 mg;600 mg|R-Cin|Turns urine orange. Check interactions
Clofazimine|capsule|50 mg;100 mg||Can darken skin
#Vitamins
Vitamin D3 (Cholecalciferol)|capsule|60,000 IU|Uprise-D3,D-Rise|Usually once a week
Vitamin D3 (Cholecalciferol)|tablet|1,000 IU;2,000 IU;60,000 IU
Vitamin D3 (Cholecalciferol)|sachet|60,000 IU|Calcirol|Usually once a week
Vitamin E|capsule|200 mg;400 mg|Evion
Vitamin C|tablet|500 mg|Limcee,Celin
Vitamin B complex|tablet|as labelled|Becosules,Neurobion Forte
Folic acid|tablet|1 mg;5 mg|Folvite
Iron (Ferrous ascorbate) + Folic acid|tablet|100 mg + 1.5 mg|Orofer XT
Methylcobalamin|tablet|500 mcg;1500 mcg|Methycobal,Nurokind
Calcium + Vitamin D3|tablet|500 mg + 250 IU|Shelcal
Zinc sulphate|tablet|20 mg;50 mg
Vitamin A|capsule|25,000 IU;50,000 IU|Aquasol A|Not in pregnancy
#Pain and stomach
Paracetamol|tablet|500 mg;650 mg|Crocin,Dolo 650,Calpol
Ibuprofen|tablet|200 mg;400 mg;600 mg|Brufen|After food
Aceclofenac|tablet|100 mg|Zerodol,Hifenac|After food
Aceclofenac + Paracetamol|tablet|100 mg + 325 mg|Zerodol-P,Hifenac-P|After food
Pantoprazole|tablet|20 mg;40 mg|Pan,Pantocid|Before breakfast
Omeprazole|capsule|20 mg;40 mg|Omez|Before breakfast
Lignocaine + Prilocaine|cream|2.5% + 2.5%|Prilox,Asthesia
Lignocaine|gel|2%|Xylocaine
Benzydamine|mouthwash|0.15%|Tantum
Heparin|gel|200 IU/g|Thrombophob
$list$, E'\n') with ordinality as t(line, ord) where line <> ''
), grouped as (
  select ord, line, max(ord) filter (where line like '#%') over (order by ord) as head from raw
)
insert into public.medicines (category, name, form, strengths, brands, caution)
select substr(h.line, 2), split_part(g.line, '|', 1), split_part(g.line, '|', 2),
  string_to_array(split_part(g.line, '|', 3), ';'), string_to_array(split_part(g.line, '|', 4), ','), split_part(g.line, '|', 5)
from grouped g join raw h on h.ord = g.head
where g.line not like '#%'
on conflict do nothing;
