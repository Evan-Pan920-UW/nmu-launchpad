import { DriveDocumentPicker } from "./DriveDocumentPicker";
import { siteTypeLabels } from "../data/siteTypeLabels";
import { useEffect, useRef, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import {
  dataSource,
  demoToday,
  ownerName,
  repository,
  statuses,
} from "../data/demo";
import type { Program, Status, Task } from "../data/demo";
import type {
  Blocker,
  HistoryEvent,
  TaskOverride,
  WorkspaceSettings,
  WorkspaceState,
} from "../data/workspace";

const date = (value: string) =>
  new Date(
    value.length === 10 ? `${value}T12:00:00Z` : value,
  ).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "America/Los_Angeles",
  });
const stamp = (value: string) =>
  new Date(value).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "America/Los_Angeles",
  });
export function Card({
  title,
  children,
  action,
}: {
  title: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <section className="panel">
      <div className="section-heading">
        <h2>{title}</h2>
        {action}
      </div>
      <div className="panel-body">{children}</div>
    </section>
  );
}
function Title({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <header className="page-heading">
      <div>
        <h1>{title}</h1>
        <p className="muted">{description}</p>
      </div>
      {action}
    </header>
  );
}
function Empty({ children }: { children: ReactNode }) {
  return <p className="empty-state">{children}</p>;
}
function StatusBadge({ status }: { status: string }) {
  return (
    <span
      className={`badge ${status === "Blocked" ? "blocked" : status === "Completed" ? "completed" : status === "In Progress" ? "progress" : "neutral"}`}
    >
      <span className="status-dot" />
      {status}
    </span>
  );
}
export function ProjectsPage({
  programs,
  tasks,
  openProject,
  create,
}: {
  programs: Program[];
  tasks: Task[];
  openProject: (id: string) => void;
  create?: () => void;
}) {
  const [search, setSearch] = useState("");
  const [view, setView] = useState("Active");
  const [siteType, setSiteType] = useState("");
  const [owner, setOwner] = useState("");
  const [blockedOnly, setBlockedOnly] = useState("");
  const [page, setPage] = useState(0);
  const phase = (program: Program) =>
    program.phase ??
    (tasks.some((task) => task.programId === program.id) &&
    tasks
      .filter((task) => task.programId === program.id)
      .every((task) => task.status === "Completed")
      ? "Archived"
      : "Active");
  const visible = programs
    .filter(
      (program) =>
        phase(program) === view &&
        (!owner ||
          tasks.some(
            (task) => task.programId === program.id && task.ownerId === owner,
          )) &&
        (!blockedOnly ||
          tasks.some(
            (task) =>
              task.programId === program.id && task.status === "Blocked",
          ) ===
            (blockedOnly === "yes")) &&
        (!siteType || program.siteType === siteType) &&
        `${program.name} ${program.location}`
          .toLowerCase()
          .includes(search.toLowerCase()),
    )
    .sort((a, b) => a.day1.localeCompare(b.day1));
  const current = Math.min(
    page,
    Math.max(0, Math.ceil(visible.length / 8) - 1),
  );
  return (
    <>
      <Title
        title="All Programs"
        description="Track program readiness across all sites."
        action={create && (
          <button className="primary" onClick={create}>
            Create program
          </button>
        )}
      />
      <div className="tabs">
        {["Active", "Upcoming", "Archived"].map((value) => (
          <button
            key={value}
            className={view === value ? "active" : ""}
            onClick={() => {
              setView(value);
              setPage(0);
            }}
          >
            {value} (
            {programs.filter((program) => phase(program) === value).length})
          </button>
        ))}
      </div>
      <div className="filters">
        <input
          placeholder="Search program or location"
          aria-label="Search programs"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(0);
          }}
        />
        <select
          aria-label="Program site type"
          value={siteType}
          onChange={(e) => {
            setSiteType(e.target.value);
            setPage(0);
          }}
        >
          <option value="">Site type: All</option>
          <option value="YMCA">{siteTypeLabels.YMCA}</option>
          <option value="Non-YMCA">{siteTypeLabels["Non-YMCA"]}</option>
        </select>
        <select
          aria-label="Program owner"
          value={owner}
          onChange={(e) => {
            setOwner(e.target.value);
            setPage(0);
          }}
        >
          <option value="">Owner: All</option>
          {[...new Set(tasks.map((task) => task.ownerId))].map((id) => (
            <option key={id} value={id}>
              {ownerName(id)}
            </option>
          ))}
        </select>
        <select
          aria-label="Program blockers"
          value={blockedOnly}
          onChange={(e) => {
            setBlockedOnly(e.target.value);
            setPage(0);
          }}
        >
          <option value="">Blockers: All</option>
          <option value="yes">With open blockers</option>
          <option value="no">No blockers</option>
        </select>
      </div>
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              {[
                "Program",
                "Location",
                "Site type",
                "Start date",
                "Progress",
                "Blocked",
                "Action",
              ].map((title) => (
                <th key={title}>{title}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visible.slice(current * 8, current * 8 + 8).map((program) => {
              const related = tasks.filter(
                (task) => task.programId === program.id,
              );
              const done = related.filter(
                (task) => task.status === "Completed",
              ).length;
              const blocked = related.filter(
                (task) => task.status === "Blocked",
              ).length;
              return (
                <tr key={program.id}>
                  <td>
                    <button
                      className="link project-link"
                      onClick={() => openProject(program.id)}
                    >
                      {program.name}
                    </button>
                  </td>
                  <td>{program.location}</td>
                  <td>{siteTypeLabels[program.siteType]}</td>
                  <td>{date(program.day1)}</td>
                  <td>
                    <div className="progress-cell">
                      <small>
                        {done} of {related.length} tasks
                      </small>
                      <progress
                        aria-label={`${program.name} progress`}
                        value={done}
                        max={related.length || 1}
                      />
                    </div>
                  </td>
                  <td>
                    {blocked ? (
                      <span className="badge blocked">{blocked} blocked</span>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td>
                    <button
                      className="link"
                      onClick={() => openProject(program.id)}
                    >
                      View program →
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!visible.length && <Empty>No programs match this view.</Empty>}
      </div>
      <div className="pagination">
        <span>{visible.length} programs · Sorted by start date ↑</span>
        <div className="actions">
          <button disabled={!current} onClick={() => setPage(current - 1)}>
            ← Previous
          </button>
          <span>
            Page {current + 1} of {Math.max(1, Math.ceil(visible.length / 8))}
          </span>
          <button
            disabled={(current + 1) * 8 >= visible.length}
            onClick={() => setPage(current + 1)}
          >
            Next →
          </button>
        </div>
      </div>
    </>
  );
}
export function Modal({
  title,
  children,
  close,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="workspace-dialog"
      onCancel={close}
      onClick={(event) => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <div className="section-heading">
        <h2>{title}</h2>
        <button aria-label="Close dialog" className="link" onClick={close}>
          ✕
        </button>
      </div>
      <div className="dialog-body">{children}</div>
    </dialog>
  );
}
export function HistoryTable({
  events,
  programs,
  tasks,
}: {
  events: HistoryEvent[];
  programs: Program[];
  tasks: Task[];
}) {
  return events.length ? (
    <div className="table-scroll">
      <table>
        <thead>
          <tr>
            {[
              "Timestamp · Pacific",
              "Person",
              "Program / task",
              "Event",
              "Change or note",
            ].map((title) => (
              <th key={title}>{title}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {events.map((event) => (
            <tr key={event.id}>
              <td>{stamp(event.at)}</td>
              <td>{event.person}</td>
              <td>
                {programs.find((program) => program.id === event.programId)
                  ?.name ?? "Workspace"}
                <small>
                  {tasks.find((task) => task.id === event.taskId)?.name}
                </small>
              </td>
              <td>{event.event}</td>
              <td>{event.detail}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  ) : (
    <Empty>No history matches this view.</Empty>
  );
}
export function HistoryPage({
  state,
  programs,
  tasks,
}: {
  state: WorkspaceState;
  programs: Program[];
  tasks: Task[];
}) {
  const [search, setSearch] = useState("");
  const [program, setProgram] = useState("");
  const [event, setEvent] = useState("");
  const [days, setDays] = useState("all");
  const [page, setPage] = useState(0);
  const visible = state.history.filter(
    (item) =>
      (!program || item.programId === program) &&
      (!event || item.event === event) &&
      (days === "all" ||
        Date.parse(item.at) >= Date.now() - Number(days) * 86400000) &&
      `${item.detail} ${item.person} ${item.event} ${programs.find((program) => program.id === item.programId)?.name}`
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  const current = Math.min(
    page,
    Math.max(0, Math.ceil(visible.length / 8) - 1),
  );
  return (
    <>
      <Title
        title="Program History"
        description="A timestamped record of onboarding changes across your programs."
      />
      <div className="filters">
        <input
          aria-label="Search history"
          placeholder="Search tasks, notes or people"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(0);
          }}
        />
        <select
          aria-label="History program"
          value={program}
          onChange={(e) => {
            setProgram(e.target.value);
            setPage(0);
          }}
        >
          <option value="">Program: All</option>
          {programs.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <select
          aria-label="History event"
          value={event}
          onChange={(e) => {
            setEvent(e.target.value);
            setPage(0);
          }}
        >
          <option value="">Event: All</option>
          {[...new Set(state.history.map((item) => item.event))].map(
            (value) => (
              <option key={value}>{value}</option>
            ),
          )}
        </select>
        <select
          aria-label="History date"
          value={days}
          onChange={(e) => {
            setDays(e.target.value);
            setPage(0);
          }}
        >
          <option value="all">All dates</option>
          <option value="7">Last 7 days</option>
          <option value="30">Last 30 days</option>
        </select>
      </div>
      <p className="message">
        Read-only demo audit trail. Changes made during this session appear
        first. All times Pacific.
      </p>
      <HistoryTable
        events={visible.slice(current * 8, current * 8 + 8)}
        programs={programs}
        tasks={tasks}
      />
      <div className="pagination">
        <span>
          {visible.length ? current * 8 + 1 : 0}–
          {Math.min((current + 1) * 8, visible.length)} of {visible.length}{" "}
          events
        </span>
        <div className="actions">
          <button disabled={!current} onClick={() => setPage(current - 1)}>
            ← Previous
          </button>
          <span>
            Page {current + 1} of {Math.max(1, Math.ceil(visible.length / 8))}
          </span>
          <button
            disabled={(current + 1) * 8 >= visible.length}
            onClick={() => setPage(current + 1)}
          >
            Next →
          </button>
        </div>
      </div>
    </>
  );
}
export function BlockersPage({
  state,
  programs,
  tasks,
  run,
  openTask,
  canEditTask,
}: {
  state: WorkspaceState;
  programs: Program[];
  tasks: Task[];
  run: (action: () => Promise<unknown>, message: string) => Promise<boolean>;
  openTask: (task: Task) => void;
  // Blockers can be reported or resolved only by the task owner or an admin (enforced by the server too).
  canEditTask: (task: Task) => boolean;
}) {
  const reportable = tasks.filter(
    (task) =>
      canEditTask(task) &&
      task.status !== "Completed" &&
      !state.blockers.some(
        (blocker) => blocker.taskId === task.id && !blocker.resolvedAt,
      ),
  );
  const reportablePrograms = programs.filter((p) =>
    reportable.some((task) => task.programId === p.id),
  );
  const [tab, setTab] = useState("Open");
  const [search, setSearch] = useState("");
  const [program, setProgram] = useState("");
  const [owner, setOwner] = useState("");
  const [reported, setReported] = useState("all");
  const [modal, setModal] = useState<"report" | Blocker | null>(null);
  const [programId, setProgramId] = useState(
    reportablePrograms[0]?.id ?? "",
  );
  const [taskId, setTaskId] = useState("");
  const [reason, setReason] = useState("Awaiting insurance");
  const [details, setDetails] = useState("");
  const [resolution, setResolution] = useState("");
  const [supportingUrl, setSupportingUrl] = useState("");
  const [status, setStatus] = useState<Status>("In Progress");
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState("");
  const available = reportable.filter((task) => task.programId === programId);
  const selectedId = available.some((task) => task.id === taskId)
    ? taskId
    : (available[0]?.id ?? "");
  const visible = state.blockers.filter((blocker) => {
    const task = tasks.find((task) => task.id === blocker.taskId);
    return (
      (tab === "All" ||
        (tab === "Resolved" ? !!blocker.resolvedAt : !blocker.resolvedAt)) &&
      (!program || task?.programId === program) &&
      (!owner || task?.ownerId === owner) &&
      (reported === "all" ||
        Date.parse(blocker.reportedAt) >=
          Date.now() - Number(reported) * 86400000) &&
      `${task?.name} ${blocker.reason} ${blocker.details}`
        .toLowerCase()
        .includes(search.toLowerCase())
    );
  });
  const blockedIds = new Set(
    tasks.filter((task) => task.status === "Blocked").map((task) => task.id),
  );
  function impacted(task: Task, seen = new Set<string>()): boolean {
    if (seen.has(task.id)) return false;
    seen.add(task.id);
    return task.dependencyIds.some(
      (id) =>
        blockedIds.has(id) ||
        !!tasks.find((other) => other.id === id && impacted(other, seen)),
    );
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setFormError("");
    try {
      const ok = await run(
        () =>
          modal === "report"
            ? repository.reportBlocker(selectedId, reason, details)
            : repository.resolveBlocker((modal as Blocker).id, {
                resolution,
                status,
                supportingUrl,
              }),
        modal === "report"
          ? "Blocker reported. Dependent task statuses are unchanged."
          : "Blocker resolved. Dependent task statuses are unchanged.",
      );
      if (ok) setModal(null);
      else
        setFormError(
          "Could not save. Check the message on the page and try again.",
        );
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Title
        title="Task Blockers"
        description="Track delays and help your team move programs forward."
        action={
          reportable.length > 0 && (
            <button
              className="primary"
              onClick={() => {
                setModal("report");
                if (!reportablePrograms.some((p) => p.id === programId))
                  setProgramId(reportablePrograms[0]?.id ?? "");
                setDetails("");
                setFormError("");
              }}
            >
              + Report blocker
            </button>
          )
        }
      />
      <div className="tabs">
        {["Open", "Resolved", "All"].map((value) => (
          <button
            className={tab === value ? "active" : ""}
            key={value}
            onClick={() => setTab(value)}
          >
            {value} (
            {
              state.blockers.filter(
                (item) =>
                  value === "All" ||
                  (value === "Open" ? !item.resolvedAt : !!item.resolvedAt),
              ).length
            }
            )
          </button>
        ))}
      </div>
      <div className="filters">
        <input
          placeholder="Search blockers or reasons"
          aria-label="Search blockers"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select
          aria-label="Blocker program"
          value={program}
          onChange={(e) => setProgram(e.target.value)}
        >
          <option value="">Program: All</option>
          {programs.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <select
          aria-label="Blocker owner"
          value={owner}
          onChange={(e) => setOwner(e.target.value)}
        >
          <option value="">Owner: All</option>
          {[...new Set(tasks.map((task) => task.ownerId))].map((id) => (
            <option key={id} value={id}>
              {ownerName(id)}
            </option>
          ))}
        </select>
        <select
          aria-label="Reported date"
          value={reported}
          onChange={(e) => setReported(e.target.value)}
        >
          <option value="all">Reported: All dates</option>
          <option value="7">Last 7 days</option>
          <option value="30">Last 30 days</option>
        </select>
      </div>
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              {[
                "Task / program",
                "Reason",
                "Task owner",
                "Reported",
                "Impact",
                "Action",
              ].map((title) => (
                <th key={title}>{title}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visible.map((blocker) => {
              const task = tasks.find((task) => task.id === blocker.taskId);
              return (
                <tr key={blocker.id}>
                  <td>
                    <button
                      className="link"
                      onClick={() => task && openTask(task)}
                    >
                      {task?.name ?? "Task unavailable"}
                    </button>
                    <small>
                      {programs.find((p) => p.id === task?.programId)?.name}
                    </small>
                  </td>
                  <td>
                    {blocker.reason}
                    <small>{blocker.details}</small>
                    {blocker.resolution && (
                      <small>Resolution: {blocker.resolution}</small>
                    )}
                    {blocker.supportingUrl && (
                      <small>
                        <a
                          href={blocker.supportingUrl}
                          target="_blank"
                          rel="noreferrer"
                        >
                          Supporting document ↗
                        </a>
                      </small>
                    )}
                  </td>
                  <td>{ownerName(task?.ownerId ?? "")}</td>
                  <td>
                    {stamp(blocker.reportedAt)}
                    {blocker.resolvedAt && (
                      <small>Resolved {stamp(blocker.resolvedAt)}</small>
                    )}
                  </td>
                  <td>
                    <StatusBadge
                      status={blocker.resolvedAt ? "Completed" : "Blocked"}
                    />
                  </td>
                  <td>
                    {!blocker.resolvedAt && task && canEditTask(task) && (
                      <button
                        className="link"
                        onClick={() => {
                          setModal(blocker);
                          setResolution("");
                          setSupportingUrl("");
                          setFormError("");
                        }}
                      >
                        Review / Resolve →
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!visible.length && <Empty>No blockers match this view.</Empty>}
      </div>
      <Card title="Downstream tasks to watch">
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Dependent task</th>
                <th>Prerequisite</th>
                <th>Current status</th>
                <th>Due</th>
                <th>Warning</th>
              </tr>
            </thead>
            <tbody>
              {tasks
                .filter((task) => task.status !== "Completed" && impacted(task))
                .map((task) => (
                  <tr key={task.id}>
                    <td>
                      <button className="link" onClick={() => openTask(task)}>
                        {task.name}
                      </button>
                    </td>
                    <td>
                      {task.dependencyIds
                        .map(
                          (id) => tasks.find((other) => other.id === id)?.name,
                        )
                        .join(", ")}
                    </td>
                    <td>
                      <StatusBadge status={task.status} />
                    </td>
                    <td>{date(task.dueDate)}</td>
                    <td>
                      <span className="badge overdue">Potential delay</span>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
        <p className="muted">
          Warnings are informational. Resolving a blocker does not complete
          dependent tasks.
        </p>
      </Card>
      {modal && (
        <Modal
          title={modal === "report" ? "Report a blocker" : "Resolve blocker"}
          close={() => !busy && setModal(null)}
        >
          <form className="stack" onSubmit={submit}>
            {modal === "report" ? (
              <>
                <p className="muted">
                  Record a delay and notify the task owner in the demo.
                </p>
                <label>
                  Program *
                  <select
                    value={programId}
                    onChange={(e) => {
                      setProgramId(e.target.value);
                      setTaskId("");
                    }}
                  >
                    {reportablePrograms.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Task *
                  <select
                    required
                    value={selectedId}
                    onChange={(e) => setTaskId(e.target.value)}
                  >
                    <option value="" disabled>
                      Select an open task
                    </option>
                    {available.map((task) => (
                      <option key={task.id} value={task.id}>
                        {task.name}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="metadata">
                  <label>
                    Task owner
                    <input
                      readOnly
                      value={ownerName(
                        tasks.find((task) => task.id === selectedId)?.ownerId ??
                          "",
                      )}
                    />
                  </label>
                  <label>
                    Reported by
                    <input readOnly value="Maya Chen" />
                  </label>
                </div>
                <label>
                  Reason *
                  <select
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                  >
                    {[
                      "Awaiting insurance",
                      "Awaiting approval",
                      "Missing information",
                      "Staffing issue",
                      "Partner response",
                      "Other",
                    ].map((value) => (
                      <option key={value}>{value}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Details *
                  <textarea
                    required
                    value={details}
                    onChange={(e) => setDetails(e.target.value)}
                  />
                </label>
                <p className="message">
                  The selected task becomes Blocked. Dependent tasks show
                  potential-delay warnings; their statuses stay unchanged.
                </p>
              </>
            ) : (
              <>
                <p>
                  <strong>
                    {tasks.find((task) => task.id === modal.taskId)?.name}
                  </strong>
                </p>
                <p className="message">
                  {modal.reason}: {modal.details}
                </p>
                <label>
                  Resolution notes *
                  <textarea
                    required
                    value={resolution}
                    onChange={(e) => setResolution(e.target.value)}
                  />
                </label>
                <label>
                  Supporting Drive link
                  <input
                    type="url"
                    placeholder="https://drive.google.com/…"
                    value={supportingUrl}
                    onChange={(e) => setSupportingUrl(e.target.value)}
                  />
                </label>
                <label>
                  New task status *
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as Status)}
                  >
                    {statuses
                      .filter((value) => value !== "Blocked")
                      .map((value) => (
                        <option key={value}>{value}</option>
                      ))}
                  </select>
                </label>
                <p className="muted">
                  This clears the blocker warning. Dependent task statuses
                  remain unchanged.
                </p>
              </>
            )}
            {formError && (
              <p role="alert" className="message error">
                {formError}
              </p>
            )}
            <div className="actions end">
              <button
                type="button"
                disabled={busy}
                onClick={() => setModal(null)}
              >
                Cancel
              </button>
              <button
                className="primary"
                disabled={busy || (modal === "report" && !selectedId)}
              >
                {busy
                  ? "Saving…"
                  : modal === "report"
                    ? "Report blocker"
                    : "Resolve & save"}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}

export function ProjectPage({
  program,
  programs,
  tasks,
  state,
  openTask,
  editDay1,
  back,
  run,
  canAddNote,
}: {
  canAddNote: boolean;
  program: Program;
  programs: Program[];
  tasks: Task[];
  state: WorkspaceState;
  openTask: (task: Task) => void;
  editDay1?: (day1: string) => Promise<unknown>;
  back: () => void;
  run: (action: () => Promise<unknown>, message: string) => Promise<boolean>;
}) {
  const [note, setNote] = useState("");
  const [newDay1, setNewDay1] = useState<string | null>(null);
  const [savingDay1, setSavingDay1] = useState(false);
  const [addingNote, setAddingNote] = useState(false);
  const [noteBusy, setNoteBusy] = useState(false);
  const related = tasks.filter((task) => task.programId === program.id);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const visible = related.filter(
    (task) =>
      (!status || task.status === status) &&
      task.name.toLowerCase().includes(search.toLowerCase()),
  );
  return (
    <>
      <button className="link" onClick={back}>
        ← All Programs
      </button>
      <Title
        title={program.name}
        description={`${program.location} · ${siteTypeLabels[program.siteType]} · Starts ${date(program.day1)}`}
      />
      <div className="detail-columns">
        <Card title="Program overview">
          <p>Start: {date(program.day1)} · Coordinator: Maya Chen</p>
          {editDay1 && newDay1 === null && (
            <button onClick={() => setNewDay1(program.day1)}>Edit Day 1</button>
          )}
          {editDay1 && newDay1 !== null && (
            <form onSubmit={async (event) => {
              event.preventDefault();
              setSavingDay1(true);
              try {
                if (await run(() => editDay1(newDay1), "Program start date updated.")) {
                  setNewDay1(null);
                }
              } finally {
                setSavingDay1(false);
              }
            }}>
              <label>
                Program start date (Day 1)
                <input type="date" required value={newDay1} onChange={(event) => setNewDay1(event.target.value)} />
              </label>
              <p>Adjust existing deadlines separately in Assignments &amp; deadlines.</p>
              <button type="submit" disabled={savingDay1 || !newDay1 || newDay1 === program.day1}>Save Day 1</button>
              <button type="button" disabled={savingDay1} onClick={() => setNewDay1(null)}>Cancel</button>
            </form>
          )}
          <p>
            {related.filter((task) => task.status === "Completed").length} of{" "}
            {related.length} tasks complete ·{" "}
            {Math.round(
              (related.filter((task) => task.status === "Completed").length /
                (related.length || 1)) *
                100,
            )}
            %
          </p>
        </Card>
        <Card title="Readiness">
          <div className="actions">
            <StatusBadge
              status={
                related.some((task) => task.status === "Blocked")
                  ? "Blocked"
                  : related.every((task) => task.status === "Completed")
                    ? "Completed"
                    : "In Progress"
              }
            />
            {related.some((task) => task.status === "Blocked") && (
              <span className="badge overdue">Potential delay</span>
            )}
          </div>
          <p className="muted">
            {related.filter((task) => task.status === "Blocked").length} open
            blockers ·{" "}
            {
              related.filter(
                (task) =>
                  task.status !== "Completed" && task.dueDate < demoToday,
              ).length
            }{" "}
            overdue tasks
          </p>
        </Card>
      </div>
      {related.some((task) => task.status === "Blocked") && (
        <p className="message delay-warning">
          A blocked prerequisite adds a potential-delay warning. Dependent task
          statuses stay unchanged.
        </p>
      )}
      <Card title="Task timeline">
        <div className="filters">
          <input
            aria-label="Search program tasks"
            placeholder="Search tasks"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <select
            aria-label="Program task status"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            <option value="">Status: All</option>
            {statuses.map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </div>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Task</th>
                <th>Owner</th>
                <th>Due</th>
                <th>Status</th>
                <th>Dependencies</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((task) => (
                <tr key={task.id}>
                  <td>
                    <button className="link" onClick={() => openTask(task)}>
                      {task.name}
                    </button>
                  </td>
                  <td>{ownerName(task.ownerId)}</td>
                  <td>{date(task.dueDate)}</td>
                  <td>
                    <StatusBadge status={task.status} />
                  </td>
                  <td>
                    {task.dependencyIds
                      .map((id) => tasks.find((other) => other.id === id)?.name)
                      .join(", ") || "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!visible.length && <Empty>No tasks match these filters.</Empty>}
        </div>
      </Card>
      <div className="detail-columns">
        <Card title="Documents · Google Drive">
          <p className="muted">
            No documents connected. Your team will link the program folder here.
          </p>
        </Card>
        <Card
          title="Program notes"
          action={
            canAddNote && (
              <button className="link" onClick={() => setAddingNote(!addingNote)}>
                + Add note
              </button>
            )
          }
        >
          {state.programNotes
            .filter((item) => item.programId === program.id)
            .map((item) => (
              <div key={item.id}>
                <small>
                  {item.person} · {stamp(item.at)}
                </small>
                <p>{item.text}</p>
              </div>
            ))}
          {!state.programNotes.some(
            (item) => item.programId === program.id,
          ) && <p className="muted">No program notes yet.</p>}
          {addingNote && (
            <form
              className="stack"
              onSubmit={async (e) => {
                e.preventDefault();
                if (noteBusy) return;
                setNoteBusy(true);
                const ok = await run(
                  () => repository.addProgramNote(program.id, note),
                  "Program note saved.",
                );
                if (ok) {
                  setNote("");
                  setAddingNote(false);
                }
                setNoteBusy(false);
              }}
            >
              <label>
                Program note
                <textarea
                  required
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
              </label>
              <div className="actions">
                <button className="primary" disabled={noteBusy}>
                  Save note
                </button>
                <button type="button" onClick={() => setAddingNote(false)}>
                  Cancel
                </button>
              </div>
            </form>
          )}
          <small>Notes are timestamped in Program History.</small>
        </Card>
      </div>
      <Card title="Recent program history">
        <HistoryTable
          events={state.history
            .filter((event) => event.programId === program.id)
            .slice(0, 5)}
          programs={programs}
          tasks={tasks}
        />
      </Card>
    </>
  );
}

type AdminProps = {
  settings: WorkspaceSettings;
  programs: Program[];
  tasks: Task[];
  run: (action: () => Promise<unknown>, message: string) => Promise<boolean>;
};
export function AdminPage({ settings, programs, tasks, run }: AdminProps) {
  const [tab, setTab] = useState("Task templates");
  const [draft, setDraft] = useState(() => structuredClone(settings));
  const [calendarWarning, setCalendarWarning] = useState("");
  const [siteType, setSiteType] = useState("YMCA");
  const [templateId, setTemplateId] = useState(
    settings.templates.YMCA[0]?.id ?? "",
  );
  const [programId, setProgramId] = useState(programs[0]?.id ?? "");
  const [taskId, setTaskId] = useState("");
  const [override, setOverride] = useState<TaskOverride | null>(null);
  const [userId, setUserId] = useState("alex");
  const [invite, setInvite] = useState(false);
  const [inviteError, setInviteError] = useState("");
  const [busy, setBusy] = useState(false);
  const [previewEmail, setPreviewEmail] = useState(false);
  const rows = draft.templates[siteType];
  const template = rows.find((row) => row.id === templateId) ?? rows[0];
  const related = tasks.filter((task) => task.programId === programId);
  const task = related.find((task) => task.id === taskId) ?? related[0];
  const selectedUser =
    draft.users.find((user) => user.id === userId) ?? draft.users[0];
  const isDirty = JSON.stringify(draft) !== JSON.stringify(settings);
  function editTemplate(patch: Partial<typeof template>) {
    setDraft((current) => ({
      ...current,
      templates: {
        ...current.templates,
        [siteType]: rows.map((row) =>
          row.id === template.id ? { ...row, ...patch } : row,
        ),
      },
    }));
  }
  async function save() {
    if (busy) return;
    setBusy(true);
    await run(
      () => repository.saveSettings(draft),
      "Settings saved for this demo session.",
    );
    setBusy(false);
  }
  const assignment =
    override ??
    (task
      ? {
          ownerId: task.ownerId,
          dueDate: task.dueDate,
          dependencyIds: task.dependencyIds,
          reason: "",
        }
      : null);
  function editAssignment(patch: Partial<TaskOverride>) {
    if (assignment) setOverride({ ...assignment, ...patch });
  }
  return (
    <>
      <Title
        title="Admin Settings"
        description="Manage templates, assignments, team access and notifications."
        action={<span className="badge draft">Admin preview · Mock only</span>}
      />
      <p className="message">
        You are previewing admin controls as Sam Patel. This demo switch does
        not grant real permissions. Email and connections are simulated.
      </p>
      {calendarWarning && <p role="status">{calendarWarning}</p>}
      <div className="tabs">
        {[
          "Task templates",
          "Assignments & deadlines",
          "Users & roles",
          "Notifications & connections",
        ].map((value) => (
          <button
            key={value}
            className={tab === value ? "active" : ""}
            onClick={() => setTab(value)}
          >
            {value}
          </button>
        ))}
      </div>
      {tab === "Task templates" && (
        <>
          <div className="filters">
            <select
              aria-label="Site template"
              value={siteType}
              onChange={(e) => {
                setSiteType(e.target.value);
                setTemplateId("");
              }}
            >
              <option value="YMCA">{siteTypeLabels.YMCA}</option>
              <option value="Non-YMCA">{siteTypeLabels["Non-YMCA"]}</option>
            </select>
            <span className="badge draft">
              {rows.length} tasks · v{draft.templateVersions[siteType] ?? 1}
            </span>
            <button
              onClick={() => {
                const id = crypto.randomUUID();
                setDraft({
                  ...draft,
                  templates: {
                    ...draft.templates,
                    [siteType]: [
                      ...rows,
                      {
                        id,
                        name: "New task",
                        role: "Coordinator",
                        days: -7,
                        dependencyId: "",
                        instructions: "",
                      },
                    ],
                  },
                });
                setTemplateId(id);
              }}
            >
              + Add template task
            </button>
          </div>
          <div className="detail-columns">
            <Card title={`${siteTypeLabels[siteType]} onboarding tasks`}>
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Task</th>
                      <th>Role</th>
                      <th>Offset</th>
                      <th>Dependency</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => (
                      <tr
                        className={row.id === template.id ? "selected-row" : ""}
                        key={row.id}
                      >
                        <td>
                          <button
                            className="link"
                            onClick={() => setTemplateId(row.id)}
                          >
                            {row.name}
                          </button>
                        </td>
                        <td>{row.role}</td>
                        <td>{row.days} days</td>
                        <td>
                          {rows.find((item) => item.id === row.dependencyId)
                            ?.name ?? "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="muted">
                Template changes apply to newly created programs. Existing
                program tasks keep their current values.
              </p>
            </Card>
            <Card title={`Edit task: ${template.name}`}>
              <label>
                Task name *
                <input
                  value={template.name}
                  onChange={(e) => editTemplate({ name: e.target.value })}
                />
              </label>
              <label>
                Default program role
                <select
                  value={template.role}
                  onChange={(e) => editTemplate({ role: e.target.value })}
                >
                  {[
                    "Coordinator",
                    "Operations",
                    "Outreach",
                    "Administrator",
                  ].map((role) => (
                    <option key={role}>{role}</option>
                  ))}
                </select>
              </label>
              <label>
                Days relative to program start
                <input
                  type="number"
                  value={template.days}
                  onChange={(e) =>
                    editTemplate({ days: Number(e.target.value) })
                  }
                />
                <small>Negative values are before Day 1.</small>
              </label>
              <label>
                Prerequisite
                <select
                  value={template.dependencyId}
                  onChange={(e) =>
                    editTemplate({ dependencyId: e.target.value })
                  }
                >
                  <option value="">None</option>
                  {rows
                    .filter((row) => row.id !== template.id)
                    .map((row) => (
                      <option key={row.id} value={row.id}>
                        {row.name}
                      </option>
                    ))}
                </select>
              </label>
              <label>
                Task instructions
                <textarea
                  value={template.instructions}
                  onChange={(e) =>
                    editTemplate({ instructions: e.target.value })
                  }
                />
              </label>
              <label>
                Document template link
                <input
                  type="url"
                  placeholder="https://drive.google.com/…"
                  value={template.documentUrl ?? ""}
                  onChange={(e) =>
                    editTemplate({ documentUrl: e.target.value })
                  }
                />
              </label>
              <DriveDocumentPicker onSelect={(documentUrl) => editTemplate({ documentUrl })} />
              <div className="actions">
                <button
                  className="primary"
                  disabled={busy || !isDirty}
                  onClick={save}
                >
                  Save template
                </button>
                <button
                  disabled={rows.length <= 1}
                  onClick={() => {
                    setDraft({
                      ...draft,
                      templates: {
                        ...draft.templates,
                        [siteType]: rows
                          .filter((row) => row.id !== template.id)
                          .map((row) =>
                            row.dependencyId === template.id
                              ? { ...row, dependencyId: "" }
                              : row,
                          ),
                      },
                    });
                    setTemplateId("");
                  }}
                >
                  Remove task
                </button>
              </div>
            </Card>
          </div>
        </>
      )}
      {tab === "Assignments & deadlines" && (
        <>
          <div className="summary">
            <label>
              Program
              <select
                value={programId}
                onChange={(e) => {
                  setProgramId(e.target.value);
                  setTaskId("");
                  setOverride(null);
                }}
              >
                {programs.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            <div>
              <small>Start date</small>
              {programs.find((p) => p.id === programId)
                ? date(programs.find((p) => p.id === programId)!.day1)
                : "—"}
            </div>
            <div>
              <small>Coordinator</small>Maya Chen
            </div>
          </div>
          <div className="detail-columns">
            <div className="stack">
              <Card title="Role assignments">
                <table>
                  <thead>
                    <tr>
                      <th>Role</th>
                      <th>Default owner</th>
                      <th>Open tasks</th>
                    </tr>
                  </thead>
                  <tbody>
                    {draft.users
                      .filter((user) => user.access !== "External partner")
                      .map((user) => (
                        <tr key={user.id}>
                          <td>{user.role}</td>
                          <td>{user.name}</td>
                          <td>
                            {
                              related.filter(
                                (task) =>
                                  task.ownerId === user.id &&
                                  task.status !== "Completed",
                              ).length
                            }
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
                <small>
                  Change default role owners in Users & roles. Per-task
                  overrides are edited here.
                </small>
              </Card>
              <Card title="Task overrides">
                <table>
                  <thead>
                    <tr>
                      <th>Task</th>
                      <th>Owner</th>
                      <th>Deadline</th>
                    </tr>
                  </thead>
                  <tbody>
                    {related.map((row) => (
                      <tr key={row.id}>
                        <td>
                          <button
                            className="link"
                            onClick={() => {
                              setTaskId(row.id);
                              setOverride(null);
                            }}
                          >
                            {row.name}
                          </button>
                        </td>
                        <td>{ownerName(row.ownerId)}</td>
                        <td>{date(row.dueDate)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Card>
            </div>
            {task && assignment ? (
              <Card title={`Edit: ${task.name}`}>
                <form
                  className="stack"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (busy) return;
                    setBusy(true);
                    setCalendarWarning("");
                    const ok = await run(
                      async () => {
                        const updated: Task = await repository.updateTaskAssignment(task.id, assignment);
                        setCalendarWarning(updated.calendarSyncWarning ?? "");
                      },
                      "Task assignment saved. Notification simulated; history updated.",
                    );
                    if (ok) setOverride(null);
                    setBusy(false);
                  }}
                >
                  <label>
                    Task owner *
                    <select
                      required
                      value={assignment.ownerId}
                      onChange={(e) =>
                        editAssignment({ ownerId: e.target.value })
                      }
                    >
                      <option value="" disabled>
                        Select owner
                      </option>
                      {draft.users
                        .filter((user) => user.state === "Active")
                        .map((user) => (
                          <option key={user.id} value={user.id}>
                            {user.name}
                          </option>
                        ))}
                    </select>
                  </label>
                  <label>
                    Due date *
                    <input
                      type="date"
                      required
                      value={assignment.dueDate}
                      onChange={(e) =>
                        editAssignment({ dueDate: e.target.value })
                      }
                    />
                  </label>
                  <fieldset className="check-list">
                    <legend>Dependencies</legend>
                    {related
                      .filter((row) => row.id !== task.id)
                      .map((row) => (
                        <label className="check" key={row.id}>
                          <input
                            type="checkbox"
                            checked={assignment.dependencyIds.includes(row.id)}
                            onChange={(e) =>
                              editAssignment({
                                dependencyIds: e.target.checked
                                  ? [...assignment.dependencyIds, row.id]
                                  : assignment.dependencyIds.filter(
                                      (id) => id !== row.id,
                                    ),
                              })
                            }
                          />
                          {row.name}
                        </label>
                      ))}
                  </fieldset>
                  <label>
                    Reason for change *
                    <textarea
                      required
                      value={assignment.reason}
                      onChange={(e) =>
                        editAssignment({ reason: e.target.value })
                      }
                    />
                  </label>
                  <p className="message">
                    Previous and new values are logged. Dependent task statuses
                    stay unchanged.
                  </p>
                  <div className="actions">
                    <button className="primary" disabled={busy}>
                      Save & notify owner
                    </button>
                    <button type="button" onClick={() => setOverride(null)}>
                      Cancel
                    </button>
                  </div>
                </form>
              </Card>
            ) : (
              <Empty>No tasks for this program.</Empty>
            )}
          </div>
        </>
      )}
      {tab === "Users & roles" && (
        <>
          <div className="actions end">
            <button className="primary" onClick={() => setInvite(true)}>
              + Invite user
            </button>
          </div>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  {[
                    "User / email",
                    "Access role",
                    "Program role",
                    "Access scope",
                    "Account",
                    "Action",
                  ].map((title) => (
                    <th key={title}>{title}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {draft.users.map((user) => (
                  <tr key={user.id}>
                    <td>
                      {user.name}
                      <small>{user.email}</small>
                    </td>
                    <td>{user.access}</td>
                    <td>{user.role}</td>
                    <td>
                      {user.access === "Admin"
                        ? "All programs and settings"
                        : user.access === "External partner"
                          ? `${user.sharedTaskIds.length} explicitly shared tasks`
                          : "Assigned tasks + all progress"}
                    </td>
                    <td>
                      <StatusBadge status={user.state} />
                    </td>
                    <td>
                      <button
                        className="link"
                        onClick={() => setUserId(user.id)}
                      >
                        Edit role / sharing →
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="detail-columns">
            <Card title="Role permissions">
              <table>
                <thead>
                  <tr>
                    <th>Permission</th>
                    <th>Staff</th>
                    <th>Admin</th>
                    <th>External partner</th>
                  </tr>
                </thead>
                <tbody>
                  {[
                    [
                      "View program progress",
                      "All",
                      "All",
                      "Shared tasks only",
                    ],
                    [
                      "Edit task status and notes",
                      "Assigned",
                      "All",
                      "Shared tasks only",
                    ],
                    ["Report blockers", "Assigned", "All", "Shared tasks only"],
                    ["Manage programs and templates", "No", "Yes", "No"],
                    ["Edit assignments and deadlines", "No", "Yes", "No"],
                    ["Manage users and roles", "No", "Yes", "No"],
                    ["View history", "Program history", "All", "Shared events"],
                  ].map((row) => (
                    <tr key={row[0]}>
                      {row.map((value, i) => (
                        <td key={i}>{value}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
              <small>
                Permission rules shown for review. Real authentication and
                access enforcement require backend support.
              </small>
            </Card>
            <Card title={`Manage access: ${selectedUser.name}`}>
              <label>
                Access role
                <select
                  value={selectedUser.access}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      users: draft.users.map((user) =>
                        user.id === selectedUser.id
                          ? { ...user, access: e.target.value }
                          : user,
                      ),
                    })
                  }
                >
                  {["Admin", "Staff", "External partner"].map((value) => (
                    <option key={value}>{value}</option>
                  ))}
                </select>
              </label>
              <label>
                Program role
                <select
                  value={selectedUser.role}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      users: draft.users.map((user) =>
                        user.id === selectedUser.id
                          ? { ...user, role: e.target.value }
                          : user,
                      ),
                    })
                  }
                >
                  {[
                    "Administrator",
                    "Coordinator",
                    "Operations",
                    "Outreach",
                    "Site contact",
                  ].map((value) => (
                    <option key={value}>{value}</option>
                  ))}
                </select>
              </label>
              {selectedUser.access === "External partner" && (
                <fieldset className="check-list">
                  <legend>Explicitly shared tasks</legend>
                  {tasks.map((task) => (
                    <label className="check" key={task.id}>
                      <input
                        type="checkbox"
                        checked={selectedUser.sharedTaskIds.includes(task.id)}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            users: draft.users.map((user) =>
                              user.id === selectedUser.id
                                ? {
                                    ...user,
                                    sharedTaskIds: e.target.checked
                                      ? [...user.sharedTaskIds, task.id]
                                      : user.sharedTaskIds.filter(
                                          (id) => id !== task.id,
                                        ),
                                  }
                                : user,
                            ),
                          })
                        }
                      />
                      {task.name}
                      <small>
                        {programs.find((p) => p.id === task.programId)?.name}
                      </small>
                    </label>
                  ))}
                </fieldset>
              )}
              <p className="message">
                Partner access applies only to explicitly shared tasks. Google
                Drive permissions must be granted separately.
              </p>
              <div className="actions">
                <button
                  className="primary"
                  disabled={busy || !isDirty}
                  onClick={save}
                >
                  Save role & sharing
                </button>
                <button
                  onClick={() =>
                    setDraft({
                      ...draft,
                      users: draft.users.map((user) =>
                        user.id === selectedUser.id
                          ? { ...user, state: "Revoked", sharedTaskIds: [] }
                          : user,
                      ),
                    })
                  }
                >
                  Revoke access
                </button>
              </div>
              <small>
                Save changes to apply the demo access state. Invitations do not
                send real email.
              </small>
            </Card>
          </div>
        </>
      )}
      {tab === "Notifications & connections" && (
        <div className="detail-columns">
          <div className="stack">
            <Card title="Owner notification rules">
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Event</th>
                      <th>Email</th>
                      <th>In-app</th>
                      <th>Recipient</th>
                    </tr>
                  </thead>
                  <tbody>
                    {draft.rules.map((rule, i) => (
                      <tr key={rule.event}>
                        <td>{rule.event}</td>
                        {(["email", "inApp"] as const).map((channel) => (
                          <td key={channel}>
                            <input
                              aria-label={`${rule.event} ${channel}`}
                              type="checkbox"
                              checked={rule[channel]}
                              onChange={(e) =>
                                setDraft({
                                  ...draft,
                                  rules: draft.rules.map((row, index) =>
                                    index === i
                                      ? { ...row, [channel]: e.target.checked }
                                      : row,
                                  ),
                                })
                              }
                            />
                          </td>
                        ))}
                        <td>{rule.recipient}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="metadata">
                <label>
                  Daily deadline emails
                  <input
                    type="time"
                    value={draft.deliveryTime}
                    onChange={(e) =>
                      setDraft({ ...draft, deliveryTime: e.target.value })
                    }
                  />
                </label>
                <label>
                  Timezone
                  <select
                    value={draft.timezone}
                    onChange={(e) =>
                      setDraft({ ...draft, timezone: e.target.value })
                    }
                  >
                    <option>America/Los_Angeles</option>
                    <option>America/New_York</option>
                    <option>UTC</option>
                  </select>
                </label>
              </div>
              <p className="muted">
                Task changes notify immediately. Completed tasks do not receive
                deadline reminders. Delivery is simulated until the email
                backend is connected.
              </p>
              <div className="actions">
                <button
                  className="primary"
                  disabled={busy || !isDirty}
                  onClick={save}
                >
                  Save notification rules
                </button>
                <button onClick={() => setPreviewEmail(true)}>
                  Preview email
                </button>
              </div>
            </Card>
            <Card title="Example in-app alerts">
              <div className="message">
                Deadline approaching · Sign site agreement is due today.
              </div>
              <div className="message delay-warning">
                Potential delay · Confirm insurance is blocked.
              </div>
            </Card>
          </div>
          <div className="stack">
            <Card title="Airtable · System of record">
              <StatusBadge
                status={dataSource === "mock" ? "Mock data" : "API mode"}
              />
              <p>
                Programs, tasks, roles and dependencies use Sahra’s data
                adapter.
              </p>
              <p className="muted">
                Admin settings and blocker reporting are mock-only until their
                backend endpoints are added. Credentials are configured on the
                server.
              </p>
            </Card>
            <Card title="Google Drive · Documents">
              <StatusBadge status="Not connected" />
              <p>Folder convention: NMU / 2027 / [Program name]</p>
              <p className="muted">
                Document links and permissions will be configured with the team.
              </p>
            </Card>
          </div>
        </div>
      )}
      {isDirty && (
        <div className="unsaved-bar">
          <span>Unsaved settings changes</span>
          <button onClick={() => setDraft(structuredClone(settings))}>
            Discard changes
          </button>
          <button className="primary" disabled={busy} onClick={save}>
            Save changes
          </button>
        </div>
      )}
      {invite && (
        <Modal title="Invite user · Demo" close={() => setInvite(false)}>
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              const form = new FormData(e.currentTarget);
              const email = String(form.get("email")).trim();
              if (
                draft.users.some(
                  (user) => user.email.toLowerCase() === email.toLowerCase(),
                )
              ) {
                setInviteError("This email is already in the team.");
                return;
              }
              setInviteError("");
              const id = crypto.randomUUID();
              setDraft({
                ...draft,
                users: [
                  ...draft.users,
                  {
                    id,
                    name: String(form.get("name")).trim(),
                    email,
                    access: String(form.get("access")),
                    role: "Site contact",
                    state: "Invited",
                    sharedTaskIds: [],
                  },
                ],
              });
              setUserId(id);
              setInvite(false);
            }}
          >
            <label>
              Name *<input name="name" required />
            </label>
            <label>
              Email *<input name="email" type="email" required />
            </label>
            <label>
              Access role
              <select name="access">
                <option>Staff</option>
                <option>External partner</option>
                <option>Admin</option>
              </select>
            </label>
            <p className="muted">
              Adds a draft invitation. Save settings to keep it for this
              session. No email is sent.
            </p>
            <button className="primary">Add invitation</button>
            {inviteError && (
              <p className="message error" role="alert">
                {inviteError}
              </p>
            )}
          </form>
        </Modal>
      )}
      {previewEmail && (
        <Modal
          title="Email preview · Not sent"
          close={() => setPreviewEmail(false)}
        >
          <div className="stack">
            <small>To: Maya Chen · maya@example.org</small>
            <h2>Reminder: Sign site agreement is due today</h2>
            <p>
              hi maya, your task for Tacoma Community Pool is due today. please
              review the task and update your progress.
            </p>
            <p className="message">
              This is a preview of the notification format. Email delivery is
              not connected.
            </p>
          </div>
        </Modal>
      )}
    </>
  );
}
