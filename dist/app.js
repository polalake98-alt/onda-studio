import {initializeAppearance, waveformColors} from "./appearance.js";
import {createPauseEditor} from "./pauses.js";
import {builtins, effects, withGate} from "./settings.js";
import {SignalAnalysis} from "./signal-analysis.js";
import {createTrackView} from "./tracks.js";

const $ = id => document.getElementById(id);
const icon = name => '<svg aria-hidden="true"><use href="#' + name + '"/></svg>';
const clean = value => String(value).replace(/[&<>"']/g, char => ({
  "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"
})[char]);
const pause = $("pause");
const monitor = $("monitor");
const device = $("device");
const signal = $("signal");
const volume = $("volume");
const record = $("record");
const testInput = $("test-input");
let testing = false;
const status = $("status");
let userPresets = [];
try {
  userPresets = JSON.parse(localStorage.getItem("onda.presets") || "[]");
} catch {}
let settings = structuredClone(builtins[0].settings);
let selectedPreset = "natural";
let engine;
let state = "idle";
let starting = false;
let chunks = [];
let length = 0;
let elapsed = 0;
let startedAt = 0;
let startedDate;
let wave = [];
let peak = 0;
let filteredPeak = 0;
let rms = 0;
let filteredRms = 0;
let inputClippedSamples = 0;
let signalAnalysis;
let nextAnalysisPaint = 0;
let maxPeak = 0;
let gate = null;
let lastMeter = 0;
let displayedPeak = -60;
let displayedFiltered = -60;
let meterFrame = 0;
let filteredClipUntil = 0;
let clipUntil = 0;
let noticeTimer;
let review;
let reviewURL;
let reviewVersion = 0;
let reviewTimer;
let memoryTakes = new Map();
const opened = {studio:new Set(), review:new Set()};
const dateFormat = new Intl.DateTimeFormat("pt-BR", {dateStyle:"medium", timeStyle:"short"});
const numberFormat = new Intl.NumberFormat("pt-BR");
const decimalNumber = new Intl.NumberFormat("pt-BR", {minimumFractionDigits:1, maximumFractionDigits:1});

function notify(message, persistent = false) {
  const node = $("message");
  node.textContent = message;
  node.hidden = false;
  clearTimeout(noticeTimer);
  if (!persistent) noticeTimer = setTimeout(() => node.hidden = true, 4500);
}

function renderPresets() {
  $("presets").innerHTML = [...builtins, ...userPresets].map(item =>
    '<option value="' + clean(item.id) + '">' + clean(item.name) + '</option>'
  ).join("") + '<option value="custom">Configuração personalizada</option>';
  $("presets").value = selectedPreset;
  updatePresetSummary();
}

function updatePresetSummary() {
  const preset = builtins.find(item => item.id === selectedPreset) || userPresets.find(item => item.id === selectedPreset);
  const active = settings.filter(filter => filter.enabled).length;
  $("studio-preset-name").textContent = preset?.name || "Configuração personalizada";
  $("studio-filter-count").textContent = active === 1 ? "1 filtro ativo" : active + " filtros ativos";
}

function updateStudio() {
  selectedPreset = "custom";
  $("presets").value = selectedPreset;
  updatePresetSummary();
  engine?.node.port.postMessage({type:"settings", settings});
}

const unitValue = (value, unit) => value + (unit === "%" || unit === ":1" ? "" : " ") + unit;

