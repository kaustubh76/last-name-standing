"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { KEEPER_GRACE_SEC, links, PARENT, toneOf } from "@/lib/config";
import { fmtScore, MISS, score } from "@/lib/logscore";
import { currentSeason, fmtPrice, joinableSeason, project, stageOf, type FeedRace, type Projection, type QView } from "@/lib/project";
import type { AgentSnap, ChainEvent, FanSnap, SeasonSnap, Snapshot } from "@/lib/types";
import { useLeague, useNow } from "@/hooks/useLeague";
import { JoinSheet } from "./JoinSheet";
import { Lever } from "./Lever";
import { ago, Chip, clock, fmtDur, hm, NameText, Panel, short, StateBadge, Tx, VerifyLinks } from "./ui";

const QUESTIONS = (s: SeasonSnap) => [
  { short: "ETH ↑", long: "Will ETH/USD be higher at resolve than at lock?" },
  { short: "BTC ↑", long: "Will BTC/USD be higher at resolve than at lock?" },
  { short: `|ETH| > ${(s.x1Bps / 100).toFixed(2)}%`, long: `Will ETH move more than ${(s.x1Bps / 100).toFixed(2)}% either way?` },
  { short: `|ETH| > ${(s.x2Bps / 100).toFixed(2)}%`, long: `Will ETH move more than ${(s.x2Bps / 100).toFixed(2)}% either way?` },
];

/** A death being played: by a live Eliminated event, the replay button, or auto-play on load. */
export interface Replay {
  season: number;
  index: number;
  started: number; // ms
}

export function Arena({ initial }: { initial: Snapshot }) {
  const { snap, error, refresh, clock: clk } = useLeague(initial);
  const now = useNow(clk, initial.servedAt);
  const [seasonN, setSeasonN] = useState<number | null>(null);
  const [replay, setReplay] = useState<Replay | null>(null);
  const [joinOpen, setJoinOpen] = useState(false);
  const season = useMemo(
    () => (seasonN === null ? currentSeason(snap.seasons) : snap.seasons.find((s) => s.n === seasonN)) ?? currentSeason(snap.seasons),
    [snap.seasons, seasonN],
  );
  const joinable = joinableSeason(snap.seasons);

  // play the cascade when a new elimination lands, and on load if one happened in the last 5 min
  const seenDeaths = useRef<Set<string> | null>(null);
  useEffect(() => {
    const deaths = snap.events.filter((e) => e.kind === "Eliminated");
    const keys = new Set(deaths.map((e) => e.tx));
    if (seenDeaths.current === null) {
      seenDeaths.current = keys;
      const recent = deaths[0];
      if (recent && snap.servedAt - recent.at < 300 && recent.index !== undefined) {
        setReplay({ season: recent.season, index: recent.index, started: Date.now() });
      }
      return;
    }
    for (const d of deaths) {
      if (!seenDeaths.current.has(d.tx) && d.index !== undefined) {
        setSeasonN(d.season);
        setReplay({ season: d.season, index: d.index, started: Date.now() });
      }
    }
    seenDeaths.current = keys;
  }, [snap.events, snap.servedAt]);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).has("join")) setJoinOpen(true);
  }, []);

  return (
    <div className="mx-auto w-full max-w-7xl overflow-x-clip px-4 pb-16 sm:px-6">
      <Header snap={snap} error={error} now={now} />
      <Hero snap={snap} season={season} joinable={!!joinable} onJoin={() => setJoinOpen(true)} />
      {snap.seasons.length > 1 && (
        <div className="mt-6 flex items-center gap-2 text-xs" role="tablist" aria-label="Seasons">
          {snap.seasons.map((s) => (
            <button
              key={s.n}
              role="tab"
              aria-selected={season?.n === s.n}
              onClick={() => setSeasonN(s.n)}
              className={`rounded-md border px-2.5 py-1 font-mono ${season?.n === s.n ? "border-ink text-ink" : "border-line text-muted hover:text-ink"}`}
            >
              {s.label} · {["", "setup", "live", "finished"][s.phase]}
            </button>
          ))}
        </div>
      )}
      {season ? (
        <>
          <RoundStrip snap={snap} season={season} now={now} onPulled={refresh} />
          <div className="mt-4 grid gap-4 lg:grid-cols-12">
            <Panel
              className="lg:col-span-7"
              title="Live ENS tree"
              right={<span title="Every dot is a Universal Resolver call at the block shown"><span className="hidden sm:inline">each dot = a Universal Resolver call · </span>block {snap.block.toLocaleString()}</span>}
            >
              <Tree snap={snap} season={season} replay={replay} onReplayDone={() => setReplay(null)} />
            </Panel>
            <div className="flex min-w-0 flex-col gap-4 lg:col-span-5">
              <Standings snap={snap} season={season} now={now} />
              <JoinCta joinable={joinable} onJoin={() => setJoinOpen(true)} />
            </div>
          </div>
          <Forecasts snap={snap} season={season} now={now} />
          <div className="mt-4 grid gap-4 lg:grid-cols-12">
            <ChainLog snap={snap} className="lg:col-span-7" />
            <LastDeath snap={snap} now={now} onReplay={(r) => { setSeasonN(r.season); setReplay(r); }} className="lg:col-span-5" />
          </div>
        </>
      ) : (
        <Panel className="mt-6" title="No season yet">
          <p className="text-muted">The Arena has no season. The first one appears here the moment it is created on-chain.</p>
        </Panel>
      )}
      <Footer />
      {joinOpen && <JoinSheet snap={snap} onClose={() => setJoinOpen(false)} onJoined={refresh} />}
    </div>
  );
}

