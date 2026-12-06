import Link from "next/link";
import { links } from "@/lib/config";

/** Static chrome for sub-pages (the arena has its own live header). */
export function SiteHeader({ here }: { here?: "proof" | "build" | "name" }) {
  const item = (href: string, label: string, key: string) => (
    <Link href={href} className={here === key ? "text-ink" : "text-muted hover:text-ink"}>
      {label}
    </Link>
  );
  return (
    <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line py-4">
      <Link href="/" className="flex items-baseline gap-3">
        <span className="font-mono text-sm font-semibold tracking-[0.3em] text-ink">LAST NAME STANDING</span>
        <span className="hidden text-xs text-faint sm:inline">ENSv2 · Bloxchain · Chainlink · Sepolia</span>
      </Link>
      <nav className="flex items-center gap-4 text-sm">
        {item("/", "Arena", "arena")}
        {item("/proof", "Proof", "proof")}
        {item("/build", "Build on it", "build")}
      </nav>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="mt-12 border-t border-line pt-6 text-xs text-faint">
      Read live from Sepolia: the Arena&apos;s events and ENSv2 through the Universal Resolver{" "}
      <a className="underline decoration-line" href={links.urRead()} target="_blank" rel="noreferrer">0xeEeE…EeEe</a>. No database.
    </footer>
  );
}

export function Page({ children, here }: { children: React.ReactNode; here?: "proof" | "build" | "name" }) {
  return (
    <div className="mx-auto w-full max-w-6xl overflow-x-clip px-4 pb-16 sm:px-6">
      <SiteHeader here={here} />
      {children}
      <SiteFooter />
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
