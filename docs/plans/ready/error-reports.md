# Error reports

## Goal

Wherever something fails, nntp2 says exactly what failed and why, gives the
user a way to put it right, and offers an explanation that opens on request,
so that they can understand why it happened. This holds in the app and at the
command line, for a failure that nntp2 expected and for one it did not, and
when the app's own server has stopped.

## Design

### What is wrong today

1. A failure is one sentence. `handle` in `app/api.ts` sends
   `{ "error": "<message>" }`, and `ErrorText` shows it. Some sentences say
   what to do, as rule 2 under "Messages" in the
   [commands skill](../../../.claude/skills/commands/SKILL.md) asks, and many
   do not: "two options are the same" names the fault and stops.
2. Nothing explains. Someone who reads "the host sends readers on to another
   address, which is not followed" cannot find out why nntp2 does not follow.
3. A fix is words, so the user has to find the control that the words mean.
   The exceptions are `help` in `Operations` and the links that rule 24 of
   "The front end" in the [app skill](../../../.claude/skills/app/SKILL.md)
   asks for.
4. A failure that nntp2 did not expect is shown like one that it did. "bad
   content id" reads as if the user did something wrong, and gives them
   nothing to do.
5. When the server has stopped, `call` in `app/web/api.ts` does not catch what
   `fetch` throws, and the page shows the browser's own words, "Failed to
   fetch".

### A report

A failure is told as a report, which has four parts. `src/report.ts` defines
it, with no imports from Node, so that the front end uses the same type.

```ts
export interface Report {
  /** What failed and exactly why, in one or two sentences, with the names and values that say which. */
  readonly message: string;
  /** What the user can do about it, as a sentence. */
  readonly fix: string | undefined;
  /** Controls that do the fix, or lead to where it is done. */
  readonly acts: readonly Act[];
  /** Why this can happen at all: a paragraph or two for someone who does not know how nntp2 works. */
  readonly why: string | undefined;
  /** For a fault in nntp2 only: what to send with a report of it. */
  readonly detail?: string;
}

export type Act =
  | { readonly kind: "link"; readonly text: string; readonly href: string }
  | { readonly kind: "command"; readonly text: string; readonly command: string }
  | { readonly kind: "again"; readonly text: string };
```

1. `message` is about this failure. `why` is about the rule or the machinery
   behind it, and reads the same each time the same thing fails. For "two
   options are the same", the message names the option that is there twice,
   the fix is "Change or remove one of them.", and the why says that a vote
   counts by the words of an option, so two that are the same could not be
   told apart.
2. A `link` leads to a page of the app, such as `TEST_PLACE` or
   `testConnection`, or to a page of a host that `safeUrl` accepts. A
   `command` is a line for the terminal, shown with a button that copies it,
   and made with `startCommand` and `shellHere` as rule 2 of "The front end" in the app skill
   says. `again` does once more what failed. The front end decides what that
   is: the server only says that trying again can help.
3. `fix` is undefined only when nothing can be done, and then the message says
   so. `why` is undefined only when the message leaves nothing to explain.
   Both are written out as `NOTHING_TO_DO` and `SAYS_IT_ALL`, so that a
   reader of the code sees that someone decided, and a search finds each.

### Where a report is written

1. `Refused` in `src/verbs/verb.ts`, and so `WrongInput` and `NotFound`, takes
   the rest of the report as its second argument:
   `new Refused(message, { fix, why, acts })`. `fix` and `why` have no
   default, so the type checker finds every place that has not said. The same
   holds for `ConnectError`, `CopyError`, `ImageError`, `NotServed`,
   `CannotChange` and `UsageError`: each extends one class, `Reported`, in
   `src/report.ts`, which `Refused` extends too.
2. An explanation that several failures share is one constant in
   `src/why.ts`, such as `WHY.publishedIsPublic` or `WHY.signedByTheKey`. A
   throw names it. One that only a single failure needs is written beside it.
   About 290 places refuse today, and far fewer reasons stand behind them.
3. `advised` in `src/connect/host.ts` stays, and gives its advice as `fix`
   in place of adding it to the sentence.
4. Any other `Error` is a fault in nntp2: code that throws a plain `Error`
   says that this should not happen. `reportOf(e: unknown): Report` in
   `src/report.ts` gives for it the message "nntp2 went wrong: <message>",
   the fix "Try again. If it happens again, report it, with the details
   below.", an `again`, the link of "Reporting a fault" below, and in `detail`
   the message and the stack of the error and of each `cause`. Its why says
   that nntp2 did not expect this, so it cannot say more.
5. Some of the 213 plain errors can be reached by a user who did nothing
   wrong with the code, such as `${dir} is on no branch`. Each of those
   becomes a `Refused` with a report. What is left as `Error` is what only a
   fault can reach.
