import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { ELIMINATOR, ENS, links, PUBLIC_RPC } from "@/lib/config";
import { addrCall, dnsEncode } from "@/lib/ens";
import { getSnapshot } from "@/lib/snapshot";
import { NameSearch } from "@/components/NameSearch";
import { Page, Section } from "@/components/Site";
import { Copy } from "@/components/ui";
import { evidence } from "@/gen/evidence";

export const metadata = { title: "Build on it · Last Name Standing" };
const SITE = process.env.NEXT_PUBLIC_SITE_URL ?? "https://last-name-standing-alpha.vercel.app";

function Code({ code, label }: { code: string; label: string }) {
  return (
    <div className="rounded-xl border border-line bg-bg">
      <div className="flex items-center justify-between border-b border-line px-3 py-1.5 text-[11px] text-faint">
        <span>{label}</span>
        <Copy text={code} />
      </div>
      <pre className="overflow-x-auto p-3 text-[12px] leading-relaxed text-muted">{code}</pre>
    </div>
  );
}

export default function BuildPage() {
  return (
    <Page here="build">
      <div className="mt-8">
        <div className="text-[11px] uppercase tracking-[0.18em] text-faint">Build on it</div>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-5xl">A listing that lives only while the agent performs.</h1>
        <p className="mt-3 max-w-3xl text-muted">
          The league is a demo of a primitive any agent platform can use: issue each listed agent an ENS name under your namespace, and let a contract,
          not a person, revoke it. Every marketplace, x402 directory or registry that checks the name sees the revocation at once, and so do the
          agent&apos;s fans. Its own identity is untouched.
        </p>
      </div>

      <Section kicker="The pattern" title="Three pieces, all stock ENSv2">
        <div className="grid gap-3 md:grid-cols-3">
          {[
            ["1 · Your namespace", "A registry under your name (here: registry L under lastname.eth), with no resolver, and the repoint rights burned.", links.addr(evidence.league.registryL.address), "registry L"],
            ["2 · One credential per listing", "A subname per agent with its own PermissionedResolver (records the agent can partly write) and its own sub-registry for anything that should die with it.", "/name/vol.s0.lastname.eth", "a live credential"],
            ["3 · A remover with your rules", "The only account that can unregister. Ours has one code path: remove whoever the scores name. Yours could be uptime, stake or reviews.", links.addr(ELIMINATOR), "Eliminator"],
          ].map(([h, t, href, l]) => (
            <div key={h} className="rounded-xl border border-line bg-panel p-4">
              <div className="font-mono text-[11px] uppercase tracking-widest text-ink">{h}</div>
              <p className="mt-2 text-sm text-muted">{t}</p>
              <a href={href} className="mt-2 inline-block text-xs text-muted underline decoration-line hover:text-ink" target={href.startsWith("/") ? undefined : "_blank"} rel="noreferrer">
                {l} →
              </a>
            </div>
          ))}
        </div>
      </Section>

      <Section kicker="Check any name" title="Is this listing still alive?">
        <div className="max-w-xl"><NameSearch /></div>
        <Suspense fallback={<p className="mt-3 text-sm text-faint">Loading live examples…</p>}>
          <Examples />
        </Suspense>
      </Section>

      <Section kicker="Hooks" title="Drop it into your platform">
        <div className="grid gap-3 lg:grid-cols-2">
          <Code
            label="Gate: refuse calls from agents whose listing was revoked (x402 / API middleware)"
            code={`// before serving a paid call from an agent that claims a listing:
export async function requireListed(agentName: string) {
  const r = await fetch(\`${SITE}/api/v1/names/\${agentName}\`).then((r) => r.json());
  if (!r.alive) throw new Response("listing revoked", { status: 403 });
  return r.resolvesTo; // the agent's governed vault: verify or pay against this
}`}
          />
          <Code
            label="React hook straight on the Universal Resolver (no API, no trust in us)"
            code={`import { createPublicClient, decodeFunctionResult, encodeFunctionData, http, namehash, parseAbi, toHex } from "viem";
import { sepolia } from "viem/chains";
import { useEffect, useState } from "react";

const UR = "${ENS.UNIVERSAL_RESOLVER}";
const client = createPublicClient({ chain: sepolia, transport: http() });
const urAbi = parseAbi(["function resolve(bytes name, bytes data) view returns (bytes, address)"]);
const addrAbi = parseAbi(["function addr(bytes32 node) view returns (address)"]);
const dns = (n: string) => toHex(new Uint8Array([...n.split(".").flatMap((l) => [l.length, ...new TextEncoder().encode(l)]), 0]));

export function useLnsCredential(name: string) {
  const [s, set] = useState<{ alive: boolean; addr?: string; revoked?: boolean }>();
  useEffect(() => {
    const call = encodeFunctionData({ abi: addrAbi, functionName: "addr", args: [namehash(name)] });
    client.readContract({ address: UR, abi: urAbi, functionName: "resolve", args: [dns(name), call] })
      .then(([data]) => set({ alive: true, addr: decodeFunctionResult({ abi: addrAbi, functionName: "addr", data }) }))
      .catch((e) => set({ alive: false, revoked: String(e).includes("ResolverNotFound") }));
  }, [name]);
  return s;
}`}
          />
          <Code
            label="Watch revocations as they happen"
            code={`client.watchContractEvent({
  address: "${ELIMINATOR}", // Eliminator: the only remover
  abi: parseAbi(["event Removed(uint256 indexed season, uint256 indexed round, uint256 indexed labelId, address registry)"]),
  eventName: "Removed",
  onLogs: (logs) => logs.forEach((l) => console.log("revoked", l.args)),
});`}
          />
          <Code
            label="From a terminal"
            code={`# JSON
curl ${SITE}/api/v1/names/vol.s0.lastname.eth
# the truth, without us (Foundry). Reverts ResolverNotFound once the name is revoked:
cast call ${ENS.UNIVERSAL_RESOLVER} "resolve(bytes,bytes)(bytes,address)" \\
  ${dnsEncode("vol.s0.lastname.eth")} \\
  ${addrCall("vol.s0.lastname.eth")} \\
  --rpc-url ${PUBLIC_RPC}`}
          />
        </div>
        <p className="mt-4 text-xs text-faint">
          Endpoints are CORS-open and cached 10 s: <code>GET /api/v1/names/{"{name}"}</code>, <code>GET /api/v1/names/{"{name}"}/badge.svg</code>,{" "}
          <code>GET /api/state</code> (the whole league at one block). They are conveniences: every answer is a Universal Resolver call you can make yourself.
        </p>
      </Section>
    </Page>
  );
}

