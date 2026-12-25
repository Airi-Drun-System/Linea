'use strict';
// Extra bass for the two local decks. The embedded service players never enter this graph.
(function(root) {
  const MAX_DB = 12, SHELF_HZ = 95, HEADROOM_CEILING_DB = -2;
  const KNEE = 0.82, CEILING = 0.96;
  function clampDb(value) {
    // Accept only a persisted number or a slider's numeric string; corrupt values bypass the effect.
    if (typeof value !== 'number' && typeof value !== 'string') return 0;
    const n = Number(value);
    return Number.isFinite(n) ? Math.max(0, Math.min(MAX_DB, Math.round(n))) : 0;
  }
  function label(value) {
    const db = clampDb(value);
    return db ? '+' + db + ' дБ' : '0 дБ';
  }
  function peakOf(song) {
    if (typeof songPeakDb === 'function') return songPeakDb(song);
    const peak = song?.loudV2?.peakDb ?? song?.loud?.[1];
    return Number.isFinite(peak) ? peak : null;
  }
  function headroomDb(boost, eq, baseDb, peakDb) {
    boost = clampDb(boost);
    if (!boost) return 0;
    // Reserve as much headroom as predicted from the input sample peak and stacked positive filters,
    // but don't cancel the bass boost itself (minimum 35% of the requested low-band gain remains).
    // The shared soft ceiling below handles rare excess peaks and crossfades, not a hard trim.
    const p = Number.isFinite(peakDb) ? peakDb : 0;
    const eqUp = (Array.isArray(eq) ? eq.slice(0, 3) : []).reduce((a, x) => a + (Number.isFinite(x) ? Math.max(0, x) : 0), 0);
    const base = Number.isFinite(baseDb) ? baseDb : 0;
    const reserve = Math.min(boost * 0.65, Math.max(0, p + eqUp + base + boost - HEADROOM_CEILING_DB));
    return -reserve;
  }
  // Sample-peak guard, not an EBU true-peak meter. Unity up to a soft knee and a continuously
  // differentiable exponential shoulder; ceiling leaves a small digital output margin.
  function softCeiling(x) {
    if (!Number.isFinite(x)) return 0;
    const a = Math.abs(x);
    if (a <= KNEE) return x;
    return Math.sign(x) * (CEILING - (CEILING - KNEE) * Math.exp(-(a - KNEE) / (CEILING - KNEE)));
  }
  function softCurve(size = 8193) {
    const curve = new Float32Array(size);
    for (let i = 0; i < size; i++) curve[i] = softCeiling(4 * i / (size - 1) - 2);
    return curve;
  }
  function ramp(param, target, now, tc) {
    // Retain the value at the change point rather than scheduling overlapping gain changes.
    if (typeof param.cancelAndHoldAtTime === 'function') param.cancelAndHoldAtTime(now);
    else param.cancelScheduledValues(now);
    if (tc > 0) param.setTargetAtTime(target, now, tc);
    else param.setValueAtTime(target, now);
  }
  function createGuard(ctx, destination) {
    const input = ctx.createGain(), dry = ctx.createGain(), wet = ctx.createGain();
    const pre = ctx.createGain(), shaper = ctx.createWaveShaper();
    dry.gain.value = 1; wet.gain.value = 0; pre.gain.value = 0.5;
    shaper.curve = softCurve(); shaper.oversample = 'none';
    input.connect(dry); dry.connect(destination);
    input.connect(pre); pre.connect(shaper); shaper.connect(wet); wet.connect(destination);
    let enabled = false;
    return {
      input,
      setEnabled(on, now, tc = 0.1) {
        on = !!on;
        if (on === enabled) return;
        enabled = on;
        // Bring the guard in before the shelf grows. On bypass, keep the guard until the shelf settles.
        const start = now + (!on && tc > 0 ? 5 * tc : 0);
        for (const [param, target] of [[dry.gain, on ? 0 : 1], [wet.gain, on ? 1 : 0]]) {
          if (typeof param.cancelAndHoldAtTime === 'function') param.cancelAndHoldAtTime(now);
          else param.cancelScheduledValues(now);
          if (tc > 0) param.setTargetAtTime(target, start, 0.008);
          else param.setValueAtTime(target, now);
        }
      },
    };
  }
  const api = Object.freeze({MAX_DB, SHELF_HZ, KNEE, CEILING, clampDb, label, peakOf, headroomDb, softCeiling, softCurve, ramp, createGuard});
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LNBassFx = api;
})(typeof window !== 'undefined' ? window : globalThis);
