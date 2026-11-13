import { test } from "node:test";
import assert from "node:assert/strict";
import {
  addDays,
  createDemoRepository,
  generateTasks,
  validDate,
} from "./demo.ts";

test("calendar offsets cross leap days and year boundaries without timezone drift", () => {
  assert.equal(addDays("2028-03-01", -1), "2028-02-29");
  assert.equal(addDays("2027-01-01", -7), "2026-12-25");
  assert.equal(validDate("2027-02-30"), false);
});
test("changing Day 1 shifts every generated deadline by the same number of days", () => {
  const input = {
    id: "test",
    name: "Test Pool",
    location: "Seattle",
    day1: "2027-05-03",
    siteType: "YMCA" as const,
  };
  const first = generateTasks(input);
  const second = generateTasks({ ...input, day1: "2027-05-10" });
  assert.deepEqual(
    first.map((t) => t.dueDate),
    ["2027-03-08", "2027-03-22", "2027-04-05", "2027-04-26"],
  );
  second.forEach((t, i) =>
    assert.equal(t.dueDate, addDays(first[i].dueDate, 7)),
  );
});
test("create → owner task → save is shared; copies cannot mutate storage and non-owners cannot save", async () => {
  const repo = createDemoRepository();
  const result = await repo.createProgram({
    name: "Demo Pool",
    location: "Renton",
    day1: "2027-05-03",
    siteType: "YMCA",
  });
  assert.ok(
    (await repo.listPrograms()).some((p) => p.id === result.program.id),
  );
  const mine = await repo.listTasks("maya");
  const task = mine.find((t) => t.programId === result.program.id)!;
  task.status = "Completed";
  assert.equal((await repo.getTask(task.id)).status, "Not Started");
  await assert.rejects(repo.updateTaskStatus(task.id, "Completed", "elena"));
  await repo.updateTaskStatus(task.id, "Completed", "maya", "Ready");
  assert.equal(
    (await repo.listTasks("maya")).find((t) => t.id === task.id)?.status,
    "Completed",
  );
  assert.deepEqual((await repo.getTask(task.id)).notes, ["Ready"]);
});

test("blocker lifecycle records history and preserves downstream task statuses", async () => {
  const repo = createDemoRepository();
  const tasks = await repo.listTasks();
  const task = tasks.find(
    (task) =>
      task.name === "Sign site agreement" && task.programId === "tacoma",
  )!;
  const dependent = tasks.find((other) =>
    other.dependencyIds.includes(task.id),
  )!;
  const blocker = await repo.reportBlocker(
    task.id,
    "Awaiting approval",
    "Site review pending.",
  );
  assert.equal((await repo.getTask(task.id)).status, "Blocked");
  assert.equal((await repo.getTask(dependent.id)).status, dependent.status);
  await assert.rejects(repo.reportBlocker(task.id, "Other", "Duplicate"));
  await assert.rejects(repo.updateTaskStatus(task.id, "Completed", "maya"));
  await repo.resolveBlocker(blocker.id, {
    resolution: "Site approved.",
    status: "In Progress",
  });
  assert.equal((await repo.getTask(task.id)).status, "In Progress");
  assert.equal((await repo.getTask(dependent.id)).status, dependent.status);
  const state = await repo.getWorkspace();
  assert.ok(state.blockers.find((item) => item.id === blocker.id)?.resolvedAt);
  assert.deepEqual(
    state.history.slice(0, 2).map((item) => item.event),
    ["Blocker resolved", "Blocker reported"],
  );
  assert.equal(state.alerts.length, 2);
});

test("assignment overrides reject cycles and template edits affect only new programs", async () => {
  const repo = createDemoRepository();
  const tasks = (await repo.listTasks()).filter(
    (task) => task.programId === "tacoma",
  );
  await assert.rejects(
    repo.updateTaskAssignment(tasks[0].id, {
      ownerId: "maya",
      dueDate: "2027-03-03",
      dependencyIds: [tasks[1].id],
      reason: "Cycle",
    }),
  );
  const state = await repo.getWorkspace();
  state.settings.templates.YMCA[0].name = "Custom insurance review";
  state.settings.templates.YMCA[0].days = -10;
  await repo.saveSettings(state.settings);
  const preview = await repo.previewProgram({
    name: "New pool",
    location: "Seattle",
    day1: "2027-05-03",
    siteType: "YMCA",
  });
  assert.equal(preview[0].name, "Custom insurance review");
  assert.equal(preview[0].dueDate, "2027-04-23");
  assert.equal((await repo.getTask(tasks[0].id)).name, "Confirm insurance");
  state.settings.templates.YMCA[0].dependencyId =
    state.settings.templates.YMCA[1].id;
  await assert.rejects(repo.saveSettings(state.settings));
});

test("Figma template variants and program notes retain separate data", async () => {
  const repo = createDemoRepository();
  const state = await repo.getWorkspace();
  assert.equal(state.settings.templates.YMCA.length, 12);
  assert.equal(state.settings.templates["Non-YMCA"].length, 14);
  state.settings.templates.YMCA[0].documentUrl = "https://drive.google.com/";
  await repo.saveSettings(state.settings);
  assert.equal(
    (await repo.getWorkspace()).settings.templates.YMCA[0].documentUrl,
    "https://drive.google.com/",
  );
  await repo.addProgramNote("tacoma", "Partner review pending.");
  const saved = await repo.getWorkspace();
  assert.equal(saved.programNotes[0].text, "Partner review pending.");
  assert.equal(saved.history[0].event, "Note added");
  await assert.rejects(repo.addProgramNote("missing", "Note"));
});
