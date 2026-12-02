import {
  assertDependencies,
  createWorkspaceState,
  recordEvent,
  validateSettings,
} from "./workspace.js";
import type {
  Blocker,
  ResolveInput,
  TaskOverride,
  WorkspaceSettings,
  WorkspaceState,
} from "./workspace.js";
export const statuses = [
  "Not Started",
  "In Progress",
  "Completed",
  "Blocked",
] as const;
export type Status = (typeof statuses)[number];
// VITE_DATA_SOURCE=airtable switches to the backend; anything else keeps the in-memory mock.
export const dataSource =
  import.meta.env?.VITE_DATA_SOURCE === "airtable" ? "airtable" : "mock";
// The signed-in user. Airtable identifies people by Users.Email Address, so in Airtable mode
// setCurrentUser() replaces the id with the Firebase sign-in email. The mock demo keeps Maya's sample id.
export const sampleUser = {
  id: dataSource === "airtable" ? "maya@example.org" : "maya",
  name: "Maya Chen",
};
// Emails are compared case-insensitively: Airtable may store "Maya@Example.org" while Firebase signs in "maya@example.org".
export const isCurrentUser = (id: string) =>
  !!id && id.toLowerCase() === sampleUser.id.toLowerCase();
export function setCurrentUser(email: string, name: string) {
  if (dataSource === "airtable") sampleUser.id = email;
  sampleUser.name = name;
}
// Supplies the Firebase ID token for API calls (set by the sign-in screen).
let getToken: () => Promise<string> = async () => "";
export function setTokenProvider(provider: () => Promise<string>) {
  getToken = provider;
}
// Empty = same site (Vercel). The Firebase-hosted build points this at the Vercel API.
const apiBase = (import.meta.env?.VITE_API_BASE_URL ?? "").replace(/\/+$/, "");
// Fixed walkthrough date keeps seed tasks and Figma overdue states reproducible.
export const demoToday = "2027-03-01";
// Today's date (YYYY-MM-DD, the viewer's local day) for overdue and due-soon checks.
// Real data uses the actual date; the mock demo stays on demoToday so its walkthrough does not change.
export const today = () =>
  dataSource === "airtable"
    ? new Date().toLocaleDateString("en-CA")
    : demoToday;
