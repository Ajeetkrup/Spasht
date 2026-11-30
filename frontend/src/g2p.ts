/**
 * Devanagari-to-phoneme conversion (G2P).
 *
 * Handles:
 * - Nukta consonants (क़, ख़, ग़, ज़, फ़, ड़, ढ़) after NFC + <consonant + U+093C> merge
 * - Conjuncts: ज्ञ -> ɡ j, क्ष -> k ʃ, ऋ/ृ -> ɾ ɪ
 * - Candra vowels: ऑ/ॉ -> ɔː, ऍ/ॅ -> æ, and modern Hindi monophthongs ऐ/ै -> ɛː, औ/ौ -> ɔː
 * - Geminates: C + ् + C -> [C, C]
 * - Anusvara (ं): homorganic nasal before stops, or nasalized vowel word-finally & before continuants
 * - Chandrabindu (ँ): nasalized vowel
 * - Visarga (ः): ɦ
 */

import { NASALIZE_VOWEL } from "./phonemes.ts";
import { applySchwaDeletion, tokenizeDevanagariWord, type DevaSegment } from "./schwa.ts";

const INDEP_VOWEL_TO_PHONEMES: Readonly<Record<string, readonly string[]>> = Object.freeze({
  अ: ["ə"],
  आ: ["aː"],
  इ: ["ɪ"],
  ई: ["iː"],
  उ: ["ʊ"],
  ऊ: ["uː"],
  ऋ: ["ɾ", "ɪ"],
  ए: ["eː"],
  ऐ: ["ɛː"],
  ऍ: ["æ"],
  ऑ: ["ɔː"],
  ओ: ["oː"],
  औ: ["ɔː"],
});

const MATRA_TO_PHONEMES: Readonly<Record<string, readonly string[]>> = Object.freeze({
  "\u093E": ["aː"], // ा
  "\u093F": ["ɪ"],  // ि
  "\u0940": ["iː"], // ी
  "\u0941": ["ʊ"],  // ु
  "\u0942": ["uː"], // ू
  "\u0943": ["ɾ", "ɪ"], // ृ
  "\u0945": ["æ"],  // ॅ
  "\u0947": ["eː"], // े
  "\u0948": ["ɛː"], // ै
  "\u0949": ["ɔː"], // ॉ
  "\u094B": ["oː"], // ो
  "\u094C": ["ɔː"], // ौ
});

const BASE_CONSONANT_TO_PHONEME: Readonly<Record<string, string>> = Object.freeze({
  क: "k",
  ख: "kʰ",
  ग: "ɡ",
  घ: "ɡʱ",
  ङ: "ŋ",
  च: "tʃ",
  छ: "tʃʰ",
  ज: "dʒ",
  झ: "dʒʱ",
  ञ: "ɲ",
  ट: "ʈ",
  ठ: "ʈʰ",
  ड: "ɖ",
  ढ: "ɖʱ",
  ण: "ɳ",
  त: "t̪",
  थ: "t̪ʰ",
  द: "d̪",
  ध: "d̪ʱ",
  न: "n",
  प: "p",
  फ: "pʰ",
  ब: "b",
  भ: "bʱ",
  म: "m",
  य: "j",
  र: "ɾ",
  ल: "l",
  व: "ʋ",
  श: "ʃ",
  ष: "ʃ",
  स: "s",
  ह: "ɦ",
  ळ: "l",
});

const NUKTA_CONSONANT_TO_PHONEME: Readonly<Record<string, string>> = Object.freeze({
  क: "q",
  ख: "x",
  ग: "ɣ",
  ज: "z",
  ड: "ɽ",
  ढ: "ɽʱ",
  फ: "f",
  य: "j",
});

// Homorganic nasal before stop consonants (without nukta)
const STOP_TO_NASAL: Readonly<Record<string, string>> = Object.freeze({
  क: "ŋ", ख: "ŋ", ग: "ŋ", घ: "ŋ",
  च: "ɲ", छ: "ɲ", ज: "ɲ", झ: "ɲ",
  ट: "ɳ", ठ: "ɳ", ड: "ɳ", ढ: "ɳ",
  त: "n", थ: "n", द: "n", ध: "n",
  प: "m", फ: "m", ब: "m", भ: "m",
});

function consonantPhone(base: string, hasNukta: boolean): string {
  if (hasNukta && base in NUKTA_CONSONANT_TO_PHONEME) {
    return NUKTA_CONSONANT_TO_PHONEME[base]!;
  }
  return BASE_CONSONANT_TO_PHONEME[base] ?? "<unk>";
}

function appendNasalizedVowel(out: string[], vowelPhones: readonly string[]): void {
  if (vowelPhones.length === 0) return;
  for (let k = 0; k < vowelPhones.length - 1; k++) {
    out.push(vowelPhones[k]!);
  }
  const lastV = vowelPhones[vowelPhones.length - 1]!;
  out.push(NASALIZE_VOWEL[lastV] ?? lastV);
}

function resolveAnusvara(
  out: string[],
  vowelPhones: readonly string[],
  nextSeg: DevaSegment | undefined
): void {
  if (
    nextSeg &&
    nextSeg.kind === "consonant" &&
    !nextSeg.hasNukta &&
    nextSeg.base in STOP_TO_NASAL
  ) {
    out.push(...vowelPhones);
    out.push(STOP_TO_NASAL[nextSeg.base]!);
    return;
  }
  // Word-final or before fricatives/approximants/nukta consonants/vowels -> nasalize vowel
  appendNasalizedVowel(out, vowelPhones);
}

