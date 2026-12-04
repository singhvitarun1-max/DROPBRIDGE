"""Script, on-screen data and sources for "How Much Protein Do You Actually Need?".

Each scene has:
  type      -> which renderer in render.py draws it
  chapter   -> small label above the title
  title     -> scene heading
  evidence  -> "Strong" | "Moderate" | "Weak" | "Expert opinion" | None
  lines     -> narration, one sentence per entry (also used as subtitles)
  items     -> on-screen elements; "at" = index of the sentence that reveals it

Numbers are approximate where stated. Edit this file to change the video;
render.py does not need to change.
"""

TITLE = "How Much Protein Do You Actually Need?"

SCENES = [
    # ------------------------------------------------------------------ 0
    {
        "type": "title",
        "chapter": "",
        "title": TITLE,
        "subtitle": "What the evidence says — by goal, age and diet",
        "evidence": None,
        "lines": [
            "How much protein do you actually need?",
            "Depending on who you ask, the answer ranges from 'you already eat too much' to 'double it'.",
            "In the next ten minutes, we'll look at what the research actually shows.",
            "We'll cover the official minimum, what changes for lifting, ageing, fat loss and pregnancy, "
            "how to spread protein across meals, protein quality, safety, and a simple plan you can use today.",
        ],
        "items": [
            {"at": 0, "kind": "title"},
            {"at": 1, "kind": "subtitle"},
            {"at": 3, "kind": "agenda"},
        ],
        "agenda": ["Official minimum", "Goals & life stages", "Meals & timing",
                   "Protein quality", "Safety", "Your plan"],
    },
    # ------------------------------------------------------------------ 1
    {
        "type": "bullets",
        "chapter": "Basics",
        "title": "Why protein matters",
        "evidence": "Strong",
        "lines": [
            "First, why does protein matter at all?",
            "Proteins are built from twenty amino acids.",
            "Nine of them are essential, which means your body cannot make them, so they must come from food.",
            "Protein forms your muscles, enzymes, hormones, antibodies, skin and hair.",
            "These tissues are constantly being broken down and rebuilt, every single day.",
            "And unlike fat or carbohydrate, your body has no dedicated protein store to draw on.",
            "So you need a regular supply from your diet.",
        ],
        "items": [
            {"at": 1, "text": "Built from 20 amino acids — 9 are essential (must come from food)"},
            {"at": 3, "text": "Muscle, enzymes, hormones, antibodies, skin, hair"},
            {"at": 4, "text": "Body proteins are broken down and rebuilt every day"},
            {"at": 5, "text": "No dedicated storage — you need a steady daily supply"},
        ],
    },
    # ------------------------------------------------------------------ 2
    {
        "type": "stat",
        "chapter": "1 · The official minimum",
        "title": "The RDA: a floor, not a target",
        "evidence": "Strong",
        "stat": "0.8",
        "unit": "g per kg body weight / day",
        "caption": "RDA for healthy adults (IOM 2005)\nWHO/FAO/UNU 2007 & ICMR-NIN 2020: 0.83",
        "lines": [
            "Let's start with the official number.",
            "The recommended dietary allowance for healthy adults is 0.8 grams of protein per kilogram of body weight per day.",
            "The World Health Organization and India's ICMR use a very similar figure of 0.83.",
            "These numbers come from nitrogen balance studies, and they are solid.",
            "But here is the key point most people miss.",
            "The RDA is the amount that covers the minimum needs of about 97% of healthy adults.",
            "It is designed to prevent deficiency.",
            "It is not designed to tell you what is optimal for building muscle, ageing well or losing fat.",
            "Some newer studies, using a method called indicator amino acid oxidation, suggest the true requirement "
            "may be somewhat higher, around 1 to 1.2 grams per kilogram.",
            "That evidence is promising, but still limited.",
        ],
        "items": [
            {"at": 1, "kind": "stat"},
            {"at": 3, "text": "Based on nitrogen-balance studies"},
            {"at": 5, "text": "Covers minimum needs of ~97.5% of healthy adults"},
            {"at": 6, "text": "Prevents deficiency — not set for muscle, ageing or fat loss"},
            {"at": 8, "text": "Newer IAAO method: maybe ~1.0–1.2 g/kg (Elango 2010) — limited evidence"},
        ],
    },
    # ------------------------------------------------------------------ 3
    {
        "type": "calc",
        "chapter": "1 · The official minimum",
        "title": "Your minimum, in grams",
        "evidence": None,
        "formula": "Body weight (kg)  ×  0.8  =  grams of protein / day",
        "lines": [
            "Here is what that looks like in practice.",
            "Take your body weight in kilograms and multiply by 0.8.",
            "A 60 kilogram person needs about 48 grams a day.",
            "A 70 kilogram person needs about 56 grams.",
            "An 80 kilogram person needs about 64.",
            "If you live with obesity, using your total body weight can overestimate your needs.",
            "Many clinicians instead use an adjusted or goal body weight.",
            "That approach is based on expert opinion rather than trials, so treat it as a sensible guide, not a rule.",
        ],
        "items": [
            {"at": 1, "kind": "formula"},
            {"at": 2, "kg": 50, "g": 40},
            {"at": 2, "kg": 60, "g": 48},
            {"at": 3, "kg": 70, "g": 56},
            {"at": 4, "kg": 80, "g": 64},
            {"at": 4, "kg": 90, "g": 72},
            {"at": 5, "kind": "note",
             "text": "Living with obesity? Clinicians often use adjusted or goal body weight (expert opinion)."},
        ],
    },
    # ------------------------------------------------------------------ 4
    {
        "type": "stat",
        "chapter": "2 · Goals & life stages",
        "title": "Strength training",
        "evidence": "Strong",
        "stat": "1.6",
        "unit": "g/kg/day — benefit plateau",
        "caption": "Morton et al. 2018, Br J Sports Med\n49 RCTs · 1,863 participants",
        "lines": [
            "Now, what if you lift weights?",
            "The best evidence here is a 2018 meta-analysis by Morton and colleagues, pooling 49 randomized "
            "controlled trials with nearly 1,900 participants.",
            "Adding protein to resistance training increased gains in muscle mass and strength.",
            "But the benefit plateaued at around 1.6 grams per kilogram per day.",
            "Because of uncertainty in the data, the upper confidence limit was about 2.2 grams.",
            "So if you want to cover your bases, aim for 1.6, and going up to 2.2 is reasonable.",
            "Keep expectations realistic, though.",
            "The extra gain from protein was modest, about a third of a kilogram of lean mass over the study periods.",
            "Training is the main driver.",
            "Protein supports it; it does not replace it.",
        ],
        "items": [
            {"at": 3, "kind": "stat"},
            {"at": 2, "text": "Protein + resistance training → more muscle & strength"},
            {"at": 4, "text": "Upper 95% CI ≈ 2.2 g/kg — a safe ceiling for 'maximising'"},
            {"at": 7, "text": "Extra gain is modest: ≈ +0.3 kg lean mass vs. training alone"},
            {"at": 8, "text": "Training is the main driver; protein amplifies it"},
        ],
    },
    # ------------------------------------------------------------------ 5
    {
        "type": "stat",
        "chapter": "2 · Goals & life stages",
        "title": "Older adults (65+)",
        "evidence": "Moderate",
        "stat": "1.0–1.2",
        "unit": "g/kg/day (healthy older adults)",
        "caption": "PROT-AGE 2013 · ESPEN 2014\n1.2–1.5 g/kg with acute or chronic illness",
        "lines": [
            "After about the age of 65, needs appear to rise.",
            "Ageing muscle shows what researchers call anabolic resistance.",
            "It responds less to the same dose of protein.",
            "Expert groups such as PROT-AGE and the European Society for Clinical Nutrition recommend 1 to 1.2 grams "
            "per kilogram for healthy older adults, and 1.2 to 1.5 for those with acute or chronic illness.",
            "Each meal should ideally contain around 25 to 40 grams.",
            "Trial results on protein alone are mixed.",
            "The most consistent benefits appear when higher protein is combined with resistance exercise.",
            "So the evidence here is moderate, but the downside of following it is small, unless you have advanced kidney disease.",
        ],
        "items": [
            {"at": 3, "kind": "stat"},
            {"at": 1, "text": "'Anabolic resistance': older muscle responds less to the same dose"},
            {"at": 4, "text": "Aim for ~25–40 g protein per meal"},
            {"at": 5, "text": "Protein alone: mixed trial results"},
            {"at": 6, "text": "Best results: higher protein + resistance training"},
            {"at": 7, "text": "Exception: advanced kidney disease — ask your doctor"},
        ],
    },
    # ------------------------------------------------------------------ 6
    {
        "type": "stat",
        "chapter": "2 · Goals & life stages",
        "title": "Fat loss",
        "evidence": "Moderate",
        "stat": "1.2–1.6",
        "unit": "g/kg/day for most people",
        "caption": "Wycherley et al. 2012, Am J Clin Nutr\nLean athletes: 2.3–3.1 g/kg lean mass (Helms 2014)",
        "lines": [
            "What about fat loss?",
            "When you eat in a calorie deficit, you risk losing muscle along with fat.",
            "A 2012 meta-analysis by Wycherley and colleagues found that higher protein diets during weight loss "
            "helped preserve lean mass, and led to slightly greater fat loss.",
            "A practical range for most people is 1.2 to 1.6 grams per kilogram.",
            "Protein is also the most filling macronutrient, and your body uses roughly 20 to 30% of its calories just to digest it.",
            "For lean, trained people dieting aggressively, a review by Helms and colleagues suggested 2.3 to 3.1 grams "
            "per kilogram of lean body mass.",
            "That higher figure is mainly relevant to physique athletes, not to the average person.",
        ],
        "items": [
            {"at": 3, "kind": "stat"},
            {"at": 2, "text": "Preserves lean mass in a calorie deficit; slightly more fat lost"},
            {"at": 4, "text": "Most filling macronutrient"},
            {"at": 4, "text": "~20–30% of protein calories are used to digest it"},
            {"at": 5, "text": "Lean athletes cutting hard: 2.3–3.1 g per kg lean mass"},
        ],
    },
    # ------------------------------------------------------------------ 7
    {
        "type": "cards",
        "chapter": "2 · Goals & life stages",
        "title": "Other groups",
        "evidence": None,
        "lines": [
            "A few other groups deserve a mention.",
            "Endurance athletes typically need around 1.2 to 1.6 grams per kilogram, and the joint sports nutrition "
            "position of the American College of Sports Medicine supports 1.2 to 2 for athletes in general.",
            "During pregnancy, the official recommendation rises to 1.1 grams per kilogram, which is about 25 extra grams "
            "per day in the second half of pregnancy.",
            "Small studies using newer methods suggest late pregnancy needs might be closer to 1.5, but that has not yet changed guidelines.",
            "During breastfeeding, the recommendation is 1.3 grams per kilogram.",
            "And if you eat a fully plant-based diet, aiming about 10% higher than your target is a sensible buffer, "
            "because plant proteins are slightly less digestible.",
            "That last point is expert opinion rather than trial evidence.",
        ],
        "items": [
            {"at": 1, "head": "Endurance athletes", "big": "1.2–1.6",
             "note": "ACSM/AND/DC 2016: 1.2–2.0 g/kg for athletes", "ev": "Moderate"},
            {"at": 2, "head": "Pregnancy", "big": "1.1",
             "note": "≈ +25 g/day in 2nd half · IAAO studies: ~1.5 late (Stephens 2015)", "ev": "Moderate"},
            {"at": 4, "head": "Breastfeeding", "big": "1.3",
             "note": "IOM RDA for lactation", "ev": "Moderate"},
            {"at": 5, "head": "Fully plant-based", "big": "+~10%",
             "note": "Buffer for lower digestibility of plant proteins", "ev": "Expert opinion"},
        ],
    },
    # ------------------------------------------------------------------ 8
    {
        "type": "meals",
        "chapter": "3 · Meals & timing",
        "title": "Spreading protein across the day",
        "evidence": "Moderate",
        "lines": [
            "Next, how should you spread it out?",
            "Studies measuring muscle protein synthesis suggest that about 0.3 to 0.4 grams per kilogram per meal, "
            "roughly 25 to 40 grams for most adults, gives a strong response.",
            "Many people eat very little protein at breakfast and most of it at dinner.",
            "Spreading it more evenly across three or four meals is a reasonable strategy, especially for older adults.",
            "But two myths need correcting.",
            "First, the idea that your body can only use 30 grams at a time.",
            "A 2023 study by Trommelen and colleagues found that a 100 gram dose produced a larger and longer-lasting "
            "anabolic response than 25 grams.",
            "Protein is not wasted; it is just used more slowly.",
            "Second, the narrow 'anabolic window' after training.",
            "Meta-analyses show that your total daily intake matters far more than exact timing.",
        ],
        "items": [
            {"at": 1, "kind": "target"},
            {"at": 2, "kind": "group", "name": "Typical day", "vals": [10, 20, 5, 55]},
            {"at": 3, "kind": "group", "name": "Balanced day", "vals": [30, 30, 25, 30]},
            {"at": 5, "kind": "myth", "head": "Myth: “Only 30 g can be used per meal”",
             "body": "100 g gave a larger, longer anabolic response than 25 g (Trommelen 2023)."},
            {"at": 8, "kind": "myth", "head": "Myth: “The 30-minute anabolic window”",
             "body": "Total daily protein matters far more than exact timing (Schoenfeld 2013)."},
        ],
        "meal_names": ["Breakfast", "Lunch", "Snack", "Dinner"],
    },
    # ------------------------------------------------------------------ 9
    {
        "type": "hbars",
        "chapter": "4 · Protein quality",
        "title": "Protein quality: DIAAS scores",
        "evidence": "Moderate",
        "footnote": "Approximate DIAAS values (mostly pig-model data; vary with processing & cooking). "
                    "Sources: FAO 2013, Rutherfurd 2015 and others.",
        "lines": [
            "Not all proteins are equal.",
            "Protein quality depends on how many essential amino acids a food provides, and how well you digest them.",
            "The current gold standard is the DIAAS score, recommended by the FAO in 2013.",
            "A score of 1 or higher means excellent quality.",
            "Dairy, eggs, whey and meat score above 1.",
            "Soy and pea proteins score in the 0.8 to 0.9 range, which is still good.",
            "Cereals like rice and wheat score much lower, mainly because they are short in the amino acid lysine.",
            "The good news is that combinations fix this.",
            "Legumes are rich in lysine, while grains supply methionine.",
            "That is why classic pairings like dal and rice, or beans and corn, work so well together.",
            "One caveat: most DIAAS values come from studies in pigs, and numbers vary with processing and cooking, "
            "so treat them as approximate.",
        ],
        "items": [
            {"at": 4, "label": "Whole milk powder", "v": 1.22, "src": "animal"},
            {"at": 4, "label": "Egg (boiled)", "v": 1.13, "src": "animal"},
            {"at": 4, "label": "Whey protein isolate", "v": 1.09, "src": "animal"},
            {"at": 4, "label": "Chicken breast", "v": 1.08, "src": "animal"},
            {"at": 5, "label": "Soy protein isolate", "v": 0.90, "src": "plant"},
            {"at": 5, "label": "Pea protein", "v": 0.82, "src": "plant"},
            {"at": 6, "label": "Cooked rice", "v": 0.60, "src": "plant"},
            {"at": 6, "label": "Wheat", "v": 0.45, "src": "plant"},
            {"at": 9, "kind": "combo", "text": "Legumes + grains complement each other"},
        ],
    },
    # ------------------------------------------------------------------ 10
    {
        "type": "foods",
        "chapter": "5 · Real food",
        "title": "Protein in common foods",
        "evidence": None,
        "footnote": "Approximate values (USDA FoodData Central / IFCT 2017). Check labels — brands and recipes vary.",
        "lines": [
            "So what does this look like in real food?",
            "Here are approximate values.",
            "Three large eggs give about 19 grams.",
            "100 grams of cooked chicken breast gives about 31.",
            "A 200 gram serving of plain Greek yogurt gives around 20.",
            "100 grams of paneer gives about 18, and the same amount of firm tofu gives about 15.",
            "A cup of cooked lentils, about 200 grams, gives about 18 grams, and a cup of cooked chickpeas about 14.",
            "Thin, watery dal contains much less.",
            "A scoop of whey gives roughly 20 to 25 grams, while a glass of milk gives about 8.",
            "Values vary by brand and recipe, so check labels where you can.",
        ],
        "items": [
            {"at": 2, "food": "Eggs", "serv": "3 large", "g": 19},
            {"at": 3, "food": "Chicken breast, cooked", "serv": "100 g", "g": 31},
            {"at": 4, "food": "Greek yogurt, plain", "serv": "200 g", "g": 20},
            {"at": 5, "food": "Paneer", "serv": "100 g", "g": 18},
            {"at": 5, "food": "Tofu, firm", "serv": "100 g", "g": 15},
            {"at": 6, "food": "Lentils / thick dal, cooked", "serv": "1 cup (~200 g)", "g": 18},
            {"at": 6, "food": "Chickpeas, cooked", "serv": "1 cup (~165 g)", "g": 14},
            {"at": 8, "food": "Whey protein", "serv": "1 scoop (~30 g)", "g": 22},
            {"at": 8, "food": "Milk", "serv": "1 glass (250 ml)", "g": 8},
        ],
    },
    # ------------------------------------------------------------------ 11
    {
        "type": "bullets",
        "chapter": "6 · Safety",
        "title": "Is high protein safe?",
        "evidence": "Moderate",
        "lines": [
            "Is high protein safe?",
            "For people with healthy kidneys, a 2018 meta-analysis by Devries and colleagues found no meaningful "
            "effect of higher protein intakes on kidney function.",
            "However, if you have chronic kidney disease, the picture is different.",
            "Guidelines usually recommend lower intakes, around 0.55 to 0.6 grams per kilogram for people not on dialysis, "
            "under medical supervision.",
            "So if you have kidney disease, or diabetes with kidney involvement, talk to your doctor before increasing protein.",
            "For bone health, meta-analyses suggest higher protein is not harmful, and may be modestly beneficial.",
            "No official upper limit exists, and intakes up to around 2 grams per kilogram appear safe long term for healthy adults.",
            "Finally, the source matters.",
            "Processed meat is classified as a cause of colorectal cancer, so it is better to rely on fish, poultry, dairy, "
            "eggs, legumes and soy.",
        ],
        "items": [
            {"at": 1, "tag": "OK", "tc": "good",
             "text": "Healthy kidneys: no meaningful harm found (Devries 2018 meta-analysis)"},
            {"at": 2, "tag": "CAUTION", "tc": "bad",
             "text": "Chronic kidney disease: often 0.55–0.6 g/kg if not on dialysis (KDOQI 2020) — see your doctor"},
            {"at": 5, "tag": "OK", "tc": "good",
             "text": "Bones: not harmful, possibly modest benefit (Shams-White 2017)"},
            {"at": 6, "tag": "OPINION", "tc": "muted",
             "text": "No official upper limit; ~2 g/kg long-term appears safe in healthy adults"},
            {"at": 8, "tag": "SOURCE", "tc": "warn",
             "text": "Processed meat: IARC Group 1 carcinogen — favour fish, poultry, dairy, eggs, legumes, soy"},
        ],
    },
    # ------------------------------------------------------------------ 12
    {
        "type": "ranges",
        "chapter": "Summary",
        "title": "Daily targets at a glance (g per kg body weight)",
        "evidence": None,
        "lines": [
            "Let's put it all together.",
            "The bare minimum for healthy adults is 0.8 grams per kilogram.",
            "For most healthy, active adults, 1 to 1.2 is a comfortable target.",
            "Older adults should aim for 1 to 1.2, or more if ill.",
            "Endurance athletes, 1.2 to 1.6.",
            "People doing strength training, 1.6, up to 2.2.",
            "And during fat loss, 1.2 to 1.6 for most people, with higher amounts for lean athletes.",
        ],
        "items": [
            {"at": 1, "label": "Minimum (RDA)", "lo": 0.8, "hi": 0.8, "c": "muted"},
            {"at": 2, "label": "Healthy, active adults", "lo": 1.0, "hi": 1.2, "c": "teal"},
            {"at": 3, "label": "Older adults (65+)", "lo": 1.0, "hi": 1.2, "ext": 1.5, "c": "teal"},
            {"at": 4, "label": "Endurance athletes", "lo": 1.2, "hi": 1.6, "c": "sky"},
            {"at": 5, "label": "Strength training", "lo": 1.6, "hi": 2.2, "c": "amber"},
            {"at": 6, "label": "Fat loss (most people)", "lo": 1.2, "hi": 1.6, "c": "rose"},
            {"at": 6, "label": "Lean athletes cutting*", "lo": 2.0, "hi": 2.7, "c": "rose"},
        ],
        "footnote": "Faded extension = with illness.  *≈2.3–3.1 g per kg lean mass (Helms 2014), shown converted approximately.",
    },
    # ------------------------------------------------------------------ 13
    {
        "type": "plan",
        "chapter": "Your plan",
        "title": "A simple 4-step plan",
        "evidence": None,
        "lines": [
            "Here is a simple four step plan.",
            "Step one: pick your target from that chart, based on your goal.",
            "Step two: multiply by your body weight.",
            "For example, a 70 kilogram person who lifts weights and aims for 1.6 needs about 112 grams a day.",
            "Step three: divide that across three or four meals, about 25 to 40 grams each.",
            "Step four: build each meal around a good protein source, and use supplements only for convenience, "
            "not because they are magic.",
            "Here is one example day.",
            "Greek yogurt with nuts for breakfast.",
            "Dal, rice and paneer for lunch.",
            "A glass of milk with roasted chana as a snack.",
            "And chicken or tofu with vegetables for dinner.",
        ],
        "items": [
            {"at": 1, "kind": "step", "text": "Pick your target (g/kg) for your goal"},
            {"at": 2, "kind": "step", "text": "× body weight  →  e.g. 70 kg × 1.6 = 112 g/day"},
            {"at": 4, "kind": "step", "text": "Split over 3–4 meals (≈25–40 g each)"},
            {"at": 5, "kind": "step", "text": "Whole foods first; supplements for convenience"},
            {"at": 7, "kind": "meal", "name": "Breakfast", "food": "Greek yogurt (200 g) + nuts", "g": 26},
            {"at": 8, "kind": "meal", "name": "Lunch", "food": "Dal + rice + paneer (100 g)", "g": 32},
            {"at": 9, "kind": "meal", "name": "Snack", "food": "Milk + roasted chana (50 g)", "g": 18},
            {"at": 10, "kind": "meal", "name": "Dinner", "food": "Chicken (120 g) or tofu (200 g) + veg", "g": 36},
        ],
    },
    # ------------------------------------------------------------------ 14
    {
        "type": "takeaways",
        "chapter": "Key takeaways",
        "title": "What to remember",
        "evidence": None,
        "lines": [
            "To sum up.",
            "The RDA of 0.8 is a minimum, not a target.",
            "Most people benefit from somewhat more, especially if they train, are older, or are losing weight.",
            "Total daily intake matters most, and spreading it across meals helps.",
            "Choose high quality, minimally processed sources.",
            "And if you have kidney disease, get personal medical advice.",
        ],
        "items": [
            {"at": 1, "text": "0.8 g/kg is a minimum, not a target"},
            {"at": 2, "text": "Training, ageing or losing weight? Aim higher (1.0–2.2 g/kg)"},
            {"at": 3, "text": "Daily total matters most; ~25–40 g per meal helps"},
            {"at": 4, "text": "Choose high-quality, minimally processed sources"},
            {"at": 5, "text": "Kidney disease? Get personal medical advice"},
        ],
    },
    # ------------------------------------------------------------------ 15
    {
        "type": "refs",
        "chapter": "Sources",
        "title": "Key references",
        "evidence": None,
        "lines": [
            "This video is for education, not medical advice.",
            "The key studies are listed on screen.",
            "Thanks for watching.",
        ],
        "items": [{"at": 0}],
        "refs": [
            "IOM. Dietary Reference Intakes: Energy & Macronutrients. 2005",
            "WHO/FAO/UNU. Protein & amino acid requirements. TRS 935, 2007",
            "ICMR-NIN. Nutrient Requirements for Indians. 2020",
            "Elango R et al. Curr Opin Clin Nutr Metab Care. 2010",
            "Morton RW et al. Br J Sports Med. 2018;52:376–384",
            "Bauer J et al. (PROT-AGE). J Am Med Dir Assoc. 2013",
            "Deutz NEP et al. (ESPEN). Clin Nutr. 2014",
            "Wycherley TP et al. Am J Clin Nutr. 2012",
            "Helms ER et al. Int J Sport Nutr Exerc Metab. 2014",
            "Thomas DT et al. (ACSM/AND/DC). Med Sci Sports Exerc. 2016",
            "Stephens TV et al. J Nutr. 2015",
            "Moore DR et al. J Gerontol A. 2015",
            "Schoenfeld BJ, Aragon AA. J Int Soc Sports Nutr. 2018",
            "Trommelen J et al. Cell Rep Med. 2023",
            "Schoenfeld BJ et al. J Int Soc Sports Nutr. 2013",
            "FAO. Dietary protein quality evaluation. 2013",
            "Rutherfurd SM et al. J Nutr. 2015",
            "Devries MC et al. J Nutr. 2018",
            "Ikizler TA et al. (KDOQI). Am J Kidney Dis. 2020",
            "Shams-White MM et al. Am J Clin Nutr. 2017",
            "IARC Monographs Vol. 114. 2018",
            "Wu G. Food Funct. 2016",
        ],
    },
]

# Spoken-form fixes applied only to the TTS input (subtitles keep the display text).
TTS_REPLACE = [
    ("DIAAS", "D I A A S"),
    ("ICMR", "I C M R"),
    ("FAO", "F A O"),
    ("RDA", "R D A"),
    ("PROT-AGE", "prot age"),
    ("chana", "chah nah"),
    ("paneer", "puh neer"),
    ("dal ", "daal "),
    ("Dal,", "Daal,"),
    ("1,900", "nineteen hundred"),
]
