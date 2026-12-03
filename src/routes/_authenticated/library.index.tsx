import { Suspense, lazy } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { SimplePendingFallback } from "@/components/simple/SimplePendingFallback";

const LibraryPage = lazy(() =>
  import("@/components/simple/LibraryPage").then((m) => ({ default: m.LibraryPage })),
);

export const Route = createFileRoute("/_authenticated/library/")({
  head: () => ({
    meta: [{ title: "Library — Daily Hour" }],
  }),
  component: () => (
    <Suspense fallback={<SimplePendingFallback />}>
      <LibraryPage />
    </Suspense>
  ),
});
