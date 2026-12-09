const presets = [
  {id:"onda", name:"Onda", accent:"#a99aff", background:"#101116", pattern:"solid"},
  {id:"grafite", name:"Grafite", accent:"#aabfd9", background:"#13161a", pattern:"grid"},
  {id:"mare", name:"Maré", accent:"#78d7bc", background:"#0d1b1c", pattern:"gradient"},
  {id:"ambar", name:"Âmbar", accent:"#ffc481", background:"#1c1512", pattern:"gradient"}
];
const original = presets[0];
const currentKey = "onda.appearance";
const presetsKey = "onda.appearance-presets";
const patterns = new Set(["solid","gradient","grid"]);
const defaultWaveform = {
  live:"#a396ff", liveGrid:"#292d42", edit:"#c0b4ff", editLower:"#9484e8",
  editGrid:"#36384c", track:"#c1b2ff", trackGrid:"#565073"
};
export const waveformColors = {...defaultWaveform};

function readStorage(key) {
  try { return JSON.parse(localStorage.getItem(key) || "null"); }
  catch { return null; }
}

function readColor(value, fallback) {
  return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : fallback;
}

function normalize(config) {
  return {
    accent:readColor(config?.accent,original.accent),
    background:readColor(config?.background,original.background),
    pattern:patterns.has(config?.pattern) ? config.pattern : original.pattern
  };
}

function readPresets() {
  const stored = readStorage(presetsKey);
  if (!Array.isArray(stored)) return [];
  return stored.filter(item => typeof item?.id === "string" && item.id.startsWith("custom-") &&
    typeof item.name === "string" && item.name.trim()).map(item => ({
    ...normalize(item), id:item.id, name:item.name.trim().slice(0,80)
  }));
}

const channels = color => [1,3,5].map(offset => parseInt(color.slice(offset,offset + 2),16));

function mix(first, second, share) {
  const other = channels(second);
  return "#" + channels(first).map((channel,index) =>
    Math.round(channel + (other[index] - channel) * share).toString(16).padStart(2,"0")).join("");
}

function luminance(color) {
  const [red,green,blue] = channels(color).map(channel => {
    const ratio = channel / 255;
    return ratio <= .04045 ? ratio / 12.92 : ((ratio + .055) / 1.055) ** 2.4;
  });
  return .2126 * red + .7152 * green + .0722 * blue;
}

function contrast(first, second) {
  const a = luminance(first), b = luminance(second);
  return (Math.max(a,b) + .05) / (Math.min(a,b) + .05);
}

function readableInk(background) {
  return contrast(background,"#000000") >= contrast(background,"#ffffff") ? "#000000" : "#ffffff";
}

function readableAccent(accent, background) {
  let result = accent;
  while (contrast(result,background) < 4.5) result = mix(result,"#ffffff",.25);
  return result;
}

function applyColors(look) {
  const root = document.documentElement;
  const customized = look.accent !== original.accent || look.background !== original.background;
  const panel = mix("#1a1c26",look.background,.12);
  const accentText = readableAccent(look.accent,panel);
  const pageInk = readableInk(look.background);
  const buttonInk = readableInk(look.accent);
  const muted = mix(pageInk,look.background,.19);
  let patternTint = mix(look.background,look.accent,.13);
  if (contrast(pageInk,patternTint) < 4.5) {
    patternTint = mix(look.background,pageInk === "#ffffff" ? "#000000" : "#ffffff",.12);
  }
  const pageMuted = contrast(muted,look.background) >= 4.5 && contrast(muted,patternTint) >= 4.5 ? muted : pageInk;
  const tokens = {
    "appearance-background":look.background,
    "appearance-accent":look.accent,
    "appearance-text":accentText,
    "appearance-button-ink":buttonInk,
    "appearance-button-hover":mix(look.accent,buttonInk === "#ffffff" ? "#000000" : "#ffffff",.15),
    "appearance-page-ink":pageInk,
    "appearance-page-muted":pageMuted,
    "appearance-pattern-tint":patternTint
  };
  for (const [name,value] of Object.entries(tokens)) root.style.setProperty("--" + name,value);
  root.dataset.appearanceColors = customized ? "custom" : "original";
  root.dataset.backgroundPattern = look.pattern;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content",look.background);

  Object.assign(waveformColors,customized ? {
    live:accentText, liveGrid:mix(panel,accentText,.12), edit:mix(accentText,"#ffffff",.12),
    editLower:mix(accentText,panel,.2), editGrid:mix(panel,accentText,.18),
    track:mix(accentText,"#ffffff",.12), trackGrid:mix(panel,accentText,.36)
  } : defaultWaveform);
}

