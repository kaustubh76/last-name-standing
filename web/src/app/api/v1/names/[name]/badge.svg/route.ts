import { connection } from "next/server";
import { nameDetail } from "@/lib/name";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const w = (s: string) => Math.round(s.length * 6.6 + 14);

/** A live credential badge any platform can embed: green while the name resolves, red once revoked. */
export async function GET(_req: Request, ctx: { params: Promise<{ name: string }> }) {
  await connection();
  const { name } = await ctx.params;
  let right = "? unknown";
  let noSuch = false;
  let color = "#b45309";
  try {
    const d = await nameDetail(decodeURIComponent(name));
    const short = d.name.replace(/\.lastname\.eth$/, "").slice(0, 28);
    noSuch = d.check.state === "unknown" && !!d.check.error?.startsWith("no address record");
    if (noSuch) right = `? no such name · ${d.name.slice(0, 28)}`;
    if (d.check.state === "alive") {
      right = `● live · ${short}`;
      color = "#15803d";
    } else if (d.check.state === "dead") {
      const why = d.agent?.diedRound !== undefined ? ` · ${d.season?.label} r${d.agent.diedRound}` : d.fanAgent && !d.fanAgent.alive ? ` · with ${d.fanAgent.label}` : "";
      right = `✝ revoked · ${short}${why}`;
      color = "#b91c1c";
    }
  } catch {
    /* unknown */
  }
  const left = "LNS credential";
  const lw = w(left);
  const rw = w(right);
  const W = lw + rw;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="20" role="img" aria-label="${esc(left)}: ${esc(right)}"><title>${esc(left)}: ${esc(right)}</title><linearGradient id="s" x2="0" y2="100%"><stop offset="0" stop-color="#bbb" stop-opacity=".1"/><stop offset="1" stop-opacity=".1"/></linearGradient><clipPath id="r"><rect width="${W}" height="20" rx="3" fill="#fff"/></clipPath><g clip-path="url(#r)"><rect width="${lw}" height="20" fill="#18181b"/><rect x="${lw}" width="${rw}" height="20" fill="${color}"/><rect width="${W}" height="20" fill="url(#s)"/></g><g fill="#fff" text-anchor="middle" font-family="Verdana,Geneva,DejaVu Sans,sans-serif" font-size="11"><text x="${lw / 2}" y="14">${esc(left)}</text><text x="${lw + rw / 2}" y="14">${esc(right)}</text></g></svg>`;
  return new Response(svg, {
    headers: { "Content-Type": "image/svg+xml; charset=utf-8", "Cache-Control": "public, s-maxage=10, stale-while-revalidate=30", "Access-Control-Allow-Origin": "*" },
  });
}
