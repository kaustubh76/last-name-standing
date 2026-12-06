import { bitsToOutcomes, outcomesFor, roundScore } from "./logscore";
import type { AgentSnap, FeedRound, FeedSnap, RoundSnap, SeasonSnap } from "./types";

// ───────────────────────────── oracle race ─────────────────────────────
/**
 * Per feed, what the Arena's settle rule has already decided. Lock = first Chainlink round with
 * updatedAt >= commitClose; resolve = first round with updatedAt >= tRes. If no round lands in
 * [commitClose, tRes) both are the same round, so that feed's questions settle as "no move".
 */
export type FeedState = "pending" | "locked-no-move" | "final-no-move" | "provisional" | "final";

export interface FeedRace {
  key: "eth" | "btc";
  label: string;
  lock: FeedRound | null;
  res: FeedRound | null;
  latest: FeedRound;
  state: FeedState;
}

/** Oldest round in `recent` (newest first) with updatedAt >= t, or null if none has landed yet. */
export function firstAtOrAfter(feed: FeedSnap, t: number): FeedRound | null {
  let found: FeedRound | null = null;
  for (const r of feed.recent) {
    if (r.updatedAt >= t) found = r;
    else break;
  }
  return found;
}

export function feedRace(feed: FeedSnap, commitClose: number, tRes: number, now: number): FeedRace {
  const lock = firstAtOrAfter(feed, commitClose);
  const res = firstAtOrAfter(feed, tRes);
  let state: FeedState;
  if (!lock) state = now >= tRes ? "locked-no-move" : "pending";
  else if (lock.updatedAt >= tRes) state = "final-no-move";
  else if (res) state = "final";
  else state = "provisional";
  return { key: feed.key, label: feed.label, lock, res, latest: feed.latest, state };
}

export type QCertainty = "settled" | "final" | "locked" | "provisional" | "if-no-tick";
export interface QView {
  value: boolean;
  certainty: QCertainty;
}

const big = (n: number) => BigInt(Math.round(n));

/** The 4 questions' outcomes as far as they can be known now, and how sure each one is. */
export function questionsNow(season: SeasonSnap, round: RoundSnap, eth: FeedRace, btc: FeedRace): QView[] {
  if (round.settled) return bitsToOutcomes(round.outcomes).map((value) => ({ value, certainty: "settled" as const }));
  const pick = (f: FeedRace): { lock: number; res: number; certainty: QCertainty } => {
    switch (f.state) {
      case "pending":
        return { lock: 1, res: 1, certainty: "if-no-tick" };
      case "locked-no-move":
        return { lock: 1, res: 1, certainty: "locked" };
      case "final-no-move":
        return { lock: 1, res: 1, certainty: "final" };
      case "final":
        return { lock: f.lock!.answer, res: f.res!.answer, certainty: "final" };
      case "provisional":
        return { lock: f.lock!.answer, res: f.latest.answer, certainty: "provisional" };
    }
  };
  const e = pick(eth);
  const b = pick(btc);
  const o = outcomesFor(big(e.lock), big(e.res), big(b.lock), big(b.res), season.x1Bps, season.x2Bps);
  return [
    { value: o[0]!, certainty: e.certainty },
    { value: o[1]!, certainty: b.certainty },
    { value: o[2]!, certainty: e.certainty },
    { value: o[3]!, certainty: e.certainty },
  ];
}

export interface Projection {
  eth: FeedRace;
  btc: FeedRace;
  q: QView[];
  /** every question settled, final or locked: these scores are exactly what settle will write */
  determined: boolean;
  rows: { agent: AgentSnap; revealed: boolean; roundScore: number; total: number }[];
  loser: AgentSnap | null;
}

/** Mirrors Arena._worse: lower total, then lower round score, then lower labelhash. */
export function worse(a: { total: number; roundScore: number; agent: AgentSnap }, b: typeof a): boolean {
  if (a.total !== b.total) return a.total < b.total;
  if (a.roundScore !== b.roundScore) return a.roundScore < b.roundScore;
  return BigInt(a.agent.id) < BigInt(b.agent.id);
}