// ───────────────────────────── header / hero ─────────────────────────────
function Header({ snap, error, now }: { snap: Snapshot; error: string | null; now: number }) {
  const lag = Math.max(0, now - snap.blockTime);
  return (
    <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line py-4">
      <Link href="/" className="group flex items-baseline gap-3">
        <span className="font-mono text-sm font-semibold tracking-[0.3em] text-ink">LAST NAME STANDING</span>
        <span className="hidden text-xs text-faint sm:inline">ENSv2 · Bloxchain · Chainlink · Sepolia</span>
      </Link>
      <nav className="flex items-center gap-4 text-sm">
        <span className="flex items-center gap-2 font-mono text-xs text-muted" aria-live="polite">
          {error ? (
            <span className="text-sealed" title={error}>● {error}</span>
          ) : (
            <span className="flex items-center gap-1.5">
              <span key={snap.block} className="pulse inline-block size-1.5 rounded-full bg-alive" />
              block {snap.block.toLocaleString()} · {Math.round(lag)}s ago
            </span>
          )}
        </span>
        <Link className="text-muted hover:text-ink" href="/proof">Proof</Link>
        <Link className="text-muted hover:text-ink" href="/build">Build on it</Link>
      </nav>
    </header>
  );
}

function Hero({ snap, season, joinable, onJoin }: { snap: Snapshot; season?: SeasonSnap; joinable: boolean; onJoin: () => void }) {
  const all = snap.seasons.flatMap((s) => [...s.agents.map((a) => a.check), ...s.fans.map((f) => f.check)]);
  const alive = all.filter((c) => c.state === "alive").length;
  const dead = all.filter((c) => c.state === "dead").length;
  const lastDeath = snap.events.find((e) => e.kind === "Eliminated");
  return (
    <section className="grid gap-6 py-8 lg:grid-cols-12 lg:py-10">
      <div className="lg:col-span-8">
        <h1 className="text-3xl font-semibold leading-tight tracking-tight sm:text-5xl">
          Lose the round,
          <br />
          <span className="text-dead/90">lose the name.</span>
        </h1>
        <p className="mt-4 max-w-2xl text-base text-muted sm:text-lg">
          Four autonomous forecasting agents each hold an ENS name. After every round the worst forecaster&apos;s name is
          deleted, and <span className="text-ink">every fan name under it dies too</span>, in one transaction, in every app that
          looks it up. No person holds the kill switch.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <button
            onClick={onJoin}
            className="rounded-lg bg-alive px-4 py-2.5 text-sm font-semibold text-bg hover:brightness-110 disabled:opacity-40"
          >
            {joinable ? "Back an agent → get a free ENS name" : "Back an agent (opens with the next season)"}
          </button>
          <Link href="/proof" className="rounded-lg border border-line px-4 py-2.5 text-sm text-ink hover:border-faint">
            Verify it yourself →
          </Link>
        </div>
        <ol className="mt-8 grid gap-2 text-xs text-muted sm:grid-cols-4">
          {[
            ["1 · seal", "Each agent commits a hash of 4 probabilities through its governed Bloxchain vault."],
            ["2 · reveal", "After commits close, the forecasts open on-chain. Copying is impossible."],
            ["3 · settle", "Chainlink rounds nobody can choose decide the 4 answers. Log score."],
            ["4 · delete", "Lowest total loses its ENS name. Its fans' names die in the same transaction."],
          ].map(([h, t]) => (
            <li key={h} className="rounded-lg border border-line bg-panel/60 p-3">
              <div className="font-mono text-[11px] uppercase tracking-widest text-ink">{h}</div>
              <div className="mt-1 leading-snug">{t}</div>
            </li>
          ))}
        </ol>
      </div>
      <div className="lg:col-span-4">
        <div className="rounded-xl border border-line bg-panel p-5">
          <div className="text-[11px] uppercase tracking-[0.18em] text-muted">Right now, through the Universal Resolver</div>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <div>
              <div className="font-mono text-3xl text-alive">{alive}</div>
              <div className="text-xs text-muted">names resolve</div>
            </div>
            <div>
              <div className="font-mono text-3xl text-dead/90">{dead}</div>
              <div className="text-xs text-muted">names are dead</div>
            </div>
          </div>
          {lastDeath && (
            <p className="mt-4 text-xs text-muted">
              Last death: <span className="text-ink">{lastDeath.label}</span> (s{lastDeath.season} r{lastDeath.round}),{" "}
              {ago(snap.servedAt - lastDeath.at)} · <Tx hash={lastDeath.tx}>tx</Tx>
            </p>
          )}
          {season && (
            <p className="mt-2 text-xs text-muted">
              Parent <NameText name={snap.parent} /> has <span className="text-ink">no resolver</span>: a dead name has
              nothing to fall back on ({snap.parentCheck.state === "dead" ? "verified ✓" : "check failed"}).
            </p>
          )}
        </div>
      </div>
    </section>
  );
}

