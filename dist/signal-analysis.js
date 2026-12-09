export const METER_WINDOW_FRAMES = 1536;

const LOWEST_DB = -115;
const HISTORY_SECONDS = 8;
const MINIMUM_SECONDS = .8;

export class SignalAnalysis {
  constructor(rate) {
    this.readings = new Int16Array(Math.ceil(rate * HISTORY_SECONDS / METER_WINDOW_FRAMES));
    this.histogram = new Uint16Array(1 - LOWEST_DB);
    this.minimumReadings = Math.ceil(rate * MINIMUM_SECONDS / METER_WINDOW_FRAMES);
    this.reset();
  }

  reset() {
    this.readings.fill(-1);
    this.histogram.fill(0);
    this.position = 0;
    this.count = 0;
  }

  push(rms) {
    const previous = this.readings[this.position];
    if (previous >= 0) {
      this.histogram[previous]--;
      this.count--;
    }
    let bin = -1;
    // Digital silence has no measurable floor and ages older readings out of the window.
    if (rms > 0 && Number.isFinite(rms)) {
      const db = Math.max(LOWEST_DB, Math.min(0, Math.round(20 * Math.log10(rms))));
      bin = db - LOWEST_DB;
      this.histogram[bin]++;
      this.count++;
    }
    this.readings[this.position] = bin;
    this.position = (this.position + 1) % this.readings.length;
  }

  percentile(fraction) {
    let rank = Math.max(1, Math.ceil(this.count * fraction));
    for (let bin = 0; bin < this.histogram.length; bin++) {
      rank -= this.histogram[bin];
      if (rank <= 0) return bin + LOWEST_DB;
    }
  }

  estimate() {
    if (this.count < this.minimumReadings) return {};
    const floor = this.percentile(.2);
    const signal = this.percentile(.85);
    const separation = signal - floor;
    const steadyFloor = this.percentile(.35) - floor <= 5;
    if (!steadyFloor) return {};
    if (separation >= 10) return {floor, snr:separation};
    if (signal <= -42 && separation <= 5) return {floor};
    return {};
  }
}
