/**
 * The supernova of `site/Nova.tsx`: fire grows out of the flame over the whole
 * window, and throws every word on the page off it. Nothing moves inwards or
 * backwards. When the pointer leaves, the blast ends and the page fades in.
 */

/** Two people with their arms and legs out, seen as shadows. */
const BODIES = [
  "M0-9a2.6 2.6 0 1 0 .01 0M0-3L0 4M0-1L-7-5M0-1L6 1M0 4L-5 10M0 4L6 8",
  "M0-9a2.6 2.6 0 1 0 .01 0M0-3L1 4M0-1L-6 3M0-1L7-6M1 4L-3 11M1 4L7 5",
];
const PEOPLE = 9;
/** The fireball is a picture of this many pixels, which the graphics card enlarges. Drawing it large stalls the page. */
const BALL = 400;

/** An exponential curve: the speed grows by the same factor in every moment, e^k in all. */
function exponential(k: number): string {
  const steps = Array.from({ length: 41 }, (_, i) => (Math.expm1((k * i) / 40) / Math.expm1(k)).toFixed(5));
  return `linear(${steps.join(",")})`;
}

/** A circle with a ragged edge, for `clip-path`. */
function ragged(): string {
  const points = Array.from({ length: 72 }, (_, i) => {
    const angle = (i * Math.PI) / 36;
    const r = 43 + 4 * Math.sin(i * 2.6) + 3 * Math.sin(i * 1.1);
    return `${(50 + r * Math.cos(angle)).toFixed(1)}% ${(50 + r * Math.sin(angle)).toFixed(1)}%`;
  });
  return `polygon(${points.join(",")})`;
}

interface Word {
  readonly text: string;
  readonly box: DOMRect;
  readonly css: CSSStyleDeclaration;
}

/** Every word of the page that is in the window, and where it is. */
function wordsInView(): Word[] {
  const words: Word[] = [];
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, (node) =>
    node.parentElement?.closest("script, style, noscript, svg") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT,
  );
  for (let node = walk.nextNode(); node !== null; node = walk.nextNode()) {
    // Text in a closed `<details>` still has a place in the window.
    if (!node.parentElement!.checkVisibility({ visibilityProperty: true })) continue;
    const css = getComputedStyle(node.parentElement!);
    const range = document.createRange();
    for (const match of node.textContent!.matchAll(/\S+/g)) {
      range.setStart(node, match.index);
      range.setEnd(node, match.index + match[0].length);
      const box = range.getBoundingClientRect();
      if (box.width > 0 && box.bottom > 0 && box.top < innerHeight) words.push({ text: match[0], box, css });
    }
  }
  return words;
}

/** Ends the blast that is running, if one is. */
let end: (() => void) | undefined;

/** Lets the blast finish, and brings the page back. */
export function settle(): void {
  end?.();
}

/** Blows the page away from `flame`, until `settle`. Does nothing for a visitor who asked for less motion. */
export function blast(flame: Element): void {
  if (end !== undefined || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const star = flame.getBoundingClientRect();
  const cx = star.x + star.width / 2;
  const cy = star.y + star.height / 2;
  const reach = Math.hypot(innerWidth, innerHeight);
  const words = wordsInView();
  const sky = document.createElement("div");
  sky.className = "nova-sky";
  sky.setAttribute("aria-hidden", "true");
  const moves: Animation[] = [];
  const add = (element: HTMLElement | SVGElement, frames: Keyframe[], timing: KeyframeAnimationOptions): void => {
    sky.append(element);
    moves.push(element.animate(frames, { fill: "both", ...timing }));
  };

  const ball = document.createElement("div");
  ball.className = "fireball";
  Object.assign(ball.style, {
    left: `${cx - BALL / 2}px`,
    top: `${cy - BALL / 2}px`,
    width: `${BALL}px`,
    height: `${BALL}px`,
    clipPath: ragged(),
  });
  add(ball, [{ transform: `scale(${star.width / BALL})` }, { transform: `scale(${(reach * 3.1) / BALL})` }], {
    duration: 800,
    easing: exponential(4.94),
  });
  add(ball, [{ opacity: 1 }, { opacity: 1, offset: 0.8 }, { opacity: 0 }], { duration: 1020 });

  for (let i = 0; i < PEOPLE; i++) {
    const person = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    const body = document.createElementNS("http://www.w3.org/2000/svg", "path");
    const angle = ((i * 40 + 17) * Math.PI) / 180;
    const size = 34 + ((i * 29) % 40);
    const turn = (i % 2 === 1 ? 1 : -1) * (300 + i * 60);
    person.setAttribute("viewBox", "-12 -14 24 28");
    body.setAttribute("d", BODIES[i % BODIES.length]!);
    person.append(body);
    Object.assign(person.style, {
      left: `${cx - size / 2}px`,
      top: `${cy - size / 2}px`,
      width: `${size}px`,
      height: `${size}px`,
    });
    const away = `translate(${Math.cos(angle) * reach * 0.75}px, ${Math.sin(angle) * reach * 0.75}px)`;
    add(
      person,
      [
        { transform: "scale(0.1)", opacity: 0 },
        { opacity: 0.55, offset: 0.25 },
        { opacity: 0.4, offset: 0.7 },
        { transform: `${away} rotate(${turn}deg) scale(1.9)`, opacity: 0 },
      ],
      { duration: 840, delay: 120, easing: exponential(4.46) },
    );
  }

  words.forEach(({ text, box, css }, i) => {
    const word = document.createElement("span");
    word.textContent = text;
    Object.assign(word.style, {
      left: `${box.x}px`,
      top: `${box.y}px`,
      font: css.font,
      lineHeight: `${box.height}px`,
      color: css.color,
      letterSpacing: css.letterSpacing,
      textTransform: css.textTransform,
    });
    const x = box.x + box.width / 2 - cx;
    const y = box.y + box.height / 2 - cy;
    const distance = Math.hypot(x, y) || 1;
    const spin = Math.sin(i * 2.4);
    const far = reach * (0.8 + 0.35 * Math.abs(Math.cos(i * 1.7)));
    const dx = (x / distance + spin * 0.18) * far;
    const dy = (y / distance + Math.cos(i * 3.1) * 0.18) * far;
    add(
      word,
      [
        { transform: "none" },
        { transform: `translate(${dx}px, ${dy}px) rotate(${spin * 540}deg) scale(${1.2 + Math.abs(spin) * 1.4})` },
      ],
      { duration: 760, delay: distance * 0.2, easing: exponential(4.77) },
    );
  });

  const page = [...document.querySelectorAll<HTMLElement>("body > header, body > main, body > footer")];
  for (const part of page) part.style.opacity = "0";
  document.body.append(sky);

  let ending = false;
  const finish = async (): Promise<void> => {
    if (ending) return;
    ending = true;
    await Promise.allSettled(moves.map((move) => move.finished));
    sky.remove();
    for (const part of page) {
      part.style.opacity = "";
      part.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 250 });
    }
    removeEventListener("scroll", settle);
    removeEventListener("keydown", escape);
    removeEventListener("pagehide", settle);
    end = undefined;
  };
  end = () => void finish();
  addEventListener("scroll", settle);
  addEventListener("keydown", escape);
  // A browser keeps the page as it was for its Back button, and it must not be blown away then.
  addEventListener("pagehide", settle);
}

function escape(event: KeyboardEvent): void {
  if (event.key === "Escape") settle();
}
