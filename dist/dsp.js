export const dbToGain = db => 10 ** (db / 20);

const size = 512;
const hop = size / 2;
const window = Float32Array.from({length:size}, (_, i) => Math.sin(Math.PI * (i + .5) / size));
const bitReverse = Uint16Array.from({length:size}, (_, i) => {
  let reverse = 0;
  for (let bit = 0; bit < 9; bit++) reverse = (reverse << 1) | ((i >> bit) & 1);
  return reverse;
});
const cos = Float32Array.from({length:hop}, (_, i) => Math.cos(2 * Math.PI * i / size));
const sin = Float32Array.from({length:hop}, (_, i) => Math.sin(2 * Math.PI * i / size));

function fft(real, imag, inverse = false) {
  for (let i = 0; i < size; i++) {
    const j = bitReverse[i];
    if (j <= i) continue;
    [real[i], real[j]] = [real[j], real[i]];
    [imag[i], imag[j]] = [imag[j], imag[i]];
  }
  for (let step = 2; step <= size; step *= 2) {
    for (let base = 0; base < size; base += step) {
      for (let k = 0; k < step / 2; k++) {
        const angle = k * size / step;
        const a = base + k;
        const b = a + step / 2;
        const c = cos[angle], s = inverse ? sin[angle] : -sin[angle];
        const r = real[b] * c - imag[b] * s;
        const j = real[b] * s + imag[b] * c;
        real[b] = real[a] - r;
        imag[b] = imag[a] - j;
        real[a] += r;
        imag[a] += j;
      }
    }
  }
}

class NoiseReducer {
  input = new Float32Array(size);
  output = new Float32Array(size);
  real = new Float32Array(size);
  imag = new Float32Array(size);
  floor = new Float32Array(hop + 1);
  smoothing = new Float32Array(hop + 1).fill(1);
  cursor = 0;
  profile = null;

  sample(value, amount) {
    const position = this.cursor % size;
    const next = this.output[position];
    this.output[position] = 0;
    this.input[position] = value;
    this.cursor++;
    if (this.cursor % hop === 0) this.frame(amount);
    return next;
  }

  frame(amount) {
    const {input, output, real, imag, floor, smoothing, cursor} = this;
    for (let i = 0; i < size; i++) real[i] = input[(cursor + i) % size] * window[i];
    imag.fill(0);
    fft(real, imag);
    for (let i = 0; i <= hop; i++) {
      const power = real[i] ** 2 + imag[i] ** 2;
      if (cursor === hop) floor[i] = Math.max(1e-10, Math.min(.0003, power));
      const response = power < floor[i] ? .10 : power < floor[i] * 5 ? .06 : .001;
      floor[i] += (power - floor[i]) * response;
      const estimate = this.profile ? this.profile[i] : floor[i];
      const residual = Math.max(.045, 1 - 1.6 * estimate / (power + 1e-10));
      smoothing[i] = .55 * smoothing[i] + .45 * (1 - amount * (1 - Math.sqrt(residual)));
      real[i] *= smoothing[i];
      imag[i] *= smoothing[i];
      if (i > 0 && i < hop) {
        real[size - i] *= smoothing[i];
        imag[size - i] *= smoothing[i];
      }
    }
    fft(real, imag, true);
    for (let i = 0; i < size; i++) output[(cursor + i) % size] += real[i] * window[i] / size;
  }
}

function estimateNoiseProfile(input,rate) {
  const quietFrames = [];
  const frameCount = Math.floor(input.length/size);
  const stride = Math.max(1,Math.ceil(frameCount/3600));
  for (let frame = 0; frame < frameCount; frame += stride) {
    const start = frame*size;
    let energy = 0;
    for (let i = 0; i < size; i++) energy += input[start+i] ** 2;
    if (energy/size > 1e-10) quietFrames.push({start,energy});
  }
  quietFrames.sort((a,b) => a.energy-b.energy);
  const low = quietFrames[Math.floor(quietFrames.length*.15)]?.energy;
  const high = quietFrames[Math.floor(quietFrames.length*.80)]?.energy;
  const minimum = Math.max(8,Math.ceil(rate*.10/size));
  // If there is no distinct quiet population, keep the adaptive reducer.
  if (quietFrames.length < minimum || high < low*4) return null;
  const candidates = quietFrames.filter(frame => frame.energy <= low*1.8);
  if (candidates.length < minimum) return null;
  const real = new Float32Array(size), imag = new Float32Array(size), profile = new Float32Array(hop+1);
  const step = Math.max(1,Math.ceil(candidates.length/160));
  let used = 0;
  for (let n = 0; n < candidates.length; n += step) {
    const {start} = candidates[n];
    for (let i = 0; i < size; i++) real[i] = input[start+i]*window[i];
    imag.fill(0);
    fft(real,imag);
    for (let i = 0; i <= hop; i++) profile[i] += real[i]**2 + imag[i]**2;
    used++;
  }
  for (let i = 0; i <= hop; i++) profile[i] /= used;
  return profile;
}

