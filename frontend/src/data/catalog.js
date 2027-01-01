import knowledge from "../../../data/fbr_rules.json";

const hsNames = {
  "8504.4090": ["Solar inverters", "شمسی انورٹر", "اس زمرے میں شامل مکمل شمسی انورٹر اور دیگر اسٹیٹک کنورٹر۔"],
  "8471.3010": ["Laptops & notebooks", "لیپ ٹاپ اور نوٹ بک", "مقامی طور پر تیار کردہ لیپ ٹاپ جو مقامی سپلائی کی ٹیکس چھوٹ کے اہل ہیں۔"],
  "8536.2010": ["Circuit breakers", "سرکٹ بریکر", "ایک ہزار وولٹ تک کے سرکٹ کے لیے دس ایمپیئر سے زیادہ کے خودکار بریکر۔"],
  "8536.5099": ["Electrical switches", "برقی سوئچ", "ایک ہزار وولٹ تک کے سرکٹ کے لیے اس زمرے کے غیر گاڑی برقی سوئچ۔"],
  "5208.1200": ["Unbleached cotton fabric", "غیر بلیچ شدہ سوتی کپڑا", "کم از کم 85 فیصد روئی والا سادہ بُنا ہوا کپڑا، 100 سے زیادہ اور 200 گرام فی مربع میٹر تک۔"],
  "5209.4200": ["Cotton denim", "سوتی ڈینم", "کم از کم 85 فیصد روئی والا ڈینم جس کا وزن 200 گرام فی مربع میٹر سے زیادہ ہو۔"],
  "8301.1000": ["Base-metal padlocks", "دھاتی تالے", "عام دھات سے تیار کردہ لٹکنے والے تالے۔"],
  "3004.9092": ["Paracetamol", "پیراسیٹامول", "رجسٹرڈ دوا کی پیمائش شدہ خوراک یا پرچون پیک۔ حتمی شرح کارخانہ دار یا درآمد کنندہ کے مرحلے پر لاگو ہے۔"],
  "4802.5600": ["Uncoated office paper", "دفتری کاغذ", "بغیر تہہ چڑھا دفتری کاغذ، 40 سے 150 گرام فی مربع میٹر۔"],
  "2836.2000": ["Soda ash", "سوڈا ایش", "ڈائی سوڈیم کاربونیٹ یا سوڈا ایش۔"],
  "2815.1100": ["Caustic soda", "کاسٹک سوڈا", "ٹھوس سوڈیم ہائیڈرو آکسائیڈ۔"],
  "1006.3010": ["Basmati rice", "باسمتی چاول", "نیم یا مکمل طور پر پسا ہوا باسمتی چاول، بشمول پالش شدہ چاول۔"],
  "1101.0010": ["Wheat flour", "گندم کا آٹا", "گندم کا آٹا، بشمول میدہ۔"],
  "5205.1200": ["Uncombed cotton yarn", "بغیر کنگھی کیا ہوا سوتی دھاگا", "کم از کم 85 فیصد روئی والا یک تار سوتی دھاگا، جو پرچون کے لیے پیک نہ ہو۔"],
  "6109.1000": ["Cotton knitwear", "بُنے ہوئے سوتی ملبوسات", "تھوک سپلائی میں بُنی ہوئی سوتی ٹی شرٹس اور بنیانیں۔"],
  "5904.9000": ["Textile-backed flooring", "کپڑے کی تہہ والے فرشی غلاف", "کپڑے کی پشت والے فرشی غلاف، لینولیم کے علاوہ۔"],
  "3004.9050": ["Registered eye drops", "رجسٹرڈ آنکھوں کے قطرے", "رجسٹرڈ دوا کے طور پر آنکھوں کے قطرے۔ حتمی شرح کارخانہ دار یا درآمد کنندہ کے مرحلے پر لاگو ہے۔"],
  "8541.4300": ["Solar PV modules", "شمسی پینل", "ماڈیول یا پینل میں جوڑے گئے فوٹو وولٹائک سیل۔"],
  "7214.2090": ["Steel reinforcement bars", "اسٹیل کا سریا", "عام قابلِ ٹیکس فروخت کے لیے ابھری سطح والے لوہے یا غیر مرکب اسٹیل کے سریے۔"],
  "7208.3890": ["Hot-rolled steel coils", "گرم رول شدہ اسٹیل کوائل", "کم از کم 600 ملی میٹر چوڑے، 3 سے 4.75 ملی میٹر سے کم موٹے غیر ملمع کوائل۔"],
  "2523.1000": ["Cement clinker", "سیمنٹ کلنکر", "سیمنٹ کارخانوں کے لیے تھوک میں فراہم کیا جانے والا سیمنٹ کلنکر۔"],
  "2523.2900": ["Portland cement", "پورٹ لینڈ سیمنٹ", "سرمئی یا دیگر غیر سفید پورٹ لینڈ سیمنٹ۔ پرچون پیک پر ٹیکس تیسری جدول کی قیمت پر شمار ہوتا ہے۔"],
  "0401.2000": ["Unbranded milk", "بغیر برانڈ کا دودھ", "ایک سے زیادہ اور چھ فیصد تک چکنائی والا دودھ، بشرطیکہ سپلائی ٹیکس چھوٹ کی شرائط پوری کرے۔"],
  "2201.1010": ["Mineral water", "منرل واٹر", "مقامی پانی پر تیسری جدول کی پرچون قیمت لاگو ہے۔ درج شدہ درآمدات پر 25 فیصد شرح لگ سکتی ہے۔"],
  "2716.0000": ["Metered electricity", "میٹر کے مطابق بجلی", "تجارتی یا صنعتی بجلی کی قابلِ ٹیکس سپلائی۔ دیگر واجبات الگ ہو سکتے ہیں۔"],
  "4819.1000": ["Corrugated cartons", "نالیدار گتے کے ڈبے", "پیکنگ کے لیے نالیدار کاغذ یا گتے کے ڈبے۔"],
  "3923.2100": ["Polyethylene bags", "پولی ایتھیلین کے تھیلے", "سامان کی پیکنگ کے لیے پولی ایتھیلین کے تھیلے اور بوریاں۔"],
  "8471.5000": ["Server processing units", "سرور پروسیسنگ یونٹ", "خودکار ڈیٹا پروسیسنگ یونٹ، بشمول اہل علیحدہ سرور یونٹ۔"],
  "8471.6010": ["Computer keyboards", "کمپیوٹر کی بورڈ", "تجارتی سپلائی میں بطور مکمل الگ آلہ فراہم کردہ کمپیوٹر کی بورڈ۔"],
};

