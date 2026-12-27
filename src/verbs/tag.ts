/** Tags: the topics that posts and replies are under. See "Tags" in docs/format.md. */
import { tagsOf } from "../feed.ts";
import type { Tags } from "../views.ts";
import { feedOf } from "./feed.ts";
import { nothing } from "./input.ts";
import { defineVerb } from "./verb.ts";

/** The tags in the feed, with how many threads, photos, offers, events and people each has. No network. */
export const tagList = defineVerb<void, Tags>({
  thing: "tag",
  action: "list",
  changes: false,
  input: nothing,
  async run(paths) {
    return { tags: tagsOf(await feedOf(paths)) };
  },
});