export function reduceProfiledNoise(input,rate,amount) {
  const reducer = new NoiseReducer();
  reducer.profile = estimateNoiseProfile(input,rate);
  const output = new Float32Array(input.length);
  for (let i = 0; i < input.length+size; i++) {
    const sample = reducer.sample(input[i] || 0,amount);
    if (i >= size) output[i-size] = sample;
  }
  return output;
}

export const noiseDelay = size;

export class FilterChain {
  constructor(rate, settings) {
    this.rate = rate;
    this.noise = new NoiseReducer();
    this.gate = {power:0, open:false, above:0, below:0, gain:1, detector:0};
    this.compression = 1;
    this.limit = 1;
    this.configure(settings);
  }

  configure(settings) {
    this.settings = settings;
    this.gateActive = false;
    this.stages = settings.filter(filter => filter.enabled).map(filter => {
      const {id, values} = filter;
      switch (id) {
        case "noise": {
          const amount = values.amount / 100;
          return amount ? value => this.noise.sample(value, amount) : null;
        }
        case "gate": {
          if (!values.depth) return null;
          this.gateActive = true;
          const gate = this.gate;
          const opening = dbToGain(values.threshold) ** 2;
          const closing = dbToGain(values.threshold - 5) ** 2;
          const floor = dbToGain(-values.depth);
          const integration = 1 - Math.exp(-1 / (.006 * this.rate));
          const detectorLowpass = 1 - Math.exp(-2 * Math.PI * 2500 / this.rate);
          const confirmation = Math.round(.018 * this.rate);
          const hold = Math.round(values.hold * this.rate / 1000);
          const attack = 1 - Math.exp(-1 / (.003 * this.rate));
          const release = 1 - Math.exp(-1000 / (values.release * this.rate));
          if (!gate.open && gate.power === 0) gate.gain = floor;
          return value => {
            gate.detector += detectorLowpass * (value - gate.detector);
            gate.power += integration * (gate.detector ** 2 - gate.power);
            if (gate.open) {
              gate.below = gate.power < closing ? gate.below + 1 : 0;
              if (gate.below >= hold) {
                gate.open = false;
                gate.above = 0;
              }
            } else {
              gate.above = gate.power >= opening ? gate.above + 1 : 0;
              if (gate.above >= confirmation) {
                gate.open = true;
                gate.below = 0;
              }
            }
            gate.gain += (gate.open ? attack : release) * ((gate.open ? 1 : floor) - gate.gain);
            return value * gate.gain;
          };
        }
        case "gain": {
          const gain = dbToGain(values.gain);
          return value => value * gain;
        }
        case "compressor": {
          const threshold = dbToGain(values.threshold);
          const exponent = 1 / values.ratio - 1;
          const attack = Math.exp(-1000 / (this.rate * values.attack));
          const release = Math.exp(-1000 / (this.rate * values.release));
          return value => {
            const level = Math.abs(value);
            const target = level > threshold ? (level / threshold) ** exponent : 1;
            const coefficient = target < this.compression ? attack : release;
            this.compression = target + coefficient * (this.compression - target);
            return value * this.compression;
          };
        }
        case "limit": {
          const ceiling = dbToGain(values.ceiling);
          const release = Math.exp(-1000 / (this.rate * values.release));
          return value => {
            const target = Math.min(1, ceiling / (Math.abs(value) || 1));
            this.limit = Math.min(target, target + release * (this.limit - target));
            return value * this.limit;
          };
        }
      }
    }).filter(Boolean);
  }

  sample(value) {
    for (const stage of this.stages) value = stage(value);
    return value;
  }
}

export function renderFilters(input, rate, settings) {
  const chain = new FilterChain(rate, settings);
  const delay = settings.some(filter => filter.id === "noise" && filter.enabled && filter.values.amount) ? noiseDelay : 0;
  const output = new Float32Array(input.length);
  for (let i = 0; i < input.length + delay; i++) {
    const value = chain.sample(input[i] || 0);
    if (i >= delay) output[i - delay] = value;
  }
  return output;
}

export function encodeWav(samples, rate) {
  const bytes = samples.length * 3;
  const buffer = new ArrayBuffer(bytes + 44 + (bytes % 2));
  const view = new DataView(buffer);
  const ascii = (position, word) => {
    for (let i = 0; i < word.length; i++) view.setUint8(position + i, word.charCodeAt(i));
  };
  ascii(0, "RIFF");
  view.setUint32(4, buffer.byteLength - 8, true);
  ascii(8, "WAVE");
  ascii(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 3, true);
  view.setUint16(32, 3, true);
  view.setUint16(34, 24, true);
  ascii(36, "data");
  view.setUint32(40, bytes, true);
  for (let i = 0, offset = 44; i < samples.length; i++, offset += 3) {
    const value = Math.max(-8388608, Math.min(8388607, Math.round(samples[i] * 8388608)));
    view.setUint16(offset, value & 0xffff, true);
    view.setUint8(offset + 2, (value >> 16) & 0xff);
  }
  return new Blob([buffer], {type:"audio/wav"});
}
