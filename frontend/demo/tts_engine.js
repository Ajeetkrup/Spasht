/**
 * Offline Hindi Screen-Reader TTS Engine (ONNX Runtime Web WASM + Sonic WASM >2x).
 *
 * Mirrors `python/week4/speed_control.py` identically:
 * - Neural duration scaling up to 2.0x (`neuralSpeed = min(rate, 2.0)`).
 * - Apache-2.0 `waywardgeek/sonic` WASM handles `sonicSpeed = rate / 2.0` above 2.0x.
 * - Pitch flattens smoothly from 1.0 (<=1.6x) to 0.65 (2.0x) and 0.60 (>2.0x).
 * - Per-phoneme minimum frame floors protect Hindi 4-way stops, aspirates, fricatives, and geminates.
 * - Sentence/clause-level chunked streaming plays chunk 0 immediately while prefetching chunk 1+.
 */

import SonicFactory from "/node_modules/@echogarden/sonic-wasm/sonic.js";

export const SAMPLE_RATE = 24000;
export const HOP_LENGTH = 240;

const SIL_ID = 4;
const PAUSE_ID_SET = new Set([4, 5, 6, 7, 8]);

const ASPIRATE_PHONES = ["kʰ", "ɡʱ", "tʃʰ", "dʒʱ", "ʈʰ", "ɖʱ", "t̪ʰ", "d̪ʱ", "pʰ", "bʱ", "ɽʱ"];
const UNASPIRATED_STOP_PHONES = ["k", "ɡ", "tʃ", "dʒ", "ʈ", "ɖ", "t̪", "d̪", "p", "b", "q"];
const FLAP_PHONES = ["ɽ", "ɾ"];
const FRICATIVE_PHONES = ["s", "ʃ", "f", "z", "x", "ɣ", "ɦ"];
const LONG_VOWEL_PHONES = [
  "aː", "iː", "uː", "eː", "ɛː", "æ", "oː", "ɔː",
  "ãː", "ĩː", "ũː", "ẽː", "ɛ̃ː", "õː", "ɔ̃ː",
];

function buildIdSet(phonemes, map) {
  const s = new Set();
  for (const p of phonemes) {
    if (map[p] !== undefined) s.add(map[p]);
  }
  return s;
}

export function computeSpeedPlan(rate) {
  const r = Math.max(0.5, Math.min(6.0, Number(rate) || 1.0));
  const neuralSpeed = Math.min(r, 2.0);
  const sonicSpeed = r / neuralSpeed;

  let pitchScale = 1.0;
  if (r > 1.6 && r <= 2.0) {
    const alpha = (r - 1.6) / 0.4;
    pitchScale = 1.0 - 0.35 * alpha;
  } else if (r > 2.0) {
    pitchScale = 0.60;
  }

  const pauseSpeed = neuralSpeed > 1.4 ? Math.pow(neuralSpeed, 1.35) : neuralSpeed;
  return {
    requestedRate: Number(r.toFixed(2)),
    neuralSpeed: Number(neuralSpeed.toFixed(4)),
    sonicSpeed: Number(sonicSpeed.toFixed(4)),
    pitchScale: Number(pitchScale.toFixed(4)),
    pauseSpeed: Number(pauseSpeed.toFixed(4)),
  };
}

export function prepareInferencePhonemeIds(phonemeIds) {
  const ids = Array.from(phonemeIds, (x) => Number(x));
  if (ids.length === 0) return [SIL_ID];
  if (ids[0] !== SIL_ID) ids.unshift(SIL_ID);
  if (!PAUSE_ID_SET.has(ids[ids.length - 1])) ids.push(SIL_ID);
  return ids;
}

