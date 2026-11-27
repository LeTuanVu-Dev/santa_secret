// Tiny Web Audio synth for the reveal (no audio files). Muted by default; opt-in only.

type Ctx = AudioContext;

function tone(ctx: Ctx, at: number, freq: number, dur: number, gain: number, type: OscillatorType = 'sine') {
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, at);
  g.gain.setValueAtTime(0, at);
  g.gain.linearRampToValueAtTime(gain, at + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  osc.connect(g).connect(ctx.destination);
  osc.start(at);
  osc.stop(at + dur + 0.05);
}

/** Schedules slot ticks that slow down, then a bell chime at `revealAt` seconds. Returns a stop function. */
export function playRevealSound(spinStart: number, spinEnd: number, revealAt: number): () => void {
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return () => {};
  const ctx = new AC();
  const t0 = ctx.currentTime;
  let t = spinStart;
  let gap = 0.06;
  while (t < spinEnd) {
    tone(ctx, t0 + t, 1400, 0.03, 0.05, 'triangle');
    t += gap;
    if (t > spinStart + (spinEnd - spinStart) * 0.45) gap *= 1.12;
  }
  // bell chord
  [784, 988, 1175, 1568].forEach((f, i) => tone(ctx, t0 + revealAt + i * 0.06, f, 1.6, 0.08));
  return () => {
    void ctx.close().catch(() => {});
  };
}
