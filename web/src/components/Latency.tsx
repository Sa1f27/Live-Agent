export type LatencyEvent = {
  kind: "first_audio" | "end_of_turn" | "llm_first_token" | "tts_first_audio" | "model_first_audio";
  ms: number;
};

type Turn = Partial<Record<LatencyEvent["kind"], number>>;

const LABEL: Record<LatencyEvent["kind"], string> = {
  first_audio: "End of your sentence to first sound",
  end_of_turn: "End of your turn detected",
  model_first_audio: "Model's first audio",
  llm_first_token: "LLM first token",
  tts_first_audio: "Speech first audio",
};

// Events arrive per stage; a reply is one end-of-turn followed by its first-token and first-audio timings.
function toTurns(events: LatencyEvent[]): Turn[] {
  const turns: Turn[] = [];
  for (const e of events) {
    const last = turns[turns.length - 1];
    if (!last || e.kind in last) turns.push({ [e.kind]: e.ms });
    else last[e.kind] = e.ms;
  }
  return turns;
}

/** End of the visitor's sentence to the agent's first sound, as far as the stages measured. */
function total(t: Turn): number | null {
  if (t.first_audio !== undefined) return t.first_audio; // measured end to end by the agent
  const voice = t.model_first_audio ?? (t.llm_first_token !== undefined ? t.llm_first_token + (t.tts_first_audio ?? 0) : undefined);
  if (voice === undefined) return null;
  return (t.end_of_turn ?? 0) + voice;
}

// How fast each reply came: the last one in detail, the trend as quiet bars, the newest in pink.
export function Latency({ events }: { events: LatencyEvent[] }) {
  const turns = toTurns(events).filter((t) => total(t) !== null);
  const last = turns[turns.length - 1];
  const recent = turns.slice(-12);
  const peak = Math.max(800, ...recent.map((t) => total(t) ?? 0));
  const median = (() => {
    const xs = turns.map((t) => total(t)!).sort((a, b) => a - b);
    return xs.length ? xs[Math.floor(xs.length / 2)] : null;
  })();

  return (
    <section className="rounded-3xl border border-line bg-surface p-6">
      <div className="flex items-baseline justify-between">
        <h2 className="text-sm font-medium text-muted">Reply time</h2>
        {median !== null && <span className="text-sm text-muted tabular-nums">median {median} ms</span>}
      </div>
      {last ? (
        <>
          <p className="mt-2 text-[40px] leading-none font-semibold tracking-[-0.03em] tabular-nums">
            {total(last)}
            <span className="ml-1 text-lg font-medium text-muted">ms</span>
          </p>
          {/* Twelve fixed slots, filled from the left, so a few replies don't turn into wide blocks. */}
          <div className="mt-4 grid h-12 grid-cols-12 items-end gap-1.5" aria-hidden>
            {Array.from({ length: 12 }, (_, i) => {
              const t = recent[i];
              return (
                <span
                  key={i}
                  className={`rounded-full ${!t ? "bg-sunk" : i === recent.length - 1 ? "bg-pink" : "bg-line"}`}
                  style={{ height: t ? `${Math.max(10, ((total(t) ?? 0) / peak) * 100)}%` : "10%" }}
                />
              );
            })}
          </div>
          <dl className="mt-4 space-y-1.5 text-sm">
            {(Object.keys(LABEL) as LatencyEvent["kind"][])
              .filter((k) => last[k] !== undefined)
              .map((k) => (
                <div key={k} className="flex justify-between gap-3">
                  <dt className="text-muted">{LABEL[k]}</dt>
                  <dd className="tabular-nums">{last[k]} ms</dd>
                </div>
              ))}
          </dl>
        </>
      ) : (
        <p className="mt-2 text-[15px] text-muted">Measured on every reply, from the end of your sentence to the first sound.</p>
      )}
    </section>
  );
}
