import { useEffect, useRef, useState } from "react";
import type { BattleRound } from "@/lib/types";
import { isValidSwedishWord } from "@/lib/swedish-words";
import { Button } from "@/components/ui/button";

type Phase = "waiting" | "countdown" | "playing" | "done";
type LetterState = "correct" | "present" | "absent";

interface Props {
  round: BattleRound;
  mySlot: "player1" | "player2";
  onSubmit: (result: { reactionMs: number | null; falseStart: boolean }) => void;
}

function scoreGuess(guess: string, target: string): LetterState[] {
  const result: LetterState[] = Array(5).fill("absent");
  const targetArr: (string | null)[] = target.split("");
  for (let i = 0; i < 5; i++) {
    if (guess[i] === target[i]) { result[i] = "correct"; targetArr[i] = null; }
  }
  for (let i = 0; i < 5; i++) {
    if (result[i] === "correct") continue;
    const idx = targetArr.indexOf(guess[i]);
    if (idx !== -1) { result[i] = "present"; targetArr[idx] = null; }
  }
  return result;
}

/** Compute per-letter keyboard states (best state wins) */
function getKeyStates(guesses: string[], target: string): Record<string, LetterState> {
  const priority: Record<LetterState, number> = { correct: 3, present: 2, absent: 1 };
  const map: Record<string, LetterState> = {};
  for (const g of guesses) {
    const states = scoreGuess(g, target);
    g.split("").forEach((ch, i) => {
      const cur = map[ch];
      if (!cur || priority[states[i]] > priority[cur]) map[ch] = states[i];
    });
  }
  return map;
}

const ROWS = [
  ["q","w","e","r","t","y","u","i","o","p","å"],
  ["a","s","d","f","g","h","j","k","l","ö","ä"],
  ["GISSA","z","x","c","v","b","n","m","⌫"],
];

/**
 * Word Battle: Wordle-style with a random Swedish 5-letter word.
 *
 * Fixes:
 * - "waiting" phase when started_at is null (server RPC not yet written)
 * - Grid cells are compact (like the reference image)
 * - On-screen keyboard with Swedish layout (å, ä, ö) + letter coloring
 * - isValidSwedishWord now checks against the word list (in swedish-words.ts)
 * - Error messages in Swedish
 */
