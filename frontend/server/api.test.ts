// Runs the real API router (server/api.ts) against an in-memory Airtable, a test Firebase signing key and a fake
// Google Calendar, so permissions, persistence and calendar sync are checked without touching live services.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { SignJWT, exportJWK, generateKeyPair } from "jose";

type Rec = { id: string; fields: Record<string, unknown> };
const PROJECT = "test-project";
const ORIGIN = "http://app.test";
let n = 0;
const rid = () => `rec${String(++n).padStart(14, "0")}`;

// ---- in-memory Airtable -------------------------------------------------------------------------------------------
const db: Record<string, Rec[]> = {};
const table = (name: string) => (db[name] ??= []);
const add = (name: string, fields: Record<string, unknown>) => {
  const r = { id: rid(), fields };
  table(name).push(r);
  return r;
};
function matches(r: Rec, formula: string | null) {
  if (!formula) return true;
  let m = formula.match(/^LOWER\(\{(.+?)\}\) = '(.*)'$/);
  if (m) return String(r.fields[m[1]] ?? "").toLowerCase() === m[2];
  m = formula.match(/^\{(.+?)\} != ''$/);
  if (m) return !!r.fields[m[1]];
  m = formula.match(/^\{(.+?)\} = '(.*)'$/);
  if (m) return r.fields[m[1]] === m[2];
  throw new Error(`Fake Airtable does not understand ${formula}`);
}
function setFields(r: Rec, fields: Record<string, unknown>) {
  for (const [k, v] of Object.entries(fields)) {
    if (v === null) delete r.fields[k];
    else r.fields[k] = v;
  }
}
async function airtable(url: URL, init: RequestInit) {
  const [, , , name, recordId] = url.pathname.split("/").map(decodeURIComponent);
  const rows = table(name);
  const method = init.method ?? "GET";
  const body = init.body ? JSON.parse(String(init.body)) : undefined;
  if (method === "GET" && recordId) {
    const r = rows.find((x) => x.id === recordId);
    return r ? Response.json(r) : Response.json({ error: { type: "NOT_FOUND" } }, { status: 404 });
  }
  if (method === "GET") {
    const max = Number(url.searchParams.get("maxRecords") ?? Infinity);
    return Response.json({ records: rows.filter((r) => matches(r, url.searchParams.get("filterByFormula"))).slice(0, max) });
  }
  if (method === "POST") {
    return Response.json({ records: body.records.map((r: { fields: Record<string, unknown> }) => add(name, { ...r.fields })) });
  }
  if (method === "PATCH") {
    const updates = recordId ? [{ id: recordId, fields: body.fields }] : body.records;
    const out = updates.map((u: Rec) => {
      const r = rows.find((x) => x.id === u.id);
      if (!r) throw new Error(`No ${name} ${u.id}`);
      setFields(r, u.fields);
      return r;
    });
    return Response.json(recordId ? out[0] : { records: out });
  }
  if (method === "DELETE") {
    const gone = recordId ? [recordId] : url.searchParams.getAll("records[]");
    db[name] = rows.filter((r) => !gone.includes(r.id));
    return Response.json({ records: gone.map((id) => ({ id, deleted: true })) });
  }
  throw new Error(`Unhandled ${method} ${url}`);
}