function renderEffects(container, chain, panel, onChange) {
  container.innerHTML = chain.map(({id, enabled, values}, index) => {
    const meta = effects[id];
    const key = panel + "-" + id;
    const expanded = opened[panel].has(id);
    const finalNoise = id === "noise" && panel === "review";
    const voiceNoise = finalNoise && values.method === "rnnoise";
    const rainNoise = finalNoise && values.method === "rain";
    const algorithm = finalNoise ? '<label>Método<select data-noise-method><option value="spectral"' +
      (!voiceNoise && !rainNoise ? ' selected' : '') + '>Redução de ruído contínuo</option><option value="rnnoise"' +
      (voiceNoise ? ' selected' : '') + '>RNNoise · voz</option><option value="rain"' +
      (rainNoise ? ' selected' : '') + '>Chuva · redução reforçada</option></select></label>' : '';
    const parameters = voiceNoise || rainNoise ? [[rainNoise ? "rainAmount" : "rnAmount","Intensidade",0,100,1,"%"]] : meta.params;
    const fields = parameters.map(([param,label,min,max,step,unit]) => {
      const input = key + "-" + param;
      const value = values[param] ?? (param === "rainAmount" ? 90 : 85);
      return '<div class="param"><label for="' + input + '">' + label + '</label><input id="' + input +
        '" data-param="' + param + '" type="range" min="' + min + '" max="' + max + '" step="' + step +
        '" value="' + value + '" aria-valuetext="' + unitValue(value,unit) + '"><output for="' +
        input + '">' + unitValue(value,unit) + '</output></div>';
    }).join("");
    return '<article class="effect" data-index="' + index + '"><div class="effect-head">' +
      '<button type="button" class="effect-open" aria-label="Ajustes de ' + meta.name +
      '" aria-expanded="' + expanded + '" aria-controls="' + key + '"><span class="effect-icon">' +
      icon(meta.icon) + '</span><span class="effect-title">' + meta.name + '<small>' + meta.summary +
      '</small></span><span class="effect-chevron">' + icon("chevron") + '</span></button>' +
      '<input type="checkbox" class="toggle" aria-label="Ativar ' + meta.name + '"' +
      (enabled ? ' checked' : '') + '></div><div class="params" id="' + key + '"' +
      (expanded ? '' : ' hidden') + '>' + algorithm + fields +
      '<div class="reorder"><button class="button secondary" data-move="-1"' + (!index ? ' disabled' : '') +
      '>Mover para cima</button><button class="button secondary" data-move="1"' +
      (index === chain.length - 1 ? ' disabled' : '') + '>Mover para baixo</button></div></div></article>';
  }).join("");

  for (const row of container.children) {
    const index = Number(row.dataset.index);
    const item = chain[index];
    const toggle = row.querySelector(".toggle");
    const disclosure = row.querySelector(".effect-open");
    const method = row.querySelector("[data-noise-method]");
    if (method) method.onchange = () => {
      item.values.method = method.value;
      if (method.value !== "spectral") {
        item.enabled = true;
        if (method.value === "rain") item.values.rainAmount ??= 90;
        else item.values.rnAmount ??= 85;
      }
      renderEffects(container,chain,panel,onChange);
      container.children[index].querySelector("[data-noise-method]").focus();
      onChange();
    };
    toggle.onchange = () => {
      item.enabled = toggle.checked;
      onChange();
    };
    disclosure.onclick = () => {
      const isOpen = disclosure.getAttribute("aria-expanded") === "true";
      if (isOpen) opened[panel].delete(item.id);
      else opened[panel].add(item.id);
      disclosure.setAttribute("aria-expanded", String(!isOpen));
      row.querySelector(".params").hidden = isOpen;
    };
    for (const input of row.querySelectorAll("[data-param]")) {
      input.oninput = () => {
        const param = input.dataset.param;
        const value = Number(input.value);
        const definition = effects[item.id].params.find(entry => entry[0] === param);
        item.values[param] = value;
        const formatted = unitValue(value, definition?.[5] ?? "%");
        input.nextElementSibling.textContent = formatted;
        input.setAttribute("aria-valuetext", formatted);
        onChange();
      };
    }
    for (const button of row.querySelectorAll("[data-move]")) {
      button.onclick = () => {
        const target = index + Number(button.dataset.move);
        [chain[index], chain[target]] = [chain[target], chain[index]];
        renderEffects(container, chain, panel, onChange);
        container.children[target].querySelector(".effect-open").focus();
        onChange();
      };
    }
  }
}

function askName(title, value = "") {
  const dialog = $("name-dialog");
  $("dialog-title").textContent = title;
  $("entry-name").value = value;
  dialog.returnValue = "cancel";
  dialog.showModal();
  $("entry-name").select();
  return new Promise(resolve => dialog.addEventListener("close", () => {
    resolve(dialog.returnValue === "save" ? $("entry-name").value.trim() : "");
  }, {once:true}));
}

$("save-preset").onclick = async () => {
  const name = await askName("Salvar preset");
  if (!name) return;
  const preset = {id:crypto.randomUUID(), name, settings:structuredClone(settings)};
  try {
    localStorage.setItem("onda.presets", JSON.stringify([...userPresets,preset]));
  } catch {
    notify("O navegador não conseguiu salvar o preset.");
    return;
  }
  userPresets.push(preset);
  selectedPreset = preset.id;
  renderPresets();
  notify("Preset salvo.");
};

$("presets").onchange = () => {
  const next = [...builtins,...userPresets].find(item => item.id === $("presets").value);
  if (!next) {
    $("presets").value = selectedPreset;
    return;
  }
  selectedPreset = next.id;
  settings = withGate(next.settings);
  renderEffects($("filters"), settings, "studio", updateStudio);
  updatePresetSummary();
  engine?.node.port.postMessage({type:"settings", settings});
};

