export type LibraryFolder = {
    id: string;
    name: string;
    parentId: string | null;
    libraryId: string;
    depth: number;
};

export type FolderSource = {
    id: string;
    name: string;
    parentId: string | null;
    libraryId: string;
    itemCount: number;
};

const minimumItemsInLeafFolder = 2;

export class FolderTree {
    private readonly byId = new Map<string, LibraryFolder>();
    private readonly children = new Map<string, LibraryFolder[]>();
    private readonly libraryIds: string[] = [];

    constructor(sources: FolderSource[] = []) {
        const sourceIds = new Set(sources.map(source => source.id));
        const physicalRootIds = new Set(sources
            .filter(source => source.parentId === null || !sourceIds.has(source.parentId))
            .map(source => source.id));
        const candidates = sources
            .filter(source => !physicalRootIds.has(source.id))
            .map(source => ({ ...source, parentId: physicalRootIds.has(source.parentId as string) ? null : source.parentId }));

        const candidateChildren = new Map<string, FolderSource[]>();
        candidates.forEach(source => {
            const key = source.parentId ?? source.libraryId;
            candidateChildren.set(key, [...(candidateChildren.get(key) ?? []), source]);
        });

        const visible = new Map<string, boolean>();
        const isVisible = (source: FolderSource): boolean => {
            const known = visible.get(source.id);
            if (known !== undefined) return known;
            visible.set(source.id, false);
            const hasVisibleChild = (candidateChildren.get(source.id) ?? []).filter(isVisible).length > 0;
            const result = hasVisibleChild || source.itemCount >= minimumItemsInLeafFolder;
            visible.set(source.id, result);
            return result;
        };

        candidates.filter(isVisible).forEach(source => {
            const folder: LibraryFolder = { id: source.id, name: source.name, parentId: source.parentId, libraryId: source.libraryId, depth: 0 };
            this.byId.set(folder.id, folder);
            const key = folder.parentId ?? folder.libraryId;
            this.children.set(key, [...(this.children.get(key) ?? []), folder]);
            if (!this.libraryIds.includes(folder.libraryId)) this.libraryIds.push(folder.libraryId);
        });
        this.libraryIds.forEach(libraryId => this.assignDepth(libraryId, 0, new Set()));
    }

    get size(): number {
        return this.byId.size;
    }

    get(folderId: string): LibraryFolder | undefined {
        return this.byId.get(folderId);
    }

    childrenOf(folderOrLibraryId: string): LibraryFolder[] {
        return this.children.get(folderOrLibraryId) ?? [];
    }

    pathTo(folderId: string): LibraryFolder[] {
        const path: LibraryFolder[] = [];
        const seen = new Set<string>();
        let current = this.byId.get(folderId);
        while (current && !seen.has(current.id)) {
            seen.add(current.id);
            path.unshift(current);
            current = current.parentId === null ? undefined : this.byId.get(current.parentId);
        }
        return path;
    }

    flattenForSelect(libraryId: string | 'all'): LibraryFolder[] {
        const roots = libraryId === 'all' ? this.libraryIds : [libraryId];
        const result: LibraryFolder[] = [];
        const visit = (key: string, seen: Set<string>) => {
            this.childrenOf(key).forEach(folder => {
                if (seen.has(folder.id)) return;
                seen.add(folder.id);
                result.push(folder);
                visit(folder.id, seen);
            });
        };
        roots.forEach(root => visit(root, new Set()));
        return result;
    }

    private assignDepth(key: string, depth: number, seen: Set<string>) {
        this.childrenOf(key).forEach(folder => {
            if (seen.has(folder.id)) return;
            seen.add(folder.id);
            folder.depth = depth;
            this.assignDepth(folder.id, depth + 1, seen);
        });
    }
}