6. A `Check` in `src/views.ts` has `detail` and `fix` already. It gets `why`
   and `acts`, so that a test of a place or a connection explains itself like
   any other failure.
7. A warning that stops nothing, such as a delete of an older copy that
   failed, is a report too, with the same parts.

### What never goes in a report

1. No secret and nothing a host said unchecked: rule 3 of "Security" in the app skill
   holds for every part, and `detail` most of all, because the user is asked
   to send it to someone. `reportOf` passes `detail` through the function
   that takes secrets out of what a host says.
2. No text of a private item. `detail` leaves out the message of an error
   that was thrown while a private item was read, which is what
   [opened-text-in-errors](../../issues/open/opened-text-in-errors.md) is
   about. Fix that issue in this work.
3. No address of the user's disk in a why: it is the same text each time.
4. Nothing in `detail` that says who the user is, because an issue on GitHub
   is public. `reportOf` puts `<home>` for the user's home directory,
   `<place>` for the address of a place, the user's or a connection's, and
   `<key>` for a public key. What is left is the version of nntp2, of Node
   and of the system, the messages, and the stacks with paths inside the
   code.

### Reporting a fault

1. The report of a fault has a link, "Report this on GitHub". It opens a new
   issue of the project, at `issues/new` with `title` and `body` in the
   address. The title is the message, and the body is `detail` under a line
   that asks what the user was doing. The user reads it there and sends it
   themselves. nntp2 sends nothing, here or anywhere.
2. The address of the project is one constant in `src/report.ts`. The body
   is cut to 6,000 characters, so that the address stays one a browser and
   GitHub take, and it says when it was cut. The button that copies gives all
   of it.
3. The button that copies is for someone with no account on GitHub, or who
   would send the details another way. The report names no email address.
4. A fault that someone could use against a user does not belong in a public
   issue. `SECURITY.md` at the top of the repository says to report one
   through "Report a vulnerability" on the project's Security page, which
   only the maintainers read. It works once "Private vulnerability
   reporting" is turned on in the settings of the repository, which the
   owner does by hand. The words under the link in the report say the same
   in one sentence, with a link to that page.
5. Reporting through nntp2 itself, as a private message to the project, is
   [report-over-nntp2](../todo/report-over-nntp2.md), and is not built here.

### The API

An error is `{ "error": "<message>", "fix", "acts", "why", "detail" }`, with
the status codes as they are. `error` keeps its name, so a page that was
loaded before an update still shows the sentence. `call` in `app/web/api.ts`
throws an `ApiFailure`, an `Error` that holds the report, and every hook
passes it on as it passes the error on now.

### The app has stopped

1. When `fetch` itself fails, `call` throws an `ApiFailure` whose report is
   made in the front end: "The app has stopped: nothing answers at
   <origin>.", the fix "Start it again in a terminal, and this page carries
   on.", the command that starts it, and a why that says that the page is
   shown by a program on this computer, which stops when its terminal is
   closed or the computer restarts, and that nothing that was published or
   saved is lost.
2. The command is not known once the server is gone. The status that the
   page reads at the start gives it, as `startOn(port)` from `app/port.ts`
   makes it, with the directory of the checkout.
3. The report shows once for the page, above everything, and not in each
   place whose request failed. While it shows, the page asks the server for
   its status every few seconds, and takes the report away and reads again
   when it answers.
4. A server that answers with something that is no JSON, such as another
   program on the same port, gives "Something else answers at <origin>, not
   nntp2", with the same fix.

### Showing a report

1. `ErrorText` in `app/web/ui/` takes `error: unknown` in place of children,
   and shows the message, the fix under it, each act as an `Act`, and the why
   in a `<details>` whose summary is "Why this happened". `<details>` is what
   the browser has for this, as the
   [web-platform skill](../../../.claude/skills/web-platform/SKILL.md) asks,
   and it opens with the keyboard and is named to a screen reader with no
   code of ours.
2. Only the message and the fix are in the `role="alert"`, so that a screen
   reader says those and not two paragraphs. The details follow it in the
   page.
3. `detail` shows in a second `<details>`, "Details to report", with
   "Report this on GitHub" and a button that copies it.
4. A string still works as `error`, for a failure that the front end finds
   itself, but each of those becomes a report as well: a picture that is too
   large, a refused permission for alerts, a clipboard that cannot be
   written.
5. `Operations` shows a failure of a change the same way. Its `help` becomes
   an act, and is removed.
6. `Field` shows the message and the fix of a report under its control, and
   the why behind the same summary.
7. `lastError.ts` keeps its rule about which of two is shown, and passes
   reports.

### The command line