// ---- fake Google ---------------------------------------------------------------------------------------------------
const calendarCalls: { method: string; eventId: string; date?: string }[] = [];
const events = new Map<string, string>();
async function google(url: URL, init: RequestInit) {
  if (url.hostname === "oauth2.googleapis.com") {
    const form = new URLSearchParams(String(init.body));
    if (form.get("grant_type") === "authorization_code") {
      assert.equal(form.get("redirect_uri"), "postmessage");
      // The first consent returns a refresh token; later ones (code "again") do not.
      return Response.json({ access_token: "a", ...(form.get("code") === "again" ? {} : { refresh_token: "r1" }) });
    }
    assert.equal(form.get("refresh_token"), "r1");
    return Response.json({ access_token: "a" });
  }
  const method = init.method ?? "GET";
  const body = init.body ? JSON.parse(String(init.body)) : {};
  const eventId = url.pathname.split("/events")[1].replace(/^\//, "") || body.id;
  calendarCalls.push({ method, eventId, date: body.start?.date });
  if (method === "DELETE") return new Response(null, { status: events.delete(eventId) ? 204 : 404 });
  if (method === "PATCH" && !events.has(eventId)) return new Response(null, { status: 404 });
  events.set(eventId, body.start.date);
  return Response.json({ htmlLink: `https://calendar.test/${eventId}` });
}

// ---- setup ---------------------------------------------------------------------------------------------------------
let handleApi: (request: Request, env: Record<string, string>) => Promise<Response>;
let sign: (email: string) => Promise<string>;
const env = {
  AIRTABLE_TOKEN: "t", AIRTABLE_BASE_ID: "appTEST", FIREBASE_PROJECT_ID: PROJECT, ADMIN_EMAILS: "bootstrap@nmu.test",
  ALLOWED_ORIGINS: ORIGIN, GOOGLE_CALENDAR_CLIENT_ID: "c", GOOGLE_CALENDAR_CLIENT_SECRET: "s", GOOGLE_CALENDAR_TOKEN_KEY: "ab".repeat(32),
};
const ids: Record<string, string> = {};

before(async () => {
  const { publicKey, privateKey } = await generateKeyPair("RS256");
  const jwk = { ...(await exportJWK(publicKey)), kid: "k1", alg: "RS256", use: "sig" };
  sign = (email) => new SignJWT({ email }).setProtectedHeader({ alg: "RS256", kid: "k1" })
    .setIssuer(`https://securetoken.google.com/${PROJECT}`).setAudience(PROJECT).setSubject(email)
    .setIssuedAt().setExpirationTime("1h").sign(privateKey);
  globalThis.fetch = (async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = new URL(String(input instanceof Request ? input.url : input));
    if (url.hostname === "www.googleapis.com" && url.pathname.includes("jwk")) return Response.json({ keys: [jwk] });
    if (url.hostname === "api.airtable.com") return airtable(url, init);
    return google(url, init);
  }) as typeof fetch;

  const template = add("Template List", { "List Name (Unique)": "YMCA", Version: 1 });
  const role = add("Roles", { "Role Name": "Coordinator" });
  const step1 = add("Steps", { "Short Description": "Book venue", Template: [template.id], Roles: [role.id], Days: 30, Order: 1, Unique: "YMCA-1" });
  const step2 = add("Steps", { "Short Description": "Order shirts", Template: [template.id], Roles: [role.id], Days: 14, Order: 2, Unique: "YMCA-2" });
  const user = (email: string, Rights: string, Status = "Active", extra = {}) =>
    add("Users", { "Email Address": email, "First Name": email.split("@")[0], Rights, Status, ...extra });
  const site = add("Site", { "Program Name": "Seattle Camp", "Program Location": "Seattle, WA", Template: [template.id] });
  const session = add("Session", { "Start Date": "2027-05-03", Site: [site.id], Status: "Planned" });
  ids.program = session.id;
  const admin = user("Admin@NMU.test", "Admin");
  const owner = user("Owner@NMU.test", "Staff");
  const other = user("other@nmu.test", "Staff");
  user("gone@nmu.test", "Staff", "Revoked");
  const work = (step: Rec, assignee: Rec, due: string) =>
    add("Work", { Steps: [step.id], Session: [session.id], Assignee: [assignee.id], "Due Date": due, Status: "Not Started" });
  ids.ownersTask = work(step1, owner, "2027-04-03").id;
  ids.othersTask = work(step2, other, "2027-04-19").id;
  ids.adminTask = work(step2, admin, "2027-04-19").id;
  ids.ownersSecond = work(step2, owner, "2027-04-19").id;
  user("partner@nmu.test", "External partner", "Active", { "Shared Tasks": [ids.othersTask] });
  add("Program Notes", { Note: "Internal budget note", Session: [session.id], Person: "admin", At: "2026-11-01T00:00:00Z" });
  ({ handleApi } = await import("./api.js"));
});

