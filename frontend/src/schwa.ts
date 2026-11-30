/**
 * Clean-room Devanagari tokenization and Hindi phonological schwa-deletion.
 *
 * No external GPL or unlicensed ML weights are used.
 * Rules cover:
 * - Single-consonant isolation (always keeps schwa: क -> k ə)
 * - Word-initial retention
 * - Word-final deletion (retaining light schwa only on final C + ् + य/र/ल/व)
 * - Right-to-left medial deletion guarded against adjacent halant clusters
 * - Small curated exception map for negative-prefix / Sanskrit words (असफल, अनुमति...)
 */

export type DevaSegment =
  | {
      kind: "vowel";
      char: string;
      nasal: "ं" | "ँ" | null;
      visarga: boolean;
    }
  | {
      kind: "consonant";
      base: string;
      hasNukta: boolean;
      matra: string | null;
      explicitHalant: boolean;
      nasal: "ं" | "ँ" | null;
      visarga: boolean;
      keepSchwa: boolean;
    };

export const DEVA_CONSONANT_SET: ReadonlySet<string> = new Set([
  "क", "ख", "ग", "घ", "ङ",
  "च", "छ", "ज", "झ", "ञ",
  "ट", "ठ", "ड", "ढ", "ण",
  "त", "थ", "द", "ध", "न",
  "प", "फ", "ब", "भ", "म",
  "य", "र", "ल", "व",
  "श", "ष", "स", "ह",
  "ळ",
]);

export const DEVA_INDEPENDENT_VOWEL_SET: ReadonlySet<string> = new Set([
  "अ", "आ", "इ", "ई", "उ", "ऊ", "ऋ",
  "ए", "ऐ", "ऍ", "ऑ", "ओ", "औ",
]);

export const DEVA_MATRA_SET: ReadonlySet<string> = new Set([
  "\u093E", // ा
  "\u093F", // ि
  "\u0940", // ी
  "\u0941", // ु
  "\u0942", // ू
  "\u0943", // ृ
  "\u0945", // ॅ
  "\u0947", // े
  "\u0948", // ै
  "\u0949", // ॉ
  "\u094B", // ो
  "\u094C", // ौ
]);

const NUKTA = "\u093C";
const HALANT = "\u094D";
const ANUSVARA = "\u0902";
const CHANDRABINDU = "\u0901";
const VISARGA = "\u0903";

// Precomposed nukta codepoints (U+0958..U+095F) in case a string wasn't NFC'd before direct g2p call
const PRECOMPOSED_NUKTA: Readonly<Record<string, string>> = Object.freeze({
  "\u0958": "क",
  "\u0959": "ख",
  "\u095A": "ग",
  "\u095B": "ज",
  "\u095C": "ड",
  "\u095D": "ढ",
  "\u095E": "फ",
  "\u095F": "य",
});

/**
 * Curated exceptions where surface word-medial schwa is retained despite the
 * general phonological pattern (mostly Sanskrit negative अ- / अनु- / अप- words).
 * Value is the set of consonant segment indices (0-based across all segments)
 * forced to retain schwa.
 */
const WORD_KEEP_SCHWA_INDICES: Readonly<Record<string, readonly number[]>> = Object.freeze({
  असफल: [1],
  असमय: [1],
  असमर्थ: [1],
  असत्य: [1],
  असमान: [1],
  असहज: [1],
  असंगत: [1],
  असंभव: [1],
  अनुमति: [2],
  अनुपम: [2],
  अनुपस्थित: [2],
  अतिरिक्त: [1],
  अधिनायक: [1],
  अपमानित: [1],
  उपस्थिति: [1],
  सरलता: [1],
  सफलता: [1],
  कोमलता: [1],
});

const FINAL_CLUSTER_KEEP_SCHWA: ReadonlySet<string> = new Set(["य", "र", "ल", "व"]);

/**
 * Tokenizes a single Devanagari word into consonant/vowel segments, explicitly
 * merging `<base + U+093C>` nukta pairs (even after `.normalize("NFC")`).
 */
