import { TaskCalendarButton } from "./components/TaskCalendarButton";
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
  addDays,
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
const overdue = (task: Task) => isOpen(task) && task.dueDate < today();
const dueSoon = (task: Task) =>
  isOpen(task) &&
  task.dueDate >= today() &&
  task.dueDate <= addDays(today(), 7);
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
function Progress({ completed, total }: { completed: number; total: number }) {
  const percent = Math.round((completed / (total || 1)) * 100);
  return (
    <div className="progress-cell">
      <div>
        <span>
          {completed} of {total} tasks
        </span>
        <strong>{percent}%</strong>
      </div>
      <progress
        max={total || 1}
        value={completed}
        aria-label={`${completed} of ${total} tasks complete`}
      />
    </div>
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
  const programRows = (
    <div className="table-scroll">
      <table>
        <thead>
          <tr>
            <th>Program / start</th>
            <th>Progress</th>
            <th>Blocked tasks</th>
          </tr>
        </thead>
        <tbody>
          {programs.map((p) => {
            const related = tasks.filter((t) => t.programId === p.id);
            const done = related.filter((t) => !isOpen(t)).length;
            const blocked = related.filter(
              (t) => t.status === "Blocked",
            ).length;
            return (
              <tr key={p.id}>
                <td>
                  <button
                    className="link project-link"
                    onClick={() => openProject(p.id)}
                  >
                    {p.name}
                  </button>
                  <small>Starts {date(p.day1)}</small>
                </td>
                <td>
                  <Progress completed={done} total={related.length} />
                </td>
                <td>
                  {blocked ? (
                    <span className="badge blocked">
                      <span className="status-dot" />
                      {blocked} open
                    </span>
                  ) : (
                    <span className="muted">None</span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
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
        <div className="workspace-context muted">
          <strong>2027 Programs</strong>
          <p>{programs.length} active programs</p>
          <p>
            {dataSource === "mock"
              ? "Mock demo · Sample data"
              : "Data: Airtable"}
          </p>
          <p>Documents: Not connected</p>
          <button className="link" onClick={onSignOut}>
            Sign out
          </button>
        </div>
        <div className="user">
          <span className="avatar">
            {sampleUser.name.slice(0, 2).toUpperCase()}
          </span>
          <div>
            <strong>{sampleUser.name}</strong>
            <p className="muted">
              {isAdmin ? "Administrator" : access} · {viewer.email}
            </p>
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
            <>
              <Heading
                title="Dashboard"
                subtitle={`Your program readiness at a glance · ${todayLabel("long", "long")}`}
                action={
                  <button
                    className="primary"
                    onClick={() => navigate("programs")}
                  >
                    View all programs →
                  </button>
                }
              />
              {mine.some((t) => t.status === "Blocked") && (
                <div className="message delay-warning">
                  <Icon name="warning" />
                  <span>
                    <strong>
                      {mine.filter((t) => t.status === "Blocked").length}{" "}
                      blocked task needs attention.
                    </strong>{" "}
                    Review your assigned tasks for the next step.
                  </span>
                  <button className="link" onClick={() => navigate("blockers")}>
                    Review blockers →
                  </button>
                </div>
              )}
              <div className="metrics">
                {[
                  ["Active programs", programs.length],
                  ["My open tasks", mine.filter(isOpen).length],
                  ["My overdue tasks", mine.filter(overdue).length],
                  ["Due in next 7 days", mine.filter(dueSoon).length],
                  [
                    "Blocked tasks",
                    tasks.filter((t) => t.status === "Blocked").length,
                  ],
                ].map(([label, count]) => (
                  <section className="metric" key={label}>
                    <span className="muted">{label}</span>
                    <strong>{count}</strong>
                  </section>
                ))}
              </div>
              <div className="dashboard-columns dashboard-lists">
                <Panel
                  title="Active programs"
                  action={
                    <button
                      className="link"
                      onClick={() => navigate("programs")}
                    >
                      All Programs →
                    </button>
                  }
                >
                  {programRows}
                </Panel>
                <Panel
                  title="My priority tasks"
                  action={
                    <button className="link" onClick={() => navigate("tasks")}>
                      My Tasks →
                    </button>
                  }
                >
                  <table>
                    <thead>
                      <tr>
                        <th>Task / program</th>
                        <th>Due</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {mine
                        .filter(isOpen)
                        .slice(0, 4)
                        .map((t) => (
                          <tr key={t.id}>
                            <td>
                              <button
                                className="link"
                                onClick={() => openTask(t)}
                              >
                                {t.name}
                              </button>
                              <small>{programName(t.programId)}</small>
                            </td>
                            <td>{date(t.dueDate)}</td>
                            <td>
                              <Badge>{t.status}</Badge>
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </Panel>
              </div>
              <div className="dashboard-columns">
                <Panel title="Recent activity">
                  {workspaceState.history.slice(0, 4).map((event) => (
                    <div className="activity" key={event.id}>
                      <span className="avatar">
                        {event.person
                          .split(" ")
                          .map((word) => word[0])
                          .join("")}
                      </span>
                      <div>
                        <strong>{event.event}</strong>
                        <p>{event.detail}</p>
                        <small>{event.person}</small>
                      </div>
                    </div>
                  ))}
                  <button className="link" onClick={() => navigate("history")}>
                    View program history →
                  </button>
                </Panel>
                <Panel title="In-app alerts">
                  {tasks.some((t) => t.status === "Blocked") && (
                    <div className="alert-row red">
                      <strong>BLOCKED</strong>
                      <span>
                        A task needs attention before its dependent work can
                        move forward.
                      </span>
                    </div>
                  )}
                  <div className="alert-row amber">
                    <strong>DUE SOON</strong>
                    <span>
                      {mine.filter(dueSoon).length} assigned tasks due in the
                      next 7 days.
                    </span>
                  </div>
                  <button className="link" onClick={() => setShowAlerts(true)}>
                    View alerts →
                  </button>
                </Panel>
              </div>
            </>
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
          <footer>
            <span>NMU · Internal onboarding workspace</span>
            <span>Mock demo · Refresh resets sample data</span>
          </footer>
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

function TasksView({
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
  const [tab, setTab] = useState("Open");
  const [search, setSearch] = useState("");
  const [program, setProgram] = useState(initialProgram);
  const [status, setStatus] = useState("All");
  const [due, setDue] = useState("All");
  const tabs: Record<string, (t: Task) => boolean> = {
    Open: isOpen,
    Overdue: overdue,
    "Due this week": dueSoon,
    Completed: (t) => !isOpen(t),
  };
  const pName = (id: string) => programs.find((p) => p.id === id)?.name ?? "";
  const visible = tasks.filter(
    (t) =>
      tabs[tab](t) &&
      (!program || t.programId === program) &&
      (status === "All" || status === t.status) &&
      (due === "All" || (due === "Overdue" ? overdue(t) : dueSoon(t))) &&
      `${t.name} ${pName(t.programId)}`
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  return (
    <>
      <Heading
        title="My Tasks"
        subtitle="Maya Chen · Your assigned tasks across all programs"
      />
      <div className="tabs" role="group" aria-label="Task views">
        {Object.keys(tabs).map((name) => (
          <button
            key={name}
            className={tab === name ? "active" : ""}
            onClick={() => {
              setTab(name);
              setStatus("All");
              setDue("All");
            }}
          >
            {name} ({tasks.filter(tabs[name]).length})
          </button>
        ))}
      </div>
      <div className="filters">
        <input
          aria-label="Search tasks or programs"
          placeholder="Search tasks or programs"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select
          aria-label="Program filter"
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
          aria-label="Status filter"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          <option value="All">Status: All</option>
          {statuses.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <select
          aria-label="Due date filter"
          value={due}
          onChange={(e) => setDue(e.target.value)}
        >
          <option>All</option>
          <option>Overdue</option>
          <option>Next 7 days</option>
        </select>
      </div>
      {visible.some((t) =>
        t.dependencyIds.some(
          (id) => allTasks.find((d) => d.id === id)?.status === "Blocked",
        ),
      ) && (
        <div className="message delay-warning">
          <Icon name="warning" />
          <span>
            <strong>Potential delay.</strong> An assigned task has a blocked
            prerequisite. Its status stays unchanged until you save an update.
          </span>
        </div>
      )}
      <div className="table-scroll">
        <table className="tasks-table">
          <thead>
            <tr>
              <th>Task / program</th>
              <th>Status</th>
              <th>Due date</th>
              <th>Dependency</th>
              <th>Reminder</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((t) => (
              <tr key={t.id}>
                <td>
                  {t.name}
                  <small>{pName(t.programId)}</small>
                </td>
                <td>
                  <Badge>{t.status}</Badge>
                </td>
                <td className={`task-date ${overdue(t) ? "overdue-date" : ""}`}>
                  {date(t.dueDate)}
                  {overdue(t) && <small>Overdue</small>}
                  {t.dueDate === today() && <small>Due today</small>}
                </td>
                <td>
                  {t.dependencyIds.length
                    ? t.dependencyIds.map((id) => {
                        const dep = allTasks.find((item) => item.id === id);
                        return (
                          dep && (
                            <div key={id}>
                              {dep.name} · {dep.status}
                            </div>
                          )
                        );
                      })
                    : "—"}
                </td>
                <td className="muted">Not connected</td>
                <td>
                  <button className="link" onClick={() => onOpen(t)}>
                    Open task
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!visible.length && (
        <div className="message">
          No tasks match this view. Try Open or Completed, or clear your
          filters.
        </div>
      )}
      <p className="muted">
        Showing {visible.length} tasks · Sorted by due date ↑
      </p>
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
              <div className="metadata">
                <label>
                  Owner
                  <input
                    readOnly
                    value={`${ownerName(task.ownerId)}${isCurrentUser(task.ownerId) ? " (you)" : ""}`}
                  />
                </label>
                <label>
                  Due date
                  <input readOnly value={date(task.dueDate)} />
                </label>
              </div>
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
                <small>
                  Available: Not Started / In Progress / Completed / Blocked
                </small>
              </label>
              <p>{task.description}</p>
              <div className="message info-message">
                <Icon name="info" />
                <span>
                  Task owners and admins can edit status and notes. Ownership,
                  deadlines and dependencies are read-only in this demo.
                </span>
              </div>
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
          <Panel title="Dependencies">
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
                      <small>Owner: {ownerName(t.ownerId)}</small>
                    </td>
                    <td>
                      <Badge>{t.status}</Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!dependencies.length && <p className="muted">No prerequisites.</p>}
          </Panel>
          <Panel title="Task documents">
            {task.documentUrl && /^https?:\/\/[^/\s]+/i.test(task.documentUrl.trim()) ? (
              <a href={task.documentUrl.trim()} target="_blank" rel="noopener noreferrer">
                Open task document ↗
              </a>
            ) : (
              <p className="muted">No document linked to this task.</p>
            )}
          </Panel>
          <Panel title="Reminders">
            {dataSource === "airtable" && isCurrentUser(task.ownerId) && (
              <TaskCalendarButton taskId={task.id} />
            )}
            <p className="muted">
              Email reminders are not connected in this demo.
            </p>
          </Panel>
        </div>
      </div>
    </>
  );
}
