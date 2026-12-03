import { Suspense, lazy } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { RecordsError, MissingRecords } from "@/components/data/QueryStates";
import { SimplePendingFallback } from "@/components/simple/SimplePendingFallback";

const SimpleProgressPage = lazy(() =>
  import("@/components/simple/ProgressPage").then((m) => ({ default: m.ProgressPage })),
);

export const Route = createFileRoute("/_authenticated/progress")({
  errorComponent: RecordsError,
  notFoundComponent: MissingRecords,
  head: () => ({
    meta: [
      { title: "Progress — Daily Hour" },
      { name: "description", content: "Progress in Daily Hour, your daily English practice." },
      { property: "og:title", content: "Progress — Daily Hour" },
      { property: "og:description", content: "Progress in Daily Hour." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ProgressRoute,
});

function ProgressRoute() {
  return (
    <Suspense fallback={<SimplePendingFallback />}>
      <SimpleProgressPage />
    </Suspense>
  );
}
