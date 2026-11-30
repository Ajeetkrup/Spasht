/**
 * Downloads CMUdict and the MIT-licensed 20k most frequent English words list
 * (`first20hours/google-10000-english/20k.txt`), converts ARPABET pronunciations
 * into Indian-English Devanagari phonetic respellings WITH explicit halants (्)
 * on every consonant cluster, and writes `frontend/src/data/cmudict_hi.json`.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { HINGLISH_OVERRIDES, INITIALISMS } from "../src/data/hinglish_overrides.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const FRONTEND_DIR = path.resolve(__dirname, "..");
const ROOT_DIR = path.resolve(FRONTEND_DIR, "..");
const RAW_DICT_PATH = path.join(ROOT_DIR, "data", "raw", "cmudict.dict");
const RAW_FREQ_PATH = path.join(ROOT_DIR, "data", "raw", "english_20k.txt");
const OUT_JSON_PATH = path.join(FRONTEND_DIR, "src", "data", "cmudict_hi.json");
const CMUDICT_URL =
  "https://raw.githubusercontent.com/cmusphinx/cmudict/master/cmudict.dict";
const FREQ_20K_URL =
  "https://raw.githubusercontent.com/first20hours/google-10000-english/master/20k.txt";

const CONSONANT_MAP: Record<string, string> = {
  P: "प",
  B: "ब",
  T: "ट",
  D: "ड",
  K: "क",
  G: "ग",
  CH: "च",
  JH: "ज",
  F: "फ़",
  V: "व",
  TH: "थ",
  DH: "द",
  S: "स",
  Z: "ज़",
  SH: "श",
  ZH: "ज़",
  HH: "ह",
  M: "म",
  N: "न",
  NG: "ङ",
  L: "ल",
  R: "र",
  W: "व",
  Y: "य",
};

const VOWEL_MAP: Record<string, [string, string]> = {
  AA: ["आ", "ा"],
  AO: ["ऑ", "ॉ"],
  AE: ["ऐ", "ै"],
  AH: ["अ", ""],
  EH: ["ए", "े"],
  EY: ["ए", "े"],
  IH: ["इ", "ि"],
  IY: ["ई", "ी"],
  OW: ["ओ", "ो"],
  UH: ["उ", "ु"],
  UW: ["ऊ", "ू"],
  AW: ["आउ", "ाउ"],
  AY: ["आइ", "ाइ"],
  OY: ["ऑय", "ॉय"],
  ER: ["अर", "र"],
};

function stripStress(phone: string): { base: string; stress: number } {
  const m = /^([A-Z]+)([012])?$/.exec(phone);
  if (!m) return { base: phone, stress: -1 };
  return {
    base: m[1]!,
    stress: m[2] !== undefined ? Number(m[2]) : -1,
  };
}

export function arpabetToDevanagari(phones: string[]): string {
  const tokens = phones.map(stripStress);
  let out = "";
  let prevWasConsonant = false;

  for (let i = 0; i < tokens.length; i++) {
    const cur = tokens[i]!;
    const isLast = i === tokens.length - 1;

    if (cur.base in VOWEL_MAP) {
      if (cur.base === "ER") {
        out += prevWasConsonant ? "र" : "अर";
        prevWasConsonant = true;
        continue;
      }

      // Word-final unstressed AH0 (e.g. "data", "extra", "sofa", "visa") -> ा
      if (isLast && cur.base === "AH" && cur.stress === 0 && prevWasConsonant) {
        out += "ा";
        prevWasConsonant = false;
        continue;
      }

      const [indep, matra] = VOWEL_MAP[cur.base]!;
      out += prevWasConsonant ? matra : indep;
      prevWasConsonant = false;
      continue;
    }

    if (cur.base === "NG") {
      if (!prevWasConsonant && out.length > 0) {
        out += "ंग";
      } else {
        if (prevWasConsonant) out += "्";
        out += "ंग";
      }
      prevWasConsonant = true;
      continue;
    }

    const devaC = CONSONANT_MAP[cur.base];
    if (!devaC) continue;

    if (prevWasConsonant) {
      out += "्";
    }
    out += devaC;
    prevWasConsonant = true;
  }

  return out;
}

async function fetchCached(filePath: string, url: string): Promise<string> {
  if (fs.existsSync(filePath)) {
    return fs.readFileSync(filePath, "utf8");
  }
  console.log(`Downloading ${url}...`);
  const resp = await fetch(url);
  if (!resp.ok) {
    throw new Error(`Failed to fetch ${url}: HTTP ${resp.status}`);
  }
  const text = await resp.text();
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, text, "utf8");
  return text;
}

async function main(): Promise<void> {
  const [rawDict, rawFreq] = await Promise.all([
    fetchCached(RAW_DICT_PATH, CMUDICT_URL),
    fetchCached(RAW_FREQ_PATH, FREQ_20K_URL),
  ]);

  const freqRank = new Map<string, number>();
  let rank = 0;
  for (const line of rawFreq.split(/\r?\n/)) {
    const w = line.trim().toLowerCase();
    if (/^[a-z]{2,18}$/.test(w) && !freqRank.has(w)) {
      freqRank.set(w, rank++);
    }
  }

  const cmuMap = new Map<string, string[]>();
  for (const rawLine of rawDict.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith(";;;")) continue;
    const cleanLine = line.replace(/\s+#.*$/, "");
    const parts = cleanLine.split(/\s+/);
    if (parts.length < 2) continue;

    const rawWord = parts[0]!;
    if (rawWord.includes("(")) continue;
    const word = rawWord.toLowerCase();
    if (!/^[a-z]{2,18}$/.test(word)) continue;
    if (word in HINGLISH_OVERRIDES || word in INITIALISMS) continue;
    if (!cmuMap.has(word)) {
      cmuMap.set(word, parts.slice(1));
    }
  }

  // Keep every CMUdict word that appears in the 20k frequent English list
  const kept: Array<{ word: string; deva: string }> = [];
  for (const [word] of freqRank.entries()) {
    const phones = cmuMap.get(word);
    if (!phones) continue;
    const deva = arpabetToDevanagari(phones);
    if (deva) kept.push({ word, deva });
  }

  kept.sort((a, b) => a.word.localeCompare(b.word));
  const dict: Record<string, string> = {};
  for (const item of kept) {
    dict[item.word] = item.deva;
  }

  fs.mkdirSync(path.dirname(OUT_JSON_PATH), { recursive: true });
  fs.writeFileSync(OUT_JSON_PATH, JSON.stringify(dict), "utf8");
  const sizeKb = (fs.statSync(OUT_JSON_PATH).size / 1024).toFixed(1);
  console.log(`Wrote ${kept.length} entries to ${OUT_JSON_PATH} (${sizeKb} KB).`);

  const sample = [
    "computer",
    "battery",
    "window",
    "letter",
    "weather",
    "system",
    "doctor",
    "station",
    "hospital",
    "morning",
    "evening",
    "family",
    "office",
    "school",
    "college",
    "market",
    "ticket",
    "credit",
    "debit",
    "server",
  ];
  for (const w of sample) {
    console.log(`  ${w} -> ${dict[w] ?? HINGLISH_OVERRIDES[w] ?? "(missing)"}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
