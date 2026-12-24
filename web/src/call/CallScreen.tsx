import { LiveKitRoom, RoomAudioRenderer, useConnectionState, useRoomContext, useTrackToggle, useVoiceAssistant } from "@livekit/components-react";
import { ConnectionState, RoomEvent, Track } from "livekit-client";
import { ArrowUp, ArrowUpRight, Captions, Keyboard, Mic, MicOff, PhoneOff, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ComponentProps, type FormEvent, type ReactNode } from "react";
import type { Session } from "../api";
import { clock, inSeconds, Script, type Outcome } from "./Script";
import { drawTrace, STEP, type Mark } from "./trace";
import { useCallStatus, useCards, useLevels, useReplies, useTranscript, type Card, type Channel, type Line, type Reply, type Stage } from "./useCall";

// On a free LiveKit plan the agent sleeps between calls and takes up to 20 seconds to wake.
const WAIT_FOR_AGENT = 45_000;
const SLOW_START = 5_000;
const WAKING = "Starting the agent. This can take 20 seconds.";

const BROWSER: Record<string, string> = { listening: "Listening", thinking: "Thinking", speaking: "Speaking" };
const PHONE: Record<string, [title: string, hint: string]> = {
  dialing: ["Calling", "The agent joins first, then the phone rings."],
  ringing: ["Ringing", "Waiting for an answer."],
  answered: ["Picked up", "Detecting who answered."],
  person: ["On the phone", "A person answered."],
  screener: ["Call screener", "The agent says who is calling."],
  voicemail: ["Voicemail", "The agent leaves a short message."],
  menu: ["Phone menu", "The agent hangs up."],
  recording: ["Not available", "The number can't be reached."],
};
const CONNECTED = ["answered", "person", "screener", "voicemail", "menu", "recording"];
const STAGES: Record<Stage, string> = {
  end_of_turn: "Knew you had finished",
  llm_first_token: "Model's first word",
  tts_first_audio: "Voice's first sound",
  model_first_audio: "Model's first sound",
};

function Trace({ channel, marks, ringing }: { channel: Channel; marks: Mark[]; ringing: boolean }) {
  const samples = useLevels(channel, marks);
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const css = getComputedStyle(document.documentElement);
    const colour = (name: string) => css.getPropertyValue(`--color-${name}`).trim();
    const colours = { you: colour("pale"), agent: colour("voice"), line: colour("seam"), label: colour("dim") };
    const draw = () => canvas.current && drawTrace(canvas.current, samples.current, marks, colours, ringing);
    draw();
    const id = setInterval(draw, STEP);
    return () => clearInterval(id);
  }, [samples, marks, ringing]);
  return (
    <div className="relative min-h-24 flex-1 short:min-h-16">
      <canvas ref={canvas} className="absolute inset-0 size-full" role="img" aria-label="Both voices as they speak, the agent above the line and the person below it" />
      <span className="gutter absolute top-1 left-0 text-[0.875rem] font-medium text-voice">Agent</span>
      {!ringing && (
        <span className="gutter absolute top-1/2 left-0 mt-3 text-[0.875rem] font-medium text-pale short:mt-1">
          <span className="-mx-1.5 rounded bg-stage px-1.5 py-0.5">{channel === "phone" ? "Phone" : "You"}</span>
        </span>
      )}
    </div>
  );
}

function Project({ card }: { card: Card }) {
  return (
    <article key={card.slug} className="arrive flex min-w-0 items-center gap-4 side:block">
      {card.image && <img src={card.image} alt="" className="aspect-[8/5] w-28 shrink-0 rounded-lg bg-lift object-cover object-top sm:w-64 side:w-full short:aspect-[8/3]" />}
      <div className="min-w-0 side:mt-4 short:mt-2">
        <h2 className="text-[1.125rem] font-semibold tracking-tight side:text-[1.375rem] short:text-[1.125rem]">{card.title}</h2>
        <p className="mt-1 line-clamp-2 text-[0.9375rem] leading-snug text-dim sm:line-clamp-none">{card.summary}</p>
        <p className="mt-1.5 flex gap-4 text-[0.9375rem] side:mt-3 short:mt-0">
          {Object.entries(card.links).map(([label, href]) => (
            <a key={label} href={href} target="_blank" rel="noreferrer" className="text-link inline-flex items-center gap-1 py-1">
              {label} <ArrowUpRight className="size-4" />
            </a>
          ))}
        </p>
      </div>
    </article>
  );
}

function LastReply({ reply }: { reply: Reply }) {
  return (
    <dl className="flex flex-wrap items-baseline gap-x-7 gap-y-1 text-[0.9375rem] text-dim tabular-nums">
      <div className="flex items-baseline gap-2">
        <dt>Last reply</dt>
        <dd className="text-[1.25rem] font-semibold text-pale">{inSeconds(reply.ms)}</dd>
      </div>
      {(Object.keys(STAGES) as Stage[])
        .filter((s) => reply.stages[s] !== undefined)
        .map((s) => (
          <div key={s} className="flex gap-2 max-sm:hidden">
            <dt>{STAGES[s]}</dt>
            <dd className="text-pale">{reply.stages[s]} ms</dd>
          </div>
        ))}
    </dl>
  );
}

