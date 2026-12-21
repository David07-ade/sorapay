"use client";
import { useSyncExternalStore } from "react";
import { Icon } from "./icons.tsx";

// The picture SoraPay explains itself with. Money waits on an island (Arc) across the water from a vault
// (the contract on Stellar), and each worker is a house whose window lights up once it can be paid.
export type House = "dark" | "lit" | "warn" | "paid" | "held";
export type Flight = { key: string; kind: "cent" | "pay" | "note" | "balloon"; to: number; bounce?: boolean; p: number };
type Point = [number, number];

const WIDE = { w: 1200, h: 520, ground: 432, arc: 140, vault: 470, houses: [750, 905, 1060], s: 1, peak: 250, text: 21 };
const NARROW = { w: 520, h: 430, ground: 350, arc: 62, vault: 200, houses: [314, 392, 470], s: 0.7, peak: 190, text: 21 };

const query = "(max-width: 760px)";
const listen = (f: () => void) => { const m = matchMedia(query); m.addEventListener("change", f); return () => m.removeEventListener("change", f); };
export const useNarrow = () => useSyncExternalStore(listen, () => matchMedia(query).matches, () => false);

export const clamp = (n: number, a = 0, b = 1) => Math.max(a, Math.min(b, n));
export const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
const mix = (a: string, b: string, t: number) => {
  const at = (h: string, i: number) => parseInt(h.slice(1 + i * 2, 3 + i * 2), 16);
  return `rgb(${[0, 1, 2].map((i) => Math.round(at(a, i) + (at(b, i) - at(a, i)) * t)).join(" ")})`;
};
const along = (a: Point, c: Point, b: Point, t: number): Point => [0, 1].map((i) => (1 - t) ** 2 * a[i] + 2 * t * (1 - t) * c[i] + t * t * b[i]) as Point;