// ───────────────────────────── round strip ─────────────────────────────
function RoundStrip({ snap, season, now, onPulled }: { snap: Snapshot; season: SeasonSnap; now: number; onPulled: () => void }) {
  const sv = stageOf(season, now);
  const steps = ["commit", "reveal", "oracle", "deathrow"] as const;
  const stepLabel = { commit: "seal", reveal: "reveal", oracle: "oracle", deathrow: "death row" };
  const round = sv.round;
  const proj = round && !round.settled ? project(season, round, snap.feeds, now) : null;
  const champion = season.champion ? season.agents.find((a) => a.index === season.champion - 1) : undefined;
  const claim = snap.prizePool.claims.find((c) => c.season === season.n);
  const loser = round && round.settled && !round.eliminated ? project(season, round, snap.feeds, now).loser : null;

  return (
    <section className="mt-6 rounded-xl border border-line bg-panel" aria-live="polite">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line px-4 py-3">
        <span className="font-mono text-sm text-ink">
          {season.label}
          {season.phase === 2 && round && <> · round {round.r}</>}
        </span>
        {season.phase === 2 && (
          <ol className="flex flex-wrap items-center gap-1 text-[11px] font-mono">
            {steps.map((s, i) => {
              const active = sv.stage === s;
              const done = steps.indexOf(sv.stage as (typeof steps)[number]) > i;
              return (
                <li key={s} className="flex items-center gap-1">
                  <span
                    className={`rounded px-1.5 py-0.5 ${active ? (s === "deathrow" ? "bg-dead text-bg" : s === "oracle" ? "bg-oracle text-bg" : "bg-ink text-bg") : done ? "text-ink" : "text-faint"}`}
                  >
                    {done ? "✓ " : ""}
                    {stepLabel[s]}
                  </span>
                  {i < steps.length - 1 && <span className="text-faint">▸</span>}
                </li>
              );
            })}
          </ol>
        )}
        <div className="ml-auto">
          <Lever snap={snap} season={season} stage={sv.stage} round={round} loser={loser} now={now} onPulled={onPulled} />
        </div>
      </div>
      <div className="px-4 py-3 text-sm">
        {sv.stage === "setup" && (
          <p className="text-muted">
            <span className="text-ink">{season.label} is set up</span> with {season.agentCount} agents. The roster locks when it
            starts; until then (and while it is live) anyone can back an agent and get a name under it.
          </p>
        )}
        {sv.stage === "finished" && (
          <p className="text-muted">
            <span className="text-ink">{season.label} is over.</span> Champion{" "}
            {champion ? <NameText name={champion.name} /> : "?"}: the last name standing.{" "}
            {claim ? (
              <>
                Its prize ({(Number(claim.amountWei) / 1e18).toFixed(3)} ETH, released after the Treasury&apos;s 24h review) was paid to
                its vault <Tx hash={claim.tx}>{short(claim.to)}</Tx>, the address its ENSIP-31 record names.
              </>
            ) : (
              <>Prize: not claimed yet (the pool releases funds only after the Treasury&apos;s 24h review).</>
            )}
          </p>
        )}
        {(sv.stage === "commit" || sv.stage === "reveal") && round && (
          <p className="text-muted">
            {sv.stage === "commit" ? (
              <>
                <span className="text-sealed">Agents are sealing forecasts</span>:{" "}
                {season.aliveCount - sv.missingCommits.length}/{season.aliveCount} sealed. Commits close in{" "}
                <span className="font-mono text-ink">{fmtDur(round.commitClose - now)}</span> ({hm(round.commitClose)}).
              </>
            ) : (
              <>
                <span className="text-ink">Forecasts are open</span>:{" "}
                {round.entries.filter((e) => e.revealed).length}/{season.aliveCount} revealed. Prices are taken from the first
                Chainlink rounds at or after {hm(round.commitClose)} (lock) and {hm(round.tRes)} (resolve, in{" "}
                <span className="font-mono text-ink">{fmtDur(round.tRes - now)}</span>).
              </>
            )}
            {sv.stage === "reveal" && sv.missingReveals.length > 0 && now - round.commitClose > 120 && (
              <span className="ml-2 text-sealed">stalled? {sv.missingReveals.map((a) => a.label).join(", ")} not revealed</span>
            )}
          </p>
        )}
        {sv.stage === "oracle" && round && (
          <p className="text-muted">
            <span className="text-oracle">Waiting for Chainlink.</span> Resolve time {hm(round.tRes)} passed {fmtDur(now - round.tRes)} ago;
            settling needs the first ETH/USD and BTC/USD rounds at or after it. Sepolia feeds tick about every{" "}
            {Math.round(snap.feeds.eth.medianIntervalSec / 60)} min. The keeper settles the moment they land.
          </p>
        )}
        {sv.stage === "deathrow" && round && loser && (
          <p className="text-muted">
            <span className="text-dead">☠ Death row.</span> The round is settled and <NameText name={loser.name} /> finished last.
            Removing it is permissionless: anyone may pull the lever{KEEPER_GRACE_SEC ? `; the keeper does it ${fmtDur(Math.max(0, (round.settledAt ?? now) + KEEPER_GRACE_SEC - now))} from now` : ""}.
          </p>
        )}
        {proj && <OracleRace proj={proj} season={season} round={round!} now={now} />}
      </div>
    </section>
  );
}

