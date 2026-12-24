import type { Card, Line, Reply } from "./useCall";

export type Outcome = { status: string; seconds: number; replies: Reply[]; lines: Line[]; cards: Card[] };

export const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
export const inSeconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

/** The whole call as a script. Not bubbles: it is a record of what was said, not a place to write. */
export function Script({ lines }: { lines: Line[] }) {
  return (
    <ol className="grid gap-4">
      {lines.map((l) => (
        <li key={l.id} className="grid grid-cols-[3.75rem_minmax(0,1fr)] gap-3 text-[1rem] leading-relaxed">
          <span className={`font-medium ${l.you ? "" : "text-(--agent)"}`}>{l.you ? "You" : "Agent"}</span>
          <span>{l.text}</span>
        </li>
      ))}
    </ol>
  );
}
