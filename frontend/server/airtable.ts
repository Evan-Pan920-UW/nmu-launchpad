// Server-only Airtable repository. Never import this from browser code: it reads the Airtable token.
import { generateTasks, statuses } from '../src/data/demo';
import type { Program, ProgramInput, Status, Task } from '../src/data/demo';

export type AirtableEnv = { AIRTABLE_TOKEN?: string; AIRTABLE_BASE_ID?: string };
type AirtableRecord = { id: string; fields: Record<string, unknown> };

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

const text = (value: unknown) => typeof value === 'string' ? value : '';
const ids = (value: unknown) => Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
// Notes are one multiline Airtable field; a blank line separates entries.
const splitNotes = (value: unknown) => text(value).split('\n\n').map(n => n.trim()).filter(Boolean);
const toProgram = ({ id, fields }: AirtableRecord): Program => ({ id, name: text(fields.Name), location: text(fields.Location), day1: text(fields['Day 1']), siteType: fields['Site Type'] === 'Non-YMCA' ? 'Non-YMCA' : 'YMCA' });
const toTask = ({ id, fields }: AirtableRecord): Task => ({
  id, name: text(fields.Name), programId: ids(fields.Program)[0] ?? '', dueDate: text(fields['Due Date']),
  status: statuses.includes(fields.Status as Status) ? fields.Status as Status : 'Not Started',
  ownerId: text(fields.Owner), description: text(fields.Description), offsetDays: Number(fields['Offset Days'] ?? 0),
  dependencyIds: ids(fields['Depends On']), notes: splitNotes(fields.Notes),
});

export function createAirtableRepository(env: AirtableEnv) {
  const { AIRTABLE_TOKEN: token, AIRTABLE_BASE_ID: baseId } = env;
  if (!token || !baseId) throw new HttpError(500, 'Airtable is not configured on the server (AIRTABLE_TOKEN, AIRTABLE_BASE_ID).');

  async function airtable(path: string, method = 'GET', body?: unknown) {
    const res = await fetch(`https://api.airtable.com/v0/${baseId}/${path}`, {
      method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined,
    });
    const data = await res.json();
    if (res.ok) return data;
    // Airtable reports an unknown record ID as 403 INVALID_PERMISSIONS_OR_MODEL_NOT_FOUND.
    const notFound = res.status === 404 || data.error?.type === 'INVALID_PERMISSIONS_OR_MODEL_NOT_FOUND';
    throw new HttpError(notFound ? 404 : 502, `Airtable error: ${data.error?.message ?? data.error?.type ?? res.status}`);
  }
  async function list(table: string, params: Record<string, string>) {
    const records: AirtableRecord[] = [];
    let offset = '';
    do {
      const query = new URLSearchParams({ ...params, ...(offset && { offset }) });
      const page = await airtable(`${table}?${query}`);
      records.push(...page.records);
      offset = page.offset ?? '';
    } while (offset);
    return records;
  }
  async function findTask(id: string) {
    if (!/^rec[A-Za-z0-9]{14}$/.test(id)) throw new HttpError(404, 'Task not found.');
    return airtable(`Tasks/${id}`).catch(e => { throw e.status === 404 ? new HttpError(404, 'Task not found.') : e; }) as Promise<AirtableRecord>;
  }

  return {
    async listPrograms() {
      return (await list('Programs', { 'sort[0][field]': 'Day 1' })).map(toProgram);
    },
    async listTasks(ownerId?: string) {
      const params: Record<string, string> = { 'sort[0][field]': 'Due Date' };
      if (ownerId) params.filterByFormula = `{Owner} = '${ownerId.replace(/['\\]/g, '\\$&')}'`;
      return (await list('Tasks', params)).map(toTask);
    },
    async getTask(id: string) {
      return toTask(await findTask(id));
    },
    async createProgram(input: ProgramInput) {
      const clean = { name: String(input.name ?? '').trim(), location: String(input.location ?? '').trim(), day1: String(input.day1 ?? ''), siteType: input.siteType };
      let template: Task[];
      try { template = generateTasks({ ...clean, id: 'new' }); }
      catch (e) { throw new HttpError(400, e instanceof Error ? e.message : String(e)); }
      const [programRecord] = (await airtable('Programs', 'POST', { records: [{ fields: { Name: clean.name, Location: clean.location, 'Day 1': clean.day1, 'Site Type': clean.siteType } }] })).records;
      const created: AirtableRecord[] = (await airtable('Tasks', 'POST', {
        typecast: true,
        records: template.map(t => ({ fields: { Name: t.name, Program: [programRecord.id], 'Due Date': t.dueDate, Status: t.status, Owner: t.ownerId, Description: t.description, 'Offset Days': t.offsetDays } })),
      })).records;
      // Link each task to its predecessor, matching the template's sequential prerequisites.
      const linked: AirtableRecord[] = (await airtable('Tasks', 'PATCH', {
        records: created.slice(1).map((r, i) => ({ id: r.id, fields: { 'Depends On': [created[i].id] } })),
      })).records;
      return { program: toProgram(programRecord), tasks: [created[0], ...linked].map(toTask) };
    },
    async updateTaskStatus(id: string, status: Status, actorId: string, note = '') {
      if (!statuses.includes(status)) throw new HttpError(400, 'Invalid task status.');
      const record = await findTask(id);
      // Mock ownership check only; real permissions need server-side authentication.
      if (text(record.fields.Owner) !== actorId) throw new HttpError(403, 'Only the sample owner can edit this task.');
      const entry = String(note ?? '').trim().replace(/\n{2,}/g, '\n');
      const notes = entry ? [...splitNotes(record.fields.Notes), entry].join('\n\n') : text(record.fields.Notes);
      return toTask(await airtable(`Tasks/${id}`, 'PATCH', { fields: { Status: status, Notes: notes } }));
    },
  };
}
