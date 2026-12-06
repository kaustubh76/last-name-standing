import { connection } from "next/server";
import { CHAIN_ID, ENS, links } from "@/lib/config";
import { nameDetail } from "@/lib/name";

/** Public credential API: is this name alive, what does it resolve to, what are its records.
 *  A convenience over the Universal Resolver (the truth); CORS open, cached 10 s. */
export async function GET(_req: Request, ctx: { params: Promise<{ name: string }> }) {
  await connection();
  const { name } = await ctx.params;
  try {
    const d = await nameDetail(decodeURIComponent(name));
    const league =
      d.kind === "agent"
        ? { role: "agent", season: d.season!.label, agent: d.agent!.label, alive: d.agent!.alive, score: d.agent!.score / 1e6, champion: d.season!.champion === d.agent!.index + 1, diedRound: d.agent!.diedRound ?? null, diedTx: d.agent!.diedTx ?? null }
        : d.kind === "fan"
          ? { role: "fan", season: d.season!.label, agent: d.fanAgent?.label ?? null, agentAlive: d.fanAgent?.alive ?? null, owner: d.fan!.owner }
          : d.kind === "identity"
            ? { role: "identity", note: "an agent's own name; the league can't revoke it" }
            : d.kind === "season" || d.kind === "parent"
              ? { role: "ancestor", note: "no resolver by design: dead names below have nothing to fall back on" }
              : null;
    return Response.json(
      {
        name: d.name,
        alive: d.check.state === "alive",
        state: d.check.state,
        resolvesTo: d.check.addr ?? null,
        league,
        records: Object.fromEntries(d.records.filter((r) => r.value).map((r) => [r.key, { standard: r.standard, value: r.value, decoded: r.decoded ?? null, writer: r.writer }])),
        consent: d.consent ?? null,
        recordsReadFrom: d.lastWords ? "resolver (name no longer resolves)" : "universal resolver",
        checkedAtBlock: d.block,
        via: { universalResolver: ENS.UNIVERSAL_RESOLVER, chainId: CHAIN_ID },
        verify: { ensApp: links.ensApp(d.name), explorer: links.explorer(d.name) },
      },
      { headers: { "Access-Control-Allow-Origin": "*", "Cache-Control": "public, s-maxage=10, stale-while-revalidate=30" } },
    );
  } catch (e) {
    return Response.json({ error: (e as Error).message.slice(0, 200) }, { status: 503, headers: { "Access-Control-Allow-Origin": "*" } });
  }
}
