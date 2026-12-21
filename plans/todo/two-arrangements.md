# Two arrangements

The app can show itself one thing at a time: one list, one thread or one
question on the screen, each with a way in and a way back. A narrow window
gets this by itself, and anyone can choose it under "Look". It is what a
phone shows, and it is also for someone who takes in less at once, reads
large text, or wants each step spelled out. The arrangement there is now,
with the connections beside the feed and the replies under each post, stays
as it is for a wide window.

## Decided

1. **One front end.** The app in a browser, in a window of its own
   ([desktop-app](desktop-app.md)) and on a phone
   ([without-node](without-node.md)) all draw the same components, hooks and
   styles. There is no second set of pages.
2. **Two arrangements.** "Side by side" is today's. "One at a time" is new.
3. **One arrangement serves two needs.** A phone and a person who wants less
   on the screen get the same one. So it is built for the stricter need:
   every control has words and not only a sign, each screen has one main
   action, "Back" is always in the same place, and everything that can be
   pressed is at least 44 CSS pixels high and wide. Someone at ease with the
   app loses a little density on a phone. That is the price of building it
   once.
4. **A choice, and not only a width.** Someone with a large screen can have
   one at a time, in one column in the middle. "Look" under "Preferences"
   gets "Arrangement", with "Match the window", which is the choice at
   first, and "One at a time". It is kept in this browser, as the theme is.
5. **A theme may change how the app is used, and not only its colours.** The
   arrangement is the first such thing. The user still sees it all under
   "Look".
6. **Words stay as they are.** Plainer words for the same audience are
   [localization](localization.md)'s work: a set of words is a translation.
7. **Larger text** is [text-size](text-size.md). Either can be built first.

## Design

### Where the difference is

1. `useArrangement`, beside `useTheme`, puts `data-arrangement` on the root
   element, as `useTheme` puts `data-theme` there. Styles ask that
   attribute. No rule asks the width of the window to lay a page out, and
   the three `@media (max-width: …)` blocks in `app/web/style.css` become
   rules under the attribute.
2. "Match the window" is one at a time under `47.5em`, the width at which
   the left column gives way today. The hook asks with `matchMedia`, in
   `em`, so that a browser zoomed to twice the size gets one at a time on a
   laptop, as it gets the narrow layout today.
3. A page never asks which arrangement is on. It is written with the
   patterns below, and only a pattern asks. A page that tests the
   arrangement itself is a fork that nobody planned.
4. A pattern keeps what is inside it in the same place in React's tree in
   both forms. Text that the user typed then stays when the window is made
   narrower or the choice changes. This is rule 10 under "State" in the
   [front-end skill](../../.claude/skills/front-end/SKILL.md), which a
   drill-down makes harder to keep.
5. Both arrangements have the same addresses. An address that opens a
   thread on a screen of its own opens the feed at that thread when things
   are side by side. A link then works in either, and making the window
   wider keeps the user's place.

### The patterns

Each is one component with two forms. The table under "Checked against
every page" says where each is needed.

1. **Shell.** Side by side: the top, the left column and the main column
   with its bar and tabs, as in `Ready` in `app/web/App.tsx`. One at a time:
   a bar at the top with "Back" and the name of the screen, the screen, and
   a bar at the foot with the places to go. Only those two bars stay in
   view. Today the top and the bar that fetches and publishes both do, and
   at a narrow width they take 17rem of the screen.
2. **List and one of them.** Side by side: the list and the open one are
   both in view, as the groups and a group are. One at a time: the list is a
   screen, and pressing a row opens that one on its own screen.
3. **More.** For facts that are not needed to read or to act: who
   acknowledged an item, who marked it as trustworthy, who can read it, a
   public key, when a copy was fetched. Side by side: in place, or folded
   under a `details`, as now. One at a time: a link, such as "More about
   this post", to a screen with them. It never holds a box to type in: that
   is "Steps". It never holds a warning: a warning shows where the action
   is, in both arrangements.
4. **Actions.** Side by side: every action is a small button in a row, as
   under an item. One at a time: the main action is one large button, and
   "More things to do" opens the rest as a list of buttons with words.
5. **Question.** A `dialog` opened with `showModal()` in both, as the
   [web-platform skill](../../.claude/skills/web-platform/SKILL.md) says. One
   at a time it fills the screen, its answers are as wide as the screen, and
   the answer that changes something is named for what it does, such as
   "Remove this post". This is styles, and a look at the words of each
   question. It needs no second component.
6. **Steps.** For a form with parts that not everyone fills in. Side by
   side: one form, with the lesser parts under "More options", as now. One
   at a time: one part on each screen, with "Next" and "Back", and at the
   end what will be sent. Every part stays in the page while another shows,
   so nothing typed is lost. Setting up already works this way.

### Checked against every page

