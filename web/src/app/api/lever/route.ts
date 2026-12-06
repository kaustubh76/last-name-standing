import { connection } from "next/server";
import { z } from "zod";
import { eliminatorAbi } from "@/gen/abi";
import { ELIMINATOR } from "@/lib/config";
import { explain } from "@/lib/errors";
import { clientIp, rateLimit, relay, RelayError } from "@/lib/relayer";

const Body = z.object({ season: z.number().int().min(0).max(10_000) });

/** Anyone may trigger the elimination the scores already decided (Eliminator.eliminate takes no
 *  target). The relayer only sends if the simulation succeeds, so a premature pull costs nothing. */
export async function POST(req: Request) {
  await connection();
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "bad request" }, { status: 400 });
  if (!rateLimit(`lever:${clientIp(req)}`, 20)) return Response.json({ error: "Easy: too many pulls from here. Try again shortly." }, { status: 429 });
  try {
    const hash = await relay({ address: ELIMINATOR, abi: eliminatorAbi, functionName: "eliminate", args: [BigInt(parsed.data.season)] });
    return Response.json({ hash });
  } catch (e) {
    if (e instanceof RelayError) return Response.json({ error: e.message, code: e.code }, { status: e.status });
    const x = explain(e);
    return Response.json({ error: x.text, code: x.name }, { status: 409 });
  }
}
