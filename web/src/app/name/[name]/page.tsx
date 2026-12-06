import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { evidence } from "@/gen/evidence";
import { ENS, links, PUBLIC_RPC, toneOf } from "@/lib/config";
import { addrCall, dnsEncode } from "@/lib/ens";
import { fmtScore, score } from "@/lib/logscore";
import { nameDetail, type NameDetail } from "@/lib/name";
import { BrowserCheck } from "@/components/BrowserCheck";
import { Page, Section } from "@/components/Site";
import { Chip, Copy, NameText, Tx } from "@/components/ui";

type Params = Promise<{ name: string }>;

export default function NamePage({ params }: { params: Params }) {
  return (
    <Page here="name">
      <Suspense fallback={<p className="mt-10 text-muted">Resolving through the Universal Resolver…</p>}>
        <Detail params={params} />
      </Suspense>
    </Page>
  );
}

async function Detail({ params }: { params: Params }) {
  await connection();
  const { name } = await params;
  let d: NameDetail;
  try {
    d = await nameDetail(decodeURIComponent(name));
  } catch (e) {
    return <p className="mt-10 text-sealed">Couldn&apos;t read the chain: {(e as Error).message.slice(0, 200)}. Reload to retry.</p>;
  }
  return <NameView d={d} />;
}

const KIND_LABEL: Record<NameDetail["kind"], string> = {
  agent: "Agent credential",
  fan: "Fan name",
  season: "Season name",
  parent: "League namespace",
  identity: "An agent's own identity",
  other: "Any ENS name",
};

function NameView({ d }: { d: NameDetail }) {
  const cast = `cast call ${ENS.UNIVERSAL_RESOLVER} "resolve(bytes,bytes)(bytes,address)" ${dnsEncode(d.name)} ${addrCall(d.name)} --rpc-url ${PUBLIC_RPC}`;
  const a = d.agent;
  const champion = a && d.season && d.season.champion === a.index + 1;
  return (
    <>
      <div className="mt-8 text-[11px] uppercase tracking-[0.18em] text-faint">
        {KIND_LABEL[d.kind]}
        {d.season && <> · season {d.season.label}</>}
        {d.fanAgent && <> · backs {d.fanAgent.label}</>}
      </div>
      <h1 className="mt-2 break-all text-2xl sm:text-4xl">
        <NameText name={d.name} dead={d.check.state === "dead" && d.kind !== "season" && d.kind !== "parent"} />
      </h1>
      <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
        {d.check.state === "alive" ? (
          <span className="text-alive">● resolves → <span className="font-mono">{d.check.addr}</span></span>
        ) : d.check.state === "dead" ? (
          d.kind === "season" || d.kind === "parent" ? (
            <span className="text-muted">∅ resolves to nothing, by design: no resolver here, so a dead name below has nothing to fall back on</span>
          ) : (
            <span className="text-dead">✝ dead: the Universal Resolver finds no resolver (ResolverNotFound)</span>
          )
        ) : (
          <span className="text-sealed">? {d.check.error}</span>
        )}
        <span className="text-xs text-faint">· Universal Resolver, block {d.block.toLocaleString()}</span>
        {champion && <Chip tone="alive">champion of {d.season!.label}</Chip>}
        {a && !a.alive && a.diedRound !== undefined && (
          <Chip tone="dead">
            died {d.season!.label} r{a.diedRound} · <Tx hash={a.diedTx}>tx</Tx>
          </Chip>
        )}
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3 text-xs">
        <a className="rounded-md border border-line px-2 py-1 text-muted hover:text-ink" href={links.ensApp(d.name)} target="_blank" rel="noreferrer">ENS app ↗</a>
        <a className="rounded-md border border-line px-2 py-1 text-muted hover:text-ink" href={links.explorer(d.name)} target="_blank" rel="noreferrer">ENS Explorer ↗</a>
        <Copy text={cast} label="copy cast command" />
        <BrowserCheck name={d.name} />
      </div>

      {d.kind === "agent" && a && <AgentView d={d} />}
      {d.kind === "fan" && <FanView d={d} />}
      {(d.kind === "season" || d.kind === "parent") && <AncestorView d={d} />}
      {d.kind === "identity" && <IdentityView d={d} />}
      {d.kind === "other" && <Records d={d} title="Records (through the Universal Resolver)" />}
    </>
  );
}