function Key({ label, children, ...rest }: { label: string; children: ReactNode } & ComponentProps<"button">) {
  return (
    <button
      {...rest}
      className="flex h-14 min-w-12 items-center justify-center gap-2.5 rounded-lg bg-lift text-[0.9375rem] font-medium transition-colors hover:bg-seam aria-pressed:bg-pale aria-pressed:text-ink sm:px-5"
    >
      {children}
      <span className="max-sm:sr-only">{label}</span>
    </button>
  );
}

function Mute() {
  const { enabled, toggle } = useTrackToggle({ source: Track.Source.Microphone });
  return (
    <Key label={enabled ? "Mute" : "Muted"} aria-pressed={!enabled} onClick={() => void toggle()}>
      {enabled ? <Mic className="size-5" /> : <MicOff className="size-5" />}
    </Key>
  );
}

type Props = { channel: Channel; number?: string; limit: number; onEnd: (outcome: Outcome) => void };

/** Loaded when a call starts: LiveKit's client is most of this site's code, and the first page doesn't need it. */
export default function Call({ session, ...props }: Props & { session: Session }) {
  const web = props.channel === "web";
  return (
    <LiveKitRoom serverUrl={session.serverUrl} token={session.token} connect audio={web} video={false}>
      {web && <RoomAudioRenderer />}
      <CallScreen {...props} />
    </LiveKitRoom>
  );
}

