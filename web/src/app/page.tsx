import { Suspense } from "react";
import { connection } from "next/server";
import { Arena } from "@/components/Arena";
import { Landing } from "@/components/Landing";
import { SiteHeader } from "@/components/Site";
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

/** Painted instantly from the static shell, while the chain read streams in. */
function Shell({ error }: { error?: string }) {
  return (
    <div className="w-full">
      <SiteHeader wide />
      <div className="mx-auto w-full max-w-7xl overflow-x-clip px-4 pb-16 sm:px-6">
        <Landing pill={error ? "Chain read failed · reload to retry" : undefined} />
      </div>
    </div>
  );
}
