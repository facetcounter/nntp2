/**
 * Runs the scenarios in docs/walkthrough.md, from 2 on, in a real browser, as you,
 * brianKantor and philLapsley, on a branch of their real content
 * repositories, then deletes the branch. Your handle has to be
 * facetcounter-test, the name the scenarios look for.
 *
 *     npm run walkthrough -- [--smoke] [--branch <name>] [--keep]
 *
 * `--smoke`, which is `npm run smoke`, stops after scenario 3. Those need only
 * brianKantor and philLapsley, so nothing is published as you.
 *
 * It starts the app with `scripts/sim.sh --branch`, and drives Chrome with no
 * window over its DevTools protocol. `--keep` leaves the branch and the
 * checkouts to look at. A failed run keeps them too. Set `CHROME`, or
 * `walkthrough.chrome` in `config/local.json`, if Chrome is not in its usual place.
 *
 * `await scenario(number, title)` starts each scenario, with the number and the title
 * of its heading in docs/walkthrough.md. Before anything else, the script
 * checks those calls against the headings. Each run writes a log, in
 * `walkthrough.log`, and prints its slowest scenarios at the end.
 */
import { type ChildProcess, spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { chromeSetting, root, walkthroughLogDir, walkthroughPort } from "../src/config.ts";
import { githubRepository } from "../src/githubaddress.ts";
import { IMAGES, SECRET, SVG, TAGGED } from "../test/images.ts";
import { bytesOf, noise } from "../test/pictures.ts";
import {
  type Call,
  headings,
  mismatches,
  newLogFile,
  RunLog,
  scenariosIn,
  summary,
  wrongName,
  writeLog,
} from "./walkthrough-log.ts";

/** How long to wait for anything, with a push or a fetch from GitHub in it. */
const TIMEOUT = 60_000;
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
/** A value as a JavaScript literal, to put in code that runs in the page. */
const js = (value: unknown) => JSON.stringify(value);

let failures = 0;
function check(what: string, passed: boolean): void {
  if (!passed) failures++;
  log.check(what, passed);
  console.log(`${passed ? "ok  " : "FAIL"} ${what}`);
}

/**
 * Runs in each page before its own code, and keeps every call it makes to the
 * API. The browser's own list is cleared by `fetchAll` and holds at most 250.
 */
const OBSERVER = `window.walkthroughCalls = [];
new PerformanceObserver((list) => {
  for (const e of list.getEntries()) {
    const url = new URL(e.name);
    if (url.origin !== location.origin || !url.pathname.startsWith("/api/")) continue;
    const route = url.pathname.split("/").slice(2, 4).join("/");
    window.walkthroughCalls.push({ route, seconds: e.duration / 1000 });
  }
}).observe({ type: "resource", buffered: true });`;

/** Where things are on the page, as code that finds them. */
// The feed hides the threads that its filter leaves out, and `innerText` has the text of a hidden one too.
const THREAD = "[data-testid=thread]:not(li[hidden], li[hidden] *)";
const TOP = `document.querySelector("${THREAD}")`;
const item = (text: string) =>
  `[...document.querySelectorAll("${THREAD}")].filter((l) => l.innerText.includes(${js(text)})).at(-1)`;
/** A box by its label, in `scope`. Not by `innerText`, which is empty while the "More options" around it is closed. */
const field = (label: string, scope = "document") =>
  `[...${scope}.querySelectorAll("input, textarea")].find((b) => (b.ariaLabel ?? b.labels?.[0]?.textContent ?? "").trim().startsWith(${js(label)}))`;
const COMPOSE = `document.querySelector("[data-testid=compose]")`;
const POST = field("Post", COMPOSE);
/** The box of the open reply, and of the open edit. */
/** A radio button or a checkbox by its whole label, in `scope`. */
const option = (label: string, scope = "document") =>
  `[...(${scope})?.querySelectorAll("label") ?? []].find((l) => l.innerText.trim() === ${js(label)})?.control`;
/** The day `days` from now at `clock`, as a box for a time has it. */
const inDays = (days: number, clock: string): string => {
  const at = new Date();
  at.setDate(at.getDate() + days);
  return `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, "0")}-${String(at.getDate()).padStart(2, "0")}T${clock}`;
};
const REPLY = field("Reply");
const EDIT = field("Text");
const formOf = (box: string) => `${box}.closest("form")`;
/** An image chosen for a post, and the box for its description. */
const CHOSEN = `document.querySelectorAll("[data-testid=chosen-image]")`;
const chosen = (n: number) => `${CHOSEN}[${n}]`;
const description = (n: number) => field("Description of the image", chosen(n));
const LINE = field("Connection");
const DIALOG = `document.querySelector("dialog[open]")`;
/** The page of photos, once it was opened, and the card of the photo with a caption. */
const PHOTOS = `document.querySelector("main.photos-page")`;
const photo = (caption: string) =>
  `[...${PHOTOS}.querySelectorAll("[data-testid=photo]")].find((c) => c.innerText.includes(${js(caption)}))`;
const OFFERS = `document.querySelector("main:has([data-testid=post-offer])")`;
const offer = (title: string) =>
  `[...${OFFERS}.querySelectorAll("[data-testid=offer]")].find((o) => o.innerText.includes(${js(title)}))`;
/** The page of events, once it was opened, and the card of the event with a title. */
const EVENTS = `document.querySelector("main:has([data-testid=post-event])")`;
const event = (title: string) =>
  `[...${EVENTS}.querySelectorAll("[data-testid=event]")].find((e) => e.innerText.includes(${js(title)}))`;
/** The page that is open, without the connections at the side. */
const PAGE = `document.querySelector("main:not([hidden])")`;
/** Over the tabs: how much is not published, and the list that the button there opens. */
const SUMMARY = `document.querySelector("[data-testid=publish-summary]").innerText`;
const UNPUBLISHED = `document.querySelector("[data-testid=unpublished]").textContent`;
/** The text of every thread. */
const FEED = `[...document.querySelectorAll("${THREAD}")].filter((l) => !l.parentElement.closest("${THREAD}")).map((l) => l.innerText).join()`;

/** The names under "Connections". */
const CONNECTED = `[...document.querySelectorAll("[data-testid=connection-row]")].map((r) => r.querySelector("button").innerText.trim())`;
/** When the last fetch was, beside "Fetch". */
const FETCHED = `document.querySelector("aside[aria-label=Connections] time")?.dateTime`;
/** Whether the box that writes a post has "Add image". */
const CAN_ADD_IMAGE = `[...${COMPOSE}.querySelectorAll("button")].some((b) => b.innerText.trim() === "Add image")`;
/** How many images the list of what is not published has as new. */
const NEW_IMAGES = `(${UNPUBLISHED}.match(/new an image/g) ?? []).length`;

/** The search box, at the top of every page. */
const SEARCH = field("Search");
/** Where someone publishes, as the app says. */
const LOCATION = `fetch("/api/identity/show").then((r) => r.json()).then((status) => status.location)`;

/** On the page of messages: a new message, the open group, the box there, and what each message says, in order. */
const NEW = `document.querySelector("[data-testid=new-message]")`;
const GROUP = `[...document.querySelectorAll("[data-testid=group]")].find((g) => g.checkVisibility())`;
/** The tabs, which are not there while one of the pages that the gear or the heading of the connections opens is. */
const TABS = ["Posts", "Votes", "Messages", "Photo feed", "Offers", "Events"];
/** The link that closes such a page, in the place of the tabs. Each is in a `nav` named after its page. */
const CLOSE = `[...document.querySelectorAll("nav[aria-label] a")].find((a) => a.innerText.startsWith("Close ") && a.checkVisibility())`;
/** The user's name at the top of the page: the first button there that opens something. */
const YOUR_NAME = `document.querySelector("header button[popovertarget]")`;
const WRITE = field("Message", GROUP);
const SAID = `[...(${GROUP})?.querySelectorAll("[data-testid=message] .markdown") ?? []].map((m) => m.innerText.replace("★", "").trim())`;
/** What is in the picker with every emoji. It is an element with a document of its own. */
const PICKER = `document.querySelector("emoji-picker")?.shadowRoot`;

interface Share {
  readonly line: string;
  readonly key: string;
  readonly location: string;
  readonly handle: string;
}

interface Reply {
  readonly id?: number;
  readonly method?: string;
  readonly params?: { exceptionDetails?: { text: string; exception?: { description?: string } } };
  readonly result?: unknown;
  readonly error?: { message: string };
}

/** One person's page. */
class Page {
  readonly name: string;
  readonly errors: string[] = [];
  /** Calls taken from the page that no scenario has yet. */
  private readonly gathered: Call[] = [];
  private readonly socket: WebSocket;
  private readonly waiting = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();
  private last = 0;

  private constructor(name: string, socket: WebSocket) {
    this.name = name;
    this.socket = socket;
    socket.onmessage = (event: MessageEvent) => {
      const m = JSON.parse(String(event.data)) as Reply;
      if (m.id !== undefined) {
        const w = this.waiting.get(m.id);
        this.waiting.delete(m.id);
        if (m.error !== undefined) w?.reject(new Error(m.error.message));
        else w?.resolve(m.result);
      } else if (m.method === "Runtime.exceptionThrown") {
        const d = m.params?.exceptionDetails;
        this.errors.push(d?.exception?.description ?? d?.text ?? "unknown error");
      }
    };
  }

  static async open(name: string, browser: string, url: string): Promise<Page> {
    const made = await fetch(`${browser}/json/new?about:blank`, { method: "PUT" });
    const { webSocketDebuggerUrl } = (await made.json()) as { webSocketDebuggerUrl: string };
    const socket = new WebSocket(webSocketDebuggerUrl);
    await new Promise<void>((resolve, reject) => {
      socket.onopen = () => resolve();
      socket.onerror = () => reject(new Error("could not reach Chrome"));
    });
    const page = new Page(name, socket);
    await page.send("Runtime.enable");
    await page.send("Page.enable");
    await page.send("Page.addScriptToEvaluateOnNewDocument", { source: OBSERVER });
    await page.send("Emulation.setDeviceMetricsOverride", {
      width: 820,
      height: 1300,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await page.send("Browser.grantPermissions", { permissions: ["clipboardReadWrite", "clipboardSanitizedWrite"] });
    await page.send("Page.navigate", { url });
    return page;
  }

  async go(url: string): Promise<void> {
    await this.gather();
    await this.send("Page.navigate", { url });
  }

  /** Takes the calls the page has kept, before it goes to another page or reloads, which would lose them. */
  async gather(): Promise<void> {
    const taken = await this.eval<{ route: string; seconds: number }[]>(
      "window.walkthroughCalls?.splice(0) ?? []",
    ).catch(() => []);
    this.gathered.push(...taken.map((c) => ({ who: this.name, ...c })));
  }

  /** The calls the page made since the last time. */
  async calls(): Promise<Call[]> {
    await this.gather();
    return this.gathered.splice(0);
  }

  private send(method: string, params: object = {}): Promise<unknown> {
    const id = ++this.last;
    return new Promise((resolve, reject) => {
      this.waiting.set(id, { resolve, reject });
      this.socket.send(JSON.stringify({ id, method, params }));
    });
  }

  async eval<T>(expression: string): Promise<T> {
    const r = (await this.send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true })) as {
      result: { value: T };
      exceptionDetails?: { exception?: { description?: string } };
    };
    if (r.exceptionDetails !== undefined) throw new Error(`${this.name}: ${r.exceptionDetails.exception?.description}`);
    return r.result.value;
  }

  /** Waits until `expression` is true in the page. */
  async until(expression: string, what: string): Promise<void> {
    const end = Date.now() + TIMEOUT;
    while (Date.now() < end) {
      if (await this.eval<boolean>(`!!(${expression})`).catch(() => false)) return;
      await sleep(80);
    }
    throw new Error(`${this.name}: waited for ${what}. The page says:\n${await this.text()}`);
  }

  text = () => this.eval<string>("document.body.innerText");
  feed = () => this.eval<string>(FEED);
  value = (element: string) => this.eval<string>(`${element}.value`);
  sees = (text: string) => this.until(`document.body.innerText.includes(${js(text)})`, js(text));
  feedHas = (text: string) => this.until(`${FEED}.includes(${js(text)})`, `${js(text)} in the feed`);

  /**
   * Presses the first button or link in `scope` that shows `label` or is called that, with the mouse. A tab can have a
   * mark after its name. The tabs are not there while the profile, the hosting, the connections or the settings are
   * open, so for a tab the link that closes such a page is pressed first.
   */
  async press(label: string, scope = "document"): Promise<void> {
    if (scope === "document" && TABS.includes(label)) {
      const close = await this.eval<string | null>(`${CLOSE}?.innerText ?? null`);
      if (close !== null) {
        await this.click(CLOSE, `the link ${js(close)}`);
        await this.until(`!${CLOSE}`, "the tabs again");
      }
    }
    const button = `[...((${scope})?.querySelectorAll("button, a") ?? [])].find((b) => [b.innerText.replace(/\\s*, new$/, "").trim(), b.ariaLabel].includes(${js(label)}) && !b.disabled && b.ariaDisabled !== "true" && b.checkVisibility())`;
    await this.click(button, `the button ${js(label)}`);
  }

  /** Adds a reaction that nobody gave yet to the item in `scope`, from what "React" opens. */
  async react(emoji: string, scope: string): Promise<void> {
    await this.press("React", scope);
    await this.press(`React with ${emoji}`, scope);
  }

  /** Puts an emoji in the box of the open group, from the picker under it. `words` is what to search for there. */
  async pickEmoji(emoji: string, words: string): Promise<void> {
    await this.press("Add an emoji to your message", GROUP);
    await this.type(`${PICKER}?.querySelector("input")`, words);
    await this.click(`${PICKER}?.getElementById(${js(`emo-${emoji}`)})`, `${emoji} in the picker`);
    await this.until(`${PICKER} === undefined && document.activeElement === ${WRITE}`, "the cursor in the box again");
  }

  /**
   * Presses an element, with the mouse. What is above it can grow between
   * looking where it is and pressing there, so a press that missed is made
   * again.
   */
  async click(button: string, what: string): Promise<void> {
    for (let tries = 0; tries < 5; tries++) {
      await this.until(button, what);
      const at = await this.eval<{ x: number; y: number }>(
        `(() => {
          const b = ${button};
          window.pressed = false;
          b.addEventListener("click", () => (window.pressed = true), { once: true, capture: true });
          b.scrollIntoView({ block: "center" });
          const r = b.getBoundingClientRect();
          return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
        })()`,
      );
      for (const type of ["mousePressed", "mouseReleased"]) {
        await this.send("Input.dispatchMouseEvent", { type, ...at, button: "left", clickCount: 1 });
      }
      await sleep(80);
      if (await this.eval<boolean>("window.pressed")) return;
    }
    throw new Error(`${this.name}: could not press ${what}`);
  }

  /** Drags an element down by `dy` pixels, with the mouse. */
  async drag(element: string, dy: number): Promise<void> {
    const { x, y } = await this.eval<{ x: number; y: number }>(
      `(() => {
        const e = ${element};
        e.scrollIntoView({ block: "center" });
        const r = e.getBoundingClientRect();
        return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
      })()`,
    );
    const mouse = (type: string, down: number, buttons: number) =>
      this.send("Input.dispatchMouseEvent", { type, x, y: y + down, button: "left", buttons, clickCount: 1 });
    await mouse("mousePressed", 0, 1);
    await mouse("mouseMoved", dy / 2, 1);
    await mouse("mouseMoved", dy, 1);
    await mouse("mouseReleased", dy, 0);
    await sleep(40);
  }

  /** Reloads the page, and waits until `expression` is true in the new one. */
  async reload(expression: string, what: string): Promise<void> {
    await this.gather();
    await this.eval("(() => { window.old = true; location.reload(); })()");
    await this.until(`!window.old && ${expression}`, what);
  }

  /** Replaces what is in a box by typing. */
  async type(element: string, text: string): Promise<void> {
    await this.until(element, "a box to type in");
    await this.eval(`(() => { const e = ${element}; e.focus(); e.select(); })()`);
    await this.send("Input.insertText", { text });
    await sleep(40);
  }

  /** Types at the cursor, one character at a time, as `[[` has to be typed. */
  async keys(text: string): Promise<void> {
    for (const character of text) await this.send("Input.insertText", { text: character });
    await sleep(40);
  }

  /** Presses a key that types nothing, such as Escape, where the focus is. */
  async key(key: "Enter" | "Escape"): Promise<void> {
    const code = { key, code: key, windowsVirtualKeyCode: key === "Enter" ? 13 : 27 };
    for (const type of ["rawKeyDown", "keyUp"]) await this.send("Input.dispatchKeyEvent", { type, ...code });
    await sleep(40);
  }

  /** Brings the page to the front. Chrome loads images only in a page that can be seen. */
  async look(): Promise<void> {
    await this.send("Page.bringToFront");
  }

  /** Chooses a file in the box that "Add image" opens. */
  async choose(file: string): Promise<void> {
    const before = await this.eval<number>(`${CHOSEN}.length`);
    const found = (await this.send("Runtime.evaluate", {
      expression: `${COMPOSE}.querySelector("input[type=file]")`,
    })) as {
      result: { objectId: string };
    };
    await this.send("DOM.setFileInputFiles", { files: [file], objectId: found.result.objectId });
    await this.until(`${CHOSEN}.length === ${before + 1}`, "the chosen file");
  }

  /** Chooses a file in the box for a new photo, on the page of photos, and waits for its frame. */
  async choosePhoto(file: string): Promise<void> {
    const found = (await this.send("Runtime.evaluate", {
      expression: `${PHOTOS}.querySelector("input[type=file]")`,
    })) as {
      result: { objectId: string };
    };
    await this.send("DOM.setFileInputFiles", { files: [file], objectId: found.result.objectId });
    await this.until(`${PHOTOS}.querySelector(".photo-frame canvas")`, "the frame of the photo");
  }

  /**
   * Waits until the page counts as many changes as there are on disk. It shows
   * what was just written before it reads that list again, and the app refuses
   * to publish anything that the list on the screen did not have.
   */
  caughtUp = () =>
    this.untilChanges(
      `parseInt(${SUMMARY}, 10) === state.changes.length`,
      "the page to count what is not published as the disk has it",
    );

  /** Waits until the profile, which is published by itself when it is signed, is out. */
  profileOut = () =>
    this.untilChanges(
      `!state.unpushedProfile && !state.changes.some((c) => c.path.endsWith("/profile.txt"))`,
      "the profile to be published by itself",
    );

  /** Waits until nothing is left to publish, for someone who publishes at once. */
  allOut = () => this.untilChanges("state.changes.length + state.unpushed === 0", "everything to be published");

  /** Waits until `expression` is true of `state`, which is what the app says is not published. */
  private async untilChanges(expression: string, what: string): Promise<void> {
    const end = Date.now() + TIMEOUT;
    while (Date.now() < end) {
      const done = await this.eval<boolean>(
        `(async () => {
          const state = await (await fetch("/api/repository/changes")).json();
          return ${expression};
        })()`,
      );
      if (done) return;
      await sleep(80);
    }
    throw new Error(`${this.name}: waited for ${what}. The page says:\n${await this.text()}`);
  }

  /** Chooses a time in a box for one. It has nothing to type text into, so the time is set as the page sets it. */
  async setTime(box: string, local: string): Promise<void> {
    await this.until(box, "a box for a time");
    await this.eval(`(() => {
      const box = ${box};
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(box, ${js(local)});
      box.dispatchEvent(new Event("input", { bubbles: true }));
    })()`);
  }

  async publish(): Promise<void> {
    await this.sees("not published");
    await this.caughtUp();
    await this.press("Publish");
    await this.press("Publish now", DIALOG);
    check(`${this.name}: the dialog closes while it publishes`, await this.eval<boolean>(`${DIALOG} === null`));
    await this.sees("Everything is published");
  }

  /** Presses "Fetch", and waits until the page shows the feed as it is after it. */
  async fetchAll(): Promise<void> {
    // The browser keeps a list of what the page asked for. From here it holds only what this fetch leads to.
    await this.eval("performance.clearResourceTimings()");
    await this.press("Fetch");
    await this.until(
      `(() => {
        const last = (route) => performance.getEntriesByType("resource").findLast((e) => e.name.endsWith(route));
        const [pull, feed, people] = ["/api/connection/pull", "/api/feed/show", "/api/group/pull"].map(last);
        const after = (next) => next?.responseEnd > 0 && next.startTime >= pull.responseEnd;
        return pull?.responseEnd > 0 && after(feed) && after(people);
      })()`,
      "the fetch, and the feed and the groups read after it",
    );
    // The page draws in timers of its own, which a page in the background runs late. These come after them.
    await this.eval(
      "(async () => { for (let i = 0; i < 3; i++) await new Promise((resolve) => setTimeout(resolve, 50)); })()",
    );
  }

  /** Presses the gear at the top of the page, and then `name` in the menu that it opens. */
  async openFromGear(name: string): Promise<void> {
    await this.press("Profile, hosting and settings");
    await this.press(name);
  }

  openProfile = () => this.openFromGear("Profile");

  /** The line that "Copy connection string" copies, under your name at the top of the page. */
  async share(): Promise<Share> {
    await this.look();
    await this.click(YOUR_NAME, "your name");
    await this.press("Copy connection string");
    await this.sees("Copied.");
    const line = await this.eval<string>("navigator.clipboard.readText()");
    // Pressing it again closes what it opened.
    await this.click(YOUR_NAME, "your name");
    const m = /^connection: key=(\S+) type=pull location=(\S+) handle=(\S+)$/.exec(line);
    if (m === null) throw new Error(`${this.name}: not a connection line: ${line}`);
    return { line, key: m[1]!, location: m[2]!, handle: m[3]! };
  }

  /** Presses the button that adds someone, once the page shows `key` to check, and waits until it is published. */
  async addShown(key: string): Promise<void> {
    await this.until(
      `document.querySelector("[data-testid=key-to-check]")?.innerText === ${js(key)}`,
      "the key to check",
    );
    await this.press("Add and publish", PAGE);
    // The form is emptied once the connection is saved.
    await this.until(`${LINE}?.value === ""`, "the new connection");
    await this.profileOut();
  }

  /** Opens "More options" in the form that adds a connection, where the line and the boxes are. */
  async moreOptions(): Promise<void> {
    await this.until(`document.querySelector("[data-testid=more-options]")`, "More options");
    await this.eval(`document.querySelector("[data-testid=more-options]").open = true`);
  }

  async add(them: Share, alias?: string): Promise<void> {
    await this.press("Add");
    await this.moreOptions();
    await this.type(LINE, them.line);
    check(`${this.name}: the name fills in`, (await this.value(field("Display name"))) === them.handle);
    if (alias !== undefined) await this.type(field("Display name"), alias);
    check(
      `${this.name}: the line and the boxes agree`,
      (await this.value(field("Location"))) === them.location &&
        (await this.value(field("Their public key"))) === them.key &&
        (await this.value(LINE)) === them.line + (alias === undefined ? "" : ` alias=${alias}`),
    );
    await this.addShown(them.key);
    await this.press("Posts");
    await sleep(500);
  }

  async screenshot(file: string): Promise<void> {
    const r = (await this.send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true })) as {
      data: string;
    };
    fs.writeFileSync(file, Buffer.from(r.data, "base64"));
  }
}

