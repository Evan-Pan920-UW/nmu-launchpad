// Creates the Programs and Tasks tables in an existing Airtable base. Safe to re-run: existing tables and fields are kept.
// Usage (from frontend/): npm run airtable:setup  — reads AIRTABLE_TOKEN and AIRTABLE_BASE_ID from .env.local.
type Field = { name: string; type: string; options?: Record<string, unknown> };
type Table = { id: string; name: string; fields: Field[] };

const { AIRTABLE_TOKEN: token, AIRTABLE_BASE_ID: baseId } = process.env;
if (!token || !baseId) throw new Error('Set AIRTABLE_TOKEN and AIRTABLE_BASE_ID in frontend/.env.local first.');

async function meta(path: string, body?: unknown) {
  const res = await fetch(`https://api.airtable.com/v0/meta/bases/${baseId}/tables${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(`Airtable ${res.status}: ${JSON.stringify(data.error)}`);
  return data;
}

const isoDate = { dateFormat: { name: 'iso' } };
const choices = (...names: string[]) => ({ choices: names.map(name => ({ name })) });
const existing: Table[] = (await meta('')).tables;
async function ensureTable(name: string, fields: Field[]): Promise<Table> {
  const found = existing.find(t => t.name === name);
  if (found) { console.log(`✓ ${name} already exists`); return found; }
  console.log(`+ Creating ${name}`);
  return meta('', { name, fields });
}

const programs = await ensureTable('Programs', [
  { name: 'Name', type: 'singleLineText' },
  { name: 'Location', type: 'singleLineText' },
  { name: 'Day 1', type: 'date', options: isoDate },
  { name: 'Site Type', type: 'singleSelect', options: choices('YMCA', 'Non-YMCA') },
]);
const tasks = await ensureTable('Tasks', [
  { name: 'Name', type: 'singleLineText' },
  { name: 'Program', type: 'multipleRecordLinks', options: { linkedTableId: programs.id } },
  { name: 'Due Date', type: 'date', options: isoDate },
  { name: 'Status', type: 'singleSelect', options: choices('Not Started', 'In Progress', 'Completed', 'Blocked') },
  { name: 'Owner', type: 'singleSelect', options: choices('maya', 'elena') },
  { name: 'Description', type: 'multilineText' },
  { name: 'Offset Days', type: 'number', options: { precision: 0 } },
  { name: 'Notes', type: 'multilineText' },
]);
// A self-link must be added after the Tasks table exists.
if (!tasks.fields.some(f => f.name === 'Depends On')) {
  console.log('+ Adding Tasks.Depends On');
  await meta(`/${tasks.id}/fields`, { name: 'Depends On', type: 'multipleRecordLinks', options: { linkedTableId: tasks.id } });
}
console.log(`Done. Programs: ${programs.id} · Tasks: ${tasks.id}`);

export {};