function openDB() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("onda-studio", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("takes", {keyPath:"id"});
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
const database = openDB().catch(() => null);

async function query(mode, method, arg) {
  const db = await database;
  if (!db) throw new Error("Biblioteca indisponível");
  return new Promise((resolve, reject) => {
    const tx = db.transaction("takes", mode);
    const store = tx.objectStore("takes");
    const request = arg === undefined ? store[method]() : store[method](arg);
    tx.oncomplete = () => resolve(request.result);
    tx.onabort = tx.onerror = () => reject(tx.error || request.error);
  });
}

function describeTake({id,name,date,rate,samples}) {
  if (rate > 0 && samples?.length) return {id,name,date,rate,duration:samples.length / rate};
}

async function listTakeEntries() {
  const entries = Array.from(memoryTakes.values(),describeTake).filter(Boolean);

  const db = await database;
  if (db) await new Promise((resolve,reject) => {
    const tx = db.transaction("takes","readonly");
    // Keep only metadata from this pass. Load PCM when a recording is opened.
    const request = tx.objectStore("takes").openCursor();
    request.onsuccess = () => {
      const cursor = request.result;
      if (cursor) {
        const entry = describeTake(cursor.value);
        if (entry) entries.push(entry);
        cursor.continue();
      }
    };
    tx.oncomplete = resolve;
    tx.onabort = tx.onerror = () => reject(tx.error || request.error);
  });
  return entries.sort((a,b) => b.date-a.date);
}

const loadTake = id => memoryTakes.get(id) || query("readonly","get",id);

async function renameTake(id, name) {
  const temporary = memoryTakes.get(id);
  if (temporary) {
    temporary.name = name;
    return;
  }
  const db = await database;
  if (!db) throw new Error("Biblioteca indisponível");
  await new Promise((resolve,reject) => {
    const tx = db.transaction("takes","readwrite");
    const store = tx.objectStore("takes");
    const request = store.get(id);
    request.onsuccess = () => {
      if (request.result) store.put({...request.result,name});
      else tx.abort();
    };
    tx.oncomplete = resolve;
    tx.onabort = tx.onerror = () => reject(tx.error || request.error || new Error("Gravação indisponível"));
  });
}

async function refreshDevices() {
  if (!navigator.mediaDevices?.enumerateDevices) return;
  const selected = device.value;
  const inputs = (await navigator.mediaDevices.enumerateDevices()).filter(input => input.kind === "audioinput");
  device.replaceChildren(new Option("Microfone padrão",""));
  for (const input of inputs) {
    if (input.deviceId && input.deviceId !== "default" && input.deviceId !== "communications") {
      device.add(new Option(input.label || "Microfone " + device.length, input.deviceId));
    }
  }
  if ([...device.options].some(option => option.value === selected)) device.value = selected;
}

function stopEngine() {
  if (!engine) return;
  engine.stream.getTracks().forEach(track => track.stop());
  engine.context.close().catch(() => {});
  engine = undefined;
  wave = [];
  peak = filteredPeak = rms = filteredRms = maxPeak = inputClippedSamples = 0;
  signalAnalysis = undefined;
  nextAnalysisPaint = 0;
  clipUntil = filteredClipUntil = lastMeter = 0;
  displayedPeak = displayedFiltered = -60;
  gate = null;
}

function audioError(error) {
  if (error.name === "NotAllowedError" || error.name === "SecurityError") {
    return "Permita o acesso ao microfone nas configurações deste site.";
  }
  if (error.name === "NotFoundError" || error.name === "OverconstrainedError") return "Microfone indisponível. Verifique a conexão e a entrada selecionada.";
  if (error.name === "NotReadableError") return "O microfone está inacessível. Verifique se outro aplicativo está usando a entrada.";
  return "Não foi possível abrir o microfone neste navegador. Abra o estúdio em uma página HTTPS compatível com Web Audio.";
}

async function ensureEngine() {
  if (engine) {
    await engine.context.resume();
    return;
  }
  const context = new AudioContext({latencyHint:"interactive"});
  let stream;
  try {
    await context.resume();
    if (!context.audioWorklet || !navigator.mediaDevices?.getUserMedia) throw new Error("Web Audio");
    const audio = {channelCount:1, echoCancellation:false, noiseSuppression:false, autoGainControl:false};
    if (device.value) audio.deviceId = {exact:device.value};
    stream = await navigator.mediaDevices.getUserMedia({audio});
    await context.audioWorklet.addModule("./capture.js");
    const source = context.createMediaStreamSource(stream);
    const node = new AudioWorkletNode(context, "studio-capture", {
      channelCount:1, channelCountMode:"explicit", outputChannelCount:[1],
      processorOptions:{settings}
    });
    const gain = context.createGain();
    gain.gain.value = 0;
    source.connect(node).connect(gain).connect(context.destination);
    engine = {context, stream, node, gain, source};
    signalAnalysis = new SignalAnalysis(context.sampleRate);
    node.port.onmessage = ({data}) => {
      if (engine?.node !== node) return;
      if (data.type === "meter") {
        wave = [...wave.slice(-336), ...data.wave];
        peak = data.peak;
        filteredPeak = data.filteredPeak;
        rms = data.rms;
        filteredRms = data.filteredRms;
        inputClippedSamples += data.inputClips;
        signalAnalysis.push(rms);
        gate = data.gate;
        maxPeak = Math.max(maxPeak, peak);
        lastMeter = performance.now();
        if (peak >= .99) clipUntil = lastMeter + 1200;
        if (filteredPeak >= 1) filteredClipUntil = lastMeter + 1200;
      }
      if (data.type === "samples") {
        chunks.push(data.samples);
        length += data.samples.length;
      }
      if (data.type === "finished") finishTake(context.sampleRate);
    };
    node.onprocessorerror = () => inputLost("O processamento do microfone foi interrompido.");
    stream.getAudioTracks()[0].addEventListener("ended", () => {
      if (engine?.node === node) inputLost("O microfone foi desconectado.");
    });
    refreshDevices().catch(() => {});
    applyMonitor();
  } catch (error) {
    stream?.getTracks().forEach(track => track.stop());
    context.close().catch(() => {});
    throw error;
  }
}

function inputLost(message) {
  const rate = engine?.context.sampleRate;
  monitor.checked = false;
  testing = false;
  stopEngine();
  if (rate && state !== "idle" && state !== "saving") {
    finishTake(rate);
    notify(message + " Os trechos recebidos até a interrupção estão sendo salvos.", true);
  } else {
    syncControls();
    notify(message);
  }
}

function applyMonitor() {
  $("volume-value").value = volume.value + "%";
  if (!engine) return;
  const {node, gain, context} = engine;
  node.port.postMessage({type:"signal", signal:signal.value});
  gain.gain.setTargetAtTime(monitor.checked ? Number(volume.value) / 100 : 0, context.currentTime, .012);
}

function syncControls() {
  const active = state === "recording" || state === "paused";
  status.dataset.state = state === "idle" && engine ? "live" : state;
  status.lastElementChild.textContent = ({
    live:monitor.checked ? "Monitorando" : "Entrada ativa", recording:"Gravando", paused:"Em pausa", saving:"Salvando", idle:"Pronto para gravar"
  })[status.dataset.state];
  record.innerHTML = '<i class="record-dot' + (active ? ' stop' : '') + '"></i>' + (active ? "Finalizar gravação" : "Iniciar gravação");
  record.disabled = starting || state === "saving";
  monitor.disabled = starting;
  testInput.disabled = starting || state !== "idle";
  testInput.textContent = testing ? "Desativar teste" : "Testar entrada";
  testInput.setAttribute("aria-pressed", String(testing));
  device.disabled = starting || state !== "idle";
  pause.hidden = !active;
  pause.textContent = state === "paused" ? "Retomar" : "Pausar";
  $("format").textContent = engine ? "WAV · 24 bits · " + (engine.context.sampleRate / 1000) + " kHz" : "WAV · PCM 24 bits";
}

monitor.onchange = async () => {
  if (!monitor.checked) {
    applyMonitor();
    if (state === "idle" && !testing) stopEngine();
    syncControls();
    return;
  }
  starting = true;
  syncControls();
  try {
    await ensureEngine();
    applyMonitor();
  } catch (error) {
    monitor.checked = false;
    notify(audioError(error), true);
  } finally {
    starting = false;
    syncControls();
  }
};
signal.onchange = applyMonitor;
volume.oninput = applyMonitor;

async function activateTestInput() {
  starting = true;
  syncControls();
  try {
    await ensureEngine();
  } catch (error) {
    testing = false;
    monitor.checked = false;
    notify(audioError(error), true);
  } finally {
    starting = false;
    syncControls();
  }
}

testInput.onclick = async () => {
  testing = !testing;
  if (testing) await activateTestInput();
  else {
    if (!monitor.checked) stopEngine();
    syncControls();
  }
};

device.onchange = async () => {
  if (!engine || state !== "idle") return;
  stopEngine();
  await activateTestInput();
};
navigator.mediaDevices?.addEventListener("devicechange", () => refreshDevices().catch(() => {}));

function beginSegment() {
  startedAt = performance.now();
  state = "recording";
  engine.node.port.postMessage({type:"start"});
}
function endSegment() {
  if (state === "recording") elapsed += performance.now() - startedAt;
}

record.onclick = async () => {
  if (starting || state === "saving") return;
  if (state !== "idle") {
    endSegment();
    state = "saving";
    syncControls();
    engine.node.port.postMessage({type:"stop"});
    return;
  }
  starting = true;
  syncControls();
  try {
    await ensureEngine();
    chunks = [];
    length = 0;
    elapsed = 0;
    startedDate = Date.now();
    maxPeak = inputClippedSamples = 0;
    signalAnalysis.reset();
    nextAnalysisPaint = lastMeter = 0;
    clipUntil = filteredClipUntil = 0;
    beginSegment();
  } catch (error) {
    notify(audioError(error), true);
  } finally {
    starting = false;
    syncControls();
  }
};

pause.onclick = () => {
  if (state === "paused") beginSegment();
  else if (state === "recording") {
    endSegment();
    state = "paused";
    engine.node.port.postMessage({type:"pause"});
  }
  syncControls();
};

async function finishTake(rate) {
  state = "saving";
  if (!monitor.checked && !testing) stopEngine();
  syncControls();
  const samples = new Float32Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    samples.set(chunk, offset);
    offset += chunk.length;
  }
  chunks = [];
  elapsed = samples.length * 1000 / rate;
  const take = {
    id:crypto.randomUUID(), name:"Gravação de " + dateFormat.format(startedDate),
    date:startedDate, rate, samples, settings:structuredClone(settings)
  };
  if (samples.length) {
    try {
      await query("readwrite","put",take);
      notify("Gravação salva na biblioteca.");
    } catch {
      memoryTakes.set(take.id, take);
      notify("O navegador não salvou a gravação. Exporte pela biblioteca antes de fechar a página.", true);
    }
    if (location.hash === "#biblioteca") renderLibrary();
    else if (tracksAreOpen()) trackView.open();
  } else notify("Nenhum áudio foi capturado.");
  state = "idle";
  syncControls();
}

