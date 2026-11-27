import {
  BarVisualizer,
  useDataChannel,
  useRoomContext,
  useTrackToggle,
  useTranscriptions,
  useVoiceAssistant,
} from "@livekit/components-react";
import { RoomEvent, Track, type Participant, type RpcInvocationData } from "livekit-client";
import { ArrowUp, Mic, MicOff, PhoneOff } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Header } from "./Header";
import { Latency, type LatencyEvent } from "./Latency";
import { ProjectCard, type Card } from "./ProjectCard";

const LIMIT_SECONDS = 300; // the worker ends the conversation at the same limit (MAX_SESSION_SECONDS)

const STATE_LABEL: Record<string, string> = {
  disconnected: "Connecting",
  connecting: "Connecting",
  initializing: "Joining",
  listening: "Listening",
  thinking: "Thinking",
  speaking: "Speaking",
  "pre-connect-buffering": "Listening",
  failed: "Couldn't connect",
};

function useCountdown(running: boolean) {
  const [left, setLeft] = useState(LIMIT_SECONDS);
  useEffect(() => {
    if (!running) return;
    const started = Date.now();
    const id = setInterval(() => setLeft(Math.max(0, LIMIT_SECONDS - Math.floor((Date.now() - started) / 1000))), 1000);
    return () => clearInterval(id);
  }, [running]);
  return `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
}

type Line = { id: string; at: number; text: string; you: boolean };

/**
 * Gemini delivers the visitor's transcript late, often after the reply has started. So a spoken line takes the last
 * moment the visitor started speaking before its text arrived, never earlier than their previous line. All times are
 * this browser's clock: when a line first arrived here, and when LiveKit first heard the visitor.
 */
function placeSpokenLines(lines: Line[], spokeAt: number[]): Line[] {
  let floor = 0;
  return lines.map((l) => {
    if (!l.you) return l;
    const start = spokeAt.filter((s) => s >= floor && s <= l.at).at(-1);
    if (start === undefined) return l;
    floor = start;
    return { ...l, at: start };
  });
}

export function Call() {
  const room = useRoomContext();
  const { state, audioTrack, agent } = useVoiceAssistant();
  const mic = useTrackToggle({ source: Track.Source.Microphone });
  const transcriptions = useTranscriptions();
  const [cards, setCards] = useState<Card[]>([]);
  const [latency, setLatency] = useState<LatencyEvent[]>([]);
  // Typed messages: for a noisy room or no microphone. They go to the agent on LiveKit's chat topic.
  const [typed, setTyped] = useState<{ id: string; at: number; text: string; you: true }[]>([]);
  const [draft, setDraft] = useState("");
  const remaining = useCountdown(Boolean(agent));
  const bottom = useRef<HTMLDivElement>(null);
  // When the visitor started each utterance, from LiveKit's own speaking detection on their microphone.
  const [spokeAt, setSpokeAt] = useState<number[]>([]);
  const lastSpeechEnd = useRef(0);
  const speaking = useRef(false);
  const agentSpoke = useRef(false);
  // When each transcript line first arrived in this browser.
  const [arrived, setArrived] = useState<Record<string, number>>({});

  useEffect(() => {
    const fresh = transcriptions.filter((t) => !(t.streamInfo.id in arrived));
    if (fresh.length) setArrived((prev) => ({ ...prev, ...Object.fromEntries(fresh.map((t) => [t.streamInfo.id, Date.now()])) }));
  }, [transcriptions, arrived]);

  useEffect(() => {
    if (state === "speaking") agentSpoke.current = true;
  }, [state]);

  useEffect(() => {
    const onSpeakers = (speakers: Participant[]) => {
      const now = speakers.some((p) => p.identity === room.localParticipant.identity);
      // A pause under 2.5 s continues the same utterance, unless the agent has spoken since: then it is a new turn.
      if (now && !speaking.current && (Date.now() - lastSpeechEnd.current > 2500 || agentSpoke.current)) {
        agentSpoke.current = false;
        setSpokeAt((prev) => [...prev, Date.now()]);
      }
      if (!now && speaking.current) lastSpeechEnd.current = Date.now();
      speaking.current = now;
    };
    room.on(RoomEvent.ActiveSpeakersChanged, onSpeakers);
    return () => {
      room.off(RoomEvent.ActiveSpeakersChanged, onSpeakers);
    };
  }, [room]);

  // The agent opens a project with an RPC; the newest card leads, earlier ones stay as a short trail.
  useEffect(() => {
    room.registerRpcMethod("show_project", async (data: RpcInvocationData) => {
      const card = JSON.parse(data.payload) as Card;
      setCards((prev) => [card, ...prev.filter((c) => c.slug !== card.slug)]);
      return "shown";
    });
    return () => room.unregisterRpcMethod("show_project");
  }, [room]);

  useDataChannel("latency", (msg) => {
    try {
      const event = JSON.parse(new TextDecoder().decode(msg.payload)) as LatencyEvent;
      setLatency((prev) => [...prev.slice(-80), event]);
    } catch {
      /* not ours */
    }
  });

  const lines = useMemo(
    () =>
      placeSpokenLines(
        transcriptions
        .map((t) => ({
          id: t.streamInfo.id,
          at: arrived[t.streamInfo.id] ?? Date.now(),
          text: t.text,
          you: t.participantInfo.identity === room.localParticipant.identity,
        }))
        .filter((l) => /[\p{L}\p{N}]/u.test(l.text)) // drop empty or punctuation-only segments
          .sort((a, b) => a.at - b.at),
        spokeAt,
      )
        .concat(typed)
        .sort((a, b) => a.at - b.at),
    [transcriptions, arrived, typed, spokeAt, room],
  );

  // Block body: scrollIntoView returns a Promise in current browsers, and an effect may only return a cleanup.
  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [lines.length]);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text) return;
    setDraft("");
    setTyped((prev) => [...prev, { id: `typed-${Date.now()}`, at: Date.now(), text, you: true }]);
    await room.localParticipant.sendText(text, { topic: "lk.chat" });
  };

  const [current, ...earlier] = cards;

  return (
    <div className="flex min-h-dvh flex-col">
      <Header />
      <main className="mx-auto grid w-full max-w-6xl flex-1 gap-5 px-5 pb-8 sm:px-8 lg:grid-cols-[360px_minmax(0,1fr)]">
        {/* The agent: its voice, what it is doing, the controls and how fast it answered. */}
        <aside className="flex flex-col gap-5 lg:sticky lg:top-5 lg:self-start">
          <section className="rounded-3xl border border-line bg-surface p-6">
            <div className="flex items-center justify-between text-sm">
              <span className="flex items-center gap-2 font-medium">
                <span className={`size-2 rounded-full ${state === "speaking" ? "bg-pink" : agent ? "bg-ink" : "bg-faint"}`} />
                {STATE_LABEL[state] ?? state}
              </span>
              <span className="tabular-nums text-muted">{agent ? `${remaining} left` : ""}</span>
            </div>
            <div className="mt-4 h-40">
              <BarVisualizer state={state} track={audioTrack} barCount={7} className="voice-bars" options={{ minHeight: 10 }} />
            </div>
            <div className="mt-5 flex gap-3">
              <button
                onClick={() => mic.toggle()}
                aria-pressed={!mic.enabled}
                className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-full border border-line text-[15px] font-medium transition-colors hover:bg-sunk"
              >
                {mic.enabled ? <Mic className="size-4" /> : <MicOff className="size-4 text-pink" />}
                {mic.enabled ? "Mute" : "Unmute"}
              </button>
              <button
                onClick={() => room.disconnect()}
                className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-full bg-ink text-[15px] font-medium text-white transition-colors hover:bg-ink/85"
              >
                <PhoneOff className="size-4" /> End
              </button>
            </div>
          </section>
          <Latency events={latency} />
        </aside>

        {/* The conversation: the project being discussed, then everything said. */}
        <section className="flex min-w-0 flex-col gap-5">
          {current ? (
            <ProjectCard key={current.slug} card={current} />
          ) : (
            <div className="rounded-3xl border border-dashed border-line px-6 py-10 text-center text-[15px] text-muted">
              Ask about a project, say MindCanvas or the voice agents at my job, and it opens here.
            </div>
          )}
          {earlier.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-sm text-muted">
              Also shown:
              {earlier.map((c) => (
                <button
                  key={c.slug}
                  onClick={() => setCards((prev) => [c, ...prev.filter((x) => x.slug !== c.slug)])}
                  className="rounded-full border border-line bg-surface px-3 py-1 text-ink transition-colors hover:bg-sunk"
                >
                  {c.title}
                </button>
              ))}
            </div>
          )}

          <div className="rounded-3xl border border-line bg-surface p-6">
            <h2 className="text-sm font-medium text-muted">Conversation</h2>
            <ol className="mt-4 space-y-4" aria-live="polite">
              {lines.length === 0 && <li className="text-[15px] text-muted">Say hello when you're ready.</li>}
              {lines.map((l) =>
                l.you ? (
                  <li key={l.id} className="arrive flex justify-end">
                    <p className="max-w-[80%] rounded-2xl rounded-br-md bg-sunk px-4 py-2.5 text-[15px] leading-relaxed">{l.text}</p>
                  </li>
                ) : (
                  <li key={l.id} className="arrive max-w-[90%] text-[16px] leading-relaxed">
                    {l.text}
                  </li>
                ),
              )}
            </ol>
            <div ref={bottom} />
            <form onSubmit={send} className="mt-5 flex items-center gap-2 border-t border-line pt-4">
              <input
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder="Or type a question"
                aria-label="Type a question"
                className="min-w-0 flex-1 rounded-full border border-line bg-sunk px-4 py-2.5 text-[15px] outline-none placeholder:text-faint focus:border-muted"
              />
              <button
                type="submit"
                aria-label="Send"
                disabled={!draft.trim() || !agent}
                className="grid size-10 shrink-0 place-items-center rounded-full bg-ink text-white transition-opacity disabled:opacity-25"
              >
                <ArrowUp className="size-4" />
              </button>
            </form>
          </div>
        </section>
      </main>
    </div>
  );
}
