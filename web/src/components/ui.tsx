"use client";
import { useState } from "react";
import { links, PARENT, toneOf } from "@/lib/config";
import { segments } from "@/lib/ens";
import type { NameCheck } from "@/lib/types";

export const short = (a?: string, n = 4) => (a ? `${a.slice(0, 2 + n)}…${a.slice(-n)}` : "");

export function fmtDur(s: number): string {
  if (s < 0) s = 0;
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = Math.floor(s % 60);
  if (h > 0) return `${h}h ${String(m).padStart(2, "0")}m`;
  return `${m}:${String(sec).padStart(2, "0")}`;
}

export function ago(s: number): string {
  if (s < 60) return `${Math.max(0, Math.floor(s))}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

export const clock = (t: number) =>
  new Date(t * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });
export const hm = (t: number) => new Date(t * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });

export function Tx({ hash, children, className = "" }: { hash?: string; children?: React.ReactNode; className?: string }) {
  if (!hash) return null;
  return (
    <a href={links.tx(hash)} target="_blank" rel="noreferrer" className={`font-mono text-muted hover:text-ink underline decoration-line ${className}`} title={hash}>
      {children ?? `${hash.slice(0, 8)}…`} ↗
    </a>
  );
}

export function Addr({ a, label }: { a?: string; label?: string }) {
  if (!a) return null;
  return (
    <a href={links.addr(a)} target="_blank" rel="noreferrer" className="font-mono text-muted hover:text-ink underline decoration-line" title={a}>
      {label ?? short(a)}
    </a>
  );
}

/** A name rendered by level: fan · agent · season · parent. */
export function NameText({ name, className = "", dead = false }: { name: string; className?: string; dead?: boolean }) {
  const segs = segments(name, PARENT);
  const n = segs.length;
  return (
    <span className={`font-mono ${dead ? "text-faint struck" : ""} ${className}`}>
      {segs.map((s, i) => {
        const level = n - 1 - i; // 0 parent, 1 season, 2 agent, 3 fan
        const color = dead ? undefined : level === 2 ? toneOf(s) : level === 3 ? "#ededed" : level === 1 ? "#a1a1aa" : "#71717a";
        return (
          <span key={i}>
            <span style={{ color }}>{s}</span>
            {i < n - 1 && <span className="text-faint">.</span>}
          </span>
        );
      })}
    </span>
  );
}

/** Alive/dead/unknown is never colour alone: a glyph and a word come with it. */
export function StateBadge({ check, beat, compact = false }: { check: NameCheck; beat?: string | number; compact?: boolean }) {
  const s = check.state;
  if (s === "alive")
    return (
      <span className="inline-flex items-center gap-1.5 text-alive" title={`resolves to ${check.addr} (Universal Resolver)`}>
        <span key={beat} className="pulse inline-block size-2 rounded-full bg-alive" />
        {!compact && <span className="text-xs">resolves</span>}
      </span>
    );
  if (s === "dead")
    return (
      <span className="inline-flex items-center gap-1 text-dead/90" title="Universal Resolver: ResolverNotFound">
        <span aria-hidden>✝</span>
        {!compact && <span className="text-xs">dead</span>}
      </span>
    );
  if (s === "unknown")
    return (
      <span className="inline-flex items-center gap-1 text-sealed" title={check.error}>
        ?{!compact && <span className="text-xs">unknown</span>}
      </span>
    );
  return <span className="text-xs text-faint">not checked</span>;
}

export function Chip({ children, tone = "line", title }: { children: React.ReactNode; tone?: "line" | "alive" | "dead" | "sealed" | "oracle"; title?: string }) {
  const c = {
    line: "border-line text-muted",
    alive: "border-alive/40 text-alive bg-alive/5",
    dead: "border-dead/40 text-dead bg-dead/5",
    sealed: "border-sealed/40 text-sealed bg-sealed/5",
    oracle: "border-oracle/40 text-oracle bg-oracle/5",
  }[tone];
  return (
    <span title={title} className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-mono whitespace-nowrap ${c}`}>
      {children}
    </span>
  );
}

export function Copy({ text, label = "copy" }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        navigator.clipboard?.writeText(text);
        setDone(true);
        setTimeout(() => setDone(false), 1200);
      }}
      className="rounded border border-line px-1.5 py-0.5 text-[11px] text-muted hover:text-ink hover:border-faint"
    >
      {done ? "copied ✓" : label}
    </button>
  );
}

export function Panel({ title, right, children, className = "" }: { title?: React.ReactNode; right?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={`min-w-0 rounded-2xl border border-white/[0.07] bg-panel/60 shadow-[inset_0_1px_0_#ffffff0a,0_20px_50px_-30px_#000] backdrop-blur-xl ${className}`}>
      {(title || right) && (
        <header className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-white/[0.06] px-4 py-2.5">
          <h2 className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted">{title}</h2>
          <div className="min-w-0 text-xs text-muted">{right}</div>
        </header>
      )}
      <div className="p-4">{children}</div>
    </section>
  );
}

export function VerifyLinks({ name }: { name: string }) {
  return (
    <span className="inline-flex flex-wrap gap-x-2 gap-y-1 text-[11px]">
      <a className="text-muted hover:text-ink underline decoration-line" href={links.ensApp(name)} target="_blank" rel="noreferrer">ENS app ↗</a>
      <a className="text-muted hover:text-ink underline decoration-line" href={links.explorer(name)} target="_blank" rel="noreferrer">Explorer ↗</a>
    </span>
  );
}

/** Live countdown to a unix time (client clock is fine here: it's informational). */
export function Countdown({ to, done = "now" }: { to: number; done?: string }) {
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));
  useEffectOnce(() => {
    const i = setInterval(() => setNow(Math.floor(Date.now() / 1000)), 1000);
    return () => clearInterval(i);
  });
  const left = to - now;
  if (left <= 0) return <span>{done}</span>;
  const h = Math.floor(left / 3600);
  const m = Math.floor((left % 3600) / 60);
  const s = left % 60;
  return <span className="font-mono">{h > 0 ? `${h}h ${String(m).padStart(2, "0")}m ${String(s).padStart(2, "0")}s` : `${m}m ${String(s).padStart(2, "0")}s`}</span>;
}

import { useEffect } from "react";
function useEffectOnce(f: () => void | (() => void)) {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(f, []);
}
