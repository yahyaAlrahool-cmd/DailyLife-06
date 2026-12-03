import { Suspense, lazy } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { SimplePendingFallback } from "@/components/simple/SimplePendingFallback";

const GrammarLabPage = lazy(() =>
  import("@/components/simple/GrammarLabPage").then((m) => ({
    default: m.GrammarLabPage,
  })),
);

export const Route = createFileRoute("/_authenticated/grammar/")({
  head: () => ({
    meta: [{ title: "Grammar Lab — Daily Hour" }],
  }),
  component: () => (
    <Suspense fallback={<SimplePendingFallback />}>
      <GrammarLabPage />
    </Suspense>
  ),
});
