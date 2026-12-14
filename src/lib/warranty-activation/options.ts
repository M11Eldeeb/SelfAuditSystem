// Warranty Activation (migration 0228): the questions' choices and the texts, in Arabic and English. Shared by the
// customer's page, the server and the staff page.

export type WaLang = "ar" | "en";
export type Choice = { value: string; ar: string; en: string };

export const WA_MODELS: Choice[] = ["MG ZS", "MG ZS EV", "MG 3", "MG 5", "MG GT", "MG 7", "MG ONE", "MG HS", "MG RX5", "MG RX8", "MG RX9", "MG Whale", "MG T60"]
  .map((m) => ({ value: m, ar: m, en: m }))
  .concat([{ value: "Other", ar: "أخرى", en: "Other" }]);

export const WA_MILEAGE: Choice[] = [
  { value: "Less Than 1,000 Km", ar: "أقل من 1,000 كم", en: "Less than 1,000 km" },
  { value: "1,000 - 5,000 Km", ar: "من 1,000 إلى 5,000 كم", en: "1,000 - 5,000 km" },
  { value: "5,000 - 10,000 Km", ar: "من 5,000 إلى 10,000 كم", en: "5,000 - 10,000 km" },
  { value: "More Than 10,000 Km", ar: "أكثر من 10,000 كم", en: "More than 10,000 km" },
];

export const WA_REGIONS: Choice[] = [
  { value: "Riyadh Region", ar: "منطقة الرياض", en: "Riyadh Region" },
  { value: "Makkah Region", ar: "منطقة مكة", en: "Makkah Region" },
  { value: "Madinah Region", ar: "منطقة المدينة المنورة", en: "Madinah Region" },
  { value: "Eastern Region", ar: "المنطقة الشرقية", en: "Eastern Region" },
  { value: "Qassim Region", ar: "منطقة القصيم", en: "Qassim Region" },
  { value: "Asir Region", ar: "منطقة عسير", en: "Asir Region" },
  { value: "Jazan Region", ar: "منطقة جازان", en: "Jazan Region" },
  { value: "Tabuk Region", ar: "منطقة تبوك", en: "Tabuk Region" },
  { value: "Hail Region", ar: "منطقة حائل", en: "Hail Region" },
  { value: "Najran Region", ar: "منطقة نجران", en: "Najran Region" },
  { value: "Al Baha Region", ar: "منطقة الباحة", en: "Al Baha Region" },
  { value: "Al Jouf Region", ar: "منطقة الجوف", en: "Al Jouf Region" },
  { value: "Northern Borders Region", ar: "منطقة الحدود الشمالية", en: "Northern Borders Region" },
];

export const choiceLabel = (list: Choice[], value: string | null | undefined, lang: WaLang = "en") => {
  const c = list.find((x) => x.value === value);
  return c ? c[lang] : (value ?? "");
};

/** A full VIN: 17 letters and digits (no I, O, Q). */
export const WA_VIN_RE = /^[A-HJ-NPR-Z0-9]{17}$/;
export const WA_PHONE_RE = /^05\d{8}$/;
export const WA_MAX_FILE = 8 * 1024 * 1024;
export const WA_FILE_TYPES = /^(image\/(jpeg|png|webp)|application\/pdf)$/;

export const WA_STATUS: { value: "new" | "activated" | "rejected"; label: string; tone: string }[] = [
  { value: "new", label: "New", tone: "bg-amber-100 text-amber-900" },
  { value: "activated", label: "Activated", tone: "bg-emerald-100 text-emerald-900" },
  { value: "rejected", label: "Rejected", tone: "bg-neutral-200 text-neutral-700" },
];

