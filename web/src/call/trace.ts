// The call drawn as it happens. Time runs right to left; the agent speaks above the line, the visitor below it, and
// the silence between a question and its answer is marked with how long it took.

export type Sample = { you: number; agent: number };
export type Mark = { at: number; ms: number };
export const STEP = 50; // ms per bar

export type Colours = { you: string; agent: string; line: string; label: string };

export function drawTrace(canvas: HTMLCanvasElement, samples: Sample[], marks: Mark[], colours: Colours, ringing: boolean) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const { clientWidth: w, clientHeight: h } = canvas;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);

  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
  const pitch = rem * 0.5;
  const bar = pitch * 0.56;
  const mid = h / 2;
  const reach = Math.min(mid - rem * 1.6, rem * 12);
  const gap = rem * 0.22;

  ctx.fillStyle = colours.line;
  ctx.fillRect(0, mid - 0.5, w, 1);

  if (ringing) {
    // Two short bursts and a pause, like a ringing phone, on both sides because nobody is speaking yet.
    ctx.fillStyle = colours.label;
    for (let i = 0; i * pitch < w; i++) {
      const beat = (samples.length - i + 6000) % 60;
      if (beat > 21 || (beat > 7 && beat < 14)) continue;
      const size = reach * (0.32 + 0.12 * Math.sin(beat * 2.1));
      ctx.beginPath();
      ctx.roundRect(w - (i + 1) * pitch, mid - size, bar, size * 2, bar / 2);
      ctx.fill();
    }
    return;
  }

  const count = Math.min(samples.length, Math.ceil(w / pitch) + 1);
  for (let i = 0; i < count; i++) {
    const s = samples[samples.length - 1 - i]!;
    const x = w - (i + 1) * pitch;
    const lanes = [
      [s.agent, colours.agent, -1],
      [s.you, colours.you, 1],
    ] as const;
    for (const [level, colour, side] of lanes) {
      if (level < 0.05) continue;
      const size = Math.max(bar, Math.min(1, level / 0.68) ** 2.2 * reach);
      ctx.fillStyle = colour;
      ctx.beginPath();
      ctx.roundRect(x, side < 0 ? mid - gap - size : mid + gap, bar, size, bar / 2);
      ctx.fill();
    }
  }

  ctx.font = `600 ${rem * 0.8125}px "Onest Variable", sans-serif`;
  ctx.textAlign = "center";
  for (const mark of marks) {
    const right = w - (samples.length - mark.at) * pitch;
    const left = right - (mark.ms / STEP) * pitch;
    if (right < 0) continue;
    ctx.strokeStyle = colours.label;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(left, mid - rem * 0.4);
    ctx.lineTo(left, mid + rem * 0.4);
    ctx.moveTo(left, mid);
    ctx.lineTo(right, mid);
    ctx.moveTo(right, mid - rem * 0.4);
    ctx.lineTo(right, mid + rem * 0.4);
    ctx.stroke();
    ctx.fillStyle = colours.label;
    ctx.fillText(`${(mark.ms / 1000).toFixed(1)} s`, (left + right) / 2, mid + rem * 1.5);
  }
}