export function computeTokenDurationControls(phonemeIds, rate, phonemeToId) {
  const plan = computeSpeedPlan(rate);
  const aspirateIds = buildIdSet(ASPIRATE_PHONES, phonemeToId);
  const stopIds = buildIdSet(UNASPIRATED_STOP_PHONES, phonemeToId);
  const flapIds = buildIdSet(FLAP_PHONES, phonemeToId);
  const fricIds = buildIdSet(FRICATIVE_PHONES, phonemeToId);
  const longVowelIds = buildIdSet(LONG_VOWEL_PHONES, phonemeToId);

  const n = phonemeIds.length;
  const durScales = new Float32Array(n);
  const minDurs = new BigInt64Array(n);

  const fastMode = plan.neuralSpeed >= 1.5;
  const speechScale = 1.0 / plan.neuralSpeed;
  const pauseScale = 1.0 / plan.pauseSpeed;

  for (let i = 0; i < n; i++) {
    const pid = phonemeIds[i];
    if (pid === 0) {
      durScales[i] = 0.0;
      minDurs[i] = 0n;
      continue;
    }
    if (PAUSE_ID_SET.has(pid)) {
      durScales[i] = pauseScale;
      minDurs[i] = pid === SIL_ID ? (fastMode ? 1n : 2n) : (fastMode ? 3n : 5n);
      continue;
    }

    durScales[i] = speechScale;
    const isGemHalf =
      (i > 0 && phonemeIds[i - 1] === pid) ||
      (i + 1 < n && phonemeIds[i + 1] === pid);

    if (aspirateIds.has(pid)) {
      minDurs[i] = 3n;
    } else if (stopIds.has(pid)) {
      minDurs[i] = isGemHalf && !fastMode ? 3n : 2n;
    } else if (flapIds.has(pid)) {
      minDurs[i] = 2n;
    } else if (fricIds.has(pid)) {
      minDurs[i] = 3n;
    } else if (longVowelIds.has(pid)) {
      minDurs[i] = plan.neuralSpeed <= 1.8 ? 3n : 2n;
    } else {
      minDurs[i] = isGemHalf || fastMode ? 2n : 1n;
    }
  }

  return { durScales, minDurs, plan };
}

function generateGaussianNoise(length) {
  const out = new Float32Array(length);
  for (let i = 0; i < length; i += 2) {
    let u1 = 0;
    while (u1 <= 1e-7) u1 = Math.random();
    const u2 = Math.random();
    const mag = Math.sqrt(-2.0 * Math.log(u1));
    const z0 = mag * Math.cos(2.0 * Math.PI * u2);
    const z1 = mag * Math.sin(2.0 * Math.PI * u2);
    out[i] = z0;
    if (i + 1 < length) out[i + 1] = z1;
  }
  return out;
}

class SonicWasmProcessor {
  constructor() {
    this.mod = null;
  }

  async init() {
    if (this.mod) return;
    this.mod = await SonicFactory({
      locateFile: (path) => `/node_modules/@echogarden/sonic-wasm/${path}`,
    });
  }

  timeStretch(pcm, sonicSpeed, sampleRate = SAMPLE_RATE) {
    if (!this.mod || Math.abs(sonicSpeed - 1.0) < 1e-3 || pcm.length === 0) {
      return pcm;
    }
    const m = this.mod;
    const stream = m._sonicCreateStream(sampleRate, 1);
    if (!stream) throw new Error("Sonic WASM: sonicCreateStream failed");
    let inPtr = 0;
    let outPtr = 0;
    try {
      m._sonicSetSpeed(stream, sonicSpeed);
      inPtr = m._malloc(pcm.length * 4);
      m.HEAPF32.set(pcm, inPtr >> 2);
      const ok = m._sonicWriteFloatToStream(stream, inPtr, pcm.length);
      if (!ok) throw new Error("Sonic WASM: sonicWriteFloatToStream failed");
      m._sonicFlushStream(stream);

      const parts = [];
      let total = 0;
      while (true) {
        const avail = m._sonicSamplesAvailable(stream);
        if (avail <= 0) break;
        outPtr = m._malloc(avail * 4);
        const got = m._sonicReadFloatFromStream(stream, outPtr, avail);
        if (got > 0) {
          const slice = new Float32Array(got);
          slice.set(m.HEAPF32.subarray(outPtr >> 2, (outPtr >> 2) + got));
          parts.push(slice);
          total += got;
        }
        m._free(outPtr);
        outPtr = 0;
        if (got <= 0) break;
      }
      const merged = new Float32Array(total);
      let off = 0;
      for (const p of parts) {
        merged.set(p, off);
        off += p.length;
      }
      return merged;
    } finally {
      if (inPtr) m._free(inPtr);
      if (outPtr) m._free(outPtr);
      m._sonicDestroyStream(stream);
    }
  }
}

