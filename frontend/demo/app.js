import { computeSpeedPlan, HindiTTSEngine } from "/demo/tts_engine.js";

const els = {
  badge: document.getElementById("engine-badge"),
  modelMeta: document.getElementById("model-meta"),
  progress: document.getElementById("load-progress"),
  errorBanner: document.getElementById("error-banner"),
  liveStatus: document.getElementById("live-status"),
  input: document.getElementById("tts-input"),
  speakBtn: document.getElementById("speak-btn"),
  cancelBtn: document.getElementById("cancel-btn"),
  statusText: document.getElementById("status-text"),
  metricTtfa: document.getElementById("metric-ttfa"),
  metricRtf: document.getElementById("metric-rtf"),
  metricPipeline: document.getElementById("metric-pipeline"),
  metricCancel: document.getElementById("metric-cancel"),
  chunkList: document.getElementById("chunk-list"),
  chunkSummary: document.getElementById("chunk-summary"),
  charPad: document.getElementById("char-pad"),
  liveEchoToggle: document.getElementById("live-echo-toggle"),
  speedSlider: document.getElementById("speed-slider"),
  speedReadout: document.getElementById("speed-readout"),
  ratePresets: document.querySelectorAll(".rate-presets .chip"),
  planNeural: document.getElementById("plan-neural"),
  planSonic: document.getElementById("plan-sonic"),
  planPitch: document.getElementById("plan-pitch"),
  charModeSwitch: document.getElementById("char-mode-switch"),
  presetList: document.getElementById("preset-list"),
  inspNorm: document.getElementById("insp-norm"),
  inspPhones: document.getElementById("insp-phones"),
};

const engine = new HindiTTSEngine("/demo/models/hindi_tts.onnx?v=50k");
let chunkElements = [];

function announce(msg) {
  els.statusText.textContent = msg;
  els.liveStatus.textContent = msg;
}

function showError(msg) {
  els.errorBanner.textContent = msg;
  els.errorBanner.hidden = false;
  els.badge.textContent = "Error";
  els.badge.className = "badge badge-error";
}

function currentMode() {
  return els.charModeSwitch.checked ? "char" : "utterance";
}

function currentRate() {
  return Number(els.speedSlider.value) || 1.0;
}

function syncSpeedUI() {
  const slider = els.speedSlider;
  const rate = currentRate();
  const plan = computeSpeedPlan(rate);
  const usingSonic = plan.sonicSpeed > 1.001;

  slider.style.setProperty("--attr-min", slider.min || "0.75");
  slider.style.setProperty("--attr-max", slider.max || "3.00");
  slider.style.setProperty("--control-value", slider.value);
  slider.classList.toggle("is-sonic", usingSonic);

  const label = `${rate.toFixed(2)}×`;
  els.speedReadout.textContent = label;
  els.speedReadout.classList.toggle("is-sonic", usingSonic);

  const ariaText = usingSonic
    ? `${label} speed, neural ${plan.neuralSpeed.toFixed(2)} times plus Sonic WASM ${plan.sonicSpeed.toFixed(2)} times`
    : `${label} speed, neural duration scaling only`;
  slider.setAttribute("aria-valuetext", ariaText);

  els.planNeural.textContent = `${plan.neuralSpeed.toFixed(2)}×`;
  els.planSonic.textContent = usingSonic ? `Active (${plan.sonicSpeed.toFixed(2)}×)` : "Off (1.00×)";
  els.planPitch.textContent =
    plan.pitchScale < 0.999 ? `${plan.pitchScale.toFixed(2)} (flattened)` : "1.00 (natural)";
  els.metricPipeline.textContent = usingSonic
    ? `Neural ${plan.neuralSpeed.toFixed(1)}× + Sonic ${plan.sonicSpeed.toFixed(2)}×`
    : `Neural ${plan.neuralSpeed.toFixed(2)}×`;

  for (const chip of els.ratePresets) {
    const target = Number(chip.dataset.rate);
    chip.setAttribute("aria-pressed", String(Math.abs(target - rate) < 0.01));
  }
}

function updateInspector() {
  const fe = window.HindiTTSFrontend;
  if (!fe) return;
  const text = els.input.value.trim();
  if (!text) {
    els.inspNorm.textContent = "—";
    els.inspPhones.textContent = "—";
    return;
  }
  const mode = currentMode();
  const res = fe.phonemize(text, mode);
  els.inspNorm.textContent = res.normalizedText || "—";
  els.inspPhones.textContent = res.phonemes.join(" ");
}

function renderChunkQueue(chunks) {
  els.chunkList.innerHTML = "";
  chunkElements = chunks.map((ch, idx) => {
    const li = document.createElement("li");
    li.className = "chunk-item";
    li.dataset.state = "queued";

    const txt = document.createElement("span");
    txt.lang = "hi";
    txt.textContent = `${idx + 1}. ${ch.text}`;

    const meta = document.createElement("span");
    meta.className = "chunk-meta";
    meta.textContent = "queued";

    li.append(txt, meta);
    els.chunkList.append(li);
    return { li, meta };
  });
  els.chunkSummary.textContent = `${chunks.length} ${chunks.length === 1 ? "chunk" : "chunks"} ready`;
}

