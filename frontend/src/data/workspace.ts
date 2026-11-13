import type { Status, Task } from "./demo";

export type Blocker = {
  id: string;
  taskId: string;
  reason: string;
  details: string;
  reportedAt: string;
  resolvedAt?: string;
  resolution?: string;
  supportingUrl?: string;
};
export type HistoryEvent = {
  id: string;
  at: string;
  person: string;
  programId: string;
  taskId?: string;
  event: string;
  detail: string;
};
export type TeamUser = {
  id: string;
  name: string;
  email: string;
  access: string;
  role: string;
  state: string;
  sharedTaskIds: string[];
};
export type TemplateTask = {
  id: string;
  name: string;
  role: string;
  days: number;
  dependencyId: string;
  instructions: string;
  documentUrl?: string;
};
export type NotificationRule = {
  event: string;
  email: boolean;
  inApp: boolean;
  recipient: string;
};
export type WorkspaceSettings = {
  templates: Record<string, TemplateTask[]>;
  users: TeamUser[];
  rules: NotificationRule[];
  deliveryTime: string;
  timezone: string;
  templateVersions: Record<string, number>;
};
export type WorkspaceState = {
  blockers: Blocker[];
  history: HistoryEvent[];
  settings: WorkspaceSettings;
  alerts: string[];
  programNotes: {
    id: string;
    programId: string;
    text: string;
    person: string;
    at: string;
  }[];
};
const makeTemplate = (siteType: "YMCA" | "Non-YMCA"): TemplateTask[] => {
  const definitions: [string, string, string, number, string][] = [
    ["intake", "Site intake", "Coordinator", -84, ""],
    ["agreement", "Partner agreement", "Coordinator", -42, "intake"],
    ["schedule", "Confirm pool schedule", "Operations", -42, "agreement"],
    ["instructors", "Confirm instructors", "Coordinator", -35, "schedule"],
    [
      "registration-plan",
      "Prepare registration plan",
      "Outreach",
      -35,
      "agreement",
    ],
    ["registration", "Open registration", "Outreach", -28, "registration-plan"],
    ["safety", "Approve safety plan", "Operations", -28, "schedule"],
    ["supplies", "Order supplies", "Operations", -21, "instructors"],
    [
      "participants",
      "Confirm participant list",
      "Outreach",
      -14,
      "registration",
    ],
    ["family", "Send family information", "Outreach", -7, "participants"],
    ["readiness", "Final readiness review", "Administrator", -7, "safety"],
    ["launch", "Program launch", "Coordinator", 0, "readiness"],
  ];
  if (siteType === "Non-YMCA") {
    definitions.splice(
      1,
      0,
      ["insurance", "Confirm insurance", "Coordinator", -56, "intake"],
      ["inspection", "Facility inspection", "Operations", -70, "intake"],
    );
    definitions.find((row) => row[0] === "agreement")![4] = "insurance";
    definitions.find((row) => row[0] === "agreement")![1] =
      "Sign site agreement";
    definitions.find((row) => row[0] === "readiness")![4] = "inspection";
  }
  return definitions.map(([id, name, role, days, dependencyId]) => ({
    id,
    name,
    role,
    days,
    dependencyId,
    instructions: `${name} for this program. Save relevant documents to the program’s Drive folder.`,
    documentUrl: "",
  }));
};
export function createWorkspaceState(): WorkspaceState {
  return {
    blockers: [],
    history: [],
    alerts: [],
    programNotes: [],
    settings: {
      templates: {
        YMCA: makeTemplate("YMCA"),
        "Non-YMCA": makeTemplate("Non-YMCA"),
      },
      templateVersions: { YMCA: 3, "Non-YMCA": 2 },
      users: [
        {
          id: "sam",
          name: "Sam Patel",
          email: "sam@example.org",
          access: "Admin",
          role: "Administrator",
          state: "Active",
          sharedTaskIds: [],
        },
        {
          id: "maya",
          name: "Maya Chen",
          email: "maya@example.org",
          access: "Staff",
          role: "Coordinator",
          state: "Active",
          sharedTaskIds: [],
        },
        {
          id: "jordan",
          name: "Jordan Lee",
          email: "jordan@example.org",
          access: "Staff",
          role: "Operations",
          state: "Active",
          sharedTaskIds: [],
        },
        {
          id: "elena",
          name: "Elena Ruiz",
          email: "elena@example.org",
          access: "Staff",
          role: "Outreach",
          state: "Active",
          sharedTaskIds: [],
        },
        {
          id: "alex",
          name: "Alex Morgan",
          email: "alex@example.org",
          access: "External partner",
          role: "Site contact",
          state: "Invited",
          sharedTaskIds: [],
        },
      ],
      rules: [
        ["7 days before task due date", "Task owner"],
        ["On task due date", "Task owner"],
        ["New task or reassignment", "New owner"],
        ["Task instructions changed", "Task owner"],
        ["Deadline changed", "Task owner"],
        ["Program role changed", "Affected user"],
        ["Blocker reported or resolved", "Owner + coordinator"],
        ["Blocked prerequisite", "Dependent task owner"],
      ].map(([event, recipient]) => ({
        event,
        recipient,
        email: true,
        inApp: true,
      })),
      deliveryTime: "08:00",
      timezone: "America/Los_Angeles",
    },
  };
}
export function recordEvent(
  state: WorkspaceState,
  event: Omit<HistoryEvent, "id" | "at">,
) {
  state.history.unshift({
    ...event,
    id: crypto.randomUUID(),
    at: new Date().toISOString(),
  });
  const ruleName = event.event.includes("Blocker")
    ? "Blocker reported or resolved"
    : event.event.includes("Deadline")
      ? "Deadline changed"
      : event.event === "Program created"
        ? "New task or reassignment"
        : "";
  const rule = state.settings.rules.find((rule) => rule.event === ruleName);
  if (rule?.inApp) state.alerts.unshift(`${event.event}: ${event.detail}`);
}
export function assertDependencies(
  tasks: Task[],
  taskId: string,
  dependencies: string[],
) {
  const visit = (id: string, seen: Set<string>): boolean => {
    if (id === taskId) return true;
    if (seen.has(id)) return false;
    seen.add(id);
    return (tasks.find((task) => task.id === id)?.dependencyIds ?? []).some(
      (next) => visit(next, seen),
    );
  };
  if (dependencies.some((id) => visit(id, new Set())))
    throw new Error("Dependencies cannot form a cycle.");
  const task = tasks.find((task) => task.id === taskId);
  if (
    dependencies.some(
      (id) =>
        !tasks.some(
          (other) => other.id === id && other.programId === task?.programId,
        ),
    )
  )
    throw new Error("Choose dependencies from the same program.");
}
export type TaskOverride = {
  ownerId: string;
  dueDate: string;
  dependencyIds: string[];
  reason: string;
};
export type ResolveInput = {
  resolution: string;
  status: Status;
  supportingUrl?: string;
};
