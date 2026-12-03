import { createFileRoute } from "@tanstack/react-router";
import { NotesPage } from "@/components/notes/NotesPage";
import { notesFeedOptions } from "@/services/notesFeed";
import { LoadingRecords, RecordsError, MissingRecords } from "@/components/data/QueryStates";

export const Route = createFileRoute("/_authenticated/notes")({
  loader: async ({ context }) => {
    await context.queryClient.ensureQueryData(notesFeedOptions(context.user.id));
  },
  pendingComponent: LoadingRecords,
  errorComponent: RecordsError,
  notFoundComponent: MissingRecords,
  head: () => ({
    meta: [
      { title: "Notes — Daily Hour" },
      { name: "description", content: "Notes in Daily Hour, your daily English practice." },
      { property: "og:title", content: "Notes — Daily Hour" },
      { property: "og:description", content: "Notes in Daily Hour." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: NotesPage,
});