`src/cli.ts` prints the message as it does now, then the fix on its own line,
then each command, then the why after an empty line under "Why:". It wraps
them as it wraps other text. A fault prints its detail when `--verbose` is
given, and says so when it is not. Exit codes stay as the
[verbs skill](../../../.claude/skills/verbs/SKILL.md) gives them.

### Failures that are not told today

Some code drops a failure on purpose, such as `readTrees`, where a file that
fails is missing, and a fetch on a timer, which shows an error only when the
user asked. Those rules stay. This work changes how a failure is told, and
not which ones are.

### What this does not do

1. It does not translate. [localization](../todo/localization.md) asks
   whether the API sends a code and values. `WHY` is a step towards that, and
   the messages stay sentences made in `src/`.
2. It keeps no log of failures. [session-log](../todo/session-log.md) is
   that.

## Steps

Each of 1 to 5 can be a pull request of its own. Until step 6, `fix` and
`why` may be left out, so that every step passes the checks.

1. Add `src/report.ts` with `Report`, `Act`, `Reported`, `reportOf`,
   `NOTHING_TO_DO` and `SAYS_IT_ALL`, and `src/why.ts`. Make `Refused` and
   the other classes extend `Reported`. Send the report from `handle` in
   `app/api.ts`, and print it in `src/cli.ts`.
2. Make `call` throw `ApiFailure`. Change `ErrorText`, `Field` and
   `Operations` to show a report, and each of the 42 files that use
   `ErrorText` to pass the error and not its message.
3. Build "The app has stopped": the command in the status, the report in
   `call`, the one place that shows it, and the reading again.
4. Build the report of a fault, with `detail`, what is taken out of it, the
   link that opens an issue and the button that copies. Add `SECURITY.md`,
   and fix `opened-text-in-errors`.
5. Write the report of every failure, one part of the code at a time:
   `src/verbs/`, `src/own/`, `src/connect/` and `src/hosts/`,
   `src/connections.ts` and `src/copies.ts`, `src/fetchfile.ts`,
   `src/image.ts`, `src/cli.ts`, `src/views.ts` for the checks, then `app/`.
   In each, turn a plain `Error` that a user can reach into a `Refused`.
   Find them with `grep -rnE 'throw |refuse\(|advised\(' src app`.
6. Take away the defaults of `fix` and `why`, and fix what the type checker
   then finds.

## Tests

1. `test/report.test.ts`: `reportOf` gives the parts of a `Reported` as they
   were written. For a plain `Error` it gives the fault report, with the
   causes in `detail`. A secret, the message of an error from a private
   item, the home directory, the address of a place and a public key are not
   in `detail`. The link opens `issues/new` of the project with the message
   as the title, and a `detail` that is too long is cut in the link, says so,
   and is whole on the button that copies.
2. One test reads every `Reported` that the tests of `src/` throw, through a
   hook in the test setup, and fails on a message that ends with no full
   stop, on a fix that only repeats the message, and on a why that holds a
   path or a public key.
3. The API: a refused request answers with all the parts, and a fault with
   500 and `detail`.
4. `ErrorText`: the message and the fix are in the alert, the why is not
   shown until "Why this happened" is opened, a link and a command show as
   controls, the command is copied, and `again` calls what it was given. axe
   passes with it open and closed.
5. `call`: a `fetch` that rejects gives the report of a stopped app with the
   command from the status, and an answer that is no JSON gives the other
   one. The page shows it once, and takes it away when the status answers
   again.
6. The command line: a refused command prints the message, the fix and the
   why to stderr, and a fault prints `detail` only with `--verbose`.
7. The walkthrough stops the app of one user, sees the report, starts it
   with the command that is shown, and sees the page carry on.

## Docs and skills

1. README: a short section, "When something fails", on the three parts, on
   what a fault is and on how to report one. `SECURITY.md` is new.
2. [commands](../../../.claude/skills/commands/SKILL.md), "Messages": a
   failure is a `Refused` with a message, a fix and a why, and a plain
   `Error` means a fault. How to write each part, with one good example.
3. [app](../../../.claude/skills/app/SKILL.md): the shape of an error in the
   API, the stopped app, and rule 24, whose links become acts.
4. [front-end](../../../.claude/skills/front-end/SKILL.md) and
   [accessibility](../../../.claude/skills/accessibility/SKILL.md):
   `ErrorText` takes the error, and what is in the alert.
5. [ui](../../../.claude/skills/ui/SKILL.md): how a report looks.
6. [verbs](../../../.claude/skills/verbs/SKILL.md): what a verb refuses now
   comes with a fix and a why.

## Done when

1. Stopping the app and pressing anything in its page shows "The app has
   stopped", with a command that starts it, and the page carries on when it
   runs.
2. Every failure in the app shows what to do, and opens "Why this happened".
3. `new Refused("x")` with no second argument does not pass
   `npm run check`.
4. `npm run check` passes.
