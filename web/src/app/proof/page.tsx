import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { evidence } from "@/gen/evidence";
import { ENS, links, PUBLIC_RPC } from "@/lib/config";
import { addrCall, dnsEncode } from "@/lib/ens";
import { fmtPrice } from "@/lib/project";
import { proofData, type ProofData } from "@/lib/proof";
import { REVIVING } from "@/lib/roles";
import { BrowserCheck } from "@/components/BrowserCheck";
import { Page, Section } from "@/components/Site";
import { TryIt } from "@/components/TryIt";
import { Addr, Chip, Copy, Countdown, NameText, Tx } from "@/components/ui";

export const metadata = { title: "Proof · Last Name Standing" };

export default function ProofPage() {
  return (
    <Page here="proof">
      <div className="mt-8">
        <div className="text-[11px] uppercase tracking-[0.18em] text-faint">Proof</div>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-5xl">Don&apos;t trust us. Verify.</h1>
        <p className="mt-3 max-w-3xl text-muted">
          Every claim the league makes, checked live against Sepolia at the block shown, with the transaction, the test, or a command you can
          run yourself. Nothing here is typed in by hand.
        </p>
      </div>
      <Suspense fallback={<p className="mt-10 text-muted">Reading roles, resolvers, Chainlink rounds and the Treasury from Sepolia…</p>}>
        <Live />
      </Suspense>
    </Page>
  );
}

