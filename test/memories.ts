/** The private memory in `test/formats/`, as the JSON that it opens to. */
export const MEMORY = {
  preferences: { look: "dark", "dark-theme": "night" },
  stopped: ["a".repeat(64)],
  fetched: { ["b".repeat(64)]: { last: "2026-12-14T09:08:00.000Z", before: "2026-12-13T09:08:00.000Z" } },
  "a part that no app knows": { kept: true },
} as const;
