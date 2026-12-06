"use client";
import { useState } from "react";
import { ELIMINATOR, KEEPER_GRACE_SEC } from "@/lib/config";
import type { Stage } from "@/lib/project";
import type { AgentSnap, RoundSnap, SeasonSnap, Snapshot } from "@/lib/types";
import { fmtDur, hm, Tx } from "./ui";

/** The death-row lever: Eliminator.eliminate(season) is permissionless and takes no target, so any
 *  visitor may run the removal the scores already decided. We relay it (simulate first, no wallet). */
export function Lever({
  season,
  stage,
  round,
  loser,
  now,
  onPulled,
}: {
  snap: Snapshot;
  season: SeasonSnap;
  stage: Stage;
  round: RoundSnap | null;
  loser: AgentSnap | null;
  now: number;
  onPulled: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [st, setSt] = useState<{ busy?: boolean; hash?: string; error?: string }>({});
  const ready = stage === "deathrow" && !!loser;
  const why =
    stage === "commit" && round
      ? `Agents are sealing. Earliest settle: after ${hm(round.tRes)} plus a Chainlink round.`
      : stage === "reveal" && round
        ? `Resolve time is ${hm(round.tRes)} (in ${fmtDur(round.tRes - now)}); then Chainlink must publish.`
        : stage === "oracle"
          ? "Waiting for Chainlink rounds at or after resolve time. The keeper settles as soon as they land."
          : stage === "setup"
            ? "The season hasn't started."
            : stage === "finished"
              ? "Season over: one name left standing."
              : "Nothing to remove right now.";

  async function pull() {
    setSt({ busy: true });
    try {
      const r = await fetch("/api/lever", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ season: season.n }) });
      const j = (await r.json()) as { hash?: string; error?: string; code?: string };
      if (j.hash) {
        setSt({ hash: j.hash });
        setTimeout(onPulled, 4000);
        setTimeout(onPulled, 12000);
      } else if (j.code === "AlreadyEliminated" || j.code === "NotSettled") setSt({ error: "Someone got there first (the keeper or another visitor). Watch the tree." });
      else setSt({ error: j.error ?? "refused" });
    } catch (e) {
      setSt({ error: (e as Error).message });
    }
  }

  return (
    <div className="relative flex items-center gap-2">
      {ready ? (
        <button
          onClick={pull}
          disabled={st.busy || !!st.hash}
          className="glow rounded-lg bg-dead px-3 py-1.5 text-xs font-semibold text-bg hover:brightness-110 disabled:opacity-60"
          title={`Calls Eliminator.eliminate(${season.n}) on ${ELIMINATOR}`}
        >
          {st.busy ? "pulling…" : st.hash ? "pulled ✓" : `☠ Pull the lever · remove ${loser!.label}`}
        </button>
      ) : (
        <button onClick={() => setOpen(!open)} className="rounded-lg border border-line px-3 py-1.5 text-xs text-muted hover:text-ink" aria-expanded={open}>
          Lever 🔒 <span className="text-faint">why?</span>
        </button>
      )}
      {st.hash && <Tx hash={st.hash} className="text-xs">tx</Tx>}
      {(open || st.error) && (
        <div className="absolute right-0 top-9 z-20 w-80 rounded-lg border border-line bg-panel2 p-3 text-xs text-muted shadow-xl">
          {st.error ? <p className="text-sealed">{st.error}</p> : <p>{why}</p>}
          <p className="mt-2">
            Removing the loser is <span className="text-ink">permissionless</span>: <code className="text-ink">Eliminator.eliminate(season)</code> takes no
            target; the Arena&apos;s scores name the loser. When a round is settled, anyone can pull this lever (we pay the gas)
            {KEEPER_GRACE_SEC ? `, and the keeper does it after ${Math.round(KEEPER_GRACE_SEC / 60)} min` : ""}.
          </p>
          <button className="mt-2 text-faint hover:text-ink" onClick={() => { setOpen(false); setSt({}); }}>close</button>
        </div>
      )}
    </div>
  );
}