| Where | Today | Pattern | One at a time |
|---|---|---|---|
| The top, the left column, the bar, the tabs | All in view | Shell | Two bars, and the screen |
| "Fetch", "Publish" and what is not published | A bar that stays in view, a popover with the list | Shell, Question | A line under the top bar that names what waits and opens a screen with the list and the buttons |
| What the app is doing, at the foot of the left column | Always in view | Shell | A line above the bar at the foot, there while something runs and after it ends |
| The branch, the version and "Update" | At the foot of the left column | Shell | On the profile's screen |
| Connections in the left column, and the feed | Pressing one or more shows their threads | List and one of them | A screen of people. One of them opens their screen, with "Their threads" |
| "⋯" beside a connection | A popover with their details | More, Actions | Their screen |
| The feed and a thread | Replies under the post, indented up to four levels | List and one of them | The feed has each thread's first post, how many replies and when the last was. Pressing it opens the thread |
| Under an item: reactions, "Reply", "Edit", "Remove", "Acknowledge", "Mark as trustworthy" | A row of small buttons | Actions | "Reply" large, reactions under it, the rest behind "More things to do" |
| Under an item: who acknowledged, trust marks, who can read it, "edited" | Lines under the text | More | "More about this post" |
| The emoji to add, and the picker | Six in the row, and a popover | none | The same, with larger targets |
| The box for a post | Above the feed, with "Add image" and "Private" in it | Steps | "Write a post" opens a screen. Images and who can read it are parts |
| A reply, an edit | A box in place | none | A box in place on the thread's screen |
| "Votes" | Every vote a card, with counts and who voted | List and one of them, More | A list of the questions with each outcome in words. One opens the card. Who voted for what is under "More" |
| "Start a vote" | A form, with "More" | Steps | The question, the options, who, when, the rest |
| "Messages" | Groups at the left, a group beside them | List and one of them | Already has an address for a group, and stacks under `37.5em` |
| "New message" | A form with a box for each connection | Steps | Who, then the message |
| The page of connections | A table, with the checks under a row | List and one of them, Actions | A list. One opens their screen with "Test" and the checks |
| "Add connection" | "Find", the profiles found, "More options" | Steps | Find, check their key, the options, add |
| The page of ghosts | One page for each connection | List and one of them | Already has an address for a ghost |
| The page of a tag | Threads, as the feed | as the feed | as the feed |
| The profile | Handle, bio and key, where you publish, "Move" | More, Steps | The profile, with the key and the addresses under "More", and "Move" as steps |
| Setting up | Steps | Steps | As now |
| "Preferences" | Three groups on one page | List and one of them | A list of the groups. One opens it |
| Every question before something that cannot be taken back | A `dialog` | Question | Fills the screen |

Two things fit no pattern. Replies inside a reply have no room to be
indented four times in large text, and choosing several connections at once
is done by pressing names in a column that is not there. Both are under
"Open questions".

### Addresses

`app/web/usePage.ts` has an address for each page, a connection, a ghost, a
group and a tag. These have none, and each needs one:

1. A thread, by the key of its first post without the version:
   `#/thread/<public key>/<contentid>`.
2. What "More" holds about one item.
3. One vote.
4. The list of what is not published.
5. The box for a new post, "Start a vote" and "New message", each as a
   place of its own.
6. One group of the preferences.

An address names a place and never asks for something to be done, as rule 9
under "State" in the front-end skill has it. "Back" is the browser's own
when the last screen was in the app, and otherwise a link to the screen
above this one, which each screen names.

## Open questions

1. **Getting about, one at a time.** A bar at the foot with "Posts",
   "Votes", "Messages", "People" and "You", each a word, or a first screen
   that is a list of the places. The bar is one press from anywhere and is
   what phones have taught people. The list leaves more room for large text.
2. **Replies to replies** on the screen of a thread: indented once and then
   flat, each with "In reply to brianKantor" above it, as the feed already
   does below 50 levels, or flat from the start.
3. **Several connections at once.** Whether one at a time keeps "the threads
   that any of these are part of", on a screen with a box for each person,
   or has only one person's threads.
4. **Which forms become steps.** The table says "Add connection", "Start a
   vote", "New message", moving and the box for a post. A post is the one in
   doubt: most have no image and are for everyone, and two screens for a
   line of text is too many.
5. **The names** of the two arrangements under "Look".
6. **How much of the walkthrough runs twice.** Every scenario in both
   arrangements doubles its time and its upkeep. The other end is the
   scenarios of `--smoke` in both, and the rest side by side only.
7. **Photos.** [photo-feed](../ready/photo-feed.md) adds a tab. If it is
   built first, it is one more row in the table. If this is, it is built
   with the patterns.

## Steps

Each can be a pull request of its own. Until the last, only the choice turns
one at a time on, and "Match the window" keeps today's styles, so that a
narrow window never gets an arrangement that is half built.

1. `useArrangement`, the attribute, the choice under "Look", and the three
   `@media` blocks moved under the attribute.
2. The addresses, each opening the right place side by side.
3. "Shell".
4. "List and one of them": messages first, which has the address and the
   least to move, then connections, the feed and a thread, votes and
   preferences.
5. "More" and "Actions", on an item and on a connection.
6. "Question": the styles, and the words of each answer.
7. "Steps".
8. "Match the window" turns one at a time on under `47.5em`.

## Tests

1. Each pattern, in both forms: what shows, the roles and labels, and where
   the focus goes on the way in and on the way back.
2. Text typed in each box is still there after the arrangement changes, and
   after a look at another screen.
3. Every address opens its place in both arrangements, and "Back" from it
   leads to the screen above.
4. `chooseArrangement`, as `chooseTheme`: the choice, the width, and a kept
   value that a later version does not know.
5. `show` in `app/web/testing.tsx` takes the arrangement, and every scene in
   `app/web/accessibility.test.tsx` runs in both.
6. jsdom has no layout, so the size of what can be pressed is measured in
   the walkthrough's browser, at a phone's width and at twice the text size.
7. A page that reads the arrangement outside a pattern fails a lint rule.

## Docs and skills

1. README: "The local app" says what each arrangement shows, and "Look"
   under "Preferences" has the choice.
2. The front-end skill: the patterns, the rule that only a pattern asks, the
   rule that both forms keep their children in place, and no `@media` width
   for layout.
3. The accessibility skill: the size of a target, words on every control,
   and focus on a change of screen.
4. The app skill, for the addresses.
5. `docs/walkthrough.md`, for whatever is decided under open question 6.

## Done when

At 390 pixels wide, and at 1440 with "One at a time" chosen, every scenario
that the walkthrough runs there can be done without scrolling sideways, each
screen has one main action, and a post typed before the window was made
narrower is still there after. `npm run check` passes.