/** Files for Phil to choose. */
interface Files {
  /** 24 by 16, to be shown on its side, with what a camera writes. */
  readonly photo: string;
  /** The same, in a file over the limit. */
  readonly large: string;
  /** Several megabytes of picture, under the limit of a public post and over that of a private one. */
  readonly detailed: string;
  /** 24 by 16. */
  readonly small: string;
  readonly moving: string;
  /** Not an image, whatever its name says. */
  readonly fake: string;
}

async function writeFiles(dir: string): Promise<Files> {
  const write = (name: string, bytes: Uint8Array): string => {
    const file = path.join(dir, name);
    fs.writeFileSync(file, bytes);
    return file;
  };
  return {
    photo: write("photo.jpg", TAGGED.jpg.raw),
    large: write("large.jpg", Buffer.concat([TAGGED.jpg.raw, Buffer.alloc(5_000_000)])),
    detailed: write("detailed.jpg", await bytesOf(noise(2400, 1800).jpeg({ quality: 95 }))),
    small: write("small.png", IMAGES.png),
    moving: write("moving.gif", IMAGES.gif),
    fake: write("fake.png", SVG),
  };
}

/** The lines that the first scenarios copied, for the later ones to add people with. */
interface Lines {
  readonly brianLine: Share;
  readonly philLine: Share;
}

/**
 * Scenarios 2 and 3, numbered as in docs/walkthrough.md: a post, a connection,
 * a reply and a reaction, each published and fetched. A smoke test is these
 * alone, and the whole walkthrough starts with them. Only Brian and Phil act,
 * so `everyone` can be the two of them.
 */
async function firstScenarios(everyone: readonly Page[], brian: Page, phil: Page): Promise<Lines> {
  await scenario(1, "Everyone publishes their profile");
  for (const p of everyone) {
    await p.sees("Everything is published");
    await p.sees("No posts yet.");
    await p.sees("No connections in your profile yet.");
  }
  check("1 everyone starts published, with no posts and no connections", true);

  await scenario(2, "Phil posts, and Brian follows Phil");
  await phil.type(field("Title", COMPOSE), "First post");
  await phil.type(POST, "original text with **bold words**");
  await phil.press("Post");
  await phil.feedHas("original text");
  await phil.until(`${UNPUBLISHED}.includes('your post "First post"')`, "the post among what is not published");
  check("2 one change is not published", (await phil.eval<string>(SUMMARY)).includes("1 change not published"));
  await phil.publish();
  const philLine = await phil.share();
  await brian.add(philLine);
  await brian.feedHas("original text");
  check(
    "2 Brian sees Phil's post, with its Markdown shown",
    await brian.eval<boolean>(`[...${TOP}.querySelectorAll("strong")].some((s) => s.innerText === "bold words")`),
  );
  check("2 Brian has Phil as a connection", (await brian.eval<string[]>(CONNECTED)).join() === "philLapsley");
  check(
    "2 Phil sees nothing new",
    (await phil.eval<string[]>(CONNECTED)).length === 0 && !(await phil.text()).includes("brianKantor"),
  );

  await scenario(3, "Brian responds, and Phil sees it");
  await brian.press("Reply", item("original text"));
  await brian.type(REPLY, "reply from brian");
  await brian.press("Reply", formOf(REPLY));
  await brian.feedHas("reply from brian");
  await brian.react("👍", TOP);
  await brian.feedHas("👍1");
  await brian.publish();
  await phil.fetchAll();
  check("3 Phil does not see the reply before adding Brian", !(await phil.feed()).includes("reply from brian"));
  const brianLine = await brian.share();
  await phil.add(brianLine);
  await phil.feedHas("reply from brian");
  await phil.feedHas("👍1");
  check("3 Phil sees the reply and the reaction", true);
  return { brianLine, philLine };
}

/**
 * The scenarios from 4 on, which start where `firstScenarios` ended.
 * `restart` starts everyone's app again, with the trial format for the people
 * it names.
 */
