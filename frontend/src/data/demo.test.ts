import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addDays, createDemoRepository, generateTasks, validDate } from './demo.ts';

test('calendar offsets cross leap days and year boundaries without timezone drift', () => {
  assert.equal(addDays('2028-03-01', -1), '2028-02-29');
  assert.equal(addDays('2027-01-01', -7), '2026-12-25');
  assert.equal(validDate('2027-02-30'), false);
});
test('changing Day 1 shifts every generated deadline by the same number of days', () => {
  const input = { id: 'test', name: 'Test Pool', location: 'Seattle', day1: '2027-05-03', siteType: 'YMCA' as const };
  const first = generateTasks(input);
  const second = generateTasks({ ...input, day1: '2027-05-10' });
  assert.deepEqual(first.map(t => t.dueDate), ['2027-03-08', '2027-03-22', '2027-04-05', '2027-04-26']);
  second.forEach((t, i) => assert.equal(t.dueDate, addDays(first[i].dueDate, 7)));
});
test('create → owner task → save is shared; copies cannot mutate storage and non-owners cannot save', async () => {
  const repo = createDemoRepository();
  const result = await repo.createProgram({ name: 'Demo Pool', location: 'Renton', day1: '2027-05-03', siteType: 'YMCA' });
  assert.ok((await repo.listPrograms()).some(p => p.id === result.program.id));
  const mine = await repo.listTasks('maya');
  const task = mine.find(t => t.programId === result.program.id)!;
  task.status = 'Completed';
  assert.equal((await repo.getTask(task.id)).status, 'Not Started');
  await assert.rejects(repo.updateTaskStatus(task.id, 'Completed', 'elena'));
  await repo.updateTaskStatus(task.id, 'Completed', 'maya', 'Ready');
  assert.equal((await repo.listTasks('maya')).find(t => t.id === task.id)?.status, 'Completed');
  assert.deepEqual((await repo.getTask(task.id)).notes, ['Ready']);
});