async function Live() {
  await connection();
  let d: ProofData;
  try {
    d = await proofData();
  } catch (e) {
    return <p className="mt-10 text-sealed">Couldn&apos;t read the chain: {(e as Error).message.slice(0, 200)}. Reload to retry.</p>;
  }
  const seasonRegs = new Set(d.snap.seasons.map((s) => s.registry.toLowerCase()));
  const started = new Set(d.snap.seasons.filter((s) => s.phase >= 2).map((s) => s.registry.toLowerCase()));
  const removers = d.roles.filter((r) => seasonRegs.has(r.registryAddr.toLowerCase()) && r.roles.includes("UNREGISTER"));
  const onlyEliminator = removers.length > 0 && removers.every((r) => r.who === "Eliminator");
  const revivers = d.roles.filter((r) => started.has(r.registryAddr.toLowerCase()) && r.roles.some((x) => REVIVING.includes(x)));
  const noFallback = d.noResolver.every((n) => /^0x0{40}$/i.test(n.resolver));
  const oracleOk = d.oracle.length > 0 && d.oracle.every((p) => p.legs.every((l) => l.ok));
  const refusals = Object.entries(evidence.refusals ?? {});
  const claims: [boolean, string, string][] = [
    [onlyEliminator, "Only the Eliminator contract can remove a name", "#remove"],
    [revivers.length === 0, "Nobody can bring a removed name back", "#revive"],
    [noFallback, "Dead names have nothing to fall back on", "#fallback"],
    [d.snap.seasons.some((s) => s.agents.some((a) => a.check.state === "dead")), "Removed names fail in tools we didn't build", "#everywhere"],
    [refusals.length === 6, "Agents can only commit and reveal (6 refusals on-chain)", "#bloxchain"],
    [d.snap.prizePool.claims.length > 0, "The prize waited out a 24h review, then paid the ENSIP-31 address", "#prize"],
    [oracleOk, "Prices nobody can choose", "#oracle"],
  ];

  return (
    <>
      <ul className="mt-6 grid gap-2 sm:grid-cols-2">
        {claims.map(([ok, text, href]) => (
          <li key={href}>
            <a href={href} className="flex items-center gap-2 rounded-lg border border-line bg-panel px-3 py-2 text-sm hover:border-faint">
              <span className={ok ? "text-alive" : "text-sealed"}>{ok ? "✓" : "…"}</span>
              <span>{text}</span>
              <span className="ml-auto text-xs text-faint">→</span>
            </a>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-faint">Live at block {d.block.toLocaleString()}.</p>

      <Section id="remove" kicker="1 · The kill switch" title="Who can remove a name? One contract, and it can't choose">
        <p className="max-w-3xl text-sm text-muted">
          Every account that has <em>ever</em> held a role on the league&apos;s registries (from <code>EACRolesChanged</code> logs), and what it holds
          now. On each season registry, the only remover is the Eliminator. Its one function takes no target: the Arena&apos;s scores name the loser.
        </p>
        <RolesTable d={d} filter={(r) => seasonRegs.has(r.registryAddr.toLowerCase())} />
        <details className="mt-2 text-xs text-muted">
          <summary className="cursor-pointer hover:text-ink">Registry L and the fan registries ({d.roles.filter((r) => !seasonRegs.has(r.registryAddr.toLowerCase())).length} rows)</summary>
          <RolesTable d={d} filter={(r) => !seasonRegs.has(r.registryAddr.toLowerCase())} />
        </details>
        <pre className="mt-4 overflow-x-auto rounded-lg border border-line bg-bg p-3 text-[12px] text-muted">{`// contracts/src/Eliminator.sol: no owner, no parameters to choose
function eliminate(uint256 season) external returns (uint256 round, uint256 labelId) {
    (round, labelId, registry) = arena.eliminationTarget(season); // the scores decide
    registry.unregister(labelId);    // agent + every fan stop resolving, everywhere
    arena.confirmElimination(season, round);
}`}</pre>
        <div className="mt-4"><TryIt /></div>
      </Section>

      <Section id="revive" kicker="2 · No resurrection" title="Can anyone bring a dead name back?">
        <p className="max-w-3xl text-sm text-muted">
          Re-registering with the old fan registry would revive the agent <em>and its fans</em>; so would renewing, or upgrading the registry. On every started
          season, no account holds <code>REGISTRAR</code>, <code>REGISTER_RESERVED</code>, <code>RENEW</code> or <code>UPGRADE</code>:{" "}
          {revivers.length === 0 ? <span className="text-alive">✓ none, live</span> : <span className="text-dead">✗ {revivers.map((r) => `${r.who} (${r.registry})`).join(", ")}</span>}.
          {d.snap.seasons.some((s) => s.phase === 1) && " A season still in setup lists the Arena as REGISTRAR: it gives that up in startSeason, in the same transaction that opens round 0."}
          {" "}Fork tests prove each path: <code>test_ReRegister_WithOldFanRegistry_RevivesFans</code>, <code>test_Renew_DoesNotRevive_OnCurrentDeployment</code>,{" "}
          <code>test_SeasonRegistry_OnlyEliminatorRemains</code>.
        </p>
      </Section>

      <Section id="fallback" kicker="3 · No fallback" title="Nothing above a dead name can answer for it">
        <p className="max-w-3xl text-sm text-muted">
          The Universal Resolver falls back to the nearest ancestor&apos;s resolver. So the ancestors have none, and their owners gave up the right to set one.
        </p>
        <ul className="mt-3 space-y-1 font-mono text-sm">
          {d.noResolver.map((n) => (
            <li key={n.name}>
              <NameText name={n.name} /> <span className="text-faint">resolver</span>{" "}
              <span className={/^0x0{40}$/i.test(n.resolver) ? "text-alive" : "text-dead"}>{/^0x0{40}$/i.test(n.resolver) ? "0x0 ✓" : n.resolver}</span>
            </li>
          ))}
          <li className="text-xs text-muted">
            Deployer&apos;s roles on lastname.eth now: {d.parentRoles.length ? d.parentRoles.join(", ") : "none"}{" "}
            {d.parentRoles.some((r) => r.startsWith("SET_SUBREGISTRY") || r.startsWith("SET_RESOLVER")) ? <span className="text-dead">✗ can repoint</span> : <span className="text-alive">✓ cannot repoint</span>} ·{" "}
            <Tx hash={evidence.parentName?.burnTx}>burn tx</Tx>
          </li>
        </ul>
      </Section>

      <Section id="everywhere" kicker="4 · Everywhere at once" title="Check the dead in tools we didn't build">
        <div className="space-y-2">
          {d.snap.seasons.flatMap((s) => s.agents.filter((a) => !a.alive).map((a) => ({ s, a }))).map(({ s, a }) => {
            const fans = s.fans.filter((f) => f.agentIndex === a.index);
            const cast = `cast call ${ENS.UNIVERSAL_RESOLVER} "resolve(bytes,bytes)(bytes,address)" ${dnsEncode(a.name)} ${addrCall(a.name)} --rpc-url ${PUBLIC_RPC}`;
            return (
              <div key={a.name} className="rounded-lg border border-line bg-panel p-3">
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <Link href={`/name/${a.name}`}><NameText name={a.name} dead /></Link>
                  <Chip tone="dead">✝ {a.check.state === "dead" ? "ResolverNotFound" : a.check.state}</Chip>
                  <span className="text-xs text-faint">removed {s.label} r{a.diedRound} · <Tx hash={a.diedTx}>tx</Tx></span>
                  <span className="ml-auto flex flex-wrap items-center gap-2 text-xs">
                    <a className="text-muted underline decoration-line hover:text-ink" href={links.ensApp(a.name)} target="_blank" rel="noreferrer">ENS app ↗</a>
                    <a className="text-muted underline decoration-line hover:text-ink" href={links.explorer(a.name)} target="_blank" rel="noreferrer">Explorer ↗</a>
                    <Copy text={cast} label="cast" />
                    <BrowserCheck name={a.name} />
                  </span>
                </div>
                {fans.length > 0 && (
                  <div className="mt-1 text-xs text-faint">
                    took with it: {fans.map((f) => <span key={f.name} className="mr-2"><NameText name={f.name} dead /></span>)}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </Section>

      <Section id="bloxchain" kicker="5 · Governed agents (Bloxchain)" title="Each agent can only commit and reveal">
        <p className="max-w-3xl text-sm text-muted">
          Each agent plays from its own Bloxchain account (official BasicFactory). Its key may only <em>sign</em> <code>commit</code> and <code>reveal</code>,
          aimed only at the Arena; the broadcaster relays them. Every other move was tried on purpose and refused on-chain:
        </p>
        <div className="mt-3 overflow-x-auto rounded-xl border border-line">
          <table className="w-full min-w-[720px] text-sm">
            <tbody>
              {refusals.map(([k, r]) => (
                <tr key={k} className="border-t border-line first:border-t-0">
                  <td className="px-3 py-2 text-muted">{r.what}</td>
                  <td className="px-3 py-2"><Chip tone="dead">{r.error}</Chip></td>
                  <td className="px-3 py-2 text-right"><Tx hash={r.tx}>tx</Tx></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mt-4 text-[11px] uppercase tracking-[0.18em] text-faint">And what they did do: every commit the Arena recorded from a vault</div>
        <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {d.plays.map((p) => (
            <div key={`${p.season}:${p.label}`} className="rounded-lg border border-line bg-panel p-3 text-xs text-muted">
              <div className="text-ink">{p.label} <span className="text-faint">s{p.season}</span></div>
              <div className="mt-1">{p.commits} commits · {p.reveals} reveals</div>
              <div className="mt-1">vault <Addr a={p.vault} /> · <Tx hash={p.lastTx}>latest</Tx></div>
            </div>
          ))}
        </div>
      </Section>

      <Section id="prize" kicker="6 · Money waits" title="The prize goes through a 24-hour review the council can cancel">
        <div className="space-y-2">
          {d.treasury.map((t) => {
            const now = d.snap.blockTime;
            const tone = t.status === "COMPLETED" ? "alive" : t.status === "CANCELLED" ? "dead" : "sealed";
            return (
              <div key={t.key} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-line bg-panel p-3 text-sm">
                <Chip tone={tone as never}>#{t.txId} {t.status}</Chip>
                <span className="text-muted">
                  {t.valueEth} ETH → {t.payee.toLowerCase() === evidence.prizePool.address.toLowerCase() ? "PrizePool" : <Addr a={t.payee} />}
                </span>
                <span className="text-xs text-faint">
                  requested <Tx hash={t.requestTx}>tx</Tx> · {t.releaseTime > now ? <>unlocks in <Countdown to={t.releaseTime} done="unlocked" /></> : <>unlocked {new Date(t.releaseTime * 1000).toUTCString().slice(5, 22)} UTC</>}
                  {t.resolveTx && <> · approved <Tx hash={t.resolveTx}>tx</Tx></>}
                </span>
                {t.key === "mismatch" && <span className="text-xs text-faint">(a deliberately wrong payee, for the council to cancel)</span>}
              </div>
            );
          })}
          {d.snap.prizePool.claims.map((c) => (
            <div key={c.tx} className="rounded-lg border border-alive/30 bg-alive/5 p-3 text-sm text-muted">
              <span className="text-alive">paid</span> season {c.season}: {(Number(c.amountWei) / 1e18).toFixed(3)} ETH to the champion&apos;s vault <Addr a={c.to} />, the address its
              ENSIP-31 <code>payment-preference</code> points at · <Tx hash={c.tx}>claim tx</Tx>
            </div>
          ))}
          <p className="text-xs text-faint">
            Treasury <Addr a={evidence.treasury.address} />: REFEREE may only request; COUNCIL may only approve (after release) or cancel. Nobody holds the
            signed-approve right that would skip the 24h. <Tx hash={evidence.treasuryRoles.configTx}>role config tx</Tx>
          </p>
        </div>
      </Section>

      <Section id="oracle" kicker="7 · Prices nobody can choose" title="Each settle used the only Chainlink rounds the oracle accepts">
        <p className="max-w-3xl text-sm text-muted">
          <code>ChainlinkRoundOracle.priceAt(feed, T, roundId)</code> accepts a round only if it is the <em>first</em> one at or after T: the round before it
          updated strictly before T. Below, the round ids each settle transaction used, re-checked against Chainlink right now.
        </p>
        <div className="mt-3 space-y-3">
          {d.oracle.map((p) => (
            <div key={p.settleTx} className="rounded-lg border border-line bg-panel p-3">
              <div className="text-xs text-muted">s{p.season} round {p.round} · <Tx hash={p.settleTx}>settle tx</Tx></div>
              <ul className="mt-2 space-y-1 font-mono text-[11px] text-muted">
                {p.legs.map((l) => (
                  <li key={l.feed + l.leg}>
                    <span className={l.ok ? "text-alive" : "text-dead"}>{l.ok ? "✓" : "✗"}</span> {l.feed} {l.leg}: round {BigInt(l.rid) & ((1n << 64n) - 1n)} · prev {new Date(l.prevUpdatedAt * 1000).toISOString().slice(11, 19)} &lt; T{" "}
                    {new Date(l.t * 1000).toISOString().slice(11, 19)} ≤ {new Date(l.updatedAt * 1000).toISOString().slice(11, 19)} UTC · ${fmtPrice(l.answer)}
                  </li>
                ))}
              </ul>
            </div>
          ))}
          {!d.oracle.length && <p className="text-sm text-faint">No settled round yet.</p>}
        </div>
      </Section>

      <Section id="tests" kicker="8 · Proven on a fork of live Sepolia" title="The claims the design rests on">
        <div className="overflow-x-auto rounded-xl border border-line">
          <table className="w-full min-w-[640px] text-sm">
            <tbody>
              {[
                ["Removing an agent kills it and every fan, under every path", "test_Elimination_KillsAgentAndFans_UnderBothPaths"],
                ["renew can't bring a removed agent back", "test_Renew_DoesNotRevive_OnCurrentDeployment"],
                ["Re-registering with the old fan registry would revive fans", "test_ReRegister_WithOldFanRegistry_RevivesFans"],
                ["An ancestor resolver would answer for dead names", "test_AncestorResolver_ResurrectsDeadNames"],
                ["Record rights are scoped per key, not per name", "test_SetterRole_ScopedByKeyNotName"],
                ["Only the Eliminator remains on a season registry", "test_SeasonRegistry_OnlyEliminatorRemains"],
                ["The parent owner can burn its repoint rights", "test_ParentOwner_BurnsRepointRights"],
                ["Exactly one Chainlink round is accepted for any T", "testFuzz_ExactlyOneRoundAccepted"],
              ].map(([c, t]) => (
                <tr key={t} className="border-t border-line first:border-t-0">
                  <td className="px-3 py-2 text-muted">{c}</td>
                  <td className="px-3 py-2 font-mono text-[11px] text-ink">{t}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <pre className="mt-3 overflow-x-auto rounded-lg border border-line bg-bg p-3 text-[12px] text-muted">{`cd contracts && forge test --match-path 'test/fork/*' -vv   # forks live Sepolia\ncd runner && npm run roles -- 0                              # audits every role above`}</pre>
      </Section>
    </>
  );
}

function RolesTable({ d, filter }: { d: ProofData; filter: (r: ProofData["roles"][number]) => boolean }) {
  const rows = d.roles.filter(filter);
  return (
    <div className="mt-3 overflow-x-auto rounded-xl border border-line">
      <table className="w-full min-w-[720px] text-sm">
        <thead className="bg-panel2/60 text-left text-[11px] uppercase tracking-wider text-faint">
          <tr>
            <th className="px-3 py-2 font-normal">registry</th>
            <th className="px-3 py-2 font-normal">account</th>
            <th className="px-3 py-2 font-normal">holds now</th>
            <th className="px-3 py-2 font-normal">ever held</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.registryAddr + r.account + r.resource} className="border-t border-line">
              <td className="px-3 py-2 text-xs text-muted">{r.registry}{r.resource !== "root" && <span className="text-faint"> · {r.resource}</span>}</td>
              <td className="px-3 py-2 text-xs"><span className="text-ink">{r.who}</span> <Addr a={r.account} /></td>
              <td className="px-3 py-2">{r.roles.length ? r.roles.map((x) => <Chip key={x} tone={x === "UNREGISTER" ? "dead" : "line"}>{x}</Chip>) : <span className="text-xs text-alive">nothing</span>}</td>
              <td className="px-3 py-2 text-[11px] text-faint">{r.everHeld.join(", ")}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
