import Link from "next/link";
import { links } from "@/lib/config";

/** Static chrome for sub-pages (the arena has its own live header). */
export function SiteHeader({ here, wide = false }: { here?: "proof" | "build" | "name"; wide?: boolean }) {
  const item = (href: string, label: string, key: string) => (
    <Link href={href} className={here === key ? "text-ink" : "text-muted hover:text-ink"}>
      {label}
    </Link>
  );
  return (
    <header className="sticky top-0 z-40 border-b border-white/[0.06] bg-bg/60 backdrop-blur-xl">
      <div className={`mx-auto flex w-full ${wide ? "max-w-7xl" : "max-w-6xl"} flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6`}>
      <Link href="/" className="flex items-baseline gap-3">
        <span className="font-mono text-sm font-semibold tracking-[0.3em] text-ink">LAST NAME STANDING</span>
        <span className="hidden text-xs text-faint sm:inline">ENSv2 · Bloxchain · Chainlink · Sepolia</span>
      </Link>
      <nav className="flex items-center gap-4 text-sm">
        {item("/", "Arena", "arena")}
        {item("/proof", "Proof", "proof")}
        {item("/build", "Build on it", "build")}
      </nav>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="mt-12 border-t border-line pt-6 text-xs text-faint">
      Read live from Sepolia through the ENS Universal Resolver{" "}
      <a className="underline decoration-line" href={links.urRead()} target="_blank" rel="noreferrer">0xeEeE…EeEe</a>. No database.
    </footer>
  );
}

export function Page({ children, here }: { children: React.ReactNode; here?: "proof" | "build" | "name" }) {
  return (
    <div className="w-full">
      <SiteHeader here={here} />
      <div className="mx-auto w-full max-w-6xl overflow-x-clip px-4 pb-16 sm:px-6">
        {children}
        <SiteFooter />
      </div>
    </div>
  );
}

export function Section({ id, kicker, title, children }: { id?: string; kicker: string; title: React.ReactNode; children: React.ReactNode }) {
  return (
    <section id={id} className="mt-10 scroll-mt-6">
      <div className="text-[11px] uppercase tracking-[0.18em] text-faint">{kicker}</div>
      <h2 className="mt-1 text-xl font-semibold tracking-tight sm:text-2xl">{title}</h2>
      <div className="mt-4">{children}</div>
    </section>
  );
}
