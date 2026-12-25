// Compact activity heatmap for the last ~16 weeks.
export default function Heatmap({ data = [] }) {
  const byDate = new Map(data.map((d) => [d.date, d.sections]));
  const days = 112; // 16 weeks
  const cells = [];
  const today = new Date();
  const max = Math.max(1, ...data.map((d) => d.sections || 0));

  for (let i = days - 1; i >= 0; i -= 1) {
    const d = new Date(today);
    d.setUTCDate(d.getUTCDate() - i);
    const key = d.toISOString().slice(0, 10);
    const v = byDate.get(key) || 0;
    const intensity = v === 0 ? 0 : 0.25 + 0.75 * Math.min(1, v / max);
    cells.push(
      <div
        key={key}
        className="cell"
        title={`${key}: ${v} section${v === 1 ? '' : 's'}`}
        style={
          intensity
            ? { background: `color-mix(in srgb, var(--accent) ${Math.round(intensity * 100)}%, var(--track))` }
            : undefined
        }
      />
    );
  }
  return <div className="heatmap">{cells}</div>;
}
