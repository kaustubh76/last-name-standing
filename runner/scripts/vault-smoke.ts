// FORK ONLY: proves the allowed path end to end against the live vault policy, without touching the
// real Season 0. Starts season 0 ON THE FORK, then each agent's key signs commit and reveal, the
// broadcaster relays, and the Arena records them from the vault. Also: a replayed signature is
// refused, and a signed commit carrying ETH fails inside without moving any.
//   anvil --fork-url $SEPOLIA_RPC_URL ...; SEPOLIA_RPC_URL=http://127.0.0.1:8545 npm run vaults:smoke
import { keccak256, parseEther, parseEventLogs, toHex, type Address, type Hex } from "viem";
import { A } from "../src/artifacts.js";
import { loadDeployments } from "../src/deployments.js";
import { RPC_URL, addr, pub, wallet } from "../src/env.js";
import { HOUSE_AGENTS } from "../src/league.js";
import { read, send, whyRefused } from "../src/tx.js";
import { relay, relayCalldata, signPlay } from "../src/vault.js";

// Never against a real network: this script starts a season.
const host = new URL(RPC_URL).hostname;
if (host !== "127.0.0.1" && host !== "localhost") throw new Error(`vault-smoke runs on a local anvil fork only (RPC is ${host})`);
await pub.request({ method: "anvil_nodeInfo" as never }).catch(() => {
  throw new Error("RPC is not anvil: refusing to start a season");
});

const d = loadDeployments();
const arena = d.league!.arena!.address;
const Ar = A.Arena().abi;
const S = 0n;
let fails = 0;
const check = (ok: boolean, what: string, note = "") => {
  if (!ok) fails++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${what}${note ? `  (${note})` : ""}`);
};
const warp = async (to: bigint) => {
  const now = (await pub.getBlock()).timestamp;
  if (to > now) await pub.request({ method: "evm_increaseTime" as never, params: [Number(to - now)] as never });
  await pub.request({ method: "evm_mine" as never, params: [] as never });
};

if ((await read<{ phase: number }>(arena, Ar, "seasonInfo", [S])).phase === 1) {
  await send(wallet("DEPLOYER"), { address: arena, abi: Ar, functionName: "startSeason", args: [S] }, "FORK: startSeason(0)");
}
const round = BigInt((await read<{ round: number }>(arena, Ar, "seasonInfo", [S])).round);
const r = await read<{ commitClose: bigint; tRes: bigint }>(arena, Ar, "roundInfo", [S, round]);
console.log(`round ${round}: commits close ${r.commitClose}, resolves ${r.tRes}`);

const plays = new Map<string, { p: number[]; salt: Hex; vault: Address }>();
for (const [i, a] of HOUSE_AGENTS.entries()) {
  const vault = d.accounts[a.vault]!.address;
  const p = [50 + i, 40 + i, 30 + i, 20 + i];
  const salt = keccak256(toHex(`smoke:${a.label}:${Date.now()}`));
  plays.set(a.label, { p, salt, vault });
  const h = await read<Hex>(arena, Ar, "commitmentOf", [S, round, vault, p, salt]);

  if (a.label === "half") {
    // A signed commit carrying ETH: the Arena is not payable, so the call fails inside and no ETH moves.
    await pub.request({ method: "anvil_setBalance" as never, params: [vault, toHex(parseEther("0.01"))] as never });
    const before = await pub.getBalance({ address: vault });
    const res = await relay(vault, await signPlay(a.key, vault, arena, "commit", [S, round, h], parseEther("0.005")));
    const after = await pub.getBalance({ address: vault });
    check(!res.ok && after === before, `${a.label}: signed commit with 0.005 ETH attached fails inside, vault keeps its ETH`, `${res.error ?? "no error"}; ${after} wei`);
  }

  const meta = await signPlay(a.key, vault, arena, "commit", [S, round, h]);
  const res = await relay(vault, meta);
  const ev = parseEventLogs({ abi: Ar, logs: res.receipt.logs, eventName: "Committed" }) as unknown as { args: { commitment: Hex } }[];
  check(res.ok && ev.length === 1 && ev[0]!.args.commitment === h, `${a.label}: commit signed by its key, relayed, recorded by the Arena`, res.error ?? `vault txId ${res.txId}`);

  if (a.label === "vol") {
    const why = await whyRefused(addr("BROADCASTER"), vault, relayCalldata(meta));
    check(why?.error === "InvalidNonce", `${a.label}: the same signature replayed is refused`, why ? why.error : "would SUCCEED");
  }
}

await warp(r.commitClose);
for (const a of HOUSE_AGENTS) {
  const { p, salt, vault } = plays.get(a.label)!;
  const res = await relay(vault, await signPlay(a.key, vault, arena, "reveal", [S, round, p, salt]));
  const ev = parseEventLogs({ abi: Ar, logs: res.receipt.logs, eventName: "Revealed" });
  check(res.ok && ev.length === 1, `${a.label}: reveal signed by its key, relayed, accepted (p ${p.join("/")})`, res.error ?? "");
}

console.log(`\n${fails === 0 ? "ALL PASS (fork only: Sepolia's Season 0 is untouched)" : `${fails} FAIL`}`);
if (fails) process.exitCode = 1;
