export function inspectAudio(samples, rate) {
  const frame = Math.max(1, Math.round(rate * .005));
  const count = Math.ceil(samples.length / frame);
  const levels = new Float32Array(count);
  const peaks = new Float32Array(count * 2);
  const histogram = new Uint32Array(121);
  const windowFrames = Math.max(1, Math.round(4 * rate / frame));
  const windowHistogram = new Uint32Array(121);
  const noiseFloor = new Int8Array(Math.ceil(count / windowFrames));
  const dcStep = 1 - Math.exp(-2 * Math.PI * 75 / rate);
  let dc = samples[0] || 0;
  function percentile(bins, total, fraction) {
    const target = Math.floor(total * fraction);
    let seen = 0;
    for (let i = 0; i < bins.length; i++) {
      seen += bins[i];
      if (seen > target) return i - 120;
    }
    return -120;
  }
  for (let i = 0; i < count; i++) {
    let min = 0, max = 0, energy = 0;
    const end = Math.min(samples.length, (i + 1) * frame);
    for (let n = i * frame; n < end; n++) {
      const value = samples[n];
      min = Math.min(min, value);
      max = Math.max(max, value);
      dc += dcStep * (value - dc);
      energy += (value - dc) ** 2;
    }
    peaks[2 * i] = min;
    peaks[2 * i + 1] = max;
    const level = 10 * Math.log10(Math.max(1e-12, energy / (end - i * frame)));
    levels[i] = level;
    const bin = Math.min(120, Math.max(0, Math.round(level) + 120));
    histogram[bin]++;
    windowHistogram[bin]++;
    if ((i + 1) % windowFrames === 0 || i + 1 === count) {
      const size = (i % windowFrames) + 1;
      noiseFloor[Math.floor(i / windowFrames)] = percentile(windowHistogram,size,.18);
      windowHistogram.fill(0);
    }
  }
  const loud = percentile(histogram,count,.85);
  const broadFloor = percentile(histogram,count,.18);
  const briefFloor = percentile(histogram,count,.08);
  const quiet = loud - broadFloor < 15 && loud - briefFloor >= 15 ? briefFloor : broadFloor;
  const autoThreshold = quiet > -95 && loud - quiet >= 15 ?
    Math.min(-32, Math.max(-78, Math.min(quiet + 6, loud - 12))) : -45;
  const activity = new Uint32Array(count + 1);
  const peakLimit = 10 ** ((autoThreshold + 10) / 20);
  for (let i = 0; i < count; i++) {
    const active = levels[i] >= autoThreshold ||
      Math.max(-peaks[2 * i], peaks[2 * i + 1]) >= peakLimit;
    activity[i + 1] = activity[i] + Number(active);
  }
  return {frame, levels, peaks, autoThreshold, activity, noiseFloor, windowFrames, quiet};
}

export function suggestCuts(audio, length, rate, threshold, minimum, retain, automatic = false) {
  const {levels, frame} = audio;
  const cuts = [];
  let firstQuiet = -1;
  let lastQuiet = -1;
  const briefNoise = automatic ? Math.floor(rate * Math.min(.025,minimum / 5) / frame) : 0;
  const tail = Math.round(retain * rate * .6);
  const lead = Math.round(retain * rate) - tail;
  const minLength = Math.round(minimum * rate);
  const minCut = Math.ceil(rate * .005);

  for (let i = 0; i <= levels.length; i++) {
    const local = automatic ? audio.noiseFloor[Math.floor(i / audio.windowFrames)] : undefined;
    const offset = local !== undefined && audio.quiet > -95 && local > -95 ?
      Math.max(-6, Math.min(6, (local - audio.quiet) * .65)) : 0;
    const limit = threshold + offset - (firstQuiet === -1 ? 2 : 0);
    if (i < levels.length && levels[i] < limit) {
      if (firstQuiet === -1) firstQuiet = i;
      lastQuiet = i;
      continue;
    }
    if (firstQuiet === -1) continue;
    if (i < levels.length && i - lastQuiet <= briefNoise && levels[i] < limit + 10) continue;
    const start = firstQuiet * frame;
    const end = Math.min(length, (lastQuiet + 1) * frame);
    if (end - start >= minLength && end - start - tail - lead >= minCut && end - start < length) {
      cuts.push({start:start + tail, end:end - lead, enabled:true});
    }
    firstQuiet = -1;
  }
  return cuts;
}

export function hasPossibleSpeech(audio, cut) {
  const start = Math.floor(cut.start / audio.frame);
  const end = Math.min(audio.levels.length, Math.ceil(cut.end / audio.frame));
  return audio.activity[end] > audio.activity[start];
}

export function parsePauseValue(value) {
  const text = value.trim();
  if (!/^[+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)$/.test(text)) return NaN;
  return Number(text.replace(",","."));
}

export function spliceAudio(samples, rate, cuts, fadeMs = 12) {
  const length = samples.length - cuts.reduce((sum, cut) => sum + cut.end - cut.start, 0);
  const result = new Float32Array(length);
  let source = 0, cursor = 0;
  const fadeSamples = Math.round(rate * fadeMs / 1000);
  for (let i = 0; i <= cuts.length; i++) {
    const end = cuts[i]?.start ?? samples.length;
    const segment = samples.subarray(source,end);
    result.set(segment,cursor);
    if (i > 0) {
      const previous = cuts[i - 1];
      const fade = Math.min(fadeSamples,segment.length,previous.end - previous.start);
      for (let n = 0; n < fade; n++) {
        const weight = .5 - .5 * Math.cos(Math.PI * (n + 1) / (fade + 1));
        // Blend the continuation of the outgoing audio into the new start.
        // The overlap borrows from inside the cut, so duration stays exact.
        result[cursor + n] = samples[previous.start + n] * (1 - weight) + segment[n] * weight;
      }
    }
    cursor += segment.length;
    source = cuts[i]?.end ?? samples.length;
  }
  return result;
}

export function playbackSegments(start, end, cuts, rate) {
  const segments = [];
  let source = start, cursor = 0;
  for (const cut of [...cuts, {start:end-start,end:end-start}]) {
    const stop = start + cut.start;
    if (stop > source) {
      segments.push({start:source/rate,end:stop/rate,at:cursor/rate});
      cursor += stop-source;
    }
    source = start + cut.end;
  }
  return segments;
}

export function originalTime(segments, time) {
  for (const segment of segments) {
    if (time < segment.at + segment.end - segment.start) return segment.start + Math.max(0,time-segment.at);
  }
  return segments.at(-1)?.end ?? 0;
}

export function previewTime(segments, time) {
  for (const segment of segments) {
    if (time < segment.end) return segment.at + Math.max(0,time-segment.start);
  }
  const last = segments.at(-1);
  return last ? last.at + last.end - last.start : 0;
}
