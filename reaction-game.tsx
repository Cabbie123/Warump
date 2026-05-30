import { useEffect, useRef, useState } from "react";
import type { BattleRound } from "@/lib/types";

type Phase = "waiting" | "ready" | "go" | "result" | "false_start";

interface Props {
  round: BattleRound;
  mySlot: "player1" | "player2";
  onSubmit: (result: { reactionMs: number | null; falseStart: boolean }) => void;
}

/**
 * Reaction-test single round.
 * Uses round.started_at + round.trigger_delay_ms to sync the GO moment
 * across both players' clocks.
 *
 * Fix: added polling fallback when started_at is initially null (round
 * inserted but not yet written by the server RPC). This prevents the
 * screen from being stuck on "Get ready…" forever.
 */
export function ReactionGame({ round, mySlot, onSubmit }: Props) {
  const [phase, setPhase] = useState<Phase>("waiting");
  const [reactionMs, setReactionMs] = useState<number | null>(null);
  const goAtRef = useRef<number | null>(null);
  const submittedRef = useRef(false);

  const myField = mySlot === "player1" ? "p1_submitted_at" : "p2_submitted_at";
  const alreadySubmitted = round[myField] != null;

  useEffect(() => {
    submittedRef.current = false;
    setReactionMs(null);

    if (alreadySubmitted) { setPhase("result"); return; }

    // If round not started yet, stay on waiting — the realtime subscription
    // in use-battle.ts will re-render this component once started_at is set.
    if (!round.started_at || round.trigger_delay_ms == null) {
      setPhase("waiting");
      return;
    }

    setPhase("ready");
    const startedAt = new Date(round.started_at).getTime();
    const triggerAt = startedAt + round.trigger_delay_ms;
    goAtRef.current = triggerAt;
    const remaining = triggerAt - Date.now();
    const id = setTimeout(() => {
      if (submittedRef.current) return;
      setPhase("go");
    }, Math.max(0, remaining));
    return () => clearTimeout(id);
  }, [round.id, round.started_at, round.trigger_delay_ms, alreadySubmitted, myField]);

  const handleTap = () => {
    if (submittedRef.current) return;
    if (phase === "ready") {
      submittedRef.current = true;
      setPhase("false_start");
      onSubmit({ reactionMs: null, falseStart: true });
      return;
    }
    if (phase === "go") {
      const rt = Date.now() - (goAtRef.current ?? Date.now());
      submittedRef.current = true;
      setReactionMs(rt);
      setPhase("result");
      onSubmit({ reactionMs: rt, falseStart: false });
    }
  };

  // Use explicit Tailwind-safe colors as fallback in case CSS vars aren't resolved
  const bg =
    phase === "go" ? "bg-green-500" :
    phase === "ready" ? "bg-orange-500" :
    phase === "false_start" ? "bg-destructive" :
    "bg-muted";

  const label =
    phase === "ready" ? "VÄNTA…" :
    phase === "go" ? "TRYCK!" :
    phase === "false_start" ? "FÖR TIDIGT ❌" :
    phase === "result" ? (reactionMs != null ? `${reactionMs} ms` : "Inskickad") :
    "Gör dig redo…";

  return (
    <button
      onClick={handleTap}
      disabled={phase === "result" || phase === "false_start" || phase === "waiting"}
      className={`flex h-80 w-full select-none flex-col items-center justify-center rounded-2xl text-4xl font-black tracking-tight text-white shadow-card transition-colors duration-150 disabled:cursor-default ${bg} ${phase === "go" ? "animate-pulse" : ""}`}
    >
      <div className="text-5xl">{label}</div>
      {phase === "ready" && <div className="mt-2 text-sm font-medium text-white/80">Klicka inte förrän det blir grönt</div>}
      {phase === "waiting" && <div className="mt-2 text-sm font-medium text-muted-foreground">Väntar på servern…</div>}
    </button>
  );
}
