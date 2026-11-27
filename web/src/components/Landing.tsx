import { Gauge, Mic, PanelsTopLeft } from "lucide-react";
import { Header } from "./Header";

// Before the call: one sentence on what this is, one button, and what the visitor will see.
export function Landing({ busy, error, ended, onStart }: { busy: boolean; error: string | null; ended: boolean; onStart: () => void }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <Header />
      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col justify-center px-5 py-12 sm:px-8">
        <h1 className="max-w-3xl text-[44px] leading-[1.02] font-semibold tracking-[-0.04em] sm:text-[72px]">
          {ended ? "Thanks for talking." : "Talk to my voice agent."}
        </h1>
        <p className="mt-5 max-w-xl text-[17px] leading-relaxed text-muted sm:text-[19px]">
          {ended
            ? "I get a short summary of our conversation. If you left your email, I'll reply there."
            : "It answers as me: my work, my projects and how I build voice agents. Five minutes, your microphone only."}
        </p>

        <div className="mt-10 flex flex-wrap items-center gap-4">
          <button
            onClick={onStart}
            disabled={busy}
            className="group inline-flex h-14 items-center gap-3 rounded-full bg-pink pr-7 pl-2 text-[17px] font-medium text-white shadow-[0_10px_30px_-10px_rgba(228,35,122,0.7)] transition hover:bg-[#cf1a6c] disabled:opacity-60"
          >
            <span className="grid size-10 place-items-center rounded-full bg-white/18">
              <Mic className={`size-5 ${busy ? "animate-pulse" : ""}`} />
            </span>
            {busy ? "Connecting" : ended ? "Talk again" : "Start talking"}
          </button>
          <span className="text-sm text-muted">Your browser will ask for the microphone.</span>
        </div>
        {error && (
          <p role="alert" className="mt-5 max-w-xl rounded-xl border border-pink/30 bg-pink-soft px-4 py-3 text-[15px]">
            {error}
          </p>
        )}

        <ul className="mt-20 grid gap-6 border-t border-line pt-8 sm:grid-cols-2">
          <li className="flex gap-4">
            <PanelsTopLeft className="mt-0.5 size-5 shrink-0 text-muted" />
            <p className="text-[15px] leading-relaxed text-muted">
              <span className="font-medium text-ink">The project on screen.</span> When it talks about a project, the card
              opens next to the conversation.
            </p>
          </li>
          <li className="flex gap-4">
            <Gauge className="mt-0.5 size-5 shrink-0 text-muted" />
            <p className="text-[15px] leading-relaxed text-muted">
              <span className="font-medium text-ink">How fast it answered.</span> Every reply is timed, from the end of
              your sentence to its first sound.
            </p>
          </li>
        </ul>
      </main>
    </div>
  );
}
