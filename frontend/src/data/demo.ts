export const statuses = ['Not Started', 'In Progress', 'Completed', 'Blocked'] as const;
export type Status = typeof statuses[number];
// VITE_DATA_SOURCE=airtable switches to the backend; anything else keeps the in-memory mock.
export const dataSource = import.meta.env?.VITE_DATA_SOURCE === 'airtable' ? 'airtable' : 'mock';
// Airtable identifies people by Users.Email Address (the identity Google sign-in will provide later).
export const sampleUser = { id: dataSource === 'airtable' ? 'maya@example.org' : 'maya', name: 'Maya Chen' };
// Fixed walkthrough date keeps seed tasks and Figma overdue states reproducible.
export const demoToday = '2027-03-01';
export type ProgramInput = { name: string; location: string; day1: string; siteType: 'YMCA' | 'Non-YMCA' };
export type Program = ProgramInput & { id: string };
export type Task = { id: string; name: string; programId: string; dueDate: string; status: Status; ownerId: string; description: string; offsetDays: number; dependencyIds: string[]; notes: string[]; role?: string };
export const owners: Record<string, string> = { maya: 'Maya Chen', elena: 'Elena Ruiz', 'maya@example.org': 'Maya Chen', 'elena@example.org': 'Elena Ruiz' };
export const ownerName = (id: string) => owners[id] ?? (id || 'Unassigned');
export function addDays(date: string, days: number) {
  const value = new Date(`${date}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}
export function validDate(value: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) && new Date(`${value}T12:00:00Z`).toISOString().slice(0, 10) === value;
}
const template = [
  { name: 'Confirm insurance', offsetDays: -56, ownerId: 'maya', role: 'Coordinator', description: 'Verify the insurance certificate for this site.' },
  { name: 'Sign site agreement', offsetDays: -42, ownerId: 'maya', role: 'Coordinator', description: 'Review and sign the site agreement after insurance has been verified. Save the signed copy to the program’s Drive folder.' },
  { name: 'Prepare community outreach', offsetDays: -28, ownerId: 'elena', role: 'Outreach', description: 'Prepare the community outreach plan and registration information.' },
  { name: 'Review launch readiness', offsetDays: -7, ownerId: 'maya', role: 'Coordinator', description: 'Review site readiness before the first day of the program.' },
];
export function validateInput(input: ProgramInput) {
  if (!input.name.trim() || !input.location.trim() || !validDate(input.day1) || !['YMCA', 'Non-YMCA'].includes(input.siteType)) throw new Error('Enter a program name, location, valid Day 1 and site type.');
}
export function generateTasks(program: Program): Task[] {
  validateInput(program);
  return template.map((item, i) => ({ ...item, id: `${program.id}-task-${i + 1}`, programId: program.id, dueDate: addDays(program.day1, item.offsetDays), status: 'Not Started', dependencyIds: i ? [`${program.id}-task-${i}`] : [], notes: [] }));
}
export function createDemoRepository() {
  const programs: Program[] = [
    { id: 'tacoma', name: 'Tacoma Community Pool', location: 'Tacoma, WA', day1: '2027-04-12', siteType: 'Non-YMCA' },
    { id: 'rainier', name: 'Rainier Beach Pool', location: 'Seattle, WA', day1: '2027-04-25', siteType: 'YMCA' },
  ];
  const tasks = programs.flatMap(generateTasks);
  tasks[0].dueDate = '2027-02-26'; tasks[0].status = 'Blocked';
  tasks[1].dueDate = '2027-03-01';
  tasks[4].name = 'Review safety plan'; tasks[4].dueDate = '2027-02-28'; tasks[4].status = 'In Progress';
  tasks[5].status = 'Completed';
  const clone = <T,>(value: T): T => structuredClone(value);
  return {
    async listPrograms() { return clone(programs); },
    async listTasks(ownerId?: string) { return clone(tasks.filter(t => !ownerId || t.ownerId === ownerId)); },
    async previewProgram(input: ProgramInput) { return generateTasks({ ...input, id: 'preview' }); },
    async getTask(id: string) { const task = tasks.find(t => t.id === id); if (!task) throw new Error('Task not found.'); return clone(task); },
    async createProgram(input: ProgramInput) {
      validateInput(input);
      const program: Program = { ...input, name: input.name.trim(), location: input.location.trim(), id: crypto.randomUUID() };
      const generated = generateTasks(program);
      programs.push(program); tasks.push(...generated);
      return clone({ program, tasks: generated });
    },
    async updateTaskStatus(id: string, status: Status, actorId: string, note = '') {
      const task = tasks.find(t => t.id === id);
      if (!task) throw new Error('Task not found.');
      if (task.ownerId !== actorId) throw new Error('Only the sample owner can edit this task.');
      if (!statuses.includes(status)) throw new Error('Invalid task status.');
      task.status = status;
      if (note.trim()) task.notes.push(note.trim());
      return clone(task);
    },
  };
}
async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api/${path}`, { ...init, headers: { 'Content-Type': 'application/json' } });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error ?? `Request failed (${res.status}).`);
  return body as T;
}
// Same methods as the demo repository, backed by the server's Airtable routes (server/api.ts).
export function createApiRepository() {
  return {
    listPrograms: () => api<Program[]>('programs'),
    listTasks: (ownerId?: string) => api<Task[]>(ownerId ? `tasks?ownerId=${encodeURIComponent(ownerId)}` : 'tasks'),
    getTask: (id: string) => api<Task>(`tasks/${encodeURIComponent(id)}`),
    previewProgram: (input: ProgramInput) => api<Task[]>('programs/preview', { method: 'POST', body: JSON.stringify(input) }),
    createProgram: (input: ProgramInput) => api<{ program: Program; tasks: Task[] }>('programs', { method: 'POST', body: JSON.stringify(input) }),
    updateTaskStatus: (id: string, status: Status, actorId: string, note = '') => api<Task>(`tasks/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify({ status, actorId, note }) }),
  };
}
// Pages never mutate seed records.
export const repository = dataSource === 'airtable' ? createApiRepository() : createDemoRepository();
