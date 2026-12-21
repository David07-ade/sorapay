import Link from "next/link";
import { CLOUD } from "./air.tsx";

const Plane = ({ n, label }: { n: number; label: string }) => (
  <g className={`plane plane-${n}`}>
    <g className="trail">{[1, 2, 3, 4, 5, 6].map((i) => <circle key={i} cx={-24 - i * 17} r="2.600" opacity={1 - i * 0.14} />)}</g>
    <path d="M34 0L-26 -23L-12 0z" className="wing" /><path d="M34 0L-26 23L-12 0z" className="under" /><path d="M-12 0L34 0L-21 7z" fill="#ff7a45" />
    <g className="tag"><rect x={-(label.length * 4.9 + 11)} y="-60" width={label.length * 9.8 + 22} height="30" rx="8" /><text y="-39.500" textAnchor="middle">{label}</text></g>
  </g>
);
const PUFFS = [[-60, 0.95, 3.2], [230, 0.78, 2.5], [520, 1.02, 3.5], [900, 0.8, 2.8], [1190, 1, 3.3]];

/** Above the clouds: a one-cent test flies ahead, and the pay follows. The light theme is day, the dark one night. */
export function Hero() {
  return (
    <section className="hero">
      <div className="hero-art" aria-hidden="true">
        <div className="hero-sun" />
        <svg viewBox="0 0 1440 760" preserveAspectRatio="xMaxYMax slice">
          <g className="bank back">{PUFFS.map(([x, , size], i) => <path key={i} d={CLOUD} transform={`translate(${x - 90} ${690 - size * 52}) scale(${size})`} />)}</g>
          <Plane n={1} label="1 cent test" /><Plane n={2} label="Ada, $500" /><Plane n={3} label="Ben, $400" />
          <g className="bank fore">{PUFFS.map(([x, y, size], i) => <path key={i} d={CLOUD} transform={`translate(${x} ${770 - size * 38 * y}) scale(${size * 1.15})`} />)}</g>
        </svg>
      </div>
      <div className="hero-words">
        <h1>Payday, rehearsed.</h1>
        <p className="lead">SoraPay checks that every worker can be paid days before payday, brings the money over, and pays everyone on time. Its agent runs payroll but can never take the money.</p>
        <p className="row"><Link className="go" href="/app">Open the app</Link><a className="plain" href="#payday">See how it works</a></p>
      </div>
    </section>
  );
}
