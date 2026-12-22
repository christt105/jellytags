import assert from 'node:assert/strict';
import { test } from 'node:test';
import { revertValues } from './undo.ts';

test('removes what the action added', () => {
    assert.deepEqual(revertValues(['a', 'x'], ['a'], ['a', 'x']), ['a']);
});

test('puts back what the action removed, in the original order', () => {
    assert.deepEqual(revertValues(['a', 'c'], ['a', 'b', 'c'], ['a', 'c']), ['a', 'b', 'c']);
});

test('reverts a replace', () => {
    assert.deepEqual(revertValues(['n1', 'n2'], ['o1', 'o2'], ['n1', 'n2']), ['o1', 'o2']);
});

test('reverts a merge, restoring every source', () => {
    assert.deepEqual(revertValues(['a', 'target', 'z'], ['a', 'src1', 'src2', 'z'], ['a', 'target', 'z']), ['a', 'src1', 'src2', 'z']);
});

test('keeps values added by someone else after the action', () => {
    assert.deepEqual(revertValues(['a', 'x', 'other'], ['a'], ['a', 'x']), ['a', 'other']);
});

test('does not restore values the action never touched', () => {
    assert.deepEqual(revertValues([], ['a'], ['a', 'x']), []);
});

test('keeps a value the action added when it was already there before', () => {
    assert.deepEqual(revertValues(['a', 'b'], ['a'], ['a', 'b']), ['a']);
    assert.deepEqual(revertValues(['a'], [], ['a']), []);
});

test('does not duplicate a removed value that is back already', () => {
    assert.deepEqual(revertValues(['b', 'x'], ['b'], ['x']), ['b']);
});

test('appends restored values when the original order cannot be restored', () => {
    assert.deepEqual(revertValues(['a', 'other'], ['a', 'b'], ['a']), ['a', 'other', 'b']);
});

test('leaves values untouched when the action did not change them', () => {
    assert.deepEqual(revertValues(['a', 'b'], ['a', 'b'], ['a', 'b']), ['a', 'b']);
});
