/**
 * Text normalizer for Hindi + Hinglish screen-reader TTS.
 *
 * Guarantees:
 * - Zero ASCII or Devanagari digits left in normalizedText.
 * - Zero Latin letters left in normalizedText.
 * - Explicit separation between `mode: "utterance"` (punctuation -> prosody)
 *   and `mode: "char"` (cursor navigation -> spoken character/matra/symbol names,
 *   plus preserving schwa on isolated single Devanagari consonants).
 */

import cmudictHi from "./data/cmudict_hi.json" with { type: "json" };
import { HINGLISH_OVERRIDES, INITIALISMS, WORD_ACRONYMS } from "./data/hinglish_overrides.ts";
import { DEVA_MATRA_NAMES, LATIN_LETTER_NAMES, SYMBOL_CHAR_NAMES } from "./char_names.ts";
import {
  dateToHindi,
  decimalToHindi,
  devaDigitsToAscii,
  digitsToHindi,
  integerToHindi,
  timeToHindi,
} from "./numbers.ts";
import { DEVA_CONSONANT_SET } from "./schwa.ts";

export type NormalizeMode = "utterance" | "char";

export interface NormalizeResult {
  normalizedText: string;
  mode: NormalizeMode;
  preserveFinalSchwa: boolean;
}

const CMUDICT: Readonly<Record<string, string>> = cmudictHi as Readonly<Record<string, string>>;

const NUKTA = "\u093C";

const PRECOMPOSED_NUKTA_CHARS: Readonly<Record<string, string>> = Object.freeze({
  "\u0958": "क़",
  "\u0959": "ख़",
  "\u095A": "ग़",
  "\u095B": "ज़",
  "\u095C": "ड़",
  "\u095D": "ढ़",
  "\u095E": "फ़",
  "\u095F": "य़",
});

const HINDI_ABBREVS: ReadonlyArray<[RegExp, string]> = [
  [/डॉ\./g, "डॉक्टर "],
  [/प्रो\./g, "प्रोफ़ेसर "],
  [/कि\.मी\./g, "किलोमीटर "],
  [/मी\./g, "मीटर "],
  [/रु\./g, "रुपये "],
  [/नं\./g, "नंबर "],
  [/दि\./g, "दिनांक "],
  [/स्व\./g, "स्वर्गीय "],
  [/पं\./g, "पंडित "],
];

const EN_ABBREVS: Readonly<Record<string, string>> = Object.freeze({
  dr: "डॉक्टर",
  mr: "मिस्टर",
  mrs: "मिसेज़",
  ms: "मिस",
  prof: "प्रोफ़ेसर",
  no: "नंबर",
  rs: "रुपये",
  inr: "रुपये",
  vs: "वर्सेज़",
  etc: "इत्यादि",
  approx: "लगभग",
  km: "किलोमीटर",
  kg: "किलोग्राम",
  gm: "ग्राम",
  ml: "मिलीलीटर",
  min: "मिनट",
  sec: "सेकंड",
  hr: "घंटा",
  hrs: "घंटे",
  st: "सेंट",
});

function isSingleIsolatedSymbolOrMark(s: string): boolean {
  if (s.length === 0) return false;
  if (s in DEVA_MATRA_NAMES) return true;
  if (s in SYMBOL_CHAR_NAMES && s !== " ") return true;
  return false;
}

function isIsolatedDevaConsonant(s: string): boolean {
  const nfc = s.normalize("NFC");
  if (nfc.length === 1 && DEVA_CONSONANT_SET.has(nfc)) return true;
  if (
    nfc.length === 2 &&
    DEVA_CONSONANT_SET.has(nfc[0]!) &&
    nfc[1] === NUKTA
  ) {
    return true;
  }
  return false;
}

