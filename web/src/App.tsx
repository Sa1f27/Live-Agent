import { LiveKitRoom, RoomAudioRenderer } from "@livekit/components-react";
import { useState } from "react";
import { Call } from "./components/Call";
import { Landing } from "./components/Landing";

type Session = { serverUrl: string; token: string };
type Phase = { kind: "idle" } | { kind: "connecting" } | { kind: "live"; session: Session } | { kind: "ended"; note?: string };

async function startSession(): Promise<Session> {
  const res = await fetch("/api/session", { method: "POST" });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.detail ?? "The agent isn't available right now. Try again in a minute.");
  return body as Session;
}

export function App() {
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const [error, setError] = useState<string | null>(null);

  const start = async () => {
    setError(null);
    setPhase({ kind: "connecting" });
    try {
      // Ask for the microphone first, so a refusal is explained before any room is created.
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((t) => t.stop());
      setPhase({ kind: "live", session: await startSession() });
    } catch (e) {
      const denied = e instanceof DOMException && (e.name === "NotAllowedError" || e.name === "SecurityError");
      setError(denied ? "Microphone access is blocked. Allow it in the address bar and start again." : (e as Error).message);
      setPhase({ kind: "idle" });
    }
  };

  if (phase.kind === "live") {
    return (
      <LiveKitRoom
        serverUrl={phase.session.serverUrl}
        token={phase.session.token}
        connect
        audio
        video={false}
        onDisconnected={() => setPhase({ kind: "ended" })}
        onError={(e) => setPhase({ kind: "ended", note: e.message })}
      >
        <RoomAudioRenderer />
        <Call />
      </LiveKitRoom>
    );
  }

  return (
    <Landing
      busy={phase.kind === "connecting"}
      error={error ?? (phase.kind === "ended" ? (phase.note ?? null) : null)}
      ended={phase.kind === "ended"}
      onStart={start}
    />
  );
}
