import { createFileRoute } from "@tanstack/react-router";
import { actionJson, actionOptions, actionsJsonBody } from "@actions";

export const Route = createFileRoute("/actions.json")({
  server: {
    handlers: {
      OPTIONS: async () => actionOptions(),
      GET: async () => actionJson(actionsJsonBody()),
    },
  },
});