function normalizeCharMode(raw: string): NormalizeResult {
  // Handle single space/tab/newline cleanly
  if (raw === " " || raw === "\t" || raw === "\n") {
    return {
      normalizedText: SYMBOL_CHAR_NAMES[raw] ?? "स्पेस",
      mode: "char",
      preserveFinalSchwa: false,
    };
  }
  const s = raw.trim().normalize("NFC");
  if (!s) {
    return { normalizedText: "", mode: "char", preserveFinalSchwa: false };
  }

  if (s in DEVA_MATRA_NAMES) {
    return {
      normalizedText: DEVA_MATRA_NAMES[s]!,
      mode: "char",
      preserveFinalSchwa: false,
    };
  }
  if (s in SYMBOL_CHAR_NAMES) {
    return {
      normalizedText: SYMBOL_CHAR_NAMES[s]!,
      mode: "char",
      preserveFinalSchwa: false,
    };
  }
  if (isIsolatedDevaConsonant(s)) {
    return {
      normalizedText: s,
      mode: "char",
      preserveFinalSchwa: true,
    };
  }
  // Single Devanagari independent vowel
  if (/^[\u0904-\u0914\u0960-\u0961\u0972]$/.test(s)) {
    return {
      normalizedText: s,
      mode: "char",
      preserveFinalSchwa: false,
    };
  }
  // Single digit (ASCII or Devanagari)
  const ascii = devaDigitsToAscii(s);
  if (/^[0-9]$/.test(ascii)) {
    return {
      normalizedText: digitsToHindi(ascii),
      mode: "char",
      preserveFinalSchwa: false,
    };
  }
  // Single Latin letter
  if (/^[A-Za-z]$/.test(s)) {
    return {
      normalizedText: LATIN_LETTER_NAMES[s.toLowerCase()] ?? "ए",
      mode: "char",
      preserveFinalSchwa: false,
    };
  }
  // Multi-codepoint Devanagari cluster (e.g. "का", "कि", "क्ष")
  if (/^[\u0900-\u097F]+$/.test(s)) {
    return {
      normalizedText: s,
      mode: "char",
      preserveFinalSchwa: false,
    };
  }
  // Fallback through utterance normalizer
  return normalizeUtterance(s);
}

/**
 * Last-resort Indian-English Latin-to-Devanagari transliterator for OOV words
 * and proper names (e.g. "Ramesh" -> "रमेश", "Bengaluru" -> "बेंगलुरु").
 */
export function transliterateLatinToDeva(rawWord: string): string {
  const w = rawWord.toLowerCase().replace(/[^a-z]/g, "");
  if (!w) return "";
  if (w.length === 1) return LATIN_LETTER_NAMES[w] ?? "";

  const digraphs: ReadonlyArray<[string, string, string]> = [
    // [latin, initial/post-vowel deva, post-consonant matra/form]
    ["tion", "शन", "शन"],
    ["sion", "शन", "शन"],
    ["chh", "छ", "छ"],
    ["ksh", "क्ष", "क्ष"],
    ["sh", "श", "श"],
    ["ch", "च", "च"],
    ["th", "थ", "थ"],
    ["dh", "ध", "ध"],
    ["ph", "फ़", "फ़"],
    ["bh", "भ", "भ"],
    ["gh", "घ", "घ"],
    ["kh", "ख", "ख"],
    ["jh", "झ", "झ"],
    ["ng", "ंग", "ंग"],
    ["ee", "ई", "ी"],
    ["oo", "ऊ", "ू"],
    ["ai", "ऐ", "ै"],
    ["au", "औ", "ौ"],
    ["ou", "आउ", "ाउ"],
    ["oa", "ओ", "ो"],
    ["ea", "ई", "ी"],
    ["ie", "ई", "ी"],
    ["aa", "आ", "ा"],
  ];

  const singleConsonants: Readonly<Record<string, string>> = {
    b: "ब", c: "क", d: "द", f: "फ़", g: "ग", h: "ह", j: "ज", k: "क",
    l: "ल", m: "म", n: "न", p: "प", q: "क", r: "र", s: "स", t: "ट",
    v: "व", w: "व", x: "क्स", y: "य", z: "ज़",
  };

  const singleVowels: Readonly<Record<string, [string, string]>> = {
    a: ["अ", "ा"], // simplified; handled carefully below
    e: ["ए", "े"],
    i: ["इ", "ि"],
    o: ["ओ", "ो"],
    u: ["उ", "ु"],
  };

  let out = "";
  let prevWasConsonant = false;
  let i = 0;

  while (i < w.length) {
    let matched = false;
    for (const [pat, indep, post] of digraphs) {
      if (w.startsWith(pat, i)) {
        const isVowelPat =
          pat === "ee" || pat === "oo" || pat === "ai" || pat === "au" ||
          pat === "ou" || pat === "oa" || pat === "ea" || pat === "ie" || pat === "aa";
        if (isVowelPat) {
          out += prevWasConsonant ? post : indep;
          prevWasConsonant = false;
        } else if (pat === "ng") {
          out += "ंग";
          prevWasConsonant = true;
        } else if (pat === "tion" || pat === "sion") {
          out += "शन";
          prevWasConsonant = true;
        } else {
          if (prevWasConsonant) out += "्";
          out += post;
          prevWasConsonant = true;
        }
        i += pat.length;
        matched = true;
        break;
      }
    }
    if (matched) continue;

    const ch = w[i]!;
    // Handle 'c' before e/i/y as स
    if (ch === "c" && (w[i + 1] === "e" || w[i + 1] === "i" || w[i + 1] === "y")) {
      if (prevWasConsonant) out += "्";
      out += "स";
      prevWasConsonant = true;
      i++;
      continue;
    }

    // Silent final 'e' in >3 letter words when preceded by consonant + vowel + consonant
    if (ch === "e" && i === w.length - 1 && w.length >= 4 && prevWasConsonant) {
      i++;
      continue;
    }

    if (ch in singleVowels) {
      const [indep, matra] = singleVowels[ch]!;
      if (ch === "a") {
        // Medial 'a' in Indian names (e.g. Ramesh -> रमेश, Rahul -> राहुल):
        // At word start -> अ, at word end -> ा, medially -> "" (inherent schwa) unless doubled
        if (!prevWasConsonant) {
          out += "अ";
        } else if (i === w.length - 1) {
          out += "ा";
        }
        prevWasConsonant = false;
      } else {
        out += prevWasConsonant ? matra : indep;
        prevWasConsonant = false;
      }
      i++;
      continue;
    }

    if (ch in singleConsonants) {
      // Collapse identical double consonants like tt -> ट, ss -> स
      if (w[i + 1] === ch) {
        if (prevWasConsonant) out += "्";
        out += singleConsonants[ch]!;
        prevWasConsonant = true;
        i += 2;
        continue;
      }
      if (prevWasConsonant) out += "्";
      out += singleConsonants[ch]!;
      prevWasConsonant = true;
      i++;
      continue;
    }

    i++;
  }

  return out;
}

