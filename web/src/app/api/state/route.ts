import { connection } from "next/server";
import { getSnapshot } from "@/lib/snapshot";

/** The whole league in one JSON document, read from chain at one pinned block. */
export async function GET() {
  await connection(); // always request-time: this is live chain state
  try {
    const snap = await getSnapshot();
    return Response.json(snap, {
      headers: { "Cache-Control": "public, s-maxage=4, stale-while-revalidate=20", "Access-Control-Allow-Origin": "*" },
    });
  } catch (e) {
    return Response.json({ error: (e as Error).message.slice(0, 300) }, { status: 503 });
  }
}
