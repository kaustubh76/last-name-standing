"use client";
import { useState } from "react";

const ATTACKS = [
  ["kill", "Remove a living agent"],
  ["revive", "Revive a dead agent"],
  ["renew", "Renew a dead agent"],
  ["fallback", "Give the season a resolver"],
  ["repoint", "Repoint lastname.eth"],
  ["rewrite", "Rewrite an agent's address"],
] as const;
const AS = [
  ["you", "you (any address)"],
  ["deployer", "the deployer"],
  ["arena", "the Arena"],
  ["agentKey", "the agent's key"],
] as const;

type Res = { refused: boolean; what: string; from: string; error?: string; args?: { missing?: string[]; resource?: string }; note?: string; block?: number };

/** Simulates (eth_call, nothing is sent) a fixed attack as a chosen account against the live contracts. */
export function TryIt() {
  const [attack, setAttack] = useState<(typeof ATTACKS)[number][0]>("revive");
  const [as, setAs] = useState<(typeof AS)[number][0]>("deployer");
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<Res | null>(null);
  async function run() {
    setBusy(true);
    setRes(null);
    try {
      const r = await fetch("/api/try", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ attack, as }) });
      setRes(await r.json());
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="rounded-xl border border-line bg-panel p-4">
      <div className="text-[11px] uppercase tracking-[0.18em] text-faint">Try to cheat (simulated on the live contracts, nothing is sent)</div>
      <div className="mt-3 flex flex-wrap gap-2">
        {ATTACKS.map(([k, l]) => (
          <button key={k} onClick={() => setAttack(k)} className={`rounded-md border px-2.5 py-1 text-xs ${attack === k ? "border-ink text-ink" : "border-line text-muted hover:text-ink"}`}>
            {l}
          </button>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-muted">
        as
        {AS.map(([k, l]) => (
          <button key={k} onClick={() => setAs(k)} className={`rounded-md border px-2.5 py-1 ${as === k ? "border-ink text-ink" : "border-line hover:text-ink"}`}>
            {l}
          </button>
        ))}
        <button onClick={run} disabled={busy} className="ml-auto rounded-md bg-dead px-3 py-1.5 font-semibold text-bg hover:brightness-110 disabled:opacity-50">
          {busy ? "simulating…" : "Try it"}
        </button>
      </div>
      {res && (
        <div className={`rise mt-3 rounded-lg border p-3 text-sm ${res.refused ? "border-alive/30 bg-alive/5" : "border-dead bg-dead/10"}`}>
          <div className="text-xs text-muted">Attempt: {res.what} · from <span className="font-mono">{res.from}</span></div>
          {res.refused ? (
            <div className="mt-1">
              <span className="text-alive">✓ refused</span> by the contract:{" "}
              <code className="text-ink">{res.error}</code>
              {res.args?.missing && (
                <span className="text-muted"> · lacks <span className="text-ink">{res.args.missing.join(" | ")}</span> on resource {res.args.resource}</span>
              )}
              {res.block && <span className="text-faint"> · block {res.block.toLocaleString()}</span>}
            </div>
          ) : (
            <div className="mt-1 text-dead">{res.note ?? (res as { error?: string }).error}</div>
          )}
        </div>
      )}
    </div>
  );
}
