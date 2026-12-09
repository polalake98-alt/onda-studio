import {waveformColors} from "./appearance.js";

const PAGE_SIZE = 4;
const DIVISIONS = 5;

function timecode(seconds) {
  const rounded = Math.round(seconds*10);
  const minutes = Math.floor(rounded/600);
  const whole = Math.floor(rounded/10)%60;
  const fraction = rounded%10;
  return minutes + ":" + String(whole).padStart(2,"0") + (fraction ? "," + fraction : "");
}

function timelineStep(seconds) {
  const raw = Math.max(.1,seconds/DIVISIONS);
  const power = 10**Math.floor(Math.log10(raw));
  return [1,2,2.5,5,10].find(unit => unit*power >= raw)*power;
}

function paintWave(canvas, peaks) {
  const ratio = Math.min(2,window.devicePixelRatio || 1);
  const width = Math.round(canvas.clientWidth*ratio);
  const height = Math.round(canvas.clientHeight*ratio);
  if (!width || !height) return;
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) return;
  const middle = height/2;
  context.strokeStyle = waveformColors.trackGrid;
  context.lineWidth = ratio;
  context.beginPath();
  context.moveTo(0,middle);
  context.lineTo(width,middle);
  context.stroke();
  if (!peaks?.length) return;

  const buckets = peaks.length/2;
  const pixels = Math.max(1,Math.round(width/ratio));
  const range = middle*.87;
  context.strokeStyle = waveformColors.track;
  context.beginPath();
  for (let x = 0; x < pixels; x++) {
    const start = Math.floor(x*buckets/pixels);
    const end = Math.ceil((x+1)*buckets/pixels);
    let low = 0, high = 0;
    for (let index = start; index < end; index++) {
      low = Math.min(low,peaks[index*2]);
      high = Math.max(high,peaks[index*2+1]);
    }
    context.moveTo((x+.5)*ratio,middle-Math.sqrt(high)*range);
    context.lineTo((x+.5)*ratio,middle+Math.sqrt(-low)*range);
  }
  context.stroke();
}

