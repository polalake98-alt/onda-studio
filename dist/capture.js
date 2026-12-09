import {FilterChain} from "./dsp.js";
import {METER_WINDOW_FRAMES} from "./signal-analysis.js";

class StudioCapture extends AudioWorkletProcessor {
  constructor(options) {
    super();
    this.chain = new FilterChain(sampleRate, options.processorOptions.settings);
    this.batch = new Float32Array(8192);
    this.used = 0;
    this.mode = "idle";
    this.signal = "filtered";
    this.frames = 0;
    this.wave = new Float32Array(METER_WINDOW_FRAMES / 32);
    this.waveIndex = 0;
    this.wavePeak = 0;
    this.filteredPeak = 0;
    this.power = 0;
    this.filteredPower = 0;
    this.peak = 0;
    this.inputClips = 0;
    this.port.onmessage = ({data}) => {
      switch (data.type) {
        case "settings": this.chain.configure(data.settings); break;
        case "signal": this.signal = data.signal; break;
        case "start": this.mode = "recording"; break;
        case "pause": this.mode = "paused"; this.flush(); break;
        case "stop":
          this.mode = "idle";
          this.flush();
          this.port.postMessage({type:"finished"});
          break;
      }
    };
  }

  flush() {
    if (!this.used) return;
    const samples = this.batch.slice(0, this.used);
    this.port.postMessage({type:"samples", samples}, [samples.buffer]);
    this.used = 0;
  }

  process(inputs, outputs) {
    const input = inputs[0][0];
    const output = outputs[0][0];
    if (!input || !output) return true;
    for (let i = 0; i < input.length; i++) {
      const sample = input[i];
      const filtered = this.chain.sample(sample);
      const magnitude = Math.abs(sample);
      output[i] = this.signal === "raw" ? sample : Math.max(-1, Math.min(1, filtered));
      this.peak = Math.max(this.peak, magnitude);
      this.filteredPeak = Math.max(this.filteredPeak, Math.abs(filtered));
      this.power += sample ** 2;
      this.filteredPower += filtered ** 2;
      if (magnitude >= .999) this.inputClips++;
      if (magnitude > Math.abs(this.wavePeak)) this.wavePeak = sample;
      if (++this.frames % 32 === 0) {
        this.wave[this.waveIndex++] = this.wavePeak;
        this.wavePeak = 0;
      }
      if (this.waveIndex === this.wave.length) {
        this.port.postMessage({
          type:"meter", peak:this.peak, filteredPeak:this.filteredPeak,
          rms:Math.sqrt(this.power / this.frames), filteredRms:Math.sqrt(this.filteredPower / this.frames),
          inputClips:this.inputClips, wave:this.wave,
          gate:this.chain.gateActive ? this.chain.gate.open : null
        });
        this.frames = 0;
        this.waveIndex = 0;
        this.peak = 0;
        this.filteredPeak = 0;
        this.power = 0;
        this.filteredPower = 0;
        this.inputClips = 0;
      }
      if (this.mode === "recording") {
        this.batch[this.used++] = sample;
        if (this.used === this.batch.length) this.flush();
      }
    }
    return true;
  }
}

registerProcessor("studio-capture", StudioCapture);
