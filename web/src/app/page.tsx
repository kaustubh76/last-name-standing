import { Suspense } from "react";
import { connection } from "next/server";
import { Arena } from "@/components/Arena";
import { getSnapshot } from "@/lib/snapshot";

export default function Page() {
  return (
    <Suspense fallback={<Shell />}>
      <Live />
    </Suspense>
  );
}

async function Live() {
  await connection();
  try {
    const snap = await getSnapshot();
    return <Arena initial={snap} />;
  } catch (e) {
    return <Shell error={(e as Error).message} />;
  }
}

function Shell({ error }: { error?: string }) {
  return (
    <div className="mx-auto w-full max-w-7xl px-6 py-24">
      <div className="font-mono text-sm tracking-[0.3em] text-ink">LAST NAME STANDING</div>
      <h1 className="mt-6 text-4xl font-semibold tracking-tight">
        Lose the round, <span className="text-dead/90">lose the name.</span>
      </h1>
      <p className="mt-4 text-muted">{error ? `Chain read failed: ${error}. Retrying on reload.` : "Reading the league from Sepolia…"}</p>
    </div>
  );
}
