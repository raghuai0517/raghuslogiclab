/* APPSC Group 2 Prep Hall — 60-day plan and strategy for the Screening Test (Notification 37/2026).
   The plan counts back from the exam date, so changing the date in the app moves every day with it.
   A day is [kind, value]: "t" = read and test a topic, "s" = 30-question subject test, "m" = full 150-question mock,
   "n" = mini mock, "r" = revise a subject, "x" = light day. Pairs are [English, Telugu]. */
window.APPSC_PLAN = {
  exam: "2027-02-21",
  phases: [
    { n: 10, name: ["History: India and Andhra", "చరిత్ర: భారత్, ఆంధ్ర"], tip: ["Read the AP SCERT Class 6–8 history chapters and NCERT Class 12 Themes. This work also counts for Mains Paper I.", "ఏపీ SCERT 6–8 తరగతుల చరిత్ర పాఠాలు, NCERT 12వ తరగతి పుస్తకాలు చదవండి. ఇది మెయిన్స్ పేపర్ Iకి కూడా ఉపయోగపడుతుంది."],
      days: [["t", "h1"], ["t", "h2"], ["t", "h3"], ["r", "history"], ["n", ""], ["t", "h4"], ["t", "h6"], ["t", "h7"], ["t", "h5"], ["s", "history"]] },
    { n: 8, name: ["Geography: India and AP", "భూగోళం: భారత్, ఏపీ"], tip: ["Read with an atlas open. Mark rivers, dams, passes, soils and minerals on a blank map every day.", "అట్లాస్ పక్కన పెట్టుకుని చదవండి. రోజూ ఖాళీ పటంలో నదులు, ఆనకట్టలు, నేలలు, ఖనిజాలు గుర్తించండి."],
      days: [["t", "g1"], ["n", ""], ["t", "g2"], ["t", "g3"], ["t", "g4"], ["t", "g5"], ["r", "geography"], ["s", "geography"]] },
    { n: 7, name: ["Indian Society", "భారతీయ సమాజం"], tip: ["Learn Article numbers and Act years as pairs. This is the most scoring part after Mental Ability.", "అధికరణల సంఖ్యలు, చట్టాల సంవత్సరాలు జతలుగా నేర్చుకోండి. మెంటల్ ఎబిలిటీ తర్వాత ఎక్కువ మార్కులు తెచ్చే భాగం ఇదే."],
      days: [["m", ""], ["t", "s1"], ["t", "s2"], ["t", "s3"], ["t", "s4"], ["t", "s5"], ["s", "society"]] },
    { n: 8, name: ["Current Affairs and AP Budget", "కరెంట్ అఫైర్స్, ఏపీ బడ్జెట్"], tip: ["Cover the last 12 months: AP first, then India, then the world. One page of notes per month is enough.", "గత 12 నెలలు చదవండి: ముందు ఏపీ, తర్వాత భారత్, తర్వాత ప్రపంచం. నెలకు ఒక పేజీ నోట్స్ చాలు."],
      days: [["m", ""], ["t", "ca1"], ["t", "ca2"], ["t", "ca3"], ["t", "ca4"], ["t", "ca5"], ["t", "ca6"], ["m", ""]] },
    { n: 14, name: ["Revision with a mock every second day", "పునశ్చరణ + రోజు విడిచి రోజు మాక్"], tip: ["No new books now. Revise your own notes, then write the mock at the real exam time.", "ఇక కొత్త పుస్తకాలు వద్దు. మీ నోట్స్ పునశ్చరణ చేసి, అసలు పరీక్ష సమయంలోనే మాక్ రాయండి."],
      days: [["r", "history"], ["m", ""], ["r", "geography"], ["m", ""], ["r", "society"], ["r", "current"], ["m", ""], ["t", "h5"], ["m", ""], ["t", "g4"], ["m", ""], ["r", "mental"], ["r", "current"], ["m", ""]] },
    { n: 10, name: ["One full mock every day", "రోజుకు ఒక పూర్తి మాక్"], tip: ["Mock in the morning, one hour on its mistakes, then one weak topic. Use an OMR sheet and a pen.", "ఉదయం మాక్, తర్వాత ఒక గంట తప్పుల విశ్లేషణ, ఆపై ఒక బలహీన అంశం. OMR షీట్, పెన్నుతో అభ్యాసం చేయండి."],
      days: [["m", ""], ["m", ""], ["m", ""], ["m", ""], ["m", ""], ["m", ""], ["m", ""], ["m", ""], ["m", ""], ["m", ""]] },
    { n: 3, name: ["Light revision and rest", "తేలికపాటి పునశ్చరణ, విశ్రాంతి"], tip: ["No new topics and no mocks. Sleep on time. Keep the hall ticket and photo ID ready.", "కొత్త అంశాలు, మాక్‌లు వద్దు. సమయానికి నిద్రపోండి. హాల్ టికెట్, ఫోటో గుర్తింపు కార్డు సిద్ధంగా ఉంచండి."],
      days: [["x", "cards"], ["x", "current"], ["x", "rest"]] }
  ],
  /* after the Screening Test: Mains topics in turn */
  mains: ["h4", "p1", "e1", "c1", "h6", "p2", "e2", "c2", "h7", "p3", "e3", "c3", "h5", "p4", "e4", "c4", "ca2", "p5", "e5", "c5"],
  /* section, target marks out of 30, why */
  target: [
    ["mental", 24, ["Certain marks if you practise daily", "రోజూ అభ్యాసం చేస్తే ఖాయమైన మార్కులు"]],
    ["society", 22, ["Small syllabus, direct questions", "చిన్న సిలబస్, నేరుగా అడిగే ప్రశ్నలు"]],
    ["history", 20, ["Large syllabus; helps in Mains too", "పెద్ద సిలబస్; మెయిన్స్‌కూ ఉపయోగం"]],
    ["geography", 20, ["Maps decide this section", "పటాలే ఈ విభాగానికి కీలకం"]],
    ["current", 16, ["Last 12 months, AP first", "గత 12 నెలలు, ముందు ఏపీ"]]
  ],
  guide: [
    { t: ["How the selection works", "ఎంపిక ఎలా జరుగుతుంది"], p: [
      ["Screening Test: 21 February 2027, on OMR. 150 questions, 150 marks, 150 minutes; ⅓ mark is lost for each wrong answer. It only shortlists you for Mains.", "స్క్రీనింగ్ టెస్ట్: 21 ఫిబ్రవరి 2027, OMR పద్ధతి. 150 ప్రశ్నలు, 150 మార్కులు, 150 నిమిషాలు; ప్రతి తప్పుకు ⅓ మార్కు కోత. ఇది మెయిన్స్‌కు ఎంపిక కోసం మాత్రమే."],
      ["Mains: two online papers of 150 marks each. Paper I is AP history and the Constitution. Paper II is Economy and Science & Technology. Mains marks decide the rank.", "మెయిన్స్: ఒక్కొక్కటి 150 మార్కుల రెండు ఆన్‌లైన్ పేపర్లు. పేపర్ I: ఏపీ చరిత్ర, రాజ్యాంగం. పేపర్ II: ఆర్థిక వ్యవస్థ, శాస్త్ర సాంకేతికత. ర్యాంకును మెయిన్స్ మార్కులే నిర్ణయిస్తాయి."],
      ["Computer Proficiency Test: MS Office and computer basics. You only have to qualify.", "కంప్యూటర్ ప్రొఫిషియెన్సీ టెస్ట్: MS Office, కంప్యూటర్ ప్రాథమికాలు. అర్హత సాధిస్తే చాలు."],
      ["So: clear Screening with a safe margin, and use every history topic you read now for Mains as well.", "కాబట్టి: స్క్రీనింగ్‌ను సురక్షిత మార్జిన్‌తో దాటండి; ఇప్పుడు చదివే ప్రతి చరిత్ర అంశాన్ని మెయిన్స్‌కూ వాడుకోండి."]
    ]},
    { t: ["The 150-minute exam plan", "150 నిమిషాల పరీక్ష ప్రణాళిక"], p: [
      ["Round 1 (0–70 min): go through all the General Studies questions. Answer only what you are sure of. Mark the doubtful ones with a dot.", "మొదటి రౌండ్ (0–70 ని): GS ప్రశ్నలన్నీ చూడండి. ఖచ్చితంగా తెలిసినవి మాత్రమే రాయండి. సందేహం ఉన్నవి చుక్కతో గుర్తించండి."],
      ["Round 2 (70–115 min): Mental Ability. Do series, coding, calendars and directions first and long data questions last.", "రెండో రౌండ్ (70–115 ని): మెంటల్ ఎబిలిటీ. ముందు సిరీస్, కోడింగ్, క్యాలెండర్, దిశలు; పొడవైన డేటా ప్రశ్నలు చివర."],
      ["Round 3 (115–140 min): return to the dotted questions. Answer if you can remove two options; leave it if you can remove none.", "మూడో రౌండ్ (115–140 ని): చుక్క పెట్టినవాటికి తిరిగి రండి. రెండు ఆప్షన్లు తొలగించగలిగితే రాయండి; ఒక్కటీ తొలగించలేకపోతే వదిలేయండి."],
      ["Last 10 minutes: check the OMR numbers. Fill the bubbles page by page during the test, never all at the end.", "చివరి 10 నిమిషాలు: OMR సంఖ్యలు సరిచూడండి. పేజీ పేజీకి బబుల్స్ నింపండి; అన్నీ చివరికి వదలకండి."]
    ]},
    { t: ["Daily routine (4 to 6 hours)", "రోజువారీ దినచర్య (4–6 గంటలు)"], p: [
      ["Morning, 2 to 3 hours: the day's topic from the book, with short notes of one page.", "ఉదయం 2–3 గంటలు: ఆ రోజు అంశం పుస్తకం నుండి; ఒక పేజీ చిన్న నోట్స్."],
      ["30 minutes: newspaper. Write five lines only: two on AP, two on India, one on the world.", "30 నిమిషాలు: వార్తాపత్రిక. ఐదు లైన్లే రాయండి: ఏపీ రెండు, భారత్ రెండు, ప్రపంచం ఒకటి."],
      ["Evening, 1 hour: 30 Mental Ability questions against the clock.", "సాయంత్రం 1 గంట: సమయం పెట్టుకుని 30 మెంటల్ ఎబిలిటీ ప్రశ్నలు."],
      ["Night, 45 minutes: the topic test in this app, then the mistake notebook.", "రాత్రి 45 నిమిషాలు: ఈ యాప్‌లో అంశం పరీక్ష, తర్వాత తప్పుల నోట్‌బుక్."]
    ]},
    { t: ["Revision that sticks: 1–7–21", "గుర్తుండిపోయే పునశ్చరణ: 1–7–21"], p: [
      ["Revise every topic after 1 day, 7 days and 21 days. Ten minutes each time is enough.", "ప్రతి అంశాన్ని 1, 7, 21 రోజుల తర్వాత పునశ్చరణ చేయండి. ప్రతిసారి పది నిమిషాలు చాలు."],
      ["Spend as long on a mock's mistakes as on its hardest section. Write why each one went wrong: not known, misread or guessed.", "మాక్ తప్పులపై తగినంత సమయం పెట్టండి. ప్రతి తప్పుకు కారణం రాయండి: తెలియదు, తప్పుగా చదివాను, ఊహించాను."],
      ["One book per subject. Reading it three times beats reading three books once.", "ఒక్కో సబ్జెక్టుకు ఒకే పుస్తకం. మూడు పుస్తకాలు ఒకసారి కంటే ఒక పుస్తకం మూడుసార్లు మేలు."]
    ]},
    { t: ["Mains: start the day after Screening", "మెయిన్స్: స్క్రీనింగ్ మరుసటి రోజే మొదలు"], p: [
      ["Do not wait for the result. Study one Paper I topic and one Paper II topic each day.", "ఫలితం కోసం ఆగవద్దు. రోజుకు పేపర్ I నుండి ఒకటి, పేపర్ II నుండి ఒకటి చదవండి."],
      ["Paper I: AP history from the Satavahanas to 2014, then the Constitution. This app has 240 full-length Polity questions under Tests.", "పేపర్ I: శాతవాహనుల నుండి 2014 వరకు ఏపీ చరిత్ర, తర్వాత రాజ్యాంగం. ఈ యాప్‌లో టెస్ట్స్ కింద 240 పాలిటీ ప్రశ్నలు ఉన్నాయి."],
      ["Paper II: concepts first, then numbers from the latest Budgets and Surveys. The AP Budget 2027-28 is likely before Mains, so relearn the figures then.", "పేపర్ II: ముందు భావనలు, తర్వాత తాజా బడ్జెట్లు, సర్వేల అంకెలు. మెయిన్స్‌కు ముందే ఏపీ బడ్జెట్ 2027-28 రావచ్చు; అప్పుడు అంకెలు మళ్లీ నేర్చుకోండి."],
      ["Practise Word, Excel and typing for 15 minutes a day for the computer test.", "కంప్యూటర్ పరీక్ష కోసం రోజుకు 15 నిమిషాలు Word, Excel, టైపింగ్ అభ్యాసం చేయండి."]
    ]}
  ],
  books: [
    ["NCERT textbooks (free)", "https://ncert.nic.in/textbook.php"],
    ["AP Budget 2026-27 (official)", "https://apfinance.gov.in/...Bud@et26-27/"],
    ["Economic Survey 2025-26 (official)", "https://www.indiabudget.gov.in/economicsurvey/"],
    ["PIB: daily government news", "https://www.pib.gov.in/"],
    ["APPSC: notification and hall ticket", "https://psc.ap.gov.in/"]
  ]
};
