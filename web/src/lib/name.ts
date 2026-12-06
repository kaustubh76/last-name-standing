import "server-only";
import { decodeAbiParameters, decodeFunctionResult, namehash, verifyTypedData, type Address, type Hex } from "viem";
import { resolverAbi, universalResolverAbi } from "@/gen/abi";
import { evidence } from "@/gen/evidence";
import { CHAIN_ID, ENS, PARENT } from "./config";
import { addrAbi, addrCall, coinAddrAbi, coinAddrCall, dataAbi, dataCall, decodeErc7930, dnsEncode, RESOLVER_NOT_FOUND, textAbi, textCall } from "./ens";
import { getSnapshot, NO_ADDR, server } from "./snapshot";
import type { AgentSnap, FanSnap, NameCheck, SeasonSnap, Snapshot } from "./types";

export type NameKind = "agent" | "fan" | "season" | "parent" | "identity" | "other";

export interface RecordRow {
  key: string;
  standard: string;
  value?: string;
  decoded?: string;
  writer: string;
  verified?: boolean;
}

export interface NameDetail {
  name: string;
  kind: NameKind;
  block: number;
  check: NameCheck;
  season?: SeasonSnap;
  agent?: AgentSnap;
  fan?: FanSnap;
  fanAgent?: AgentSnap;
  /** records were read directly from the agent's resolver because the name no longer resolves */
  lastWords: boolean;
  records: RecordRow[];
  consent?: { account: string; expiresAt: number; valid: boolean };
  identityOf: { season: SeasonSnap; agent: AgentSnap }[];
  snap: Snapshot;
}

const SEPOLIA_COIN = 0x80000000n | BigInt(CHAIN_ID);
const ACCOUNTS = `accounts[${CHAIN_ID}]`;
const accountKey = (a: string) => `accounts[${CHAIN_ID}][${a.toLowerCase()}]`;

type Call = { key: string; data: Hex; decode: (raw: Hex) => string | undefined };

const dec = {
  addr: (raw: Hex) => decodeFunctionResult({ abi: addrAbi, functionName: "addr", data: raw }) as string,
  coin: (raw: Hex) => {
    const b = decodeFunctionResult({ abi: coinAddrAbi, functionName: "addr", data: raw }) as Hex;
    return b && b !== "0x" ? b : undefined;
  },
  text: (raw: Hex) => (decodeFunctionResult({ abi: textAbi, functionName: "text", data: raw }) as string) || undefined,
  data: (raw: Hex) => {
    const b = decodeFunctionResult({ abi: dataAbi, functionName: "data", data: raw }) as Hex;
    return b && b !== "0x" ? b : undefined;
  },
};

function classify(snap: Snapshot, name: string) {
  if (name === snap.parent) return { kind: "parent" as const };
  for (const s of snap.seasons) {
    if (s.name === name) return { kind: "season" as const, season: s };
    const agent = s.agents.find((a) => a.name === name);
    if (agent) return { kind: "agent" as const, season: s, agent };
    const fan = s.fans.find((f) => f.name === name);
    if (fan) return { kind: "fan" as const, season: s, fan, fanAgent: s.agents.find((a) => a.index === fan.agentIndex) };
  }
  const known = new Set<string>(Object.values(evidence.identities).map((i) => i.name as string));
  for (const s of snap.seasons) for (const a of s.agents) if (a.records.identity) known.add(a.records.identity);
  if (known.has(name)) return { kind: "identity" as const };
  return { kind: "other" as const };
}

/** One name, everything a judge or an integrator needs: live state through the Universal Resolver,
 *  every record decoded, and for a dead agent the records it still stores but nobody can reach. */