function spellLettersHindi(word: string): string {
  const parts: string[] = [];
  for (let i = 0; i < word.length; i++) {
    const ch = word[i]!.toLowerCase();
    if (ch in LATIN_LETTER_NAMES) {
      parts.push(LATIN_LETTER_NAMES[ch]!);
    }
  }
  return parts.join(" ");
}

function lookupEnglishWord(rawToken: string): string {
  // Handle hyphenated words recursively (e.g. "Wi-Fi", "e-mail", "end-to-end")
  const lower = rawToken.toLowerCase();
  if (lower in HINGLISH_OVERRIDES) {
    return HINGLISH_OVERRIDES[lower]!;
  }
  if (lower in INITIALISMS) {
    return INITIALISMS[lower]!;
  }
  if (rawToken.includes("-")) {
    return rawToken
      .split("-")
      .filter(Boolean)
      .map((part) => lookupEnglishWord(part))
      .join(" ");
  }

  // Handle possessive 's
  if (lower.endsWith("'s") || lower.endsWith("’s")) {
    const stem = rawToken.slice(0, -2);
    return `${lookupEnglishWord(stem)}्स`;
  }
  const cleanAlpha = rawToken.replace(/[^A-Za-z]/g, "");
  if (!cleanAlpha) return "";
  const lc = cleanAlpha.toLowerCase();

  if (lc in HINGLISH_OVERRIDES) return HINGLISH_OVERRIDES[lc]!;

  // All-caps initialism check (2..6 letters, e.g. OTP, UPI, KYC, SMS, IFSC)
  // Word acronyms (SIM, PIN, RAM, APP) are already matched above in HINGLISH_OVERRIDES.
  const isAllCaps =
    cleanAlpha.length >= 2 &&
    cleanAlpha.length <= 6 &&
    cleanAlpha === cleanAlpha.toUpperCase() &&
    /[A-Z]/.test(cleanAlpha);
  if (isAllCaps) {
    if (lc in WORD_ACRONYMS) return WORD_ACRONYMS[lc]!;
    if (lc in INITIALISMS) return INITIALISMS[lc]!;
    return spellLettersHindi(cleanAlpha);
  }

  if (lc in INITIALISMS) return INITIALISMS[lc]!;
  if (lc in CMUDICT) return CMUDICT[lc]!;

  // Simple plural/inflection fallback against overrides & CMUdict
  if (lc.endsWith("s") && lc.length > 3) {
    const base = lc.slice(0, -1);
    const baseRes = HINGLISH_OVERRIDES[base] ?? CMUDICT[base];
    if (baseRes) return `${baseRes}्स`;
  }
  if (lc.endsWith("ed") && lc.length > 4) {
    const base = lc.slice(0, -2);
    const baseRes = HINGLISH_OVERRIDES[base] ?? CMUDICT[base];
    if (baseRes) return `${baseRes}ेड`;
  }
  if (lc.endsWith("ing") && lc.length > 5) {
    const base = lc.slice(0, -3);
    const baseRes = HINGLISH_OVERRIDES[base] ?? CMUDICT[base];
    if (baseRes) return `${baseRes}िंग`;
  }

  return transliterateLatinToDeva(cleanAlpha);
}

