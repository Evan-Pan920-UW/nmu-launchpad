import { today } from "../data/demo";
import type { Task } from "../data/demo";
import "./viz.css";

// Small shared pieces for the dashboard-style visuals (status bars, timelines).

export const isOpen = (t: Task) => t.status !== "Completed";
export const toTime = (d: string) =>
  new Date(`${d.slice(0, 10)}T12:00:00Z`).getTime();
export const dayDiff = (to: string, from = today()) =>
  Math.round((toTime(to) - toTime(from)) / 86400000);
export const fmt = (value: string, opts: Intl.DateTimeFormatOptions = {}) =>
  new Date(`${value.slice(0, 10)}T12:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
    ...opts,
  });
export const statusKind = (t: Task) =>
  t.status === "Blocked"
    ? "blocked"
    : t.status === "In Progress"
      ? "progress"
      : t.status === "Completed"
        ? "done"
        : "todo";
export const isLate = (t: Task) => isOpen(t) && dayDiff(t.dueDate) < 0;

// One colour per pool, in program order.
const poolColors = ["#0b5f7a", "#4f86c6", "#8a6bc7", "#c2853a", "#4f9d7a", "#b5517a"];
export const poolColor = (index: number) => poolColors[index % poolColors.length];

/** Done / in progress / not started / blocked as one segmented bar, with counts on hover. */
export function StatusBar({ tasks, label }: { tasks: Task[]; label: string }) {
  const parts = [
    { key: "done", name: "Done", n: tasks.filter((t) => t.status === "Completed").length },
    { key: "progress", name: "In progress", n: tasks.filter((t) => t.status === "In Progress").length },
    { key: "todo", name: "Not started", n: tasks.filter((t) => t.status === "Not Started").length },
    { key: "blocked", name: "Blocked", n: tasks.filter((t) => t.status === "Blocked").length },
  ];
  const total = tasks.length || 1;
  const summary = parts
    .filter((p) => p.n)
    .map((p) => `${p.n} ${p.name.toLowerCase()}`)
    .join(", ");
  return (
    <div className="vz-sbar-wrap">
      <div
        className="vz-sbar"
        role="img"
        tabIndex={0}
        aria-label={`${label}: ${summary || "no tasks"}`}
      >
        {parts
          .filter((p) => p.n)
          .map((p) => (
            <span
              key={p.key}
              className={`vz-seg ${p.key}`}
              style={{ width: `${(p.n / total) * 100}%` }}
            />
          ))}
      </div>
      <span className="vz-sbar-count">
        {parts[0].n}/{tasks.length}
      </span>
      <div className="vz-tip" role="presentation">
        {parts.map((p) => (
          <div key={p.key} className="vz-tip-row">
            <span className={`vz-key ${p.key}`} />
            <span>{p.name}</span>
            <strong>{p.n}</strong>
          </div>
        ))}
      </div>
    </div>
  );
}
