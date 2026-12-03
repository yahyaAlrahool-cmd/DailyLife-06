import { createFileRoute } from "@tanstack/react-router";
import { PhrasesRecords } from "@/components/data/LearningRecords";
import { phrasesOptions } from "@/services/queries";
import { LoadingRecords, RecordsError, MissingRecords } from "@/components/data/QueryStates";

export const Route = createFileRoute("/_authenticated/phrases")({
  loader: async ({ context }) => {
    await context.queryClient.ensureQueryData(phrasesOptions(context.user.id));
  },
  pendingComponent: LoadingRecords,
  errorComponent: RecordsError,
  notFoundComponent: MissingRecords,
  head: () => ({
    meta: [
      { title: "Phrases — Daily Hour" },
      { name: "description", content: "Phrases in Daily Hour, your daily English practice." },
      { property: "og:title", content: "Phrases — Daily Hour" },
      { property: "og:description", content: "Phrases in Daily Hour." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: PhrasesRecords,
});
