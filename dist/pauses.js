import {waveformColors} from "./appearance.js";
import {hasPossibleSpeech, originalTime, parsePauseValue, playbackSegments, previewTime, suggestCuts} from "./pauses-dsp.js";

export function createPauseEditor(render, download, notify, saveCopy) {
  const $ = id => document.getElementById("pause-" + id);
  const scan = document.getElementById("scan-pauses");
  const originalPlayer = document.getElementById("player");
  const canvas = $("wave");
  const scroll = $("scroll");
  const track = $("track");
  const player = $("player");
  const context = canvas.getContext("2d");
  const head = $("head");
  const positionField = $("position");
  const toggle = $("toggle");
  let activePlayer = originalPlayer, segments = [];
  let positionSeconds = 0, animation = 0, drawing = 0, dragging = false;
  let rulerKey = "";
  const draft = $("draft");
  const previewButton = $("preview");
  let fullPreview = false, pendingPreview = null;
  let previewLevel = 1;
  const matchLevel = document.getElementById("match-level");
  const modeLabel = $("playing-mode");
  const originalMode = document.getElementById("review-mode");
  let gesture, selection;
  let suppressClick = false;
  const minimumGap = .005;
  const progress = $("progress");
  const speed = $("speed");
  const volume = $("volume");
  const skipBack = $("back");
  const skipForward = $("forward");
  const sensitivity = $("sensitivity");
  const fade = $("fade");
  const inputs = [$("threshold"),$("minimum"),$("retain"),fade];
  function read(input) {
    const value = parsePauseValue(input.value);
    const min = Number(input.dataset.min);
    const max = Number(input.dataset.max);
    input.setCustomValidity(Number.isFinite(value) && value >= min && value <= max ?
      "" : "Informe um valor de " + min.toLocaleString("pt-BR") + " a " + max.toLocaleString("pt-BR") + ".");
    return value;
  }
  for (const input of inputs) input.addEventListener("input", () => input.setCustomValidity(""));
  let take, audio, selected, url;
  let cuts = [], regions = [];
  let scanned = false, usedAuto = false;
  let revision = 0, playback = 0;
  const timestamp = seconds => {
    const whole = Math.floor(seconds);
    return Math.floor(whole / 60) + ":" + String(whole % 60).padStart(2,"0") + "." + Math.floor(seconds * 10 + .0001) % 10;
  };

  const formatSeconds = value => value.toFixed(3).replace(".", ",");
  const duration = () => take ? take.samples.length / take.rate : 0;

  function showPosition(seconds, follow = false) {
    if (!take) return;
    const total = duration();
    positionSeconds = Math.max(0, Math.min(total,seconds));
    const ratio = total ? positionSeconds / total : 0;
    const formatted = formatSeconds(positionSeconds);
    head.style.left = ratio * 100 + "%";
    head.setAttribute("aria-valuenow",positionSeconds.toFixed(3));
    head.setAttribute("aria-valuetext",formatted + " segundos");
    if (document.activeElement !== positionField) positionField.value = formatted;
    progress.value = positionSeconds.toFixed(3);
    if (follow && !dragging) {
      const x = ratio * track.clientWidth;
      if (x < scroll.scrollLeft || x > scroll.scrollLeft + scroll.clientWidth - 8) {
        scroll.scrollLeft = Math.max(0,x - 24);
      }
    }
  }

  function readPlayer(follow = false) {
    if (!take || dragging) return;
    const time = activePlayer.currentTime;
    showPosition(activePlayer === player ? originalTime(segments,time) : time,follow);
  }

  function animate() {
    animation = 0;
    if (!activePlayer.paused && take) {
      readPlayer(true);
      animation = requestAnimationFrame(animate);
    }
  }

  function seek(seconds, follow = false) {
    if (!take) return;
    showPosition(seconds,follow);
    const target = activePlayer === player ? previewTime(segments,positionSeconds) : positionSeconds;
    activePlayer.currentTime = target;
  }

  function pointerTime(event, offset = 0) {
    const box = track.getBoundingClientRect();
    return box.width ? Math.max(0,Math.min(duration(),(event.clientX-box.left-offset)/box.width*duration())) : 0;
  }

  function pointerSeek(event, offset = 0) {
    seek(pointerTime(event,offset));
  }

  function paintSelection() {
    draft.hidden = $("clear-selection").hidden = !selection;
    if (!selection) return;
    draft.style.left = selection.start / duration() * 100 + "%";
    draft.style.width = (selection.end - selection.start) / duration() * 100 + "%";
  }

  function clearSelection() {
    selection = undefined;
    $("new-start").value = $("new-end").value = "";
    paintSelection();
  }

  function selectRange(start,end) {
    selection = {start:Math.min(start,end),end:Math.max(start,end)};
    $("new-start").value = formatSeconds(selection.start);
    $("new-end").value = formatSeconds(selection.end);
    paintSelection();
  }

  function startDrag(event) {
    if (!audio || event.button !== 0 || event.target.closest(".pause-handle")) return;
    const byHead = event.target === head;
    const seeking = byHead || Boolean(event.target.closest("#pause-ruler"));
    if (seeking && event.pointerType === "touch" && !byHead) return;
    event.preventDefault();
    const box = track.getBoundingClientRect();
    gesture = {
      seeking,x:event.clientX,start:pointerTime(event),target:event.target,
      offset:byHead ? event.clientX-box.left-box.width*positionSeconds/duration() : 0
    };
    dragging = true;
    suppressClick = false;
    if (seeking) head.focus({preventScroll:true});
    track.setPointerCapture(event.pointerId);
    if (seeking) pointerSeek(event,gesture.offset);
  }

  function moveDrag(event) {
    if (!gesture || !track.hasPointerCapture(event.pointerId)) return;
    if (gesture.seeking) {
      pointerSeek(event,gesture.offset);
      return;
    }
    if (!gesture.moved && Math.abs(event.clientX-gesture.x) < 4) return;
    if (!gesture.moved) activePlayer.pause();
    gesture.moved = true;
    selectRange(gesture.start,pointerTime(event));
  }

  track.onpointerdown = startDrag;
  track.onpointermove = moveDrag;
  track.onpointerup = event => {
    if (!gesture) return;
    if (!gesture.seeking) {
      if (gesture.moved) {
        selectRange(gesture.start,pointerTime(event));
        seek(selection.start);
      } else {
        clearSelection();
        const region = gesture.target.closest(".pause-region");
        if (region) choose(cuts[regions.indexOf(region)]);
        pointerSeek(event);
      }
    }
    suppressClick = true;
  };
  track.onlostpointercapture = () => {
    gesture = undefined;
    dragging = false;
    readPlayer();
  };
  track.addEventListener("click",event => {
    if (suppressClick && event.detail) {
      event.stopPropagation();
      suppressClick = false;
    }
  },true);
  $("clear-selection").onclick = clearSelection;
  for (const edge of ["start","end"]) {
    $("new-"+edge).oninput = () => {
      const start = parsePauseValue($("new-start").value), end = parsePauseValue($("new-end").value);
      selection = start >= 0 && end > start && end <= duration() ? {start,end} : undefined;
      paintSelection();
    };
  }

  head.onkeydown = event => {
    const step = event.shiftKey ? 1 : event.altKey ? .001 : .05;
    const targets = {ArrowLeft:positionSeconds-step,ArrowRight:positionSeconds+step,Home:0,End:duration()};
    if (!(event.key in targets)) return;
    event.preventDefault();
    seek(targets[event.key],true);
  };
  positionField.onchange = () => {
    const value = parsePauseValue(positionField.value);
    if (Number.isFinite(value)) seek(value,true);
    positionField.value = formatSeconds(positionSeconds);
  };
  progress.oninput = () => seek(Number(progress.value),true);
  skipBack.onclick = () => seek(positionSeconds-1,true);
  skipForward.onclick = () => seek(positionSeconds+1,true);
  speed.onchange = () => {
    originalPlayer.playbackRate = player.playbackRate = Number(speed.value);
  };
  function applyPreviewVolume() {
    const gain = matchLevel.checked ? Math.min(1,.65/previewLevel) : 1;
    player.volume = gain*Number(volume.value)/100;
  }
  volume.addEventListener("input",applyPreviewVolume);
  matchLevel.addEventListener("change",applyPreviewVolume);
  positionField.onkeydown = event => { if (event.key === "Enter") positionField.blur(); };
  function flip(media) {
    if (media.paused) media.play().catch(() => notify("O áudio ainda está sendo preparado."));
    else media.pause();
  }

  toggle.onclick = () => {
    stopPlayback();
    flip(originalPlayer);
  };

  function draw() {
    if (!take || !audio || !scroll.clientWidth) return;
    const zoom = Number($("zoom").value);
    track.style.width = scroll.clientWidth * zoom + "px";
    const width = track.clientWidth;
    const dpr = Math.min(2, devicePixelRatio || 1);
    const height = canvas.clientHeight;
    // Draw just the visible portion to keep zoom inexpensive.
    const offset = scroll.scrollLeft;
    const visible = Math.min(scroll.clientWidth,width);
    canvas.style.width = visible + "px";
    canvas.style.marginLeft = offset + "px";
    canvas.width = Math.round(visible * dpr);
    canvas.height = Math.round(height * dpr);
    context.scale(dpr,dpr);
    context.strokeStyle = waveformColors.editGrid;
    context.beginPath();
    context.moveTo(0,height / 2);
    context.lineTo(visible,height / 2);
    context.stroke();
    const total = take.samples.length;
    const samplesPerPixel = total / width;
    const half = height / 2;
    const y = value => half - Math.sign(value) * Math.sqrt(Math.abs(value)) * (half - 5);
    const upper = new Float32Array(visible);
    const lower = new Float32Array(visible);
    const detailed = samplesPerPixel <= 2;
    for (let x = 0; x < visible; x++) {
      const from = (offset+x)*samplesPerPixel;
      const to = Math.min(total,(offset+x+1)*samplesPerPixel);
      if (detailed) {
        const index = Math.min(total-1,Math.floor(from));
        const next = take.samples[Math.min(total-1,index+1)];
        const value = take.samples[index];
        upper[x] = y(value+(next-value)*(from-index));
        continue;
      }
      let lo = 0, hi = 0;
      if (samplesPerPixel <= audio.frame*2) {
        for (let i = Math.floor(from); i < Math.ceil(to); i++) {
          lo = Math.min(lo,take.samples[i]);
          hi = Math.max(hi,take.samples[i]);
        }
      } else {
        for (let i = Math.floor(from/audio.frame); i < Math.ceil(to/audio.frame); i++) {
          lo = Math.min(lo,audio.peaks[i*2]);
          hi = Math.max(hi,audio.peaks[i*2+1]);
        }
      }
      upper[x] = y(hi);
      lower[x] = y(lo);
    }
    context.lineWidth = 1;
    context.strokeStyle = waveformColors.edit;
    context.beginPath();
    for (let x = 0; x < visible; x++) {
      if (x === 0) context.moveTo(x+.5,upper[x]);
      else context.lineTo(x+.5,upper[x]);
    }
    context.stroke();
    if (!detailed) {
      context.strokeStyle = waveformColors.editLower;
      context.beginPath();
      for (let x = 0; x < visible; x++) {
        if (x === 0) context.moveTo(x+.5,lower[x]);
        else context.lineTo(x+.5,lower[x]);
      }
      context.stroke();
    }
    const duration = total / take.rate;
    const ruler = $("ruler");
    const key = width + "/" + duration;
    if (rulerKey === key) return;
    rulerKey = key;
    ruler.replaceChildren();
    const count = Math.max(2,Math.floor(width / 120));
    for (let i = 0; i < count; i++) {
      const node = document.createElement("span");
      node.style.left = (i / count * 100) + "%";
      node.textContent = timestamp(duration * i / count);
      ruler.append(node);
    }
  }

  function position(region, cut) {
    region.style.left = cut.start / take.samples.length * 100 + "%";
    region.style.width = (cut.end - cut.start) / take.samples.length * 100 + "%";
    region.classList.toggle("risk", cut.risk);
    region.classList.toggle("kept", !cut.enabled);
    region.classList.toggle("active", cut === selected);
    region.setAttribute("aria-pressed", String(cut === selected));
    region.setAttribute("aria-label", "Selecionar corte de " + timestamp(cut.start / take.rate) + " a " + timestamp(cut.end / take.rate) + (cut.risk ? " · possível fala" : ""));
  }

  function updateList() {
    const list = $("list");
    const scrollTop = list.scrollTop;
    const focused = document.activeElement?.dataset.cutControl;
    list.replaceChildren();
    let seconds = 0;
    let count = 0, risky = 0;
    for (const [index,cut] of cuts.entries()) {
      const row = document.createElement("div");
      row.className = "pause-row";
      row.classList.toggle("selected",cut === selected);
      row.classList.toggle("excluded",!cut.enabled);
      row.classList.toggle("possible-speech",Boolean(cut.risk));
      const button = document.createElement("button");
      button.className = "pause-range";
      button.type = "button";
      button.dataset.cutControl = index + "-select";
      const range = document.createElement("strong");
      range.textContent = timestamp(cut.start / take.rate) + " – " + timestamp(cut.end / take.rate);
      const details = document.createElement("small");
      details.textContent = formatSeconds((cut.end-cut.start)/take.rate) + " s · " + (cut.manual ? "Manual" : "Automático");
      button.append(range,details);
      button.setAttribute("aria-pressed",String(cut === selected));
      button.onclick = () => choose(cut,true);
      const label = document.createElement("label");
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.checked = cut.enabled;
      checkbox.dataset.cutControl = index + "-apply";
      checkbox.setAttribute("aria-label","Aplicar corte " + (index + 1));
      checkbox.onchange = () => {
        cut.enabled = checkbox.checked;
        stopPlayback();
        position(regions[index],cut);
        updateList();
      };
      label.className = "pause-include";
      label.append(checkbox,cut.enabled ? " Incluído" : " Mantido");
      row.append(button);
      if (cut.risk) {
        const warning = document.createElement("span");
        warning.className = "pause-warning";
        warning.textContent = "Possível fala";
        row.append(warning);
      }
      row.append(label);
      list.append(row);
      if (cut.enabled) {
        seconds += (cut.end - cut.start) / take.rate;
        count++;
        if (cut.risk) risky++;
      }
    }
    list.scrollTop = scrollTop;
    if (focused) list.querySelector('[data-cut-control="' + focused + '"]')?.focus({preventScroll:true});
    $("summary").textContent = !audio ? "Preparando a forma de onda…" : !scanned && !cuts.length ?
      "Detecte pausas ou informe um intervalo para adicionar um corte." :
      !cuts.length ? "Nenhuma pausa corresponde a esses ajustes." :
      count + " de " + cuts.length + " cortes selecionados · " +
      seconds.toLocaleString("pt-BR",{maximumFractionDigits:2}) + " s a remover.";
    if (scanned && audio && usedAuto) {
      $("summary").textContent += " Limiar automático: " + audio.autoThreshold + " dBFS.";
    }
    if (risky) $("summary").textContent += " Atenção: " + risky + (risky === 1 ?
      " corte selecionado pode conter fala." : " cortes selecionados podem conter fala.");
    $("actions").hidden = count === 0;
    $("cut-header").hidden = cuts.length === 0;
    $("count").textContent = count + " de " + cuts.length + " incluídos";
    previewButton.disabled = count === 0;
    $("export").textContent = originalMode.value === "filtered" ?
      "Exportar WAV com cortes e filtros" : "Exportar WAV com cortes";
    if (count) previewButton.title = "Ouvir a gravação com os cortes incluídos";
    else previewButton.title = "Inclua pelo menos um corte para ouvir a prévia";
  }

  function choose(cut, center = false) {
    selected = cut;
    refreshSelection();
    regions.forEach((region,index) => position(region,cuts[index]));
    updateList();
    if (center) scroll.scrollLeft = (cut.start + cut.end) / 2 / take.samples.length * track.clientWidth - scroll.clientWidth / 2;
  }

  function limits(cut) {
    const index = cuts.indexOf(cut);
    return [cuts[index - 1]?.end ?? 0,cuts[index + 1]?.start ?? take.samples.length];
  }

  function refreshSelection() {
    $("selection").hidden = !selected;
    if (!selected) return;
    const [left,right] = limits(selected);
    const rate = take.rate;
    const gap = Math.round(rate * minimumGap);
    for (const [id,value,min,max] of [
      ["start",selected.start,left,selected.end - gap],
      ["end",selected.end,selected.start + gap,right]
    ]) {
      const input = $(id);
      input.min = (min / rate).toFixed(3);
      input.max = (max / rate).toFixed(3);
      input.value = (value / rate).toFixed(3);
    }
  }

  function updateEdge(cut, edge, target) {
    const [left,right] = limits(cut);
    const gap = Math.round(take.rate * minimumGap);
    cut[edge] = edge === "start" ? Math.max(left,Math.min(cut.end - gap,target)) :
      Math.min(right,Math.max(cut.start + gap,target));
    cut.risk = hasPossibleSpeech(audio,cut);
    position(regions[cuts.indexOf(cut)],cut);
    refreshSelection();
  }

  function createRegion(cut) {
    const region = document.createElement("button");
    region.type = "button";
    region.className = "pause-region";
    region.onclick = event => {
      choose(cut);
      if (event.detail && !event.target.closest(".pause-handle")) pointerSeek(event);
    };
    for (const edge of ["start","end"]) {
      const handle = document.createElement("span");
      handle.className = "pause-handle";
      handle.onpointerdown = event => {
        if (event.button !== 0) return;
        event.preventDefault();
        choose(cut);
        stopPlayback();
        const origin = event.clientX;
        const original = cut[edge];
        handle.setPointerCapture(event.pointerId);
        handle.onpointermove = move => {
          const delta = (move.clientX - origin) * take.samples.length / track.clientWidth;
          updateEdge(cut,edge,Math.round(original + delta));
        };
        handle.onlostpointercapture = () => {
          handle.onpointermove = null;
          updateList();
        };
      };
      region.append(handle);
    }
    position(region,cut);
    return region;
  }

  function showPlaybackMode() {
    const previewing = activePlayer === player;
    modeLabel.hidden = !previewing;
    modeLabel.textContent = fullPreview ? "Prévia dos cortes" : "Prévia do trecho";
    toggle.textContent = !previewing && !originalPlayer.paused ? "❚❚ Sem cortes" : "▶ Sem cortes";
    previewButton.textContent = previewing && !player.paused ? "❚❚ Com cortes" : "▶ Com cortes";
    toggle.setAttribute("aria-label",(!previewing && !originalPlayer.paused ? "Pausar" : "Reproduzir") + " sem cortes");
    previewButton.setAttribute("aria-label",(previewing && !player.paused ? "Pausar" : "Reproduzir") + " com cortes");
    toggle.classList.toggle("primary",!previewing);
    toggle.classList.toggle("secondary",previewing);
    previewButton.classList.toggle("primary",previewing);
    previewButton.classList.toggle("secondary",!previewing);
  }

  function stopPlayback() {
    playback++;
    if (activePlayer === player) {
      const seconds = positionSeconds;
      activePlayer = originalPlayer;
      if (take) seek(seconds);
    }
    player.pause();
    fullPreview = false;
    pendingPreview = null;
    showPlaybackMode();
    if (url) URL.revokeObjectURL(url);
    url = undefined;
    player.removeAttribute("src");
    player.load();
    player.hidden = true;
  }

  async function playOrExport(button, options, exporting = false, autoplay = true) {
    if (!take) return;
    const fadeMs = options.cuts?.length ? read(fade) : 0;
    if (options.cuts?.length && options.cuts.reduce((sum,cut) => sum + cut.end-cut.start,0) >=
        (options.excerpt ? options.excerpt.end-options.excerpt.start : take.samples.length)) {
      notify("Deixe pelo menos um trecho de áudio fora dos cortes.");
      return;
    }
    if (options.cuts?.length && !fade.checkValidity()) {
      fade.reportValidity();
      fade.focus();
      return;
    }
    const anchor = positionSeconds;
    const filtered = !options.execute && originalMode.value === "filtered";
    const listening = !exporting && !options.execute;
    if (listening) {
      stopPlayback();
      if (!options.excerpt) pendingPreview = {autoplay};
    }
    const version = revision;
    const playVersion = playback;
    const record = take;
    button.disabled = true;
    try {
      const {wav,samples,level = 1} = await render(record,filtered,{fadeMs,...options});
      if (version !== revision || (listening && playVersion !== playback)) return;
      if (options.execute) await saveCopy(record,samples);
      else if (exporting) download(wav,record.name + (filtered ? " - com cortes e filtros" : " - pausas editadas"));
      else {
        const start = options.excerpt?.start ?? 0;
        const end = options.excerpt?.end ?? record.samples.length;
        segments = playbackSegments(start,end,options.cuts || [],record.rate);
        url = URL.createObjectURL(wav);
        player.src = url;
        previewLevel = level;
        applyPreviewVolume();
        player.playbackRate = Number(speed.value);
        activePlayer = player;
        fullPreview = !options.excerpt;
        if (fullPreview && anchor < duration()) player.currentTime = previewTime(segments,anchor);
        originalPlayer.pause();
        readPlayer(true);
        showPlaybackMode();
        if (autoplay) player.play().catch(() => notify("Clique em Com cortes para ouvir a prévia."));
      }
    } catch {
      if (version === revision) notify("Não foi possível preparar o áudio dos cortes.");
    } finally {
      if (listening && playVersion === playback) pendingPreview = null;
      button.disabled = button === previewButton && (!included().length || Boolean(pendingPreview));
    }
  }

  for (const media of [originalPlayer,player]) {
    media.addEventListener("play",() => {
      if (!take) return;
      activePlayer = media;
      showPlaybackMode();
      (media === player ? originalPlayer : player).pause();
      if (!animation) animate();
    });
    for (const event of ["timeupdate","seeked","pause","ended","loadedmetadata"]) {
      media.addEventListener(event,() => {
        if (media !== activePlayer) return;
        showPlaybackMode();
        readPlayer(event !== "loadedmetadata");
      });
    }
  }

  function refreshPreview() {
    if (pendingPreview || (activePlayer === player && fullPreview)) {
      const autoplay = pendingPreview?.autoplay ?? !player.paused;
      playOrExport(previewButton,{cuts:included()},false,autoplay);
    } else if (activePlayer === player) stopPlayback();
  }

  originalMode.addEventListener("change",() => {
    updateList();
    refreshPreview();
  });

  sensitivity.onchange = () => { $("manual").hidden = sensitivity.value !== "manual"; };
  fade.onchange = stopPlayback;

  $("micro").onclick = () => {
    $("minimum").value = "0,10";
    $("retain").value = "0,02";
    fade.value = "5";
    for (const input of inputs) input.setCustomValidity("");
  };
  scan.onclick = () => {
    if (!audio) return;
    const fields = [$("minimum"),$("retain")];
    if (sensitivity.value === "manual") fields.push($("threshold"));
    fields.forEach(read);
    const invalid = fields.find(field => !field.checkValidity());
    if (invalid) {
      invalid.reportValidity();
      invalid.focus();
      return;
    }
    stopPlayback();
    if (!selected?.manual) selected = undefined;
    usedAuto = sensitivity.value === "auto";
    const threshold = usedAuto ? audio.autoThreshold : read($("threshold"));
    const manual = cuts.filter(cut => cut.manual);
    const automatic = suggestCuts(audio,take.samples.length,take.rate,threshold,read($("minimum")),read($("retain")),usedAuto);
    cuts = [...manual,...automatic.filter(cut => !manual.some(item => cut.start < item.end && cut.end > item.start))]
      .sort((a,b) => a.start-b.start);
    for (const cut of cuts) cut.risk = hasPossibleSpeech(audio,cut);
    scanned = true;
    rebuildCuts();
  };

  function rebuildCuts() {
    regions = cuts.map(createRegion);
    $("regions").replaceChildren(...regions);
    refreshSelection();
    updateList();
  }

  $("add").onsubmit = event => {
    event.preventDefault();
    if (!audio) return;
    const start = Math.round(parsePauseValue($("new-start").value) * take.rate);
    const end = Math.round(parsePauseValue($("new-end").value) * take.rate);
    if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end > take.samples.length ||
        end-start < Math.ceil(take.rate*minimumGap)) {
      notify("Informe um intervalo de pelo menos 0,005 s dentro da gravação.");
      return;
    }
    if (cuts.some(cut => start < cut.end && end > cut.start)) {
      notify("O intervalo sobrepõe outro corte. Ajuste ou remova o corte existente.");
      return;
    }
    stopPlayback();
    selected = {start,end,enabled:true,manual:true};
    selected.risk = hasPossibleSpeech(audio,selected);
    cuts.push(selected);
    cuts.sort((a,b) => a.start-b.start);
    clearSelection();
    rebuildCuts();
  };
  for (const edge of ["start","end"]) {
    $("use-"+edge).onclick = () => {
      $("new-"+edge).value = formatSeconds(positionSeconds);
      $("new-"+edge).oninput();
    };
  }
  $("remove").onclick = () => {
    if (!selected) return;
    stopPlayback();
    cuts = cuts.filter(cut => cut !== selected);
    selected = undefined;
    rebuildCuts();
  };

  for (const edge of ["start","end"]) {
    $(edge).onchange = () => {
      if (!selected) return;
      const seconds = $(edge).valueAsNumber;
      if (Number.isFinite(seconds)) {
        stopPlayback();
        updateEdge(selected,edge,Math.round(seconds * take.rate));
      } else refreshSelection();
      updateList();
    };
  }

  const included = () => cuts.filter(cut => cut.enabled);
  function audition(button, edited) {
    if (!selected) return;
    const start = Math.max(0, selected.start - take.rate);
    const end = Math.min(take.samples.length, selected.end + take.rate);
    const cuts = edited ? [{start:selected.start - start,end:selected.end - start}] : [];
    playOrExport(button,{excerpt:{start,end},cuts});
  }
  $("listen").onclick = () => audition($("listen"),true);
  $("listen-original").onclick = () => audition($("listen-original"),false);
  previewButton.onclick = () => {
    if (activePlayer === player && fullPreview) flip(player);
    else playOrExport(previewButton,{cuts:included()});
  };
  $("execute").onclick = () => playOrExport($("execute"),{cuts:included(),execute:true});
  $("export").onclick = () => playOrExport($("export"),{cuts:included()},true);
  $("zoom").oninput = () => {
    draw();
    showPosition(positionSeconds,true);
  };
  function queueDraw() {
    if (!drawing) drawing = requestAnimationFrame(() => {
      drawing = 0;
      draw();
    });
  }
  scroll.onscroll = queueDraw;
  new ResizeObserver(queueDraw).observe(scroll);

  function close() {
    revision++;
    take = audio = selected = undefined;
    cuts = [];
    regions = [];
    scanned = false;
    usedAuto = false;
    rulerKey = "";
    positionSeconds = 0;
    dragging = false;
    gesture = undefined;
    suppressClick = false;
    head.hidden = $("add").hidden = true;
    toggle.disabled = positionField.disabled = progress.disabled = skipBack.disabled = skipForward.disabled = true;
    progress.value = 0;
    clearSelection();
    positionField.value = "0,000";
    $("duration").textContent = "";
    $("regions").replaceChildren();
    $("ruler").replaceChildren();
    canvas.width = 0;
    stopPlayback();
  }

  async function open(record) {
    close();
    take = record;
    const version = revision;
    $("zoom").value = 1;
    scroll.scrollLeft = 0;
    scan.disabled = true;
    refreshSelection();
    updateList();
    try {
      const result = await render(record,false,{inspect:true});
      if (version !== revision) return;
      audio = result.audio;
      scan.disabled = false;
      head.hidden = $("add").hidden = false;
      toggle.disabled = positionField.disabled = progress.disabled = skipBack.disabled = skipForward.disabled = false;
      progress.max = duration().toFixed(3);
      head.setAttribute("aria-valuemax",duration().toFixed(3));
      $("duration").textContent = "/ " + timestamp(duration());
      readPlayer();
      draw();
      updateList();
    } catch {
      if (version === revision) $("summary").textContent = "Não foi possível carregar a forma de onda.";
    }
  }

  return {open,close,refreshPreview,redraw:draw};
}
