export const CLOUD = "M20 60a22 22 0 0 1 4-43.600a34 34 0 0 1 62-6a27 27 0 0 1 44 12a19 19 0 0 1 4 37.600z";
/** The sky behind every page: clouds by day, stars by night. */
export function Air() {
  return (
    <div className="air" aria-hidden="true">
      <div className="air-stars" />
      {[1, 2, 3].map((n) => <svg key={n} className={`drift drift-${n}`} viewBox="0 -14 156 76"><path d={CLOUD} /></svg>)}
    </div>
  );
}
/** The line between two sections. The sun sits further along it as the page, like the day, goes on. */
export const Horizon = ({ at }: { at: number }) => <div className="horizon" aria-hidden="true"><i style={{ left: `${at * 100}%` }} /></div>;
