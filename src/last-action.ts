import type { EditField } from './edit-field';
import type { UpdateOutcome } from './item-update';
import type { TagFilterSwap } from './tag-filters';

export type ItemChange = {
    before: string[];
    after: string[];
};

export type LastAction = {
    field: EditField;
    description: string;
    changes: Map<string, ItemChange>;
    filterSwap?: TagFilterSwap;
};

/**
 * Builds the undo record for a finished action from the items it actually
 * changed. Returns null when it changed nothing, since there is nothing to undo.
 */
export function buildLastAction(field: EditField, description: string, outcome: UpdateOutcome): LastAction | null {
    const changes = new Map<string, ItemChange>();
    outcome.updated.forEach((after, id) => {
        const before = outcome.previous.get(id);
        if (before) changes.set(id, { before: [...before], after: [...after] });
    });
    return changes.size > 0 ? { field, description, changes } : null;
}