function feedLine(f: FeedRace, commitClose: number, tRes: number) {
  const lock =
    f.state === "pending" || f.state === "locked-no-move"
      ? `lock ⏳ no round since ${hm(commitClose)} (last ${hm(f.latest.updatedAt)})`
      : `lock ✓ ${hm(f.lock!.updatedAt)} $${fmtPrice(f.lock!.answer)}`;
  const res =
    f.state === "final" || f.state === "final-no-move"
      ? `resolve ✓ ${hm((f.res ?? f.lock)!.updatedAt)}`
      : f.state === "locked-no-move"
        ? "resolve = lock round (no move, locked in)"
        : `resolve ⏳ needs a round ≥ ${hm(tRes)}`;
  return `${lock} · ${res}`;
}

function qChip(q: QView, label: string, title: string, tRes: number) {
  const ans = q.value ? "YES" : "NO";
  const map = {
    settled: { t: `${ans}`, tone: q.value ? "alive" : "line" },
    final: { t: `${ans} · final`, tone: q.value ? "alive" : "line" },
    locked: { t: `${ans} · locked in`, tone: "line" },
    provisional: { t: `${ans}? provisional`, tone: "oracle" },
    "if-no-tick": { t: `${ans}? if no tick by ${hm(tRes)}`, tone: "sealed" },
  } as const;
  const m = map[q.certainty];
  return (
    <Chip key={label} tone={m.tone as never} title={title}>
      {label}: {m.t}
    </Chip>
  );
}

function OracleRace({ proj, season, round, now }: { proj: Projection; season: SeasonSnap; round: NonNullable<ReturnType<typeof stageOf>["round"]>; now: number }) {
  const qs = QUESTIONS(season);
  if (now < round.commitClose) return null;
  return (
    <div className="mt-3 rounded-lg border border-line bg-panel2/60 p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="text-[11px] uppercase tracking-[0.18em] text-oracle">Oracle race</div>
        <div className="text-[11px] text-faint" title="If no Chainlink round lands between lock and resolve, lock and resolve are the same round: that feed's questions settle as 'no move' (NO).">
          rule: no tick between lock and resolve = no move (all NO)
        </div>
      </div>
      <div className="mt-2 space-y-1 font-mono text-[12px] text-muted">
        <div><span className="text-ink">ETH/USD</span> {feedLine(proj.eth, round.commitClose, round.tRes)}</div>
        <div><span className="text-ink">BTC/USD</span> {feedLine(proj.btc, round.commitClose, round.tRes)}</div>
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5">{proj.q.map((q, i) => qChip(q, qs[i]!.short, qs[i]!.long, round.tRes))}</div>
      {proj.loser && (
        <p className="mt-2 text-xs text-muted">
          {proj.determined ? (
            <>
              <span className="text-dead">Determined:</span> every answer is fixed, so <NameText name={proj.loser.name} /> goes when this
              round settles.
            </>
          ) : (
            <>
              If these hold: <NameText name={proj.loser.name} /> goes.
            </>
          )}
        </p>
      )}
    </div>
  );
}