export function project(season: SeasonSnap, round: RoundSnap, feeds: { eth: FeedSnap; btc: FeedSnap }, now: number): Projection {
  const eth = feedRace(feeds.eth, round.commitClose, round.tRes, now);
  const btc = feedRace(feeds.btc, round.commitClose, round.tRes, now);
  const q = questionsNow(season, round, eth, btc);
  const outcomes = q.map((x) => x.value);
  const determined = q.every((x) => x.certainty === "settled" || x.certainty === "final" || x.certainty === "locked");
  const alive = season.agents.filter((a) => (round.settled ? a.alive || a.diedRound === round.r : a.alive));
  const rows = alive.map((agent) => {
    const e = round.entries.find((x) => x.index === agent.index);
    const revealed = !!e?.revealed;
    const rs = round.settled ? (e?.roundScore ?? 0) : roundScore(revealed ? e!.p : null, outcomes);
    // after settle the on-chain total already includes this round
    const total = round.settled ? agent.score : agent.score + rs;
    return { agent, revealed, roundScore: rs, total };
  });
  let loser: (typeof rows)[number] | null = null;
  for (const r of rows) if (!loser || worse(r, loser)) loser = r;
  rows.sort((a, b) => (worse(a, b) ? 1 : worse(b, a) ? -1 : 0));
  return { eth, btc, q, determined, rows, loser: rows.length > 1 && loser ? loser.agent : null };
}

// ───────────────────────────── stage machine ─────────────────────────────
export type Stage = "none" | "setup" | "commit" | "reveal" | "oracle" | "deathrow" | "finished";

export interface StageView {
  stage: Stage;
  round: RoundSnap | null;
  endsAt: number | null;
  missingCommits: AgentSnap[];
  missingReveals: AgentSnap[];
}

export function stageOf(season: SeasonSnap | undefined, now: number): StageView {
  const empty = { round: null, endsAt: null, missingCommits: [], missingReveals: [] };
  if (!season) return { stage: "none", ...empty };
  if (season.phase === 1) return { stage: "setup", ...empty };
  if (season.phase === 3) return { stage: "finished", ...empty, round: season.rounds[season.round] ?? null };
  if (season.phase !== 2) return { stage: "none", ...empty };
  const round = season.rounds[season.round] ?? null;
  if (!round) return { stage: "none", ...empty };
  const alive = season.agents.filter((a) => a.alive);
  const entry = (a: AgentSnap) => round.entries.find((e) => e.index === a.index);
  const missingCommits = alive.filter((a) => !entry(a)?.commitment);
  const missingReveals = alive.filter((a) => !!entry(a)?.commitment && !entry(a)?.revealed);
  const base = { round, missingCommits, missingReveals };
  if (now < round.commitClose) return { stage: "commit", endsAt: round.commitClose, ...base };
  if (now < round.tRes) return { stage: "reveal", endsAt: round.tRes, ...base };
  if (!round.settled) return { stage: "oracle", endsAt: null, ...base };
  if (!round.eliminated) return { stage: "deathrow", endsAt: null, ...base };
  return { stage: "none", ...empty };
}

/** The season a visitor should land on: newest LIVE, else newest SETUP, else newest at all. */
export function currentSeason(seasons: SeasonSnap[]): SeasonSnap | undefined {
  const by = (p: number) => [...seasons].filter((s) => s.phase === p).sort((a, b) => b.n - a.n)[0];
  return by(2) ?? by(1) ?? [...seasons].sort((a, b) => b.n - a.n)[0];
}

/** The season fans can join: newest SETUP or LIVE. */
export function joinableSeason(seasons: SeasonSnap[]): SeasonSnap | undefined {
  return [...seasons].filter((s) => s.phase === 1 || s.phase === 2).sort((a, b) => b.n - a.n)[0];
}

export const fmtPrice = (answer: number) =>
  (answer / 1e8).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