export function createTrackView({list, load, render, edit, notify, icon}) {
  const $ = id => document.getElementById(id);
  const status = $("track-status");
  const scroll = $("track-scroll");
  const rowsNode = $("track-rows");
  const ruler = $("track-ticks");
  const pages = $("track-pages");
  const previous = $("track-previous");
  const next = $("track-next");
  const player = $("track-audio");
  let takes = [];
  let page = 0, revision = 0, playback = 0, animation = 0;
  let active, url;

  const resize = new ResizeObserver(entries => {
    for (const {target} of entries) {
      const row = visibleRows.get(target);
      if (row) paintWave(target,row.peaks);
    }
  });
  const visibleRows = new Map();

  function updatePosition(row, position) {
    row.position = Math.max(0,Math.min(row.take.duration,position));
    row.cursor.style.setProperty("--cursor",(100*row.position/row.take.duration) + "%");
    row.slider.value = row.position;
    row.slider.setAttribute("aria-valuetext",timecode(row.position));
  }

  function paintPlaying(row, playing) {
    row.element.classList.toggle("is-playing",playing);
    row.play.innerHTML = icon(playing ? "play-pause" : "play");
    row.play.setAttribute("aria-label",(playing ? "Pausar " : "Ouvir ")+row.take.name);
  }

  function animate() {
    animation = 0;
    if (!active || player.paused) return;
    updatePosition(active,player.currentTime);
    animation = requestAnimationFrame(animate);
  }

  function stop() {
    playback++;
    if (animation) cancelAnimationFrame(animation);
    animation = 0;
    if (active) {
      paintPlaying(active,false);
      active.play.disabled = false;
    }
    active = undefined;
    player.pause();
    if (url) {
      player.removeAttribute("src");
      player.load();
      URL.revokeObjectURL(url);
      url = undefined;
    }
  }

  player.addEventListener("play", () => {
    if (!active) return;
    if (!animation) animate();
    paintPlaying(active,true);
  });
  player.addEventListener("pause", () => {
    if (active) paintPlaying(active,false);
  });
  player.addEventListener("ended", () => {
    if (active) updatePosition(active,0);
  });

  async function play(row) {
    if (row === active && url) {
      if (player.paused) {
        try { await player.play(); }
        catch { notify("Não foi possível reproduzir a faixa."); }
      } else player.pause();
      return;
    }
    stop();
    const current = playback;
    active = row;
    row.play.disabled = true;
    try {
      const take = await load(row.take.id);
      if (current !== playback) return;
      if (!take) throw new Error("Faixa indisponível");
      const {wav} = await render(take,false);
      if (current !== playback) return;
      url = URL.createObjectURL(wav);
      player.src = url;
      player.currentTime = row.position;
      await player.play();
    } catch {
      if (current === playback) notify(url ? "Clique em ouvir para iniciar a reprodução." : "Não foi possível carregar a faixa.");
    } finally {
      if (current === playback) row.play.disabled = false;
    }
  }

  function clearRows() {
    resize.disconnect();
    visibleRows.clear();
    rowsNode.replaceChildren();
  }

  function makeRow(take, extent) {
    const element = document.createElement("div");
    element.className = "track-row";
    element.innerHTML = '<div class="track-info track-row-controls">' +
      '<button class="button secondary track-play" type="button"></button>' +
      '<div><strong class="track-name"></strong><div class="track-meta"></div></div>' +
      '<button class="track-edit" type="button">Ouvir e editar</button></div>' +
      '<div class="track-lane"><div class="track-clip"><canvas aria-hidden="true"></canvas>' +
      '<span class="track-cursor" aria-hidden="true"></span><input type="range" min="0" step="any" value="0">' +
      '</div></div>';
    const clip = element.querySelector(".track-clip");
    const row = {
      element,take,position:0,canvas:clip.querySelector("canvas"),cursor:clip.querySelector(".track-cursor"),
      slider:clip.querySelector("input"),play:element.querySelector(".track-play")
    };
    const name = element.querySelector(".track-name");
    name.textContent = name.title = take.name;
    const meta = element.querySelector(".track-meta");
    meta.textContent = meta.title = timecode(take.duration) + " · " + (take.rate/1000).toLocaleString("pt-BR") + " kHz";
    clip.style.setProperty("--clip-width",(100*take.duration/extent) + "%");
    updatePosition(row,0);
    row.slider.max = take.duration;
    row.slider.setAttribute("aria-label","Posição em "+take.name);
    row.slider.oninput = () => {
      const position = Number(row.slider.value);
      updatePosition(row,position);
      if (row === active && url) player.currentTime = position;
    };
    row.slider.onkeydown = event => {
      if (!["ArrowLeft","ArrowRight","Home","End"].includes(event.key)) return;
      event.preventDefault();
      const delta = (event.key === "ArrowLeft" ? -.1 : .1)*(event.shiftKey ? 10 : 1);
      updatePosition(row,event.key === "Home" ? 0 : event.key === "End" ? take.duration : row.position+delta);
      if (row === active && url) player.currentTime = row.position;
    };
    row.play.onclick = () => play(row);
    paintPlaying(row,false);
    element.querySelector(".track-edit").onclick = async event => {
      const button = event.currentTarget;
      const current = revision;
      button.disabled = true;
      try {
        const recording = await load(take.id);
        if (revision !== current) return;
        if (!recording) throw new Error("Faixa indisponível");
        stop();
        edit(recording);
      } catch {
        if (revision === current) notify("Não foi possível abrir a gravação.");
      } finally {
        button.disabled = false;
      }
    };
    rowsNode.append(element);
    visibleRows.set(row.canvas,row);
    resize.observe(row.canvas);
    return row;
  }

  async function showPage() {
    const current = ++revision;
    stop();
    clearRows();
    const from = page*PAGE_SIZE;
    const items = takes.slice(from,from+PAGE_SIZE);
    const step = timelineStep(Math.max(...items.map(take => take.duration)));
    ruler.replaceChildren();
    for (let tick = 0; tick <= DIVISIONS; tick++) {
      const label = document.createElement("span");
      if (tick < DIVISIONS) label.style.left = tick*100/DIVISIONS + "%";
      label.textContent = timecode(tick*step);
      ruler.append(label);
    }
    scroll.scrollLeft = 0;
    scroll.hidden = false;
    status.hidden = true;
    pages.hidden = takes.length <= PAGE_SIZE;
    previous.disabled = page === 0;
    next.disabled = from+PAGE_SIZE >= takes.length;
    $("track-page-label").textContent = (from+1) + "–" + (from+items.length) + " de " + takes.length + " gravações";
    const rows = items.map(take => makeRow(take,step*DIVISIONS));

    for (const row of rows) {
      try {
        const take = await load(row.take.id);
        if (revision !== current) return;
        if (!take) continue;
        const {peaks} = await render(take,false,{overview:true});
        if (revision !== current) return;
        row.peaks = peaks;
        paintWave(row.canvas,peaks);
      } catch {
        if (revision !== current) return;
        row.canvas.title = "Forma de onda indisponível";
      }
    }
  }

  function close() {
    revision++;
    stop();
    resize.disconnect();
    visibleRows.clear();
    takes = [];
  }

  async function open() {
    close();
    clearRows();
    scroll.hidden = pages.hidden = true;
    const current = revision;
    status.hidden = false;
    status.textContent = "Carregando faixas…";
    try {
      const entries = await list();
      if (revision !== current) return;
      takes = entries;
      if (!takes.length) {
        status.innerHTML = "<strong>Nenhuma gravação salva</strong>Finalize uma gravação para ver a faixa aqui.";
        return;
      }
      page = 0;
      await showPage();
    } catch {
      if (revision === current) status.textContent = "Não foi possível carregar as faixas.";
    }
  }

  previous.onclick = () => { if (page > 0) {page--; showPage();} };
  next.onclick = () => { if ((page+1)*PAGE_SIZE < takes.length) {page++; showPage();} };
  function redraw() {
    for (const [canvas,row] of visibleRows) paintWave(canvas,row.peaks);
  }

  return {open,close,redraw};
}
