/**
 * Words that say what losing a private key means, pulled into a black hole.
 * The styles are under `.doom` in `site/style.css`. Use it wherever the site
 * says that a lost key is gone for good, and nowhere else.
 */
import { type CSSProperties, useId } from "react";
import { SignLink } from "./SignLink.tsx";

/** Custom properties, which the type of `style` does not know. */
const vars = (of: Record<string, string | number>) => of as CSSProperties;
/** How long a fall takes, where in it the group starts, and how many times it goes round. */
const orbit = (t: number, d: number, n: number) => vars({ "--t": `${t}s`, "--d": `${d}s`, "--n": n });

/** The number of the last letter. The styles count the pull from it. */
const LAST = 25;

export function Doom({ text }: { text: string }) {
  const dark = useId();
  const words = text.split(" ");
  const before = words.map((_, i) => words.slice(0, i).join("").length);
  const first = LAST + 1 - words.join("").length;
  return (
    <SignLink to="lost" sign="doom">
      {words.map((word, i) => (
        <span key={i}>
          <span className="w">
            {[...word].map((letter, j) => (
              <span key={j} className="l" style={vars({ "--k": first + before[i]! + j })}>
                {letter}
              </span>
            ))}
          </span>{" "}
        </span>
      ))}
      <svg className="hole" viewBox="-24 -24 48 48" aria-hidden>
        {/* The only part the pointer can touch: a square twice as wide as the hole is when small. */}
        <rect className="touch" x="-48" y="-48" width="96" height="96" />
        <g className="grow">
          <radialGradient id={dark}>
            <stop offset="0.25" stopColor="#000" />
            <stop offset="1" stopColor="#000" stopOpacity="0" />
          </radialGradient>
          {/* A group is one trajectory. Each shape in it is a circle or an ellipse whose
              dashes are several streaks, and a dash of 0.1 with a wide stroke is a round
              body. `orbit` says how it falls. */}
          <g className="more">
            <circle r="175" fill={`url(#${dark})`} />
            <g className="fall" style={orbit(5, -1, 3)}>
              <circle r="118" stroke="var(--you)" strokeWidth="2" strokeDasharray="60 200 20 150 90 4000" />
              <circle r="88" stroke="var(--idea)" strokeWidth="3" strokeDasharray="170 120 40 4000" />
              <circle r="64" stroke="var(--public)" strokeWidth="1.5" strokeDasharray="25 140 50 4000" />
            </g>
            <g className="fall" style={orbit(1.4, -0.5, 2)}>
              <circle r="100" stroke="var(--ink)" strokeWidth="1.5" strokeDasharray="36 250 14 4000" />
              <circle r="70" stroke="var(--idea)" strokeWidth="1" strokeDasharray="22 4000" />
            </g>
            <g className="fall" style={orbit(8, -5, 4)}>
              <circle r="104" stroke="var(--secret)" strokeWidth="5" strokeDasharray="110 180 30 4000" />
              <circle r="96" stroke="var(--brian)" strokeWidth="16" strokeDasharray="0.1 300 0.1 4000" />
              <circle r="72" stroke="var(--phil)" strokeWidth="10" strokeDasharray="0.1 4000" />
            </g>
            <g className="fall" style={orbit(2.8, -2, 2)}>
              <circle r="140" stroke="var(--phil)" strokeWidth="2" strokeDasharray="48 300 80 4000" />
              <circle r="80" stroke="var(--accent)" strokeWidth="2" strokeDasharray="45 200 12 4000" />
            </g>
            {/* An outlier: far out and lopsided. */}
            <g className="fall" style={orbit(11, -3, 3)}>
              <ellipse
                cx="70"
                rx="190"
                ry="90"
                stroke="var(--accent)"
                strokeWidth="2"
                pathLength="100"
                strokeDasharray="9 40 3 48"
              />
            </g>
            {/* On ellipses with the hole at one focus. */}
            <g className="fall" style={orbit(5, -3, 2)}>
              <ellipse
                cx="113"
                rx="120"
                ry="40"
                stroke="var(--phil)"
                strokeWidth="2.5"
                pathLength="100"
                strokeDasharray="12 38 4 46"
              />
            </g>
            <g className="fall" style={orbit(7, -1, 2)}>
              <ellipse
                cx="121"
                rx="140"
                ry="70"
                stroke="var(--you)"
                strokeWidth="3"
                pathLength="100"
                strokeDasharray="16 30 5 49"
              />
            </g>
            <circle className="wave" r="9" />
          </g>
          <g className="fall" style={orbit(3.6, -1, 3)}>
            <circle r="46" stroke="var(--idea)" strokeWidth="2.5" strokeDasharray="50 60 8 90 26 4000" />
            <circle r="30" stroke="var(--brian)" strokeWidth="4" strokeDasharray="20 70 0.1 4000" />
          </g>
          <g className="fall" style={orbit(1.5, -0.6, 2)}>
            <circle r="38" stroke="var(--ink)" strokeWidth="1" strokeDasharray="14 100 22 4000" />
          </g>
          <g className="fall" style={orbit(5.5, -3, 4)}>
            <circle r="42" stroke="var(--accent)" strokeWidth="7" strokeDasharray="0.1 130 0.1 4000" />
            <circle r="34" stroke="var(--secret)" strokeWidth="1.5" strokeDasharray="70 60 18 4000" />
          </g>
          <g className="fall" style={orbit(2.6, -2, 2)}>
            <circle r="50" stroke="var(--you)" strokeWidth="2" strokeDasharray="18 120 40 4000" />
            <circle r="26" stroke="var(--phil)" strokeWidth="3" strokeDasharray="30 4000" />
          </g>
          <g className="fall" style={orbit(4, -2, 2)}>
            <ellipse
              cx="33"
              rx="40"
              ry="22"
              stroke="var(--accent)"
              strokeWidth="1.5"
              pathLength="100"
              strokeDasharray="14 40 5 41"
            />
          </g>
          <g className="fall" style={orbit(4.5, -3.5, 2)}>
            <ellipse
              cx="47"
              rx="50"
              ry="18"
              stroke="var(--brian)"
              strokeWidth="2"
              pathLength="100"
              strokeDasharray="10 90"
            />
          </g>
          <circle className="horizon" r="9" />
        </g>
      </svg>
    </SignLink>
  );
}