function Records({ d, title }: { d: NameDetail; title: string }) {
  if (!d.records.length) return null;
  return (
    <Section kicker={d.lastWords ? "Last words" : "ENS records"} title={title}>
      {d.lastWords && (
        <p className="mb-3 max-w-3xl text-sm text-muted">
          This name no longer resolves, so no app can read these. They are still <span className="text-ink">stored</span> in the agent&apos;s
          resolver; we read them from the resolver contract directly. Removal cut the path to them, not the data.
        </p>
      )}
      <div className="overflow-x-auto rounded-xl border border-line">
        <table className="w-full min-w-[720px] text-sm">
          <thead className="bg-panel2/60 text-left text-[11px] uppercase tracking-wider text-faint">
            <tr>
              <th className="px-3 py-2 font-normal">record</th>
              <th className="px-3 py-2 font-normal">standard</th>
              <th className="px-3 py-2 font-normal">value</th>
              <th className="px-3 py-2 font-normal">who can write it</th>
            </tr>
          </thead>
          <tbody>
            {d.records.map((r) => (
              <tr key={r.key} className="border-t border-line align-top">
                <td className="px-3 py-2 font-mono text-[12px] text-ink">{r.key}</td>
                <td className="px-3 py-2"><Chip>{r.standard}</Chip></td>
                <td className="max-w-[420px] px-3 py-2">
                  {r.value ? <div className="break-all font-mono text-[11px] text-muted">{r.value.length > 140 ? `${r.value.slice(0, 140)}…` : r.value}</div> : <span className="text-faint">not set</span>}
                  {r.decoded && <div className={`mt-1 text-xs ${r.verified === false ? "text-dead" : r.verified ? "text-alive" : "text-ink"}`}>{r.decoded}</div>}
                </td>
                <td className="px-3 py-2 text-xs text-muted">{r.writer}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Section>
  );
}

function AgentView({ d }: { d: NameDetail }) {
  const a = d.agent!;
  const s = d.season!;
  const fans = s.fans.filter((f) => f.agentIndex === a.index);
  const vault = Object.entries(evidence.vaults).find(([, v]) => v.address.toLowerCase() === a.vault.toLowerCase());
  const refusals = Object.entries(evidence.refusals ?? {}).filter(([, r]) => r.to.toLowerCase() === a.vault.toLowerCase() || r.from.toLowerCase() === a.key.toLowerCase());
  const killed = !a.alive && a.diedTx;
  return (
    <>
      {killed && (
        <Section kicker="Tombstone" title={<>Removed in round {a.diedRound}, taking {fans.length} fan name{fans.length === 1 ? "" : "s"} with it</>}>
          <p className="max-w-3xl text-sm text-muted">
            <span className="text-ink">Eliminator.eliminate</span> unregistered this credential from the season registry in{" "}
            <Tx hash={a.diedTx}>one transaction</Tx>. Every name below it stopped resolving at the same moment, in every app.
            {a.records.identity ? <> Its own identity <Link className="underline" href={`/name/${a.records.identity}`}>{a.records.identity}</Link> is untouched.</> : null}
          </p>
          <ul className="mt-3 space-y-1 text-sm">
            <li><NameText name={a.name} dead /> <span className="text-dead/90">✗ {d.check.state === "dead" ? "still dead" : d.check.state}</span></li>
            {fans.map((f) => (
              <li key={f.name}><NameText name={f.name} dead /> <span className="text-dead/90">✗ {f.check.state === "dead" ? "still dead" : f.check.state}</span></li>
            ))}
          </ul>
        </Section>
      )}
      <Section kicker="Standing" title={<span style={{ color: toneOf(a.label) }}>{a.label}</span>}>
        <div className="grid gap-3 sm:grid-cols-4">
          <Stat label="total score" value={fmtScore(a.score)} />
          <Stat label="status" value={a.alive ? (s.champion === a.index + 1 ? "champion" : "alive") : `died r${a.diedRound}`} />
          <Stat label="fans" value={String(fans.length)} />
          <Stat label="vault (Bloxchain)" value={`${a.vault.slice(0, 8)}…`} href={links.addr(a.vault)} />
        </div>
        {a.records.context && <p className="mt-3 max-w-3xl text-sm text-muted">{a.records.context}</p>}
      </Section>
      <Records d={d} title="Every record on this credential, decoded" />
      <History d={d} />
      {fans.length > 0 && (
        <Section kicker="Fans" title="Names that live and die with it">
          <ul className="flex flex-wrap gap-2 text-sm">
            {fans.map((f) => (
              <li key={f.name}>
                <Link href={`/name/${f.name}`} className={`rounded-md border px-2 py-1 font-mono text-xs ${f.check.state === "dead" || !a.alive ? "border-line text-faint" : "border-alive/30 text-ink"}`}>
                  {f.check.state === "dead" || !a.alive ? "✝ " : "● "}
                  {f.label}
                </Link>
              </li>
            ))}
          </ul>
        </Section>
      )}
      <Section kicker="Governed by Bloxchain" title="What this agent's key can and can't do">
        <p className="max-w-3xl text-sm text-muted">
          The agent never holds money or sends its own plays. Its key <span className="text-ink">signs</span> a meta-transaction; the
          broadcaster relays it; the vault calls the Arena. The vault&apos;s policy allows exactly two functions, <code>commit</code> and{" "}
          <code>reveal</code>, on exactly one target, the Arena.
          {vault && (
            <>
              {" "}Policy installed in <Tx hash={vault[1].guardTx}>guard batch</Tx> and <Tx hash={vault[1].rbacTx}>roles batch</Tx>.
            </>
          )}
        </p>
        {refusals.length > 0 && (
          <ul className="mt-3 space-y-1 text-xs">
            {refusals.map(([k, r]) => (
              <li key={k} className="text-muted">
                <span className="text-dead/90">refused</span> · {r.what} → <code className="text-ink">{r.error}</code> · <Tx hash={r.tx}>tx</Tx>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </>
  );
}

function History({ d }: { d: NameDetail }) {
  const a = d.agent!;
  const s = d.season!;
  const rows = s.rounds.filter((r) => r.entries.some((e) => e.index === a.index && (e.commitment || e.revealed)));
  if (!rows.length) return null;
  return (
    <Section kicker="Forecast history" title="Every round it played">
      <div className="overflow-x-auto rounded-xl border border-line">
        <table className="w-full min-w-[640px] text-sm">
          <thead className="bg-panel2/60 text-left text-[11px] uppercase tracking-wider text-faint">
            <tr>
              <th className="px-3 py-2 font-normal">round</th>
              <th className="px-3 py-2 font-normal">ETH↑ · BTC↑ · |ETH|&gt;x1 · |ETH|&gt;x2</th>
              <th className="px-3 py-2 font-normal">outcome</th>
              <th className="px-3 py-2 text-right font-normal">round score</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const e = r.entries.find((x) => x.index === a.index)!;
              const out = [0, 1, 2, 3].map((q) => (r.outcomes & (1 << q)) !== 0);
              return (
                <tr key={r.r} className="border-t border-line">
                  <td className="px-3 py-2 font-mono text-xs">r{r.r}</td>
                  <td className="px-3 py-2 font-mono text-xs">
                    {e.revealed ? e.p.map((p, q) => (
                      <span key={q} className={r.settled ? ((out[q] ? p : 100 - p) > 50 ? "text-alive" : "text-dead/80") : "text-ink"} title={r.settled ? `score ${(score(p, out[q]!) / 1e6).toFixed(3)}` : ""}>
                        {p}%{q < 3 ? " · " : ""}
                      </span>
                    )) : <span className="text-sealed">sealed {e.commitment?.slice(0, 10)}…</span>}
                  </td>
                  <td className="px-3 py-2 font-mono text-xs text-muted">{r.settled ? out.map((o) => (o ? "yes" : "no")).join(" · ") : "pending"}</td>
                  <td className="px-3 py-2 text-right font-mono text-xs">{r.settled ? fmtScore(e.roundScore) : "…"} {e.revealTx && <Tx hash={e.revealTx} className="ml-2">reveal</Tx>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Section>
  );
}

function FanView({ d }: { d: NameDetail }) {
  const f = d.fan!;
  const ag = d.fanAgent;
  const dead = d.check.state === "dead";
  return (
    <>
      <Section kicker={dead ? "Tombstone" : "Your stake"} title={dead ? <>It died with {ag?.label}</> : <>It lives while {ag?.label} does</>}>
        <div className="grid gap-3 sm:grid-cols-3">
          <Stat label="owner" value={`${f.owner.slice(0, 10)}…`} href={links.addr(f.owner)} />
          <Stat label="joined" value={new Date(f.at * 1000).toUTCString().slice(5, 22)} href={links.tx(f.tx)} />
          <Stat label={`agent ${ag?.label ?? ""}`} value={ag ? (ag.alive ? `alive · ${fmtScore(ag.score)}` : `died r${ag.diedRound}`) : "?"} href={ag ? `/name/${ag.name}` : undefined} />
        </div>
        <p className="mt-4 max-w-3xl text-sm text-muted">
          {dead ? (
            <>
              When <Link className="underline" href={`/name/${ag?.name}`}>{ag?.label}</Link> was removed (<Tx hash={ag?.diedTx}>tx</Tx>), this name stopped
              resolving in the same transaction: nobody touched it. Its address record is still stored in the agent&apos;s resolver, unreachable.
            </>
          ) : (
            <>
              This name resolves to its owner through the Universal Resolver. If {ag?.label} finishes last in a round, one permissionless call
              removes {ag?.label}&apos;s credential and this name stops resolving everywhere, with no action on this name at all.
            </>
          )}
        </p>
      </Section>
      <Records d={d} title="Its only record" />
    </>
  );
}

function AncestorView({ d }: { d: NameDetail }) {
  return (
    <Section kicker="Why it has no resolver" title="Nothing to fall back on">
      <p className="max-w-3xl text-sm text-muted">
        The Universal Resolver falls back to the nearest ancestor&apos;s resolver when a name has none. If this name had a resolver, a removed
        agent and its fans could still resolve through it. So {d.name} has <span className="text-ink">no resolver at all</span>, and its owner
        has given up the right to set one. A fork test proves the risk is real: <code>test_AncestorResolver_ResurrectsDeadNames</code>.
      </p>
      {d.season && (
        <ul className="mt-4 flex flex-wrap gap-2 text-sm">
          {d.season.agents.map((a) => (
            <li key={a.index}>
              <Link href={`/name/${a.name}`} className="rounded-md border border-line px-2 py-1 font-mono text-xs hover:border-faint">
                {a.check.state === "dead" ? "✝ " : "● "}{a.label}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

function IdentityView({ d }: { d: NameDetail }) {
  return (
    <>
      <Section kicker="Credential vs identity" title="The league can revoke a listing, not an identity">
        <p className="max-w-3xl text-sm text-muted">
          This is an agent&apos;s own name, registered to its key outside the league. The league&apos;s credential points here through{" "}
          <code>lns.identity</code>, but nothing the league does can touch it.
        </p>
        {d.identityOf.length > 0 && (
          <ul className="mt-3 space-y-1 text-sm">
            {d.identityOf.map(({ season, agent }) => (
              <li key={agent.name}>
                <Link className="underline decoration-line" href={`/name/${agent.name}`}>{agent.name}</Link>{" "}
                <span className={agent.alive ? "text-alive" : "text-dead/80"}>{agent.alive ? "● alive" : `✝ died ${season.label} r${agent.diedRound}`}</span>
              </li>
            ))}
          </ul>
        )}
      </Section>
      <Records d={d} title="Records" />
    </>
  );
}

function Stat({ label, value, href }: { label: string; value: string; href?: string }) {
  const body = (
    <div className="rounded-lg border border-line bg-panel p-3">
      <div className="text-[11px] uppercase tracking-wider text-faint">{label}</div>
      <div className="mt-1 font-mono text-sm text-ink">{value}</div>
    </div>
  );
  if (!href) return body;
  return href.startsWith("/") ? <Link href={href}>{body}</Link> : <a href={href} target="_blank" rel="noreferrer">{body}</a>;
}
