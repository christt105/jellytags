export type TagFilterSwap = {
    target: string;
    include: string[];
    exclude: string[];
};

/**
 * Brings the tag filters back in line with the library after an undo. A filter
 * on a merge target that no longer exists is swapped back to the sources it
 * replaced, and any other filter on a tag no item has any more is dropped, so
 * no active filter points to a tag the panel cannot show.
 */
export function revertTagFilters(
    include: Set<string>,
    exclude: Set<string>,
    knownTags: ReadonlySet<string>,
    swap?: TagFilterSwap
): void {
    if (swap && !knownTags.has(swap.target)) {
        include.delete(swap.target);
        exclude.delete(swap.target);
        swap.include.filter(source => knownTags.has(source)).forEach(source => {
            exclude.delete(source);
            include.add(source);
        });
        swap.exclude.filter(source => knownTags.has(source)).forEach(source => {
            include.delete(source);
            exclude.add(source);
        });
    }

    [include, exclude].forEach(filters => {
        Array.from(filters).filter(tag => !knownTags.has(tag)).forEach(tag => filters.delete(tag));
    });
}