const ruleUrdu = {
  FBR_NTN_FORMAT: ["سات ہندسوں کا این ٹی این", "کمپنی یا انجمن کا این ٹی این سات ہندسوں پر مشتمل ہوتا ہے۔ شروع کے صفر محفوظ رکھیں۔ غیر رجسٹرڈ خریدار کا نمبر اختیاری ہے۔"],
  FBR_CNIC_FORMAT: ["تیرہ ہندسوں کا شناختی کارڈ", "شناختی کارڈ میں تیرہ ہندسے ہوتے ہیں۔ ایف بی آر کو بھیجتے وقت ڈیش کے بغیر ہندسے بطور متن درج کریں۔"],
  FBR_DI_72_HOUR_WINDOW: ["ترمیم یا منسوخی کے لیے 72 گھنٹے", "انوائس بننے کے بعد عام مدت 72 گھنٹے ہے۔ مستند نقل یا دفتری غلطی کے لیے ثبوت کے ساتھ IRIS کے ذریعے کمشنر سے منظوری مانگی جا سکتی ہے۔"],
  FBR_STANDARD_SALES_TAX_RATE: ["سیلز ٹیکس کی معیاری شرح 18 فیصد", "قابلِ ٹیکس سپلائی اور درآمدات پر عام شرح 18 فیصد ہے۔ متعلقہ تاریخ، رعایت، استثنا اور اضافی ٹیکس الگ سے دیکھیں۔"],
  FBR_DI_V112_REQUIRED_FIELDS: ["ڈیجیٹل انوائس کے لازمی خانے", "خریدار اور فروخت کنندہ، تاریخ، انوائس کی قسم اور آئٹمز درج کریں۔ ہر آئٹم کا ایچ ایس کوڈ، اکائی، مقدار، شرح اور رقم بھی دیں۔"],
  FBR_DI_V112_HS_CODE: ["ایچ ایس کوڈ اور فروخت کی قسم", "غائب کوڈ پر 0019 یا 0044 آتا ہے۔ کوڈ اور فروخت کی قسم میں عدم مطابقت پر 0052 آتا ہے۔"],
  FBR_DI_V112_UOM: ["پیمائش کی اکائی", "0099 غلط اکائی، 0096 لازمی کلوواٹ گھنٹے اور 0097 لازمی کلوگرام کی نشاندہی کرتا ہے۔ متعلقہ کوڈ کے لیے دی گئی اکائی استعمال کریں۔"],
  FBR_DI_V112_RATE: ["فروخت کے لیے لازمی شرح", "0046 خالی شرح کی نشاندہی کرتا ہے۔ تاریخ، صوبے اور فروخت کی قسم کے مطابق حوالہ جاتی شرح استعمال کریں۔"],
  FBR_DI_V112_DECIMAL: ["مقدار اور اعشاری اعداد", "0300 غلط اعشاری قدر کی نشاندہی کرتا ہے۔ مقدار، رعایت اور ٹیکس کی رقم JSON اعداد میں درج کریں۔"],
  FBR_SALES_TAX_SCHEDULES: ["پانچویں، چھٹی اور آٹھویں جدول", "پانچویں جدول میں صفر شرح، چھٹی میں استثنا اور آٹھویں میں مخصوص شرحیں ہیں۔ ہر سپلائی کے لیے متعلقہ شرائط دیکھیں۔"],
  FBR_DI_IT_SERVICES: ["آئی ٹی اشیا اور خدمات", "آلات کے لیے متعلقہ ٹیرف کوڈ چنیں۔ سافٹ ویئر اور دوسری خدمات کے لیے مقام اور وفاقی یا صوبائی قانون دیکھیں۔"],
};