async function laterScenarios(
  facet: Page,
  brian: Page,
  phil: Page,
  { brianLine, philLine }: Lines,
  files: Files,
  restart: (newer: readonly string[]) => Promise<void>,
  setUpAgain: () => Promise<Page>,
): Promise<void> {
  const everyone = [facet, brian, phil];

  await scenario(4, "facetcounter-test finds the conversation");
  await facet.add(brianLine, "brian");
  // Brian's reply and Brian's reaction, both to Phil's post: one person.
  const BRIANS_GHOST = "brian answered 1 person you do not follow in the last fetch that brought something";
  await facet.until(`document.querySelector('[aria-label="${BRIANS_GHOST}"]')`, "a ghost by Brian's name");
  check("4 a reply to someone you do not follow is not in the feed", (await facet.feed()) === "");
  await facet.press(BRIANS_GHOST);
  await facet.press("All ghosts");
  await facet.sees("Mutual connections");
  check("4 the page of ghosts has the start of Phil's key", (await facet.text()).includes(philLine.key.slice(0, 8)));
  await facet.press("Posts");
  await facet.add(philLine, "phil");
  await facet.feedHas("original text");
  const joined = await facet.feed();
  check(
    "4 the thread is whole, with aliases",
    /\bphil\b/.test(joined) && /\bbrian\b/.test(joined) && !joined.includes("not here"),
  );

  await scenario(5, "facetcounter-test joins in");
  await facet.press("Reply", item("reply from brian"));
  await facet.type(REPLY, "answer from facetcounter-test");
  await facet.press("Reply", formOf(REPLY));
  await facet.feedHas("answer from facetcounter-test");
  await facet.press("👍1", TOP);
  await facet.feedHas("👍2");
  check(
    "5 the reaction is marked as including facetcounter-test's",
    await facet.eval<boolean>(
      `[...${TOP}.querySelectorAll("button")].find((b) => b.innerText.trim() === "👍2")?.ariaPressed === "true"`,
    ),
  );
  await facet.publish();
  await brian.add(await facet.share());
  await phil.fetchAll();
  await brian.feedHas("answer from facetcounter-test");
  await brian.feedHas("👍2");
  check(
    "5 Brian sees the answer indented under their reply",
    await brian.eval<boolean>(
      `(() => {
        const [reply, answer] = [${item("reply from brian")}, ${item("answer from facetcounter-test")}];
        const left = (thread) => thread.getBoundingClientRect().left;
        return answer.parentElement.closest("[data-testid=thread]") === reply && left(answer) > left(reply);
      })()`,
    ),
  );
  const unconnected = await phil.feed();
  check("5 Phil does not", !unconnected.includes("answer from facetcounter-test") && unconnected.includes("👍1"));

  await scenario(6, "Phil edits the post");
  await phil.press("Edit", TOP);
  await phil.type(field("Title", formOf(EDIT)), "Changed title");
  await phil.type(EDIT, "changed text");
  await phil.press("Save");
  await phil.feedHas("changed text");
  await phil.publish();
  for (const p of [brian, facet]) {
    await p.fetchAll();
    const feed = await p.feed();
    check(
      `6 ${p.name} sees the edit`,
      ["Changed title", "changed text", "edited", "to an earlier version", "👍2"].every((t) => feed.includes(t)),
    );
    check(
      `6 ${p.name} cannot edit it`,
      await p.eval<boolean>(
        `[...${TOP}.querySelectorAll("button")].every((b) => b.closest("${THREAD}") !== ${TOP} || b.innerText !== "Edit")`,
      ),
    );
  }

  await scenario(7, "Brian takes back a reaction");
  await brian.press("👍2", TOP);
  await brian.sees("Copies may remain.");
  await brian.feedHas("👍1");
  await brian.publish();
  await phil.fetchAll();
  check("7 Phil sees no reaction", !(await phil.feed()).includes("👍"));

  await scenario(8, "Brian changes their profile");
  await brian.openProfile();
  await brian.press("Edit");
  await brian.type(field("Handle"), "brianK");
  await brian.type(field("About you"), "new words about me");
  await brian.press("Save and publish");
  await brian.sees("new words about me");
  await brian.profileOut();
  check(
    "8 the top of Brian's page has the new handle",
    await brian.eval<boolean>(String.raw`/^brianK\s/.test(${YOUR_NAME}.innerText)`),
  );
  await brian.press("Posts");
  // Each by the name it has in their own list, which Brian cannot change.
  for (const [p, name] of [
    [facet, "brian"],
    [phil, "brianKantor"],
  ] as const) {
    await p.fetchAll();
    await p.press(`Details of ${name}`);
    await p.sees("new words about me");
    check(`8 ${p.name} sees Brian's new profile`, (await p.text()).includes("Calls themselves brianK\n"));
    await p.press("Close", DIALOG);
  }

  await scenario(9, "Phil removes the post");
  await phil.press("Remove", TOP);
  await phil.press("Remove", DIALOG);
  await phil.feedHas("that is not here");
  await phil.publish();
  await brian.fetchAll();
  await facet.fetchAll();
  for (const p of everyone) {
    const feed = await p.feed();
    check(
      `9 ${p.name} sees a placeholder with the replies`,
      feed.includes("that is not here") &&
        feed.includes("reply from brian") &&
        feed.includes("answer from facetcounter-test") === (p !== phil),
    );
  }

  await scenario(10, "Brian removes facetcounter-test");
  const before = await facet.feed();
  await brian.press("Details of facetcounter-test");
  await brian.press("Remove", DIALOG);
  await brian.sees("Remove facetcounter-test from your connections?");
  await brian.press("Remove and publish", DIALOG);
  await brian.sees("Removed facetcounter-test");
  await brian.until(`!${FEED}.includes("answer from facetcounter-test")`, "the answer to go");
  check(
    "10 the answer is gone for Brian, and their own reply is not",
    (await brian.feed()).includes("reply from brian"),
  );
  await brian.until(`${CONNECTED}.join() === "philLapsley"`, "facetcounter-test to go from the connections");
  await brian.profileOut();
  await facet.fetchAll();
  check("10 facetcounter-test's feed is as it was", (await facet.feed()) === before);

  await scenario(11, "Phil posts a photo");
  await phil.look();
  await phil.type(POST, "look at this");
  await phil.choose(files.photo);
  await phil.type(description(0), "a colorful square");
  await phil.press("Post");
  const image = `${TOP}.querySelector("img")`;
  // The photo is 24 by 16 and says to turn it on its side.
  const upright = `${image}?.naturalWidth === 16 && ${image}.naturalHeight === 24 && ${image}.alt === "a colorful square"`;
  await phil.until(upright, "the photo");
  await phil.until(
    `${SUMMARY}.includes("2 changes") && ${UNPUBLISHED}.includes('new your post "look at this') && ${NEW_IMAGES} === 1`,
    "the post and an image to publish",
  );
  await phil.publish();
  await brian.fetchAll();
  await brian.look();
  await brian.until(upright, "Phil's photo");
  check(
    "11 Brian sees Phil's photo, the right way up, from their own app",
    await brian.eval<boolean>(`${image}.src.startsWith(location.origin + "/api/file/get/")`),
  );
  const served = `fetch(${image}.src).then((r) => r.text()).then((t) => { window.served = t; })`;
  await brian.eval(`(() => { ${served}; })()`);
  await brian.until(`window.served`, "the photo's bytes");
  check(
    "11 the photo does not say where it was taken",
    await brian.eval<boolean>(`!window.served.includes(${js(SECRET)})`),
  );

  await scenario(12, "Phil posts pictures with no text");
  const cannotPost = `${COMPOSE}.querySelector("button[type=submit]").disabled`;
  const pictures = `[...${TOP}.querySelectorAll("img")]`;
  const shown = (...alts: string[]) =>
    `${pictures}.every((i) => i.naturalWidth > 0) && ${pictures}.map((i) => i.alt).join() === ${js(alts.join())}`;
  await phil.look();
  await phil.choose(files.fake);
  await phil.sees("That is not a JPEG, PNG, GIF or WebP image");
  check("12 a file that is not a picture cannot be posted", await phil.eval<boolean>(cannotPost));
  await phil.press("Remove image", chosen(0));
  await phil.choose(files.large);
  await phil.sees("and the most is 5 MB");
  check("12 the app says how large it is", /This image is 5\.\d MB, and/.test(await phil.text()));
  check("12 a picture that is too large cannot be posted", await phil.eval<boolean>(cannotPost));
  await phil.press("Make it smaller", chosen(0));
  await phil.until(`!${cannotPost}`, "the smaller picture");
  await phil.choose(files.small);
  await phil.choose(files.moving);
  await phil.press("Remove image", chosen(2));
  await phil.until(`${CHOSEN}.length === 2`, "the last picture to go");
  // The document says that a post can have four, though Phil posts two.
  await phil.choose(files.moving);
  check("12 a third picture leaves room for one more", await phil.eval<boolean>(CAN_ADD_IMAGE));
  await phil.choose(files.moving);
  check("12 after the fourth picture, no more can be added", !(await phil.eval<boolean>(CAN_ADD_IMAGE)));
  await phil.press("Remove image", chosen(3));
  await phil.until(`${CHOSEN}.length === 3`, "the fourth picture to go");
  await phil.press("Remove image", chosen(2));
  await phil.until(`${CHOSEN}.length === 2`, "the third picture to go");
  await phil.type(description(0), "a tall square");
  await phil.type(description(1), "a small square");
  await phil.press("Post");
  await phil.until(shown("a tall square", "a small square"), "both pictures");
  await phil.until(
    `${SUMMARY}.includes("3 changes") && ${UNPUBLISHED}.includes("new your post") && ${NEW_IMAGES} === 2`,
    "the post and two images to publish",
  );
  await phil.publish();
  await brian.fetchAll();
  await brian.look();
  await brian.until(shown("a tall square", "a small square"), "both pictures");
  check("12 Brian sees both pictures in order", true);

  await scenario(13, "Phil takes a picture out of the post");
  await phil.look();
  const dropped = await phil.eval<string>(`${pictures}[1].src`);
  await phil.press("Edit", TOP);
  const lines = await phil.value(EDIT);
  check(
    "13 each picture is a line in the text",
    lines
      .trim()
      .split(/\n+/)
      .every((l, i) => new RegExp(`^!\\[a ${["tall", "small"][i]} square\\]\\(files/\\S+\\)$`).test(l)),
  );
  check(
    "13 an edit cannot add a picture",
    await phil.eval<boolean>(
      `!/Add image/.test(${formOf(EDIT)}.innerText) && !${formOf(EDIT)}.querySelector("[type=file]")`,
    ),
  );
  await phil.type(
    EDIT,
    lines
      .split("\n")
      .filter((l) => !l.includes("a small square"))
      .join("\n"),
  );
  await phil.press("Save");
  await phil.until(shown("a tall square"), "one picture");
  await phil.publish();
  await brian.fetchAll();
  await brian.look();
  await brian.until(shown("a tall square"), "one picture");
  check("13 Brian sees one picture, marked edited", await brian.eval<boolean>(`${TOP}.innerText.includes("edited")`));
  check(
    "13 the other picture is still in Phil's repository",
    await phil.eval<boolean>(`fetch(${js(dropped)}, { cache: "no-store" }).then((r) => r.ok)`),
  );

  await scenario(14, "Phil removes the post with the picture");
  await phil.look();
  await phil.press("Remove", TOP);
  await phil.press("Remove", DIALOG);
  await phil.until(
    `${SUMMARY}.includes("4 changes") && (${UNPUBLISHED}.match(/removed an image/g) ?? []).length === 2`,
    "two versions and two images to publish",
  );
  await phil.publish();
  await brian.fetchAll();
  check(
    "14 the post is gone for Brian, and the photo is not",
    await brian.eval<boolean>(`${TOP}.innerText.includes("look at this")`),
  );

  await scenario(15, "Phil mentions a picture on another site");
  await phil.type(POST, "![a cat](https://example.com/cat.png)");
  await phil.press("Post");
  await phil.feedHas("[image: a cat]");
  await phil.publish();
  await brian.fetchAll();
  for (const p of [phil, brian]) {
    check(
      `15 ${p.name} sees a link and no picture`,
      await p.eval<boolean>(
        `${TOP}.querySelector("a")?.innerText === "[image: a cat]" && !${TOP}.querySelector("img")`,
      ),
    );
  }

  await scenario(16, "Brian edits a reply, then removes it");
  await brian.press("Reply", item("look at this"));
  await brian.type(REPLY, "nice foto");
  await brian.press("Reply", formOf(REPLY));
  await brian.feedHas("nice foto");
  await brian.press("Edit", item("nice foto"));
  check("16 a reply has no title to edit", await brian.eval<boolean>(`!${field("Title", formOf(EDIT))}`));
  await brian.type(EDIT, "nice photo");
  await brian.press("Save");
  await brian.feedHas("nice photo");
  await brian.publish();
  await phil.fetchAll();
  check(
    "16 Phil sees the reply, marked edited",
    await phil.eval<boolean>(`!!${item("nice photo")}?.innerText.includes("edited")`),
  );
  await brian.press("Remove", item("nice photo"));
  await brian.press("Remove", DIALOG);
  await brian.until(`!${FEED}.includes("nice photo")`, "the reply to go");
  await brian.publish();
  await phil.fetchAll();
  const left = await phil.feed();
  check("16 Phil sees the photo and no reply", left.includes("look at this") && !left.includes("nice photo"));

  await scenario(17, "Brian adds facetcounter-test again, and makes mistakes");
  const facetLine = await facet.share();
  await brian.press("Add");
  await brian.moreOptions();
  await brian.type(LINE, facetLine.line);
  await brian.type(field("Their public key"), philLine.key);
  await brian.press("Add and publish", PAGE);
  await brian.sees("not the public key you gave");
  await brian.type(field("Their public key"), facetLine.key);
  await brian.type(field("Display name"), "philLapsley");
  await brian.press("Add and publish", PAGE);
  await brian.sees("another connection is already called philLapsley");
  check("17 neither mistake added anyone", await brian.eval<boolean>(`${SUMMARY}.includes("Everything is published")`));
  await brian.type(field("Display name"), "");
  check(
    "17 emptying the display name takes it out of the line",
    (await brian.value(field("Display name"))) === "" && (await brian.value(LINE)) === facetLine.line,
  );
  await brian.addShown(facetLine.key);
  await brian.press("Posts");
  await brian.feedHas("answer from facetcounter-test");
  check(
    "17 facetcounter-test and their answer are back for Brian",
    (await brian.eval<string[]>(CONNECTED)).includes("facetcounter-test"),
  );

  await scenario(18, "facetcounter-test reads one person at a time");
  await facet.fetchAll();
  await facet.type(POST, "talking to myself");
  await facet.press("Post");
  await facet.feedHas("talking to myself");
  check("18 the new post is first", await facet.eval<boolean>(`${TOP}.innerText.includes("talking to myself")`));
  // Times are in whole seconds, so let one pass: the reaction has to be later than the post.
  await sleep(1100);
  await facet.react("🎉", item("look at this"));
  await facet.until(`${TOP}.innerText.includes("look at this")`, "the photo first");
  check("18 a reaction brings the photo to the top", true);
  const everything = await facet.feed();
  /** Whether the feed has facetcounter-test's own post, Phil's photo, and what Brian replied to. */
  const has = async () => {
    const feed = await facet.feed();
    return ["talking to myself", "look at this", "reply from brian"].map((t) => feed.includes(t)).join();
  };
  await facet.press("brian");
  check(
    "18 only what Brian took part in, with everyone's part in it",
    (await has()) === "false,false,true" && (await facet.feed()).includes("answer from facetcounter-test"),
  );
  await facet.press("phil");
  check("18 what either took part in", (await has()) === "false,true,true");
  await facet.press("brian");
  check("18 only what Phil took part in", (await has()) === "false,true,true");
  await facet.press("Show all");
  check("18 everything again", (await facet.feed()) === everything);
  await facet.press("Only mine");
  check(
    "18 only what facetcounter-test took part in",
    (await has()) === "true,true,true" && !(await facet.feed()).includes("[image: a cat]"),
  );
  await facet.press("Only mine");
  check("18 and everything once more", (await facet.feed()) === everything);
  await facet.press("brian");
  check("18 Brian is chosen again", (await has()) === "false,false,true");
  await facet.reload(`${FEED} === ${js(everything)}`, "the whole feed after a reload");
  check("18 a reload shows everything, so nothing was saved", true);

  await scenario(19, "facetcounter-test fetches and publishes at once");
  await phil.type(POST, "one more thing");
  await phil.press("Post");
  await phil.publish();
  const fetchedBefore = await facet.eval<string>(FETCHED);
  await facet.press("Fetch and publish");
  await facet.until(DIALOG, "the question");
  const question = await facet.eval<string>(`${DIALOG}.innerText`);
  check(
    "19 the question has the list and the warning",
    ['your post "talking to myself"', "your reaction 🎉", "Publishing is permanent."].every((t) =>
      question.includes(t),
    ),
  );
  await facet.press("Fetch and publish now", DIALOG);
  await facet.sees("Everything is published");
  await facet.feedHas("one more thing");
  check("19 one press fetched Phil's post and published facetcounter-test's", true);
  await facet.until(
    `Date.parse(${FETCHED}) > Date.parse(${js(fetchedBefore)})`,
    'the time after "Fetched" to be of this fetch',
  );

  await scenario(20, "Phil finds facetcounter-test by a GitHub username");
  const account = githubRepository(facetLine.location)?.account;
  if (account === undefined) throw new Error(`not a repository on GitHub: ${facetLine.location}`);
  const WHO = field("GitHub handle");
  await phil.press("Add");
  await phil.type(WHO, account);
  await phil.press("Find", PAGE);
  const found = (name: string) =>
    `[...document.querySelectorAll("[data-testid=found]")].find((l) => l.querySelector("strong")?.innerText.trim() === ${js(name)})`;
  await phil.until(found("facetcounter-test"), "facetcounter-test among those found");
  check(
    "20 the list says who cannot be added",
    await phil.eval<boolean>(
      `${found("philLapsley")}?.innerText.includes("this is your own repository") &&
       ${found("brianK")}?.innerText.includes("you already have a connection to")`,
    ),
  );
  check(
    "20 the profile that was found shows the public key to check",
    await phil.eval<boolean>(
      `${found("facetcounter-test")}.querySelector("[data-testid=found-key]").innerText === ${js(facetLine.key)}`,
    ),
  );
  await phil.press("Add and publish", found("facetcounter-test"));
  // The form is emptied once the connection is saved.
  await phil.until(`!document.querySelector("[data-testid=found]")`, "the new connection");
  await phil.profileOut();
  await phil.press("Posts");
  for (const text of ["talking to myself", "answer from facetcounter-test", "🎉1"]) await phil.feedHas(text);
  check("20 Phil sees what facetcounter-test wrote", true);

  await scenario(21, "Phil types a wrong address, and troubleshoots");
  const settled = await phil.feed();
  const people = `[...document.querySelectorAll("[data-testid=connection-row]")].map((r) => r.innerText).join()`;
  const connected = await phil.eval<string>(people);
  await phil.press("Add");
  await phil.type(WHO, `https://github.com/${account}/facetcounter-tset-nntp2`);
  await phil.press("Find", PAGE);
  await phil.sees("could not read");
  await phil.press("Troubleshoot", PAGE);
  const VERDICT = "Something stops a fetch. What to do is under the tests that failed.";
  await phil.sees(VERDICT);
  check(
    "21 each thing that fetching needs is tested",
    // The profile is not, because nothing could be read.
    await phil.eval<boolean>(`document.querySelectorAll("[data-testid=check]").length === 4`),
  );
  await phil.press("Test again", PAGE);
  await phil.sees("Testing what fetching needs.");
  await phil.sees(VERDICT);
  await phil.press("Close", PAGE);
  await phil.press("Clear", PAGE);
  await phil.press("Posts");
  await phil.fetchAll();
  await phil.sees("Fetched from all your connections.");
  check(
    "21 nobody was added, and fetching works as before",
    (await phil.feed()) === settled && (await phil.eval<string>(people)) === connected,
  );

  await scenario(22, "Phil publishes without being asked");
  const ASK_PUBLIC = "Ask before publishing something public, and show what will be published.";
  const post = async (text: string) => {
    await phil.type(POST, text);
    await phil.press("Post");
    await phil.feedHas(text);
    await phil.sees("1 change not published");
  };
  await post("a first note");
  await phil.press("Publish");
  await phil.click(option("Don't show this again", DIALOG), "the box that stops the question");
  await phil.press("Publish now", DIALOG);
  await phil.sees("Everything is published");
  await post("a second note");
  await phil.press("Publish");
  await phil.sees("Everything is published");
  check("22 nothing is asked after that", await phil.eval<boolean>(`${DIALOG} === null`));
  await phil.openFromGear("Settings");
  await phil.click(option(ASK_PUBLIC), "the box that asks again");
  await phil.press("Close settings");
  await phil.press("Posts");
  await post("a third note");
  await phil.press("Publish");
  await phil.press("Cancel", DIALOG);
  check(
    "22 the question is back, and Cancel publishes nothing",
    (await phil.eval<string>(SUMMARY)).includes("1 change"),
  );
  await phil.publish();
  await brian.fetchAll();
  for (const text of ["a first note", "a second note", "a third note"]) await brian.feedHas(text);
  check("22 Brian sees all three", true);

  await scenario(23, "Brian changes how the app looks");
  const background = "getComputedStyle(document.documentElement).backgroundColor";
  const others = async () => [await phil.eval<string>(background), await facet.eval<string>(background)].join();
  const othersBefore = await others();
  await brian.openFromGear("Settings");
  await brian.click(option("Light"), "the light look");
  const light = await brian.eval<string>(background);
  await brian.click(option("Dark"), "the dark look");
  await brian.until(`${background} !== ${js(light)}`, "the page to turn dark");
  const dark = await brian.eval<string>(background);
  await brian.click(`document.querySelector("main:not([hidden]) details summary")`, "More themes");
  const THEME = `[...document.querySelectorAll("select")].find((s) => s.labels[0].innerText.startsWith("Dark theme"))`;
  await brian.until(`${THEME}?.checkVisibility()`, "the dark themes");
  await brian.eval(
    `(() => {
      const s = ${THEME};
      s.value = [...s.options].find((o) => o.text === "TokyoNight Night").value;
      s.dispatchEvent(new Event("change", { bubbles: true }));
    })()`,
  );
  await brian.sees("Showing now: TokyoNight Night");
  const chosenTheme = await brian.eval<string>(background);
  check("23 a theme shows at once", chosenTheme !== dark && chosenTheme !== light);
  await brian.reload(`document.body.innerText.includes("Showing now: TokyoNight Night")`, "the reload");
  check("23 and after a reload", (await brian.eval<string>(background)) === chosenTheme);
  await brian.click(option("Match the system"), "the system's look");
  await brian.until(`localStorage.getItem("look") === null`, "the look to be saved");
  check("23 the look goes back to the system's", true);
  await brian.press("Close settings");
  await brian.press("Posts");
  await brian.until(
    `${background} === (matchMedia("(prefers-color-scheme: dark)").matches ? ${js(chosenTheme)} : ${js(light)})`,
    "the page to be light or dark as the computer is, with the theme chosen for that",
  );
  check("23 Phil and facetcounter-test see no change", (await others()) === othersBefore);
  await brian.sees("Everything is published");
  check("23 it is not content", true);

  await scenario(24, "Phil writes to Brian alone");
  const WARNING = "Only the people you chose can open this.";
  /** Posts something that only the connections in `to` can read. */
  const postPrivately = async (page: Page, text: string, to: readonly string[]) => {
    await page.type(POST, text);
    await page.click(option("Private", COMPOSE), "the choice of a private post");
    await page.sees("Only you can read this.");
    check(
      `${page.name}: there is a box for each connection`,
      await page.eval<boolean>(
        `[...${COMPOSE}.querySelectorAll("[type=checkbox]")].map((b) => b.labels[0].innerText.trim()).join() === ${CONNECTED}.join()`,
      ),
    );
    for (const name of to) await page.click(option(name, COMPOSE), `the box for ${name}`);
    check(
      `${page.name}: the box to write in warns about a private post`,
      await page.eval<boolean>(`${COMPOSE}.innerText.includes(${js(WARNING)})`),
    );
    await page.press("Post", COMPOSE);
    await page.feedHas(text);
  };
  const dialogText = `${DIALOG}.innerText`;
  const SECRETLY = "only for you, Brian";
  // Everything public first, so that nothing else can change what they see.
  await facet.fetchAll();
  const unaware = await facet.feed();
  await postPrivately(phil, SECRETLY, ["brianKantor"]);
  await phil.feedHas("You sent this to brianKantor.");
  await phil.press("Publish");
  await phil.until(`${DIALOG} && ${dialogText}.includes("a private item")`, "the question");
  const asked = await phil.eval<string>(dialogText);
  check(
    '24 the list is under "Private", and nothing is under "Public"',
    await phil.eval<boolean>(
      `${DIALOG}.querySelector("section[aria-label=Private]").innerText.includes("a private item") &&
       !${DIALOG}.querySelector("section[aria-label=Public]")`,
    ),
  );
  check(
    "24 the question has the warning about private posts, and not what the post says",
    asked.includes(WARNING) && !asked.includes(SECRETLY) && !asked.includes("Publishing is permanent"),
  );
  await phil.press("Publish now", DIALOG);
  await phil.sees("Everything is published");
  await brian.fetchAll();
  await brian.feedHas(SECRETLY);
  await brian.feedHas("philLapsley says this is for you.");
  await brian.press("Reply", item(SECRETLY));
  await brian.sees("Your reply is private, for the same people.");
  await brian.type(REPLY, "nobody else knows");
  await brian.press("Reply", formOf(REPLY));
  await brian.feedHas("nobody else knows");
  await brian.publish();
  await phil.fetchAll();
  await phil.feedHas("nobody else knows");
  check("24 Brian and Phil read each other", true);
  await facet.fetchAll();
  check(
    "24 facetcounter-test sees nothing of it, not even a gap",
    unaware.includes("a third note") && (await facet.feed()) === unaware,
  );

  await scenario(25, "Brian writes to both, and keeps a note");
  await brian.openFromGear("Settings");
  await brian.click(option(ASK_PUBLIC), "the box that stops the question about public posts");
  await brian.press("Close settings");
  await brian.press("Posts");
  await postPrivately(brian, "for the two of you", ["philLapsley", "facetcounter-test"]);
  await postPrivately(brian, "a note to myself", []);
  await brian.type(POST, "for everyone");
  await brian.press("Post", COMPOSE);
  await brian.sees("3 changes not published");
  await brian.press("Publish");
  await brian.until(`${DIALOG} && ${dialogText}.includes("Also publishes 1 public change.")`, "the question");
  check(
    "25 someone who turned off the question about public posts is asked about private ones",
    await brian.eval<boolean>(`${dialogText}.includes(${js(WARNING)})`),
  );
  await brian.press("Publish now", DIALOG);
  await brian.sees("Everything is published");
  await facet.fetchAll();
  await facet.feedHas("for the two of you");
  await facet.press("Reply", item("for the two of you"));
  await facet.type(REPLY, "thank you both");
  await facet.press("Reply", formOf(REPLY));
  await facet.feedHas("thank you both");
  await facet.publish();
  for (const p of [phil, brian]) {
    await p.fetchAll();
    await p.feedHas("thank you both");
    await p.feedHas("for everyone");
  }
  check("25 all three read the post for two and the reply", true);
  for (const p of [phil, facet]) {
    check(`25 ${p.name} does not see Brian's note`, !(await p.feed()).includes("a note to myself"));
  }
  await brian.openFromGear("Settings");
  await brian.click(option(ASK_PUBLIC), "the box that asks about public posts again");
  await brian.press("Close settings");
  await brian.press("Posts");

  await scenario(26, "Brian and Phil change what is private");
  await facet.fetchAll();
  const before26 = await facet.feed();
  await brian.react("👍", item(SECRETLY));
  await brian.until(`${item(SECRETLY)}?.innerText.includes("👍1")`, "the reaction to the private post");
  await brian.publish();
  await phil.fetchAll();
  await phil.until(`${item(SECRETLY)}?.innerText.includes("👍1")`, "Brian's reaction");
  check("26 Phil sees Brian's reaction to the private post", true);
  const REWRITTEN = "still only for you, Brian";
  await phil.press("Edit", item(SECRETLY));
  await phil.sees("It stays private, for the same people.");
  await phil.type(EDIT, REWRITTEN);
  await phil.press("Save");
  await phil.feedHas(REWRITTEN);
  await phil.publish();
  await brian.fetchAll();
  await brian.feedHas(REWRITTEN);
  check(
    "26 Brian sees the edit, which is still private",
    await brian.eval<boolean>(
      `["edited", "philLapsley says this is for you.", "👍1"].every((t) => ${item(REWRITTEN)}.innerText.includes(t))`,
    ),
  );
  await brian.press("Remove", item("a note to myself"));
  await brian.press("Remove", DIALOG);
  await brian.until(`!${FEED}.includes("a note to myself")`, "the note to go");
  await brian.sees("Copies may remain.");
  await brian.until(
    `${UNPUBLISHED}.includes("a private item") && !${UNPUBLISHED}.includes("a note to myself")`,
    "the removed note among what is not published, with nothing of what it said",
  );
  await brian.publish();
  check("26 removing a private post does not say what was in it", true);
  await facet.fetchAll();
  check("26 facetcounter-test sees none of this", (await facet.feed()) === before26);

  await scenario(27, "Phil moves to a newer format");
  const AHEAD = "They publish with a newer version of nntp2.";
  await brian.fetchAll();
  await brian.feedHas("one more thing");
  await restart(["philLapsley"]);
  await phil.feedHas("one more thing ★");
  await phil.feedHas("reply from brian ★");
  check("27 Phil's app shows older posts as the new format has them", true);
  await phil.sees("Everything is published");
  check("27 and has written nothing", true);
  check("27 Brian's app shows them as before", !(await brian.feed()).includes("★"));
  await phil.openProfile();
  await phil.sees("Your content can move to the newest format");
  await phil.sees("Every text ends with a star.");
  await phil.press("Upgrade");
  await phil.until(`!document.body.innerText.includes("Your content can move")`, "the offer to go");
  await phil.press("Posts");
  await phil.publish();
  check(
    "27 Phil's post is not marked edited",
    await phil.eval<boolean>(`!${item("one more thing ★")}.innerText.includes("edited")`),
  );
  for (const p of [brian, facet]) {
    await p.fetchAll();
    await p.sees(AHEAD);
    await p.until(`!${FEED}.includes("one more thing")`, "Phil's post to go");
    check(`27 ${p.name} is told to update, and cannot read Phil's posts`, true);
  }
  await facet.feedHas("that is not here");

  await restart(["me", "brianKantor", "philLapsley"]);
  for (const p of [brian, facet]) {
    await p.feedHas("one more thing ★");
    check(`27 once updated, ${p.name} reads Phil's posts`, !(await p.text()).includes(AHEAD));
  }
  await facet.until(`${item("look at this")}?.innerText.includes("🎉1")`, "the reaction under Phil's photo");
  check("27 what was under Phil's photo still is", true);
  await brian.feedHas(`${REWRITTEN} ★`);
  check(
    "27 the upgraded private post opens for Brian, and still not for facetcounter-test",
    !(await facet.feed()).includes(REWRITTEN),
  );
  await brian.openProfile();
  await brian.sees("Your content can move to the newest format");
  check("27 Brian did not have to upgrade for that, and can", true);
  await brian.press("Posts");

  await scenario(28, "facetcounter-test finds out whom Phil answers");
  await facet.press("Details of brian");
  await facet.press("Remove", DIALOG);
  await facet.press("Remove and publish", DIALOG);
  await facet.until(`!document.querySelector('[aria-label="Details of brian"]')`, "Brian to go");
  await facet.profileOut();
  // So that the next fetch that brings something is compared with what is here now.
  await facet.fetchAll();
  await brian.type(POST, "lunch on Friday?");
  await brian.press("Post", COMPOSE);
  await brian.feedHas("lunch on Friday?");
  await brian.publish();
  await phil.fetchAll();
  await phil.press("Reply", item("lunch on Friday?"));
  await phil.type(REPLY, "I will bring soup");
  await phil.press("Reply", formOf(REPLY));
  await phil.feedHas("I will bring soup");
  await phil.publish();
  await facet.fetchAll();
  const PHILS_GHOST = "phil answered 1 person you do not follow in the last fetch that brought something";
  await facet.until(`document.querySelector('[aria-label="${PHILS_GHOST}"]')`, "a ghost and 1 by Phil's name");
  check("28 Phil's answer to Brian is not in the feed", !(await facet.feed()).includes("I will bring soup"));
  await facet.press(PHILS_GHOST);
  await facet.press("All ghosts");
  await facet.sees("Mutual connections");
  await facet.press("Show phil's answers");
  await facet.sees("I will bring soup");
  check("28 the page has Phil's answer, and not what it answers", !(await facet.text()).includes("lunch on Friday?"));
  await facet.press("Preview their posts");
  await facet.click(option("Don't show this again", DIALOG), "the box that stops the question");
  await facet.press("Read them", DIALOG);
  await facet.sees("lunch on Friday?");
  check("28 the preview shows Brian's post", true);
  await facet.press("Posts");
  check("28 and the feed still does not", !(await facet.feed()).includes("lunch on Friday?"));
  await facet.fetchAll();
  check(
    "28 the number stays after a fetch that brings nothing",
    await facet.eval<boolean>(`!!document.querySelector('[aria-label="${PHILS_GHOST}"]')`),
  );

  await scenario(29, "facetcounter-test checks a post for ghosts");
  await phil.type(POST, "who likes soup?");
  await phil.press("Post", COMPOSE);
  await phil.feedHas("who likes soup?");
  await phil.publish();
  await brian.fetchAll();
  await brian.press("Reply", item("who likes soup?"));
  await brian.type(REPLY, "anyone with sense");
  await brian.press("Reply", formOf(REPLY));
  await brian.feedHas("anyone with sense");
  await brian.publish();
  await facet.fetchAll();
  await facet.feedHas("who likes soup?");
  check("29 facetcounter-test does not see Brian's reply", !(await facet.feed()).includes("anyone with sense"));
  await facet.press("Check for ghosts", item("who likes soup?"));
  await facet.feedHas("anyone with sense");
  check(
    "29 the check finds it, with the name that Phil has for Brian",
    await facet.eval<boolean>(`${item("anyone with sense")}.innerText.includes("brianKantor, as phil follows them")`),
  );
  await facet.press("Hide ghosts", item("who likes soup?"));
  await facet.until(`!${FEED}.includes("anyone with sense")`, "the reply to go");
  check("29 and hiding takes it out again", (await facet.feed()).includes("who likes soup?"));

  await scenario(30, "Brian tests the people they read");
  await brian.press("Connections");
  await brian.press("Test all", PAGE);
  const results = `[...document.querySelectorAll("[data-testid=connection-entry] [role=status]")].map((s) => s.textContent)`;
  await brian.until(`${results}.every((r) => r.endsWith("a fetch."))`, "a result in each row");
  check(
    "30 Brian can fetch from everyone they read",
    (await brian.eval<string[]>(results)).sort().join() ===
      "facetcounter-test: Nothing stops a fetch.,philLapsley: Nothing stops a fetch.",
  );
  await brian.press("Checks of philLapsley");
  check(
    "30 each thing that fetching from Phil needs is right",
    await brian.eval<boolean>(
      `(() => {
        const checks = [...document.querySelectorAll("[data-testid=check]")];
        return checks.length === 5 && checks.every((c) => c.innerText.includes(": yes"));
      })()`,
    ),
  );
  await brian.press("Posts");

  await messageScenarios(facet, brian, phil);

  await scenario(33, "Phil discards what they did not publish");
  await phil.openProfile();
  await phil.press("Posts");
  await phil.until(`${SUMMARY}.includes("Everything is published")`, "nothing to publish");
  const published = await phil.feed();
  await phil.type(POST, "never mind this");
  await phil.press("Post", COMPOSE);
  await phil.feedHas("never mind this");
  await phil.press("Edit", item("who likes soup?"));
  await phil.type(EDIT, "who likes stew?");
  await phil.press("Save");
  await phil.feedHas("who likes stew?");
  await phil.press("Remove", item("look at this"));
  await phil.until(`${DIALOG}?.innerText.includes("Copies may remain.")`, "what is said of a post that is published");
  await phil.press("Remove", DIALOG);
  await phil.until(`!${FEED}.includes("look at this")`, "the photo to go");
  await phil.caughtUp();
  await phil.click(`document.querySelector("[data-testid=publish-summary]")`, "what is not published");
  await phil.press("Discard all", `document.querySelector("[data-testid=unpublished]")`);
  check(
    "33 the question says what becomes of each change",
    await phil.eval<boolean>(
      `["deleted", "comes back", "This cannot be undone."].every((t) => ${DIALOG}.innerText.includes(t))`,
    ),
  );
  await phil.press("Discard all", DIALOG);
  await phil.sees("Everything is published");
  await phil.until(`${FEED} === ${js(published)}`, "the feed as it was published");
  check("33 Phil has what is published, and nothing else", true);
  await atOnceScenario(brian, phil);
  // Scenario 35 is done only by hand: it needs everyone's real repository, and no branch.
  await threadScenario(facet, brian, phil);
  await trustScenario(facet, phil);
  await acknowledgementScenario(facet, brian, phil);
  await voteScenario(facet, brian, phil);
  await trustmarkScenario(facet, brian, phil);
  await tagScenario(facet, brian, phil);
  await photoScenario(facet, brian, phil, files.photo);
  await tagListScenario(facet);
  await searchScenario(facet, brian, phil);
  await linkScenario(facet, brian, phil);
  await offerScenario(facet, brian, phil, philLine);
  await eventScenario(facet, brian, phil);
  await dateScenario(facet, brian, phil);
  await titleScenario(brian, phil);
  await privateImageScenario(facet, brian, phil, files.detailed);
  await privateLinkScenario(facet, brian, phil);
  await privateEventScenario(facet, brian, phil);
  await markScenario(facet, brian);
  await memoryScenario(facet, setUpAgain);
  await guestBucketScenario(phil);
}

