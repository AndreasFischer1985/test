const $ = (id) => document.getElementById(id);
const statusEl = $("status"), statusText = $("statusText"), progress = $("progress"), fill = $("progressFill");
const audioEl = $("audio"), goBtn = $("goBtn"), recBtn = $("recBtn"), langEl = $("lang");
const transcriptEl = $("transcript"), wordlistEl = $("wordlist"), statsEl = $("stats"), clipName = $("clipName");

const HINT = "Record, upload a file (or drop one here), or pick an example.";
const EXAMPLES = [
  ["English", "jfk.flac"], ["Spanish", "es.flac"], ["Russian", "ru.flac"],
  ["Arabic", "ar.flac"], ["Hindi", "hi.flac"], ["Japanese", "ja.flac"],
];

let ready = false, job = 0, running = false, rec = null;
let pcm = null, queued = null;                // audio on screen; what to run once the engine is up
let words = [], open = [], tail = [], detected = null;
window.__tinyasr = { log: [] };               // for automated testing

// ------------------------------------------------------------------ status
function setStatus(text, cls = "") { statusText.textContent = text; statusEl.className = "status " + cls; }
function bar(part) { progress.hidden = part === null; if (part !== null) fill.style.width = `${(100 * part).toFixed(1)}%`; }
const langName = (code) => LANGS[code]?.name ?? code;
const packName = (pack) => {
  const mine = detected && LANGS[detected].pack === pack ? detected : langEl.value;
  return LANGS[mine]?.pack === pack ? langName(mine) : langName(PACKS[pack][0][0]);
};
function update() {
  recBtn.disabled = !ready;
  recBtn.classList.toggle("recording", !!rec); recBtn.classList.toggle("primary", !rec);
  goBtn.disabled = !ready || running || !pcm || !!rec;
  langEl.disabled = !!rec;
  const has = words.length > 0 && !rec;
  $("copyBtn").disabled = !has; $("srtBtn").disabled = !has;
}

// ------------------------------------------------------------------ engine
const worker = new Worker("worker.js");
worker.onerror = (e) => { setStatus("Could not start: " + (e.message || "worker error"), "err"); };
worker.onmessage = ({ data: m }) => {
  window.__tinyasr.log.push(m);
  if (m.type === "ready") {
    ready = true; setStatus("Ready", "ready");
    if (queued) { const q = queued; queued = null; q(); }
    return update();
  }
  if (m.type === "error" && m.fatal) return setStatus(m.message, "err");
  if (m.job !== job) return;
  if (m.type === "download") {
    bar(m.total ? m.loaded / m.total : 0);
    setStatus(`Downloading ${packName(m.pack)}, ${(m.loaded / 1e6).toFixed(0)} of ${(m.total / 1e6).toFixed(0)} MB (only the first time)`, "busy");
  } else if (m.type === "downloaded") {
    bar(null); setStatus(rec ? listening() : "Loading…", "busy");
  } else if (m.type === "language") {
    detected = m.lang;
    if (rec) setStatus(listening(), "busy");
  } else if (m.type === "stage") {
    setStatus(m.stage === "detect" ? "Detecting the language…" : "Transcribing…", "busy");
  } else if (m.type === "progress") {
    bar(m.done);
  } else if (m.type === "words") {
    append(m.words);
  } else if (m.type === "reset") {
    clearText();
  } else if (m.type === "events") {
    for (const e of m.events) {
      if (e.type === "commit") { open = []; tail = []; append(e.words); }
      else if (e.type === "replace") { clearText(); append(e.words); }
      else if (e.type === "partial") { open = e.open; tail = e.tail; renderOpen(); }
    }
  } else if (m.type === "done") {
    running = false; bar(null); open = []; tail = []; renderOpen();
    transcriptEl.classList.remove("live");
    setStatus("Ready", "ready");
    if (!words.length) placeholder("No speech found.");
    const parts = [];
    if (m.lang) parts.push(langEl.value === "auto" ? `Detected ${langName(m.lang)} (wrong? pick it above)` : langName(m.lang));
    if (m.ms) parts.push(`${m.seconds.toFixed(1)} s of audio in ${(m.ms / 1000).toFixed(2)} s`);
    statsEl.textContent = parts.join(" · ");
    update();
  } else if (m.type === "error") {
    running = false; bar(null);
    if (rec) closeRecording();
    if (!words.length) placeholder(HINT);
    setStatus(m.message, "err"); update();
  }
};
const listening = () => detected ? `Listening, ${langName(detected)}` : "Listening, detecting the language…";