const canvas = $("waveform");
const painter = canvas.getContext("2d");
const timer = $("timer");
const milliseconds = value => {
  const seconds = Math.max(0, value / 1000);
  const whole = n => String(n).padStart(2,"0");
  return (seconds >= 3600 ? whole(Math.floor(seconds / 3600)) + ":" : "") +
    whole(Math.floor(seconds / 60) % 60) + ":" + whole(Math.floor(seconds) % 60) + "." + Math.floor(seconds * 10) % 10;
};

const toDb = value => value > 0 ? 20 * Math.log10(value) : -Infinity;
const dbText = db => db > -90 ? db.toFixed(1).replace(".",",") + " dBFS" : "−∞ dBFS";

function analysisDb(value, unit) {
  if (value === -Infinity) return "−∞ " + unit;
  if (!Number.isFinite(value)) return "—";
  return (value < 0 ? "−" : "") + decimalNumber.format(Math.abs(value)) + " " + unit;
}

function updateAnalysis(fresh) {
  const active = Boolean(engine && lastMeter > 0 && fresh);
  const {floor, snr} = active ? signalAnalysis.estimate() : {};
  const post = active ? toDb(filteredRms) : undefined;
  const delta = active && rms > 0 ? post - toDb(rms) : undefined;
  const headroom = active && maxPeak > 0 ? Math.max(0, -toDb(maxPeak)) : undefined;
  const statusText = active ? "Ao vivo" : "Microfone inativo";
  const hint = !active ? "Teste a entrada ou ative o microfone para ver as leituras." :
    floor === undefined ? "Deixe um trecho em silêncio para estimar o piso de ruído." :
    snr === undefined ? "Fale depois de um trecho quieto para estimar a relação sinal/ruído." :
    "Piso de ruído e relação sinal/ruído estimados nos últimos 8 s de entrada.";

  const readings = {
    "analysis-status":statusText,
    "analysis-hint":hint,
    "noise-floor":analysisDb(floor,"dBFS"),
    "signal-to-noise":analysisDb(snr,"dB"),
    "post-rms":analysisDb(post,"dBFS"),
    "peak-headroom":analysisDb(headroom,"dB"),
    "input-clips":active ? numberFormat.format(inputClippedSamples) : "—",
    "rms-delta":(delta > 0 ? "+" : "") + analysisDb(delta,"dB")
  };
  for (const [id,text] of Object.entries(readings)) {
    const node = $(id);
    if (node.textContent !== text) node.textContent = text;
  }
  $("analysis-status").dataset.live = String(active);
  $("peak-headroom").dataset.warning = String(active && maxPeak >= .999);
  $("input-clips").dataset.warning = String(active && inputClippedSamples > 0);
}

