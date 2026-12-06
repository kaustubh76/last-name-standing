import { closeSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, renameSync, writeSync } from "node:fs";
import { dirname, resolve } from "node:path";
import type { Address, Hex } from "viem";
import { REPO_ROOT } from "./env.js";

/**
 * The only things the chain cannot hold for us: an agent's probabilities and salt between commit and
 * reveal. Each play is written and fsynced BEFORE its commit is signed, so a crash at any point can
 * still reveal. Gitignored (runner/state/).
 */
export const STATE_DIR = process.env.STATE_DIR ? resolve(process.env.STATE_DIR) : resolve(REPO_ROOT, "runner/state");

export interface Play {
  season: string;
  round: string;
  label: string;
  vault: Address;
  p: number[];
  salt: Hex;
  h: Hex; // Arena.commitmentOf(season, round, vault, p, salt)
  thesis: string;
  decidedAt: string; // chain time
  inputs: unknown;
  commitTx?: Hex;
  revealTx?: Hex;
  thesisTx?: Hex;
}

const playPath = (arena: Address, season: bigint, round: bigint, label: string) =>
  resolve(STATE_DIR, arena.toLowerCase(), `s${season}`, `r${round}`, `${label}.json`);

/** Atomic and durable: write a temp file, fsync it, rename over the target, fsync the directory. */
export function writeDurable(path: string, body: string) {
  mkdirSync(dirname(path), { recursive: true });
  const tmp = `${path}.tmp`;
  const fd = openSync(tmp, "w", 0o600);
  writeSync(fd, body);
  fsyncSync(fd);
  closeSync(fd);
  renameSync(tmp, path);
  const dfd = openSync(dirname(path), "r");
  fsyncSync(dfd);
  closeSync(dfd);
}

export function loadPlay(arena: Address, season: bigint, round: bigint, label: string): Play | undefined {
  const p = playPath(arena, season, round, label);
  return existsSync(p) ? (JSON.parse(readFileSync(p, "utf8")) as Play) : undefined;
}

export function savePlay(arena: Address, play: Play) {
  writeDurable(playPath(arena, BigInt(play.season), BigInt(play.round), play.label), JSON.stringify(play, null, 2) + "\n");
}

/** The runner touches this every tick; season:start refuses to open a round nobody will play. */
export const HEARTBEAT = resolve(STATE_DIR, "heartbeat.json");