/** The sky, the sun and the town. `day` runs from 0, the middle of the night, to 1, midday on payday. */
export function Town({ day, houses, flights = [], sign, names, label }: { day: number; houses: House[]; flights?: Flight[]; sign: string; names: string[]; label: string }) {
  const k = useNarrow() ? NARROW : WIDE;
  const light = clamp((day - 0.2) / 0.7), { ground: g, s } = k;
  const wall = mix("#33556f", "#ffffff", light), shade = mix("#1b3850", "#c4d9e8", light), roof = mix("#0f2a3f", "#2b5876", light), land = mix("#0a1c2b", "#17405c", light), sea = mix("#123650", "#6db4dd", light), far = mix("#12304a", "#8fc3e2", light);
  const vaultTop: Point = [k.vault, g - 118 * s];
  const style = { "--day": day, "--dawn": clamp((day - 0.12) / 0.4), "--noon": clamp((day - 0.6) / 0.4), "--stars": 1 - clamp(day / 0.7) } as React.CSSProperties;
  return (
    <div className="town" style={style} role="img" aria-label={label}>
      <div className="dawn" /><div className="noon" /><div className="stars" /><div className="moon" />
      <svg viewBox={`0 0 ${k.w} ${k.h}`} preserveAspectRatio="xMidYMax meet" fontSize={k.text}>
        <circle cx={k.w * 0.62} cy={g + 88 * s + 14 - clamp(day - 0.16) * k.h * 0.9} r={78 * s} fill="#ff7a45" />
        <path d={`M-3000 ${g} L-3000 ${g - 60} Q ${k.w * 0.1} ${g - 150} ${k.w * 0.34} ${g - 40} T ${k.w * 0.8} ${g - 70} T 4000 ${g - 60} V${g + 90} H-3000z`} fill={far} />
        <rect x={-3000} y={g - 2} width={8000} height={400} fill={sea} />
        {[0, 1, 2].map((i) => <path key={i} d={`M${-600 + i * 40} ${g + 22 + i * 17}H${k.vault - 100 * s}`} stroke="#fff" strokeOpacity=".22" strokeWidth="2.500" strokeDasharray={`${46 + i * 20} ${90 - i * 14}`} className="wave" />)}
        <path d={`M${k.arc - 78 * s} ${g + 16}q${10 * s} ${-26 * s} ${78 * s} ${-26 * s}t${78 * s} ${26 * s}z`} fill={land} />
        <path d={`M${k.vault - 104 * s} ${g + 200}q${-6 * s} -196 ${46 * s} -200H4000V${g + 200}z`} fill={land} />
        {/* the island where the business keeps its dollars */}
        <g transform={`translate(${k.arc} ${g - 8 * s}) scale(${s})`}>
          <rect x="-40" y="-52" width="80" height="50" rx="5" fill={wall} /><path d="M-48 -52h96l-14 -20h-68z" fill={roof} /><rect x="-11" y="-28" width="22" height="26" rx="3" fill={shade} />
        </g>
        {/* the vault */}
        <g transform={`translate(${k.vault} ${g}) scale(${s})`}>
          <rect x="-70" y="-116" width="140" height="116" rx="12" fill={wall} /><rect x="-58" y="-104" width="116" height="92" rx="8" fill={shade} />
          <circle cy="-58" r="33" fill={roof} /><circle cy="-58" r="24" fill="none" stroke="#fff" strokeOpacity=".75" strokeWidth="3" /><path d="M0 -76v36M-18 -58h36" stroke="#fff" strokeOpacity=".75" strokeWidth="3.500" strokeLinecap="round" /><circle cy="-58" r="6" fill="#ff7a45" />
        </g>
        <g transform={`translate(${k.vault} ${g - 122 * s})`}><rect x={-(sign.length * 6.5 + 12)} y="-31" width={sign.length * 13 + 24} height="32" rx="8" fill="#081521" fillOpacity=".86" /><text y="-8" textAnchor="middle" fill="#fff" fontWeight="700">{sign}</text></g>
        {k.houses.map((x, i) => {
          const h = houses[i], on = h === "lit" || h === "paid";
          return (
            <g key={i} transform={`translate(${x} ${g})`}>
              <g transform={`scale(${s})`}>
                <rect x="26" y="-108" width="13" height="34" fill={roof} /><rect x="-44" y="-68" width="88" height="68" rx="4" fill={wall} /><path d="M-55 -64L0 -112 55 -64z" fill={roof} strokeLinejoin="round" stroke={roof} strokeWidth="5" />
                <rect x="-32" y="-34" width="22" height="34" rx="3" fill={shade} />
                {on && <circle cx="17" cy="-32" r="34" fill="#ffb27d" opacity={0.32 * (1 - light) + 0.1} />}
                <rect x="2" y="-46" width="30" height="27" rx="3" fill={on ? "#ff9a63" : "#0c2436"} className="window" /><path d="M17 -46v27M2 -32.500h30" stroke={wall} strokeWidth="2.500" />
              </g>
              <text y={27} textAnchor="middle" fill="#fff" fontWeight="600">{names[i]}</text>
              {h !== "dark" && (
                <g className="badge" key={h} transform={`translate(0 ${-140 * s})`}><g className="pop">
                  <circle r="17" stroke="#fff" strokeWidth={h === "paid" ? 3 : 0} fill={h === "warn" || h === "held" ? "#ffd9c4" : h === "paid" ? "#ff7a45" : "#fff"} />
                  {h === "warn" || h === "held" ? <path d="M0 -8v9M0 7.500v.5" stroke="#8a3208" strokeWidth="3.600" strokeLinecap="round" /> : <path d="M-7 .5l5 5L7.500 -5.500" fill="none" stroke="#0e2233" strokeWidth="3.400" strokeLinecap="round" strokeLinejoin="round" />}
                </g></g>
              )}
            </g>
          );
        })}
        {flights.map((f) => {
          if (f.p <= 0 || f.p >= 1) return null;
          const balloon = f.kind === "balloon";
          const from: Point = balloon ? [k.arc, g - 74 * s] : [vaultTop[0], vaultTop[1] - 14];
          const to: Point = balloon ? [k.vault, g - 142 * s] : [k.houses[f.to], g - 96 * s];
          const top: Point = [(from[0] + to[0]) / 2, g - k.peak * (balloon ? 1.1 : 1.35)];
          const q = f.bounce ? 1 - Math.abs(2 * f.p - 1) : f.p, back = f.bounce && f.p > 0.5;
          const [x, y] = along(from, top, to, ease(q)), [nx, ny] = along(from, top, to, clamp(ease(q) + 0.01));
          return (
            <g key={f.key}>
              {!balloon && Array.from({ length: 16 }, (_, i) => (i + 1) / 17).filter((t) => t < ease(q)).map((t) => { const [dx, dy] = along(from, top, to, t); return <circle key={t} cx={dx} cy={dy} r="2.6" fill="#fff" opacity={0.25 + 0.6 * t} />; })}
              <g transform={`translate(${x} ${y})`}>
                {f.kind === "cent" && <><circle r="14" fill={back ? "#ffd9c4" : "#fff"} stroke="#0e2233" strokeWidth="2" /><text y="5.500" textAnchor="middle" fontSize="15" fontWeight="700" fill="#0e2233">1¢</text></>}
                {f.kind === "pay" && <g transform={`rotate(${(Math.atan2(ny - y, nx - x) * 180) / Math.PI})`}><path d="M24 0L-20 -17L-9 0z" fill="#fff" /><path d="M24 0L-20 17L-9 0z" fill="#b9d2e3" /><path d="M-9 0L24 0L-16 5z" fill="#ff7a45" /></g>}
                {f.kind === "note" && <><rect x="-17" y="-12" width="34" height="24" rx="4" fill="#fff" stroke="#0e2233" strokeWidth="2" /><path d="M-15 -9L0 3L15 -9" fill="none" stroke="#0e2233" strokeWidth="2" /></>}
                {balloon && <g transform={`scale(${s * 1.15})`}><path d="M0 -92c-34 0 -44 34 -30 56c8 13 18 17 20 24h20c2 -7 12 -11 20 -24c14 -22 4 -56 -30 -56z" fill="#ff7a45" /><path d="M0 -92c-13 0 -17 34 -11 56c3 13 6 17 7 24h8c1 -7 4 -11 7 -24c6 -22 2 -56 -11 -56z" fill="#ffd2b8" /><path d="M-9 -12L-11 4M9 -12L11 4" stroke="#fff" strokeWidth="2" /><rect x="-15" y="3" width="30" height="20" rx="4" fill="#fff" /><text y="19" textAnchor="middle" fontSize="16" fontWeight="700" fill="#0e2233">$</text></g>}
              </g>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export const Mark = ({ ok }: { ok: boolean }) => <Icon name={ok ? "check" : "cross"} size={20} />;
