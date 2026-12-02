import { ownerName, today } from "../data/demo";
import type { Program, Task } from "../data/demo";
import type { Blocker } from "../data/workspace";
import { dayDiff, fmt, isOpen } from "./viz";
import "./BlockerImpact.css";

// For each open blocker: the chain of work waiting behind it, ending at the
// pool's Day 1, so the cost of the blocker is visible at a glance.

export function BlockerImpact({
  blockers,
  tasks,
  programs,
  openTask,
}: {
  blockers: Blocker[];
  tasks: Task[];
  programs: Program[];
  openTask: (task: Task) => void;
}) {
  const open = blockers.filter((b) => !b.resolvedAt);
  if (!open.length) return null;

  // Every open task downstream of `root`, nearest first.
  const downstream = (root: Task) => {
    const seen = new Set<string>([root.id]);
    const out: Task[] = [];
    let frontier = [root.id];
    while (frontier.length) {
      const next = tasks.filter(
        (t) =>
          !seen.has(t.id) &&
          isOpen(t) &&
          t.dependencyIds.some((id) => frontier.includes(id)),
      );
      next.forEach((t) => seen.add(t.id));
      out.push(...next.sort((a, b) => a.dueDate.localeCompare(b.dueDate)));
      frontier = next.map((t) => t.id);
    }
    return out;
  };

  return (
    <section className="bi" aria-labelledby="bi-title">
      <h2 id="bi-title">What each blocker is holding up</h2>
      {open.map((b) => {
        const task = tasks.find((t) => t.id === b.taskId);
        if (!task) return null;
        const program = programs.find((p) => p.id === task.programId);
        const chain = downstream(task);
        const age = Math.max(0, dayDiff(today(), b.reportedAt.slice(0, 10)));
        const daysToDay1 = program ? dayDiff(program.day1) : null;
        return (
          <div className="bi-card" key={b.id}>
            <div className="bi-head">
              <span className="bi-pool">{program?.name}</span>
              <span className="bi-meta">
                Blocked {age === 0 ? "today" : `${age}d`} · {b.reason}
              </span>
              <span className="bi-meta bi-right">
                {chain.length} task{chain.length === 1 ? "" : "s"} waiting
              </span>
            </div>
            <ol className="bi-chain">
              <li>
                <button className="bi-node blocked" onClick={() => openTask(task)}>
                  <span className="bi-node-top">Blocked</span>
                  <span className="bi-node-name">{task.name}</span>
                  <span className="bi-node-sub">
                    {ownerName(task.ownerId)} · {fmt(task.dueDate)}
                  </span>
                </button>
              </li>
              {chain.map((t) => {
                const d = dayDiff(t.dueDate);
                const risk = d <= 7;
                return (
                  <li key={t.id}>
                    <span className="bi-arrow" aria-hidden="true" />
                    <button
                      className={`bi-node ${risk ? "risk" : ""}`}
                      onClick={() => openTask(t)}
                    >
                      <span className="bi-node-top">
                        {d < 0 ? `${-d}d overdue` : d === 0 ? "Due today" : `Due in ${d}d`}
                      </span>
                      <span className="bi-node-name">{t.name}</span>
                      <span className="bi-node-sub">
                        {ownerName(t.ownerId)} · {fmt(t.dueDate)}
                      </span>
                    </button>
                  </li>
                );
              })}
              {program && (
                <li>
                  <span className="bi-arrow" aria-hidden="true" />
                  <div className="bi-node bi-goal">
                    <span className="bi-node-top">Day 1</span>
                    <span className="bi-node-name">{fmt(program.day1)}</span>
                    <span className="bi-node-sub">
                      {daysToDay1 !== null && daysToDay1 >= 0 ? `in ${daysToDay1}d` : "passed"}
                    </span>
                  </div>
                </li>
              )}
            </ol>
          </div>
        );
      })}
    </section>
  );
}