/** Scenario 37. Phil and Brian follow each other. facetcounter-test follows only Phil. */
async function trustScenario(facet: Page, phil: Page): Promise<void> {
  await scenario(37, "Phil says how well they know Brian");
  await phil.press("Details of brianKantor");
  const list = `${DIALOG}.querySelector("select")`;
  await phil.until(list, "the list of how well Phil knows Brian");
  // A list has no box to type in, so the choice is made as the page makes it.
  await phil.eval(`(() => {
    const list = ${list};
    const set = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value").set;
    set.call(list, [...list.options].find((o) => o.text === "I know them well").value);
    list.dispatchEvent(new Event("change", { bubbles: true }));
  })()`);
  await phil.press("Save and publish", DIALOG);
  await phil.sees("Saved how well you know them.");
  await phil.sees("brianKantor has followed you since");
  const details = await phil.eval<string>(`${DIALOG}.innerText`);
  check(
    "37 Phil's details of Brian say since when each has followed the other, and how often each answered",
    ["You have followed brianKantor since", "brianKantor has followed you since"].every((t) => details.includes(t)) &&
      /You answered brianKantor \d+ times?/.test(details) &&
      /brianKantor answered you \d+ times?/.test(details),
  );
  await phil.press("Close", DIALOG);
  await phil.profileOut();

  await facet.fetchAll();
  await facet.press("phil answers people you do not follow");
  await facet.press("All ghosts");
  await facet.sees("phil knows them well.");
  await facet.sees("Connected since");
  check("37 facetcounter-test sees on Phil's ghost page how well Phil knows Brian", true);
  await facet.press("Posts");
}

/** Scenario 38. facetcounter-test follows only Phil, and Brian and Phil follow each other. */
async function acknowledgementScenario(facet: Page, brian: Page, phil: Page): Promise<void> {
  await scenario(38, "Brian acknowledges Phil's post, and Phil confirms it");
  const RULES = "please read the house rules";
  await phil.type(POST, RULES);
  await phil.press("Post", COMPOSE);
  await phil.feedHas(RULES);
  await phil.publish();

  await brian.fetchAll();
  await brian.feedHas(RULES);
  check(
    "38 opening, replying and reacting acknowledge nothing",
    await brian.eval<boolean>(`!${item(RULES)}.innerText.includes("cknowledged")`),
  );
  await brian.press("Acknowledge", item(RULES));
  check(
    "38 Brian is told first what it gives away",
    await brian.eval<boolean>(
      `${DIALOG}?.innerText.includes("Everyone who follows you can see that you acknowledged")`,
    ),
  );
  await brian.press("Acknowledge", DIALOG);
  await brian.until(`${item(RULES)}.innerText.includes("You acknowledged this")`, "Brian's acknowledgement");
  await brian.publish();

  await phil.fetchAll();
  await phil.until(`${item(RULES)}.innerText.includes("Acknowledged by brianKantor")`, "Brian's acknowledgement");
  await phil.press("Confirm brianKantor", item(RULES));
  await phil.until(`${item(RULES)}.innerText.includes("Acknowledged by brianKantor, confirmed")`, "the confirmation");
  check("38 Phil confirms Brian's acknowledgement", true);
  await phil.publish();

  await brian.fetchAll();
  await brian.until(
    `${item(RULES)}.innerText.includes("You acknowledged this, and philLapsley confirmed")`,
    "Phil's confirmation",
  );
  check("38 Brian sees that Phil confirmed it", true);

  // facetcounter-test does not follow Brian: Brian's acknowledgement comes from the copy in Phil's confirmation.
  await facet.fetchAll();
  await facet.until(`${item(RULES)}?.innerText.includes(", confirmed")`, "the acknowledgement in Phil's confirmation");
  check("38 facetcounter-test, who follows only Phil, sees it from Phil's copy", true);
  // Brian's handle is not the one in the first line any more.
  await facet.add(await brian.share(), "brian");
  await facet.fetchAll();
  await facet.until(`${item(RULES)}?.innerText.includes("Acknowledged by brian, confirmed")`, "Brian by name");
  check('38 facetcounter-test, who follows both, sees "Acknowledged by brian, confirmed"', true);
}