export function tokenizeDevanagariWord(rawWord: string): DevaSegment[] {
  const nfc = rawWord.normalize("NFC");
  // Expand any precomposed nukta if encountered, then merge cleanly into segment flags
  const chars: string[] = [];
  for (let i = 0; i < nfc.length; i++) {
    const ch = nfc[i]!;
    const expanded = PRECOMPOSED_NUKTA[ch];
    if (expanded !== undefined) {
      chars.push(expanded, NUKTA);
    } else if (ch === "\u200C" || ch === "\u200D") {
      continue;
    } else {
      chars.push(ch);
    }
  }

  const segments: DevaSegment[] = [];
  let i = 0;
  while (i < chars.length) {
    const ch = chars[i]!;

    if (DEVA_INDEPENDENT_VOWEL_SET.has(ch)) {
      let j = i + 1;
      if (chars[j] === NUKTA) j++;
      let nasal: "ं" | "ँ" | null = null;
      let visarga = false;
      while (j < chars.length) {
        if (chars[j] === ANUSVARA) {
          nasal = "ं";
          j++;
        } else if (chars[j] === CHANDRABINDU) {
          nasal = "ँ";
          j++;
        } else if (chars[j] === VISARGA) {
          visarga = true;
          j++;
        } else {
          break;
        }
      }
      segments.push({ kind: "vowel", char: ch, nasal, visarga });
      i = j;
      continue;
    }

    if (DEVA_CONSONANT_SET.has(ch)) {
      let j = i + 1;
      let hasNukta = false;
      if (chars[j] === NUKTA) {
        hasNukta = true;
        j++;
      }
      let matra: string | null = null;
      let explicitHalant = false;
      if (chars[j] === HALANT) {
        explicitHalant = true;
        j++;
      } else if (j < chars.length && DEVA_MATRA_SET.has(chars[j]!)) {
        matra = chars[j]!;
        j++;
      }
      let nasal: "ं" | "ँ" | null = null;
      let visarga = false;
      while (j < chars.length) {
        if (chars[j] === ANUSVARA) {
          nasal = "ं";
          j++;
        } else if (chars[j] === CHANDRABINDU) {
          nasal = "ँ";
          j++;
        } else if (chars[j] === VISARGA) {
          visarga = true;
          j++;
        } else {
          break;
        }
      }

      segments.push({
        kind: "consonant",
        base: ch,
        hasNukta,
        matra,
        explicitHalant,
        nasal,
        visarga,
        keepSchwa: !explicitHalant && matra === null,
      });
      i = j;
      continue;
    }

    // Unknown/stray Devanagari combining mark or character: skip safely
    i++;
  }

  return segments;
}

function segmentHasVowel(seg: DevaSegment): boolean {
  if (seg.kind === "vowel") return true;
  if (seg.explicitHalant) return false;
  if (seg.matra !== null) return true;
  if (seg.nasal !== null || seg.visarga) return true;
  return seg.keepSchwa;
}

/**
 * Applies Hindi phonological schwa deletion in-place on `segments`.
 */
export function applySchwaDeletion(
  word: string,
  segments: DevaSegment[],
  preserveFinalSchwa = false
): void {
  if (segments.length === 0) return;

  // Single-segment word (isolated consonant like क or क़): always retain schwa
  if (segments.length === 1) {
    const only = segments[0]!;
    if (only.kind === "consonant" && !only.explicitHalant && only.matra === null) {
      only.keepSchwa = true;
    }
    return;
  }

  const forcedKeep = new Set<number>(WORD_KEEP_SCHWA_INDICES[word.normalize("NFC")] ?? []);

  // Step 1: word-final consonant
  const lastIdx = segments.length - 1;
  const last = segments[lastIdx]!;
  if (
    last.kind === "consonant" &&
    !last.explicitHalant &&
    last.matra === null &&
    last.nasal === null &&
    !last.visarga &&
    !preserveFinalSchwa &&
    !forcedKeep.has(lastIdx)
  ) {
    const prev = segments[lastIdx - 1];
    if (
      prev &&
      prev.kind === "consonant" &&
      prev.explicitHalant &&
      FINAL_CLUSTER_KEEP_SCHWA.has(last.base)
    ) {
      last.keepSchwa = true;
    } else {
      last.keepSchwa = false;
    }
  }

  // Step 2: medial consonants, scanning right-to-left
  for (let i = lastIdx - 1; i >= 1; i--) {
    const seg = segments[i]!;
    if (seg.kind !== "consonant") continue;
    if (seg.explicitHalant || seg.matra !== null || seg.nasal !== null || seg.visarga) {
      continue;
    }
    if (forcedKeep.has(i)) {
      seg.keepSchwa = true;
      continue;
    }

    const prev = segments[i - 1]!;
    const next = segments[i + 1]!;

    // Guard A: preceded by an explicit halant cluster (पुस्तक, प्रथम)
    if (prev.kind === "consonant" && prev.explicitHalant) {
      seg.keepSchwa = true;
      continue;
    }

    // Guard B: followed by an explicit halant cluster (नमस्ते, सेटिंग्स, अच्छा)
    if (next.kind === "consonant" && next.explicitHalant) {
      seg.keepSchwa = true;
      continue;
    }

    // Guard C: `next` must currently have a sounded vowel (matra, nasal, or retained schwa)
    if (!segmentHasVowel(next)) {
      seg.keepSchwa = true;
      continue;
    }

    // Guard D: `prev` must have a sounded vowel (guaranteed if !prev.explicitHalant,
    // and right-to-left ensures we check `prev` after evaluating `i`)
    if (prev.kind === "consonant" && prev.explicitHalant) {
      seg.keepSchwa = true;
      continue;
    }

    seg.keepSchwa = false;
  }

  // Step 3: word-initial segment ALWAYS retains schwa
  const first = segments[0]!;
  if (first.kind === "consonant" && !first.explicitHalant && first.matra === null) {
    first.keepSchwa = true;
  }
}
