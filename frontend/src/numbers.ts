/**
 * Hindi number, currency, date, time, decimal, percentage, and phone-number
 * expansion helpers.
 */

export const HINDI_0_TO_99: readonly string[] = [
  "शून्य", "एक", "दो", "तीन", "चार", "पाँच", "छह", "सात", "आठ", "नौ",
  "दस", "ग्यारह", "बारह", "तेरह", "चौदह", "पंद्रह", "सोलह", "सत्रह", "अठारह", "उन्नीस",
  "बीस", "इक्कीस", "बाईस", "तेईस", "चौबीस", "पच्चीस", "छब्बीस", "सत्ताईस", "अट्ठाईस", "उनतीस",
  "तीस", "इकतीस", "बत्तीस", "तैंतीस", "चौंतीस", "पैंतीस", "छत्तीस", "सैंतीस", "अड़तीस", "उनतालीस",
  "चालीस", "इकतालीस", "बयालीस", "तैंतालीस", "चौवालीस", "पैंतालीस", "छियालीस", "सैंतालीस", "अड़तालीस", "उनचास",
  "पचास", "इक्यावन", "बावन", "तिरेपन", "चौवन", "पचपन", "छप्पन", "सत्तावन", "अट्ठावन", "उनसठ",
  "साठ", "इकसठ", "बासठ", "तिरेसठ", "चौंसठ", "पैंसठ", "छियासठ", "सड़सठ", "अड़सठ", "उनहत्तर",
  "सत्तर", "इकहत्तर", "बहत्तर", "तिहत्तर", "चौहत्तर", "पचहत्तर", "छिहत्तर", "सतहत्तर", "अठहत्तर", "उनासी",
  "अस्सी", "इक्यासी", "बयासी", "तिरासी", "चौरासी", "पचासी", "छियासी", "सत्तासी", "अट्ठासी", "नवासी",
  "नब्बे", "इक्यानवे", "बानवे", "तिरानवे", "चौरानवे", "पचानवे", "छियानवे", "सत्तानवे", "अट्ठानवे", "निन्यानवे",
];

const DEVA_DIGIT_OFFSET = 0x0966;

export function devaDigitsToAscii(text: string): string {
  let out = "";
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code >= DEVA_DIGIT_OFFSET && code <= DEVA_DIGIT_OFFSET + 9) {
      out += String.fromCharCode(48 + (code - DEVA_DIGIT_OFFSET));
    } else {
      out += text[i]!;
    }
  }
  return out;
}

export function digitsToHindi(digits: string): string {
  const ascii = devaDigitsToAscii(digits);
  const words: string[] = [];
  for (let i = 0; i < ascii.length; i++) {
    const ch = ascii[i]!;
    if (ch >= "0" && ch <= "9") {
      words.push(HINDI_0_TO_99[ch.charCodeAt(0) - 48]!);
    }
  }
  return words.join(" ");
}

function twoDigitToHindi(n: number): string {
  return HINDI_0_TO_99[n] ?? digitsToHindi(String(n));
}

function threeDigitToHindi(n: number): string {
  const hundreds = Math.floor(n / 100);
  const rem = n % 100;
  const parts: string[] = [];
  if (hundreds > 0) {
    parts.push(`${twoDigitToHindi(hundreds)} सौ`);
  }
  if (rem > 0) {
    parts.push(twoDigitToHindi(rem));
  }
  return parts.join(" ");
}

/**
 * Converts a non-negative integer string (with optional commas) to Indian-system Hindi words.
 * Leading-zero multi-digit codes (like "045" or "007") are read digit-by-digit.
 */