export function WordGame({ round, mySlot, onSubmit }: Props) {
  const payload = (round.payload ?? {}) as { word?: string; max_guesses?: number };
  const target = (payload.word ?? "").toLowerCase();
  const maxGuesses = payload.max_guesses ?? 6;

  const [phase, setPhase] = useState<Phase>("waiting");
  const [guesses, setGuesses] = useState<string[]>([]);
  const [current, setCurrent] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [shake, setShake] = useState(false);
  const startedAtRef = useRef<number | null>(null);
  const submittedRef = useRef(false);

  const myField = mySlot === "player1" ? "p1_submitted_at" : "p2_submitted_at";
  const alreadySubmitted = round[myField] != null;

  useEffect(() => {
    submittedRef.current = false;
    setGuesses([]); setCurrent(""); setError(null);

    if (alreadySubmitted) { setPhase("done"); return; }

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
    }, Math.max(0, playAt - Date.now()));
    return () => clearTimeout(id);
  }, [round.id, round.started_at, round.trigger_delay_ms, alreadySubmitted]);

  const triggerShake = () => {
    setShake(true);
    setTimeout(() => setShake(false), 500);
  };

  const submitGuess = () => {
    if (phase !== "playing" || submittedRef.current) return;
    const g = current.toLowerCase();
    if (g.length !== 5) {
      setError("Ordet måste vara 5 bokstäver");
      triggerShake();
      return;
    }
    if (!isValidSwedishWord(g)) {
      setError("Ordet finns inte i ordlistan");
      triggerShake();
      return;
    }
    setError(null);
    const next = [...guesses, g];
    setGuesses(next);
    setCurrent("");
    if (g === target) {
      submittedRef.current = true;
      setPhase("done");
      const ms = Date.now() - (startedAtRef.current ?? Date.now());
      onSubmit({ reactionMs: ms, falseStart: false });
    } else if (next.length >= maxGuesses) {
      submittedRef.current = true;
      setPhase("done");
      onSubmit({ reactionMs: null, falseStart: true });
    }
  };

  const giveUp = () => {
    if (submittedRef.current) return;
    submittedRef.current = true;
    setPhase("done");
    onSubmit({ reactionMs: null, falseStart: true });
  };

  const handleKey = (key: string) => {
    if (phase !== "playing") return;
    if (key === "⌫" || key === "Backspace") {
      setCurrent(c => c.slice(0, -1));
      return;
    }
    if (key === "GISSA" || key === "Enter") {
      submitGuess();
      return;
    }
    if (/^[a-zA-ZåäöÅÄÖ]$/.test(key) && current.length < 5) {
      setCurrent(c => c + key.toLowerCase());
    }
  };

  // Physical keyboard support
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => handleKey(e.key);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const keyStates = getKeyStates(guesses, target);

  return (
    <div className="flex flex-col items-center gap-2">
      {/* Grid */}
      <div className="grid gap-1">
        {Array.from({ length: maxGuesses }).map((_, row) => {
          const g = guesses[row];
          const isActive = row === guesses.length && phase === "playing";
          const displayLetters = g
            ? g.split("")
            : isActive
            ? current.padEnd(5, " ").split("")
            : Array(5).fill(" ");
          const states = g ? scoreGuess(g, target) : null;
          const isShaking = isActive && shake;

          return (
            <div
              key={row}
              className={`flex gap-1 ${isShaking ? "animate-bounce" : ""}`}
            >
              {displayLetters.map((ch, i) => {
                const s = states?.[i];
                const filled = ch.trim() !== "";
                const cls =
                  s === "correct"
                    ? "bg-green-500 text-white border-green-500"
                    : s === "present"
                    ? "bg-yellow-500 text-white border-yellow-500"
                    : s === "absent"
                    ? "bg-gray-500 text-white border-gray-500"
                    : filled
                    ? "bg-background border-primary text-foreground"
                    : "bg-background border-border text-foreground";
                return (
                  <div
                    key={i}
                    className={`flex h-10 w-10 items-center justify-center rounded border-2 text-base font-bold uppercase transition-colors ${cls}`}
                  >
                    {ch.trim()}
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>

      {error && (
        <p className="text-xs font-semibold text-destructive">{error}</p>
      )}

      {phase === "waiting" && (
        <p className="text-center text-sm text-muted-foreground">Väntar på servern…</p>
      )}
      {phase === "countdown" && (
        <p className="text-center text-sm text-muted-foreground">Gör dig redo…</p>
      )}

      {/* On-screen keyboard */}
      {phase === "playing" && (
        <div className="mt-1 flex flex-col items-center gap-1 w-full">
          {ROWS.map((row, ri) => (
            <div key={ri} className="flex gap-1">
              {row.map((k) => {
                const st = keyStates[k];
                const isSpecial = k === "GISSA" || k === "⌫";
                const keyColor =
                  st === "correct"
                    ? "bg-green-500 text-white"
                    : st === "present"
                    ? "bg-yellow-500 text-white"
                    : st === "absent"
                    ? "bg-gray-500 text-white"
                    : "bg-muted text-foreground";
                return (
                  <button
                    key={k}
                    onMouseDown={(e) => { e.preventDefault(); handleKey(k); }}
                    className={`flex items-center justify-center rounded text-xs font-bold uppercase select-none transition-colors
                      ${isSpecial ? "px-2 h-10 min-w-[48px]" : "h-10 w-8"}
                      ${keyColor}`}
                  >
                    {k}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      )}

      {phase === "playing" && (
        <div className="flex gap-2 mt-1">
          <Button variant="outline" size="sm" onClick={giveUp}>Ge upp rundan</Button>
        </div>
      )}

      {phase === "done" && (
        <div className="rounded-lg border border-border p-3 text-center text-sm w-full">
          <p className="font-semibold">
            {guesses[guesses.length - 1] === target ? "Du löste ordet! 🎉" : "Rundan slut"}
          </p>
          <p className="text-muted-foreground">
            Ordet var: <span className="font-mono font-bold uppercase">{target}</span>
          </p>
          <p className="mt-1 text-xs text-muted-foreground">Väntar på motståndaren…</p>
        </div>
      )}
    </div>
  );
}
