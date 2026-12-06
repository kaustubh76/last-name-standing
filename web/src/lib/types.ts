/** JSON-safe snapshot of the league (no bigint): what /api/state serves and the UI renders. */
export type NameState = "alive" | "dead" | "unknown" | "unchecked";
export interface NameCheck {
  name: string;
  state: NameState;
  addr?: string;
  error?: string;
}

export interface FeedRound {
  roundId: string;
  answer: number; // 8 decimals
  updatedAt: number;
}
export interface FeedSnap {
  key: "eth" | "btc";
  label: string;
  address: string;
  latest: FeedRound;
  /** newest first; reaches back past the oldest open round's commitClose when one is open */
  recent: FeedRound[];
  medianIntervalSec: number;
}

export interface EntrySnap {
  index: number;
  commitment: string | null;
  revealed: boolean;
  p: number[];
  roundScore: number;
  commitTx?: string;
  revealTx?: string;
}

export interface RoundSnap {
  r: number;
  t0: number;
  commitClose: number;
  tRes: number;
  settled: boolean;
  eliminated: boolean;
  outcomes: number;
  ethLock: number;
  ethRes: number;
  btcLock: number;
  btcRes: number;
  entries: EntrySnap[];
  openedTx?: string;
  settleTx?: string;
  settledAt?: number;
  eliminatedIndex?: number;
  eliminateTx?: string;
  eliminatedAt?: number;
}

export interface AgentSnap {
  index: number;
  label: string;
  name: string;
  id: string; // labelhash, hex
  vault: string;
  key: string;
  resolver: string;
  fanRegistry: string;
  payout: string;
  alive: boolean;
  score: number;
  ensStatus: number; // 0 AVAILABLE, 1 RESERVED, 2 REGISTERED (season registry)
  check: NameCheck;
  records: { identity?: string; thesis?: string; score?: string; context?: string };
  identityCheck?: NameCheck;
  diedRound?: number;
  diedTx?: string;
  diedAt?: number;
}

export interface FanSnap {
  label: string;
  name: string;
  owner: string;
  agentIndex: number;
  tx: string;
  block: number;
  at: number;
  check: NameCheck;
}

export interface SeasonSnap {
  n: number;
  label: string;
  name: string;
  registry: string;
  phase: number; // 0 NONE, 1 SETUP, 2 LIVE, 3 FINISHED
  commitWindow: number;
  horizon: number;
  x1Bps: number;
  x2Bps: number;
  agentCount: number;
  aliveCount: number;
  champion: number; // index + 1; 0 none
  round: number;
  agents: AgentSnap[];
  rounds: RoundSnap[];
  fans: FanSnap[];
  ancestor: NameCheck;
  createdTx?: string;
  startedTx?: string;
  startedAt?: number;
  finishedTx?: string;
  finishedAt?: number;
}

export interface ChainEvent {
  kind: string;
  season: number;
  round?: number;
  index?: number;
  label?: string;
  tx: string;
  block: number;
  at: number;
  detail?: string;
}

export interface Snapshot {
  block: number;
  blockTime: number;
  servedAt: number;
  parent: string;
  parentCheck: NameCheck;
  arena: string;
  eliminator: string;
  prizePool: {
    address: string;
    balanceWei: string;
    prizeWei: string;
    claims: { season: number; to: string; amountWei: string; tx: string; at: number }[];
    funded: { from: string; amountWei: string; tx: string; at: number }[];
  };
  feeds: { eth: FeedSnap; btc: FeedSnap };
  seasons: SeasonSnap[];
  events: ChainEvent[];
}