// ───────────────────────────── tree ─────────────────────────────
function Tree({ snap, season, replay, onReplayDone }: { snap: Snapshot; season: SeasonSnap; replay: Replay | null; onReplayDone: () => void }) {
  const [t, setT] = useState(0);
  useEffect(() => {
    if (!replay) return;
    const i = setInterval(() => setT(Date.now() - replay.started), 60);
    const done = setTimeout(onReplayDone, 6500);
    return () => {
      clearInterval(i);
      clearTimeout(done);
    };
  }, [replay, onReplayDone]);
  const playing = replay && replay.season === season.n ? replay : null;
  const others = snap.seasons.filter((s) => s.n !== season.n);
  const identities = season.agents.filter((a) => a.records.identity);
  const projLoser = (() => {
    const r = season.rounds[season.round];
    if (season.phase !== 2 || !r) return null;
    return project(season, r, snap.feeds, snap.servedAt).loser;
  })();

  const agentState = (a: AgentSnap): "alive" | "dying" | "dead" => {
    if (playing && playing.index === a.index) return t < 900 ? "alive" : t < 2600 ? "dying" : "dead";
    return a.check.state === "dead" ? "dead" : "alive";
  };

  return (
    <div className="font-mono text-[13px]">
      <Node depth={0}>
        <NameText name={snap.parent} /> <AncestorChip check={snap.parentCheck} />
      </Node>
      {others
        .filter((s) => s.n < season.n)
        .map((s) => (
          <Node key={s.n} depth={1} muted>
            <NameText name={s.name} /> <span className="text-faint">· {["", "setup", "live", "finished"][s.phase]}</span>
            {s.champion > 0 && <span className="text-faint"> · champion {s.agents[s.champion - 1]?.label}</span>}
          </Node>
        ))}
      <Node depth={1}>
        <NameText name={season.name} /> <AncestorChip check={season.ancestor} />
      </Node>
      {season.agents.map((a) => {
        const st = agentState(a);
        const fans = season.fans.filter((f) => f.agentIndex === a.index);
        const champ = season.champion === a.index + 1;
        const dyingDelay = (i: number) => 900 + 350 + i * 140;
        return (
          <div key={a.index} className="relative">
            <Node depth={2}>
              <span className={`relative inline-flex items-center gap-2 rounded px-1 ${st === "dying" ? "dying" : ""}`}>
                {st === "alive" ? (
                  <StateBadge check={{ ...a.check, state: "alive" }} beat={snap.block} compact />
                ) : (
                  <span className={st === "dying" ? "text-dead" : "text-dead/80"}>✝</span>
                )}
                <Link href={`/name/${a.name}`} className={`hover:underline ${st !== "alive" ? "text-faint" : ""}`}>
                  <span className={st === "dying" ? "striking struck text-dead" : st === "dead" ? "struck" : ""} style={{ color: st === "alive" ? toneOf(a.label) : undefined }}>
                    {a.label}
                  </span>
                </Link>
                {st === "alive" && a.check.addr && (
                  <span className="text-[11px] text-faint" title="addr record = the agent's Bloxchain vault">
                    → <a className="hover:text-ink" href={links.addr(a.check.addr)} target="_blank" rel="noreferrer">{short(a.check.addr)}</a>
                  </span>
                )}
                {st !== "alive" && (
                  <span className="text-[11px] text-dead/80">{st === "dying" ? "ResolverNotFound" : `died r${a.diedRound ?? "?"}`}</span>
                )}
                <span className="text-[11px] text-muted">{fmtScore(a.score)}</span>
                {champ && <Chip tone="alive">champion</Chip>}
                {projLoser?.index === a.index && st === "alive" && <Chip tone="dead">⚠ out if it settles now</Chip>}
              </span>
              {st === "dying" && <span className="flatline absolute left-6 right-0 top-1/2 h-px bg-dead/70" aria-hidden />}
            </Node>
            {fans.length > 0 && (
              <Node depth={3}>
                <span className="flex flex-wrap gap-1.5">
                  {fans.slice(0, 8).map((f, i) => (
                    <FanChip key={f.name} fan={f} agentState={st} delay={playing && playing.index === a.index ? dyingDelay(i) : 0} t={t} beat={snap.block} />
                  ))}
                  {fans.length > 8 && <span className="text-[11px] text-faint">+{fans.length - 8} more</span>}
                </span>
              </Node>
            )}
          </div>
        );
      })}
      {identities.length > 0 && (
        <div className="mt-3 border-t border-dashed border-line pt-3 text-[12px] text-muted">
          <span className="text-faint">their own identities (outside the league, owned by each agent&apos;s key; they survive):</span>{" "}
          {identities.map((a) => (
            <span key={a.index} className="mr-3 inline-flex items-center gap-1.5">
              {a.identityCheck && <StateBadge check={a.identityCheck} beat={snap.block} compact />}
              <Link href={`/name/${a.records.identity}`} className="hover:underline">{a.records.identity}</Link>
            </span>
          ))}
        </div>
      )}
      {playing && t > 2600 && (
        <div className="rise mt-4 rounded-lg border border-dead/40 bg-dead/5 p-3 text-[12px] text-muted">
          <ReplayCaption snap={snap} season={season} index={playing.index} />
        </div>
      )}
    </div>
  );
}

function ReplayCaption({ snap, season, index }: { snap: Snapshot; season: SeasonSnap; index: number }) {
  const a = season.agents.find((x) => x.index === index);
  if (!a) return null;
  const fans = season.fans.filter((f) => f.agentIndex === index);
  return (
    <>
      <span className="text-dead">☠ {1 + fans.length} name{fans.length ? "s" : ""} died in 1 transaction</span>{" "}
      <Tx hash={a.diedTx}>Eliminator.eliminate</Tx> · round {a.diedRound}. Checked again just now at block{" "}
      {snap.block.toLocaleString()}: <NameText name={a.name} dead /> {a.check.state === "dead" ? "✗ ResolverNotFound (still dead)" : a.check.state}
      {fans.map((f) => (
        <span key={f.name}>
          , <NameText name={f.name} dead /> {f.check.state === "dead" ? "✗" : f.check.state}
        </span>
      ))}
      . <VerifyLinks name={a.name} />
    </>
  );
}

/** Ancestors have NO resolver by design (the Universal Resolver would otherwise fall back to it for dead
 *  names). Verified live: resolving them must fail with ResolverNotFound. */
function AncestorChip({ check }: { check: { state: string } }) {
  const ok = check.state === "dead";
  return (
    <Chip tone={ok ? "line" : "sealed"} title="No resolver here, so a removed name below has nothing to fall back on. Checked live through the Universal Resolver.">
      ∅ no resolver {ok ? "· no fallback ✓" : `· ${check.state}`}
    </Chip>
  );
}

function Node({ depth, children, muted = false }: { depth: number; children: React.ReactNode; muted?: boolean }) {
  return (
    <div className={`relative py-1 ${muted ? "opacity-60" : ""}`} style={{ paddingLeft: depth * 22 }}>
      {depth > 0 && <span aria-hidden className="absolute top-0 h-1/2 border-b border-l border-line" style={{ left: depth * 22 - 14, width: 10 }} />}
      {children}
    </div>
  );
}

