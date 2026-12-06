import { connection } from "next/server";
import { getAddress, isAddress, labelhash, type Address, type Hex } from "viem";
import { z } from "zod";
import { arenaAbi, registryAbi } from "@/gen/abi";
import { ARENA, PARENT } from "@/lib/config";
import { fanLabelProblem } from "@/lib/ens";
import { explain } from "@/lib/errors";
import { joinMessage } from "@/lib/join";
import { clientIp, rateLimit, relay, RelayError } from "@/lib/relayer";
import { getSnapshot, server } from "@/lib/snapshot";

const BLOCKLIST = /(nigg|fagg|retard|hitler|nazi|rape|kike|chink|spic)/i;
const DAILY_CAP = 300;

/** Joins sent but maybe not mined yet. Chain reads can't see them, so without this a second join
 *  by the same owner (or for the same name) passes simulation and reverts on-chain, wasting relayer
 *  gas. Per instance only; across instances the Arena's own one-name-per-owner rule still decides. */
const PENDING_MS = 120_000;
const pending = new Map<string, number>();
function claimPending(keys: string[]): boolean {
  const now = Date.now();
  for (const [k, t] of pending) if (now - t > PENDING_MS) pending.delete(k);
  if (keys.some((k) => pending.has(k))) return false;
  for (const k of keys) pending.set(k, now);
  return true;
}

async function lookup(season: number, agentLabel: string, label: string, owner?: Address) {
  const snap = await getSnapshot();
  const s = snap.seasons.find((x) => x.n === season);
  if (!s) return { error: "No such season." };
  if (s.phase !== 1 && s.phase !== 2) return { error: "This season isn't open for fans." };
  const agent = s.agents.find((a) => a.label === agentLabel);
  if (!agent) return { error: "No such agent." };
  if (!agent.alive) return { error: "Too late: that agent is dead, and its fans died with it." };
  const [status, joined] = await Promise.all([
    server.readContract({ address: agent.fanRegistry as Address, abi: registryAbi, functionName: "getStatus", args: [BigInt(labelhash(label))] }),
    owner ? server.readContract({ address: ARENA, abi: arenaAbi, functionName: "fanJoined", args: [BigInt(season), owner] }) : Promise.resolve(false),
  ]);
  const existing = owner ? s.fans.find((f) => f.owner.toLowerCase() === owner.toLowerCase()) : undefined;
  return { snap, s, agent, available: Number(status) === 0, joined: !!joined, existing: existing?.name, name: `${label}.${agent.name}` };
}

/** GET ?season&agent&label[&owner]: availability + whether this owner already joined. */
export async function GET(req: Request) {
  await connection();
  const u = new URL(req.url);
  const season = Number(u.searchParams.get("season"));
  const agent = u.searchParams.get("agent") ?? "";
  const label = (u.searchParams.get("label") ?? "").toLowerCase();
  const ownerQ = u.searchParams.get("owner");
  const owner = ownerQ && isAddress(ownerQ) ? getAddress(ownerQ) : undefined;
  const problem = fanLabelProblem(label);
  if (problem) return Response.json({ ok: false, reason: problem });
  if (BLOCKLIST.test(label)) return Response.json({ ok: false, reason: "pick another label" });
  try {
    const r = await lookup(season, agent, label, owner);
    if ("error" in r && r.error) return Response.json({ ok: false, reason: r.error });
    const x = r as Exclude<typeof r, { error: string }>;
    return Response.json({ ok: x.available && !x.joined, available: x.available, joined: x.joined, existing: x.existing, name: x.name, reason: !x.available ? "taken under this agent" : x.joined ? "this owner already has a fan name this season" : undefined });
  } catch (e) {
    return Response.json({ ok: false, reason: explain(e).text }, { status: 503 });
  }
}

const Body = z.object({
  season: z.number().int().min(0),
  agent: z.string().min(1).max(32),
  label: z.string().min(3).max(32),
  owner: z.string().refine(isAddress),
  expires: z.number().int(),
  signature: z.string().regex(/^0x[0-9a-fA-F]+$/),
});

/** POST: the owner's signature proves they want this name; the relayer pays the gas. */
export async function POST(req: Request) {
  await connection();
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "bad request" }, { status: 400 });
  const { season, agent, expires, signature } = parsed.data;
  const label = parsed.data.label.toLowerCase();
  const owner = getAddress(parsed.data.owner);
  const problem = fanLabelProblem(label);
  if (problem || BLOCKLIST.test(label)) return Response.json({ error: problem ?? "pick another label" }, { status: 400 });
  const now = Math.floor(Date.now() / 1000);
  if (expires < now || expires > now + 900) return Response.json({ error: "Signature expired: sign again." }, { status: 400 });
  if (!rateLimit(`fan:${clientIp(req)}`, 6)) return Response.json({ error: "Too many joins from here. Try again later." }, { status: 429 });
  try {
    const r = await lookup(season, agent, label, owner);
    if ("error" in r && r.error) return Response.json({ error: r.error }, { status: 409 });
    const x = r as Exclude<typeof r, { error: string }>;
    if (x.joined) return Response.json({ error: "This address already holds a fan name this season.", existing: x.existing }, { status: 409 });
    if (!x.available) return Response.json({ error: "That name is taken under this agent." }, { status: 409 });
    const today = x.s.fans.filter((f) => f.at > now - 86_400).length;
    if (today >= DAILY_CAP) return Response.json({ error: "Today's free joins are used up. Use the cast command on /build." }, { status: 429 });
    const message = joinMessage({ name: x.name, owner, season, expires });
    const valid = await server.verifyMessage({ address: owner, message, signature: signature as Hex });
    if (!valid) return Response.json({ error: "Signature doesn't match the owner." }, { status: 401 });
    const keys = [`${season}:owner:${owner.toLowerCase()}`, `${season}:name:${x.name}`];
    if (!claimPending(keys)) return Response.json({ error: "A join for this address or name is already on its way: give it a minute." }, { status: 409 });
    let hash: Hex;
    try {
      hash = await relay({ address: ARENA, abi: arenaAbi, functionName: "registerFan", args: [BigInt(season), agent, label, owner] });
    } catch (e) {
      for (const k of keys) pending.delete(k); // nothing was sent: let them retry at once
      throw e;
    }
    return Response.json({ hash, name: x.name, parent: PARENT });
  } catch (e) {
    if (e instanceof RelayError) return Response.json({ error: e.message, code: e.code }, { status: e.status });
    const x = explain(e);
    return Response.json({ error: x.text, code: x.name }, { status: 409 });
  }
}