export const VOICE_CATALOG = [
  {
    id: "hi_in_studio_f",
    label: "Hindi Female (Studio)",
    url: "/demo/models/spasht_hi_f_studio.onnx",
    detail: "10.3M Vocos-iSTFT · 24 kHz studio voice",
  },
  {
    id: "hi_in_studio_m",
    label: "Hindi Male (Studio)",
    url: "/demo/models/spasht_hi_m_studio.onnx",
    detail: "10.3M Vocos-iSTFT · 24 kHz baritone voice",
  },
  {
    id: "hi_in_rasa_f",
    label: "Hindi Female (Compact)",
    url: "/demo/models/hindi_tts.onnx",
    detail: "6.1M Cepstral DSP · 24 kHz lightweight voice",
  },
];

const MODEL_CACHE_NAME = "spasht-onnx-models-v02";

export async function probeAvailableVoices(catalog = VOICE_CATALOG) {
  const checks = await Promise.all(
    catalog.map(async (voice) => {
      try {
        const resp = await fetch(voice.url, { method: "HEAD", cache: "no-cache" });
        const len = Number(resp.headers.get("content-length") || 0);
        return { ...voice, available: resp.ok, sizeBytes: Number.isFinite(len) ? len : 0 };
      } catch {
        return { ...voice, available: false, sizeBytes: 0 };
      }
    }),
  );
  return checks;
}

async function fetchModelBufferWithCache(url) {
  if (typeof caches !== "undefined") {
    try {
      const cache = await caches.open(MODEL_CACHE_NAME);
      const cached = await cache.match(url);
      if (cached && cached.ok) {
        return { buffer: await cached.arrayBuffer(), fromCache: true };
      }
      const fresh = await fetch(url);
      if (!fresh.ok) {
        throw new Error(`Could not load local ONNX model (${fresh.status}) at ${url}`);
      }
      await cache.put(url, fresh.clone()).catch(() => {});
      return { buffer: await fresh.arrayBuffer(), fromCache: false };
    } catch {
      // Fall through to plain fetch if Cache API is blocked in private/non-secure context.
    }
  }
  const resp = await fetch(url, { cache: "no-cache" });
  if (!resp.ok) {
    throw new Error(`Could not load local ONNX model (${resp.status}) at ${url}`);
  }
  return { buffer: await resp.arrayBuffer(), fromCache: false };
}

export class HindiTTSEngine {
  constructor(modelUrl = "/demo/models/hindi_tts.onnx") {
    this.modelUrl = modelUrl;
    this.session = null;
    this.sonic = new SonicWasmProcessor();
    this.audioCtx = null;
    this.activeSources = new Set();
    this.playbackToken = 0;
    this.isSpeaking = false;
    this.ready = false;
    this.modelBytes = 0;
    this.fromCache = false;
    this._runtimeConfigured = false;
    this._loadToken = 0;
  }

  async init(onProgress) {
    if (this.ready) return;
    await this.loadVoice(this.modelUrl, onProgress);
  }