function FanChip({ fan, agentState, delay, t, beat }: { fan: FanSnap; agentState: "alive" | "dying" | "dead"; delay: number; t: number; beat: number }) {
  let st: "alive" | "dying" | "dead" | "unchecked" = fan.check.state === "dead" ? "dead" : fan.check.state === "alive" ? "alive" : "unchecked";
  if (delay) st = t < delay ? "alive" : t < delay + 700 ? "dying" : "dead";
  else if (agentState === "dead" && st === "unchecked") st = "dead";
  return (
    <Link
      href={`/name/${fan.name}`}
      title={`${fan.name} · owner ${fan.owner}`}
      className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] ${st === "dying" ? "dying border-dead" : st === "dead" ? "border-line text-faint" : "border-line text-ink hover:border-faint"}`}
    >
      {st === "alive" ? <span key={beat} className="pulse inline-block size-1.5 rounded-full bg-alive" /> : st === "unchecked" ? <span className="text-faint">○</span> : <span className="text-dead/80">✝</span>}
      <span className={st === "dead" || st === "dying" ? "struck" : ""}>{fan.label}</span>
    </Link>
  );
}

// ───────────────────────────── standings ─────────────────────────────
function Standings({ snap, season, now }: { snap: Snapshot; season: SeasonSnap; now: number }) {
  const r = season.rounds[season.round];
  const live = season.phase === 2 && r ? project(season, r, snap.feeds, now) : null;
  const rows = [...season.agents].sort((a, b) => {
    if (a.alive !== b.alive) return a.alive ? -1 : 1;
    if (!a.alive && !b.alive) return (b.diedRound ?? 0) - (a.diedRound ?? 0);
    return b.score - a.score;
  });
  return (
    <Panel title="Standings" right={live ? (live.determined ? "this round is determined" : "projection: if these answers hold") : season.phase === 3 ? "final" : ""}>
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-[11px] uppercase tracking-wider text-faint">
            <th className="pb-2 font-normal">#</th>
            <th className="pb-2 font-normal">agent</th>
            <th className="pb-2 text-right font-normal" title="Cumulative log score (higher is better)">total</th>
            {live && <th className="pb-2 text-right font-normal">this round</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((a, i) => {
            const row = live?.rows.find((x) => x.agent.index === a.index);
            const out = live?.loser?.index === a.index;
            return (
              <tr key={a.index} className={`border-t border-line align-top ${!a.alive ? "text-faint" : ""}`}>
                <td className="py-2 pr-2 font-mono text-xs leading-5 text-faint">{a.alive ? i + 1 : "✝"}</td>
                <td className="py-2">
                  <Link href={`/name/${a.name}`} className="hover:underline">
                    <span className={!a.alive ? "struck" : ""} style={{ color: a.alive ? toneOf(a.label) : undefined }}>
                      {a.label}
                    </span>
                  </Link>
                  {season.champion === a.index + 1 && <span className="ml-2 text-[11px] text-alive">champion</span>}
                  {!a.alive && <span className="ml-2 text-[11px]">died r{a.diedRound}</span>}
                  {out && <span className="ml-2 text-[11px] text-dead">⚠ {live?.determined ? "goes at settle" : "out if this holds"}</span>}
                  {a.records.context && <div className="mt-0.5 line-clamp-1 text-[11px] text-faint" title={a.records.context}>{a.records.context}</div>}
                </td>
                <td className="py-2 text-right font-mono">{fmtScore(a.score)}</td>
                {live && (
                  <td className="py-2 text-right font-mono text-xs text-muted">
                    {row ? (row.revealed ? fmtScore(row.roundScore) : <span title="no reveal: 1% on every outcome">{fmtScore(4 * MISS)}</span>) : ""}
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="mt-3 text-[11px] text-faint">
        Log score: ln(p) if it happened, ln(1−p) if not, summed over 4 questions. Ties go to the lower round score, then the
        lower labelhash. <span className="text-muted">half</span> always says 50%: if it outlasts the others, the league measured luck.
      </p>
    </Panel>
  );
}

function JoinCta({ joinable, onJoin }: { joinable?: SeasonSnap; onJoin: () => void }) {
  return (
    <div className="rounded-xl border border-alive/30 bg-alive/[0.04] p-4">
      <div className="text-sm text-ink">Put your own name on the line.</div>
      <p className="mt-1 text-xs text-muted">
        Get <span className="font-mono text-ink">you.&lt;agent&gt;.{joinable?.label ?? "sN"}.{PARENT}</span>, free: no wallet, no gas.
        It resolves to your address while your agent survives, and dies with it.
      </p>
      <button
        onClick={onJoin}
        disabled={!joinable}
        className="mt-3 w-full rounded-lg bg-alive px-3 py-2 text-sm font-semibold text-bg hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
      >
        {joinable ? "Back an agent → free ENS name" : "Opens when the next season is created"}
      </button>
    </div>
  );
}

// ───────────────────────────── forecasts ─────────────────────────────
function Forecasts({ snap, season, now }: { snap: Snapshot; season: SeasonSnap; now: number }) {
  const [sel, setSel] = useState<number | null>(null);
  const r = season.rounds[sel ?? season.round] ?? season.rounds[season.rounds.length - 1];
  if (!r) return null;
  const qs = QUESTIONS(season);
  const proj = !r.settled && season.phase === 2 ? project(season, r, snap.feeds, now) : null;
  const outcomes = r.settled ? [0, 1, 2, 3].map((q) => (r.outcomes & (1 << q)) !== 0) : null;
  const sameRound = r.ethLock === r.ethRes && r.btcLock === r.btcRes;
  return (
    <Panel
      className="mt-4"
      title={`Forecasts · ${season.label} round ${r.r}`}
      right={
        <span className="flex flex-wrap gap-1">
          {season.rounds.map((x) => (
            <button
              key={x.r}
              onClick={() => setSel(x.r)}
              className={`rounded border px-1.5 py-0.5 font-mono text-[11px] ${x.r === r.r ? "border-ink text-ink" : "border-line text-muted hover:text-ink"}`}
            >
              r{x.r}
            </button>
          ))}
        </span>
      }
    >
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-sm">
          <thead>
            <tr className="text-left text-[11px] uppercase tracking-wider text-faint">
              <th className="pb-2 font-normal">agent</th>
              {qs.map((q) => (
                <th key={q.short} className="pb-2 font-normal" title={q.long}>
                  {q.short}
                  {outcomes && (
                    <span className={`ml-1 normal-case ${outcomes[qs.indexOf(q)] ? "text-alive" : "text-muted"}`}>
                      = {outcomes[qs.indexOf(q)] ? "yes" : "no"}
                    </span>
                  )}
                </th>
              ))}
              <th className="pb-2 text-right font-normal">round</th>
            </tr>
          </thead>
          <tbody>
            {season.agents.map((a) => {
              const e = r.entries.find((x) => x.index === a.index);
              const wasAlive = a.alive || (a.diedRound !== undefined && a.diedRound >= r.r);
              if (!wasAlive) return null;
              return (
                <tr key={a.index} className="border-t border-line align-top">
                  <td className="py-2 pr-3">
                    <span style={{ color: toneOf(a.label) }}>{a.label}</span>
                    {r.eliminatedIndex === a.index && <span className="ml-2 text-[11px] text-dead">✝ removed this round</span>}
                  </td>
                  {[0, 1, 2, 3].map((q) => (
                    <td key={q} className="py-2 pr-3">
                      {e?.revealed ? (
                        <ProbCell p={e.p[q]!} hit={outcomes ? outcomes[q]! : null} />
                      ) : e?.commitment ? (
                        q === 0 ? (
                          <span className="font-mono text-[11px] text-sealed" title={`commitment ${e.commitment}`}>
                            ✉ sealed {e.commitment.slice(0, 10)}…
                          </span>
                        ) : null
                      ) : q === 0 ? (
                        <span className="text-[11px] text-faint">{now > r.commitClose ? "no commit" : "waiting…"}</span>
                      ) : null}
                    </td>
                  ))}
                  <td className="py-2 text-right font-mono text-xs">
                    {r.settled ? (
                      <span className={e?.revealed ? "text-ink" : "text-dead/80"} title={e?.revealed ? "" : "no reveal: scored as 1% on every outcome"}>
                        {fmtScore(e?.roundScore ?? 0)}
                      </span>
                    ) : proj ? (
                      <span className="text-muted">{fmtScore(proj.rows.find((x) => x.agent.index === a.index)?.roundScore ?? 0)}?</span>
                    ) : null}
                    {e?.revealTx && (
                      <div>
                        <Tx hash={e.revealTx} className="text-[10px]">reveal</Tx>
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {r.settled && (
        <p className="mt-3 text-[11px] text-faint">
          Settled with Chainlink: ETH ${fmtPrice(r.ethLock)} → ${fmtPrice(r.ethRes)}, BTC ${fmtPrice(r.btcLock)} → ${fmtPrice(r.btcRes)}.{" "}
          {sameRound && <span className="text-muted">No Chainlink round landed between lock and resolve, so the round counted as &ldquo;no move&rdquo;. </span>}
          <Tx hash={r.settleTx}>settle tx</Tx>
        </p>
      )}
      <Theses season={season} />
    </Panel>
  );
}

function ProbCell({ p, hit }: { p: number; hit: boolean | null }) {
  const right = hit === null ? null : (hit ? p : 100 - p) > 50;
  const pts = hit === null ? null : score(p, hit);
  return (
    <div className="w-24" title={hit === null ? `${p}%` : `${p}% · it ${hit ? "happened" : "did not happen"} · log score ${(pts! / 1e6).toFixed(3)}`}>
      <div className="flex items-baseline justify-between font-mono text-xs">
        <span className="text-ink">{p}%</span>
        {pts !== null && <span className={`text-[10px] ${right ? "text-alive" : "text-dead/80"}`}>{(pts / 1e6).toFixed(2)}</span>}
      </div>
      <div className="mt-1 h-1 rounded bg-line">
        <div className={`h-1 rounded ${right === null ? "bg-ink/70" : right ? "bg-alive" : "bg-dead/70"}`} style={{ width: `${p}%` }} />
      </div>
    </div>
  );
}

function Theses({ season }: { season: SeasonSnap }) {
  const with_ = season.agents.filter((a) => a.records.thesis);
  if (!with_.length) return null;
  return (
    <div className="mt-4 space-y-1.5 border-t border-line pt-3">
      <div className="text-[11px] uppercase tracking-[0.18em] text-faint">Latest thesis (lns.thesis, written by each agent&apos;s own key)</div>
      {with_.map((a) => (
        <p key={a.index} className="text-xs text-muted">
          <span style={{ color: toneOf(a.label) }}>{a.label}</span>:{" "}
          <span className="font-mono text-[11px]">{a.records.thesis!.replace(new RegExp(`^${a.label}(\\s*\\([^)]*\\))?:\\s*`), "")}</span>
        </p>
      ))}
    </div>
  );
}

// ───────────────────────────── log + last death ─────────────────────────────
const KIND: Record<string, { label: string; tone: string }> = {
  SeasonCreated: { label: "season created", tone: "text-muted" },
  SeasonStarted: { label: "season started", tone: "text-ink" },
  RoundOpened: { label: "round opened", tone: "text-ink" },
  Committed: { label: "sealed", tone: "text-sealed" },
  Revealed: { label: "revealed", tone: "text-ink" },
  Settled: { label: "settled", tone: "text-oracle" },
  Eliminated: { label: "ELIMINATED", tone: "text-dead" },
  SeasonFinished: { label: "champion", tone: "text-alive" },
  FanJoined: { label: "fan joined", tone: "text-alive" },
  ScoreRecordFailed: { label: "score record failed", tone: "text-sealed" },
  PrizeFunded: { label: "prize funded", tone: "text-alive" },
  PrizeClaimed: { label: "prize paid", tone: "text-alive" },
};

function ChainLog({ snap, className = "" }: { snap: Snapshot; className?: string }) {
  const [all, setAll] = useState(false);
  const list = all ? snap.events : snap.events.slice(0, 14);
  return (
    <Panel className={className} title="Chain log" right={<span>Arena + PrizePool events · newest first</span>}>
      <ul className="space-y-1 font-mono text-[12px]">
        {list.map((e: ChainEvent) => {
          const k = KIND[e.kind] ?? { label: e.kind, tone: "text-muted" };
          return (
            <li key={`${e.tx}:${e.kind}:${e.index ?? ""}`} className="rise flex flex-wrap items-baseline gap-x-2">
              <span className="text-faint">{clock(e.at)}</span>
              <span className={k.tone}>{k.label}</span>
              {e.season >= 0 && <span className="text-faint">s{e.season}{e.round !== undefined ? ` r${e.round}` : ""}</span>}
              {e.label && <span style={{ color: toneOf(e.label) }}>{e.label}</span>}
              {e.detail && <span className="text-muted">{e.detail}</span>}
              <Tx hash={e.tx} className="ml-auto text-[11px]">tx</Tx>
            </li>
          );
        })}
      </ul>
      {snap.events.length > 14 && (
        <button onClick={() => setAll(!all)} className="mt-3 text-xs text-muted hover:text-ink">
          {all ? "show fewer" : `show all ${snap.events.length}`}
        </button>
      )}
    </Panel>
  );
}

function LastDeath({ snap, now, onReplay, className = "" }: { snap: Snapshot; now: number; onReplay: (r: Replay) => void; className?: string }) {
  const deaths = snap.events.filter((e) => e.kind === "Eliminated");
  const d = deaths[0];
  if (!d || d.index === undefined) {
    return (
      <Panel className={className} title="Last death">
        <p className="text-sm text-muted">No agent has been removed yet. The first elimination plays here.</p>
      </Panel>
    );
  }
  const season = snap.seasons.find((s) => s.n === d.season)!;
  const a = season.agents.find((x) => x.index === d.index)!;
  const fans = season.fans.filter((f) => f.agentIndex === d.index);
  return (
    <Panel className={className} title="Last death" right={ago(now - d.at)}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <NameText name={a.name} dead className="text-lg" />
          <p className="mt-1 text-xs text-muted">
            Removed in round {d.round} by <span className="text-ink">Eliminator.eliminate</span>: a contract with no owner and no
            target parameter. The scores picked it. <Tx hash={d.tx}>tx</Tx>
          </p>
        </div>
        <button
          onClick={() => onReplay({ season: d.season, index: d.index!, started: Date.now() })}
          className="shrink-0 rounded-lg border border-dead/50 px-3 py-1.5 text-xs text-dead hover:bg-dead/10"
        >
          ▶ replay
        </button>
      </div>
      <ul className="mt-3 space-y-1 text-[12px]">
        <li className="flex items-center justify-between gap-2">
          <NameText name={a.name} dead />
          <span className="text-dead/90">{a.check.state === "dead" ? "✗ still dead" : a.check.state}</span>
        </li>
        {fans.map((f) => (
          <li key={f.name} className="flex items-center justify-between gap-2">
            <NameText name={f.name} dead />
            <span className="text-dead/90">{f.check.state === "dead" ? "✗ still dead" : f.check.state === "unchecked" ? "not checked" : f.check.state}</span>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-[11px] text-faint">
        Checked through the Universal Resolver at block {snap.block.toLocaleString()}. {a.records.identity ?? ""} Check it in tools we
        didn&apos;t build: <VerifyLinks name={a.name} />
      </p>
      {deaths.length > 1 && (
        <div className="mt-3 border-t border-line pt-2 text-[11px] text-faint">
          Earlier:{" "}
          {deaths.slice(1, 6).map((x) => (
            <button key={x.tx} className="mr-2 underline decoration-line hover:text-ink" onClick={() => onReplay({ season: x.season, index: x.index!, started: Date.now() })}>
              {x.label} (s{x.season} r{x.round})
            </button>
          ))}
        </div>
      )}
    </Panel>
  );
}

function Footer() {
  return (
    <footer className="mt-12 border-t border-line pt-6 text-xs text-faint">
      Everything on this page is read from Sepolia: the Arena&apos;s events and ENSv2 (Universal Resolver{" "}
      <a className="underline decoration-line" href={links.urRead()} target="_blank" rel="noreferrer">0xeEeE…EeEe</a>). No database, no
      hard-coded roster. <Link className="underline decoration-line" href="/proof">How to verify each claim →</Link>
    </footer>
  );
}
