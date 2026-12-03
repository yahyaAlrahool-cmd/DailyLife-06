import { Suspense, lazy } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { LoadingRecords, MissingRecords, RecordsError } from "@/components/data/QueryStates";
import { UnitPlayerSkeleton } from "@/components/path/PathSkeletons";
import { isLearningPathEnabled, learningPathQueryOptions } from "@/services/learningPath";

const StagePlayer = lazy(() =>
  import("@/components/path/StagePlayer").then((m) => ({ default: m.StagePlayer })),
);

export const Route = createFileRoute("/_authenticated/path/unit/$unitId")({
  loader: async ({ context }) => {
    if (isLearningPathEnabled()) {
      await context.queryClient.ensureQueryData(learningPathQueryOptions());
    }
  },
  pendingComponent: LoadingRecords,
  errorComponent: RecordsError,
  notFoundComponent: MissingRecords,
  head: () => ({
    meta: [{ title: "Stage Unit — Daily Hour" }],
  }),
  component: UnitPlayerPage,
});

function UnitPlayerPage() {
  const { unitId } = Route.useParams();
  if (!isLearningPathEnabled()) {
    return (
      <section className="surface-card space-y-3 p-6">
        <h1 className="text-xl font-semibold">Learning Path preview is disabled</h1>
        <Link to="/today" className="btn btn-secondary min-h-10 px-4 text-sm">
          Back to Today
        </Link>
      </section>
    );
  }
  return (
    <Suspense fallback={<UnitPlayerSkeleton />}>
      <StagePlayer unitId={unitId} />
    </Suspense>
  );
}
