/**
 * Sentence / clause chunker for low-latency screen-reader streaming.
 * Avoids lookbehind regexes so it executes cleanly in all JS engines (including QuickJS).
 */

function splitByClausePunct(sentence: string): string[] {
  const out: string[] = [];
  let buf = "";
  for (let i = 0; i < sentence.length; i++) {
    const ch = sentence[i]!;
    buf += ch;
    const next = sentence[i + 1];
    if ((ch === "," || ch === ";" || ch === ":") && next === " ") {
      const s = buf.trim();
      if (s) out.push(s);
      buf = "";
    }
  }
  if (buf.trim()) out.push(buf.trim());
  return out;
}

export function chunkText(text: string, maxWords = 18): string[] {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return [];

  const sentences: string[] = [];
  let buf = "";
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i]!;
    buf += ch;
    const next = clean[i + 1];
    const isSentenceEnd =
      ch === "।" ||
      ch === "॥" ||
      ch === "?" ||
      ch === "!" ||
      (ch === "." && (next === undefined || next === " " || next === "\n"));
    if (isSentenceEnd) {
      const s = buf.trim();
      if (s) sentences.push(s);
      buf = "";
    }
  }
  if (buf.trim()) sentences.push(buf.trim());

  const chunks: string[] = [];
  for (const sent of sentences) {
    const words = sent.split(/\s+/).filter(Boolean);
    if (words.length <= maxWords) {
      chunks.push(sent);
      continue;
    }

    const subclauses = splitByClausePunct(sent);
    let curWords: string[] = [];
    for (const sub of subclauses) {
      const sw = sub.split(/\s+/).filter(Boolean);
      if (curWords.length + sw.length <= maxWords) {
        curWords.push(...sw);
      } else {
        if (curWords.length > 0) {
          chunks.push(curWords.join(" "));
          curWords = [];
        }
        if (sw.length <= maxWords) {
          curWords = sw;
        } else {
          for (let j = 0; j < sw.length; j += maxWords) {
            chunks.push(sw.slice(j, j + maxWords).join(" "));
          }
        }
      }
    }
    if (curWords.length > 0) {
      chunks.push(curWords.join(" "));
    }
  }

  return chunks;
}