export async function nameDetail(raw: string): Promise<NameDetail> {
  const name = raw.trim().toLowerCase().replace(/\.$/, "");
  const snap = await getSnapshot();
  const c = classify(snap, name);
  const block = BigInt(snap.block);

  const calls: Call[] = [{ key: "addr", data: addrCall(name), decode: dec.addr }];
  if (c.kind === "agent") {
    calls.push({ key: "addr(sepolia)", data: coinAddrCall(name, SEPOLIA_COIN), decode: dec.coin });
    for (const k of ["agent-context", "agent-endpoint[web]", "lns.identity", "lns.score", "lns.thesis", "agent-status"])
      calls.push({ key: k, data: textCall(name, k), decode: dec.text });
    for (const k of [ACCOUNTS, accountKey(c.agent.key), "payment-preference"]) calls.push({ key: k, data: dataCall(name, k), decode: dec.data });
  } else if (c.kind === "other" || c.kind === "identity") {
    for (const k of ["description", "url", "agent-context", "lns.identity"]) calls.push({ key: k, data: textCall(name, k), decode: dec.text });
  }

  // live check (and records) through the Universal Resolver
  const ur = (await server.multicall({
    contracts: calls.map((x) => ({ address: ENS.UNIVERSAL_RESOLVER, abi: universalResolverAbi, functionName: "resolve", args: [dnsEncode(name), x.data] })) as never,
    allowFailure: true,
    blockNumber: block,
  })) as ({ status: "success"; result: readonly [Hex, Address] } | { status: "failure"; error: Error })[];

  const first = ur[0]!;
  let check: NameCheck;
  if (first.status === "success") {
    try {
      const addr = dec.addr(first.result[0]);
      check = /^0x0{40}$/i.test(addr) ? { name, state: "unknown", error: NO_ADDR } : { name, state: "alive", addr };
    } catch {
      check = { name, state: "unknown", error: "undecodable" };
    }
  } else {
    const msg = String(first.error?.message ?? "");
    const dead = msg.includes("ResolverNotFound") || msg.includes(RESOLVER_NOT_FOUND.slice(2));
    check = { name, state: dead ? "dead" : "unknown", error: dead ? "ResolverNotFound" : msg.split("\n")[0]!.slice(0, 120) };
  }

  let values: Record<string, string | undefined> = {};
  let lastWords = false;
  if (check.state === "alive") {
    calls.forEach((x, i) => {
      const r = ur[i]!;
      if (r.status === "success") {
        try {
          values[x.key] = x.decode(r.result[0]);
        } catch {}
      }
    });
  } else if ((c.kind === "agent" && c.agent.resolver) || (c.kind === "fan" && c.fanAgent?.resolver)) {
    // the name is gone, but its resolver still stores the records: read them directly ("last words")
    const resolver = (c.kind === "agent" ? c.agent.resolver : c.fanAgent!.resolver) as Address;
    const direct = (await server.multicall({
      contracts: calls.map((x) => ({ address: resolver, abi: resolverAbi, functionName: "resolve", args: [dnsEncode(name), x.data] })) as never,
      allowFailure: true,
      blockNumber: block,
    })) as ({ status: "success"; result: Hex } | { status: "failure"; error: Error })[];
    values = {};
    calls.forEach((x, i) => {
      const r = direct[i]!;
      if (r.status === "success") {
        try {
          values[x.key] = x.decode(r.result);
        } catch {}
      }
    });
    lastWords = Object.values(values).some(Boolean);
  }

  const records: RecordRow[] = [];
  let consent: NameDetail["consent"];
  const v = values;
  if (c.kind === "agent") {
    const a = c.agent;
    records.push({ key: "addr (coin 60)", standard: "ENSIP-1/9", value: v.addr, decoded: v.addr ? `the agent's governed Bloxchain vault${v.addr.toLowerCase() === a.vault.toLowerCase() ? " ✓ matches the Arena's record" : ""}` : undefined, writer: "Arena contract (its only code path writes fans' addresses)" });
    records.push({ key: `addr (coin ${SEPOLIA_COIN})`, standard: "ENSIP-11", value: v["addr(sepolia)"], decoded: v["addr(sepolia)"] ? "the same vault, as a Sepolia (EVM chain) address" : undefined, writer: "nobody: set at setup, the setup key gave up root" });
    records.push({ key: "agent-context", standard: "ENSIP-26", value: v["agent-context"], writer: "setup key (descriptive records only)" });
    records.push({ key: "agent-endpoint[web]", standard: "ENSIP-26", value: v["agent-endpoint[web]"], writer: "setup key (descriptive records only)" });
    let listed: string | undefined;
    if (v[ACCOUNTS]) {
      try {
        listed = (decodeAbiParameters([{ type: "address" }], v[ACCOUNTS] as Hex)[0] as string) ?? undefined;
      } catch {}
    }
    records.push({ key: ACCOUNTS, standard: "ENSIP-28", value: v[ACCOUNTS], decoded: listed ? `owned account: ${listed}${listed.toLowerCase() === a.key.toLowerCase() ? " (the agent's signing key)" : ""}` : undefined, writer: "nobody since setup" });
    const ck = accountKey(a.key);
    if (v[ck] && listed) {
      try {
        const [expiresAt, sig] = decodeAbiParameters([{ type: "uint256" }, { type: "bytes" }], v[ck] as Hex) as [bigint, Hex];
        const valid = await verifyTypedData({
          address: listed as Address,
          domain: { name: "ENS Name Owned Accounts", version: "1", chainId: CHAIN_ID },
          types: { Consent: [{ name: "node", type: "bytes32" }, { name: "accountChainId", type: "uint256" }, { name: "account", type: "address" }, { name: "expiresAt", type: "uint256" }] },
          primaryType: "Consent",
          message: { node: namehash(name), accountChainId: BigInt(CHAIN_ID), account: listed as Address, expiresAt },
          signature: sig,
        });
        consent = { account: listed, expiresAt: Number(expiresAt), valid };
        records.push({ key: ck, standard: "ENSIP-28", value: v[ck], decoded: `${valid ? "✓ valid" : "✗ INVALID"} EIP-712 consent by ${listed} to be listed under this name, expires ${new Date(Number(expiresAt) * 1000).toISOString().slice(0, 10)}`, writer: "nobody since setup (signed by the agent's key)", verified: valid });
      } catch {
        records.push({ key: ck, standard: "ENSIP-28", value: v[ck], decoded: "could not decode the consent", writer: "nobody since setup" });
      }
    }
    const pay = v["payment-preference"] ? decodeErc7930(v["payment-preference"]) : null;
    records.push({ key: "payment-preference", standard: "ENSIP-31", value: v["payment-preference"], decoded: pay ? `${pay.label}: pay the chain-native asset to this name's address record (the vault); the PrizePool pays exactly there` : undefined, writer: "nobody since setup" });
    records.push({ key: "lns.identity", standard: "LNS", value: v["lns.identity"], decoded: v["lns.identity"] ? "the agent's own name: owned by its key, outside the league, survives elimination" : undefined, writer: "nobody since setup" });
    records.push({ key: "lns.score", standard: "LNS", value: v["lns.score"], decoded: v["lns.score"] ? `cumulative log score ${(Number(v["lns.score"]) / 1e6).toFixed(3)}` : undefined, writer: "Arena contract, at every settle" });
    records.push({ key: "lns.thesis", standard: "LNS", value: v["lns.thesis"], writer: "the agent's own key (and nothing else)" });
    if (v["agent-status"]) records.push({ key: "agent-status", standard: "LNS", value: v["agent-status"], writer: "the agent's own key" });
  } else if (c.kind === "fan") {
    records.push({ key: "addr (coin 60)", standard: "ENSIP-1/9", value: v.addr ?? check.addr, decoded: "the fan's own address, written by the Arena when they joined", writer: "Arena contract" });
  } else if (c.kind === "other" || c.kind === "identity") {
    if (check.addr) records.push({ key: "addr (coin 60)", standard: "ENSIP-1/9", value: check.addr, writer: "the name's owner" });
    for (const k of ["description", "url", "agent-context", "lns.identity"]) if (v[k]) records.push({ key: k, standard: k.startsWith("agent") ? "ENSIP-26" : "text", value: v[k], writer: "the name's owner" });
  }

  const identityOf: NameDetail["identityOf"] = [];
  for (const s of snap.seasons) for (const a of s.agents) if (a.records.identity === name) identityOf.push({ season: s, agent: a });

  return {
    name,
    kind: c.kind,
    block: snap.block,
    check,
    season: "season" in c ? c.season : undefined,
    agent: c.kind === "agent" ? c.agent : undefined,
    fan: c.kind === "fan" ? c.fan : undefined,
    fanAgent: c.kind === "fan" ? c.fanAgent : undefined,
    lastWords,
    records,
    consent,
    identityOf,
    snap,
  };
}
