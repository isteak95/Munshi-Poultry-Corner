/**
 * Short "item added" beep, played every time a product goes into an item table (Sale, Purchase,
 * Sales Return, Purchase Return, Stock Transfer, Stock Adjustment, Big Chick, Print Labels).
 * Always on. Generated with the browser's Web Audio API, so no sound file is needed. It never
 * throws: if the browser has no audio, nothing happens and the form keeps working.
 */
let ctx = null;

export function playAddItemSound() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    if (!ctx) ctx = new AudioCtx();
    if (ctx.state === "suspended") ctx.resume();

    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(880, t); // two quick notes: "bip-beep"
    osc.frequency.setValueAtTime(1320, t + 0.07);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.3, t + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.2);
  } catch {
    /* no audio available - ignore */
  }
}
