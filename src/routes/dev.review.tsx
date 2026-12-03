import { createFileRoute } from "@tanstack/react-router";
import { DevReviewPage } from "@/components/path/DevReviewPage";

export const Route = createFileRoute("/dev/review")({
  ssr: false,
  head: () => ({
    meta: [{ title: "Content Review (DEV) — Daily Hour" }],
  }),
  component: DevReviewPage,
});
