/** Tags: the topics that posts, replies and messages are under. See "Tags" in docs/format.md. */
import { tagsOf } from "../feed.ts";
import type { Tags } from "../views.ts";
import { feedAndGroups } from "./feed.ts";
import { nothing } from "./input.ts";
import { defineVerb } from "./verb.ts";

/** The tags in the feed and the groups, with how many threads, photos, offers, events, messages and people each has. No network. */
export const tagList = defineVerb<void, Tags>({
  thing: "tag",
  action: "list",
  changes: false,
  input: nothing,
  async run(paths) {
    const { feed, groups } = await feedAndGroups(paths);
    return { tags: tagsOf(feed, groups) };
  },
});
