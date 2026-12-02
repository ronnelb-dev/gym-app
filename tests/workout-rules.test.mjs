import test from 'node:test';
import assert from 'node:assert/strict';

import { moveBy, prepareSetEntry, resolveRestSeconds } from '../lib/workoutRules.ts';

test('rest duration uses routine, then exercise, then profile default', () => {
  assert.equal(resolveRestSeconds({ routineOverrideSeconds: 120, exerciseOverrideSeconds: 60, profileDefaultSeconds: 90 }), 120);
  assert.equal(resolveRestSeconds({ routineOverrideSeconds: null, exerciseOverrideSeconds: 60, profileDefaultSeconds: 90 }), 60);
  assert.equal(resolveRestSeconds({ routineOverrideSeconds: null, exerciseOverrideSeconds: null, profileDefaultSeconds: 90 }), 90);
});

test('set entry accepts zero load and returns normalized optional details', () => {
  assert.deepEqual(prepareSetEntry({
    reps: '8', loadKg: '0', rpe: '7.5', setType: 'warmup', notes: '  pause at bottom  ',
  }), {
    reps: 8, loadKg: 0, rpe: 7.5, setType: 'warmup', notes: 'pause at bottom',
  });
});

test('set entry rejects negative and malformed values', () => {
  assert.throws(() => prepareSetEntry({ reps: '', loadKg: '20', setType: 'working' }), /Enter the number of reps/);
  assert.throws(() => prepareSetEntry({ reps: '8', loadKg: '', setType: 'working' }), /Enter the load/);
  for (const value of [
    { reps: '-1', loadKg: '20', setType: 'working' },
    { reps: '8', loadKg: '-0.1', setType: 'working' },
    { reps: '8', loadKg: '20', rpe: '11', setType: 'working' },
    { reps: '8.5', loadKg: '20', setType: 'working' },
    { reps: '8', loadKg: '20', setType: 'unknown' },
  ]) {
    assert.throws(() => prepareSetEntry(value));
  }
});

test('moveBy reorders in either direction without mutating the input', () => {
  const values = ['squat', 'press', 'row'];
  assert.deepEqual(moveBy(values, 2, 0), ['row', 'squat', 'press']);
  assert.deepEqual(moveBy(values, 0, 2), ['press', 'row', 'squat']);
  assert.deepEqual(values, ['squat', 'press', 'row']);
  assert.deepEqual(moveBy(values, 0, -1), values);
});
