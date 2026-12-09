// The advisor's name as the call says it in Arabic. The names are written in English in the portal ("MOSTAFA IBRAHIM
// REDA ABOELNASR"); the Arabic voice reads only Arabic letters well, so the call says the first name written in Arabic
// ("مصطفى"). The reception manager can set another spelling per advisor (Queue > Settings); this is the first guess.
// Shared by the server and the browser.

const NAMES: Record<string, string> = {
  mohammed: "محمد", mohammad: "محمد", mohamed: "محمد", mohamad: "محمد", muhammad: "محمد", muhammed: "محمد", mhmd: "محمد", mohd: "محمد",
  ahmed: "أحمد", ahmad: "أحمد", mahmoud: "محمود", mahmood: "محمود", mhmod: "محمود", mahmud: "محمود",
  mostafa: "مصطفى", mustafa: "مصطفى", moustafa: "مصطفى", mostfa: "مصطفى",
  ali: "علي", omar: "عمر", umar: "عمر", othman: "عثمان", osman: "عثمان", uthman: "عثمان",
  hassan: "حسن", hasan: "حسن", hussain: "حسين", hussein: "حسين", husain: "حسين", hossam: "حسام", husam: "حسام",
  alhussain: "الحسين", alhussein: "الحسين", alhassan: "الحسن",
  khaled: "خالد", khalid: "خالد", saleh: "صالح", salih: "صالح", saad: "سعد", saud: "سعود", sultan: "سلطان",
  fahad: "فهد", fahd: "فهد", faisal: "فيصل", faysal: "فيصل", turki: "تركي", nasser: "ناصر", naser: "ناصر", nasir: "ناصر",
  abdullah: "عبدالله", abdallah: "عبدالله", abdulla: "عبدالله", abdulaziz: "عبدالعزيز", abdelaziz: "عبدالعزيز",
  abdulrahman: "عبدالرحمن", abdelrahman: "عبدالرحمن", abdurrahman: "عبدالرحمن", abdulrahim: "عبدالرحيم",
  abdulmajeed: "عبدالمجيد", abdulmalik: "عبدالملك", abdulkarim: "عبدالكريم", abdulkareem: "عبدالكريم",
  abdulelah: "عبدالإله", abdulilah: "عبدالإله", abdulhadi: "عبدالهادي", abdulmohsen: "عبدالمحسن", abdelhamid: "عبدالحميد",
  ibrahim: "إبراهيم", ebrahim: "إبراهيم", ismail: "إسماعيل", esmail: "إسماعيل", yousef: "يوسف", youssef: "يوسف", yusuf: "يوسف", yousif: "يوسف",
  yasser: "ياسر", yaser: "ياسر", yasir: "ياسر", yahya: "يحيى", yahia: "يحيى", younes: "يونس", yunus: "يونس",
  hamed: "حامد", hamid: "حامد", hamad: "حمد", hamdan: "حمدان", hamza: "حمزة", hamzah: "حمزة",
  tarek: "طارق", tariq: "طارق", tarik: "طارق", reda: "رضا", ridha: "رضا", rida: "رضا",
  ammar: "عمار", amr: "عمرو", amro: "عمرو", amer: "عامر", amir: "أمير", ameer: "أمير", amen: "أمين", amin: "أمين", ameen: "أمين",
  adam: "آدم", adel: "عادل", adil: "عادل", anas: "أنس", ayman: "أيمن", aiman: "أيمن", ashraf: "أشرف", essam: "عصام", esam: "عصام",
  bader: "بدر", badr: "بدر", bandar: "بندر", basem: "باسم", basim: "باسم", bilal: "بلال",
  emad: "عماد", imad: "عماد", ehab: "إيهاب", ihab: "إيهاب", eslam: "إسلام", islam: "إسلام",
  fares: "فارس", faris: "فارس", fawaz: "فواز", fouad: "فؤاد", fuad: "فؤاد",
  ghazi: "غازي", hani: "هاني", hany: "هاني", hatem: "حاتم", hatim: "حاتم", haitham: "هيثم", haytham: "هيثم", hesham: "هشام", hisham: "هشام",
  jamal: "جمال", gamal: "جمال", jaber: "جابر", jasser: "جاسر",
  kamal: "كمال", kamel: "كامل", karim: "كريم", kareem: "كريم",
  majed: "ماجد", majid: "ماجد", maher: "ماهر", mansour: "منصور", mansoor: "منصور", marwan: "مروان", mazen: "مازن", mazin: "مازن",
  meshal: "مشعل", mishal: "مشعل", mohannad: "مهند", muhannad: "مهند", motaz: "معتز", moataz: "معتز", mutaz: "معتز", mousa: "موسى", musa: "موسى",
  naif: "نايف", nayef: "نايف", nawaf: "نواف", nabil: "نبيل", nabeel: "نبيل", nader: "نادر", nasef: "ناصف",
  osama: "أسامة", usama: "أسامة", rashed: "راشد", rashid: "راشد", rami: "رامي", ramy: "رامي", raed: "رائد", rayan: "ريان",
  sami: "سامي", samy: "سامي", sameh: "سامح", samir: "سمير", sameer: "سمير", sayed: "سيد", said: "سعيد", saeed: "سعيد", salman: "سلمان", salem: "سالم", salim: "سليم",
  shady: "شادي", shadi: "شادي", sherif: "شريف", sharif: "شريف", suliman: "سليمان", sulaiman: "سليمان", soliman: "سليمان",
  talal: "طلال", tamer: "تامر", tamim: "تميم", tawfik: "توفيق", tawfiq: "توفيق", waleed: "وليد", walid: "وليد", wael: "وائل", wail: "وائل",
  zaid: "زيد", zayed: "زايد", ziad: "زياد", ziyad: "زياد", zakaria: "زكريا", zakariya: "زكريا",
  nour: "نور", noor: "نور", sara: "سارة", sarah: "سارة", fatima: "فاطمة", fatma: "فاطمة", reem: "ريم", noura: "نورة", nora: "نورة",
};

