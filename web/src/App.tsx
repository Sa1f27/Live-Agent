import { lazy, Suspense, useEffect, useState } from "react";
import { getOptions, loadOwn, missing, startCall, startSession, type Engine, type Options, type Session } from "./api";
import type { Outcome } from "./call/Script";
import type { Channel } from "./call/useCall";
import { Build } from "./pages/Build";
import { Ended } from "./pages/Ended";
import { How } from "./pages/How";
import { NotFound } from "./pages/Problem";
import { Setup } from "./pages/Setup";
import { Start } from "./pages/Start";
import { go, usePath } from "./router";

const loadCall = () => import("./call/CallScreen");
const Call = lazy(loadCall);

type Request = { channel: "web"; engine: Engine } | { channel: "phone"; number: string };
// Apps such as LinkedIn open links in a browser of their own, which may not let a page use the microphone.
const IN_APP = /LinkedInApp|FBAN|FBAV|Instagram|; wv\)/i.test(navigator.userAgent);
const BLOCKED = IN_APP
  ? "This app's browser blocks the microphone. Open the page in Safari or Chrome."
  : "The microphone is blocked. Allow it next to the address bar and start again.";

type Phase =
  | { kind: "idle" }
  | { kind: "starting"; channel: Channel }
  | { kind: "live"; session: Session; request: Request }
  | { kind: "ended"; outcome: Outcome; request: Request };

const TITLES: Record<string, string> = { "/setup": "Your setup", "/how": "How it works", "/build": "What I can build for you" };

export function App() {
  const path = usePath();
  const [options, setOptions] = useState<Options | null>(null);
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const [number, setNumber] = useState<string | null>(null); // kept while the visitor is on the setup page
  const [error, setError] = useState<{ channel: Channel; text: string } | null>(null);

  useEffect(() => {
    getOptions().then(setOptions, () => setError({ channel: "web", text: "The service isn't answering. Reload the page in a minute." }));
  }, []);
  useEffect(() => {
    document.title = path in TITLES ? `${TITLES[path]} | Live Agent` : path !== "/" ? "Page not found | Live Agent" : "Live Agent: call your own voice agent";
  }, [path]);

  const start = async (request: Request) => {
    const own = loadOwn();
    // Without a prompt, a key or a line there is no call to start: ask for them instead.
    const needs = options && missing(options, own, request.channel === "phone" ? "phone" : request.engine);
    if (needs) {
      setPhase({ kind: "idle" });
      go(`/setup?for=${needs}`);
      return;
    }
    setError(null);
    setPhase({ kind: "starting", channel: request.channel });
    void loadCall();
    try {
      if (request.channel === "web") {
        // Ask for the microphone first, so a refusal is explained before any room is created.
        if (!navigator.mediaDevices) throw new Error(BLOCKED);
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        stream.getTracks().forEach((t) => t.stop());
      }
      const session = request.channel === "web" ? await startSession(request.engine, own) : await startCall(request.number, own);
      setPhase({ kind: "live", session, request });
    } catch (e) {
      const name = e instanceof DOMException ? e.name : "";
      const text =
        name === "NotAllowedError" || name === "SecurityError"
          ? BLOCKED
          : name === "NotFoundError"
            ? "No microphone found. Connect one, or take the call on your phone."
            : name === "NotReadableError"
              ? "Another app is using the microphone. Close it and start again."
              : (e as Error).message;
      setError({ channel: request.channel, text });
      setPhase({ kind: "idle" });
    }
  };

  if (phase.kind === "live") {
    const { request, session } = phase;
    return (
      <Suspense fallback={<div className="h-svh bg-stage" />}>
        <Call
          session={session}
          channel={request.channel}
          number={request.channel === "phone" ? request.number : undefined}
          limit={options?.seconds ?? 300}
          onEnd={(outcome) => setPhase({ kind: "ended", outcome, request })}
        />
      </Suspense>
    );
  }
  if (phase.kind === "ended") {
    return (
      <Ended
        channel={phase.request.channel}
        outcome={phase.outcome}
        onAgain={() => void start(phase.request)}
        onClose={() => setPhase({ kind: "idle" })}
      />
    );
  }
  if (path === "/setup") return <Setup options={options} />;
  if (path === "/how") return <How />;
  if (path === "/build") return <Build />;
  if (path !== "/") return <NotFound />;
  return (
    <Start
      options={options}
      starting={phase.kind === "starting" ? phase.channel : null}
      error={error}
      number={number}
      onNumber={setNumber}
      onBrowser={(engine) => void start({ channel: "web", engine })}
      onPhone={(number) => void start({ channel: "phone", number })}
    />
  );
}
