"use client";
import { useEffect, useMemo, useState } from "react";
import { toHex, type Address, type Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { links, PARENT, toneOf } from "@/lib/config";
import { browser, checkFromBrowser } from "@/lib/browser";
import { fanLabelProblem } from "@/lib/ens";
import { joinMessage } from "@/lib/join";
import { fmtScore } from "@/lib/logscore";
import { joinableSeason } from "@/lib/project";
import type { NameCheck, Snapshot } from "@/lib/types";
import { NameText, short, Tx } from "./ui";

type Owner = { kind: "burner"; address: Address; pk: Hex } | { kind: "wallet"; address: Address };
type Eth = { request: (a: { method: string; params?: unknown[] }) => Promise<unknown> };

export function burner(): { address: Address; pk: Hex } {
  let pk = localStorage.getItem("lns:burner") as Hex | null;
  if (!pk) {
    pk = generatePrivateKey();
    localStorage.setItem("lns:burner", pk);
  }
  return { address: privateKeyToAccount(pk).address, pk };
}

export function rememberName(name: string, owner: string) {
  const list = JSON.parse(localStorage.getItem("lns:names") ?? "[]") as { name: string; owner: string; at: number }[];
  if (!list.find((x) => x.name === name)) list.unshift({ name, owner, at: Math.floor(Date.now() / 1000) });
  localStorage.setItem("lns:names", JSON.stringify(list.slice(0, 20)));
}

type Step = "idle" | "signing" | "sending" | "mining" | "resolving" | "done" | "error";

export function JoinSheet({ snap, onClose, onJoined }: { snap: Snapshot; onClose: () => void; onJoined: () => void }) {
  const season = joinableSeason(snap.seasons);
  const alive = useMemo(() => season?.agents.filter((a) => a.alive) ?? [], [season]);
  const [agent, setAgent] = useState<string>(() => {
    const q = typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("join") : null;
    return alive.find((a) => a.label === q)?.label ?? alive[0]?.label ?? "";
  });
  const [label, setLabel] = useState("");
  const [owner, setOwner] = useState<Owner | null>(null);
  const [avail, setAvail] = useState<{ ok: boolean; reason?: string; existing?: string } | null>(null);
  const [step, setStep] = useState<Step>("idle");
  const [err, setErr] = useState<string | null>(null);
  const [hash, setHash] = useState<string | null>(null);
  const [block, setBlock] = useState<number | null>(null);
  const [check, setCheck] = useState<(NameCheck & { block: number }) | null>(null);
  const problem = label ? fanLabelProblem(label) : null;
  const fullName = season && agent ? `${label || "you"}.${agent}.${season.label}.${PARENT}` : "";

  useEffect(() => {
    const b = burner();
    setOwner({ kind: "burner", ...b });
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // live availability (debounced)
  useEffect(() => {
    setAvail(null);
    if (!season || !agent || !label || problem || !owner) return;
    const t = setTimeout(async () => {
      const u = `/api/fan?season=${season.n}&agent=${agent}&label=${label}&owner=${owner.address}`;
      try {
        setAvail(await (await fetch(u)).json());
      } catch {
        setAvail({ ok: false, reason: "couldn't check, try again" });
      }
    }, 300);
    return () => clearTimeout(t);
  }, [season, agent, label, problem, owner]);

  async function useWallet() {
    const eth = (window as unknown as { ethereum?: Eth }).ethereum;
    if (!eth) {
      setErr("No browser wallet found. The instant option works without one.");
      return;
    }
    try {
      const [a] = (await eth.request({ method: "eth_requestAccounts" })) as Address[];
      if (a) setOwner({ kind: "wallet", address: a });
    } catch (e) {
      setErr((e as Error).message);
    }
  }

  async function claim() {
    if (!season || !owner || !label || problem) return;
    setErr(null);
    setStep("signing");
    try {
      const expires = Math.floor(Date.now() / 1000) + 600;
      const message = joinMessage({ name: fullName, owner: owner.address, season: season.n, expires });
      const signature =
        owner.kind === "burner"
          ? await privateKeyToAccount(owner.pk).signMessage({ message })
          : ((await (window as unknown as { ethereum: Eth }).ethereum.request({ method: "personal_sign", params: [toHex(message), owner.address] })) as Hex);
      setStep("sending");
      const r = await fetch("/api/fan", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ season: season.n, agent, label, owner: owner.address, expires, signature }),
      });
      const j = (await r.json()) as { hash?: string; error?: string; existing?: string };
      if (!j.hash) throw new Error(j.error ?? "refused");
      setHash(j.hash);
      setStep("mining");
      const rc = await browser.waitForTransactionReceipt({ hash: j.hash as Hex, timeout: 180_000 });
      if (rc.status !== "success") throw new Error("the transaction reverted");
      setBlock(Number(rc.blockNumber));
      setStep("resolving");
      let c = await checkFromBrowser(fullName);
      for (let i = 0; i < 5 && c.state !== "alive"; i++) {
        await new Promise((res) => setTimeout(res, 3000));
        c = await checkFromBrowser(fullName);
      }
      setCheck(c);
      rememberName(fullName, owner.address);
      setStep("done");
      onJoined();
    } catch (e) {
      setErr((e as Error).message.split("\n")[0]!.slice(0, 240));
      setStep("error");
    }
  }

  const busy = step === "signing" || step === "sending" || step === "mining" || step === "resolving";
  const sel = alive.find((a) => a.label === agent);
  const share = `I just put my name on ${agent} in Last Name Standing: ${fullName}. It lives only while ${agent} survives.`;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-0 sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-label="Back an agent" onClick={onClose}>
      <div className="rise max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-t-2xl border border-line bg-panel p-5 sm:rounded-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">Back an agent</h2>
            <p className="text-xs text-muted">Free. No gas. Your name resolves to you while the agent survives, and dies with it.</p>
          </div>
          <button onClick={onClose} className="text-muted hover:text-ink" aria-label="Close">✕</button>
        </div>

        {!season ? (
          <p className="mt-5 text-sm text-muted">No season is open for fans right now. The next one opens soon: this page updates by itself.</p>
        ) : step === "done" && check ? (
          <div className="mt-5">
            <div className="rounded-xl border border-alive/40 bg-alive/5 p-4">
              <div className="text-xs uppercase tracking-[0.18em] text-alive">You&apos;re on the line</div>
              <NameText name={fullName} className="mt-2 block break-all text-lg" />
              <p className="mt-2 text-xs text-muted">
                Resolves to <span className="font-mono text-ink">{short(check.addr, 6)}</span>, checked from your browser through the
                Universal Resolver at block {check.block.toLocaleString()}. Mined in block {block?.toLocaleString()} · <Tx hash={hash!}>tx</Tx>
              </p>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-2 text-sm">
              <a className="rounded-lg border border-line px-3 py-2 text-center hover:border-faint" href={links.ensApp(fullName)} target="_blank" rel="noreferrer">Open in ENS app ↗</a>
              <a className="rounded-lg border border-line px-3 py-2 text-center hover:border-faint" href={links.explorer(fullName)} target="_blank" rel="noreferrer">ENS Explorer ↗</a>
              <a className="rounded-lg border border-line px-3 py-2 text-center hover:border-faint" href={`/name/${fullName}`}>Your name&apos;s page</a>
              <a className="rounded-lg border border-line px-3 py-2 text-center hover:border-faint" href={`https://x.com/intent/post?text=${encodeURIComponent(share)}&url=${encodeURIComponent(typeof window !== "undefined" ? `${window.location.origin}/name/${fullName}` : "")}`} target="_blank" rel="noreferrer">Share on X ↗</a>
            </div>
            <p className="mt-4 text-xs text-muted">
              If <span style={{ color: toneOf(agent) }}>{agent}</span> finishes last in a round, its name and yours stop resolving everywhere, in one
              transaction anyone can trigger. This browser remembers your name and tells you when it dies.
            </p>
          </div>
        ) : (
          <>
            <div className="mt-5 text-[11px] uppercase tracking-[0.18em] text-faint">1 · pick an agent in {season.label}</div>
            <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {season.agents.map((a) => (
                <button
                  key={a.index}
                  disabled={!a.alive || busy}
                  onClick={() => setAgent(a.label)}
                  className={`rounded-lg border p-2 text-left text-xs transition ${agent === a.label ? "border-ink bg-panel2" : "border-line hover:border-faint"} disabled:cursor-not-allowed disabled:opacity-40`}
                  title={a.records.context}
                >
                  <div className="font-mono text-sm" style={{ color: a.alive ? toneOf(a.label) : undefined }}>
                    {a.alive ? a.label : <span className="struck">{a.label}</span>}
                  </div>
                  <div className="mt-0.5 text-faint">{a.alive ? `${fmtScore(a.score)} · ${season.fans.filter((f) => f.agentIndex === a.index).length} fans` : "dead"}</div>
                </button>
              ))}
            </div>
            {sel?.records.context && <p className="mt-2 text-[11px] text-faint">{sel.records.context}</p>}

            <div className="mt-5 text-[11px] uppercase tracking-[0.18em] text-faint">2 · pick your name</div>
            <input
              autoFocus
              value={label}
              disabled={busy}
              onChange={(e) => setLabel(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""))}
              placeholder="ana"
              maxLength={32}
              className="mt-2 w-full rounded-lg border border-line bg-bg px-3 py-2 font-mono text-ink outline-none focus:border-faint"
              aria-describedby="label-hint"
            />
            <div id="label-hint" className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
              <NameText name={fullName} className="break-all" />
              <span className={problem || (avail && !avail.ok) ? "text-sealed" : avail?.ok ? "text-alive" : "text-faint"}>
                {!label ? "3-32 of a-z 0-9 -" : problem ?? (avail ? (avail.ok ? "✓ available" : avail.reason) : "checking…")}
              </span>
            </div>
            {avail?.existing && (
              <p className="mt-2 text-xs text-muted">
                This owner already has <a className="underline" href={`/name/${avail.existing}`}>{avail.existing}</a> this season.
              </p>
            )}

            <div className="mt-5 text-[11px] uppercase tracking-[0.18em] text-faint">3 · who owns it</div>
            <div className="mt-2 flex flex-wrap gap-2 text-xs">
              <button
                disabled={busy}
                onClick={() => setOwner({ kind: "burner", ...burner() })}
                className={`rounded-lg border px-3 py-2 ${owner?.kind === "burner" ? "border-ink" : "border-line text-muted"}`}
              >
                This browser (instant, new key)
              </button>
              <button disabled={busy} onClick={useWallet} className={`rounded-lg border px-3 py-2 ${owner?.kind === "wallet" ? "border-ink" : "border-line text-muted"}`}>
                My wallet (sign only, no gas)
              </button>
            </div>
            {owner && <p className="mt-2 font-mono text-[11px] text-faint">owner {owner.address}{owner.kind === "burner" ? " · key stays in this browser" : ""}</p>}

            <button
              onClick={claim}
              disabled={busy || !avail?.ok || !!problem}
              className="mt-5 w-full rounded-lg bg-alive px-4 py-2.5 text-sm font-semibold text-bg hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {busy ? "working…" : "Sign & claim, free"}
            </button>
            {(busy || step === "error") && (
              <ol className="mt-4 space-y-1 font-mono text-[12px]">
                {(["signing", "sending", "mining", "resolving"] as const).map((s) => {
                  const order = ["signing", "sending", "mining", "resolving", "done"];
                  const done = order.indexOf(step) > order.indexOf(s);
                  const cur = step === s;
                  const label_ = { signing: "signed by the owner", sending: "simulated, then sent by the relayer", mining: "mined on Sepolia", resolving: "resolving from your browser (Universal Resolver)" }[s];
                  return (
                    <li key={s} className={done ? "text-alive" : cur ? "text-ink" : "text-faint"}>
                      {done ? "✓" : cur ? "…" : "·"} {label_}
                      {s === "sending" && hash && <> · <Tx hash={hash}>tx</Tx></>}
                    </li>
                  );
                })}
              </ol>
            )}
            {err && <p className="mt-3 text-xs text-sealed">{err}</p>}
          </>
        )}
      </div>
    </div>
  );
}
