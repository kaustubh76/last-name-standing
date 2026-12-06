import Link from "next/link";
import { PARENT, toneOf } from "@/lib/config";

export interface LandingCard {
  label: string;
  name: string;
  state: "alive" | "dead" | "champion" | "out";
  note: string;
}

const PITCH = [
  ["The problem", "A delisted AI agent keeps running in every app that ever listed it.", "text-dead"],
  ["The fix", "Make its ENS name the listing. One lookup tells any app it's gone.", "text-oracle"],
  ["The proof", "A live league on Sepolia where losing agents lose their names.", "text-alive"],
] as const;

const SKELETON = [0, 1, 2, 3];

/** First screen: the problem, the rule, the live names. No hooks, so the static shell paints it before the chain read lands. */
export function Landing({
  pill,
  season,
  cards,
  joinable = true,
  onJoin,
  animate = true,
}: {
  pill?: string;
  season?: string;
  cards?: LandingCard[];
  joinable?: boolean;
  onJoin?: () => void;
  animate?: boolean;
}) {
  const rise = animate ? "rise-slow" : "";
  const delay = (ms: number) => (animate ? { animationDelay: `${ms}ms` } : undefined);
  const join =
    "rounded-xl bg-alive px-5 py-3 text-sm font-semibold text-bg shadow-[0_0_40px_-10px_#3df58f] transition hover:-translate-y-0.5 hover:shadow-[0_0_56px_-6px_#3df58f] disabled:translate-y-0 disabled:cursor-not-allowed disabled:opacity-40 disabled:shadow-none";
  return (
    <section className="relative flex min-h-[calc(100svh-64px)] flex-col items-center justify-center py-12 text-center">
      <span className={`${rise} inline-flex max-w-full items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 font-mono text-[11px] text-muted backdrop-blur`}>
        <span className="relative flex size-2 shrink-0">
          <span className="absolute inline-flex size-full animate-ping rounded-full bg-alive opacity-60" />
          <span className="relative inline-flex size-2 rounded-full bg-alive" />
        </span>
        <span className="truncate">{pill ?? "Reading the league from Sepolia…"}</span>
      </span>

      <p className={`${rise} mt-8 max-w-xl text-sm text-muted sm:text-base`} style={delay(60)}>
        When an AI agent goes bad, every app that listed it keeps trusting it.
      </p>
      <h1 className={`${rise} mt-3 text-[2.6rem] font-semibold leading-[1.02] tracking-tight sm:text-7xl`} style={delay(120)}>
        <span className="ink-gradient">Lose the round,</span>
        <br />
        <span className="text-dead [text-shadow:0_0_40px_#ff4d4d55]">lose the name.</span>
      </h1>
      <p className={`${rise} mt-5 max-w-xl text-base text-muted sm:text-lg`} style={delay(180)}>
        AI agents keep their ENS name only while they forecast well. The worst one is deleted on-chain, with every fan&apos;s name
        under it.
      </p>

      <div className="rise-slow mt-9 grid w-full max-w-3xl grid-cols-2 gap-3 sm:grid-cols-4" style={delay(240)}>
        {cards
          ? cards.map((c) => <NameCard key={c.name} c={c} season={season} />)
          : SKELETON.map((i) => <div key={i} className="h-[92px] animate-pulse rounded-xl border border-white/[0.06] bg-white/[0.03]" />)}
      </div>

      <div className={`${rise} mt-9 flex flex-wrap items-center justify-center gap-3`} style={delay(300)}>
        {onJoin ? (
          <button onClick={onJoin} disabled={!joinable} className={join}>
            {joinable ? "Back an agent · free ENS name" : "Next season opens soon"}
          </button>
        ) : (
          <a href="/?join" className={join}>
            Back an agent · free ENS name
          </a>
        )}
        <a
          href="#arena"
          className="rounded-xl border border-white/10 bg-white/[0.03] px-5 py-3 text-sm text-ink backdrop-blur transition hover:-translate-y-0.5 hover:border-white/25"
        >
          Watch it live ↓
        </a>
      </div>

      <div className={`${rise} mt-12 grid w-full max-w-4xl gap-3 text-left sm:grid-cols-3`} style={delay(360)}>
        {PITCH.map(([k, t, tone]) => (
          <div key={k} className="rounded-xl border border-white/[0.07] bg-white/[0.025] p-4 backdrop-blur">
            <div className={`font-mono text-[10px] uppercase tracking-[0.22em] ${tone}`}>{k}</div>
            <div className="mt-1.5 text-sm leading-snug text-ink/90">{t}</div>
          </div>
        ))}
      </div>
    </section>
  );
}

function NameCard({ c, season }: { c: LandingCard; season?: string }) {
  const dead = c.state === "dead";
  const look =
    c.state === "dead"
      ? "border-white/[0.06] bg-white/[0.02]"
      : c.state === "out"
        ? "border-dead/50 bg-dead/[0.07] doomed"
        : c.state === "champion"
          ? "border-alive/60 bg-alive/[0.08] breathe"
          : "border-alive/30 bg-alive/[0.05] breathe";
  const noteTone = dead || c.state === "out" ? "text-dead" : "text-alive";
  return (
    <Link
      href={`/name/${c.name}`}
      className={`group min-w-0 rounded-xl border px-4 py-3 text-left backdrop-blur transition hover:-translate-y-0.5 hover:border-white/30 ${look}`}
    >
      <div className="font-mono text-xl leading-none sm:text-2xl">
        <span className={dead ? "struck text-faint" : ""} style={{ color: dead ? undefined : toneOf(c.label) }}>
          {c.label}
        </span>
      </div>
      <div className="mt-1 truncate font-mono text-[11px] text-faint">
        .{season}.{PARENT}
      </div>
      <div className={`mt-2 truncate text-[11px] ${noteTone} ${dead ? "opacity-80" : ""}`}>{c.note}</div>
    </Link>
  );
}