async function call(email: string, method: string, path: string, body?: unknown) {
  const res = await handleApi(new Request(`http://localhost/api/${path}`, {
    method,
    headers: { authorization: `Bearer ${await sign(email)}`, origin: ORIGIN, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  }), env);
  return { status: res.status, body: await res.json().catch(() => null) };
}

// ---- tests ---------------------------------------------------------------------------------------------------------
test("only active Users members (or ADMIN_EMAILS) get in; Rights decides admin", async () => {
  assert.equal((await call("stranger@gmail.com", "GET", "workspace")).status, 403);
  assert.equal((await call("gone@nmu.test", "GET", "me")).status, 403);
  assert.deepEqual((await call("bootstrap@nmu.test", "GET", "me")).body, { email: "bootstrap@nmu.test", isAdmin: true, access: "Admin", sharedTaskIds: [] });
  assert.equal((await call("admin@nmu.test", "GET", "me")).body.isAdmin, true);
  const staff = (await call("owner@nmu.test", "GET", "me")).body;
  assert.equal(staff.isAdmin, false);
  assert.equal(staff.access, "Staff");
});

test("admin-only routes reject staff and accept admins", async () => {
  assert.equal((await call("owner@nmu.test", "PATCH", `programs/${ids.program}/day1`, { day1: "2027-05-10" })).status, 403);
  assert.equal((await call("owner@nmu.test", "PATCH", `tasks/${ids.othersTask}/assignment`, { ownerId: "owner@nmu.test", dueDate: "2027-04-01", dependencyIds: [], reason: "x" })).status, 403);
  const res = await call("admin@nmu.test", "PATCH", `programs/${ids.program}/day1`, { day1: "2027-05-10" });
  assert.equal(res.status, 200);
  assert.equal(res.body.day1, "2027-05-10");
  assert.equal((await call("owner@nmu.test", "GET", "programs")).body[0].day1, "2027-05-10");
});

test("staff edit only their own tasks; admins edit any; owner match ignores email case", async () => {
  assert.equal((await call("owner@nmu.test", "PATCH", `tasks/${ids.othersTask}`, { status: "In Progress" })).status, 403);
  assert.equal((await call("owner@nmu.test", "PATCH", `tasks/${ids.ownersTask}`, { status: "In Progress" })).status, 200);
  assert.equal((await call("admin@nmu.test", "PATCH", `tasks/${ids.othersTask}`, { status: "In Progress" })).status, 200);
  const mine = (await call("owner@nmu.test", "GET", "tasks?ownerId=owner@nmu.test")).body;
  assert.deepEqual(mine.map((t: { id: string }) => t.id).sort(), [ids.ownersTask, ids.ownersSecond].sort());
});

test("blockers: only owner or admin can report/resolve, and the result persists across reloads", async () => {
  const report = { taskId: ids.ownersTask, reason: "Awaiting insurance", details: "Certificate pending" };
  assert.equal((await call("other@nmu.test", "POST", "blockers", report)).status, 403);
  const created = await call("owner@nmu.test", "POST", "blockers", report);
  assert.equal(created.status, 201);

  // "Refresh": a fresh GET reads the stored state.
  let state = (await call("other@nmu.test", "GET", "workspace")).body;
  assert.ok(state.blockers.some((b: { id: string; resolvedAt?: string }) => b.id === created.body.id && !b.resolvedAt));
  assert.equal((await call("owner@nmu.test", "GET", `tasks/${ids.ownersTask}`)).body.status, "Blocked");

  const resolve = { resolution: "Insurance arrived.", status: "In Progress" };
  assert.equal((await call("other@nmu.test", "PATCH", `blockers/${created.body.id}`, resolve)).status, 403);
  assert.equal((await call("owner@nmu.test", "PATCH", `blockers/${created.body.id}`, resolve)).status, 200);
  state = (await call("other@nmu.test", "GET", "workspace")).body;
  const saved = state.blockers.find((b: { id: string }) => b.id === created.body.id);
  assert.ok(saved.resolvedAt);
  assert.equal(saved.resolution, "Insurance arrived.");
  assert.equal((await call("owner@nmu.test", "GET", `tasks/${ids.ownersTask}`)).body.status, "In Progress");
  assert.ok(state.history.some((e: { event: string }) => e.event === "Blocker resolved"));
});

test("resolving a blocker as Completed keeps an earlier completion date", async () => {
  const work = db.Work.find((r) => r.id === ids.adminTask)!;
  const blocker = add("Blockers", { Reason: "x", Details: "y", Work: [work.id], "Reported At": "2026-11-01T00:00:00Z" });
  work.fields["Completed Date"] = "2026-10-15";
  await call("admin@nmu.test", "PATCH", `blockers/${blocker.id}`, { resolution: "Done", status: "Completed" });
  assert.equal(work.fields["Completed Date"], "2026-10-15");
});

test("external partners see only shared tasks and cannot use notes or blockers", async () => {
  const me = (await call("partner@nmu.test", "GET", "me")).body;
  assert.equal(me.access, "External partner");
  const tasks = (await call("partner@nmu.test", "GET", "tasks")).body;
  assert.deepEqual(tasks.map((t: { id: string }) => t.id), [ids.othersTask]);
  assert.equal((await call("partner@nmu.test", "GET", `tasks/${ids.ownersTask}`)).status, 404);
  assert.equal((await call("partner@nmu.test", "GET", "programs")).body.length, 1);
  const state = (await call("partner@nmu.test", "GET", "workspace")).body;
  assert.deepEqual(state.programNotes, []);
  assert.deepEqual(state.settings.rules, []);
  assert.ok(state.blockers.every((b: { taskId: string }) => b.taskId === ids.othersTask));
  assert.ok(state.history.every((e: { taskId?: string }) => e.taskId === ids.othersTask));
  assert.ok(state.settings.users.every((u: { email: string }) => ["other@nmu.test", "partner@nmu.test"].includes(u.email)));
  assert.equal((await call("partner@nmu.test", "POST", `programs/${ids.program}/notes`, { text: "hi" })).status, 403);
  assert.equal((await call("partner@nmu.test", "POST", "blockers", { taskId: ids.othersTask, reason: "r", details: "d" })).status, 403);
  assert.equal((await call("partner@nmu.test", "PATCH", `tasks/${ids.othersTask}`, { status: "Completed" })).status, 403);
});

test("calendar: due-date change moves the same event; reassignment removes it and disconnects", async () => {
  assert.equal((await call("other@nmu.test", "POST", `tasks/${ids.ownersTask}`, { code: "c1" })).status, 403);
  const connected = await call("owner@nmu.test", "POST", `tasks/${ids.ownersTask}`, { code: "c1" });
  assert.equal(connected.status, 200);
  assert.equal(events.size, 1);
  const [eventId] = events.keys();

  const move = (ownerId: string, dueDate: string) => call("admin@nmu.test", "PATCH", `tasks/${ids.ownersTask}/assignment`, { ownerId, dueDate, dependencyIds: [], reason: "Venue moved" });
  const moved = await move("owner@nmu.test", "2027-04-07");
  assert.equal(moved.status, 200);
  assert.equal(moved.body.calendarSyncWarning, undefined);
  assert.equal(events.size, 1, "no duplicate event");
  assert.equal(events.get(eventId), "2027-04-07");
  assert.deepEqual(calendarCalls.at(-1), { method: "PATCH", eventId, date: "2027-04-07" });

  // A second task for the same user reuses the stored refresh token when Google sends none.
  assert.equal((await call("owner@nmu.test", "POST", `tasks/${ids.ownersSecond}`, { code: "again" })).status, 200);
  assert.equal(events.size, 2);

  const reassigned = await move("other@nmu.test", "2027-04-07");
  assert.equal(reassigned.status, 200);
  assert.equal(reassigned.body.calendarSyncWarning, undefined);
  assert.equal(events.has(eventId), false, "old owner's event removed");
  assert.equal(db.Work.find((r) => r.id === ids.ownersTask)!.fields["Calendar Connection"], undefined);
});

test("calendar connection is refused from an origin that is not allowed", async () => {
  const res = await handleApi(new Request(`http://localhost/api/tasks/${ids.adminTask}`, {
    method: "POST", headers: { authorization: `Bearer ${await sign("admin@nmu.test")}`, origin: "https://evil.test", "content-type": "application/json" },
    body: JSON.stringify({ code: "c1" }),
  }), env);
  assert.equal(res.status, 403);
});
