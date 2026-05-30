import { useEffect, useRef, useState } from "react";
import type { BattleRound } from "@/lib/types";

type Phase = "waiting" | "countdown" | "playing" | "done";

interface Target { id: number; x: number; y: number; bornAt: number; }

interface Props {
  round: BattleRound;
  mySlot: "player1" | "player2";
  onSubmit: (result: { reactionMs: number | null; falseStart: boolean }) => void;
}

/**
 * Aim training: 10 second window. Click as many targets as possible.
 * "reactionMs" is repurposed to store hit count for this game mode (higher wins).
 *
 * Fix: added "waiting" phase when started_at is null so the component doesn't
 * get stuck on "Get ready…" without ever transitioning to "playing".
 */
export function AimGame({ round, mySlot, onSubmit }: Props) {
  const duration = (round.payload as { duration_ms?: number } | null)?.duration_ms ?? 10000;
  const [phase, setPhase] = useState<Phase>("waiting");
  const [hits, setHits] = useState(0);
  const [misses, setMisses] = useState(0);
  const [target, setTarget] = useState<Target | null>(null);
  const [remaining, setRemaining] = useState(duration);
  const submittedRef = useRef(false);
  const hitsRef = useRef(0);
  const startedAtRef = useRef<number | null>(null);
  const areaRef = useRef<HTMLDivElement>(null);

  const myField = mySlot === "player1" ? "p1_submitted_at" : "p2_submitted_at";
  const alreadySubmitted = round[myField] != null;

  useEffect(() => {
    submittedRef.current = false;
    hitsRef.current = 0;
    setHits(0); setMisses(0); setTarget(null); setRemaining(duration);

    if (alreadySubmitted) { setPhase("done"); return; }

    // Wait for server to write started_at via RPC before scheduling countdown
    if (!round.started_at || round.trigger_delay_ms == null) {
      setPhase("waiting");
      return;
    }

    setPhase("countdown");
    const startedAt = new Date(round.started_at).getTime();
    const playAt = startedAt + round.trigger_delay_ms;
    const id = setTimeout(() => {
      startedAtRef.current = Date.now();
      setPhase("playing");
      spawnTarget();
    }, Math.max(0, playAt - Date.now()));
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [round.id, round.started_at, round.trigger_delay_ms, alreadySubmitted]);

  // Timer
  useEffect(() => {
    if (phase !== "playing") return;
    const tick = setInterval(() => {
      const elapsed = Date.now() - (startedAtRef.current ?? Date.now());
      const left = Math.max(0, duration - elapsed);
      setRemaining(left);
      if (left <= 0 && !submittedRef.current) {
        submittedRef.current = true;
        setPhase("done");
        onSubmit({ reactionMs: hitsRef.current, falseStart: false });
      }
    }, 50);
    return () => clearInterval(tick);
  }, [phase, duration, onSubmit]);

  const spawnTarget = () => {
    const area = areaRef.current?.getBoundingClientRect();
    const w = area?.width ?? 320;
    const h = area?.height ?? 320;
    const r = 36;
    setTarget({
      id: Math.random(),
      x: r + Math.random() * Math.max(1, w - 2 * r),
      y: r + Math.random() * Math.max(1, h - 2 * r),
      bornAt: Date.now(),
    });
  };

  const hit = () => {
    hitsRef.current += 1;
    setHits(hitsRef.current);
    spawnTarget();
  };
  const miss = () => {
    if (phase !== "playing") return;
    setMisses(m => m + 1);
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between text-sm">
        <span className="font-mono">Träffar: <span className="text-2xl font-bold neon-text">{hits}</span></span>
        <span className="font-mono text-muted-foreground">Miss: {misses}</span>
        <span className="font-mono">{(remaining / 1000).toFixed(1)}s</span>
      </div>
      <div
        ref={areaRef}
        onClick={miss}
        className="relative h-80 w-full overflow-hidden rounded-2xl bg-muted/40 ring-1 ring-border select-none"
      >
        {(phase === "waiting" || phase === "countdown") && (
          <div className="absolute inset-0 flex items-center justify-center text-3xl font-bold text-muted-foreground">
            {phase === "waiting" ? "Väntar på servern…" : "Gör dig redo…"}
          </div>
        )}
        {phase === "playing" && target && (
          <button
            key={target.id}
            onClick={(e) => { e.stopPropagation(); hit(); }}
            className="absolute h-16 w-16 -translate-x-1/2 -translate-y-1/2 rounded-full bg-green-500 shadow-lg ring-4 ring-background animate-pulse"
            style={{ left: target.x, top: target.y }}
            aria-label="target"
          />
        )}
        {phase === "done" && (
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <div className="text-sm text-muted-foreground">Slutresultat</div>
            <div className="text-5xl font-black neon-text">{hits}</div>
            <div className="mt-2 text-xs text-muted-foreground">Inskickad — väntar på motståndaren…</div>
          </div>
        )}
      </div>
    </div>
  );
}