// -------------------------------------------------------------------- text
const isBreak = (w) => /^\n+$/.test(w.text);
const glue = (prev, w) => (!prev || w.join || isBreak(w) || isBreak(prev) ? "" : " ");
const fmt = (t) => t.toFixed(2);
const openEl = document.createElement("span"), tailEl = document.createElement("span");
tailEl.className = "tail";
const plain = (ws, prev) => { let s = ""; for (const w of ws) { s += glue(prev, w) + w.text; prev = w; } return s; };
function placeholder(text) { transcriptEl.classList.add("empty"); transcriptEl.textContent = text; }
function clearText() {
  words = []; open = []; tail = [];
  transcriptEl.classList.remove("empty"); openEl.textContent = tailEl.textContent = "";
  transcriptEl.replaceChildren(openEl, tailEl); wordlistEl.replaceChildren(); cur = -1;
}
const nearEnd = () => transcriptEl.scrollTop + transcriptEl.clientHeight >= transcriptEl.scrollHeight - 40;
function append(ws) {
  const stick = nearEnd(), text = document.createDocumentFragment(), list = document.createDocumentFragment();
  for (const w of ws) {
    w.text = w.text.replace(/([。！？])\.$/, "$1");
    const gap = glue(words[words.length - 1], w), i = words.push(w) - 1;
    if (isBreak(w)) { text.append(w.text); continue; }
    const s = document.createElement("span");
    s.className = "w"; s.textContent = w.text; s.dataset.i = i; s.title = `${fmt(w.start)} to ${fmt(w.end)} s`;
    text.append(gap, s);
    const d = document.createElement("div"), t = document.createElement("time");
    d.dataset.i = i; t.textContent = `${fmt(w.start)}–${fmt(w.end)}`; d.append(t, w.text); list.append(d);
  }
  transcriptEl.insertBefore(text, openEl); wordlistEl.append(list);
  renderOpen(stick);
}
function renderOpen(stick = nearEnd()) {
  openEl.textContent = plain(open, words[words.length - 1]);
  tailEl.textContent = plain(tail, open[open.length - 1] ?? words[words.length - 1]);
  if (stick) transcriptEl.scrollTop = transcriptEl.scrollHeight;
}
function begin() {
  job++; running = true; detected = langEl.value === "auto" ? null : langEl.value;
  clearText(); statsEl.textContent = ""; bar(null);
}

