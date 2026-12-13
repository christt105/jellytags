export type LibraryFolder = {
    id: string;
    name: string;
    parentId: string | null;
    libraryId: string;
    depth: number;
};

export class FolderTree {
    private readonly byId = new Map<string, LibraryFolder>();
    private readonly children = new Map<string, LibraryFolder[]>();
    private readonly libraryIds: string[] = [];

    constructor(folders: Omit<LibraryFolder, 'depth'>[] = []) {
        folders.forEach(folder => this.byId.set(folder.id, { ...folder, depth: 0 }));
        this.byId.forEach(folder => {
            if (folder.parentId !== null && !this.byId.has(folder.parentId)) folder.parentId = null;
            const key = folder.parentId ?? folder.libraryId;
            const siblings = this.children.get(key) ?? [];
            siblings.push(folder);
            this.children.set(key, siblings);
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
