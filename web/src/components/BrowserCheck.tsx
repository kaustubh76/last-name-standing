"use client";
import { useState } from "react";
import { checkFromBrowser } from "@/lib/browser";
import type { NameCheck } from "@/lib/types";

/** "Don't trust our server": the visitor's own browser asks the Universal Resolver. */
export function BrowserCheck({ name }: { name: string }) {
  const [r, setR] = useState<(NameCheck & { block: number }) | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button
        onClick={async () => {
          setBusy(true);
          try {
            setR(await checkFromBrowser(name));
          } finally {
            setBusy(false);
          }
        }}
        className="rounded-md border border-line px-2 py-1 text-[11px] text-muted hover:border-faint hover:text-ink"
      >
        {busy ? "asking the chain…" : "Check from my browser"}
      </button>
      {r && (
        <span className={`font-mono text-[11px] ${r.state === "alive" ? "text-alive" : r.state === "dead" ? "text-dead" : "text-sealed"}`}>
          {r.state === "alive" ? `● resolves → ${r.addr}` : r.state === "dead" ? "✝ ResolverNotFound" : `? ${r.error}`} · your browser, block{" "}
          {r.block.toLocaleString()}
        </span>
      )}
    </span>
  );
}
