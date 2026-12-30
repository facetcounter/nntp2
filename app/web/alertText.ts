/**
 * What an alert says about what arrived, and the page that pressing it opens.
 * Others may see the screen, so it names a person and a kind, and never holds
 * a word of the thing or the title of a group or an event.
 */
import { personName } from "../../src/privacy.ts";
import type { Arrived } from "./arrived.ts";
import { itemPage, PAGES } from "./usePage.ts";

export interface AlertText {
  readonly text: string;
  /** The address to open, which is the part after the `#`. */
  readonly page: string;
}

const counted = (n: number, one: string, more: string) => `${n.toLocaleString()} ${n === 1 ? one : more}`;

/** Undefined when nothing arrived. */
export function alertText({ messages, replies, invitations }: Arrived): AlertText | undefined {
  const [message] = messages;
  const [reply] = replies;
  const [invitation] = invitations;
  const page = message !== undefined ? PAGES.messages : reply !== undefined ? itemPage(reply.ref) : PAGES.events;

  if (messages.length + replies.length + invitations.length <= 1) {
    if (message !== undefined) return { text: `Message from ${personName(message.from)}`, page };
    if (reply !== undefined) return { text: `${personName(reply.from)} replied to you`, page };
    if (invitation !== undefined) return { text: `${personName(invitation.from)} invited you to an event`, page };
    return undefined;
  }

  // Only the first of them says "new", as in "2 new messages and 1 reply".
  const parts = [
    { n: messages.length, one: "message", more: "messages" },
    { n: replies.length, one: "reply", more: "replies" },
    { n: invitations.length, one: "invitation", more: "invitations" },
  ]
    .filter(({ n }) => n > 0)
    .map(({ n, one, more }, i) => (i === 0 ? counted(n, `new ${one}`, `new ${more}`) : counted(n, one, more)));
  return { text: new Intl.ListFormat("en").format(parts), page };
}