export function initializeAppearance({askName, onChange}) {
  const $ = id => document.getElementById("appearance-" + id);
  const dialog = $("dialog");
  const accent = $("accent");
  const background = $("background");
  const pattern = $("pattern");
  const savedSelect = $("saved-select");
  const message = $("message");
  const stored = readStorage(currentKey);
  let activeId = stored ? stored.id : original.id;
  let look = normalize(stored);
  let saved = readPresets();

  const buttons = presets.map(preset => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "appearance-preset";
    button.style.setProperty("--preview-background",preset.background);
    button.style.setProperty("--preview-accent",preset.accent);
    const sample = document.createElement("span");
    sample.className = "appearance-preview";
    sample.dataset.pattern = preset.pattern;
    sample.setAttribute("aria-hidden","true");
    const name = document.createElement("span");
    name.textContent = preset.name;
    button.append(sample,name);
    button.onclick = () => selectPreset(preset);
    return {button,preset};
  });
  $("presets").replaceChildren(...buttons.map(({button}) => button));

  function showStatus(text) {
    message.textContent = text;
    message.hidden = !text;
  }

  function saveCurrent() {
    try {
      localStorage.setItem(currentKey,JSON.stringify({...look,id:activeId}));
    } catch {
      showStatus("O visual está em uso nesta sessão. Não foi possível salvar a preferência.");
    }
  }

  function renderSaved() {
    const choices = [{name:"Escolher um preset",id:""},...saved];
    savedSelect.replaceChildren(...choices.map(choice => {
      const option = document.createElement("option");
      option.value = choice.id;
      option.textContent = choice.name;
      return option;
    }));
    $("saved").hidden = !saved.length;
  }

  function refresh() {
    applyColors(look);
    const selected = [...presets,...saved].find(preset => preset.id === activeId);
    $("current").textContent = selected?.name || "Visual personalizado";
    for (const {button,preset} of buttons) button.setAttribute("aria-pressed",String(preset.id === activeId));
    accent.value = look.accent;
    background.value = look.background;
    pattern.value = look.pattern;
    $("accent-value").textContent = look.accent.toUpperCase();
    $("background-value").textContent = look.background.toUpperCase();
    savedSelect.value = saved.some(preset => preset.id === activeId) ? activeId : "";
    $("remove").disabled = !savedSelect.value;
    onChange();
  }

  function selectPreset(preset) {
    activeId = preset.id;
    look = normalize(preset);
    showStatus("");
    refresh();
    saveCurrent();
  }

  function updateSetting(key,value) {
    if (look[key] === value) return;
    look = normalize({...look,[key]:value});
    activeId = "";
    showStatus("");
    refresh();
  }

  function persistPresets(next) {
    try {
      localStorage.setItem(presetsKey,JSON.stringify(next));
      saved = next;
      renderSaved();
      return true;
    } catch {
      showStatus("Não foi possível salvar a lista de presets visuais.");
      return false;
    }
  }

  for (const [node,key] of [[accent,"accent"],[background,"background"]]) {
    node.oninput = () => updateSetting(key,node.value);
    node.onchange = () => {
      updateSetting(key,node.value);
      saveCurrent();
    };
  }
  pattern.onchange = () => {
    updateSetting("pattern",pattern.value);
    saveCurrent();
  };
  savedSelect.onchange = () => {
    const preset = saved.find(preset => preset.id === savedSelect.value);
    if (preset) selectPreset(preset);
    else $("remove").disabled = true;
  };
  $("save").onclick = async () => {
    const name = await askName("Salvar preset visual");
    if (!name) return;
    const preset = {...look,id:"custom-" + crypto.randomUUID(),name};
    if (!persistPresets([...readPresets(),preset])) return;
    selectPreset(preset);
    if (message.hidden) showStatus("Preset visual salvo.");
  };
  $("remove").onclick = () => {
    const id = savedSelect.value;
    if (!id || !persistPresets(readPresets().filter(preset => preset.id !== id))) return;
    if (activeId === id) activeId = "";
    showStatus("Preset visual removido.");
    refresh();
    saveCurrent();
    $("save").focus();
  };
  $("reset").onclick = () => selectPreset(original);
  document.getElementById("open-appearance").onclick = () => {
    saved = readPresets();
    renderSaved();
    refresh();
    dialog.showModal();
  };
  dialog.addEventListener("close",saveCurrent);
  renderSaved();
  refresh();
}