function updateMeter(id, valueId, target, displayed, clipping) {
  const meter = $(id);
  const value = $(valueId);
  meter.style.setProperty("--level", Math.min(100, Math.max(0, (displayed + 60) / .6)) + "%");
  meter.classList.toggle("clip", clipping);
  value.classList.toggle("clip", clipping);
  value.textContent = clipping ? "Saturação" : dbText(target);
}

function updateMeters() {
  const now = performance.now();
  const step = Math.min(60, now - meterFrame) * .085;
  meterFrame = now;
  const fresh = now - lastMeter < 200;
  const input = toDb(fresh ? peak : 0);
  const output = toDb(fresh ? filteredPeak : 0);
  displayedPeak = Math.max(-60, input, displayedPeak - step);
  displayedFiltered = Math.max(-60, output, displayedFiltered - step);
  updateMeter("meter", "peak", input, displayedPeak, now < clipUntil);
  updateMeter("filtered-meter", "filtered-peak", output, displayedFiltered, now < filteredClipUntil);
  $("rms").textContent = dbText(toDb(fresh ? rms : 0));
  $("max-peak").textContent = dbText(toDb(maxPeak));
  $("max-peak").classList.toggle("clip", maxPeak >= .99);
  $("gate-state").textContent = !engine || !fresh ? "—" : gate === null ? "Desligada" : gate ? "Aberta" : "Atenuando";
  if (now >= nextAnalysisPaint) {
    updateAnalysis(fresh);
    nextAnalysisPaint = now + 180;
  }
}

