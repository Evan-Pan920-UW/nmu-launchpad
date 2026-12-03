import { TaskCalendarButton } from "./components/TaskCalendarButton";
import { TasksView } from "./components/MyTasks";
import { Dashboard } from "./components/Dashboard";
import { siteTypeLabels } from "./data/siteTypeLabels";
import {
  AdminPage,
  BlockersPage,
  HistoryPage,
  ProjectPage,
  ProjectsPage,
  Modal,
} from "./components/WorkspacePages";
import { createWorkspaceState } from "./data/workspace";
import type { WorkspaceState } from "./data/workspace";
import { useEffect, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import {
  accessOf,
  dataSource,
  isCurrentUser,
  ownerName,
  repository,
  sampleUser,
  statuses,
  today,
} from "./data/demo";
import type { Program, ProgramInput, Status, Task, Viewer } from "./data/demo";
import { Icon } from "./components/Icon";
import type { IconName } from "./components/Icon";

type Page =
  | "tasks"
  | "detail"
  | "dashboard"
  | "create"
  | "timeline"
  | "programs"
  | "project"
  | "blockers"
  | "history"
  | "admin";
const date = (value: string) =>
  new Date(`${value}T12:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
const isOpen = (task: Task) => task.status !== "Completed";
// Header/dashboard date, e.g. "Mon, Mar 1, 2027".
const todayLabel = (weekday: "short" | "long", month: "short" | "long") =>
  new Date(`${today()}T12:00:00Z`).toLocaleDateString("en-US", {
    weekday,
    month,
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
function Badge({ children }: { children: ReactNode }) {
  const tone =
    children === "Blocked"
      ? "blocked"
      : children === "In Progress"
        ? "progress"
        : children === "Completed"
          ? "completed"
          : children === "Draft preview"
            ? "draft"
            : children === "Overdue"
              ? "overdue"
              : "neutral";
  return (
    <span className={`badge ${tone}`}>
      <span className="status-dot" />
      {children}
    </span>
  );
}
function Panel({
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
function Heading({
  title,
  subtitle,
  action,
  badge,
  breadcrumb,
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
  badge?: ReactNode;
  breadcrumb?: ReactNode;
}) {
  return (
    <header className="page-heading">
      <div>
        {breadcrumb && <div className="breadcrumb">{breadcrumb}</div>}
        <div className="title-line">
          <h1>{title}</h1>
          {badge}
        </div>
        {subtitle && <p className="muted">{subtitle}</p>}
      </div>
      {action}
    </header>
  );
}
function Steps({ review = false }: { review?: boolean }) {
  return (
    <ol className="steps" aria-label="Program creation steps">
      <li className={review ? "done" : "current"}>
        <span>{review ? "✓" : "1"}</span>Program details
      </li>
      <li className={review ? "current" : ""}>
        <span>2</span>Review timeline
      </li>
    </ol>
  );
}
export default function App({
  viewer,
  onSignOut,
}: {
  viewer: Viewer;
  onSignOut: () => void;
}) {
  const [workspaceState, setWorkspaceState] =
    useState<WorkspaceState>(createWorkspaceState);
  const [projectId, setProjectId] = useState("");
  const [showAlerts, setShowAlerts] = useState(false);
  // Admin pages are shown only to accounts listed in ADMIN_EMAILS.
  const isAdmin = viewer.isAdmin;
  // External partners see only tasks shared with them; the server also refuses their notes and blocker changes.
  const access = accessOf(viewer);
  const isPartner = access === "External partner";
  // Same rule as the server: the task owner or an admin.
  const canEditTask = (task: Task) => isAdmin || isCurrentUser(task.ownerId);
  const [page, setPage] = useState<Page>("tasks");
  const [programs, setPrograms] = useState<Program[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [selected, setSelected] = useState<Task | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [draft, setDraft] = useState<ProgramInput>({
    name: "",
    location: "",
    day1: "2027-05-03",
    siteType: "YMCA",
  });
  const [createdId, setCreatedId] = useState("");
  const [busy, setBusy] = useState(false);
  function updateDay1(value: string) {
    setDraft((current) => ({ ...current, day1: value }));
  }
  async function refresh() {
    const [p, t] = await Promise.all([
      repository.listPrograms(),
      repository.listTasks(),
    ]);
    setPrograms(p);
    setTasks(t);
    setWorkspaceState(await repository.getWorkspace());
  }
  async function run(
    action: () => Promise<unknown>,
    message: string,
  ): Promise<boolean> {
    setError("");
    setNotice("");
    try {
      await action();
      await refresh();
      setNotice(message);
      return true;
    } catch (error) {
      setError(error instanceof Error ? error.message : String(error));
      return false;
    }
  }
  function openProject(id: string) {
    setProjectId(id);
    navigate("project");
  }
  useEffect(() => {
    refresh().catch((e) => setError(String(e)));
  }, []);
  const mine = tasks
    .filter((t) => isCurrentUser(t.ownerId))
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  function navigate(next: Page) {
    setPage(next);
    setError("");
    setNotice("");
  }
  const [preview, setPreview] = useState<Task[]>([]);
  async function previewProgram(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      setPreview(await repository.previewProgram(draft));
      navigate("timeline");
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }
  async function openTask(task: Task) {
    try {
      setSelected(await repository.getTask(task.id));
      navigate("detail");
    } catch (e) {
      setError(String(e));
    }
  }
  async function createProgram() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await repository.createProgram(draft);
      await refresh();
      setCreatedId(result.program.id);
      setPage("dashboard");
      setNotice(
        "Program created. Its generated tasks are now available in My Tasks.",
      );
      setDraft({
        name: "",
        location: "",
        day1: "2027-05-03",
        siteType: "YMCA",
      });
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }
  const programName = (id: string) =>
    programs.find((p) => p.id === id)?.name ?? "New program";
  return (
    <div className={`app page-${page}`}>
      <aside className="sidebar">
        <div className="brand">
          <img className="brand-logo" src="/assets/nmu-logo.png" alt="No More Under" width={150} height={69} />
          <span className="muted">Program onboarding</span>
        </div>
        <nav aria-label="Main navigation">
          {(
            [
              ["dashboard", "Dashboard"],
              ["tasks", "My Tasks"],
              ["programs", "All Programs"],
            ] as const
          ).map(([key, label]) => {
            const active =
              page === key ||
              (key === "tasks" && page === "detail") ||
              (key === "programs" &&
                ["create", "timeline", "project"].includes(page));
            const icon = key === "programs" ? "projects" : key;
            return (
              <button
                key={key}
                aria-current={active ? "page" : undefined}
                onClick={() => navigate(key)}
              >
                <Icon name={`${icon}${active ? "Active" : ""}` as IconName} />
                <span>{label}</span>
                {key === "tasks" && (
                  <span className="nav-count">
                    {mine.filter(isOpen).length}
                  </span>
                )}
              </button>
            );
          })}
          {(
            [
              ["blockers", "Task Blockers", "blockers"],
              ["history", "Program History", "history"],
            ] as const
          ).map(([key, label, icon]) => (
            <button
              key={key}
              aria-current={page === key ? "page" : undefined}
              onClick={() => navigate(key)}
            >
              <Icon name={icon} />
              {label}
            </button>
          ))}
          {isAdmin && (
            <button
              aria-current={page === "admin" ? "page" : undefined}
              onClick={() => navigate("admin")}
            >
              <Icon name="settings" />
              Admin Settings
            </button>
          )}
        </nav>
        <div className="user">
          <span className="avatar">
            {sampleUser.name.slice(0, 2).toUpperCase()}
          </span>
          <div>
            <strong>{sampleUser.name}</strong>
            <p className="muted">
              {isAdmin ? "Administrator" : access} · {viewer.email}
            </p>
            <button className="link user-signout" onClick={onSignOut}>
              Sign out
            </button>
          </div>
        </div>
      </aside>
      <div className="workspace">
        <div className="utility">
          <span>Program Onboarding / 2027</span>
          <div className="utility-tools">
            <button className="link" onClick={() => setShowAlerts(true)}>
              Alerts ({workspaceState.alerts.length})
            </button>
            <span className="demo-label">
              {dataSource === "mock" ? "Mock demo" : "Airtable"}
            </span>
            <span className="utility-date">{todayLabel("short", "short")}</span>
          </div>
        </div>
        <main className={page === "tasks" ? "tasks-main" : ""}>
          {error && (
            <p role="alert" className="message error">
              {error}
            </p>
          )}
          {notice && (
            <p role="status" className="message">
              {notice}
            </p>
          )}
          {page === "blockers" && (
            <BlockersPage
              state={workspaceState}
              programs={programs}
              tasks={tasks}
              run={run}
              openTask={openTask}
              reporterName={workspaceState.settings.users.find((user) => user.email.toLowerCase() === viewer.email.toLowerCase())?.name || viewer.email}
              canEditTask={isPartner ? () => false : canEditTask}
            />
          )}
          {page === "history" && (
            <HistoryPage
              state={workspaceState}
              programs={programs}
              tasks={tasks}
            />
          )}
          {page === "admin" && isAdmin && (
            <AdminPage
              settings={workspaceState.settings}
              programs={programs}
              tasks={tasks}
              run={run}
            />
          )}
          {page === "project" && programs.find((p) => p.id === projectId) && (
            <ProjectPage
              program={programs.find((p) => p.id === projectId)!}
              programs={programs}
              tasks={tasks}
              state={workspaceState}
              openTask={openTask}
              editDay1={isAdmin ? (day1) => repository.updateProgramDay1(projectId, day1) : undefined}
              back={() => navigate("programs")}
              run={run}
              canAddNote={!isPartner}
            />
          )}
          {showAlerts && (
            <Modal
              title="Your alerts · Demo"
              close={() => setShowAlerts(false)}
            >
              {workspaceState.alerts.length ? (
                <div className="stack">
                  {workspaceState.alerts.map((alert, i) => (
                    <p className="message" key={i}>
                      {alert}
                    </p>
                  ))}
                </div>
              ) : (
                <p className="muted">
                  No new alerts. Task and blocker changes appear here when
                  in-app notifications are enabled.
                </p>
              )}
            </Modal>
          )}
          {page === "tasks" && (
            <TasksView
              tasks={mine}
              programs={programs}
              allTasks={tasks}
              onOpen={openTask}
              initialProgram={createdId}
            />
          )}
          {page === "detail" && selected && (
            <TaskDetail
              key={selected.id}
              task={selected}
              canEdit={canEditTask(selected)}
              canReportBlocker={!isPartner}
              program={programName(selected.programId)}
              allTasks={tasks}
              onBack={() => navigate("tasks")}
              onReportBlocker={() => navigate("blockers")}
              history={workspaceState.history.filter(
                (event) => event.taskId === selected.id,
              )}
              onSave={async (status, note) => {
                const updated = await repository.updateTaskStatus(
                  selected.id,
                  status,
                  sampleUser.id,
                  note,
                  isAdmin,
                );
                setSelected(updated);
                await refresh();
              }}
            />
          )}
          {page === "dashboard" && (
            <Dashboard
              programs={programs}
              tasks={tasks}
              state={workspaceState}
              openTask={openTask}
              openProject={openProject}
              go={navigate}
            />
          )}
          {page === "programs" && (
            <ProjectsPage
              programs={programs}
              tasks={tasks}
              openProject={openProject}
              create={isAdmin ? () => navigate("create") : undefined}
            />
          )}
          {page === "create" && isAdmin && (
            <>
              <Heading
                title="Create Program"
                breadcrumb="All Programs / New program"
                subtitle="Enter program details, then review the generated tasks and timeline before creating the program."
              />
              <Steps />
              <div className="form-columns">
                <form onSubmit={previewProgram}>
                  <Panel
                    title="Program details"
                    action={<small>* Required</small>}
                  >
                    <label>
                      Program name *
                      <input
                        required
                        maxLength={120}
                        value={draft.name}
                        onChange={(e) =>
                          setDraft({ ...draft, name: e.target.value })
                        }
                      />
                    </label>
                    <label>
                      Location *
                      <input
                        required
                        maxLength={120}
                        value={draft.location}
                        onChange={(e) =>
                          setDraft({ ...draft, location: e.target.value })
                        }
                      />
                    </label>
                    <label>
                      Program start date (Day 1) *
                      <input
                        type="date"
                        required
                        min="2000-01-01"
                        max="2100-12-31"
                        value={draft.day1}
                        onInput={(e) => updateDay1(e.currentTarget.value)}
                        onChange={(e) => updateDay1(e.target.value)}
                      />
                      <small>
                        All task deadlines are calculated from this date.
                      </small>
                    </label>
                    <fieldset>
                      <legend>Site type *</legend>
                      {(["YMCA", "Non-YMCA"] as const).map((type) => (
                        <label className="radio" key={type}>
                          <input
                            type="radio"
                            name="siteType"
                            checked={draft.siteType === type}
                            onChange={() =>
                              setDraft({ ...draft, siteType: type })
                            }
                          />
                          {siteTypeLabels[type]}
                        </label>
                      ))}
                    </fieldset>
                    <label>
                      Program coordinator
                      <input value="Maya Chen" readOnly />
                    </label>
                    <small>
                      * Required. Templates can be customized in the admin
                      preview.
                    </small>
                  </Panel>
                  <div className="actions end">
                    <button type="button" onClick={() => navigate("programs")}>
                      Cancel
                    </button>
                    <button className="primary" type="submit" disabled={busy}>
                      {busy ? "Generating…" : "Preview generated timeline →"}
                    </button>
                  </div>
                </form>
                <div className="stack">
                  <Panel title="What will be generated?">
                    <p>Sample onboarding template</p>
                    <table>
                      <thead>
                        <tr>
                          <th>Setting</th>
                          <th>Automatic behavior</th>
                        </tr>
                      </thead>
                      <tbody>
                        {[
                          [
                            "Task set",
                            `${workspaceState.settings.templates[draft.siteType].length} template tasks`,
                          ],
                          ["Owners", "Coordinator and outreach staff"],
                          ["Dependencies", "Keep sample template links"],
                          ["Due dates", "Day 1 plus each template offset"],
                          ["Reminders", "Not connected in this demo"],
                        ].map(([a, b]) => (
                          <tr key={a}>
                            <td>{a}</td>
                            <td>{b}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </Panel>
                  <Panel title="Site-specific templates">
                    <p>The selected site type determines which task template is used.</p>
                    <p className="muted">
                      Each site type has its own editable task template. Changes
                      apply to new programs.
                    </p>
                  </Panel>
                </div>
              </div>
            </>
          )}
          {page === "timeline" && isAdmin && (
            <Timeline
              draft={draft}
              tasks={preview}
              busy={busy}
              onEdit={() => navigate("create")}
              onCreate={createProgram}
            />
          )}
        </main>
      </div>
    </div>
  );
}

function Timeline({
  draft,
  tasks,
  busy,
  onEdit,
  onCreate,
}: {
  draft: ProgramInput;
  tasks: Task[];
  busy: boolean;
  onEdit: () => void;
  onCreate: () => void;
}) {
  return (
    <>
      <Heading
        title="Review generated timeline"
        breadcrumb="All Programs / New program / Review timeline"
        subtitle="Check owners, dependencies and due dates. Nothing is saved until you create the program."
      />
      <Steps review />
      <Panel
        title={draft.name}
        action={
          <button className="link" onClick={onEdit}>
            Edit program details
          </button>
        }
      >
        <div className="summary">
          <div>
            <small>Location</small>
            {draft.location}
          </div>
          <div>
            <small>Site type</small>
            {siteTypeLabels[draft.siteType]}
          </div>
          <div>
            <small>Start date</small>
            {date(draft.day1)}
          </div>
          <div>
            <small>Coordinator</small>Maya Chen
          </div>
        </div>
        <div>
          <Badge>Draft preview</Badge>
        </div>
      </Panel>
      <Panel
        title={`${tasks.length} generated tasks`}
        action={
          <small>Owners are mapped by role in the sample template.</small>
        }
      >
        <div className="table-scroll">
          <table className="timeline-table">
            <thead>
              <tr>
                <th>Task</th>
                <th>Role → owner</th>
                <th>Offset · due date</th>
                <th>Depends on</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {tasks.map((t) => (
                <tr key={t.id}>
                  <td>
                    <strong>{t.name}</strong>
                  </td>
                  <td>
                    <small>{t.role}</small>
                    <span className="owner-chip">{ownerName(t.ownerId)}</span>
                  </td>
                  <td>
                    {date(t.dueDate)}
                    <small>{Math.abs(t.offsetDays / 7)} weeks before</small>
                  </td>
                  <td>
                    {tasks
                      .filter((d) => t.dependencyIds.includes(d.id))
                      .map((d) => d.name)
                      .join(", ") || "—"}
                  </td>
                  <td>
                    <Badge>{t.status}</Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
      <div className="actions end">
        <span className="muted action-note">
          Creates sample records for this session. No email is sent.
        </span>
        <button onClick={onEdit}>Back to form</button>
        <button className="primary" disabled={busy} onClick={onCreate}>
          {busy ? "Creating…" : "Create program"}
        </button>
      </div>
    </>
  );
}

function TaskDetail({
  task,
  canEdit,
  program,
  allTasks,
  onBack,
  onSave,
  onReportBlocker,
  history,
  canReportBlocker,
}: {
  task: Task;
  canEdit: boolean;
  canReportBlocker: boolean;
  program: string;
  allTasks: Task[];
  history: WorkspaceState["history"];
  onBack: () => void;
  onReportBlocker: () => void;
  onSave: (s: Status, note: string) => Promise<void>;
}) {
  const [status, setStatus] = useState(task.status);
  const [note, setNote] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const dependencies = allTasks.filter((t) =>
    task.dependencyIds.includes(t.id),
  );
  const blocked = dependencies.find((t) => t.status === "Blocked");
  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      await onSave(status, note);
      setNote("");
      setMessage(
        "Changes saved. Return to My Tasks to see the updated status.",
      );
    } catch (e) {
      setMessage(String(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Heading
        title={task.name}
        breadcrumb={`My Tasks / ${program} / ${task.name}`}
        badge={<Badge>{task.status}</Badge>}
      />
      {blocked && (
        <div className="message delay-warning detail-warning">
          <Icon name="warning" />
          <span>
            Potential delay · {blocked.name} is blocked. This task’s status is
            changed only when its owner saves an update.
          </span>
        </div>
      )}
      <div className="detail-columns">
        <div className="stack">
          <form onSubmit={save}>
            <Panel
              title="Task details"
              action={
                <button type="button" className="link" onClick={onBack}>
                  ← Back to My Tasks
                </button>
              }
            >
              <dl className="task-facts">
                <div>
                  <dt>Owner</dt>
                  <dd>
                    {ownerName(task.ownerId)}
                    {isCurrentUser(task.ownerId) ? " (you)" : ""}
                  </dd>
                </div>
                <div>
                  <dt>Due</dt>
                  <dd>{date(task.dueDate)}</dd>
                </div>
                <div>
                  <dt>Program</dt>
                  <dd>{program}</dd>
                </div>
              </dl>
              {task.description && <p>{task.description}</p>}
              <label>
                Status
                <select
                  value={status}
                  onChange={(e) => {
                    setStatus(e.target.value as Status);
                    setMessage("");
                  }}
                >
                  {statuses.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </label>
              {!canEdit && (
                <p className="muted">
                  Only the task owner or an admin can update this task.
                </p>
              )}
              <label>
                Add a note
                <textarea
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Add context for your team"
                />
              </label>
              <div className="actions">
                <button
                  className="primary"
                  disabled={
                    busy ||
                    !canEdit ||
                    (status === task.status && !note.trim())
                  }
                  type="submit"
                >
                  {busy ? "Saving…" : "Save changes"}
                </button>
                <button type="button" onClick={onBack}>
                  Cancel
                </button>
                {canReportBlocker && (
                  <button type="button" onClick={onReportBlocker}>
                    Report / review blocker
                  </button>
                )}
              </div>
              {message && <p role="status">{message}</p>}
            </Panel>
          </form>
          <Panel title="Notes & task history">
            {task.notes.length ? (
              task.notes.map((n, i) => <p key={i}>{n}</p>)
            ) : (
              <p className="muted">No notes yet.</p>
            )}
            {history.map((event) => (
              <div className="activity" key={event.id}>
                <div>
                  <small>
                    {event.person} ·{" "}
                    {new Date(event.at).toLocaleString("en-US", {
                      month: "short",
                      day: "numeric",
                      hour: "numeric",
                      minute: "2-digit",
                      timeZone: "America/Los_Angeles",
                    })}
                  </small>
                  <p>{event.detail}</p>
                </div>
              </div>
            ))}
          </Panel>
        </div>
        <div className="stack">
          <Panel title="Depends on">
            {dependencies.length > 0 && (
            <table>
              <thead>
                <tr>
                  <th>Prerequisite</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {dependencies.map((t) => (
                  <tr key={t.id}>
                    <td>
                      {t.name}
                      <small>{ownerName(t.ownerId)}</small>
                    </td>
                    <td>
                      <Badge>{t.status}</Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            )}
            {!dependencies.length && <p className="muted">No prerequisites.</p>}
          </Panel>
          <Panel title="Documents">
            {task.documentUrl && /^https?:\/\/[^/\s]+/i.test(task.documentUrl.trim()) ? (
              <a href={task.documentUrl.trim()} target="_blank" rel="noopener noreferrer">
                Open task document ↗
              </a>
            ) : (
              <p className="muted">No documents linked.</p>
            )}
          </Panel>
          {dataSource === "airtable" && isCurrentUser(task.ownerId) && (
            <Panel title="Calendar">
              <TaskCalendarButton taskId={task.id} />
            </Panel>
          )}
        </div>
      </div>
    </>
  );
}