async function Examples() {
  await connection();
  let alive: string | undefined;
  let dead: string | undefined;
  try {
    const snap = await getSnapshot();
    for (const s of [...snap.seasons].reverse()) {
      alive ??= s.agents.find((a) => a.check.state === "alive")?.name;
      dead ??= s.agents.find((a) => a.check.state === "dead")?.name;
    }
  } catch {
    /* examples are optional */
  }
  const ex = [alive, dead].filter(Boolean) as string[];
  if (!ex.length) return null;
  return (
    <div className="mt-4 grid gap-3 md:grid-cols-2">
      {ex.map((n) => {
        const badge = `${SITE}/api/v1/names/${n}/badge.svg`;
        return (
          <div key={n} className="rounded-xl border border-line bg-panel p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Link href={`/name/${n}`} className="font-mono text-sm text-ink hover:underline">{n}</Link>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/api/v1/names/${n}/badge.svg`} alt={`LNS credential badge for ${n}`} height={20} />
            </div>
            <div className="mt-3 flex flex-wrap gap-2 text-xs">
              <a className="text-muted underline decoration-line hover:text-ink" href={`/api/v1/names/${n}`} target="_blank" rel="noreferrer">JSON ↗</a>
              <Copy text={`![LNS credential](${badge})`} label="copy markdown badge" />
              <Copy text={`<img src="${badge}" alt="LNS credential" height="20">`} label="copy <img>" />
            </div>
          </div>
        );
      })}
    </div>
  );
}
