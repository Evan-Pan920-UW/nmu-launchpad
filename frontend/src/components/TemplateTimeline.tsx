import type { TemplateTask } from "../data/workspace";
import "./TemplateTimeline.css";

// A template's tasks laid out by "days from Day 1", coloured by role, with a line
// from each task back to its prerequisite. A prerequisite that falls due after
// the task that waits on it is drawn as a broken (red) link.

const roleColors: Record<string, string> = {
  Coordinator: "#0b5f7a",
  Operations: "#4f86c6",
  Outreach: "#c2853a",
  Administrator: "#8a6bc7",
};
const colorOf = (role: string) => roleColors[role] ?? "#7b8896";
const label = (d: number) =>
  d === 0 ? "Day 1" : d < 0 ? `${-d}d before` : `${d}d after`;

export function TemplateTimeline({
  rows,
  selectedId,
  onSelect,
}: {
  rows: TemplateTask[];
  selectedId: string;
  onSelect: (id: string) => void;
}) {
  const sorted = [...rows].sort((a, b) => a.days - b.days);
  const min = Math.min(0, ...rows.map((r) => r.days)) - 7;
  const max = Math.max(0, ...rows.map((r) => r.days)) + 7;
  const pct = (d: number) => ((d - min) / (max - min || 1)) * 100;
  const ticks: number[] = [];
  for (let d = Math.ceil(min / 14) * 14; d <= max; d += 14) ticks.push(d);
  const roles = [...new Set(rows.map((r) => r.role))];
  const broken = sorted.filter((r) => {
    const dep = rows.find((x) => x.id === r.dependencyId);
    return dep && dep.days > r.days;
  });

  return (
    <div className="tt">
      {broken.length > 0 && (
        <p className="tt-warn" role="status">
          {broken.length === 1
            ? `${broken[0].name} is due before its prerequisite.`
            : `${broken.length} tasks are due before their prerequisite.`}
        </p>
      )}
      <div className="tt-row tt-axis">
        <div className="tt-label" />
        <div className="tt-track">
          {ticks.map((d) => (
            <span key={d} className="tt-tick" style={{ left: `${pct(d)}%` }}>
              {d === 0 ? "Day 1" : `${d > 0 ? "+" : "−"}${Math.abs(d / 7)}w`}
            </span>
          ))}
        </div>
      </div>
      {sorted.map((r) => {
        const dep = rows.find((x) => x.id === r.dependencyId);
        const isBroken = dep && dep.days > r.days;
        const selected = r.id === selectedId;
        return (
          <button
            key={r.id}
            type="button"
            className={`tt-row tt-item ${selected ? "selected" : ""}`}
            aria-pressed={selected}
            onClick={() => onSelect(r.id)}
          >
            <span className="tt-label">
              <span className="tt-name">{r.name}</span>
              <span className="tt-sub">
                {r.role} · {label(r.days)}
              </span>
            </span>
            <span className="tt-track">
              <span className="tt-day1" style={{ left: `${pct(0)}%` }} />
              {dep && (
                <span
                  className={`tt-link ${isBroken ? "broken" : ""}`}
                  style={{
                    left: `${Math.min(pct(dep.days), pct(r.days))}%`,
                    width: `${Math.abs(pct(r.days) - pct(dep.days))}%`,
                  }}
                />
              )}
              <span
                className="tt-dot"
                style={{ left: `${pct(r.days)}%`, background: colorOf(r.role) }}
              />
            </span>
          </button>
        );
      })}
      <div className="tt-legend">
        {roles.map((role) => (
          <span key={role}>
            <span className="tt-key" style={{ background: colorOf(role) }} />
            {role}
          </span>
        ))}
        <span>
          <span className="tt-key-line" />
          Waits on
        </span>
        <span>
          <span className="tt-key-line broken" />
          Prerequisite due later
        </span>
      </div>
    </div>
  );
}