function setChunkState(idx, state, syn) {
  const entry = chunkElements[idx];
  if (!entry) return;
  entry.li.dataset.state = state;
  if (syn) {
    const sonicTag = syn.sonicMs > 0 ? ` + Sonic ${syn.sonicMs.toFixed(0)} ms` : "";
    const levelTag = syn.finite ? ` · ${syn.rmsDbfs.toFixed(1)} dBFS` : " · NaN";
    entry.meta.textContent = `${state} · ${syn.totalMs.toFixed(0)} ms (${syn.audioSec.toFixed(2)}s, RTF ${syn.rtf.toFixed(3)}${sonicTag}${levelTag})`;
  } else {
    entry.meta.textContent = state;
  }
}

async function handleSpeak(overrideText, overrideMode, opts = {}) {
  if (!engine.ready) return null;
  const text = overrideText !== undefined ? overrideText : els.input.value;
  const mode = overrideMode !== undefined ? overrideMode : currentMode();
  const rate = opts.rate !== undefined ? opts.rate : currentRate();

  updateInspector();
  announce(`Speaking in ${mode} mode at ${rate.toFixed(2)}×…`);

  try {
    const res = await engine.speak(text, {
      mode,
      rate,
      silent: Boolean(opts.silent),
      onChunksReady: (chunks) => renderChunkQueue(chunks),
      onChunkState: (idx, state, syn) => setChunkState(idx, state, syn),
      onFirstAudio: ({ ttfaMs, firstChunk }) => {
        els.metricTtfa.textContent = `${ttfaMs.toFixed(0)} ms`;
        els.metricRtf.textContent = `${firstChunk.rtf.toFixed(3)} (${(1 / Math.max(1e-4, firstChunk.rtf)).toFixed(1)}× RT)`;
      },
    });
    if (!res.cancelled && res.chunks.length > 0) {
      const meanRtf =
        res.chunks.reduce((acc, c) => acc + c.rtf, 0) / res.chunks.length;
      els.metricRtf.textContent = `${meanRtf.toFixed(3)} (${(1 / Math.max(1e-4, meanRtf)).toFixed(1)}× RT)`;
      announce(`Finished ${res.chunks.length} ${res.chunks.length === 1 ? "chunk" : "chunks"}.`);
    }
    return res;
  } catch (err) {
    showError(err?.message || String(err));
    return null;
  }
}

function handleCancel() {
  const ms = engine.cancel();
  for (const entry of chunkElements) {
    const st = entry.li.dataset.state;
    if (st === "queued" || st === "synthesizing" || st === "speaking") {
      entry.li.dataset.state = "cancelled";
      entry.meta.textContent = "cancelled";
    }
  }
  els.metricCancel.textContent = `${ms.toFixed(1)} ms`;
  announce("Speech cancelled.");
  return ms;
}

// Event bindings
els.speakBtn.addEventListener("click", () => handleSpeak());
els.cancelBtn.addEventListener("click", () => handleCancel());

els.speedSlider.addEventListener("input", syncSpeedUI);
for (const chip of els.ratePresets) {
  chip.addEventListener("click", () => {
    els.speedSlider.value = chip.dataset.rate;
    syncSpeedUI();
  });
}

els.charModeSwitch.addEventListener("change", updateInspector);
els.input.addEventListener("input", updateInspector);

// Optional live character echo while typing
els.input.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
    e.preventDefault();
    handleSpeak();
    return;
  }
  if (els.liveEchoToggle.checked && engine.ready && e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
    handleSpeak(e.key, "char");
  }
});

// Global Escape instant cancel
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    handleCancel();
  }
});

// Character-echo pad buttons
els.charPad.addEventListener("click", (e) => {
  const btn = e.target.closest("button[data-char]");
  if (!btn || !engine.ready) return;
  const ch = btn.dataset.char;
  handleSpeak(ch, "char");
});

// Diagnostic presets
els.presetList.addEventListener("click", (e) => {
  const btn = e.target.closest("button[data-text]");
  if (!btn) return;
  els.input.value = btn.dataset.text;
  els.charModeSwitch.checked = btn.dataset.mode === "char";
  updateInspector();
  if (engine.ready) {
    handleSpeak();
  }
});

// Progressive switch fallback for browsers without native <input type="checkbox" switch>
if (!("switch" in HTMLInputElement.prototype)) {
  for (const sw of document.querySelectorAll('input[type="checkbox"][switch]')) {
    sw.setAttribute("role", "switch");
    sw.classList.add("switch-fallback");
  }
}

// Initialize UI + Engine
syncSpeedUI();
updateInspector();

const initPromise = engine
  .init((pct, label) => {
    els.progress.value = pct;
    els.statusText.textContent = label;
  })
  .then(() => {
    els.progress.hidden = true;
    els.badge.textContent = "Ready offline";
    els.badge.className = "badge badge-ready";
    const mb = (engine.modelBytes / (1024 * 1024)).toFixed(1);
    els.modelMeta.textContent = `24 kHz mono · ${mb} MB ONNX (50k clean) + Sonic WASM`;
    els.speakBtn.disabled = false;
    announce("Offline Hindi voice ready.");
  })
  .catch((err) => {
    els.progress.hidden = true;
    showError(err?.message || String(err));
  });

// Diagnostic test handle for automated browser verification
window.__HINDI_TTS_DEMO__ = {
  readyPromise: initPromise,
  engine,
  speak: handleSpeak,
  cancel: handleCancel,
  setRate: (r) => {
    els.speedSlider.value = Number(r).toFixed(2);
    syncSpeedUI();
  },
  setMode: (m) => {
    els.charModeSwitch.checked = m === "char";
    updateInspector();
  },
};