// Rough letters for a name not in the list (the manager corrects it if needed).
const PAIRS: [string, string][] = [
  ["kh", "خ"], ["sh", "ش"], ["th", "ث"], ["dh", "ذ"], ["gh", "غ"], ["ou", "و"], ["oo", "و"], ["ee", "ي"], ["ai", "اي"], ["ay", "اي"],
];
const LETTERS: Record<string, string> = {
  a: "ا", b: "ب", c: "ك", d: "د", e: "", f: "ف", g: "ج", h: "ه", i: "ي", j: "ج", k: "ك", l: "ل", m: "م", n: "ن", o: "و", p: "ب", q: "ق",
  r: "ر", s: "س", t: "ت", u: "و", v: "ف", w: "و", x: "كس", y: "ي", z: "ز",
};

function letters(word: string): string {
  let out = "";
  for (let i = 0; i < word.length; ) {
    const pair = PAIRS.find(([en]) => word.startsWith(en, i));
    if (pair) {
      out += pair[1];
      i += 2;
      continue;
    }
    const ch = word[i];
    // A vowel at the start is an alef ("Omar" -> "اومر" is wrong, but "Emad" -> "اماد" is close enough to correct).
    out += i === 0 && "aeiou".includes(ch) ? "ا" : (LETTERS[ch] ?? "");
    i++;
  }
  return out.replace(/(.)\1+/g, "$1");
}

/** One English name word in Arabic letters. */
export function arabicWord(word: string): string {
  const w = word.toLowerCase().replace(/[^a-z]/g, "");
  if (!w) return "";
  if (NAMES[w]) return NAMES[w];
  // "Alkhalifah" / "Al-Qahtani" / "Elsayed": the article, then the name.
  const al = w.match(/^(al|el)(.{3,})$/);
  if (al) return "ال" + (NAMES[al[2]] ? NAMES[al[2]].replace(/^ال/, "") : letters(al[2]));
  // "Abdul Rahman" written together but not in the list.
  const abd = w.match(/^abd(?:ul|el|al|ol)?(.{3,})$/);
  if (abd) return "عبد" + (NAMES[abd[1]] ? "ال" + NAMES[abd[1]] : "ال" + letters(abd[1]));
  return letters(w);
}

/** The first guess for the call: the advisor's first name in Arabic (an Arabic name as it is). */
export function guessSpokenName(fullName: string | null | undefined): string {
  const name = String(fullName ?? "").trim();
  if (!name) return "";
  if (/[؀-ۿ]/.test(name)) return name.split(/\s+/)[0];
  const words = name.split(/[\s-]+/).filter(Boolean);
  // "Abdul Rahman ..." is one name in two words.
  if (/^abd(ul|el|al)?$/i.test(words[0] ?? "") && words[1]) return arabicWord(words[0] + words[1]);
  return arabicWord(words[0] ?? "");
}
