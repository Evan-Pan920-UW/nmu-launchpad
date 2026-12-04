import { addDays, isCurrentUser, ownerName, today } from "../data/demo";
import type { Program, Task } from "../data/demo";
import type { WorkspaceState } from "../data/workspace";
import { poolColor } from "./viz";
import { useTimelineTicks } from "./useTimelineTicks";
import "./Dashboard.css";

// Coordinator overview: what needs attention now, what is coming up, who is
// carrying the work, and how every pool is tracking toward Day 1.

type Target = "tasks" | "programs" | "blockers" | "history";

const isOpen = (t: Task) => t.status !== "Completed";
const toTime = (d: string) => new Date(`${d.slice(0, 10)}T12:00:00Z`).getTime();
const dayDiff = (to: string) =>
  Math.round((toTime(to) - toTime(today())) / 86400000);
const fmt = (value: string, opts: Intl.DateTimeFormatOptions = {}) =>
  new Date(`${value.slice(0, 10)}T12:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
    ...opts,
  });
const stamp = (value: string) =>
  new Date(value).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "America/Los_Angeles",
  });
const statusKind = (t: Task) =>
  t.status === "Blocked"
    ? "blocked"
    : t.status === "In Progress"
      ? "progress"
      : t.status === "Completed"
        ? "done"
        : "todo";

export function Dashboard({
  programs,
  tasks,
  state,
  openTask,
  openProject,
  go,
}: {
  programs: Program[];
  tasks: Task[];
  state: WorkspaceState;
  openTask: (task: Task) => void;
  openProject: (id: string) => void;
  go: (page: Target) => void;
}) {
  const open = tasks.filter(isOpen);
  const mine = open.filter((t) => isCurrentUser(t.ownerId));
  const overdue = open.filter((t) => dayDiff(t.dueDate) < 0);
  const blocked = open.filter((t) => t.status === "Blocked");
  const dueWeek = open.filter((t) => {
    const d = dayDiff(t.dueDate);
    return d >= 0 && d <= 7;
  });
  const pName = (id: string) => programs.find((p) => p.id === id)?.name ?? "";
  const who = (id: string) => (isCurrentUser(id) ? "You" : ownerName(id));
  const tName = (id?: string) => tasks.find((t) => t.id === id)?.name;
  const isBlockedBy = (t: Task) =>
    t.dependencyIds.some(
      (id) => tasks.find((d) => d.id === id)?.status === "Blocked",
    );

  // Needs attention: blocked, overdue, due today, or stuck behind a blocker.
  const rank = (t: Task) =>
    t.status === "Blocked" ? 0 : dayDiff(t.dueDate) < 0 ? 1 : isBlockedBy(t) ? 2 : 3;
  const attention = open
    .filter(
      (t) => t.status === "Blocked" || dayDiff(t.dueDate) <= 0 || isBlockedBy(t),
    )
    .sort((a, b) => rank(a) - rank(b) || a.dueDate.localeCompare(b.dueDate));
  const attentionIds = new Set(attention.map((t) => t.id));
  const reason = (t: Task) => {
    if (t.status === "Blocked") {
      const b = state.blockers.find((x) => x.taskId === t.id && !x.resolvedAt);
      return { text: b ? `Blocked · ${b.reason}` : "Blocked", tone: "danger" };
    }
    const d = dayDiff(t.dueDate);
    if (d < 0) return { text: `${-d}d overdue`, tone: "danger" };
    if (isBlockedBy(t)) return { text: "Waiting on a blocked task", tone: "warn" };
    return { text: "Due today", tone: "warn" };
  };

  // Coming up: the next 30 days, minus what is already in Needs attention.
  const upcoming = open
    .filter((t) => {
      const d = dayDiff(t.dueDate);
      return d > 0 && d <= 30 && !attentionIds.has(t.id);
    })
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));

  // Workload: open tasks per owner.
  const owners = [...new Set(open.map((t) => t.ownerId))]
    .map((id) => ({
      id,
      open: open.filter((t) => t.ownerId === id).length,
      late: open.filter((t) => t.ownerId === id && dayDiff(t.dueDate) < 0).length,
      stuck: open.filter((t) => t.ownerId === id && t.status === "Blocked").length,
    }))
    .sort((a, b) => b.open - a.open);
  const maxLoad = Math.max(1, ...owners.map((o) => o.open));
  const sortedPrograms = [...programs].sort((a, b) => a.day1.localeCompare(b.day1));
  const colorOf = (id: string) =>
    poolColor(Math.max(0, sortedPrograms.findIndex((p) => p.id === id)));
  const byPool = (ownerId: string) =>
    sortedPrograms
      .map((p) => ({
        program: p,
        items: open
          .filter((t) => t.ownerId === ownerId && t.programId === p.id)
          .sort((a, b) => a.dueDate.localeCompare(b.dueDate)),
      }))
      .filter((g) => g.items.length > 0);
  const shortDue = (t: Task) => {
    const d = dayDiff(t.dueDate);
    return d < 0 ? `${-d}d overdue` : d === 0 ? "today" : fmt(t.dueDate);
  };

  // Timeline range: a week before the earliest open deadline (or today) to a week after the last Day 1.
  const sorted = [...programs].sort((a, b) => a.day1.localeCompare(b.day1));
  const startDay = [today(), ...open.map((t) => t.dueDate)].sort()[0];
  const start = addDays(startDay, -7);
  const end = addDays(
    [...sorted.map((p) => p.day1), ...tasks.map((t) => t.dueDate)].sort().slice(-1)[0] ??
      today(),
    14,
  );
  const span = Math.max(1, (toTime(end) - toTime(start)) / 86400000);
  const pos = (d: string) =>
    `${Math.min(100, Math.max(0, ((toTime(d) - toTime(start)) / 86400000 / span) * 100))}%`;
  const { axisTrack, ticks } = useTimelineTicks(start, end, span);

  const stats: { label: string; value: number; tone: string; to: Target }[] = [
    { label: "My open tasks", value: mine.length, tone: "", to: "tasks" },
    { label: "Overdue", value: overdue.length, tone: overdue.length ? "danger" : "", to: "tasks" },
    { label: "Blocked", value: blocked.length, tone: blocked.length ? "danger" : "", to: "blockers" },
    { label: "Due in 7 days", value: dueWeek.length, tone: "", to: "tasks" },
  ];

  return (
    <div className="db">
      <header className="db-head">
        <h1>Dashboard</h1>
      </header>

      <div className="db-stats">
        {stats.map((s) => (
          <button key={s.label} className="db-stat" onClick={() => go(s.to)}>
            <span className={`db-stat-value ${s.tone}`}>{s.value}</span>
            <span className="db-stat-label">{s.label}</span>
          </button>
        ))}
      </div>

      <div className="db-row">
        <section className="db-card" aria-labelledby="db-attn">
          <div className="db-card-head">
            <h2 id="db-attn">Needs attention</h2>
            <span className="db-count">{attention.length}</span>
          </div>
          {attention.length ? (
            <ul className="db-list">
              {attention.map((t) => {
                const r = reason(t);
                return (
                  <li key={t.id}>
                    <span className={`db-mark ${statusKind(t)}`} aria-hidden="true" />
                    <div className="db-list-main">
                      <button className="db-link" onClick={() => openTask(t)}>
                        {t.name}
                      </button>
                      <span className="db-sub">
                        {pName(t.programId)} · {who(t.ownerId)}
                      </span>
                      <span className={`db-reason ${r.tone}`}>{r.text}</span>
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="db-empty">Nothing overdue or blocked.</p>
          )}
        </section>

        <section className="db-card" aria-labelledby="db-next">
          <div className="db-card-head">
            <h2 id="db-next">Coming up</h2>
            <span className="db-count">next 30 days</span>
          </div>
          {upcoming.length ? (
            <ul className="db-list">
              {upcoming.map((t) => (
                <li key={t.id}>
                  <span className="db-date">
                    <span>{fmt(t.dueDate, { month: "short" }).split(" ")[0]}</span>
                    <strong>{fmt(t.dueDate).split(" ")[1]}</strong>
                  </span>
                  <div className="db-list-main">
                    <button className="db-link" onClick={() => openTask(t)}>
                      {t.name}
                    </button>
                    <span className="db-sub">
                      {pName(t.programId)} · {who(t.ownerId)}
                    </span>
                  </div>
                  <span className="db-sub db-nowrap">in {dayDiff(t.dueDate)}d</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="db-empty">No other deadlines in the next 30 days.</p>
          )}
        </section>

        <section className="db-card db-card-open" aria-labelledby="db-load">
          <div className="db-card-head">
            <h2 id="db-load">Workload</h2>
            <span className="db-count">open tasks by owner</span>
          </div>
          <ul className="db-list">
            {owners.map((o) => (
              <li key={o.id}>
                <span className="db-avatar" aria-hidden="true">
                  {ownerName(o.id)
                    .split(" ")
                    .map((w) => w[0])
                    .join("")
                    .slice(0, 2)}
                </span>
                <div className="db-list-main">
                  <span className="db-strong">{who(o.id)}</span>
                  <div className="db-load">
                    <div
                      className="db-bar db-bar-split"
                      tabIndex={0}
                      aria-label={`${who(o.id)}: ${byPool(o.id)
                        .map((g) => `${g.items.length} in ${g.program.name}`)
                        .join(", ")}`}
                    >
                      {byPool(o.id).map((g) => (
                        <span
                          key={g.program.id}
                          style={{
                            width: `${(g.items.length / maxLoad) * 100}%`,
                            background: colorOf(g.program.id),
                          }}
                        />
                      ))}
                    </div>
                    <span className="db-sub db-nowrap">{o.open} open</span>
                    <div className="db-tip" role="presentation">
                      {byPool(o.id).map((g) => (
                        <div key={g.program.id} className="db-tip-pool">
                          <div className="db-tip-head">
                            <span
                              className="db-swatch"
                              style={{ background: colorOf(g.program.id) }}
                            />
                            <strong>{g.program.name}</strong>
                            <span>{g.items.length}</span>
                          </div>
                          <ul>
                            {g.items.map((t) => (
                              <li key={t.id}>
                                <span className={`db-mark ${statusKind(t)}`} />
                                <span className="db-tip-task">{t.name}</span>
                                <span className={dayDiff(t.dueDate) < 0 ? "db-tip-late" : "db-tip-due"}>
                                  {shortDue(t)}
                                </span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      ))}
                    </div>
                  </div>
                  {(o.late > 0 || o.stuck > 0) && (
                    <span className="db-reason danger">
                      {[o.late && `${o.late} overdue`, o.stuck && `${o.stuck} blocked`]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  )}
                </div>
              </li>
            ))}
          </ul>
          <div className="db-pools">
            {sortedPrograms.map((p) => (
              <span key={p.id}>
                <span className="db-swatch" style={{ background: colorOf(p.id) }} />
                {p.name}
              </span>
            ))}
          </div>
        </section>
      </div>

      <div className="db-row db-row-2">
      <section className="db-card" aria-labelledby="db-road">
        <div className="db-card-head">
          <h2 id="db-road">Road to Day 1</h2>
          <button className="db-more" onClick={() => go("programs")}>
            All programs
          </button>
        </div>
        <div className="db-tl">
          <div className="db-tl-axis">
            <span className="db-tl-label-col" />
            <div className="db-tl-track" ref={axisTrack}>
              {ticks.map((d) => (
                <span key={d} className="db-tl-tick" style={{ left: pos(d) }}>
                  {fmt(d)}
                </span>
              ))}
            </div>
          </div>
          {sorted.map((p) => {
            const rel = tasks
              .filter((t) => t.programId === p.id)
              .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
            const done = rel.filter((t) => !isOpen(t)).length;
            const pb = rel.filter((t) => t.status === "Blocked").length;
            const po = rel.filter((t) => isOpen(t) && dayDiff(t.dueDate) < 0).length;
            return (
              <div className="db-tl-row" key={p.id}>
                <div className="db-tl-label-col">
                  <button className="db-link db-pool-name" onClick={() => openProject(p.id)}>
                    <span className="db-swatch" style={{ background: colorOf(p.id) }} />
                    {p.name}
                  </button>
                  <span className="db-sub">
                    {done}/{rel.length} done
                    {pb > 0 && <span className="danger"> · {pb} blocked</span>}
                    {po > 0 && <span className="danger"> · {po} overdue</span>}
                  </span>
                </div>
                <div className="db-tl-track">
                  <span className="db-tl-line" />
                  <span className="db-tl-now" style={{ left: pos(today()) }} />
                  {rel.map((t) => (
                    <button
                      key={t.id}
                      className={`db-tl-dot ${statusKind(t)} ${isOpen(t) && dayDiff(t.dueDate) < 0 ? "late" : ""}`}
                      style={{ left: pos(t.dueDate) }}
                      title={`${t.name} · ${fmt(t.dueDate)} · ${t.status} · ${who(t.ownerId)}`}
                      aria-label={`${t.name}, due ${fmt(t.dueDate)}, ${t.status}`}
                      onClick={() => openTask(t)}
                    />
                  ))}
                  <span className="db-tl-day1" style={{ left: pos(p.day1) }}>
                    <span>Day 1 · {fmt(p.day1)}</span>
                  </span>
                </div>
              </div>
            );
          })}
          <div className="db-tl-row db-tl-today-row" aria-hidden="true">
            <span className="db-tl-label-col" />
            <div className="db-tl-track">
              <span className="db-tl-today" style={{ left: pos(today()) }}>
                Today
              </span>
            </div>
          </div>
        </div>
        <div className="db-tl-legend">
          <span><span className="db-mark blocked" />Blocked</span>
          <span><span className="db-mark progress" />In progress</span>
          <span><span className="db-mark todo" />Not started</span>
          <span><span className="db-mark todo late" />Overdue</span>
          <span><span className="db-mark done" />Done</span>
        </div>
      </section>

      <section className="db-card" aria-labelledby="db-activity">
        <div className="db-card-head">
          <h2 id="db-activity">Recent activity</h2>
          <button className="db-more" onClick={() => go("history")}>
            Full history
          </button>
        </div>
        {state.history.length ? (
          <ul className="db-list">
            {state.history.slice(0, 6).map((e) => (
              <li key={e.id}>
                <span className="db-avatar" aria-hidden="true">
                  {e.person
                    .split(" ")
                    .map((w) => w[0])
                    .join("")
                    .slice(0, 2)}
                </span>
                <div className="db-list-main">
                  <span>
                    <span className="db-strong">{e.person}</span>{" "}
                    <span className="db-sub">{e.event.toLowerCase()}</span>
                    {tName(e.taskId) && (
                      <>
                        {" "}
                        <span className="db-strong">{tName(e.taskId)}</span>
                      </>
                    )}
                  </span>
                  <span className="db-sub">{e.detail}</span>
                </div>
                <span className="db-sub db-nowrap">{stamp(e.at)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="db-empty">No activity yet.</p>
        )}
      </section>
      </div>
    </div>
  );
}