/**
 * Scenario 39. Phil follows Brian and facetcounter-test, and both follow Phil.
 * facetcounter-test follows Brian, and Brian does not follow facetcounter-test.
 */
async function voteScenario(facet: Page, brian: Page, phil: Page): Promise<void> {
  await scenario(39, "Phil starts a vote among three");
  const QUESTION = "Where do we meet next?";
  const card = item(QUESTION);
  const START = `document.querySelector("[data-testid=start-vote]")`;
  // Votes have a home of their own, beside the posts.
  for (const page of [facet, brian, phil]) await page.press("Votes");
  await phil.press("Start a vote");
  await phil.type(field("Question", START), QUESTION);
  await phil.type(field("Option 1", START), "The library");
  await phil.type(field("Option 2", START), "The park");
  for (const name of ["brianKantor", "facetcounter-test"]) await phil.click(option(name, START), name);
  await phil.setTime(field("Voting closes", START), inDays(1, "12:00"));
  await phil.press("Start the vote", START);
  await phil.feedHas(QUESTION);
  check(
    "39 the motion has no Edit",
    await phil.eval<boolean>(`![...${card}.querySelectorAll("button")].some((b) => b.innerText === "Edit")`),
  );
  await phil.publish();

  const vote = async (page: Page, choice: string) => {
    await page.click(option(choice, card), choice);
    await page.press("Vote", card);
    await page.until(`${card}.innerText.includes("Your vote: ${choice}.")`, "the vote");
  };
  await brian.fetchAll();
  await brian.sees(`A vote waits for you: ${QUESTION}`);
  check(
    "39 beside Vote it says that a vote is for good",
    await brian.eval<boolean>(`${card}.innerText.includes("You vote once.")`),
  );
  await vote(brian, "2. The park");
  await brian.publish();

  await facet.fetchAll();
  await facet.until(`${card}?.innerText.includes("1 of 3 have voted.")`, "Brian's vote, from the copy");
  check("39 facetcounter-test sees Brian's vote", true);
  await vote(facet, "2. The park");
  await facet.publish();

  // Brian does not follow facetcounter-test, and a fetch reads them for the vote.
  await brian.fetchAll();
  await brian.until(`${card}.innerText.includes("2 of 3 have voted.")`, "facetcounter-test's vote");
  check("39 Brian sees the vote of facetcounter-test, whom Brian does not follow", true);

  await phil.fetchAll();
  await vote(phil, "1. The library");
  await phil.until(`${card}.innerText.includes("Everyone has voted")`, "voting to be over");
  const sign = async (page: Page) => {
    await page.press("Sign this result", card);
    await page.until(`${DIALOG}?.innerText.includes('Option 2, "The park" wins. 3 of 3 voted.')`, "the result");
    await page.press("Sign", DIALOG);
    await page.until(`${card}.innerText.includes("Signed by")`, "the signature");
    await page.publish();
  };
  await sign(phil);
  check("39 Phil signs the result that was shown", true);
  await brian.fetchAll();
  await sign(brian);

  // Brian deletes their vote by hand. Its proof is in both results.
  const brianMe = path.join(where.stdout.trim(), "brianKantor", "me");
  const votes = fs
    .readdirSync(brianMe, { recursive: true, encoding: "utf8" })
    .filter((f) => f.endsWith(".txt") && !f.startsWith(".git"))
    .filter((f) => fs.readFileSync(path.join(brianMe, f), "utf8").includes("type: application/x-nntp2-vote"));
  check("39 Brian has one vote to delete", votes.length === 1);
  for (const f of votes) fs.rmSync(path.join(brianMe, f));
  await brian.fetchAll();
  await brian.publish();

  const FINAL = 'Option 2, "The park" won. 3 of 3 voted. Final, signed by 2 of 3.';
  for (const page of [phil, facet, brian]) {
    if (page !== brian) await page.fetchAll();
    await page.until(`${card}.innerText.includes(${js(FINAL)})`, "the final result");
    check(
      `39 ${page.name} sees the final result, which stands without Brian's file`,
      await page.eval<boolean>(`!${card}.innerText.includes("This vote is broken")`),
    );
  }
  for (const page of [facet, brian, phil]) await page.press("Posts");
}

/** Scenario 40. Brian and Phil follow each other, and facetcounter-test follows both. */
async function trustmarkScenario(facet: Page, brian: Page, phil: Page): Promise<void> {
  await scenario(40, "Brian marks Phil's post as trustworthy");
  const [SUNDAY, MONDAY] = ["the bridge is closed on Sunday", "the bridge is closed on Monday"];
  await phil.type(POST, SUNDAY);
  await phil.press("Post", COMPOSE);
  await phil.feedHas(SUNDAY);
  await phil.publish();

  await brian.fetchAll();
  await brian.feedHas(SUNDAY);
  await brian.press("Mark as trustworthy", item(SUNDAY));
  check(
    "40 Brian is told what a mark says and who can see it",
    await brian.eval<boolean>(
      `["you believe what this post says", "Everyone who follows you can see it", "stays with the text you read"]
        .every((t) => ${DIALOG}?.innerText.includes(t))`,
    ),
  );
  await brian.press("Cancel", DIALOG);
  await brian.until(`document.activeElement?.innerText === "Mark as trustworthy"`, "the focus on the button");
  check("40 Cancel marks nothing, and gives the focus back to the button", true);
  await brian.press("Mark as trustworthy", item(SUNDAY));
  await brian.press("Mark as trustworthy", DIALOG);
  await brian.until(`${item(SUNDAY)}.innerText.includes("You marked this as trustworthy")`, "Brian's mark");
  await brian.publish();

  await facet.fetchAll();
  await facet.until(`${item(SUNDAY)}?.innerText.includes("brian marked this as trustworthy")`, "Brian's mark");
  check("40 facetcounter-test sees that Brian marked Phil's post", true);

  await phil.press("Edit", item(SUNDAY));
  await phil.type(EDIT, MONDAY);
  await phil.press("Save");
  await phil.feedHas(MONDAY);
  await phil.publish();

  await facet.fetchAll();
  await facet.until(
    `${item(MONDAY)}?.innerText.includes("brian marked a different version of this as trustworthy")`,
    "Brian's mark on the other text",
  );
  check(
    "40 after the edit, Brian's mark is not shown as one on the new text",
    await facet.eval<boolean>(`!${item(MONDAY)}.innerText.includes("marked this as trustworthy")`),
  );

  await brian.fetchAll();
  await brian.until(`${item(MONDAY)}?.innerText.includes("You marked a different version")`, "Brian's old mark");
  await brian.press("Mark this version as trustworthy", item(MONDAY));
  await brian.press("Mark as trustworthy", DIALOG);
  await brian.until(`${item(MONDAY)}.innerText.includes("You marked this as trustworthy")`, "the new mark");
  await brian.press("Take back your mark", item(MONDAY));
  await brian.until(`${item(MONDAY)}.innerText.includes("Removed from your repository.")`, "the mark to be gone");
  check("40 Brian takes the mark back", await brian.eval<boolean>(`!${item(MONDAY)}.innerText.includes("You marked")`));
}

/** Scenario 41. After it the page of a tag stays in facetcounter-test's document, hidden, with threads that the feed has too. */
async function tagScenario(facet: Page, brian: Page, phil: Page): Promise<void> {
  await scenario(41, "Brian and Phil write tags");
  const [LOAF, QUESTION, ANSWER] = [
    "Crusty outside, soft inside #bread",
    "what is everyone baking?",
    "mostly #Sourdough, and #123 of them",
  ];
  const linksIn = (text: string) => `[...${item(text)}.querySelectorAll(".markdown a")].map((a) => a.innerText).join()`;
  for (const text of [LOAF, QUESTION]) {
    await brian.type(POST, text);
    await brian.press("Post", COMPOSE);
    await brian.feedHas(text);
  }
  check("41 the tag in Brian's post is a link", (await brian.eval<string>(linksIn(LOAF))) === "#bread");
  await brian.publish();

  await phil.fetchAll();
  await phil.press("Reply", item(QUESTION));
  await phil.type(REPLY, ANSWER);
  await phil.press("Reply", formOf(REPLY));
  await phil.feedHas(ANSWER);
  check("41 #Sourdough is a link, and #123 is not", (await phil.eval<string>(linksIn(ANSWER))) === "#Sourdough");
  await phil.publish();

  await facet.fetchAll();
  await facet.feedHas(ANSWER);
  const heading = `${PAGE}?.querySelector("h2")?.innerText`;
  const threads = `[...${PAGE}.querySelectorAll("[data-testid=threads] > li:not([hidden])")].map((l) => l.innerText)`;
  const only = (...texts: string[]) =>
    `${threads}.length === 1 && ${js(texts)}.every((t) => ${threads}[0].includes(t))`;
  await facet.press("#bread", item(LOAF));
  await facet.until(`${heading} === "#bread"`, "the page of #bread");
  check("41 the page of #bread has Brian's post alone", await facet.eval<boolean>(only(LOAF)));

  await facet.press("Posts");
  // Over it is the box for a new post, with a heading of its own.
  await facet.until(`[...${PAGE}.querySelectorAll("h2")].some((h) => h.innerText === "Feed")`, "the feed");
  await facet.press("#Sourdough", PAGE);
  await facet.until(`${heading} === "#sourdough"`, "the page of #sourdough");
  check(
    "41 the page of #sourdough has the whole thread, though only Phil's reply has the tag",
    await facet.eval<boolean>(only(QUESTION, ANSWER)),
  );

  await facet.eval(`location.hash = "#/tag/croissant"`);
  await facet.until(`${PAGE}?.innerText.includes("Nothing you read has this tag.")`, "the page of a tag nobody used");
  check("41 a tag that nobody used has a page that says so", true);
}

/** Scenario 42. Brian and Phil follow each other, and facetcounter-test follows both. `picture` is a file that is not square. */
async function photoScenario(facet: Page, brian: Page, phil: Page, picture: string): Promise<void> {
  await scenario(42, "Phil posts in the photos");
  const CAPTION = "Out of the oven #bread";
  const image = `${photo(CAPTION)}?.querySelector("img")`;
  const hearted = `${photo(CAPTION)}?.innerText.includes("❤️1")`;

  await phil.press("Photo feed");
  await phil.until(PHOTOS, "the page of photos");
  await phil.look();
  await phil.choosePhoto(picture);
  const FRAME = `${PHOTOS}.querySelector(".photo-frame")`;
  const position = `${FRAME}.getAttribute("aria-valuetext")`;
  const start = await phil.eval<string>(position);
  // The picture is higher than it is wide, so it moves only up and down.
  await phil.drag(FRAME, 40);
  check("42 dragging the picture moves it under the square", (await phil.eval<string>(position)) !== start);
  await phil.click(option("Sepia", PHOTOS), "the look Sepia");
  await phil.type(field("Caption", PHOTOS), CAPTION);
  await phil.press("Post", PHOTOS);
  await phil.until(`${image}?.naturalWidth > 0`, "the photo");
  check(
    "42 the photo is square, though the picture was not",
    await phil.eval<boolean>(`${image}.naturalWidth === ${image}.naturalHeight`),
  );
  check("42 the photo is not among the posts", !(await phil.feed()).includes(CAPTION));
  await phil.publish();

  await brian.fetchAll();
  await brian.press("Photo feed");
  await brian.look();
  await brian.until(photo(CAPTION), "Phil's photo");
  await brian.press("Heart", photo(CAPTION));
  await brian.until(hearted, "Brian's heart");
  await brian.publish();

  await phil.fetchAll();
  await phil.until(hearted, "Brian's heart on Phil's photo");
  check("42 Phil sees Brian's heart", true);

  await facet.fetchAll();
  await facet.press("Photo feed");
  await facet.look();
  await facet.until(hearted, "the photo with its heart");
  check("42 facetcounter-test does not have the photo among the posts", !(await facet.feed()).includes(CAPTION));
  await facet.press("#bread", photo(CAPTION));
  await facet.until(`${PHOTOS}.innerText.includes("Photos tagged #bread")`, "the photos with the tag");
  check(
    "42 with the tag, the photo is there alone",
    await facet.eval<boolean>(`${PHOTOS}.querySelectorAll("[data-testid=photo]").length === 1`),
  );
}

/** Scenario 53. It needs the tags of 41 and the photo of 42, and runs straight after them. */
async function tagListScenario(facet: Page): Promise<void> {
  await scenario(53, "facetcounter-test looks through the tags");
  const CAPTION = "Out of the oven #bread";
  const heading = `${PAGE}?.querySelector("h2")?.innerText`;
  const row = (tag: string) =>
    `[...${PAGE}.querySelectorAll("ol[aria-label=Tags] > li")].find((l) => l.querySelector("a").innerText === ${js(tag)})?.innerText`;
  await facet.press("Tags");
  await facet.until(`${heading} === "Tags"`, "the list of tags");
  for (const [tag, use] of [
    ["#bread", "1 thread, 1 photo, 2 people"],
    ["#sourdough", "1 thread, 1 person"],
  ] as const) {
    check(`53 ${tag} says how much it is used`, await facet.eval<boolean>(`!!${row(tag)}?.includes(${js(use)})`));
  }
  await facet.press("#bread", PAGE);
  await facet.until(`${heading} === "#bread"`, "the page of #bread");
  check(
    "53 a row leads to the page of its tag, with the post and the photo",
    await facet.eval<boolean>(`${js(["Crusty outside", CAPTION])}.every((t) => ${PAGE}.innerText.includes(t))`),
  );
  await facet.press("All tags", PAGE);
  await facet.until(`${heading} === "Tags"`, "the list of tags again");
  await facet.press("#bread", PAGE);
  await facet.until(`${heading} === "#bread"`, "the page of #bread again");
  await facet.press(CAPTION, PAGE);
  await facet.until(`${PHOTOS}?.checkVisibility() && !!${photo(CAPTION)}`, "the photo among the photos");
  check("53 the line of the photo leads to it", true);
}

/** Scenario 43. facetcounter-test follows both others, and all three start on the page of photos. */
async function searchScenario(facet: Page, brian: Page, phil: Page): Promise<void> {
  await scenario(43, "facetcounter-test searches");
  const [TITLE, TEXT, ANSWER] = ["Proving overnight", "The dough stays in the cold.", "I am proving mine for a day"];
  await phil.press("Posts");
  await phil.type(field("Title", COMPOSE), TITLE);
  await phil.type(POST, TEXT);
  await phil.press("Post", COMPOSE);
  await phil.feedHas(TEXT);
  await phil.publish();
  await brian.fetchAll();
  await brian.press("Posts");
  await brian.press("Reply", item(TEXT));
  await brian.type(REPLY, ANSWER);
  await brian.press("Reply", formOf(REPLY));
  await brian.feedHas(ANSWER);
  await brian.publish();

  await facet.fetchAll();
  await facet.press("Posts");
  await facet.until(`${PAGE}?.innerText.includes(${js(ANSWER)})`, "Brian's reply in the feed");
  // To the page itself, as when no field has the focus.
  await facet.eval(
    `document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "/", bubbles: true, composed: true, cancelable: true }))`,
  );
  check("43 the slash key goes to the box", await facet.eval<boolean>(`document.activeElement === ${SEARCH}`));
  await facet.eval("performance.clearResourceTimings()");
  await facet.type(SEARCH, "prov");
  await facet.until(`${PAGE}?.innerText.includes("2 found")`, "what matches");
  const found = `[...${PAGE}.querySelectorAll("ol[aria-label=Results] > li")].map((l) => l.innerText)`;
  const [first, second] = await facet.eval<string[]>(found);
  check(
    "43 typing shows Brian's reply and then Phil's post",
    first!.startsWith("Reply") && first!.includes(ANSWER) && second!.startsWith("Post") && second!.includes(TITLE),
  );
  check(
    "43 what matched is marked",
    await facet.eval<boolean>(`${PAGE}.querySelector("mark")?.innerText === "proving"`),
  );
  check(
    "43 the server is not asked to search",
    await facet.eval<boolean>(`!performance.getEntriesByType("resource").some((e) => e.name.includes("/feed/search"))`),
  );
  await facet.type(SEARCH, 'prov "proving overnight"');
  await facet.until(`${PAGE}?.innerText.includes("1 found")`, "Phil's post alone");
  await facet.press(TITLE, PAGE);
  const opened = `${PAGE}?.querySelector('[aria-current="true"]')`;
  await facet.until(`${opened}?.innerText.includes(${js(TEXT)})`, "Phil's post, marked");
  check(
    "43 Phil's post opens in its thread, in view and with the focus",
    await facet.eval<boolean>(
      `(() => {
        const at = ${opened};
        const { top } = at.getBoundingClientRect();
        return at === document.activeElement && top > 0 && top < innerHeight && at.closest("li").innerText.includes(${js(ANSWER)});
      })()`,
    ),
  );
  await facet.eval("history.back()");
  await facet.until(`${SEARCH}.value.startsWith("prov")`, "the search again");
  await facet.type(SEARCH, "");
  await facet.until(`${PAGE}?.querySelector("[data-testid=threads]")?.checkVisibility()`, "the feed again");
  check("43 clearing the box goes back to the posts", (await facet.eval<string>("location.hash")) === "#/");
}