export function wordToPhonemes(rawWord: string, preserveFinalSchwa = false): string[] {
  const segments = tokenizeDevanagariWord(rawWord);
  if (segments.length === 0) return [];
  applySchwaDeletion(rawWord, segments, preserveFinalSchwa);

  const out: string[] = [];
  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i]!;
    const nextSeg = segments[i + 1];

    if (seg.kind === "vowel") {
      const vPhones = INDEP_VOWEL_TO_PHONEMES[seg.char] ?? ["<unk>"];
      if (seg.nasal === "\u0901") {
        appendNasalizedVowel(out, vPhones);
      } else if (seg.nasal === "\u0902") {
        resolveAnusvara(out, vPhones, nextSeg);
      } else {
        out.push(...vPhones);
      }
      if (seg.visarga) out.push("ɦ");
      continue;
    }

    // Special conjuncts:
    // 1) ज्ञ (ज + ् + ञ) -> ɡ j (+ ञ's vowel/nasal)
    if (
      seg.base === "ज" &&
      !seg.hasNukta &&
      seg.explicitHalant &&
      nextSeg?.kind === "consonant" &&
      nextSeg.base === "ञ" &&
      !nextSeg.hasNukta
    ) {
      out.push("ɡ", "j");
      let vPhones: readonly string[] = [];
      if (nextSeg.matra !== null) {
        vPhones = MATRA_TO_PHONEMES[nextSeg.matra] ?? [];
      } else if (!nextSeg.explicitHalant && nextSeg.keepSchwa) {
        vPhones = ["ə"];
      }
      const afterNext = segments[i + 2];
      if (nextSeg.nasal === "\u0901") {
        appendNasalizedVowel(out, vPhones.length > 0 ? vPhones : ["ə"]);
      } else if (nextSeg.nasal === "\u0902") {
        resolveAnusvara(out, vPhones.length > 0 ? vPhones : ["ə"], afterNext);
      } else {
        out.push(...vPhones);
      }
      if (nextSeg.visarga) out.push("ɦ");
      i++; // consumed ञ
      continue;
    }

    // 2) क्ष (क + ् + ष) -> k ʃ (+ ष's vowel/nasal)
    if (
      seg.base === "क" &&
      !seg.hasNukta &&
      seg.explicitHalant &&
      nextSeg?.kind === "consonant" &&
      nextSeg.base === "ष" &&
      !nextSeg.hasNukta
    ) {
      out.push("k", "ʃ");
      let vPhones: readonly string[] = [];
      if (nextSeg.matra !== null) {
        vPhones = MATRA_TO_PHONEMES[nextSeg.matra] ?? [];
      } else if (!nextSeg.explicitHalant && nextSeg.keepSchwa) {
        vPhones = ["ə"];
      }
      const afterNext = segments[i + 2];
      if (nextSeg.nasal === "\u0901") {
        appendNasalizedVowel(out, vPhones.length > 0 ? vPhones : ["ə"]);
      } else if (nextSeg.nasal === "\u0902") {
        resolveAnusvara(out, vPhones.length > 0 ? vPhones : ["ə"], afterNext);
      } else {
        out.push(...vPhones);
      }
      if (nextSeg.visarga) out.push("ɦ");
      i++; // consumed ष
      continue;
    }

    out.push(consonantPhone(seg.base, seg.hasNukta));

    let vPhones: readonly string[] = [];
    if (seg.matra !== null) {
      vPhones = MATRA_TO_PHONEMES[seg.matra] ?? [];
    } else if (!seg.explicitHalant && seg.keepSchwa) {
      vPhones = ["ə"];
    }

    if (seg.nasal === "\u0901") {
      appendNasalizedVowel(out, vPhones.length > 0 ? vPhones : ["ə"]);
    } else if (seg.nasal === "\u0902") {
      resolveAnusvara(out, vPhones.length > 0 ? vPhones : ["ə"], nextSeg);
    } else {
      out.push(...vPhones);
    }

    if (seg.visarga) {
      out.push("ɦ");
    }
  }

  return out;
}

const DEVA_WORD_RE = /[\u0900-\u097F]+/;

/**
 * Converts normalized Devanagari text (containing only Devanagari words, spaces,
 * and sentence punctuation `, . ? !`) into a flat phoneme sequence.
 */
export function devaToPhonemes(
  normalizedText: string,
  preserveFinalSchwa = false
): string[] {
  const tokens = normalizedText
    .normalize("NFC")
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  const out: string[] = [];
  for (const tok of tokens) {
    // Separate trailing/leading punctuation (, . ? ! ।)
    const match = /^([,.?!।]*)(.*?)([,.?!।]*)$/.exec(tok);
    if (!match) continue;
    const leadPunct = match[1]!;
    const core = match[2]!;
    const trailPunct = match[3]!;

    for (const p of leadPunct) {
      out.push(p === "।" ? "." : p);
    }
    if (core && DEVA_WORD_RE.test(core)) {
      const phones = wordToPhonemes(core, preserveFinalSchwa);
      out.push(...phones);
    }
    for (const p of trailPunct) {
      out.push(p === "।" ? "." : p);
    }
  }
  return out;
}