function expandUrlOrEmail(token: string): string {
  // Email: user@domain.com
  const atIdx = token.indexOf("@");
  if (atIdx > 0 && token.includes(".", atIdx)) {
    const local = token.slice(0, atIdx);
    const domain = token.slice(atIdx + 1);
    return `${expandUrlPart(local)} ऐट द रेट ${expandUrlPart(domain)}`;
  }

  // URL: strip scheme cleanly
  let rest = token;
  let prefix = "";
  if (/^https:\/\//i.test(rest)) {
    prefix = "एच टी टी पी एस कोलन डबल स्लैश ";
    rest = rest.slice(8);
  } else if (/^http:\/\//i.test(rest)) {
    prefix = "एच टी टी पी कोलन डबल स्लैश ";
    rest = rest.slice(7);
  }
  return (prefix + expandUrlPart(rest)).trim();
}

function expandUrlPart(part: string): string {
  return part
    .split(/([./_-])/)
    .filter(Boolean)
    .map((seg) => {
      if (seg === ".") return "डॉट";
      if (seg === "/") return "स्लैश";
      if (seg === "_") return "अंडरस्कोर";
      if (seg === "-") return "डैश";
      if (/^[0-9]+$/.test(seg)) return digitsToHindi(seg);
      if (/^[A-Za-z-]+$/.test(seg)) return lookupEnglishWord(seg);
      return seg;
    })
    .join(" ");
}

