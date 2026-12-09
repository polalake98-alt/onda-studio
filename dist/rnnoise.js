import {reduceProfiledNoise, renderFilters} from "./dsp.js";

const modelRate = 48000;
const frameSize = 480;
const modelDelay = 2 * frameSize;
const phases = 256;
const radius = 20;
const taps = 2 * radius;
let modulePromise;

function loadModel() {
  // Only the final treatment worker loads the model.
  modulePromise ??= import("./vendor/rnnoise/model.js").then(({default:createModel}) => createModel());
  return modulePromise;
}

function resample(input, from, to, length = Math.round(input.length * to / from)) {
  if (from === to && length === input.length) return input;
  const result = new Float32Array(length);
  if (!input.length) return result;
  const cutoff = .94 * Math.min(1,to/from);
  const table = new Float32Array(phases*taps);
  for (let phase = 0; phase < phases; phase++) {
    const fraction = phase/phases;
    let sum = 0;
    for (let i = 0; i < taps; i++) {
      const distance = i-radius+1-fraction;
      const argument = Math.PI*cutoff*distance;
      const kernel = argument === 0 ? cutoff : cutoff*Math.sin(argument)/argument;
      const value = kernel*(.5+.5*Math.cos(Math.PI*distance/radius));
      table[phase*taps+i] = value;
      sum += value;
    }
    for (let i = 0; i < taps; i++) table[phase*taps+i] /= sum;
  }
  for (let i = 0; i < length; i++) {
    const x = i*from/to;
    const center = Math.floor(x);
    const index = Math.min(phases-1,Math.floor((x-center)*phases))*taps;
    let sample = 0;
    for (let k = 0; k < taps; k++) {
      const source = Math.max(0,Math.min(input.length-1,center-radius+1+k));
      sample += input[source]*table[index+k];
    }
    result[i] = sample;
  }
  return result;
}

async function suppress(input,rate,strength) {
  if (!strength || !input.length) return input;
  const converted = resample(input,rate,modelRate);
  if (!converted.length) return input;
  const processed = new Float32Array(converted.length);
  const model = await loadModel();
  const state = model._rnnoise_create(0);
  if (!state) throw new Error("Não foi possível iniciar o RNNoise.");
  let frame;
  try {
    frame = model._malloc(frameSize*Float32Array.BYTES_PER_ELEMENT);
    if (!frame) throw new Error("Não foi possível alocar o bloco de áudio.");
    const offset = frame/Float32Array.BYTES_PER_ELEMENT;
    for (let start = 0; start < converted.length+modelDelay; start += frameSize) {
      let heap = model.HEAPF32;
      for (let i = 0; i < frameSize; i++) heap[offset+i] = (converted[start+i] || 0)*32768;
      model._rnnoise_process_frame(state,frame,frame);
      if (start < modelDelay) continue;
      heap = model.HEAPF32;
      const target = start-modelDelay;
      for (let i = 0; i < frameSize && target+i < processed.length; i++) {
        processed[target+i] = heap[offset+i]/32768;
      }
    }
  } finally {
    if (frame) model._free(frame);
    model._rnnoise_destroy(state);
  }
  const restored = resample(processed,modelRate,rate,input.length);
  for (let i = 0; i < restored.length; i++) restored[i] = input[i]+(restored[i]-input[i])*strength;
  return restored;
}

export async function renderFinalFilters(input,rate,settings) {
  const index = settings.findIndex(filter => filter.id === "noise" && filter.enabled && ["rnnoise","rain"].includes(filter.values.method));
  if (index < 0) return renderFilters(input,rate,settings);
  const {method,rnAmount,rainAmount} = settings[index].values;
  const amount = Math.max(0,Math.min(100,method === "rain" ? rainAmount ?? 90 : rnAmount ?? 85))/100;
  const before = index ? renderFilters(input,rate,settings.slice(0,index)) : input;
  let reduced = before;
  if (amount) {
    const prepared = method === "rain" ? reduceProfiledNoise(before,rate,amount) : before;
    reduced = await suppress(prepared,rate,amount);
  }
  const after = settings.slice(index+1);
  return after.length ? renderFilters(reduced,rate,after) : reduced;
}
