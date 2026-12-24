import { useDataChannel, useRoomContext, useTranscriptions, useVoiceAssistant } from "@livekit/components-react";
import { createAudioAnalyser, RoomEvent, Track, type LocalAudioTrack, type Participant, type RemoteAudioTrack, type RpcInvocationData } from "livekit-client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Mark, Sample } from "./trace";
import { STEP } from "./trace";

export type Channel = "web" | "phone";
export type Card = { slug: string; title: string; summary: string; image: string; links: Record<string, string> };
export type Line = { id: string; at: number; text: string; you: boolean };
export type Stage = "end_of_turn" | "llm_first_token" | "tts_first_audio" | "model_first_audio";
export type Reply = { ms: number; stages: Partial<Record<Stage, number>> };

export type Step = { status: string; at: number };

export const CALLER = "caller"; // the phone's identity in the room, set by the agent when it dials

/** The person in the conversation: this browser's visitor, or whoever holds the phone. */
export function usePersonIdentity(channel: Channel) {
  const room = useRoomContext();
  return channel === "phone" ? CALLER : room.localParticipant.identity;
}

/** How the call is going, step by step: the agent's own status and, for a phone, the ringing the carrier reports. */
export function useCallStatus(channel: Channel): { steps: Step[]; carrier: string } {
  const room = useRoomContext();
  const [steps, setSteps] = useState<Step[]>(() => [{ status: channel === "phone" ? "dialing" : "answered", at: Date.now() }]);
  const [carrier, setCarrier] = useState("");
  useEffect(() => {
    const read = () => {
      let next = "";
      for (const p of room.remoteParticipants.values()) {
        if (p.attributes["call.status"]) next = p.attributes["call.status"];
        if (p.attributes["call.carrier"]) setCarrier(p.attributes["call.carrier"]);
      }
      const sip = room.remoteParticipants.get(CALLER)?.attributes["sip.callStatus"];
      if (next === "dialing" && sip === "ringing") next = "ringing";
      // The last step stays when the agent has left.
      if (next) setSteps((prev) => (prev.at(-1)?.status === next ? prev : [...prev, { status: next, at: Date.now() }]));
    };
    read();
    const events = [RoomEvent.ParticipantAttributesChanged, RoomEvent.ParticipantConnected, RoomEvent.Connected] as const;
    events.forEach((e) => room.on(e, read));
    return () => events.forEach((e) => room.off(e, read));
  }, [room]);
  return { steps, carrier };
}

/** Both voices as numbers, 20 times a second. On a phone call the page listens to the levels and stays silent. */
export function useLevels(channel: Channel, marks: Mark[]) {
  const room = useRoomContext();
  const person = usePersonIdentity(channel);
  const samples = useRef<Sample[]>([]);
  useEffect(() => {
    type Meter = { sid: string; volume: () => number; stop: () => void };
    const meters: Partial<Record<keyof Sample, Meter>> = {};
    const meter = (who: keyof Sample, participant?: Participant) => {
      const track = participant?.getTrackPublication(Track.Source.Microphone)?.track as LocalAudioTrack | RemoteAudioTrack | undefined;
      const sid = track?.sid ?? track?.mediaStreamID;
      if (meters[who]?.sid === sid) return;
      meters[who]?.stop();
      delete meters[who];
      if (!track || !sid) return;
      // Chrome only feeds a remote track to the analyser while an element plays it, so a silent one does.
      const sink = channel === "phone" ? track.attach() : null;
      if (sink) sink.muted = true;
      const analyser = createAudioAnalyser(track, { smoothingTimeConstant: 0.3 });
      meters[who] = {
        sid,
        volume: () => (track.isMuted ? 0 : analyser.calculateVolume()),
        stop: () => {
          void analyser.cleanup();
          if (sink) track.detach(sink);
        },
      };
    };
    const id = setInterval(() => {
      const everyone: Participant[] = [room.localParticipant, ...room.remoteParticipants.values()];
      meter("you", everyone.find((p) => p.identity === person));
      meter("agent", everyone.find((p) => p.isAgent));
      const { current } = samples;
      marks.forEach((m) => (m.at = m.at < 0 ? current.length : m.at)); // a reply that has just started
      current.push({ you: meters.you?.volume() ?? 0, agent: meters.agent?.volume() ?? 0 });
      if (current.length > 1200) {
        current.splice(0, 600);
        marks.splice(0, marks.filter((m) => m.at < 600).length);
        marks.forEach((m) => (m.at -= 600));
      }
    }, STEP);
    return () => {
      clearInterval(id);
      Object.values(meters).forEach((m) => m.stop());
    };
  }, [room, person, channel, marks]);
  return samples;
}

