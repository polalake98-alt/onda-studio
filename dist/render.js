import {encodeWav} from "./dsp.js";
import {renderFinalFilters} from "./rnnoise.js";

import {inspectAudio, spliceAudio} from "./pauses-dsp.js";

async function handle({data:{id, samples, rate, settings, inspect, overview, cuts, excerpt, fadeMs, execute}}) {
  try {
    if (overview) {
      const count = Math.min(640,samples.length);
      const peaks = new Float32Array(count*2);
      for (let bucket = 0; bucket < count; bucket++) {
        const from = Math.floor(bucket*samples.length/count);
        const to = Math.floor((bucket+1)*samples.length/count);
        let low = 0, high = 0;
        for (let i = from; i < to; i++) {
          const sample = samples[i];
          if (sample < low) low = sample;
          if (sample > high) high = sample;
        }
        peaks[bucket*2] = low;
        peaks[bucket*2+1] = high;
      }
      self.postMessage({id,peaks},[peaks.buffer]);
      return;
    }
    if (inspect) {
      const audio = inspectAudio(samples, rate);
      self.postMessage({id, audio},[audio.levels.buffer,audio.peaks.buffer,audio.activity.buffer]);
      return;
    }
    // Filter in original time so the noise profile has the same context in preview and export.
    let output = settings ? await renderFinalFilters(samples,rate,settings) : samples;
    let originalEnergy = 0, energy = 0;
    if (settings) {
      for (let i = 0; i < output.length; i++) {
        originalEnergy += samples[i] ** 2;
        energy += Math.max(-1,Math.min(1,output[i])) ** 2;
      }
    }
    if (excerpt) output = output.subarray(excerpt.start,excerpt.end);
    if (cuts?.length) output = spliceAudio(output,rate,cuts,fadeMs);
    if (execute) {
      self.postMessage({id,samples:output},[output.buffer]);
      return;
    }
    const wav = encodeWav(output,rate);
    self.postMessage({id, wav, level:energy && originalEnergy ? Math.sqrt(energy / originalEnergy) : 1});
  } catch (error) {
    self.postMessage({id, error:error.message});
  }
}
let queue = Promise.resolve();
self.onmessage = event => { queue = queue.then(() => handle(event)); };