export type ProgramInput = {
  name: string;
  location: string;
  day1: string;
  siteType: "YMCA" | "Non-YMCA";
};
export type Program = ProgramInput & {
  id: string;
  phase?: "Active" | "Upcoming" | "Archived";
};
export type Task = {
  id: string;
  name: string;
  programId: string;
  dueDate: string;
  status: Status;
  ownerId: string;
  description: string;
  documentUrl?: string;
  offsetDays: number;
  dependencyIds: string[];
  notes: string[];
  role?: string;
  calendarSyncWarning?: string;
};
export const owners: Record<string, string> = {
  maya: "Maya Chen",
  elena: "Elena Ruiz",
  "maya@example.org": "Maya Chen",
  "elena@example.org": "Elena Ruiz",
};
export const ownerName = (id: string) => owners[id] ?? (id || "Unassigned");
export function addDays(date: string, days: number) {
  const value = new Date(`${date}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}
export function validDate(value: string) {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(Date.parse(value)) &&
    new Date(`${value}T12:00:00Z`).toISOString().slice(0, 10) === value
  );
}
const template = [
  {
    name: "Confirm insurance",
    offsetDays: -56,
    ownerId: "maya",
    role: "Coordinator",
    description: "Verify the insurance certificate for this site.",
  },
  {
    name: "Sign site agreement",
    offsetDays: -42,
    ownerId: "maya",
    role: "Coordinator",
    description:
      "Review and sign the site agreement after insurance has been verified. Save the signed copy to the program’s Drive folder.",
  },
  {
    name: "Prepare community outreach",
    offsetDays: -28,
    ownerId: "elena",
    role: "Outreach",
    description:
      "Prepare the community outreach plan and registration information.",
  },
  {
    name: "Review launch readiness",
    offsetDays: -7,
    ownerId: "maya",
    role: "Coordinator",
    description: "Review site readiness before the first day of the program.",
  },
];
export function validateInput(input: ProgramInput) {
  if (
    !input.name.trim() ||
    !input.location.trim() ||
    !validDate(input.day1) ||
    !["YMCA", "Non-YMCA"].includes(input.siteType)
  )
    throw new Error(
      "Enter a program name, location, valid Day 1 and site type.",
    );
}
export function generateTasks(program: Program): Task[] {
  validateInput(program);
  return template.map((item, i) => ({
    ...item,
    id: `${program.id}-task-${i + 1}`,
    programId: program.id,
    dueDate: addDays(program.day1, item.offsetDays),
    status: "Not Started",
    dependencyIds: i ? [`${program.id}-task-${i}`] : [],
    notes: [],
  }));
}
export function createDemoRepository() {
  const programs: Program[] = [
    {
      id: "tacoma",
      name: "Tacoma Community Pool",
      location: "Tacoma, WA",
      day1: "2027-04-12",
      siteType: "Non-YMCA",
    },
    {
      id: "rainier",
      name: "Rainier Beach Pool",
      location: "Seattle, WA",
      day1: "2027-04-25",
      siteType: "YMCA",
    },
  ];
  const workspace = createWorkspaceState();
  function preview(input: ProgramInput, id: string): Task[] {
    validateInput(input);
    return workspace.settings.templates[input.siteType].map((item) => ({
      id: `${id}-${item.id}`,
      name: item.name,
      programId: id,
      dueDate: addDays(input.day1, item.days),
      status: "Not Started",
      ownerId:
        workspace.settings.users.find(
          (user) => user.role === item.role && user.state === "Active",
        )?.id ?? "",
      role: item.role,
      description: item.instructions,
      documentUrl: item.documentUrl,
      offsetDays: item.days,
      dependencyIds: item.dependencyId ? [`${id}-${item.dependencyId}`] : [],
      notes: [],
    }));
  }
  const tasks = programs.flatMap(generateTasks);
  tasks[0].dueDate = "2027-02-26";
  tasks[0].status = "Blocked";
  tasks[1].dueDate = "2027-03-01";
  tasks[4].name = "Review safety plan";
  tasks[4].dueDate = "2027-02-28";
  tasks[4].status = "In Progress";
  tasks[5].status = "Completed";
  workspace.blockers.push({
    id: "seed-blocker",
    taskId: tasks[0].id,
    reason: "Awaiting insurance",
    details: "Awaiting insurance certificate from broker. Follow-up requested.",
    reportedAt: "2027-03-01T17:20:00Z",
  });
  workspace.history.push({
    id: "seed-history",
    at: "2027-03-01T17:20:00Z",
    person: "Maya Chen",
    programId: tasks[0].programId,
    taskId: tasks[0].id,
    event: "Blocker reported",
    detail: "Awaiting insurance certificate. In Progress → Blocked.",
  });
  const clone = <T>(value: T): T => structuredClone(value);
  return {
    async listPrograms() {
      return clone(programs);
    },
    async listTasks(ownerId?: string) {
      return clone(tasks.filter((t) => !ownerId || t.ownerId === ownerId));
    },
    async previewProgram(input: ProgramInput) {
      return clone(preview(input, "preview"));
    },
    async getTask(id: string) {
      const task = tasks.find((t) => t.id === id);
      if (!task) throw new Error("Task not found.");
      return clone(task);
    },
    async createProgram(input: ProgramInput) {
      validateInput(input);
      const program: Program = {
        ...input,
        name: input.name.trim(),
        location: input.location.trim(),
        id: crypto.randomUUID(),
      };
      const generated = preview(program, program.id);
      programs.push(program);
      tasks.push(...generated);
      recordEvent(workspace, {
        person: "Maya Chen",
        programId: program.id,
        event: "Program created",
        detail: `${program.name}: ${generated.length} tasks generated.`,
      });
      return clone({ program, tasks: generated });
    },
    async updateProgramDay1(id: string, day1: string) {
      if (!validDate(day1)) throw new Error("Enter a valid start date.");
      const program = programs.find((item) => item.id === id);
      if (!program) throw new Error("Program not found.");
      program.day1 = day1;
      return clone(program);
    },
    async addProgramNote(programId: string, text: string) {
      if (!programs.some((program) => program.id === programId) || !text.trim())
        throw new Error("Choose a program and enter a note.");
      const note = {
        id: crypto.randomUUID(),
        programId,
        text: text.trim(),
        person: "Maya Chen",
        at: new Date().toISOString(),
      };
      workspace.programNotes.unshift(note);
      recordEvent(workspace, {
        person: note.person,
        programId,
        event: "Note added",
        detail: note.text,
      });
      return clone(note);
    },
    async getWorkspace() {
      return clone(workspace);
    },
    async reportBlocker(taskId: string, reason: string, details: string) {
      const task = tasks.find((task) => task.id === taskId);
      if (!task || task.status === "Completed")
        throw new Error("Choose an open task.");
      if (!reason.trim() || !details.trim())
        throw new Error("Enter a reason and details.");
      if (
        workspace.blockers.some(
          (blocker) => blocker.taskId === taskId && !blocker.resolvedAt,
        )
      )
        throw new Error("This task already has an open blocker.");
      const blocker: Blocker = {
        id: crypto.randomUUID(),
        taskId,
        reason,
        details: details.trim(),
        reportedAt: new Date().toISOString(),
      };
      workspace.blockers.unshift(blocker);
      task.status = "Blocked";
      recordEvent(workspace, {
        person: "Maya Chen",
        programId: task.programId,
        taskId,
        event: "Blocker reported",
        detail: `${task.name}: ${reason}. ${details.trim()}`,
      });
      return clone(blocker);
    },
    async resolveBlocker(id: string, input: ResolveInput) {
      const blocker = workspace.blockers.find((item) => item.id === id);
      if (!blocker || blocker.resolvedAt)
        throw new Error("Open blocker not found.");
      if (
        !input.resolution.trim() ||
        !["Not Started", "In Progress", "Completed"].includes(input.status)
      )
        throw new Error("Enter a resolution and a new task status.");
      if (
        input.supportingUrl?.trim() &&
        !/^https?:\/\//i.test(input.supportingUrl.trim())
      )
        throw new Error("Enter an http or https document link.");
      const task = tasks.find((task) => task.id === blocker.taskId)!;
      blocker.resolvedAt = new Date().toISOString();
      blocker.resolution = input.resolution.trim();
      blocker.supportingUrl = input.supportingUrl?.trim();
      task.status = input.status;
      recordEvent(workspace, {
        person: "Maya Chen",
        programId: task.programId,
        taskId: task.id,
        event: "Blocker resolved",
        detail: `${task.name}: ${input.resolution.trim()} Status → ${input.status}.`,
      });
      return clone(blocker);
    },
    async updateTaskAssignment(id: string, input: TaskOverride) {
      const task = tasks.find((task) => task.id === id);
      if (!task || !validDate(input.dueDate) || !input.reason.trim())
        throw new Error("Enter a valid deadline and reason.");
      if (
        !workspace.settings.users.some(
          (user) => user.id === input.ownerId && user.state === "Active",
        )
      )
        throw new Error("Choose an active owner.");
      assertDependencies(tasks, id, input.dependencyIds);
      const before = `${task.ownerId}, ${task.dueDate}`;
      Object.assign(task, {
        ownerId: input.ownerId,
        dueDate: input.dueDate,
        dependencyIds: [...input.dependencyIds],
      });
      recordEvent(workspace, {
        person: "Sam Patel",
        programId: task.programId,
        taskId: id,
        event: "Deadline / assignment edited",
        detail: `${task.name}: ${before} → ${input.ownerId}, ${input.dueDate}. ${input.reason}`,
      });
      return clone(task);
    },
    async saveSettings(settings: WorkspaceSettings) {
      validateSettings(settings);
      workspace.settings = clone(settings);
      settings.users.forEach((user) => {
        owners[user.id] = user.name;
      });
      recordEvent(workspace, {
        person: "Sam Patel",
        programId: "",
        event: "Settings updated",
        detail: "Workspace settings saved in this demo session.",
      });
      return clone(settings);
    },
    async updateTaskStatus(
      id: string,
      status: Status,
      actorId: string,
      note = "",
      isAdmin = false,
    ) {
      const task = tasks.find((t) => t.id === id);
      if (!task) throw new Error("Task not found.");
      if (!isAdmin && task.ownerId !== actorId)
        throw new Error("Only the sample owner can edit this task.");
      if (!statuses.includes(status)) throw new Error("Invalid task status.");
      if (
        status !== "Blocked" &&
        workspace.blockers.some(
          (blocker) => blocker.taskId === id && !blocker.resolvedAt,
        )
      )
        throw new Error(
          "Resolve the open blocker in Task Blockers before changing this status.",
        );
      if (
        status === "Blocked" &&
        !workspace.blockers.some(
          (blocker) => blocker.taskId === id && !blocker.resolvedAt,
        )
      ) {
        workspace.blockers.unshift({
          id: crypto.randomUUID(),
          taskId: id,
          reason: "Owner marked blocked",
          details: note.trim() || "The task owner marked this task as blocked.",
          reportedAt: new Date().toISOString(),
        });
        recordEvent(workspace, {
          person: ownerName(actorId),
          programId: task.programId,
          taskId: id,
          event: "Blocker reported",
          detail: `${task.name}: ${note.trim() || "Owner marked blocked"}`,
        });
      }
      const previous = task.status;
      task.status = status;
      recordEvent(workspace, {
        person: "Maya Chen",
        programId: task.programId,
        taskId: id,
        event: "Status changed",
        detail: `${task.name}: ${previous} → ${status}.${note.trim() ? ` Note: ${note.trim()}` : ""}`,
      });
      if (note.trim()) task.notes.push(note.trim());
      return clone(task);
    },
  };
}
async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const token = await getToken();
  const res = await fetch(`${apiBase}/api/${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error ?? `Request failed (${res.status}).`);
  return body as T;
}
// Same methods as the demo repository, backed by the server's Airtable routes (server/api.ts).
export function createApiRepository() {
  return {
    connectTaskCalendar: (id: string, code: string) =>
      api<{ url?: string }>(`tasks/${encodeURIComponent(id)}`, {
        method: "POST",
        body: JSON.stringify({ code }),
      }),
    addProgramNote: (programId: string, text: string) =>
      api<WorkspaceState["programNotes"][number]>(
        `programs/${encodeURIComponent(programId)}/notes`,
        { method: "POST", body: JSON.stringify({ text, actorId: sampleUser.id }) },
      ),
    // Team names come from Airtable Users, so ownerName() can show them.
    getWorkspace: () =>
      api<WorkspaceState>("workspace").then((state) => {
        state.settings.users.forEach((user) => {
          owners[user.id] = user.name;
        });
        return state;
      }),
    reportBlocker: (taskId: string, reason: string, details: string) =>
      api<Blocker>("blockers", {
        method: "POST",
        body: JSON.stringify({ taskId, reason, details, actorId: sampleUser.id }),
      }),
    resolveBlocker: (id: string, input: ResolveInput) =>
      api<Blocker>(`blockers/${encodeURIComponent(id)}`, {
        method: "PATCH",
        body: JSON.stringify({ ...input, actorId: sampleUser.id }),
      }),
    updateTaskAssignment: (id: string, input: TaskOverride) =>
      api<Task>(`tasks/${encodeURIComponent(id)}/assignment`, {
        method: "PATCH",
        body: JSON.stringify({ ...input, actorId: sampleUser.id }),
      }),
    saveSettings: (settings: WorkspaceSettings) =>
      api<WorkspaceSettings>("settings", {
        method: "PUT",
        body: JSON.stringify({ ...settings, actorId: sampleUser.id }),
      }),
    listPrograms: () => api<Program[]>("programs"),
    listTasks: (ownerId?: string) =>
      api<Task[]>(
        ownerId ? `tasks?ownerId=${encodeURIComponent(ownerId)}` : "tasks",
      ),
    getTask: (id: string) => api<Task>(`tasks/${encodeURIComponent(id)}`),
    previewProgram: (input: ProgramInput) =>
      api<Task[]>("programs/preview", {
        method: "POST",
        body: JSON.stringify(input),
      }),
    updateProgramDay1: (id: string, day1: string) =>
      api<Program>(`programs/${encodeURIComponent(id)}/day1`, {
        method: "PATCH",
        body: JSON.stringify({ day1 }),
      }),
    createProgram: (input: ProgramInput) =>
      api<{ program: Program; tasks: Task[] }>("programs", {
        method: "POST",
        body: JSON.stringify({ ...input, actorId: sampleUser.id }),
      }),
    updateTaskStatus: (
      id: string,
      status: Status,
      actorId: string,
      note = "",
    ) =>
      api<Task>(`tasks/${encodeURIComponent(id)}`, {
        method: "PATCH",
        body: JSON.stringify({ status, actorId, note }),
      }),
  };
}
export type Access = "Admin" | "Staff" | "External partner";
// Same shape as the server's Viewer (server/auth.ts). access and sharedTaskIds come from Airtable Users.
export type Viewer = {
  email: string;
  isAdmin: boolean;
  access?: Access;
  sharedTaskIds?: string[];
};
export const accessOf = (viewer: Viewer): Access =>
  viewer.isAdmin ? "Admin" : (viewer.access ?? "Staff");
// Who is signed in and what they may do. In Airtable mode the server decides (ADMIN_EMAILS + Users.Rights);
// the mock demo has no server, so it uses VITE_ADMIN_EMAILS instead.
export async function fetchViewer(email: string): Promise<Viewer> {
  if (dataSource === "airtable") return api<Viewer>("me");
  const admins = (import.meta.env?.VITE_ADMIN_EMAILS ?? "")
    .split(",")
    .map((value: string) => value.trim().toLowerCase())
    .filter(Boolean);
  const isAdmin = admins.includes(email.toLowerCase());
  return { email, isAdmin, access: isAdmin ? "Admin" : "Staff", sharedTaskIds: [] };
}
// Pages never mutate seed records.
export const repository =
  dataSource === "airtable" ? createApiRepository() : createDemoRepository();
