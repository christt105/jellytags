import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { UpdateOutcome } from './item-update.ts';
import { buildLastAction } from './last-action.ts';

function outcome(overrides: Partial<UpdateOutcome>): UpdateOutcome {
    return { updated: new Map(), previous: new Map(), unchangedIds: [], failedIds: [], skippedIds: [], ...overrides };
}

test('records only the items the action changed', () => {
    const action = buildLastAction('Tags', 'append', outcome({
        updated: new Map([['1', ['a', 'x']]]),
        previous: new Map([['1', ['a']]]),
        unchangedIds: ['2'],
        failedIds: ['3'],
        skippedIds: ['4']
    }));
    assert.equal(action?.field, 'Tags');
    assert.deepEqual(Array.from(action!.changes.keys()), ['1']);
    assert.deepEqual(action!.changes.get('1'), { before: ['a'], after: ['a', 'x'] });
});

test('returns null when nothing changed', () => {
    assert.equal(buildLastAction('Genres', 'append', outcome({ unchangedIds: ['1'], failedIds: ['2'] })), null);
});

test('copies the values so later edits do not leak into the record', () => {
    const after = ['a', 'x'];
    const action = buildLastAction('Tags', 'append', outcome({ updated: new Map([['1', after]]), previous: new Map([['1', ['a']]]) }));
    after.push('y');
    assert.deepEqual(action!.changes.get('1')!.after, ['a', 'x']);
});
