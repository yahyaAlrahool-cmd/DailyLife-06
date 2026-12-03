import { Suspense, lazy } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { SimplePendingFallback } from "@/components/simple/SimplePendingFallback";

const GrammarPathPage = lazy(() =>
  import("@/components/simple/GrammarPathPage").then((m) => ({
    default: m.GrammarPathPage,
  })),
);

export const Route = createFileRoute("/_authenticated/grammar/path")({
  head: () => ({
    meta: [{ title: "Grammar path — Daily Hour" }],
  }),
  component: () => (
    <Suspense fallback={<SimplePendingFallback />}>
      <GrammarPathPage />
    </Suspense>
  ),
});