  async loadVoice(modelUrl, onProgress) {
    const fe = window.HindiTTSFrontend;
    const ort = window.ort;
    if (!fe || !ort) {
      throw new Error("Required local bundles (HindiTTSFrontend / onnxruntime-web) failed to load.");
    }

    this.cancel();
    const myLoad = ++this._loadToken;
    this.ready = false;

    if (!this.sonic.mod) {
      onProgress?.(20, "Loading Sonic WASM…");
      await this.sonic.init();
    }
    if (myLoad !== this._loadToken) return false;

    onProgress?.(45, "Fetching local ONNX voice…");
    const { buffer: modelBuf, fromCache } = await fetchModelBufferWithCache(modelUrl);
    if (myLoad !== this._loadToken) return false;

    onProgress?.(75, "Initializing ONNX Runtime Web (WASM)…");
    if (!this._runtimeConfigured) {
      ort.env.wasm.wasmPaths = "/node_modules/onnxruntime-web/dist/";
      ort.env.wasm.numThreads = 1;
      ort.env.wasm.simd = true;
      this._runtimeConfigured = true;
    }

    if (this.session) {
      const oldSession = this.session;
      this.session = null;
      if (typeof oldSession.release === "function") {
        await oldSession.release().catch(() => {});
      }
    }
    if (myLoad !== this._loadToken) return false;

    const nextSession = await ort.InferenceSession.create(modelBuf, {
      executionProviders: ["wasm"],
    });
    if (myLoad !== this._loadToken) {
      if (typeof nextSession.release === "function") {
        await nextSession.release().catch(() => {});
      }
      return false;
    }

    this.session = nextSession;
    this.modelUrl = modelUrl;
    this.modelBytes = modelBuf.byteLength;
    this.fromCache = fromCache;
    this.ready = true;
    onProgress?.(100, "Ready offline");
    return true;
  }

  _ensureAudioContext() {
    if (!this.audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      this.audioCtx = new Ctx({ sampleRate: SAMPLE_RATE });
    }
    if (this.audioCtx.state === "suspended") {
      this.audioCtx.resume().catch(() => {});
    }
    return this.audioCtx;
  }

  async synthesizePhonemes(rawPhonemeIds, rate = 1.0) {
    if (!this.ready || !this.session) {
      throw new Error("Engine not initialized.");
    }
    const fe = window.HindiTTSFrontend;
    const ort = window.ort;
    const pids = prepareInferencePhonemeIds(rawPhonemeIds);
    const { durScales, minDurs, plan } = computeTokenDurationControls(pids, rate, fe.PHONEME_TO_ID);

    const pidBig = BigInt64Array.from(pids, (x) => BigInt(x));
    const noiseFrames = Math.max(pids.length * 45, 400);
    const noise = generateGaussianNoise(noiseFrames * HOP_LENGTH);

    const feeds = {
      phoneme_ids: new ort.Tensor("int64", pidBig, [1, pids.length]),
      dur_scales: new ort.Tensor("float32", durScales, [1, pids.length]),
      min_durs: new ort.Tensor("int64", minDurs, [1, pids.length]),
      pitch_scale: new ort.Tensor("float32", Float32Array.from([plan.pitchScale]), [1]),
      noise: new ort.Tensor("float32", noise, [1, noise.length]),
    };

    const t0 = performance.now();
    const outputs = await this.session.run(feeds);
    const neuralMs = performance.now() - t0;

    let pcm = new Float32Array(outputs.wav.data);
    let sonicMs = 0;
    if (plan.sonicSpeed > 1.001) {
      const ts0 = performance.now();
      pcm = this.sonic.timeStretch(pcm, plan.sonicSpeed, SAMPLE_RATE);
      sonicMs = performance.now() - ts0;
    }

    const totalMs = neuralMs + sonicMs;
    const audioSec = pcm.length / SAMPLE_RATE;
    const rtf = audioSec > 1e-4 ? (totalMs / 1000) / audioSec : 0;

    let sumSq = 0;
    let peak = 0;
    let finite = true;
    for (let i = 0; i < pcm.length; i++) {
      const v = pcm[i];
      if (!Number.isFinite(v)) {
        finite = false;
        break;
      }
      sumSq += v * v;
      const av = Math.abs(v);
      if (av > peak) peak = av;
    }
    const rms = pcm.length > 0 ? Math.sqrt(sumSq / pcm.length) : 0;
    const rmsDbfs = 20 * Math.log10(rms + 1e-8);

    return {
      pcm,
      audioSec,
      neuralMs,
      sonicMs,
      totalMs,
      rtf,
      rms,
      rmsDbfs,
      peak,
      finite,
      plan,
      durations: Array.from(outputs.durations.data, (x) => Number(x)),
    };
  }

