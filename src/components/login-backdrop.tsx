/**
 * Login backdrop — a faint topographic map with one route traced across it,
 * under two slow accent glows. Pure SVG + CSS: no images or animation JS.
 * Contours are generated deterministically so the server and the browser
 * render the same lines.
 */

const WIDTH = 1600;
const HEIGHT = 1000;

/** One wavy contour: a sum of two sines, smoothed into a polyline path. */
function contour(index: number) {
  const baseY = 60 + index * 46;
  const phase = index * 0.7;
  const amp = 18 + (index % 5) * 6;
  const points: string[] = [];
  for (let x = -40; x <= WIDTH + 40; x += 40) {
    const y =
      baseY +
      Math.sin(x / 210 + phase) * amp +
      Math.sin(x / 97 + phase * 1.9) * (amp / 3);
    points.push(`${x},${y.toFixed(1)}`);
  }
  return `M${points.join(" L")}`;
}

const CONTOURS = Array.from({ length: 21 }, (_, i) => contour(i));

/** The route: a long, gently climbing line with a few switchbacks. */
const ROUTE =
  "M-20,820 C180,760 260,640 420,660 S640,780 780,640 S980,420 1120,470 S1360,560 1460,360 S1580,180 1640,150";

export function LoginBackdrop() {
  return (
    <div aria-hidden="true" className="login-backdrop">
      <div className="login-glow login-glow-a" />
      <div className="login-glow login-glow-b" />
      <svg
        className="login-topo"
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        preserveAspectRatio="xMidYMid slice"
      >
        {CONTOURS.map((d, i) => (
          <path
            key={i}
            d={d}
            fill="none"
            stroke="var(--accent)"
            strokeWidth={i % 4 === 0 ? 1.2 : 0.7}
            strokeOpacity={i % 4 === 0 ? 0.16 : 0.08}
          />
        ))}
        <path
          className="login-route"
          d={ROUTE}
          fill="none"
          stroke="var(--accent)"
          strokeWidth={2}
          strokeLinecap="round"
          strokeOpacity={0.55}
        />
        <circle cx={1460} cy={360} r={5} fill="var(--accent)" fillOpacity={0.8} />
        <circle cx={1460} cy={360} r={12} fill="none" stroke="var(--accent)" strokeOpacity={0.35} />
      </svg>
      <div className="login-vignette" />
    </div>
  );
}