/** Scenario 44, the last: facetcounter-test, who follows both until then, stops following Phil. */
async function linkScenario(facet: Page, brian: Page, phil: Page): Promise<void> {
  await scenario(44, "Brian links to Phil's post");
  const [TITLE, RECIPE, WORDS] = [
    "My loaf, step by step",
    "Leave it in the cold for a night.",
    "Phil explains it better",
  ];
  await phil.press("Posts");
  await phil.type(field("Title", COMPOSE), TITLE);
  await phil.type(POST, RECIPE);
  await phil.press("Post", COMPOSE);
  await phil.feedHas(RECIPE);
  await phil.publish();

  const card = `${item(WORDS)}?.querySelector("[data-testid=item-card]")`;
  const cardSays = (...texts: string[]) => `${js(texts)}.every((t) => ${card}?.innerText.includes(t))`;
  const FINDER = field("Find an item to link to", COMPOSE);
  await brian.fetchAll();
  await brian.press("Posts");
  await brian.feedHas(RECIPE);
  await brian.type(POST, `${WORDS} than I can:\n`);
  await brian.keys("[[");
  await brian.until(`document.activeElement === ${FINDER}`, "the finder to open with the cursor in it");
  await brian.keys("step by");
  await brian.click(`${COMPOSE}.querySelector("[role=option]")`, "Phil's post in the finder");
  check(
    "44 choosing Phil's post puts a link in the place of the two brackets",
    /:\n\n\[My loaf, step by step\]\(nntp2:[0-9a-f]{64}\/[0-9a-f]{32}\)$/.test(await brian.value(POST)),
  );
  await brian.press("Post", COMPOSE);
  await brian.until(cardSays("A post by philLapsley", TITLE, RECIPE), "the card of Phil's post");
  await brian.publish();

  // Loads the page again at the posts, without the hidden page of a tag, which has threads too.
  await facet.go(await facet.eval<string>("location.origin"));
  await facet.sees(`branch ${branch}`);
  await facet.fetchAll();
  await facet.until(cardSays("A post by phil", TITLE, RECIPE), "the card of Phil's post");
  check("44 facetcounter-test sees Phil's post as a card under Brian's words", true);
  await facet.press(TITLE, card);
  // Phil's thread is under Brian's, which is newer, so it is the last that has the title.
  await facet.until(`${item(TITLE)}.contains(document.activeElement)`, "Phil's post to open");
  check(
    "44 pressing the card opens Phil's thread",
    await facet.eval<boolean>(`!${item(TITLE)}.innerText.includes(${js(WORDS)})`),
  );

  await facet.press("Details of phil");
  await facet.press("Remove", DIALOG);
  await facet.sees("Remove phil from your connections?");
  await facet.press("Remove and publish", DIALOG);
  await facet.until(cardSays("An item by someone you do not read"), "the card with nothing to show");
  await facet.profileOut();
  await facet.press("Try to fetch", card);
  check(
    "44 facetcounter-test is told first what fetching tells Phil's host",
    await facet.eval<boolean>(`${DIALOG}?.innerText.includes("someone at your address asked for it")`),
  );
  await facet.press("Fetch", DIALOG);
  await facet.until(cardSays("ghost", TITLE, RECIPE, "The item was found."), "Phil's post in the card");
  check("44 the card shows what was fetched, as by a ghost", true);
}

