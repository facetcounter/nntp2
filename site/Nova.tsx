/**
 * Words that say what it means when someone else has a private key, beside a
 * flame that blows the page away under the pointer or a touch. The styles are
 * under `.nova` in `site/style.css`, and the blast is in `site/blast.ts`. Use
 * it wherever the site says that a copied or leaked private key is out for
 * good, and nowhere else.
 */
import { type CSSProperties, useEffect, useId } from "react";
import { blast, settle } from "./blast.ts";
import { SignLink } from "./SignLink.tsx";

/** Custom properties, which the type of `style` does not know. */
const vars = (of: Record<string, string | number>) => of as CSSProperties;

interface Ring {
  readonly licks: number;
  readonly radius: number;
  readonly length: number;
  readonly width: number;
  /** Seconds to go round once, and which way. */
  readonly time: number;
  readonly turn: number;
  /** Degrees by which the first lick is turned. */
  readonly from: number;
}
const RINGS: Ring[] = [
  { licks: 17, radius: 11, length: 7, width: 3.4, time: 21, turn: 360, from: 0 },
  { licks: 12, radius: 10.5, length: 5.5, width: 4, time: 14, turn: -360, from: 11 },
];

/** One lick of flame, pointing up from the centre. */
function lick({ radius: r, length: l, width: w }: Ring): string {
  const base = -r * 0.8;
  return [
    `M${-w} ${base}`,
    `C${-w * 1.1} ${-r - l * 0.5} ${-w * 0.2} ${-r - l * 0.6} ${w * 0.35} ${-r - l}`,
    `C${w * 1.1} ${-r - l * 0.7} ${w * 1.2} ${-r - l * 0.2} ${w} ${base}Z`,
  ].join("");
}

function Flame() {
  const fire = useId();
  // If the flame goes while the page is blown away, nothing else would bring the page back.
  useEffect(() => settle, []);
  return (
    <svg
      className="flame"
      viewBox="-20 -20 40 40"
      aria-hidden
      onPointerEnter={(event) => blast(event.currentTarget)}
      onPointerLeave={settle}
    >
      <radialGradient id={fire} gradientUnits="userSpaceOnUse" cx="0" cy="0" r="20">
        <stop offset="0" stopColor="#fff" />
        <stop offset="0.22" stopColor="var(--idea)" />
        <stop offset="0.5" stopColor="var(--brian)" />
        <stop offset="0.74" stopColor="var(--secret)" />
        <stop offset="1" stopColor="var(--secret)" stopOpacity="0" />
      </radialGradient>
      {/* What the pointer touches, which stays the same size while the flame pulses. */}
      <rect className="touch" x="-26" y="-26" width="52" height="52" />
      <g className="burning">
        {RINGS.map((ring) => (
          <g key={ring.licks} className="ring" style={vars({ "--time": `${ring.time}s`, "--turn": `${ring.turn}deg` })}>
            {Array.from({ length: ring.licks }, (_, i) => (
              <path
                key={i}
                className="lick"
                d={lick(ring)}
                fill={`url(#${fire})`}
                style={vars({
                  "--a": `${(i * 360) / ring.licks + ring.from}deg`,
                  "--t": `${0.8 + ((i * 37 + ring.from) % 10) / 12}s`,
                  "--d": `${-((i * 53) % 17) / 10}s`,
                })}
              />
            ))}
          </g>
        ))}
        <circle r="13" fill={`url(#${fire})`} />
      </g>
    </svg>
  );
}

export function Nova({ text }: { text: string }) {
  const words = text.split(" ");
  const last = words.length - 1;
  // --p is how near the flame a word is: 1 beside it, and a quarter less for each word before that.
  const hot = (i: number) => (
    <span className="hot" style={vars({ "--p": (0.75 ** (last - i)).toFixed(2) })}>
      {words[i]}
    </span>
  );
  return (
    <SignLink to="exposed" sign="nova">
      {words.slice(0, last).map((_, i) => (
        <span key={i}>{hot(i)} </span>
      ))}
      <span className="beside">
        {hot(last)}
        <Flame />
      </span>
    </SignLink>
  );
}