  cancel() {
    const t0 = performance.now();
    this.playbackToken += 1;
    for (const src of this.activeSources) {
      try {
        src.onended = null;
        src.stop();
        src.disconnect();
      } catch {
        // Ignore already-stopped nodes
      }
    }
    this.activeSources.clear();
    this.isSpeaking = false;
    return performance.now() - t0;
  }

  /**
   * Stream text chunk-by-chunk: synthesize chunk 0 immediately and start playback
   * while prefetching chunk i+1 in the background. Instant cancel aborts mid-stream.
   */
  async speak(text, { mode = "utterance", rate = 1.0, maxWordsPerChunk = 15, silent = false, onChunksReady, onChunkState, onFirstAudio } = {}) {
    const fe = window.HindiTTSFrontend;
    const trimmed = String(text || "").trim();
    if (!trimmed) return { chunks: [], cancelled: false, ttfaMs: 0 };

    this.cancel();
    const myToken = this.playbackToken;
    this.isSpeaking = true;

    const rawChunks =
      mode === "char"
        ? [{ text: trimmed, ...fe.phonemize(trimmed, "char") }]
        : fe.chunkAndPhonemize(trimmed, maxWordsPerChunk);

    onChunksReady?.(rawChunks);
    if (rawChunks.length === 0) {
      this.isSpeaking = false;
      return { chunks: [], cancelled: false, ttfaMs: 0 };
    }

    const ctx = silent ? null : this._ensureAudioContext();
    const tStart = performance.now();
    let ttfaMs = 0;
    let nextPlayTime = ctx ? ctx.currentTime + 0.015 : 0;
    const results = [];

    // Kick off chunk 0 synthesis immediately
    onChunkState?.(0, "synthesizing");
    let currentPromise = this.synthesizePhonemes(rawChunks[0].phonemeIds, rate);

    for (let i = 0; i < rawChunks.length; i++) {
      const syn = await currentPromise;
      if (myToken !== this.playbackToken) {
        for (let j = i; j < rawChunks.length; j++) onChunkState?.(j, "cancelled");
        return { chunks: results, cancelled: true, ttfaMs };
      }

      results.push({ index: i, text: rawChunks[i].text, ...syn });

      if (i === 0) {
        ttfaMs = performance.now() - tStart;
        onFirstAudio?.({ ttfaMs, firstChunk: syn });
      }

      // Immediately prefetch chunk i+1 while chunk i plays
      let nextPromise = null;
      if (i + 1 < rawChunks.length) {
        onChunkState?.(i + 1, "synthesizing");
        nextPromise = this.synthesizePhonemes(rawChunks[i + 1].phonemeIds, rate);
      }

      if (!silent && ctx && syn.pcm.length > 0) {
        const audioBuf = ctx.createBuffer(1, syn.pcm.length, SAMPLE_RATE);
        audioBuf.copyToChannel(syn.pcm, 0);
        const src = ctx.createBufferSource();
        src.buffer = audioBuf;
        src.connect(ctx.destination);

        const now = ctx.currentTime;
        const startAt = Math.max(now + 0.005, nextPlayTime);
        nextPlayTime = startAt + audioBuf.duration;

        this.activeSources.add(src);
        onChunkState?.(i, "speaking", syn);

        const played = new Promise((resolve) => {
          src.onended = () => {
            this.activeSources.delete(src);
            if (myToken === this.playbackToken) {
              onChunkState?.(i, "done", syn);
            }
            resolve();
          };
        });
        src.start(startAt);

        // Wait until near the end of playback only on the final chunk so prefetching stays pipelined
        if (i === rawChunks.length - 1) {
          await played;
        } else {
          // Ensure next chunk is ready before scheduling it
          currentPromise = nextPromise;
          continue;
        }
      } else {
        onChunkState?.(i, "done", syn);
      }

      currentPromise = nextPromise;
    }

    if (myToken === this.playbackToken) {
      this.isSpeaking = false;
    }
    return { chunks: results, cancelled: myToken !== this.playbackToken, ttfaMs };
  }
}