/** Scenario 45. Brian and Phil follow each other, and have a chat from 31. facetcounter-test follows only Brian until it adds Phil. */
async function offerScenario(facet: Page, brian: Page, phil: Page, philLine: Share): Promise<void> {
  await scenario(45, "Phil offers a tin and a lesson");
  const [TIN, LESSON, ASKED] = ["A bread tin, two pound", "Shaping a loaf", "may I have it on Sunday?"];
  const says = (title: string, words: string) => `${offer(title)}?.innerText.includes(${js(words)})`;
  const write = async (kind: string, title: string) => {
    await phil.press("Offers");
    await phil.until(OFFERS, "the page of offers");
    await phil.click(option(kind, OFFERS), `the kind ${kind}`);
    await phil.type(field("Title", OFFERS), title);
    await phil.press("Offer", `${OFFERS}.querySelector("[data-testid=post-offer]")`);
    await phil.until(says(title, "Available"), `the offer ${js(title)}`);
    await phil.publish();
  };

  await facet.add(philLine, "phil");
  await write("Lend", TIN);
  check("45 the offer is not among the posts", !(await phil.feed()).includes(TIN));

  await brian.fetchAll();
  await brian.press("Offers");
  await brian.until(offer(TIN), "Phil's offer");
  await brian.press("Message philLapsley", offer(TIN));
  await brian.until(
    `${WRITE}?.value.startsWith(${js(`[${TIN}](nntp2:`)})`,
    "the chat with a link to the tin in the box",
  );
  await brian.type(WRITE, `${await brian.value(WRITE)}${ASKED}`);
  await brian.press("Send", GROUP);
  await brian.until(`${SAID}.at(-1).includes(${js(ASKED)})`, "the message in the chat");
  await brian.publish();

  await phil.fetchAll();
  await phil.press("Messages");
  await phil.click(
    `[...document.querySelectorAll("nav[aria-label=Groups] a")].find((a) => a.firstChild.textContent === "brianKantor")`,
    "the chat with Brian",
  );
  await phil.until(`${SAID}.at(-1)?.includes(${js(ASKED)})`, "Brian's message");
  check("45 Phil reads the message in the chat with Brian", true);
  check(
    "45 the tin is a card over it",
    await phil.eval<boolean>(
      `[...${GROUP}.querySelectorAll("[data-testid=message]")].at(-1).querySelector("[data-testid=item-card]")?.innerText.includes(${js(TIN)})`,
    ),
  );
  await phil.press("Offers");
  await phil.click(option("Available", offer(TIN)), "the switch of the tin");
  await phil.until(says(TIN, "Not available"), "the tin to be not available");
  await phil.publish();

  await facet.fetchAll();
  await facet.press("Offers");
  await facet.until(says(TIN, "Not available"), "the tin, not available");
  check(
    "45 facetcounter-test sees nothing of the message",
    !(await facet.eval<boolean>(`document.body.innerText.includes(${js(ASKED)})`)),
  );

  await write("Teach", LESSON);
  await brian.fetchAll();
  await brian.press("Offers");
  await brian.until(offer(LESSON), "the lesson");
  await brian.press("Interested", offer(LESSON));
  await brian.until(says(LESSON, "1 interested"), "that Brian is interested");
  await brian.publish();
  await phil.fetchAll();
  await phil.until(says(LESSON, "1 interested: brianKantor"), "Brian's interest");
  check("45 Phil sees who is interested", true);
}

/** Scenario 46. Everyone follows whom they do after 45: facetcounter-test reads Brian and Phil, who read each other. */
async function eventScenario(facet: Page, brian: Page, phil: Page): Promise<void> {
  await scenario(46, "Phil plans a bake sale");
  const SALE = "Bake sale";
  const says = (words: string) => `${event(SALE)}?.innerText.includes(${js(words)})`;
  const pressed = (name: string) =>
    `[...(${event(SALE)}?.querySelectorAll("[aria-pressed=true]") ?? [])].map((b) => b.innerText).join() === ${js(name)}`;
  const answer = async (page: Page, name: string) => {
    await page.press(name, event(SALE));
    await page.until(pressed(name), `the answer ${js(name)}`);
    await page.publish();
  };
  await phil.press("Events");
  await phil.type(field("Title", EVENTS), SALE);
  // The first Saturday that is at least a week away.
  await phil.setTime(field("Starts", EVENTS), inDays(13 - new Date().getDay(), "10:00"));
  await phil.press("Publish event", `${EVENTS}.querySelector("[data-testid=post-event]")`);
  await phil.until(`!!${event(SALE)}`, "the event");
  await phil.publish();
  check("46 the event is not among the posts", !(await phil.feed()).includes(SALE));

  for (const [page, name] of [
    [brian, "Yes"],
    [facet, "Maybe"],
  ] as const) {
    await page.fetchAll();
    await page.press("Events");
    await answer(page, name);
  }
  await phil.fetchAll();
  await phil.until(says("Yes: brianKantor."), "Brian's yes");
  await answer(brian, "No");
  await phil.fetchAll();
  await phil.until(says("No: brianKantor."), "Brian's no");
  check("46 Brian counts under No only", await phil.eval<boolean>(says("Yes: nobody.")));

  await phil.press("Cancel event", event(SALE));
  await phil.press("Cancel event", DIALOG);
  await phil.until(says("Cancelled"), "the event to be cancelled");
  check(
    "46 the title of the cancelled event is struck through",
    await phil.eval<boolean>(
      `getComputedStyle(${event(SALE)}.querySelector("h3")).textDecorationLine.includes("line-through")`,
    ),
  );
  await phil.publish();
  await facet.fetchAll();
  await facet.until(says("Cancelled"), "the cancelled event");
  check(
    "46 facetcounter-test sees that it is cancelled, with Brian's answer, and cannot answer",
    await facet.eval<boolean>(
      `/No: brian/.test(${event(SALE)}.innerText) && [...${event(SALE)}.querySelectorAll("[aria-pressed]")].every((b) => b.disabled)`,
    ),
  );
}

/** Scenario 47. Everyone follows whom they do in 46, and Phil's lesson from 45 has no events. */
async function dateScenario(facet: Page, brian: Page, phil: Page): Promise<void> {
  await scenario(47, "Phil attaches two events to the lesson");
  const LESSON = "Shaping a loaf";
  const ROWS = `[...(${offer(LESSON)}?.querySelectorAll("[data-testid=date]") ?? [])]`;
  const says = (row: number, words: string) => `${ROWS}[${row}]?.innerText.includes(${js(words)})`;
  const FORM = `${offer(LESSON)}.querySelector("form[aria-label='Add a date']")`;
  await phil.press("Offers");
  for (const [i, days] of [20, 13].entries()) {
    await phil.press("Add a date", offer(LESSON));
    await phil.setTime(field("Starts", FORM), inDays(days - new Date().getDay(), "10:00"));
    await phil.press("Publish date", FORM);
    await phil.until(`${ROWS}.length === ${i + 1}`, `date ${i + 1}`);
  }
  const starts = `${ROWS}.map((row) => Date.parse(row.querySelector("time").dateTime))`;
  check("47 the soonest event is first", await phil.eval<boolean>(`${starts}[0] < ${starts}[1]`));
  await phil.publish();

  await brian.fetchAll();
  await brian.press("Offers");
  await brian.until(`${ROWS}.length === 2`, "both dates");
  for (const [row, name] of ["Yes", "Maybe"].entries()) {
    await brian.press(name, `${ROWS}[${row}]`);
    // On their own page Brian has the handle they took in scenario 8.
    await brian.until(says(row, `${name}: brianK.`), `the answer ${js(name)}`);
  }
  await brian.publish();
  await brian.press("Events");
  const lined = `[...${EVENTS}.querySelectorAll("[data-testid=event]")].filter((e) => e.innerText.includes(${js(`Part of “${LESSON}”`)}))`;
  await brian.until(`${lined}.length === 2`, "both of them among the events, each with the line over it");
  check("47 neither event is among the posts", !(await brian.feed()).includes(LESSON));

  await phil.fetchAll();
  await phil.until(says(1, "Maybe: brianKantor."), "Brian's maybe");
  await phil.press("Cancel", `${ROWS}[1]`);
  await phil.press("Cancel event", DIALOG);
  await phil.until(says(1, "Cancelled"), "the second date to be cancelled");
  await phil.publish();

  await facet.fetchAll();
  await facet.press("Offers");
  await facet.until(says(1, "Cancelled"), "the cancelled date");
  check(
    "47 facetcounter-test sees Brian under Yes on the first date only",
    await facet.eval<boolean>(`/Yes: brian/.test(${ROWS}[0].innerText) && !/Yes: brian/.test(${ROWS}[1].innerText)`),
  );
}

/** Scenario 48. Brian and Phil follow each other, and have the chat of 45. */
async function titleScenario(brian: Page, phil: Page): Promise<void> {
  await scenario(48, "Brian gives a group a title");
  const TITLE = "Bike trip";
  const link = (name: string) =>
    `[...document.querySelectorAll("nav[aria-label=Groups] a")].find((a) => a.firstChild.textContent === ${js(name)})`;
  const headed = (name: string) => `${GROUP}?.querySelector("h2").innerText === ${js(name)}`;
  const box = field("Title of the group", GROUP);
  const last = `[...(${GROUP}?.querySelectorAll("[data-testid=message]") ?? [])].at(-1)`;

  await brian.press("Messages");
  await brian.click(link("philLapsley"), "the chat with Phil");
  await brian.until(headed("philLapsley"), "the chat with Phil");
  await brian.press("philLapsley", GROUP);
  await brian.until(`document.activeElement === ${box}`, "the box for the title, with the focus");
  await brian.key("Escape");
  await brian.until(`!${box} && ${headed("philLapsley")}`, "the heading to be back");
  await brian.press("philLapsley", GROUP);
  await brian.type(box, TITLE);
  await brian.key("Enter");
  await brian.until(headed(TITLE), "the title as the heading");
  await brian.until(
    `${last}.innerText.includes(${js(`You changed the group's title to: ${TITLE}`)}) && ${last}.innerText.includes("Not published yet")`,
    "the line about the change",
  );
  await brian.publish();

  await phil.fetchAll();
  await phil.press("Messages");
  await phil.until(`${link(TITLE)}?.closest("li").innerText.includes("brianKantor")`, "the title and who is in it");
  await phil.click(link(TITLE), "the group with a title");
  await phil.until(headed(TITLE), "the title as the heading");
  await phil.until(
    `${last}.innerText.includes(${js(`brianKantor changed the group's title to: ${TITLE}`)})`,
    "the line that says who changed it",
  );
  check("48 Phil sees the title at the top, in the list and in the messages", true);

  await brian.press("Remove", last);
  await brian.press("Remove", DIALOG);
  await brian.until(headed("philLapsley"), "the people as the heading again");
  await brian.publish();
  await phil.fetchAll();
  await phil.until(headed("brianKantor"), "the people as the heading again");
  check("48 without the change, Phil sees no title", !(await phil.text()).includes(TITLE));
}

/** Scenario 49. Brian and Phil follow each other, and facetcounter-test follows both. `picture` is a file of several megabytes. */
async function privateImageScenario(facet: Page, brian: Page, phil: Page, picture: string): Promise<void> {
  await scenario(49, "Phil sends Brian a picture");
  const [WORDS, CHANGED, SHOWS] = ["the one from the workshop", "the one from the workshop, on Friday", "a bench"];
  for (const page of [facet, brian, phil]) await page.press("Posts");
  const image = (words: string) => `${item(words)}?.querySelector("img")`;
  const drawn = (words: string) => `${image(words)}?.naturalWidth > 0 && ${image(words)}.alt === ${js(SHOWS)}`;

  await phil.look();
  await phil.choose(picture);
  await phil.type(description(0), SHOWS);
  await phil.type(POST, WORDS);
  await phil.click(option("Private", COMPOSE), "the choice of a private post");
  await phil.click(option("brianKantor", COMPOSE), "the box for Brian");
  check(
    "49 the box to write in says what becomes of a large image, and what anyone can see of it",
    await phil.eval<boolean>(
      `["an image over 500 KB is made smaller", "Anyone can see that the image is there"].every((t) => ${COMPOSE}.innerText.includes(t))`,
    ),
  );
  await phil.press("Post", COMPOSE);
  await phil.until(drawn(WORDS), "the picture in the post");
  await phil.until(
    `${SUMMARY}.includes("2 changes") && ${UNPUBLISHED}.includes("new a private item") && ${UNPUBLISHED}.includes("new a private file")`,
    "the post and its picture to publish",
  );
  const listed = await phil.eval<string>(UNPUBLISHED);
  check("49 the list says nothing of what they hold", !listed.includes(WORDS) && !listed.includes(SHOWS));
  await phil.publish();

  await brian.fetchAll();
  await brian.look();
  await brian.until(drawn(WORDS), "Phil's picture");
  const address = await brian.eval<string>(`new URL(${image(WORDS)}.src).pathname`);
  const size = await brian.eval<number>(`fetch(${js(address)}).then((r) => r.blob()).then((b) => b.size)`);
  check("49 Brian sees the picture, made smaller", size <= 500_000 && size < fs.statSync(picture).size);

  await facet.fetchAll();
  check("49 facetcounter-test does not see the post", !(await facet.feed()).includes(WORDS));
  check(
    "49 facetcounter-test cannot open the picture, also with its whole address",
    (await facet.eval<number>(`fetch(${js(address)}).then((r) => r.status)`)) === 404,
  );

  await phil.look();
  await phil.press("Edit", item(WORDS));
  const text = await phil.value(EDIT);
  await phil.type(EDIT, text.replace(WORDS, CHANGED));
  await phil.press("Save");
  await phil.until(drawn(CHANGED), "the picture in the edited post");
  await phil.until(
    `${SUMMARY}.includes("1 change ") && !${UNPUBLISHED}.includes("a private file")`,
    "the new version to publish, and no new file",
  );
  await phil.publish();
  await brian.fetchAll();
  await brian.look();
  await brian.until(drawn(CHANGED), "the picture in the edited post");
  check("49 Brian still sees the picture after an edit", true);
}

/** Scenario 55. facetcounter-test follows both, Brian and Phil follow each other, and the three have the group of 32. */
async function privateLinkScenario(facet: Page, brian: Page, phil: Page): Promise<void> {
  await scenario(55, "Brian links to a post and a private post in a chat");
  const [OPEN, SECRET, WORDS] = ["Sourdough for beginners", "The key is under the mat", "two things to read"];
  // The one group of more than two: every other link has one name.
  const three = `[...document.querySelectorAll("nav[aria-label=Groups] a")].find((a) => a.firstChild.textContent.includes(" and "))`;
  const openThree = async (page: Page) => {
    await page.press("Messages");
    await page.click(three, "the group of three");
    await page.until(`${GROUP}?.querySelector("h2").innerText.includes(" and ")`, "the group of three");
  };
  const FINDER = field("Find an item to link to", GROUP);
  const last = `[...(${GROUP}?.querySelectorAll("[data-testid=message]") ?? [])].at(-1)`;
  const card = (n: number) => `${last}?.querySelectorAll("[data-testid=item-card]")[${n}]`;
  const cardSays = (n: number, ...texts: string[]) => `${js(texts)}.every((t) => ${card(n)}?.innerText.includes(t))`;

  await brian.press("Posts");
  await brian.type(POST, OPEN);
  await brian.press("Post", COMPOSE);
  await brian.feedHas(OPEN);
  await brian.type(POST, SECRET);
  await brian.click(option("Private", COMPOSE), "the choice of a private post");
  await brian.click(option("philLapsley", COMPOSE), "the box for Phil");
  await brian.press("Post", COMPOSE);
  await brian.feedHas(SECRET);

  await openThree(brian);
  await brian.type(WRITE, `${WORDS}:\n`);
  for (const words of ["sourdough", "under the mat"]) {
    await brian.keys("[[");
    await brian.until(`document.activeElement === ${FINDER}`, "the finder to open with the cursor in it");
    await brian.keys(words);
    await brian.click(`${GROUP}.querySelector("[role=option]")`, `${js(words)} in the finder`);
    await brian.type(WRITE, `${await brian.value(WRITE)}\n`);
  }
  check(
    "55 the words of the link to the private post say nothing that is in it",
    /\n\n\[A private post by brianKantor\]\(nntp2:[0-9a-f]{64}\/[0-9a-f]{32}\)\n$/.test(await brian.value(WRITE)),
  );
  await brian.press("Send", GROUP);
  await brian.until(cardSays(1, "Private", SECRET), "the card of the private post");
  const told = `document.querySelector("[data-testid=operations]").innerText`;
  // Only them, and not Phil, who can open both.
  await brian.until(
    `/yet\\. facetcounter-test( \\(as philLapsley follows them\\))? cannot open everything that this links to\\./.test(${told})`,
    "the note that names facetcounter-test",
  );
  check("55 Brian is told who cannot open what the message links to", true);
  await brian.publish();

  for (const page of [phil, facet]) {
    await page.fetchAll();
    await openThree(page);
    await page.until(cardSays(0, "A post by", OPEN), "the card of the post");
  }
  await phil.until(cardSays(1, "A post by brianKantor", "Private", SECRET), "the card of the private post");
  check("55 Phil sees both", true);
  check("55 facetcounter-test sees whose it is", await facet.eval<boolean>(cardSays(1, "A private item by brian")));
  check("55 and nothing that is in it", !(await facet.text()).includes(SECRET));
  await phil.press(SECRET, card(1));
  await phil.until(`${item(SECRET)}?.contains(document.activeElement)`, "the private post to open");
  check("55 pressing the card opens the private post", true);
}

/** Scenario 50. facetcounter-test follows both, Brian and Phil follow each other, and the three have the group of 32. */
async function privateEventScenario(facet: Page, brian: Page, phil: Page): Promise<void> {
  await scenario(50, "facetcounter-test invites Brian and Phil");
  const PARTY = "A loaf for three";
  const FORM = `${EVENTS}.querySelector("[data-testid=post-event]")`;
  const says = (words: string) => `${event(PARTY)}?.innerText.includes(${js(words)})`;
  const facetLine = await facet.share();
  const [brianKey, philKey] = [(await brian.share()).key, (await phil.share()).key];
  for (const [page, other] of [
    [brian, "philLapsley"],
    [phil, "brianKantor"],
  ] as const) {
    if (!(await page.eval<string[]>(CONNECTED)).includes("facetcounter-test")) await page.add(facetLine);
    await page.press(`Details of ${other}`);
    await page.press("Remove", DIALOG);
    await page.press("Remove and publish", DIALOG);
    await page.until(`!document.querySelector('[aria-label="Details of ${other}"]')`, `${other} to go`);
    await page.profileOut();
  }
  await facet.fetchAll();

  await facet.press("Messages");
  await facet.click(
    `[...document.querySelectorAll("nav[aria-label=Groups] li a")].find((a) => a.innerText.includes(" and "))`,
    "the group of the three",
  );
  await facet.press("New event", GROUP);
  await facet.until(`${option("Private", FORM)}?.checked`, "the box for a private event");
  await facet.until(`${FORM}.querySelectorAll("input[type=checkbox]:checked").length === 2`, "both to be ticked");
  check(
    "50 the box says what everyone invited learns",
    await facet.eval<boolean>(`${FORM}.innerText.includes("Everyone you invite sees who else is invited")`),
  );
  await facet.type(field("Title", EVENTS), PARTY);
  await facet.setTime(field("Starts", EVENTS), inDays(13 - new Date().getDay(), "10:00"));
  await facet.press("Publish event", FORM);
  await facet.until(says("No answer yet"), "the event, and that nobody answered");
  check(
    "50 it names both of those who have not answered",
    await facet.eval<boolean>(`/No answer yet: brian\\w* and phil\\w*\\./.test(${event(PARTY)}.innerText)`),
  );
  check("50 the event says that it is private", await facet.eval<boolean>(says("Private.")));
  await facet.until(`${UNPUBLISHED}.includes("new a private item")`, "the event to publish");
  check("50 the list does not say what it is", !(await facet.eval<string>(UNPUBLISHED)).includes(PARTY));
  await facet.publish();

  for (const [page, name] of [
    [brian, "Yes"],
    [phil, "Maybe"],
  ] as const) {
    await page.fetchAll();
    await page.press("Events");
    await page.until(says("Everyone invited sees your answer."), "the event");
    await page.press(name, event(PARTY));
    await page.until(`!!${event(PARTY)}?.querySelector("[aria-pressed=true]")`, `the answer ${js(name)}`);
    await page.publish();
  }
  const both = `/Yes: brian[^.]*\\. Maybe: phil/.test(${event(PARTY)}?.innerText)`;
  for (const page of [facet, brian, phil]) {
    await page.fetchAll();
    await page.until(both, "both answers");
  }
  check(
    "50 Brian sees Phil's answer, by the name that facetcounter-test has for Phil",
    await brian.eval<boolean>(says("(as facetcounter-test follows them)")),
  );

  await facet.press("Cancel event", event(PARTY));
  await facet.press("Cancel event", DIALOG);
  await facet.until(says("Cancelled"), "the event to be cancelled");
  await facet.publish();
  for (const page of [brian, phil]) {
    await page.fetchAll();
    await page.until(`${says("Cancelled")} && ${both}`, "the cancelled event, with the answers");
  }
  check("50 Brian and Phil see that it is cancelled, with both answers", true);
  for (const [page, other] of [
    [brian, philKey],
    [phil, brianKey],
  ] as const) {
    // By the public key of whoever wrote each item, so that no name can hide one. An item that is missing has no key.
    const authors = await page.eval<string[]>(
      `fetch("/api/feed/show").then((r) => r.json()).then(({ threads, photos, offers }) => {
        const all = [...photos, ...offers, ...threads];
        for (const one of all) all.push(...(one.replies ?? []));
        return all.flatMap((one) => one.item?.author ?? []);
      })`,
    );
    check(`50 ${page.name} has posts, and none by the other`, authors.length > 0 && !authors.includes(other));
  }
}

/** Scenario 52. facetcounter-test follows Brian, and has fetched something from them more than once. */
async function markScenario(facet: Page, brian: Page): Promise<void> {
  await scenario(52, "facetcounter-test sees where something is new");
  const NEWS = "The oven is free on Friday.";
  /** The names of the tabs and of the link to the connections, of those that have a mark. */
  const marked = `[...document.querySelectorAll("nav[aria-label^=Posts] a, aside[aria-label=Connections] h2 a")].filter((a) => a.innerText.includes(", new")).map((a) => a.firstChild.textContent).join()`;
  for (const tab of ["Connections", "Posts", "Votes", "Messages", "Offers", "Events", "Photo feed"])
    await facet.press(tab);
  await facet.until(`${marked} === ""`, "no mark on any tab");

  await brian.press("Posts");
  await brian.type(POST, NEWS);
  await brian.press("Post", COMPOSE);
  await brian.feedHas(NEWS);
  await brian.publish();

  await facet.fetchAll();
  await facet.until(`${marked} !== ""`, "a mark");
  check("52 the mark is on Posts and on no other tab", (await facet.eval<string>(marked)) === "Posts");
  await facet.until(`document.title === "(1) nntp2"`, "the count in the title of the tab");
  await facet.press("Posts");
  await facet.feedHas(NEWS);
  await facet.press("Photo feed");
  await facet.until(`${marked} === ""`, "the mark to go");
  await facet.until(`document.title === "nntp2"`, "the title of the tab without a count");
  await facet.reload(`document.querySelector("nav[aria-label^=Posts]")`, "the tabs");
  await facet.fetchAll();
  check(
    "52 the mark stays away after a reload, and after a fetch that brings nothing",
    (await facet.eval<string>(marked)) === "",
  );
  await facet.openFromGear("Settings");
  await facet.until(
    `${option("Alert me when a message, a reply or an invitation arrives while the app is in the background")}?.checked === false`,
    "the choice of alerts, with no tick",
  );
  await facet.press("Close settings");
}

/** Scenario 54. facetcounter-test is in at least one group. `setUpAgain` starts nntp2 with their key and nothing else. */
async function memoryScenario(facet: Page, setUpAgain: () => Promise<Page>): Promise<void> {
  await scenario(54, "facetcounter-test sets nntp2 up again");
  const background = "getComputedStyle(document.documentElement).backgroundColor";
  const PICKER = `[...document.querySelectorAll("select")].find((s) => s.labels[0].innerText.startsWith("Light theme"))`;
  const NOT_READING = `[...document.querySelectorAll("section")].findLast((s) => s.innerText.startsWith("Not reading"))`;
  await facet.openFromGear("Settings");
  await facet.click(option("Light"), "the light look");
  await facet.click(`document.querySelector("main:not([hidden]) details summary")`, "More themes");
  await facet.until(`${PICKER}?.checkVisibility()`, "the light themes");
  await facet.eval(
    `(() => {
      const s = ${PICKER};
      s.value = [...s.options].find((o) => o.text === "Zenbones").value;
      s.dispatchEvent(new Event("change", { bubbles: true }));
    })()`,
  );
  await facet.sees("Showing now: Zenbones");
  await facet.until(`localStorage.getItem("light-theme") === "zenbones"`, "the theme to be saved");
  check("54 a setting does not wait to be published", (await facet.text()).includes("Everything is published"));
  const chosenTheme = await facet.eval<string>(background);

  await facet.press("Close settings");
  await facet.press("Messages");
  await facet.click(`document.querySelector("nav[aria-label=Groups] li a")`, "the first group");
  await facet.until(`${GROUP}?.querySelector("h2")`, "the group");
  const name = await facet.eval<string>(`${GROUP}.querySelector("h2").innerText`);
  await facet.press("Stop reading", GROUP);
  await facet.press("Stop reading", DIALOG);
  await facet.sees("You stopped reading this group.");
  await facet.click(`document.querySelector("a.wordmark")`, "the way to the feed");
  await facet.type(POST, "back in a moment");
  await facet.press("Post", COMPOSE);
  await facet.feedHas("back in a moment");
  await facet.publish();

  const again = await setUpAgain();
  await again.click(option("A git repository you made yourself"), "the choice of their own repository");
  await again.type(field("Git URL"), await facet.eval<string>(LOCATION));
  await again.press("Clone");
  await again.feedHas("back in a moment");
  await again.until(`${background} === ${js(chosenTheme)}`, "the theme that was chosen");
  check("54 the theme is there again", true);
  await again.fetchAll();
  await again.press("Messages");
  await again.until(`${NOT_READING}?.innerText.includes(${js(name)})`, "the group that is not read");
  check("54 and the group is still not read", true);
}

/** Scenario 57. Phil has no account at a host, so nothing here asks one. */
async function guestBucketScenario(phil: Page): Promise<void> {
  await scenario(57, "Phil sees every bucket for guests");
  const GUESTS = "Content hosting for guests";
  const row = (bucket: string) =>
    `[...document.querySelectorAll("[data-testid=guest-bucket]")].find((r) => r.querySelector("strong").innerText === ${js(bucket)})`;
  const commandsFor = async (bucket: string, region: string) => {
    await phil.press("Show me the commands instead");
    await phil.type(field("Name of the bucket"), bucket);
    await phil.type(field("Region"), region);
    await phil.click(option("List the guests"), "the choice to list the guests");
    await phil.press("Show the commands");
    await phil.press("Other commands");
    await phil.press("Back");
    await phil.until(row(bucket), `the bucket ${bucket} in the list`);
  };
  await phil.openFromGear("Publishing and hosting");
  await phil.press(GUESTS);
  await phil.sees("This is for when you need to help your friends host their content.");
  await phil.press("Host guests at Amazon S3");
  await commandsFor("phils-guests", "eu-west-1");
  await phil.press("Host guests at Amazon S3");
  await commandsFor("club-archive", "us-east-1");
  await phil.reload(`[...document.querySelectorAll("button")].some((b) => b.innerText === ${js(GUESTS)})`, "the page");
  await phil.press(GUESTS);
  await phil.until(row("club-archive"), "the list of buckets");
  check(
    "57 both buckets show, and neither is tested",
    await phil.eval<boolean>(
      `["phils-guests", "club-archive"].map((name) => [${row("phils-guests")}, ${row("club-archive")}].find((r) => r.innerText.includes(name))).every((r) => r?.innerText.includes("not tested"))`,
    ),
  );
  await phil.click(`${row("phils-guests")}.querySelector("button[aria-expanded]")`, "the bucket");
  await phil.sees("nntp2 has not asked the host who your guests are here.");
  await phil.press("Test", row("phils-guests"));
  await phil.until(`${row("phils-guests")}.querySelectorAll("input").length === 2`, "the boxes for a key");
  await phil.press("Test", row("club-archive"));
  await phil.until(`${row("club-archive")}.querySelectorAll("input").length === 2`, "the boxes of the other");
  check("57 one pair of boxes is open", await phil.eval<boolean>(`!${row("phils-guests")}.querySelector("input")`));
  await phil.press("Cancel", row("club-archive"));
  await phil.press("Forget this bucket", row("phils-guests"));
  await phil.press("Forget the bucket", DIALOG);
  await phil.until(`!${row("phils-guests")}`, "the bucket to go");
  await phil.click(`${row("club-archive")}.querySelector("button[aria-expanded]")`, "the other bucket");
  await phil.press("Forget this bucket", row("club-archive"));
  await phil.press("Forget the bucket", DIALOG);
  await phil.sees("This is for when you need to help your friends host their content.");
  check("57 with none left the tab says who hosting guests is for", true);
}

/** Scenario 36. facetcounter-test follows only Phil, and Phil follows Brian. */
async function threadScenario(facet: Page, brian: Page, phil: Page): Promise<void> {
  await scenario(36, "facetcounter-test sees Phil's answer to Brian in its thread");
  for (const page of [facet, brian, phil])
    await page.click(`document.querySelector("a.wordmark")`, "the way to the feed");
  await phil.type(POST, "which newsreader do you use?");
  await phil.press("Post", COMPOSE);
  await phil.feedHas("which newsreader do you use?");
  await phil.publish();
  await brian.fetchAll();
  await brian.press("Reply", item("which newsreader do you use?"));
  await brian.type(REPLY, "tin, since forever");
  await brian.press("Reply", formOf(REPLY));
  await brian.feedHas("tin, since forever");
  await brian.publish();
  await phil.fetchAll();
  await phil.press("Reply", item("tin, since forever"));
  await phil.type(REPLY, "I tried that one, and it lost my settings");
  await phil.press("Reply", formOf(REPLY));
  await phil.feedHas("I tried that one, and it lost my settings");
  await phil.publish();

  await facet.fetchAll();
  await facet.feedHas("I tried that one, and it lost my settings");
  const post = item("which newsreader do you use?");
  check(
    "36 Phil's answer is under the post, below a stand-in for Brian's reply",
    await facet.eval<boolean>(
      // The word "ghost" is out of sight, and `position: absolute` makes it a block, so `innerText` has it on a line of its own.
      `${js(["Earlier replies may be missing.", "A reply by someone you do not follow: \nghost\nbrianKantor, as phil follows them"])}.every((t) => ${post}.innerText.includes(t))`,
    ),
  );
  check("36 and not Brian's reply", !(await facet.feed()).includes("tin, since forever"));
  const PHILS_GHOST = "phil answered 1 person you do not follow in the last fetch that brought something";
  check(
    "36 the ghost by Phil's name counts Brian once",
    await facet.eval<boolean>(`!!document.querySelector('[aria-label="${PHILS_GHOST}"]')`),
  );
  await facet.press("Look for it: the reply by brianKantor, as phil follows them");
  await facet.feedHas("tin, since forever");
  check(
    "36 looking for it puts Brian's reply in its place, with the name that Phil has for Brian",
    await facet.eval<boolean>(
      `${item("tin, since forever")}.innerText.includes("brianKantor, as phil follows them") && !${FEED}.includes("A reply by someone you do not follow")`,
    ),
  );
  check("36 it says so", await facet.eval<boolean>(`${FEED}.includes("The reply was found, and is in its place.")`));
  await facet.press("Hide ghosts", post);
  await facet.until(`!${FEED}.includes("tin, since forever")`, "the reply to go");
  check(
    "36 and hiding takes it out again, and the stand-in is back",
    (await facet.feed()).includes("A reply by someone you do not follow"),
  );
}

/** Scenario 34. Brian and Phil are connected. */
async function atOnceScenario(brian: Page, phil: Page): Promise<void> {
  const inBar = option("Publish what you write at once");
  await scenario(34, "Brian publishes everything at once");
  for (const page of [brian, phil]) await page.click(`document.querySelector("a.wordmark")`, "the way to the feed");
  await phil.type(POST, "who has butter?");
  await phil.press("Post", COMPOSE);
  await phil.feedHas("who has butter?");
  await phil.publish();
  await brian.fetchAll();
  await brian.feedHas("who has butter?");

  await brian.openFromGear("Settings");
  await brian.click(option("At once"), "the choice to publish at once");
  await brian.until(`${DIALOG}?.innerText.includes("You will not be asked again.")`, "what it means");
  await brian.press("Publish at once from now on", DIALOG);
  await brian.until(`${option("At once")}?.checked === true`, "at once to be chosen");
  check(
    "34 nothing asks before a publish any more",
    await brian.eval<boolean>(`!${PAGE}.innerText.includes("Ask before publishing")`),
  );
  await brian.until(`${option("Never fetch on a timer")}?.checked === false`, "the choice never to fetch by itself");
  await brian.press("Close settings");
  await brian.press("Posts");
  await brian.until(`${inBar}?.checked === true`, "the tick in the bar");
  await brian.press("Reply", item("who has butter?"));
  await brian.type(REPLY, "I have butter");
  await brian.press("Reply", formOf(REPLY));
  await brian.feedHas("I have butter");
  await brian.allOut();
  check("34 the reply is published with no question", await brian.eval<boolean>(`${DIALOG} === null`));
  await phil.fetchAll();
  await phil.feedHas("I have butter");
  check("34 Phil sees it", true);

  await brian.openFromGear("Settings");
  await brian.click(option("When I press Publish"), "the choice to publish on demand");
  await brian.until(`${option("When I press Publish")}?.checked === true`, "on demand to be chosen");
  await brian.until(`document.body.innerText.includes("Published your choice")`, "the choice to be published");
  await brian.press("Close settings");
  await brian.press("Posts");
  await brian.until(`${inBar}?.checked === false`, "the bar with no tick");
}

/** Scenarios 31 and 32. Phil is connected with both others, and facetcounter-test not with Brian. */
async function messageScenarios(facet: Page, brian: Page, phil: Page): Promise<void> {
  const open = async (page: Page, name: string) => {
    await page.press("Messages");
    await page.click(
      `[...document.querySelectorAll("nav[aria-label=Groups] a")].find((a) => a.firstChild.textContent === ${js(name)})`,
      `the group with ${name}`,
    );
    await page.until(`${GROUP}?.querySelector("h2").innerText === ${js(name)}`, `the group with ${name}`);
  };
  /** Sends a message in the open group. The app asks before the `first` one that someone writes there. */
  const say = async (page: Page, text: string, first = false) => {
    await page.type(WRITE, text);
    await send(page, text, first);
  };
  /** Sends what is in the box, which is `text`. */
  const send = async (page: Page, text: string, first: boolean) => {
    await page.press("Send", GROUP);
    if (first) {
      await page.until(`${DIALOG}?.innerText.includes("Everyone in a group learns")`, "what a group tells");
      await page.press("Send", DIALOG);
    }
    await page.until(`${SAID}.at(-1) === ${js(text)}`, `${js(text)} at the end`);
  };
  const said = (page: Page, texts: readonly string[]) =>
    page.until(`JSON.stringify(${SAID}) === ${js(JSON.stringify(texts))}`, `the messages ${js(texts)}`);
  const start = async (page: Page, text: string, to: readonly string[]) => {
    await page.press("Messages");
    await page.press("New message");
    for (const name of to) await page.click(option(name, NEW), `the box for ${name}`);
    await page.type(field("New message", NEW), text);
    await page.press("Send", NEW);
    await said(page, [text]);
  };

  await scenario(31, "Phil and Brian send each other messages");
  await facet.fetchAll();
  const unaware = await facet.feed();
  await start(phil, "soup on Friday?", ["brianKantor"]);
  await phil.sees("This starts a group with brianKantor.");
  await phil.until(`${GROUP}.innerText.includes("Not published yet")`, "the mark on the message");
  await phil.until(
    `${UNPUBLISHED}.includes("a private item") && !${UNPUBLISHED}.includes("soup on Friday?")`,
    "the message among what is not published, with nothing of what it says",
  );
  check("31 the list of what is not published does not say what is in a message", true);
  await phil.publish();
  await phil.until(`!${GROUP}.innerText.includes("Not published yet")`, "the mark to go");
  await brian.fetchAll();
  check("31 a message is not in the feed", !(await brian.feed()).includes("soup on Friday?"));
  await open(brian, "philLapsley");
  await said(brian, ["soup on Friday?"]);
  await brian.type(WRITE, "I will bring ");
  await brian.pickEmoji("🍞", "bread");
  await send(brian, "I will bring 🍞", true);
  check("31 an emoji from the picker is in the message", true);
  await brian.publish();
  await phil.fetchAll();
  await said(phil, ["soup on Friday?", "I will bring 🍞"]);
  check("31 Phil and Brian read each other, in the same order", true);
  await facet.fetchAll();
  check("31 facetcounter-test's feed is the same", (await facet.feed()) === unaware);
  await facet.press("Messages");
  await facet.sees("No messages yet.");
  check("31 and there is no message", true);

  await scenario(32, "Phil starts a group of three");
  await brian.press("Details of facetcounter-test");
  await brian.press("Remove", DIALOG);
  await brian.press("Remove and publish", DIALOG);
  await brian.until(
    `!document.querySelector('[aria-label="Details of facetcounter-test"]')`,
    "facetcounter-test to go",
  );
  await brian.profileOut();
  await start(phil, "soup for three?", ["brianKantor", "facetcounter-test"]);
  await phil.publish();
  const [forBrian, forFacet] = [
    "facetcounter-test (as philLapsley follows them) and philLapsley",
    "brianKantor (as phil follows them) and phil",
  ];
  await brian.fetchAll();
  await open(brian, forBrian);
  await say(brian, "bread for three", true);
  await brian.publish();
  await facet.fetchAll();
  await open(facet, forFacet);
  const all = ["soup for three?", "bread for three", "I have spoons"];
  await said(facet, all.slice(0, 2));
  check("32 facetcounter-test reads Brian, whom they do not follow", true);
  await say(facet, all[2]!, true);
  await facet.publish();
  for (const page of [brian, phil]) await page.fetchAll();
  await open(phil, "brianKantor and facetcounter-test");
  for (const page of [facet, brian, phil]) await said(page, all);
  check("32 all three have the same messages in the same order", true);
  // The text of a feed that is hidden behind another page has no line breaks, and differs from one that is shown.
  await facet.press("nntp2");
  await facet.until(`${TOP}?.checkVisibility()`, "the feed to show");
  check("32 Brian's posts are still not in the feed of facetcounter-test", (await facet.feed()) === unaware);
  await open(facet, forFacet);

  await facet.press("Stop reading", GROUP);
  await facet.until(`${DIALOG}?.innerText.includes("The others are not told")`, "the question");
  await facet.press("Stop reading", DIALOG);
  await facet.sees("You stopped reading this group.");
  await facet.sees("Everything is published");
  await say(brian, "and salt");
  await brian.publish();
  await facet.fetchAll();
  check("32 a group that is not read has no messages", (await facet.eval<string[]>(SAID)).length === 0);
  await facet.press("Read it again");
  await facet.fetchAll();
  await said(facet, [...all, "and salt"]);
  check("32 reading it again brings what came meanwhile", true);
}

function chromePath(): string {
  const usual = [
    chromeSetting(),
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
  ];
  const found = usual.find((p) => p !== undefined && fs.existsSync(p));
  if (found === undefined) throw new Error("no Chrome found. Set CHROME to its path.");
  return found;
}

/** Starts Chrome with no window and a profile of its own. Returns its DevTools address. */
async function startChrome(profile: string, started: ChildProcess[]): Promise<string> {
  const args = [
    "--headless=new",
    "--remote-debugging-port=0",
    `--user-data-dir=${profile}`,
    "--no-first-run",
    "about:blank",
  ];
  started.push(spawn(chromePath(), args, { stdio: "ignore", detached: true }));
  const file = path.join(profile, "DevToolsActivePort");
  for (const end = Date.now() + TIMEOUT; Date.now() < end; await sleep(100)) {
    const port = fs.existsSync(file) ? fs.readFileSync(file, "utf8").split("\n")[0] : undefined;
    if (port) return `http://127.0.0.1:${port}`;
  }
  throw new Error("Chrome did not start");
}

/** Starts everyone's app on the branch, empty when it is new. Returns each user's address. */
async function startApps(
  branch: string,
  users: readonly string[],
  started: ChildProcess[],
  newer: readonly string[] = [],
): Promise<string[]> {
  const args = ["--no-open", "--branch", branch, "--empty", ...newer.flatMap((user) => ["--newer", user]), ...users];
  const sim = spawn(path.join(root, "scripts/sim.sh"), args, {
    env: { ...process.env, PORT: String(walkthroughPort()) },
    stdio: ["ignore", "pipe", "pipe"],
    detached: true,
  });
  started.push(sim);
  let out = "";
  let exited = false;
  for (const stream of [sim.stdout, sim.stderr]) stream.on("data", (d: Buffer) => (out += d.toString()));
  sim.on("exit", () => (exited = true));
  for (const end = Date.now() + TIMEOUT * 2; Date.now() < end; await sleep(100)) {
    if (exited) break;
    const urls = users.map((u) => new RegExp(`^\\[${u}\\] open (http\\S+)$`, "m").exec(out)?.[1]);
    if (urls.every((u) => u !== undefined)) return urls;
  }
  throw new Error(`the app did not start:\n${out}`);
}

const { values } = parseArgs({
  options: {
    smoke: { type: "boolean", default: false },
    branch: { type: "string" },
    keep: { type: "boolean", default: false },
  },
});

// Before anything else: each scenario() is a heading of docs/walkthrough.md, and each heading has one.
const HEADINGS = headings(fs.readFileSync(path.join(root, "docs/walkthrough.md"), "utf8"));
const named = mismatches(HEADINGS, scenariosIn(fs.readFileSync(fileURLToPath(import.meta.url), "utf8")));
if (named.length > 0) {
  for (const wrong of named) console.log(`FAIL ${wrong}`);
  process.exit(1);
}

// Each has a branch of its own, so that one that failed and was kept does not stop the other.
const branch = values.branch ?? (values.smoke ? "smoke" : "walkthrough");
const experiment = (...args: string[]) =>
  spawnSync(process.execPath, [path.join(root, "scripts/experiment.ts"), ...args], { encoding: "utf8" });

const where = experiment("dir", branch);
if (where.status !== 0) {
  process.stderr.write(where.stderr);
  process.exit(2);
}
if (fs.existsSync(where.stdout.trim())) {
  console.error(`There is already an experiment ${branch}. Run "npm run experiment -- reset ${branch}" first.`);
  process.exit(1);
}

const git = (...args: string[]) => spawnSync("git", args, { cwd: root, encoding: "utf8" }).stdout.trim();
const log = new RunLog({
  branch: git("rev-parse", "--abbrev-ref", "HEAD"),
  commit: git("rev-parse", "HEAD"),
  smoke: values.smoke,
});
const logFile = newLogFile(walkthroughLogDir(), new Date(log.record().started));

const temp = fs.mkdtempSync(path.join(os.tmpdir(), "nntp2-walkthrough-"));
/** Everyone's apps. */
const apps: ChildProcess[] = [];
const chrome: ChildProcess[] = [];
function stop(started: ChildProcess[]): void {
  for (const child of started.splice(0)) {
    try {
      // Its whole group: the servers the script started, and Chrome's helpers.
      process.kill(-child.pid!, "SIGTERM");
    } catch {
      // It is already gone.
    }
  }
}
function stopAll(): void {
  stop(apps);
  stop(chrome);
}
process.on("SIGINT", () => {
  stopAll();
  log.finish("stopped");
  writeLog(logFile, log.record());
  process.exit(130);
});

const USERS = values.smoke ? ["brianKantor", "philLapsley"] : ["me", "brianKantor", "philLapsley"];
const pages: Page[] = [];

/** The calls every page made since the last time. */
async function everyonesCalls(): Promise<Call[]> {
  const calls: Call[] = [];
  for (const page of pages) calls.push(...(await page.calls()));
  return calls;
}

/**
 * Starts the scenario with this number and title in docs/walkthrough.md, and
 * ends the one before it. The log is written each time, so that a run that is
 * killed leaves what it had.
 */
async function scenario(number: number, title: string): Promise<void> {
  const wrong = wrongName(HEADINGS, { number, title });
  if (wrong !== undefined) throw new Error(wrong);
  log.begin(number, title, await everyonesCalls());
  writeLog(logFile, log.record());
}

async function restart(newer: readonly string[]): Promise<void> {
  // A page left open would keep asking for a server that is gone.
  for (const page of pages) await page.go("about:blank");
  stop(apps);
  // The ports have to be free again.
  await sleep(2000);
  const urls = await startApps(branch, USERS, apps, newer);
  for (const [i, page] of pages.entries()) await page.go(urls[i]!);
  for (const page of pages) await page.sees(`branch ${branch}`);
}

/** Where Chrome answers, once it runs. */
let browser = "";

/**
 * Starts nntp2 for facetcounter-test on the same branch with their key and an
 * empty directory. The page has another port, and so nothing in its browser.
 */
async function setUpAgain(): Promise<Page> {
  const settings = JSON.parse(fs.readFileSync(path.join(where.stdout.trim(), "me/local.json"), "utf8")) as {
    identity: { keyFile: string };
  };
  // After those that sim.sh gives to the simulated users.
  const port = walkthroughPort() + 20;
  const dir = path.join(temp, "again");
  const env = {
    ...process.env,
    PORT: String(port),
    NNTP2_BRANCH: branch,
    NNTP2_KEY_FILE: settings.identity.keyFile,
    NNTP2_ME_DIR: path.join(dir, "me"),
    NNTP2_CONNECTIONS_DIR: path.join(dir, "connections"),
    NNTP2_GHOSTS_DIR: path.join(dir, "ghosts"),
    NNTP2_MEMBERS_DIR: path.join(dir, "members"),
    NNTP2_HOSTING_DIR: path.join(dir, "hosting"),
  };
  const url = `http://localhost:${port}`;
  apps.push(
    spawn(process.execPath, [path.join(root, "app/server.ts")], { cwd: root, env, stdio: "ignore", detached: true }),
  );
  for (const end = Date.now() + TIMEOUT; ; await sleep(100)) {
    if (
      await fetch(url).then(
        (r) => r.ok,
        () => false,
      )
    )
      break;
    if (Date.now() > end) throw new Error("the app that is set up again did not start");
  }
  const page = await Page.open("facetcounter-test, set up again", browser, url);
  pages.push(page);
  return page;
}

try {
  const urls = await startApps(branch, USERS, apps);
  browser = await startChrome(path.join(temp, "chrome"), chrome);
  for (const [i, user] of USERS.entries()) {
    pages.push(await Page.open(user === "me" ? "facetcounter-test" : user, browser, urls[i]!));
  }
  for (const page of pages) await page.sees(`branch ${branch}`);
  const [phil, brian, facet] = pages.toReversed() as [Page, Page, Page?];
  const lines = await firstScenarios(pages, brian, phil);
  if (facet !== undefined) await laterScenarios(facet, brian, phil, lines, await writeFiles(temp), restart, setUpAgain);
  // The last scenario ends here. The errors in the pages are of the whole run.
  log.end(await everyonesCalls());
  for (const page of pages)
    check(
      `${page.name}: no errors in the page${page.errors.map((e) => `\n     ${e}`).join("")}`,
      page.errors.length === 0,
    );
} catch (e) {
  check(e instanceof Error ? e.message : String(e), false);
}
log.end(await everyonesCalls());
writeLog(logFile, log.record());
if (failures > 0) {
  for (const page of pages) {
    const file = path.join(temp, `${page.name}.png`);
    await page.screenshot(file).then(
      () => console.log(`screenshot: ${file}`),
      () => undefined,
    );
  }
}
stopAll();
await sleep(1000);

if (failures === 0) console.log(values.smoke ? "\nScenarios 2 and 3 passed." : "\nEvery scenario passed.");
else console.log(`\n${failures} failed.`);
if (failures === 0 && !values.keep) {
  const done = experiment("reset", branch);
  process.stdout.write(done.stdout + done.stderr);
  if (done.status !== 0) failures++;
  fs.rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
} else if (fs.existsSync(where.stdout.trim())) {
  console.log(`Kept. To delete it: npm run experiment -- reset ${branch}`);
}
log.finish(failures === 0 ? "passed" : "failed");
writeLog(logFile, log.record());
const shown = path.relative(process.cwd(), logFile);
console.log(`\nLog: ${shown.startsWith("..") ? logFile : shown}`);
for (const line of summary(log.record())) console.log(line);
process.exit(failures === 0 ? 0 : 1);