/**
 * Reply times. The stages of a reply arrive on their own, some before its first sound and some after: speech and the
 * realtime model report only once they are done. The reply can also be started twice, when the visitor keeps talking,
 * so the newest value counts.
 */
export function useReplies(onReply: (ms: number) => void) {
  const [replies, setReplies] = useState<Reply[]>([]);
  const next = useRef<Reply["stages"]>({});
  const current = useRef<Reply | null>(null);
  useDataChannel("latency", (msg) => {
    try {
      const { kind, ms } = JSON.parse(new TextDecoder().decode(msg.payload)) as { kind: Stage | "first_audio"; ms: number };
      if (kind === "first_audio") {
        const reply = { ms, stages: next.current };
        next.current = {};
        current.current = reply;
        setReplies((prev) => [...prev, reply]);
        onReply(ms);
        return;
      }
      const late = kind === "tts_first_audio" || kind === "model_first_audio";
      const reply = current.current;
      if (late && reply && next.current.llm_first_token === undefined) {
        if (reply.stages[kind] !== undefined) return; // a later sentence of the same reply
        const full = { ...reply, stages: { ...reply.stages, [kind]: ms } };
        current.current = full;
        setReplies((prev) => [...prev.slice(0, -1), full]);
      } else next.current[kind] = ms;
    } catch {
      /* not ours */
    }
  });
  return replies;
}

/**
 * A spoken line can be transcribed late, after the reply has started. So it takes the last moment the person started
 * speaking before its text arrived, never earlier than their previous line. All times are this browser's clock.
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

export function useTranscript(channel: Channel) {
  const room = useRoomContext();
  const person = usePersonIdentity(channel);
  const { state } = useVoiceAssistant();
  const transcriptions = useTranscriptions();
  const [typed, setTyped] = useState<Line[]>([]);
  const [spokeAt, setSpokeAt] = useState<number[]>([]);
  const [arrived, setArrived] = useState<Record<string, number>>({});
  const speech = useRef({ on: false, endedAt: 0, agentSpoke: false });

  useEffect(() => {
    const fresh = transcriptions.filter((t) => !(t.streamInfo.id in arrived));
    if (fresh.length) setArrived((prev) => ({ ...prev, ...Object.fromEntries(fresh.map((t) => [t.streamInfo.id, Date.now()])) }));
  }, [transcriptions, arrived]);

  useEffect(() => {
    if (state === "speaking") speech.current.agentSpoke = true;
  }, [state]);

  useEffect(() => {
    const onSpeakers = (speakers: Participant[]) => {
      const s = speech.current;
      const now = speakers.some((p) => p.identity === person);
      // A pause under 2.5 s continues the same utterance, unless the agent has spoken since: then it is a new turn.
      if (now && !s.on && (Date.now() - s.endedAt > 2500 || s.agentSpoke)) {
        s.agentSpoke = false;
        setSpokeAt((prev) => [...prev, Date.now()]);
      }
      if (!now && s.on) s.endedAt = Date.now();
      s.on = now;
    };
    room.on(RoomEvent.ActiveSpeakersChanged, onSpeakers);
    return () => {
      room.off(RoomEvent.ActiveSpeakersChanged, onSpeakers);
    };
  }, [room, person]);

  const lines = useMemo(() => {
    const spoken = transcriptions
      .map((t) => ({
        id: t.streamInfo.id,
        at: arrived[t.streamInfo.id] ?? Date.now(),
        text: t.text,
        you: t.participantInfo.identity === person,
      }))
      .filter((l) => /[\p{L}\p{N}]/u.test(l.text)) // drop empty or punctuation-only segments
      .sort((a, b) => a.at - b.at);
    return [...placeSpokenLines(spoken, spokeAt), ...typed].sort((a, b) => a.at - b.at);
  }, [transcriptions, arrived, typed, spokeAt, person]);

  const type = useCallback(
    async (text: string) => {
      setTyped((prev) => [...prev, { id: `typed-${Date.now()}`, at: Date.now(), text, you: true }]);
      await room.localParticipant.sendText(text, { topic: "lk.chat" });
    },
    [room],
  );
  return { lines, type };
}

/** Projects the agent opens with an RPC while it talks about them, newest first. */
export function useCards() {
  const room = useRoomContext();
  const [cards, setCards] = useState<Card[]>([]);
  useEffect(() => {
    room.registerRpcMethod("show_project", async (data: RpcInvocationData) => {
      const card = JSON.parse(data.payload) as Card;
      setCards((prev) => [card, ...prev.filter((c) => c.slug !== card.slug)]);
      return "shown";
    });
    return () => room.unregisterRpcMethod("show_project");
  }, [room]);
  return cards;
}
