/** The sky behind payroll. `day` runs from 0, the middle of the night, to 1, midday on payday. */
export function Sky({ day, children }: { day: number; children: React.ReactNode }) {
  const style = { "--day": day, "--dawn": Math.max(0, Math.min(1, (day - 0.15) / 0.4)), "--noon": Math.max(0, Math.min(1, (day - 0.6) / 0.4)), "--stars": Math.max(0, 1 - day / 0.75) } as React.CSSProperties;
  return (
    <div className="sky" style={style}>
      <div className="dawn" aria-hidden="true" /><div className="noon" aria-hidden="true" /><div className="stars" aria-hidden="true" />
      <div className="sun" aria-hidden="true" /><div className="ground" aria-hidden="true" />
      <div className="front">{children}</div>
    </div>
  );
}