// Text written without spaces comes as one long "word": split it at punctuation, sharing the time by length.
function pieces(w) {
  if (w.text.length < 24) return [w];
  const parts = w.text.match(/[^、。，！？]+[、。，！？]*|[、。，！？]+/g).flatMap((c) => {
    const n = Math.ceil(c.length / 42), k = Math.ceil(c.length / n);
    return Array.from({ length: n }, (_, i) => c.slice(i * k, (i + 1) * k));
  }), per = (w.end - w.start) / w.text.length;
  let t = w.start;
  return parts.map((text, i) => ({ text, join: i ? true : w.join, start: t, end: (t += per * text.length) }));
}
// Subtitles: a new cue at a pause, a sentence end once it is long enough, or when it gets too long.
function srt() {
  const cues = []; let c = [];
  const flush = () => { if (c.length) cues.push(c); c = []; };
  for (const w of words.flatMap(pieces)) {
    if (isBreak(w)) { flush(); continue; }
    const last = c[c.length - 1];
    if (last && (w.start - last.end > 1 || w.end - c[0].start > 6 || plain([...c, w]).length > (/[\u3040-\u30ff\u4e00-\u9fff]/.test(w.text) ? 42 : 84)
      || (/[.!?。？！।۔]["»”]?$/.test(last.text) && last.end - c[0].start > 1.5))) flush();
    c.push(w);
  }
  flush();
  const ts = (t) => { const ms = Math.round(t * 1000), p = (n, k = 2) => String(n).padStart(k, "0");
    return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)},${p(ms % 1000, 3)}`; };
  return cues.map((q, i) => {
    const s = q[0].start, next = cues[i + 1]?.[0].start ?? Infinity;
    return `${i + 1}\n${ts(s)} --> ${ts(Math.max(s + 0.1, Math.min(next, Math.max(q[q.length - 1].end, s + 0.8))))}\n${plain(q)}\n`;
  }).join("\n");
}

// ------------------------------------------------------------------- files
async function toPcm(buf) {
  const ctx = new OfflineAudioContext(1, 1, 16000);   // decodes straight to 16 kHz
  const d = await ctx.decodeAudioData(buf), n = d.numberOfChannels, out = new Float32Array(d.length);
  for (let c = 0; c < n; c++) { const x = d.getChannelData(c); for (let i = 0; i < x.length; i++) out[i] += x[i] / n; }
  return out;
}
function setPlayer(blob, name) {
  if (audioEl.src) URL.revokeObjectURL(audioEl.src);
  audioEl.src = URL.createObjectURL(blob);
  $("player").hidden = clipName.hidden = false; clipName.textContent = name;
}
let opening = 0;
async function setAudio(blob, name) {
  if (rec) cancelRecording();
  const mine = ++opening;
  queued = null; pcm = null; job++; running = false; worker.postMessage({ type: "cancel", job });
  clearText(); bar(null); statsEl.textContent = ""; setPlayer(blob, name); update();
  placeholder(ready ? "Opening the file…" : "Starting…");
  let x;
  try { x = await toPcm(await blob.arrayBuffer()); }
  catch { if (mine === opening) { $("player").hidden = clipName.hidden = true; placeholder(HINT); setStatus("This file could not be opened as audio.", "err"); } return; }
  if (mine !== opening) return;
  pcm = x; clipName.textContent = `${name} · ${(x.length / 16000).toFixed(1)} s`;
  if (ready) run(); else queued = run;
}
function run() {
  if (!pcm || rec) return;
  begin(); setStatus("Transcribing…", "busy"); update();
  worker.postMessage({ type: "transcribe", job, pcm, lang: langEl.value });
}

// -------------------------------------------------------------- microphone
async function openMic(raw, onChunk) {
  // the model was trained on raw audio, so the browser's own processing is off unless it is needed
  const stream = await navigator.mediaDevices.getUserMedia({ audio: raw ? { echoCancellation: false, noiseSuppression: false, autoGainControl: false } : true });
  const ctx = new AudioContext();
  try {
    await ctx.audioWorklet.addModule("mic.js");
    const node = new AudioWorkletNode(ctx, "mic");
    node.port.onmessage = (e) => onChunk(e.data);
    ctx.createMediaStreamSource(stream).connect(node);
    node.connect(ctx.destination);                     // silent; keeps the node running everywhere
    if (ctx.state === "suspended") await ctx.resume();
  } catch (err) { closeMic({ stream, ctx }); throw err; }
  return { stream, ctx };
}
function closeMic(m) { m?.stream.getTracks().forEach((t) => t.stop()); m?.ctx.close(); }

async function startRecording() {
  if (!navigator.mediaDevices?.getUserMedia) return setStatus("This browser gives the page no microphone.", "err");
  opening++; queued = null; audioEl.pause(); mark(null);
  pcm = null; $("player").hidden = clipName.hidden = true;
  begin();
  const r = rec = { job, chunks: [], mic: null, heard: 0, peak: 0, raw: true, timer: 0 };
  transcriptEl.classList.add("live"); placeholder("Say something…");
  setStatus("Waiting for the microphone…", "busy"); update();
  worker.postMessage({ type: "start", job, lang: langEl.value });
  const onChunk = (x) => {
    if (rec !== r) return;
    for (const v of x) r.peak = Math.max(r.peak, Math.abs(v));
    r.heard += x.length;
    if (r.heard > 32000 && r.peak < 0.001 && !r.warned) {
      // two seconds of silence: some setups only deliver sound with the browser's processing on
      if (r.raw) {
        r.raw = false; r.heard = 0; closeMic(r.mic); r.mic = null;
        openMic(false, onChunk).then((m) => { if (rec === r) r.mic = m; else closeMic(m); }, micError);
      } else { r.warned = true; setStatus("No sound from the microphone. It may be muted.", "err"); }
    }
    r.chunks.push(x); worker.postMessage({ type: "audio", job: r.job, pcm: x });
  };
  const micError = (e) => {
    if (rec !== r) return;
    cancelRecording(); placeholder(HINT);
    setStatus(e.name === "NotAllowedError" ? "Microphone access was blocked." : "Microphone unavailable: " + e.message, "err");
  };
  try {
    const m = await openMic(true, onChunk);
    if (rec !== r) return closeMic(m);
    r.mic = m;
  } catch (e) { return micError(e); }
  if (progress.hidden) setStatus(listening(), "busy");
  const t0 = Date.now(), show = () => { const s = Math.floor((Date.now() - t0) / 1000); $("recLabel").textContent = `Stop ${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
  show(); r.timer = setInterval(show, 250);
}
function closeRecording() {
  const r = rec; rec = null;
  clearInterval(r.timer); closeMic(r.mic); $("recLabel").textContent = "Record";
  return r;
}
function cancelRecording() { closeRecording(); job++; running = false; worker.postMessage({ type: "cancel", job }); bar(null); update(); }
function stopRecording() {
  const r = closeRecording();
  if (progress.hidden) setStatus("Finishing…", "busy");
  worker.postMessage({ type: "stop", job: r.job });
  const x = new Float32Array(r.chunks.reduce((s, c) => s + c.length, 0));
  let k = 0; for (const c of r.chunks) { x.set(c, k); k += c.length; }
  if (x.length) { pcm = x; setPlayer(wav(x), `Recording · ${(x.length / 16000).toFixed(1)} s`); }
  update();
}
function wav(x) {
  const b = new DataView(new ArrayBuffer(44 + 2 * x.length)), s = (o, t) => [...t].forEach((c, i) => b.setUint8(o + i, c.charCodeAt(0)));
  s(0, "RIFF"); b.setUint32(4, 36 + 2 * x.length, true); s(8, "WAVEfmt "); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true);
  b.setUint32(24, 16000, true); b.setUint32(28, 32000, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true); s(36, "data"); b.setUint32(40, 2 * x.length, true);
  for (let i = 0; i < x.length; i++) b.setInt16(44 + 2 * i, Math.max(-1, Math.min(1, x[i])) * 32767, true);
  return new Blob([b], { type: "audio/wav" });
}

// ---------------------------------------------------------------- playback
function seek(e) {
  const el = e.target.closest("[data-i]");
  if (!el || rec || $("player").hidden) return;
  audioEl.currentTime = words[+el.dataset.i].start; audioEl.play();
}
transcriptEl.addEventListener("click", seek); wordlistEl.addEventListener("click", seek);
let cur = -1;
function follow() {
  const t = audioEl.currentTime;
  const i = words.findIndex((w) => !isBreak(w) && w.start <= t && t < Math.max(w.end, w.start + 0.08));
  if (i !== cur) {
    document.querySelectorAll(".cur").forEach((n) => n.classList.remove("cur"));
    if (i >= 0) document.querySelectorAll(`[data-i="${i}"]`).forEach((n) => n.classList.add("cur"));
    cur = i;
  }
  if (!audioEl.paused) requestAnimationFrame(follow);
}
audioEl.addEventListener("play", () => requestAnimationFrame(follow));
audioEl.addEventListener("seeked", follow);

// ---------------------------------------------------------------- controls
langEl.append(new Option("Default (German)", "de"),
              new Option("Detect automatically", "auto"),
  ...Object.values(LANGS).sort((a, b) => a.name.localeCompare(b.name)).map((l) => new Option(l.own ? `${l.name} · ${l.own}` : l.name, l.code)));
langEl.addEventListener("change", () => { if (pcm && ready && !rec) run(); });
recBtn.addEventListener("click", () => rec ? stopRecording() : startRecording());
goBtn.addEventListener("click", run);
$("file").addEventListener("change", (e) => { const f = e.target.files[0]; if (f) { mark(null); setAudio(f, f.name); } e.target.value = ""; });
const mark = (b) => document.querySelectorAll("#examples .chip").forEach((x) => x.classList.toggle("on", x === b));
for (const [label, file] of EXAMPLES) {
  const b = document.createElement("button");
  b.className = "chip"; b.textContent = label;
  b.addEventListener("click", async () => {
    mark(b); langEl.value = "auto";
    try { const r = await fetch("examples/" + file); if (!r.ok) throw 0; const blob = await r.blob(); if (b.classList.contains("on")) setAudio(blob, label); }
    catch { setStatus("The example could not be loaded.", "err"); }
  });
  $("examples").append(b);
}
let depth = 0;
addEventListener("dragenter", (e) => { e.preventDefault(); depth++; document.body.classList.add("drag"); });
addEventListener("dragleave", () => { if (--depth <= 0) { depth = 0; document.body.classList.remove("drag"); } });
addEventListener("dragover", (e) => e.preventDefault());
addEventListener("drop", (e) => {
  e.preventDefault(); depth = 0; document.body.classList.remove("drag");
  const f = e.dataTransfer.files[0]; if (f) { mark(null); setAudio(f, f.name); }
});
document.querySelectorAll("#views button").forEach((b) => b.addEventListener("click", () => {
  document.querySelectorAll("#views button").forEach((x) => x.classList.toggle("on", x === b));
  transcriptEl.hidden = b.dataset.view !== "text"; wordlistEl.hidden = b.dataset.view !== "words";
}));
$("copyBtn").addEventListener("click", async (e) => {
  const b = e.currentTarget;
  try { await navigator.clipboard.writeText(plain(words)); b.textContent = "Copied"; } catch { b.textContent = "Copy failed"; }
  setTimeout(() => (b.textContent = "Copy"), 1200);
});
$("srtBtn").addEventListener("click", () => {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([srt()], { type: "application/x-subrip" })); a.download = "transcript.srt"; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});

placeholder(HINT); update();
worker.postMessage({ type: "init", threads: Math.min(4, navigator.hardwareConcurrency || 1) });
