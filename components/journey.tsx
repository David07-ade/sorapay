"use client";
import { useEffect, useRef, useState } from "react";
import { Town, clamp, type Flight, type House } from "./town.tsx";

const CHAPTERS = [
  ["Five days before", "Every wallet gets one test cent. Ada and Ben receive it. Chi's bounces, so the problem is found now and not on payday."],
  ["The same day", "Chi gets a link and says yes to dollars with one tap. SoraPay pays the small deposit, so Chi doesn't need any coins."],
  ["Before payday", "The vault is short. The agent brings exactly what's missing from another blockchain, and refuses to send it if any address is wrong."],
  ["Payday", "Everyone is paid the exact amount, once. If a wallet still wasn't ready, that pay would be set aside in the worker's name."],
];
const NAMES = ["Ada", "Ben", "Chi"];
const PAY = [500, 400, 600];
/** Where a stretch of the story is, from 0 to 1. */
const part = (t: number, from: number, to: number) => clamp((t - from) / (to - from));

/** The whole picture is worked out from one number, so it can run forwards, backwards or stop anywhere. */
function scene(t: number) {
  const cents = NAMES.map((_, i) => part(t, 0.05 + i * 0.22, 0.5 + i * 0.22)), note = part(t, 1.1, 1.6), balloon = part(t, 2.05, 2.85), pays = NAMES.map((_, i) => part(t, 3.05 + i * 0.2, 3.5 + i * 0.2));
  const houses = NAMES.map((_, i): House => {
    if (pays[i] >= 1) return "paid";
    if (i < 2) return cents[i] >= 1 ? "lit" : "dark";
    return note >= 1 ? "lit" : cents[2] > 0.5 ? "warn" : "dark";
  });
  const flights: Flight[] = [
    ...cents.map((p, i): Flight => ({ key: `c${i}`, kind: "cent", to: i, bounce: i === 2, p })), { key: "n", kind: "note", to: 2, p: note },
    { key: "b", kind: "balloon", to: 0, p: balloon }, ...pays.map((p, i): Flight => ({ key: `p${i}`, kind: "pay", to: i, p })),
  ];
  const held = (balloon >= 1 ? 1500 : 600) - pays.reduce((sum, p, i) => sum + (p > 0 ? PAY[i] : 0), 0);
  return { houses, flights, sign: `$${held.toLocaleString("en-US")}`, day: 0.1 + 0.9 * clamp(t / 4) ** 1.15 };
}

/** Scrolling picks the chapter, and the chapter then plays by itself. */
export function Journey() {
  const box = useRef<HTMLDivElement>(null);
  const [chapter, setChapter] = useState(0);
  const [t, setT] = useState(0);
  const goal = useRef(0);

  useEffect(() => {
    let frame = 0, last = 0, now = 0;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const tick = (at: number) => {
      const gone = Math.min(50, at - last || 16), gap = goal.current - now;
      last = at;
      // About three seconds a chapter, quicker when the reader has scrolled far ahead.
      const pace = (gone / 3200) * Math.max(1, Math.abs(gap) * 1.6);
      now = still || Math.abs(gap) <= pace ? goal.current : now + Math.sign(gap) * pace;
      setT(now);
      frame = now === goal.current ? 0 : requestAnimationFrame(tick);
    };
    const look = () => {
      const r = box.current!.getBoundingClientRect(), room = r.height - innerHeight;
      const begun = r.top < innerHeight * 0.45;
      const c = Math.min(CHAPTERS.length - 1, Math.floor(clamp(-r.top / room) * CHAPTERS.length));
      setChapter(c);
      goal.current = begun ? c + 1 : 0;
      if (!frame && goal.current !== now) { last = performance.now(); frame = requestAnimationFrame(tick); }
    };
    look();
    addEventListener("scroll", look, { passive: true });
    addEventListener("resize", look);
    return () => { cancelAnimationFrame(frame); removeEventListener("scroll", look); removeEventListener("resize", look); };
  }, []);

  const go = (c: number) => {
    const el = box.current!, top = el.getBoundingClientRect().top + scrollY, room = el.offsetHeight - innerHeight;
    scrollTo({ top: top + ((c + 0.5) / CHAPTERS.length) * room, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  };
  const s = scene(t);
  return (
    <section className="journey" id="payday" ref={box} aria-label="How a payday goes">
      <div className="stage">
        <Town {...s} names={NAMES} label={CHAPTERS[chapter].join(". ")} />
        <div className="story">
          <h2>How a payday goes</h2>
          <div className="tell" key={chapter}><h3>{CHAPTERS[chapter][0]}</h3><p>{CHAPTERS[chapter][1]}</p></div>
        </div>
        <ol className="reel">{CHAPTERS.map(([when], i) => <li key={when}><button type="button" onClick={() => go(i)} aria-current={i === chapter ? "step" : undefined}><i style={{ transform: `scaleX(${clamp(t - i)})` }} /><span>{when}</span></button></li>)}</ol>
      </div>
    </section>
  );
}
