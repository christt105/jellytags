import assert from 'node:assert/strict';
import { test } from 'node:test';
import { revertTagFilters } from './tag-filters.ts';

const known = (...tags: string[]) => new Set(tags);

test('swaps a filter on a vanished merge target back to its sources', () => {
    const include = new Set(['music']);
    const exclude = new Set<string>();
    revertTagFilters(include, exclude, known('rock', 'jazz', 'pop'), { target: 'music', include: ['rock'], exclude: [] });
    assert.deepEqual(Array.from(include), ['rock']);
    assert.deepEqual(Array.from(exclude), []);
});

test('restores filters on sources that the merge had removed', () => {
    const include = new Set(['music']);
    const exclude = new Set<string>();
    revertTagFilters(include, exclude, known('rock', 'jazz'), { target: 'music', include: ['rock'], exclude: ['jazz'] });
    assert.deepEqual(Array.from(include), ['rock']);
    assert.deepEqual(Array.from(exclude), ['jazz']);
});

test('keeps a filter on the target when it still exists', () => {
    const include = new Set(['music']);
    revertTagFilters(include, new Set(), known('music', 'rock'), { target: 'music', include: ['rock'], exclude: [] });
    assert.deepEqual(Array.from(include), ['music']);
});

test('drops filters on tags no item has any more', () => {
    const include = new Set(['fresh', 'rock']);
    const exclude = new Set(['gone', 'pop']);
    revertTagFilters(include, exclude, known('rock', 'pop'));
    assert.deepEqual(Array.from(include), ['rock']);
    assert.deepEqual(Array.from(exclude), ['pop']);
});

test('does not bring back a source that no longer exists', () => {
    const include = new Set(['music']);
    revertTagFilters(include, new Set(), known('pop'), { target: 'music', include: ['rock'], exclude: [] });
    assert.deepEqual(Array.from(include), []);
});

test('leaves untouched filters alone', () => {
    const include = new Set(['rock']);
    const exclude = new Set(['pop']);
    revertTagFilters(include, exclude, known('rock', 'pop', 'jazz'));
    assert.deepEqual(Array.from(include), ['rock']);
    assert.deepEqual(Array.from(exclude), ['pop']);
});
