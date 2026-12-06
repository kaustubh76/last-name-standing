"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

/** Check any ENS name (league or not) through the Universal Resolver. */
export function NameSearch({ placeholder = "vol.s1.lastname.eth" }: { placeholder?: string }) {
  const [v, setV] = useState("");
  const router = useRouter();
  return (
    <form
      className="flex gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        const n = v.trim().toLowerCase();
        if (n.includes(".")) router.push(`/name/${n}`);
      }}
    >
      <input
        value={v}
        onChange={(e) => setV(e.target.value)}
        placeholder={placeholder}
        className="w-full rounded-lg border border-line bg-bg px-3 py-2 font-mono text-sm text-ink outline-none focus:border-faint"
        aria-label="ENS name to check"
      />
      <button className="shrink-0 rounded-lg bg-ink px-3 py-2 text-sm font-semibold text-bg hover:brightness-90">Check →</button>
    </form>
  );
}