export const WA_T = {
  ar: {
    title: "تحديث بيانات الضمان",
    intro: "يرجى تعبئة البيانات التالية لتحديث بيانات ضمان مركبتك MG. الحقول المعلّمة بـ * مطلوبة.",
    sCustomer: "بيانات العميل",
    sVehicle: "بيانات المركبة",
    sPurchase: "الشراء",
    sCondition: "حالة المركبة",
    name: "اسم العميل",
    phone: "رقم التواصل",
    phoneHelp: "10 أرقام تبدأ بـ 05",
    vin: "رقم هيكل المركبة (VIN)",
    vinHelp: "17 خانة - موجود في استمارة المركبة",
    readCard: "قراءة رقم الهيكل من صورة الاستمارة",
    reading: "جارٍ قراءة الاستمارة…",
    readDone: "تحقق من رقم الهيكل أدناه وصححه إذا لزم.",
    readFail: "تعذرت قراءة الاستمارة - اكتب رقم الهيكل.",
    purchaseDate: "تاريخ شراء المركبة",
    model: "اختر مركبتك",
    mileage: "قراءة العداد",
    region: "المنطقة",
    branch: "أقرب مركز خدمة لك",
    fromJmm: "هل تمت عملية شراء المركبة من أحد مراكز جياد الحديثة؟",
    yes: "نعم",
    no: "لا",
    showroom: "اسم المعرض",
    invoice: "فاتورة شراء المركبة",
    registration: "استمارة المركبة",
    fileHelp: "صورة أو ملف PDF (حتى 8 ميجابايت)",
    pick: "اختر ملفاً أو التقط صورة",
    change: "تغيير",
    hasComment: "هل توجد ملاحظات على المركبة حين شرائها؟",
    comment: "يرجى كتابة ملاحظاتك",
    choose: "اختر…",
    submit: "إرسال",
    sending: "جارٍ الإرسال…",
    doneTitle: "تم استلام طلبك",
    doneText: "سيقوم فريق الضمان في مركز الخدمة بتحديث بيانات ضمان مركبتك والتواصل معك عند الحاجة.",
    ref: "رقم الطلب",
    another: "طلب جديد",
    errName: "اكتب اسمك الكامل.",
    errPhone: "رقم الجوال يجب أن يكون 10 أرقام ويبدأ بـ 05.",
    errVin: "رقم الهيكل يجب أن يكون 17 خانة (حروف وأرقام).",
    errDate: "اختر تاريخ الشراء (لا يكون بعد اليوم).",
    errFromJmm: "أجب: هل اشتريت المركبة من جياد الحديثة؟",
    errBranch: "اختر أقرب مركز خدمة.",
    errModel: "اختر مركبتك.",
    errMileage: "اختر قراءة العداد.",
    errRegion: "اختر المنطقة.",
    errShowroom: "اكتب اسم المعرض.",
    errInvoice: "أرفق فاتورة شراء المركبة.",
    errRegistration: "أرفق استمارة المركبة.",
    errHasComment: "أجب: هل توجد ملاحظات على المركبة؟",
    errComment: "اكتب ملاحظاتك.",
    errFile: "الملف يجب أن يكون صورة أو PDF وحجمه حتى 8 ميجابايت.",
    errSend: "تعذر الإرسال - حاول مرة أخرى.",
  },
  en: {
    title: "Warranty Information Update",
    intro: "Please fill in the details below to update your MG vehicle's warranty information. Fields marked * are required.",
    sCustomer: "Customer details",
    sVehicle: "Vehicle details",
    sPurchase: "Purchase",
    sCondition: "Vehicle condition",
    name: "Customer name",
    phone: "Contact number",
    phoneHelp: "10 digits starting with 05",
    vin: "Vehicle VIN number",
    vinHelp: "17 characters - on the vehicle registration card",
    readCard: "Read the VIN from a photo of the registration card",
    reading: "Reading the card…",
    readDone: "Check the VIN below and correct it if needed.",
    readFail: "The card could not be read - type the VIN.",
    purchaseDate: "Vehicle purchase date",
    model: "Select your vehicle",
    mileage: "Mileage",
    region: "Region",
    branch: "Nearest service center",
    fromJmm: "Did you purchase your vehicle from Jiad Modern Motors?",
    yes: "Yes",
    no: "No",
    showroom: "Showroom name",
    invoice: "Vehicle purchase invoice",
    registration: "Vehicle registration card",
    fileHelp: "Photo or PDF (up to 8 MB)",
    pick: "Choose a file or take a photo",
    change: "Change",
    hasComment: "Do you have any comment on the vehicle when you purchased it?",
    comment: "Please describe your comments",
    choose: "Choose…",
    submit: "Submit",
    sending: "Sending…",
    doneTitle: "Request received",
    doneText: "The service center's warranty team will update your vehicle's warranty information and contact you if needed.",
    ref: "Reference",
    another: "New request",
    errName: "Write your full name.",
    errPhone: "The mobile number must be 10 digits and start with 05.",
    errVin: "The VIN must be 17 characters (letters and digits).",
    errDate: "Choose the purchase date (not after today).",
    errFromJmm: "Answer: did you buy the vehicle from Jiad Modern Motors?",
    errBranch: "Choose the nearest service center.",
    errModel: "Select your vehicle.",
    errMileage: "Choose the mileage.",
    errRegion: "Choose the region.",
    errShowroom: "Write the showroom name.",
    errInvoice: "Attach the vehicle purchase invoice.",
    errRegistration: "Attach the vehicle registration card.",
    errHasComment: "Answer: do you have any comment on the vehicle?",
    errComment: "Write your comments.",
    errFile: "The file must be a photo or a PDF of up to 8 MB.",
    errSend: "Could not send - please try again.",
  },
} as const;
