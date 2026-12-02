import { useState } from "react";
import { ownerName, today } from "../data/demo";
import type { Program, Task } from "../data/demo";
import "./MyTasks.css";

// My Tasks: a dense work queue grouped by due date (or pool), with a preview pane
// on wide screens so staff can check dependencies without leaving the list.

type GroupBy = "due" | "pool";

const isOpen = (t: Task) => t.status !== "Completed";
const dayDiff = (to: string) =>
  Math.round(
    (new Date(`${to}T12:00:00Z`).getTime() -
      new Date(`${today()}T12:00:00Z`).getTime()) /
      86400000,
  );
const fmt = (value: string, withYear = false) =>
  new Date(`${value}T12:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    ...(withYear ? { year: "numeric" as const } : {}),
    timeZone: "UTC",
  });
function dueLabel(t: Task) {
  if (!isOpen(t)) return { text: fmt(t.dueDate), tone: "" };
  const d = dayDiff(t.dueDate);
  if (d < 0) return { text: `${-d}d overdue`, tone: "danger" };
  if (d === 0) return { text: "Today", tone: "warn" };
  if (d === 1) return { text: "Tomorrow", tone: "" };
  return { text: fmt(t.dueDate), tone: "" };
}
const statusKind = (t: Task) =>
  t.status === "Blocked"
    ? "blocked"
    : t.status === "In Progress"
      ? "progress"
      : t.status === "Completed"
        ? "done"
        : "todo";

function Status({ task }: { task: Task }) {
  return (
    <span className={`mt-status mt-s-${statusKind(task)}`}>
      <span className="mt-mark" aria-hidden="true" />
      {task.status}
    </span>
  );
}

type Group = {
  key: string;
  label: string;
  tone: string;
  day1?: string;
  items: Task[];
};

export function TasksView({
  tasks,
  programs,
  allTasks,
  onOpen,
  initialProgram,
}: {
  tasks: Task[];
  programs: Program[];
  allTasks: Task[];
  onOpen: (task: Task) => void;
  initialProgram: string;
}) {
  const [program, setProgram] = useState(initialProgram);
  const [search, setSearch] = useState("");
  const [groupBy, setGroupBy] = useState<GroupBy>("due");
  const [showDone, setShowDone] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const find = (id: string) => allTasks.find((t) => t.id === id);
  const pName = (id: string) => programs.find((p) => p.id === id)?.name ?? "";
  const mine = (t: Task) => tasks.some((m) => m.id === t.id);
  const byDue = (a: Task, b: Task) => a.dueDate.localeCompare(b.dueDate);
  const visible = tasks
    .filter(
      (t) =>
        (!program || t.programId === program) &&
        `${t.name} ${pName(t.programId)}`
          .toLowerCase()
          .includes(search.trim().toLowerCase()),
    )
    .sort(byDue);
  const open = visible.filter(isOpen);
  const done = visible.filter((t) => !isOpen(t));

  const depsOf = (t: Task) =>
    t.dependencyIds.map(find).filter((d): d is Task => Boolean(d));
  const blockedBy = (t: Task) =>
    depsOf(t).filter((d) => d.status === "Blocked");
  const waitingOn = (t: Task) =>
    depsOf(t).filter((d) => isOpen(d) && d.status !== "Blocked");
  const blocks = (t: Task) =>
    allTasks.filter((o) => isOpen(o) && o.dependencyIds.includes(t.id));

  const overdueCount = open.filter((t) => dayDiff(t.dueDate) < 0).length;
  const blockedCount = open.filter(
    (t) => t.status === "Blocked" || blockedBy(t).length > 0,
  ).length;

  const dueBuckets: { key: string; label: string; tone: string; test: (d: number) => boolean }[] = [
    { key: "overdue", label: "Overdue", tone: "danger", test: (d) => d < 0 },
    { key: "today", label: "Today", tone: "warn", test: (d) => d === 0 },
    { key: "week", label: "Next 7 days", tone: "", test: (d) => d > 0 && d <= 7 },
    { key: "later", label: "Later", tone: "", test: (d) => d > 7 },
  ];
  const groups: Group[] =
    groupBy === "due"
      ? dueBuckets.map((b) => ({
          key: b.key,
          label: b.label,
          tone: b.tone,
          items: open.filter((t) => b.test(dayDiff(t.dueDate))),
        }))
      : programs.map((p) => ({
          key: p.id,
          label: p.name,
          tone: "",
          day1: p.day1,
          items: open.filter((t) => t.programId === p.id),
        }));

  const selected =
    (selectedId ? find(selectedId) : undefined) ?? open[0] ?? done[0] ?? null;
  const columns = groupBy === "due" ? 5 : 4;

  // Below 1200px the preview pane is hidden, so a click opens the task instead.
  const pick = (t: Task) => {
    if (window.matchMedia("(max-width: 1199px)").matches) onOpen(t);
    else setSelectedId(t.id);
  };

  const row = (t: Task) => {
    const due = dueLabel(t);
    const blocked = blockedBy(t);
    const waiting = waitingOn(t);
    const isSel = selected?.id === t.id;
    return (
      <tr
        key={t.id}
        className={isSel ? "selected" : ""}
        onClick={() => pick(t)}
      >
        <td className="mt-c-task">
          <button
            className="mt-name"
            aria-current={isSel ? "true" : undefined}
            onClick={(e) => {
              e.stopPropagation();
              pick(t);
            }}
            onDoubleClick={() => onOpen(t)}
          >
            {t.name}
          </button>
        </td>
        <td className="mt-c-status">
          <Status task={t} />
        </td>
        {groupBy === "due" && (
          <td className="mt-c-pool">{pName(t.programId)}</td>
        )}
        <td className={`mt-c-due ${due.tone}`}>{due.text}</td>
        <td className="mt-c-dep">
          {blocked.length > 0 ? (
            <span className="danger">
              Blocked by {blocked.map((d) => d.name).join(", ")}
            </span>
          ) : waiting.length > 0 ? (
            <span className="muted">
              After {waiting.map((d) => d.name).join(", ")}
            </span>
          ) : (
            <span className="mt-none">—</span>
          )}
        </td>
      </tr>
    );
  };

  return (
    <div className="mt">
      <div className="mt-list">
        <header className="mt-head">
          <h1>My tasks</h1>
          <p className="mt-counts">
            <span>{open.length} open</span>
            {overdueCount > 0 && (
              <span className="danger">{overdueCount} overdue</span>
            )}
            {blockedCount > 0 && (
              <span className="danger">{blockedCount} blocked</span>
            )}
          </p>
        </header>

        <div className="mt-toolbar">
          <input
            aria-label="Search tasks"
            placeholder="Search tasks"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <select
            aria-label="Pool"
            value={program}
            onChange={(e) => setProgram(e.target.value)}
          >
            <option value="">All pools</option>
            {programs.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <div className="mt-seg" role="group" aria-label="Group by">
            <button
              aria-pressed={groupBy === "due"}
              onClick={() => setGroupBy("due")}
            >
              By due date
            </button>
            <button
              aria-pressed={groupBy === "pool"}
              onClick={() => setGroupBy("pool")}
            >
              By pool
            </button>
          </div>
        </div>

        <div className="mt-table-wrap">
          <table className="mt-table">
            <thead>
              <tr>
                <th className="mt-c-task">Task</th>
                <th className="mt-c-status">Status</th>
                {groupBy === "due" && <th className="mt-c-pool">Pool</th>}
                <th className="mt-c-due">Due</th>
                <th className="mt-c-dep">Depends on</th>
              </tr>
            </thead>
            {groups
              .filter((g) => g.items.length > 0)
              .map((g) => (
                <tbody key={g.key}>
                  <tr className="mt-group">
                    <th colSpan={columns} scope="colgroup">
                      <span className={g.tone}>{g.label}</span>
                      <span className="mt-group-count">{g.items.length}</span>
                      {g.day1 && (
                        <span className="mt-group-meta">
                          Day 1 · {fmt(g.day1, true)}
                        </span>
                      )}
                    </th>
                  </tr>
                  {g.items.map(row)}
                </tbody>
              ))}
            {done.length > 0 && (
              <tbody>
                <tr className="mt-group">
                  <th colSpan={columns} scope="colgroup">
                    <button
                      className="mt-toggle"
                      aria-expanded={showDone}
                      onClick={() => setShowDone(!showDone)}
                    >
                      <span aria-hidden="true">{showDone ? "▾" : "▸"}</span>{" "}
                      Completed
                    </button>
                    <span className="mt-group-count">{done.length}</span>
                  </th>
                </tr>
                {showDone && done.map(row)}
              </tbody>
            )}
          </table>
          {visible.length === 0 && <p className="mt-empty">No tasks match.</p>}
        </div>
      </div>

      {selected && (
        <aside className="mt-pane" aria-label="Task preview">
          <p className="mt-pane-pool">{pName(selected.programId)}</p>
          <h2>{selected.name}</h2>
          <dl className="mt-facts">
            <div>
              <dt>Status</dt>
              <dd>
                <Status task={selected} />
              </dd>
            </div>
            <div>
              <dt>Due</dt>
              <dd>
                {fmt(selected.dueDate, true)}
                {isOpen(selected) && dayDiff(selected.dueDate) <= 0 && (
                  <span className={dueLabel(selected).tone}>
                    {" "}
                    · {dueLabel(selected).text}
                  </span>
                )}
              </dd>
            </div>
            <div>
              <dt>Owner</dt>
              <dd>{mine(selected) ? "You" : ownerName(selected.ownerId)}</dd>
            </div>
          </dl>

          {depsOf(selected).length > 0 && (
            <section className="mt-pane-block">
              <h3>Depends on</h3>
              <ul>
                {depsOf(selected).map((d) => (
                  <li key={d.id}>
                    <button
                      className="mt-link"
                      onClick={() => setSelectedId(d.id)}
                    >
                      {d.name}
                    </button>
                    <Status task={d} />
                  </li>
                ))}
              </ul>
            </section>
          )}
          {blocks(selected).length > 0 && (
            <section className="mt-pane-block">
              <h3>Holding up</h3>
              <ul>
                {blocks(selected).map((d) => (
                  <li key={d.id}>
                    <button
                      className="mt-link"
                      onClick={() => setSelectedId(d.id)}
                    >
                      {d.name}
                    </button>
                    <span className="muted">
                      {mine(d) ? "You" : ownerName(d.ownerId)} ·{" "}
                      {fmt(d.dueDate)}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {selected.description && (
            <section className="mt-pane-block">
              <h3>Instructions</h3>
              <p>{selected.description}</p>
            </section>
          )}
          {selected.notes.length > 0 && (
            <section className="mt-pane-block">
              <h3>Latest note</h3>
              <p>{selected.notes[selected.notes.length - 1]}</p>
            </section>
          )}

          <button
            className="primary mt-pane-open"
            onClick={() => onOpen(selected)}
          >
            {mine(selected) ? "Open to update" : "Open task"}
          </button>
        </aside>
      )}
    </div>
  );
}
