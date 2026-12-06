import { connection } from "next/server";
import { BaseError, decodeErrorResult, encodeFunctionData, labelhash, type Address, type Hex } from "viem";
import { z } from "zod";
import { registryAbi, resolverAbi } from "@/gen/abi";
import { evidence } from "@/gen/evidence";
import { ARENA, ENS, PARENT_LABEL } from "@/lib/config";
import { dnsEncode } from "@/lib/ens";
import { resolverRoleNames, roleNames } from "@/lib/roles";
import { clientIp, rateLimit } from "@/lib/relayer";
import { getSnapshot, server } from "@/lib/snapshot";

/** "Try to cheat": a FIXED list of attacks, simulated with eth_call as a chosen address. Nothing is
 *  sent and nothing but two enums comes from the client. Every refusal is decoded to role names. */
const Body = z.object({
  attack: z.enum(["kill", "revive", "renew", "fallback", "repoint", "rewrite"]),
  as: z.enum(["you", "deployer", "arena", "agentKey"]),
});
const YOU = "0x000000000000000000000000000000000000bEEF" as Address;
const LABEL_EXPIRED = { type: "error", name: "LabelExpired", inputs: [{ name: "tokenId", type: "uint256" }] } as const;
const FAR = 4_102_444_800n; // 2100-01-01

export async function POST(req: Request) {
  await connection();
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "bad request" }, { status: 400 });
  if (!rateLimit(`try:${clientIp(req)}`, 120)) return Response.json({ error: "slow down" }, { status: 429 });
  const snap = await getSnapshot();
  const live = [...snap.seasons].reverse().find((s) => s.agents.some((a) => a.alive && a.check.state === "alive"));
  const alive = live?.agents.find((a) => a.alive && a.check.state === "alive");
  const deadSeason = [...snap.seasons].reverse().find((s) => s.agents.some((a) => !a.alive));
  const dead = deadSeason?.agents.filter((a) => !a.alive).sort((a, b) => (b.diedAt ?? 0) - (a.diedAt ?? 0))[0];
  if (!live || !alive || !deadSeason || !dead) return Response.json({ error: "no live and dead agents to try this on yet" }, { status: 409 });

  const who: Record<string, Address> = { you: YOU, deployer: evidence.treasury.owner as Address, arena: ARENA, agentKey: alive.key as Address };
  const L = evidence.league.registryL.address as Address;
  const A = {
    kill: { to: live.registry, abi: registryAbi, data: encodeFunctionData({ abi: registryAbi, functionName: "unregister", args: [BigInt(labelhash(alive.label))] }), what: `remove ${alive.name} (and every fan under it)` },
    revive: { to: deadSeason.registry, abi: registryAbi, data: encodeFunctionData({ abi: registryAbi, functionName: "register", args: [dead.label, who.deployer!, dead.fanRegistry as Address, dead.resolver as Address, 0n, FAR] }), what: `re-register the dead ${dead.name} with its old fan registry (would revive its fans too)` },
    renew: { to: deadSeason.registry, abi: registryAbi, data: encodeFunctionData({ abi: registryAbi, functionName: "renew", args: [BigInt(labelhash(dead.label)), FAR] }), what: `renew the dead ${dead.name}` },
    fallback: { to: L, abi: registryAbi, data: encodeFunctionData({ abi: registryAbi, functionName: "setResolver", args: [BigInt(labelhash(deadSeason.label)), dead.resolver as Address] }), what: `give ${deadSeason.name} a resolver, so dead names below fall back to it` },
    repoint: { to: ENS.ETH_REGISTRY, abi: registryAbi, data: encodeFunctionData({ abi: registryAbi, functionName: "setSubregistry", args: [BigInt(labelhash(PARENT_LABEL)), YOU] }), what: `repoint ${PARENT_LABEL}.eth to a registry the attacker controls` },
    rewrite: { to: alive.resolver, abi: resolverAbi, data: encodeFunctionData({ abi: resolverAbi, functionName: "setAddress", args: [dnsEncode(alive.name), 60n, YOU] }), what: `point ${alive.name} at the attacker's address` },
  }[parsed.data.attack];
  const from = who[parsed.data.as]!;
  try {
    await server.call({ account: from, to: A.to as Address, data: A.data as Hex, blockNumber: BigInt(snap.block) });
    return Response.json({ refused: false, what: A.what, from, note: "This call would SUCCEED. That would be a bug: please report it." });
  } catch (e) {
    let data: Hex | undefined;
    if (e instanceof BaseError) {
      e.walk((x) => {
        const d = (x as { data?: unknown }).data;
        if (typeof d === "string" && d.startsWith("0x") && d.length >= 10) data = d as Hex;
        return false;
      });
    }
    let error = "reverted";
    let args: Record<string, string | string[]> = {};
    if (data) {
      try {
        const r = decodeErrorResult({ abi: [...registryAbi, ...resolverAbi, LABEL_EXPIRED] as never, data });
        error = r.errorName;
        if (r.errorName === "EACUnauthorizedAccountRoles") {
          const [resource, bitmap, account] = r.args as [bigint, bigint, Address];
          args = { resource: resource === 0n ? "root" : `0x${resource.toString(16).slice(0, 12)}…`, missing: parsed.data.attack === "rewrite" ? resolverRoleNames(bitmap) : roleNames(bitmap), account };
        } else if (r.errorName === "LabelExpired") {
          args = { missing: ["a live registration: removed names can't be renewed"] };
        }
      } catch {
        error = data.slice(0, 10);
      }
    }
    return Response.json({ refused: true, what: A.what, from, error, args, block: snap.block });
  }
}