function CallScreen({ channel, number, limit, onEnd }: Props) {
  const room = useRoomContext();
  const connection = useConnectionState();
  const { state, agent } = useVoiceAssistant();
  const { steps, carrier } = useCallStatus(channel);
  const phone = steps.at(-1)!.status;
  const { lines, type } = useTranscript(channel);
  const cards = useCards();
  const [marks] = useState<Mark[]>([]);
  const replies = useReplies(useCallback((ms: number) => marks.push({ at: -1, ms }), [marks]));
  const [panel, setPanel] = useState<"script" | null>(null);
  const [typing, setTyping] = useState(false);
  const [draft, setDraft] = useState("");
  const [ending, setEnding] = useState(false);
  const [slow, setSlow] = useState(false);
  const [seconds, setSeconds] = useState(0);

  const talking = channel === "web" ? Boolean(agent) : CONNECTED.includes(phone);
  useEffect(() => {
    if (!talking) return;
    const started = Date.now();
    const id = setInterval(() => setSeconds(Math.floor((Date.now() - started) / 1000)), 250);
    return () => clearInterval(id);
  }, [talking]);

  // The end of the call: the room closed, the agent left, or it never came.
  const outcome = useRef<Outcome>(null!);
  outcome.current = { status: phone, steps, carrier, seconds, replies, lines, cards };
  const over = useRef(false);
  const finish = useCallback(
    (status?: string) => {
      if (over.current) return;
      over.current = true;
      void room.disconnect();
      onEnd({ ...outcome.current, ...(status && { status }) });
    },
    [room, onEnd],
  );
  const finishRef = useRef(finish);
  finishRef.current = finish;
  const joined = useRef(false);
  if (agent) joined.current = true;
  useEffect(() => {
    const onGone = () => finishRef.current(joined.current ? undefined : "no-agent");
    room.on(RoomEvent.Disconnected, onGone);
    const id = setTimeout(() => {
      if (!joined.current) finishRef.current("no-agent");
    }, WAIT_FOR_AGENT);
    const slowId = setTimeout(() => setSlow(true), SLOW_START);
    return () => {
      room.off(RoomEvent.Disconnected, onGone);
      clearTimeout(id);
      clearTimeout(slowId);
    };
  }, [room]);
  useEffect(() => {
    if (agent || !joined.current || connection !== ConnectionState.Connected) return;
    const id = setTimeout(() => finishRef.current(), 1500);
    return () => clearTimeout(id);
  }, [agent, connection]);

  const hangUp = async () => {
    setEnding(true);
    if (channel === "phone") {
      const identity = agent?.identity;
      try {
        if (identity) await room.localParticipant.performRpc({ destinationIdentity: identity, method: "hang_up", payload: "" });
      } catch {
        // The room can close before the answer comes back: the phone is hung up either way.
      }
      await new Promise((done) => setTimeout(done, 1500));
    }
    finish();
  };

  const send = (e: FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text) return;
    setDraft("");
    void type(text);
  };

  const waking = slow && !joined.current;
  const [title, hint] =
    channel === "phone"
      ? (PHONE[phone] ?? ["Ending the call", ""])
      : [BROWSER[state] ?? "Connecting", agent ? "Say hello." : "The agent is joining."];
  const caption = lines.at(-1);
  const card = cards[0];
  const reply = replies.at(-1);
  const left = limit - seconds;

  return (
    <div className="flex h-svh min-h-[20rem] flex-col overflow-hidden bg-stage text-pale [--agent:var(--color-voice)]">
      <header className="gutter flex items-center justify-between gap-4 pt-5 pb-2 lg:pt-8 short:pt-3">
        <h1 className="display text-[clamp(1.75rem,3.4vw,3.25rem)]" aria-live="polite">
          {ending ? "Hanging up" : title}
        </h1>
        <p className="text-right text-[1rem] leading-snug text-dim tabular-nums">
          <span className="text-[1.25rem] font-semibold text-pale">{clock(seconds)}</span>
          <span className="block max-sm:text-[0.875rem]">{talking && left <= 60 ? `Ends in ${clock(Math.max(0, left))}` : (number ?? "In your browser")}</span>
        </p>
      </header>

      <main className="flex min-h-0 flex-1 flex-col side:flex-row">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <Trace channel={channel} marks={marks} ringing={phone === "ringing"} />
          <div className="gutter flex min-h-[9.5rem] shrink-0 flex-col justify-between gap-4 py-5 lg:min-h-[13rem] short:min-h-0 short:gap-1.5 short:py-2">
            {/* Four lines, and always the newest ones: earlier words leave at the top. */}
            <div className="flex max-h-[4lh] flex-col short:max-h-[2lh] justify-end overflow-hidden text-[clamp(1.125rem,1.7vw,1.625rem)] leading-snug font-medium">
              <p className={`max-w-[46rem] ${!caption ? "text-dim" : caption.you ? "" : "text-voice"}`}>{caption?.text ?? (waking ? WAKING : hint)}</p>
            </div>
            {reply && <LastReply reply={reply} />}
          </div>
        </div>
        {card && (
          <aside aria-label="Project" className="gutter shrink-0 border-t border-seam py-4 side:w-[min(25rem,34vw)] side:overflow-y-auto side:border-t-0 side:border-l side:px-7 short:py-2 short:side:px-5">
            <Project key={card.slug} card={card} />
          </aside>
        )}
      </main>

      {typing && (
        <form onSubmit={send} className="arrive gutter flex gap-2.5 pb-3">
          <input
            autoFocus
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Type to the agent"
            aria-label="Type to the agent"
            className="h-12 min-w-0 flex-1 rounded-lg border border-seam bg-lift px-4 text-[1rem] outline-none placeholder:text-dim focus:border-dim"
          />
          <button aria-label="Send" disabled={!draft.trim() || !agent} className="grid size-12 shrink-0 place-items-center rounded-lg bg-pale text-ink disabled:opacity-40">
            <ArrowUp className="size-5" />
          </button>
        </form>
      )}

      <footer className="gutter flex justify-between gap-2 border-t border-seam pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:pt-4 sm:pb-[max(1rem,env(safe-area-inset-bottom))] short:pt-2 short:pb-2">
        <div className="flex gap-2">
          {channel === "web" && (
            <>
              <Mute />
              <Key label="Type" aria-pressed={typing} onClick={() => setTyping(!typing)}>
                <Keyboard className="size-5" />
              </Key>
            </>
          )}
          <Key label="Transcript" aria-expanded={panel === "script"} onClick={() => setPanel(panel ? null : "script")}>
            <Captions className="size-5" />
          </Key>
        </div>
        <button onClick={() => void hangUp()} disabled={ending} className="action bg-pink whitespace-nowrap text-white max-sm:px-3 sm:min-w-40">
          <PhoneOff className="size-5" /> Hang up
        </button>
      </footer>

      {panel && <Transcript lines={lines} channel={channel} onClose={() => setPanel(null)} />}
    </div>
  );
}

function Transcript({ lines, channel, onClose }: { lines: Line[]; channel: Channel; onClose: () => void }) {
  const end = useRef<HTMLDivElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => close.current?.focus(), []);
  useEffect(() => end.current?.scrollIntoView({ block: "end" }), [lines]);
  return (
    <section
      aria-label="Transcript"
      onKeyDown={(e) => e.key === "Escape" && onClose()}
      className="arrive fixed inset-y-0 right-0 z-20 flex w-full flex-col bg-paper text-ink [--agent:var(--color-pink)] sm:w-[30rem]"
    >
      <div className="flex items-center justify-between border-b border-line px-6 py-4">
        <h2 className="text-[1.25rem] font-semibold tracking-tight">Transcript</h2>
        <button ref={close} onClick={onClose} aria-label="Close transcript" className="grid size-11 place-items-center rounded-lg hover:bg-sunk">
          <X className="size-5" />
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
        {lines.length ? <Script lines={lines} channel={channel} /> : <p className="text-muted">Nothing has been said yet.</p>}
        <div ref={end} />
      </div>
    </section>
  );
}