function frame() {
  if (!$("studio").hidden) {
    const display = milliseconds(elapsed + (state === "recording" ? performance.now() - startedAt : 0));
    if (timer.textContent !== display) {
      timer.firstChild.textContent = display.slice(0,-2);
      timer.lastElementChild.textContent = display.slice(-2);
    }
    const ratio = Math.min(2, devicePixelRatio || 1);
    const width = Math.floor(canvas.clientWidth * ratio);
    const height = Math.floor(canvas.clientHeight * ratio);
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    painter.clearRect(0,0,width,height);
    painter.strokeStyle = waveformColors.liveGrid;
    painter.lineWidth = 1;
    painter.beginPath();
    for (let x = 0; x < width; x += Math.max(1, width / 24)) {
      painter.moveTo(x, 0);
      painter.lineTo(x, height);
    }
    for (const y of [.19,.5,.81]) {
      painter.moveTo(0, y * height);
      painter.lineTo(width, y * height);
    }
    painter.stroke();
    painter.beginPath();
    painter.strokeStyle = waveformColors.live;
    painter.lineWidth = 1.6 * ratio;
    painter.lineJoin = "round";
    const points = wave.length || 2;
    for (let i = 0; i < points; i++) {
      const x = i * width / (points - 1);
      const y = height * (.5 - .47 * (wave[i] || 0));
      if (i) painter.lineTo(x,y);
      else painter.moveTo(x,y);
    }
    painter.stroke();
    updateMeters();
  }
  requestAnimationFrame(frame);
}

const player = $("player");
let worker;
let renderId = 0;
const jobs = new Map();

function renderTake(take, filtered, options = {}) {
  if (!worker) {
    worker = new Worker("./render.js", {type:"module"});
    worker.onmessage = ({data}) => {
      const job = jobs.get(data.id);
      jobs.delete(data.id);
      if (data.error) job.reject(new Error(data.error));
      else job.resolve(data);
    };
    worker.onerror = error => {
      for (const job of jobs.values()) job.reject(error);
      jobs.clear();
      worker.terminate();
      worker = undefined;
    };
  }
  const id = ++renderId;
  return new Promise((resolve,reject) => {
    jobs.set(id,{resolve,reject});
    worker.postMessage({id,samples:take.samples, rate:take.rate, settings:filtered ? take.settings : null,...options});
  });
}

