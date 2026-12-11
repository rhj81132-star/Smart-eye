import test from 'node:test';
import assert from 'node:assert/strict';
import { switchCurrentWeek } from '../src/services/week-cycle.js';

function fakeDb({ archiveResult = { data: { week_number: 3 }, error: null }, insertError = null, restoreError = null } = {}) {
  const calls = [];
  let updatePayload;
  const db = {
    calls,
    from(table) {
      assert.equal(table, 'site_weeks');
      return {
        update(payload) {
          updatePayload = payload;
          calls.push({ type: 'update', payload });
          return this;
        },
        insert(payload) {
          calls.push({ type: 'insert', payload });
          return Promise.resolve({ error: insertError });
        },
        eq(column, value) {
          calls[calls.length - 1].filters ??= {};
          calls[calls.length - 1].filters[column] = value;
          return this;
        },
        select() { return this; },
        async maybeSingle() {
          if (updatePayload?.status === 'archived') return archiveResult;
          return { data: null, error: restoreError };
        },
        then(resolve, reject) {
          return Promise.resolve({ error: restoreError }).then(resolve, reject);
        },
      };
    },
  };
  return db;
}

test('archives the old week and creates the new current week', async () => {
  const db = fakeDb();
  const result = await switchCurrentWeek(db, {
    nextWeekNumber: 4, currentWeek: { week_number: 3 }, userId: 'owner-1',
  });
  assert.deepEqual(result, { week_number: 4 });
  assert.deepEqual(db.calls.map((call) => call.type), ['update', 'insert']);
  assert.equal(db.calls[1].payload.status, 'current');
});

test('restores the previous current week if creation fails', async () => {
  const db = fakeDb({ insertError: { message: 'insert failed' } });
  await assert.rejects(
    switchCurrentWeek(db, { nextWeekNumber: 4, currentWeek: { week_number: 3 }, userId: 'owner-1' }),
    (error) => error?.message === 'insert failed',
  );
  assert.deepEqual(db.calls.map((call) => call.type), ['update', 'insert', 'update']);
  assert.deepEqual(db.calls[2].payload, { status: 'current', ended_at: null });
});

test('does not create a new week if the old week could not be archived', async () => {
  const db = fakeDb({ archiveResult: { data: null, error: null } });
  await assert.rejects(
    switchCurrentWeek(db, { nextWeekNumber: 4, currentWeek: { week_number: 3 }, userId: 'owner-1' }),
    /تعذّر أرشفة الأسبوع الحالي/,
  );
  assert.equal(db.calls.length, 1);
});

test('rejects invalid week numbers before making database calls', async () => {
  const db = fakeDb();
  await assert.rejects(
    switchCurrentWeek(db, { nextWeekNumber: 0, currentWeek: null, userId: 'owner-1' }),
    /رقم الأسبوع غير صالح/,
  );
  assert.equal(db.calls.length, 0);
});