function normalizeUtterance(raw: string): NormalizeResult {
  let s = raw.normalize("NFC");
  // Expand any precomposed nukta chars to canonical <base + U+093C> consistently
  let expanded = "";
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]!;
    if (ch === "\u200C" || ch === "\u200D") continue;
    expanded += PRECOMPOSED_NUKTA_CHARS[ch] ?? ch;
  }
  s = expanded;

  // Convert Devanagari digits to ASCII temporarily so all number rules work uniformly
  s = devaDigitsToAscii(s);

  // Normalize punctuation variants
  s = s.replace(/॥/g, "।").replace(/[–—]/g, " - ").replace(/[“”"«»]/g, " ");

  // Currency BEFORE EN_ABBREVS so "Rs. 1,250.75" isn't turned into "रुपये 1,250.75" first
  s = s.replace(/(?:₹|Rs\.?)\s*(\d[\d,]*)(?:\.(\d+))?/gi, (_, intP: string, fracP?: string) => {
    if (fracP !== undefined) {
      return ` ${integerToHindi(intP)} रुपये ${integerToHindi(fracP.padEnd(2, "0").slice(0, 2))} पैसे `;
    }
    return ` ${integerToHindi(intP)} रुपये `;
  });
  s = s.replace(/\$\s*(\d[\d,]*)(?:\.(\d+))?/g, (_, intP: string, fracP?: string) => {
    if (fracP !== undefined) {
      return ` ${decimalToHindi(intP, fracP)} डॉलर `;
    }
    return ` ${integerToHindi(intP)} डॉलर `;
  });

  // Hindi abbreviations
  for (const [re, rep] of HINDI_ABBREVS) {
    s = s.replace(re, rep);
  }

  // English abbreviations with trailing dot: Dr., Mr., Mrs., No., Rs.
  s = s.replace(/\b(Dr|Mr|Mrs|Ms|Prof|No|Rs|vs|etc)\./gi, (_, abbr: string) => {
    return ` ${EN_ABBREVS[abbr.toLowerCase()] ?? abbr} `;
  });

  // Emails and URLs
  s = s.replace(
    /\b(?:https?:\/\/)?[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
    (m) => ` ${expandUrlOrEmail(m)} `
  );
  s = s.replace(
    /\bhttps?:\/\/[^\s]+/gi,
    (m) => ` ${expandUrlOrEmail(m)} `
  );

  // Phone numbers: +91-9876543210 or +91 98765 43210
  s = s.replace(/\+91[\s-]?([6-9]\d{4})[\s-]?(\d{5})\b/g, (_, a: string, b: string) => {
    return ` प्लस नौ एक ${digitsToHindi(a)} ${digitsToHindi(b)} `;
  });

  // Dates: DD/MM/YYYY or DD-MM-YYYY
  s = s.replace(/\b(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})\b/g, (_, d: string, m: string, y: string) => {
    return ` ${dateToHindi(d, m, y)} `;
  });

  // Times: 14:30, 9:05 AM, 5:00 PM
  s = s.replace(
    /\b(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)?\b/gi,
    (_, h: string, m: string, sec?: string, ap?: string) => {
      return ` ${timeToHindi(h, m, sec, ap)} `;
    }
  );
  // Deduplicate redundant time-of-day words like "सुबह सुबह नौ बजकर..."
  s = s.replace(/(सुबह|दोपहर|शाम|रात)\s+\1/g, "$1");

  // OTP / PIN / code context: read 3..8 digit numbers digit-by-digit (note: \b does not match Devanagari)
  s = s.replace(
    /(?:^|(?<=[\s(]))(OTP|PIN|CVV|code|कोड|ओटीपी|ओ\s+टी\s+पी|पिन)(\s*(?:है|is|:|-)?\s*)(\d{3,8})(?=$|[\s.,?!।)])/gi,
    (_, kw: string, sep: string, num: string) => {
      return `${kw}${sep}${digitsToHindi(num)}`;
    }
  );
  s = s.replace(
    /(?:^|(?<=[\s(]))(\d{4,8})(\s*(?:OTP|PIN|कोड|ओटीपी|पिन))(?=$|[\s.,?!।)])/gi,
    (_, num: string, kw: string) => {
      return `${digitsToHindi(num)}${kw}`;
    }
  );

  // Percentages: 85% or 12.5%
  s = s.replace(/(\d[\d,]*)(?:\.(\d+))?\s*%/g, (_, intP: string, fracP?: string) => {
    const val = fracP !== undefined ? decimalToHindi(intP, fracP) : integerToHindi(intP);
    return ` ${val} प्रतिशत `;
  });

  // Fractions: 1/2, 3/4
  s = s.replace(/\b(\d+)\s*\/\s*(\d+)\b/g, (_, a: string, b: string) => {
    return ` ${integerToHindi(a)} बटा ${integerToHindi(b)} `;
  });

  // Decimals: 3.14
  s = s.replace(/\b(\d[\d,]*)\.(\d+)\b/g, (_, intP: string, fracP: string) => {
    return ` ${decimalToHindi(intP, fracP)} `;
  });

  // Inline symbols in utterance context
  s = s
    .replace(/@/g, " ऐट द रेट ")
    .replace(/\//g, " स्लैश ")
    .replace(/&/g, " और ")
    .replace(/\+/g, " प्लस ")
    .replace(/=/g, " बराबर ")
    .replace(/#/g, " हैश ")
    .replace(/\*/g, " स्टार ")
    .replace(/₹/g, " रुपये ")
    .replace(/\$/g, " डॉलर ")
    .replace(/%/g, " प्रतिशत ");

  // Remaining standalone integers (read 10-digit Indian mobile numbers digit-by-digit)
  s = s.replace(/\b\d[\d,]*\b/g, (m) => {
    const clean = m.replace(/,/g, "");
    if (/^[6-9]\d{9}$/.test(clean)) {
      return ` ${digitsToHindi(clean)} `;
    }
    return ` ${integerToHindi(clean)} `;
  });

  // Latin words / acronyms / Hinglish (including hyphenated words like Wi-Fi or apostrophes like user's)
  s = s.replace(/[A-Za-z]+(?:[-'’][A-Za-z]+)*/g, (tok) => {
    return ` ${lookupEnglishWord(tok)} `;
  });

  // Map Hindi danda । to prosodic '.' and preserve only Devanagari, whitespace, and , . ? !
  s = s.replace(/।/g, ".");
  s = s.replace(/[^\u0900-\u097F\s,.?!]/g, " ");
  // Ensure clean spacing before punctuation and collapse whitespace
  s = s.replace(/\s+([,.?!])/g, "$1");
  s = s.replace(/\s+/g, " ").trim();

  return {
    normalizedText: s,
    mode: "utterance",
    preserveFinalSchwa: false,
  };
}

export function normalizeText(input: string, mode?: NormalizeMode): NormalizeResult {
  if (mode === "char") {
    return normalizeCharMode(input);
  }
  const trimmed = input.trim();
  // Auto-detect isolated matras/diacritics/symbols if mode wasn't explicitly set
  if (mode === undefined && isSingleIsolatedSymbolOrMark(trimmed)) {
    return normalizeCharMode(trimmed);
  }
  if (mode === undefined && isIsolatedDevaConsonant(trimmed)) {
    return normalizeCharMode(trimmed);
  }
  return normalizeUtterance(input);
}