const ERROR_CODES = ["0019", "0044", "0046", "0052", "0096", "0097", "0099", "0300"];
export const HS_RULES = knowledge.hs_codes.map((entry) => {
  const [title, titleUr, summaryUr] = hsNames[entry.hs_code] ?? [entry.hs_code, entry.hs_code, ""];
  return { ...entry, id: entry.hs_code, kind: "hs", title, titleUr, summaryUr, citation: entry.sro_citation };
});
export const COMPLIANCE_RULES = knowledge.compliance_rules.map((entry) => {
  const [titleUr, summaryUr] = ruleUrdu[entry.rule_id] ?? [entry.title, ""];
  return {
    ...entry, id: entry.rule_id, kind: "compliance", titleUr, summaryUr,
    errorCodes: ERROR_CODES.filter((code) => entry.title.includes(code)),
  };
});

export const CATALOG = [...COMPLIANCE_RULES, ...HS_RULES];

const normalize = (value) => value.toLowerCase().replace(/(\d{4})\.(\d{4})/g, "$1$2");
export const getSearchText = (entry) => normalize([
  entry.id, entry.title, entry.titleUr, entry.description, entry.summaryUr, entry.citation,
  entry.standard_uom, entry.expected_sales_tax_rate == null ? "" : entry.expected_sales_tax_rate + "%",
  ...(entry.keywords ?? []), ...(entry.errorCodes ?? []),
].filter(Boolean).join(" "));

export function filterCatalog(query, kind) {
  const terms = normalize(query.trim()).split(/\s+/).filter(Boolean);
  return CATALOG.filter((entry) => (kind === "all" || entry.kind === kind) &&
    terms.every((term) => getSearchText(entry).includes(term)));
}

export function localAssistant(question) {
  const terms = Array.from(new Set(normalize(question).match(/[\p{L}\p{N}]+/gu) ?? []))
    .filter((term) => !["about", "after", "can", "does", "fbr", "for", "how", "the", "this", "what", "when", "which", "with", "and"].includes(term) && term.length > 1);
  const matches = CATALOG.map((entry) => {
    const text = new Set(getSearchText(entry).match(/[\p{L}\p{N}]+/gu) ?? []);
    const title = new Set(normalize(entry.title).match(/[\p{L}\p{N}]+/gu) ?? []);
    return { entry, score: terms.reduce((sum, term) => sum + (title.has(term) ? 3 : text.has(term) ? 1 : 0), 0) };
  }).filter(({ score }) => score > 0).sort((a, b) => b.score - a.score).slice(0, 3);

  const cited_rules = [...new Set(matches.map(({ entry }) => entry.citation))];
  const answer = matches.map(({ entry }) => {
    const details = entry.kind === "hs" ? " Expected rate " + entry.expected_sales_tax_rate + "% for this profile. UOM " + entry.standard_uom + "." : "";
    return "- " + entry.title + ". " + entry.description + details + " [" + (cited_rules.indexOf(entry.citation) + 1) + "]";
  }).join("\n");
  return { answer: answer || "No matching FBR rules were found in the local catalogue.", cited_rules };
}