export function integerToHindi(raw: string): string {
  const clean = devaDigitsToAscii(raw).replace(/,/g, "").trim();
  if (!/^\d+$/.test(clean)) return digitsToHindi(clean);
  if (clean.length > 1 && clean.startsWith("0")) {
    return digitsToHindi(clean);
  }
  const trimmed = clean.replace(/^0+/, "") || "0";
  if (trimmed.length > 11) {
    return digitsToHindi(trimmed);
  }
  const n = Number(trimmed);
  if (!Number.isSafeInteger(n)) {
    return digitsToHindi(trimmed);
  }
  if (n < 100) return HINDI_0_TO_99[n]!;

  const parts: string[] = [];
  let rem = n;

  const arab = Math.floor(rem / 1_000_000_000);
  if (arab > 0) {
    parts.push(`${twoDigitToHindi(arab)} अरब`);
    rem %= 1_000_000_000;
  }

  const crore = Math.floor(rem / 10_000_000);
  if (crore > 0) {
    parts.push(`${twoDigitToHindi(crore)} करोड़`);
    rem %= 10_000_000;
  }

  const lakh = Math.floor(rem / 100_000);
  if (lakh > 0) {
    parts.push(`${twoDigitToHindi(lakh)} लाख`);
    rem %= 100_000;
  }

  const thousand = Math.floor(rem / 1_000);
  if (thousand > 0) {
    parts.push(`${twoDigitToHindi(thousand)} हज़ार`);
    rem %= 1_000;
  }

  if (rem > 0) {
    parts.push(threeDigitToHindi(rem));
  }

  return parts.join(" ");
}

export function decimalToHindi(intPart: string, fracPart: string): string {
  return `${integerToHindi(intPart)} दशमलव ${digitsToHindi(fracPart)}`;
}

const HINDI_MONTHS: readonly string[] = [
  "",
  "जनवरी",
  "फ़रवरी",
  "मार्च",
  "अप्रैल",
  "मई",
  "जून",
  "जुलाई",
  "अगस्त",
  "सितंबर",
  "अक्टूबर",
  "नवंबर",
  "दिसंबर",
];

export function yearToHindi(y: number): string {
  if (y >= 1100 && y <= 1999) {
    const century = Math.floor(y / 100);
    const rem = y % 100;
    if (rem === 0) return `${integerToHindi(String(century))} सौ`;
    return `${integerToHindi(String(century))} सौ ${integerToHindi(String(rem))}`;
  }
  return integerToHindi(String(y));
}

export function dateToHindi(dayStr: string, monthStr: string, yearStr: string): string {
  const d = Number(devaDigitsToAscii(dayStr));
  const m = Number(devaDigitsToAscii(monthStr));
  const yClean = devaDigitsToAscii(yearStr);
  const y = Number(yClean.length === 2 ? `20${yClean}` : yClean);

  if (d >= 1 && d <= 31 && m >= 1 && m <= 12) {
    return `${integerToHindi(String(d))} ${HINDI_MONTHS[m]} ${yearToHindi(y)}`;
  }
  return `${integerToHindi(dayStr)} स्लैश ${integerToHindi(monthStr)} स्लैश ${integerToHindi(yearStr)}`;
}

export function timeToHindi(hourStr: string, minStr: string, secStr?: string, ampm?: string): string {
  const h = Number(devaDigitsToAscii(hourStr));
  const m = Number(devaDigitsToAscii(minStr));
  const parts: string[] = [];

  if (ampm) {
    const ap = ampm.toLowerCase().replace(/\./g, "");
    if (ap === "am") {
      parts.push(h < 4 ? "रात" : "सुबह");
    } else if (ap === "pm") {
      if (h === 12 || h < 4) parts.push("दोपहर");
      else if (h < 7) parts.push("शाम");
      else parts.push("रात");
    }
  }

  parts.push(`${integerToHindi(String(h))} बजकर`);
  if (m === 0) {
    parts.pop();
    parts.push(`${integerToHindi(String(h))} बजे`);
  } else {
    parts.push(`${integerToHindi(String(m))} मिनट`);
  }

  if (secStr !== undefined) {
    const s = Number(devaDigitsToAscii(secStr));
    if (s > 0) {
      parts.push(`${integerToHindi(String(s))} सेकंड`);
    }
  }
  return parts.join(" ");
}
