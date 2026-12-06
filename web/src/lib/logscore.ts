/** TS port of contracts/src/lib/LogScore.sol: round(ln(p/100) * 1e6) for p = 1..99, the same packed
 *  big-endian int32 table, so the UI's projections equal what the Arena will score. */
const LN_PCT_HEX = "ffb9bb0effc44ea9ffca7e82ffcee244ffd249ecffd5121dffd76c44ffd975dfffdb41f6ffdcdd87ffde51d5ffdfa5b8ffe0de63ffe1ffdfffe30d60ffe4097bffe4f64bffe5d592ffe6a8c5ffe77122ffe82fb8ffe8e570ffe99314ffea3954ffead8caffeb71feffec056bffec937affed1c8effeda0fbffee2111ffee9d16ffef1549ffef89e6ffeffb22fff0692dfff0d434fff13c60fff1a1d7fff204bdfff26532fff2c353fff31f3efff3790bfff3d0d4fff426affff47ab1fff4cceffff51d7afff56c65fff5b9bffff6059afff65002fff69906fff6e0b3fff72716fff76c39fff7b029fff7f2effff83496fff87528fff8b4acfff8f32dfff930b1fff96d41fff9a8e5fff9e3a2fffa1d82fffa5688fffa8ebdfffac626fffafcc8fffb32a9fffb67cffffb9c3efffbcffbfffc030bfffc3573fffc6736fffc9858fffcc8dffffcf8cdfffd2826fffd56effffd8529fffdb2d9fffde002fffe0ca7fffe38cafffe646ffffe8f99fffeba4afffee485ffff0e4dffff37a3ffff608affff8905ffffb115ffffd8be";

export const LN_PCT: number[] = Array.from({ length: 99 }, (_, i) => {
  const v = parseInt(LN_PCT_HEX.slice(i * 8, i * 8 + 8), 16);
  return v >= 0x80000000 ? v - 0x100000000 : v;
});

/** ln(0.01) * 1e6: the per-question score for a missing reveal. */
export const MISS = -4605170;

export function lnPct(p: number): number {
  if (!Number.isInteger(p) || p < 1 || p > 99) throw new Error(`probability out of range: ${p}`);
  return LN_PCT[p - 1]!;
}

export const score = (p: number, happened: boolean) => (happened ? lnPct(p) : lnPct(100 - p));

/** Round score for one agent: the sum over 4 questions, or 4 * MISS without a reveal. */
export function roundScore(p: number[] | null, outcomes: boolean[]): number {
  if (!p) return 4 * MISS;
  return p.reduce((s, pq, q) => s + score(pq, outcomes[q]!), 0);
}

export const Q = { ETH_UP: 0, BTC_UP: 1, MOVE_X1: 2, MOVE_X2: 3 } as const;

/** Port of Arena.outcomesFor. Prices are Chainlink answers (8 decimals), as bigint. */
export function outcomesFor(ethLock: bigint, ethRes: bigint, btcLock: bigint, btcRes: bigint, x1Bps: number, x2Bps: number): boolean[] {
  const diff = ethRes > ethLock ? ethRes - ethLock : ethLock - ethRes;
  return [
    ethRes > ethLock,
    btcRes > btcLock,
    diff * 10_000n > ethLock * BigInt(x1Bps),
    diff * 10_000n > ethLock * BigInt(x2Bps),
  ];
}

export const bitsToOutcomes = (o: number) => [0, 1, 2, 3].map((q) => (o & (1 << q)) !== 0);

/** Scores are ln-scaled by 1e6 on-chain; shown as plain logs. */
export const fmtScore = (v: number) => (v / 1e6).toFixed(2);
