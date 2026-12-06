import { backtest, lastAtOrBefore, lastChange, type FeedRound, type Rates } from "./market.js";

/** Everything an agent sees when it decides: the round's clock and the feeds' own history. */
export interface DecisionContext {
  now: bigint; // chain time at decision
  tLock: bigint; // = commitClose
  tRes: bigint;
  x1Bps: number;
  x2Bps: number;
  eth: FeedRound[];
  btc: FeedRound[];
}

export interface Decision {
  p: [number, number, number, number]; // percent, 1..99: ETH up, BTC up, |ETH| > x1, |ETH| > x2
  thesis: string; // published to lns.thesis after the reveal (<= 280 chars)
  inputs: Record<string, unknown>;
}

const pct = (f: number, lo = 3, hi = 97) => Math.min(hi, Math.max(lo, Math.round(f * 100)));
const mins = (s: bigint) => Math.round(Number(s) / 60);
const bp = (x: number) => `${x >= 0 ? "+" : ""}${(x * 10_000).toFixed(0)}bp`;
const clip = (s: string) => (s.length <= 280 ? s : `${s.slice(0, 277)}...`);

function ages(c: DecisionContext) {
  const e = lastAtOrBefore(c.eth, c.now);
  const b = lastAtOrBefore(c.btc, c.now);
  return { ageEth: c.now - c.eth[e]!.updatedAt, ageBtc: c.now - c.btc[b]!.updatedAt };
}

function rates(c: DecisionContext, conditioned: boolean): Rates {
  const { ageEth, ageBtc } = ages(c);
  return backtest(c.eth, c.btc, {
    now: c.now,
    lockLead: c.tLock - c.now,
    resLead: c.tRes - c.now,
    x1Bps: c.x1Bps,
    x2Bps: c.x2Bps,
    ...(conditioned ? { ageEth, ageBtc } : {}),
  });
}

/** Lean into (sign +1) or against (sign -1) the last hour's move, scaled by P(an update lands at all). */
function directional(c: DecisionContext, sign: 1 | -1, name: string): Decision {
  const r = rates(c, false);
  const dE = lastChange(c.eth, c.now);
  const dB = lastChange(c.btc, c.now);
  const lean = (d: number) => (d === 0 ? 0.5 : sign * d > 0 ? 0.7 : 0.3);
  const p: Decision["p"] = [pct(r.pMoveEth * lean(dE)), pct(r.pMoveBtc * lean(dB)), pct(r.p[2]!), pct(r.p[3]!)];
  const verb = sign === 1 ? "with" : "against";
  return {
    p,
    thesis: clip(
      `${name}: last hour ETH ${bp(dE)}, BTC ${bp(dB)}; leaning 70/30 ${verb} it, times P(any update in window) ` +
        `${pct(r.pMoveEth)}%/${pct(r.pMoveBtc)}%. Move questions: 48h base rates. p=${p.join("/")}`,
    ),
    inputs: { lastHourEth: dE, lastHourBtc: dB, rates: r },
  };
}

export const STRATEGIES: Record<string, (c: DecisionContext) => Decision> = {
  /** The control: if it survives, the league is measuring luck. */
  half: () => ({ p: [50, 50, 50, 50], thesis: "half: 50% on everything. The control: if I outlast the others, the league measured luck.", inputs: {} }),

  /** Models the oracle: replays the settlement rule over 48 h, conditioned on how stale the feed is now. */
  vol: (c) => {
    const r = rates(c, true);
    const { ageEth, ageBtc } = ages(c);
    const p: Decision["p"] = [pct(r.p[0]!), pct(r.p[1]!), pct(r.p[2]!), pct(r.p[3]!)];
    const lockAge = ageEth + (c.tLock - c.now);
    return {
      p,
      thesis: clip(
        `vol: ETH feed ${mins(ageEth)}m stale (BTC ${mins(ageBtc)}m), ~${mins(lockAge)}m at lock. ` +
          `Replaying the settle rule over 48h at that staleness (n=${r.n[0]}): P(ETH update in window) ${pct(r.pMoveEth)}%. ` +
          `p=${p.join("/")}${r.conditioned[0] ? "" : " (unconditioned: few samples)"}`,
      ),
      inputs: { ageEth: Number(ageEth), ageBtc: Number(ageBtc), rates: r },
    };
  },

  /** Momentum: leans into the last hour's direction. */
  mom: (c) => directional(c, 1, "mom"),

  /** Contrarian (label kept from the original plan; no language model is used). */
  llm: (c) => directional(c, -1, "llm (contrarian)"),
};
