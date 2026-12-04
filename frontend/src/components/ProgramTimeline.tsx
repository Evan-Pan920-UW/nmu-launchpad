import { useEffect, useRef, useState } from "react";
import { addDays, ownerName, today } from "../data/demo";
import type { Task } from "../data/demo";
import { dayDiff, fmt, isLate, statusKind, toTime } from "./viz";
import "./ProgramTimeline.css";

// One pool's tasks laid out against the calendar: each task sits on its due date,
// a line joins it to the task it waits on, and Today / Day 1 are marked.

export function ProgramTimeline({
  tasks,
  allTasks,
  day1,
  openTask,
}: {
  tasks: Task[];
  allTasks: Task[];
  day1: string;
  openTask: (task: Task) => void;
}) {
  const axisTrack = useRef<HTMLDivElement>(null);
  const [trackWidth, setTrackWidth] = useState(400);
  useEffect(() => {
    const track = axisTrack.current;
    if (!track) return;
    const observer = new ResizeObserver(([entry]) => {
      setTrackWidth(entry.contentRect.width);
    });
    observer.observe(track);
    return () => observer.disconnect();
  }, []);

  const rows = [...tasks].sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const dates = [today(), day1, ...rows.map((t) => t.dueDate)].sort();
  const start = addDays(dates[0], -5);
  const end = addDays(dates[dates.length - 1], 10);
  const span = Math.max(1, (toTime(end) - toTime(start)) / 86400000);
  const pct = (d: string) =>
    Math.min(100, Math.max(0, ((toTime(d) - toTime(start)) / 86400000 / span) * 100));
  const ticks: string[] = [];
  // Keep at least 64 pixels between date labels, using whole-week intervals.
  const tickDays = 7 * Math.max(1, Math.ceil((span * 64) / (7 * Math.max(trackWidth, 1))));
  for (let d = start; d <= end; d = addDays(d, tickDays)) ticks.push(d);

  return (
    <div className="pt">
      <div className="pt-row pt-axis">
        <div className="pt-label" />
        <div className="pt-track" ref={axisTrack}>
          {ticks.map((d) => (
            <span key={d} className="pt-tick" style={{ left: `${pct(d)}%` }}>
              {fmt(d)}
            </span>
          ))}
        </div>
      </div>
      {rows.map((t) => {
        const deps = t.dependencyIds
          .map((id) => allTasks.find((d) => d.id === id))
          .filter((d): d is Task => Boolean(d));
        const slack = dayDiff(day1, t.dueDate);
        return (
          <div className="pt-row" key={t.id}>
            <div className="pt-label">
              <button className="pt-name" onClick={() => openTask(t)}>
                {t.name}
              </button>
              <span className="pt-sub">
                {ownerName(t.ownerId)} · {fmt(t.dueDate)}
              </span>
            </div>
            <div className="pt-track">
              <span className="pt-grid" style={{ left: `${pct(today())}%` }} />
              <span className="pt-day1" style={{ left: `${pct(day1)}%` }} />
              {deps.map((d) => {
                const a = pct(d.dueDate);
                const b = pct(t.dueDate);
                return (
                  <span
                    key={d.id}
                    className={`pt-wait ${d.status === "Blocked" ? "blocked" : d.status === "Completed" ? "done" : ""}`}
                    style={{ left: `${Math.min(a, b)}%`, width: `${Math.abs(b - a)}%` }}
                    title={`Waits on ${d.name} (${d.status})`}
                  />
                );
              })}
              <button
                className={`pt-dot ${statusKind(t)} ${isLate(t) ? "late" : ""}`}
                style={{ left: `${pct(t.dueDate)}%` }}
                onClick={() => openTask(t)}
                aria-label={`${t.name}, due ${fmt(t.dueDate)}, ${t.status}`}
                title={`${t.name} · ${t.status} · due ${fmt(t.dueDate)}`}
              />
              <span
                className={`pt-slack ${slack < 7 ? "tight" : ""}`}
                style={{ left: `${pct(t.dueDate)}%` }}
              >
                {slack > 0 ? `${slack}d before Day 1` : slack === 0 ? "on Day 1" : `${-slack}d after Day 1`}
              </span>
            </div>
          </div>
        );
      })}
      <div className="pt-row pt-foot">
        <div className="pt-label" />
        <div className="pt-track">
          <span className="pt-today" style={{ left: `${pct(today())}%` }}>
            Today
          </span>
          <span className="pt-day1-flag" style={{ left: `${pct(day1)}%` }}>
            Day 1 · {fmt(day1)}
          </span>
        </div>
      </div>
      <div className="pt-legend">
        <span><span className="pt-key blocked" />Blocked</span>
        <span><span className="pt-key progress" />In progress</span>
        <span><span className="pt-key todo" />Not started</span>
        <span><span className="pt-key todo late" />Overdue</span>
        <span><span className="pt-key done" />Done</span>
        <span><span className="pt-key-line" />Waits on</span>
        <span><span className="pt-key-line blocked" />Waits on a blocked task</span>
      </div>
    </div>
  );
}