function download(wav, name) {
  const url = URL.createObjectURL(wav);
  const link = document.createElement("a");
  link.href = url;
  link.download = name.replace(/[<>:"/\\|?*]/g, "-") + ".wav";
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

async function exportTake(take, filtered, button) {
  button.disabled = true;
  try {
    const {wav} = await renderTake(take,filtered);
    download(wav,take.name + (filtered ? " - com filtros" : " - original"));
  } catch {
    notify("Não foi possível exportar o áudio.");
  } finally {
    button.disabled = false;
  }
}

const librarySearch = $("library-search");
const librarySort = $("library-sort");
const libraryStatus = $("library-status");
const searchName = name => name.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLocaleLowerCase("pt-BR");
const libraryDuration = seconds => seconds > 0 && seconds < 1 ? numberFormat.format(seconds) + " s" :
  milliseconds(seconds * 1000).slice(0,-2);
const sortByName = new Intl.Collator("pt-BR", {sensitivity:"base", numeric:true}).compare;
const libraryOrdering = {
  recent:(a,b) => b.date - a.date,
  oldest:(a,b) => a.date - b.date,
  name:(a,b) => sortByName(a.name,b.name)
};
let libraryEntries;
let libraryRead = 0;
let libraryOpen = 0;
let libraryUnavailable = false;

async function renderLibrary() {
  const revision = ++libraryRead;
  if (!libraryEntries) {
    libraryStatus.textContent = "Carregando gravações…";
    libraryStatus.hidden = false;
  }
  let entries;
  let unavailable = false;
  try {
    entries = await listTakeEntries();
  } catch {
    unavailable = true;
    entries = Array.from(memoryTakes.values(),describeTake).filter(Boolean);
  }
  if (revision !== libraryRead) return;
  libraryEntries = entries;
  libraryUnavailable = unavailable;
  $("library-count").textContent = numberFormat.format(entries.length);
  $("library-duration").textContent = libraryDuration(entries.reduce((total,take) => total + take.duration,0));
  $("library-overview").hidden = unavailable && !entries.length;
  renderLibraryEntries();
}

function renderLibraryEntries() {
  if (!libraryEntries) return;
  const list = $("takes");
  const search = searchName(librarySearch.value.trim());
  const entries = libraryEntries.filter(take => searchName(take.name).includes(search));
  entries.sort(libraryOrdering[librarySort.value]);
  libraryStatus.textContent = libraryUnavailable ? "Não foi possível carregar todas as gravações." :
    search && libraryEntries.length ? `${numberFormat.format(entries.length)} de ${numberFormat.format(libraryEntries.length)} gravações` : "";
  libraryStatus.hidden = !libraryStatus.textContent;
  if (!libraryEntries.length) {
    list.innerHTML = libraryUnavailable ? "" : '<div class="library-empty">' + icon("archive") +
      '<strong>Nenhuma gravação por aqui</strong><span>As gravações finalizadas ficam nesta biblioteca.</span>' +
      '<a class="button primary" href="#estudio">Ir para o estúdio</a></div>';
    return;
  }
  if (!entries.length) {
    list.innerHTML = '<div class="library-empty">' + icon("search") +
      '<strong>Nenhuma gravação encontrada</strong><button class="button secondary" type="button">Limpar busca</button></div>';
    list.querySelector("button").onclick = () => {
      librarySearch.value = "";
      librarySearch.focus();
      renderLibraryEntries();
    };
    return;
  }
  list.innerHTML = entries.map(take =>
    '<article class="card library-entry"><header class="library-entry-header"><span class="library-entry-icon">' + icon("wave") +
    '</span><div><h2>' + clean(take.name) + '</h2><time datetime="' + new Date(take.date).toISOString() + '">' +
    dateFormat.format(take.date) + '</time></div></header><dl class="library-entry-details">' +
    '<div><dt>Duração</dt><dd>' + libraryDuration(take.duration) + '</dd></div>' +
    '<div><dt>Taxa de amostragem</dt><dd>' + numberFormat.format(take.rate / 1000) + ' kHz</dd></div></dl>' +
    '<div class="library-entry-actions"><button class="button library-edit" type="button">' + icon("play") + ' Ouvir e editar</button>' +
    '<button class="button secondary icon" type="button" aria-label="Renomear gravação" title="Renomear gravação">' + icon("edit") + '</button>' +
    '<button class="button secondary icon library-delete" type="button" aria-label="Excluir gravação" title="Excluir gravação">' + icon("trash") + '</button></div></article>'
  ).join("");
  [...list.children].forEach((row,index) => {
    const take = entries[index];
    const [listen, rename, remove] = row.querySelectorAll("button");
    listen.onclick = async () => {
      const revision = ++libraryOpen;
      listen.disabled = true;
      try {
        const recording = await loadTake(take.id);
        if (!recording) throw new Error("Gravação indisponível");
        if (revision === libraryOpen && location.hash === "#biblioteca" && listen.isConnected) openReview(recording);
      } catch {
        notify("Não foi possível abrir a gravação.");
      } finally {
        listen.disabled = false;
      }
    };
    rename.onclick = async () => {
      const name = await askName("Renomear gravação",take.name);
      if (!name) return;
      try {
        await renameTake(take.id,name);
        if (review?.id === take.id) {
          review.name = name;
          $("review-title").textContent = name;
        }
        renderLibrary();
      } catch {
        notify("Não foi possível renomear a gravação.");
      }
    };
    remove.onclick = () => {
      const dialog = $("delete-dialog");
      $("delete-name").textContent = take.name;
      dialog.returnValue = "cancel";
      dialog.showModal();
      dialog.addEventListener("close",async () => {
        if (dialog.returnValue !== "delete") return;
        try {
          if (memoryTakes.has(take.id)) memoryTakes.delete(take.id);
          else await query("readwrite","delete",take.id);
          if (review?.id === take.id) closeReview();
          renderLibrary();
        } catch {
          notify("Não foi possível excluir a gravação.");
        }
      },{once:true});
    };
  });
}

librarySearch.oninput = renderLibraryEntries;
librarySort.onchange = renderLibraryEntries;

const pauseEditor = createPauseEditor(renderTake,download,notify,async (take,samples) => {
  const copy = {...take,id:crypto.randomUUID(),name:take.name + " — pausas editadas",date:Date.now(),samples};
  delete copy.level;
  try {
    await query("readwrite","put",copy);
    notify("Cortes executados. A cópia editada está na biblioteca.");
  } catch {
    memoryTakes.set(copy.id,copy);
    notify("Cópia editada disponível nesta sessão. Exporte antes de fechar a página.",true);
  }
  if (location.hash === "#biblioteca") await renderLibrary();
});

function openReview(take) {
  closeReview();
  review = {...take,settings:withGate(take.settings), level:1};
  $("review-title").textContent = take.name;
  $("review").hidden = false;
  $("review-mode").value = "raw";
  opened.review.add("noise");
  renderEffects($("review-filters"), review.settings, "review", () => {
    clearTimeout(reviewTimer);
    if ($("review-mode").value === "filtered") {
      reviewVersion++;
      reviewTimer = setTimeout(() => {
        pauseEditor.refreshPreview();
        refreshPlayer();
      },220);
    }
  });
  refreshPlayer();
  pauseEditor.open(review);
  $("review").scrollIntoView({block:"nearest"});
}

function closeReview() {
  pauseEditor.close();
  clearTimeout(reviewTimer);
  reviewVersion++;
  if (reviewURL) URL.revokeObjectURL(reviewURL);
  reviewURL = undefined;
  review = undefined;
  player.pause();
  player.removeAttribute("src");
  player.load();
  $("review").hidden = true;
}

async function refreshPlayer() {
  if (!review) return;
  const revision = ++reviewVersion;
  const filtered = $("review-mode").value === "filtered";
  try {
    const result = await renderTake(review, filtered);
    if (revision !== reviewVersion) return;
    const time = player.currentTime;
    const playing = !player.paused;
    if (reviewURL) URL.revokeObjectURL(reviewURL);
    review.level = filtered ? result.level : 1;
    reviewURL = URL.createObjectURL(result.wav);
    player.src = reviewURL;
    player.playbackRate = Number($("pause-speed").value);
    player.addEventListener("loadedmetadata", () => {
      if (revision !== reviewVersion) return;
      player.currentTime = Math.min(time,player.duration);
      if (playing) player.play().catch(() => {});
    }, {once:true});
    setPlaybackLevel();
  } catch {
    if (revision === reviewVersion) notify("Não foi possível preparar a reprodução.");
  }
}

function setPlaybackLevel() {
  if (review) {
    const gain = $("match-level").checked ? Math.min(1,.65 / review.level) : 1;
    player.volume = gain * Number($("pause-volume").value)/100;
  }
}

$("review-mode").onchange = () => {
  clearTimeout(reviewTimer);
  refreshPlayer();
};
$("match-level").onchange = setPlaybackLevel;
$("pause-volume").addEventListener("input",setPlaybackLevel);
$("close-review").onclick = closeReview;
$("original-export").onclick = event => review && exportTake(review,false,event.currentTarget);
$("filtered-export").onclick = event => review && exportTake(review,true,event.currentTarget);

let trackToReview;
const trackPanel = $("studio-tracks");
const tracksAreOpen = () => trackPanel.dataset.open === "true";
const trackView = createTrackView({
  list:listTakeEntries,
  load:loadTake,
  render:renderTake,
  notify,
  icon,
  edit:take => {
    trackToReview = take;
    location.hash = "#biblioteca";
  }
});

for (const tab of [$("studio-filter-tab"),$("studio-track-tab")]) {
  const panel = $(tab.getAttribute("aria-controls"));
  const group = tab.parentElement;
  const isOpen = () => panel.dataset.open === "true";
  const setOpen = active => {
    tab.setAttribute("aria-expanded",String(active));
    panel.inert = !active;
    if (active) panel.dataset.open = "true";
    else delete panel.dataset.open;
    if (panel === trackPanel) {
      if (active) trackView.open();
      else trackView.close();
    }
  };
  tab.onclick = () => {
    setOpen(!isOpen());
    if (!isOpen()) return;
    requestAnimationFrame(() => {
      if (!isOpen() || $("studio").hidden) return;
      const bottom = tab.getBoundingClientRect().bottom;
      if (bottom > window.innerHeight - 104) {
        const behavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth";
        group.scrollIntoView({block:"start",behavior});
      }
    });
  };
  group.addEventListener("keydown",event => {
    if (event.key !== "Escape" || !isOpen()) return;
    event.preventDefault();
    tab.focus();
    setOpen(false);
  });
}

function navigate() {
  const library = location.hash === "#biblioteca";
  $("studio").hidden = library;
  $("library").hidden = !library;
  for (const [tab, active] of [[$("studio-tab"),!library],[$("library-tab"),library]]) {
    if (active) tab.setAttribute("aria-current","page");
    else tab.removeAttribute("aria-current");
  }
  if (library) {
    if (tracksAreOpen()) trackView.close();
    renderLibrary();
    if (trackToReview) {
      const take = trackToReview;
      trackToReview = undefined;
      openReview(take);
    }
  } else {
    libraryOpen++;
    if (review) closeReview();
    if (tracksAreOpen()) trackView.open();
  }
}

window.addEventListener("hashchange",navigate);
window.addEventListener("beforeunload",event => {
  if (state !== "idle" || memoryTakes.size) {
    event.preventDefault();
    event.returnValue = true;
  }
});

const desktopFile = $("desktop-file");
if (desktopFile) {
  $("desktop-import").onclick = () => desktopFile.click();
  desktopFile.onchange = async () => {
    const file = desktopFile.files[0];
    if (!file) return;
    let context;
    try {
      context = new AudioContext();
      const audio = await context.decodeAudioData(await file.arrayBuffer());
      const samples = new Float32Array(audio.length);
      for (let channel = 0; channel < audio.numberOfChannels; channel++) {
        const values = audio.getChannelData(channel);
        for (let index = 0; index < values.length; index++) samples[index] += values[index] / audio.numberOfChannels;
      }
      const imported = {id:crypto.randomUUID(),name:file.name,date:Date.now(),rate:audio.sampleRate,
        samples,settings:withGate(builtins.find(preset => preset.id === "raw").settings)};
      await query("readwrite","put",imported);
      await renderLibrary();
      notify("Áudio importado.");
    } catch {
      notify("Não foi possível importar o áudio.");
    } finally {
      desktopFile.value = "";
      context?.close().catch(() => {});
    }
  };
}

renderPresets();
renderEffects($("filters"),settings,"studio",updateStudio);
initializeAppearance({askName, onChange:() => {
  pauseEditor.redraw();
  trackView.redraw();
}});
refreshDevices().catch(() => {});
navigate();
syncControls();
requestAnimationFrame(frame);
