/**
 * Reverses a change by difference. Values the change added are removed from
 * `current` and values it removed are put back, so anything else that changed
 * on the item since is left alone. When that restores exactly the original set
 * of values, the original order is restored too.
 */
export function revertValues(current: string[], before: string[], after: string[]): string[] {
    const beforeSet = new Set(before);
    const afterSet = new Set(after);
    const added = new Set(after.filter(value => !beforeSet.has(value)));
    const removed = before.filter(value => !afterSet.has(value));

    const kept = current.filter(value => !added.has(value));
    const keptSet = new Set(kept);
    const reverted = [...kept, ...removed.filter(value => !keptSet.has(value))];

    const revertedSet = new Set(reverted);
    if (reverted.length === before.length && before.every(value => revertedSet.has(value))) {
        return [...before];
    }
    return reverted;
}
