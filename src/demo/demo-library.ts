import { BaseItemKind } from '@jellyfin/sdk/lib/generated-client/models';
import type { MediaItem } from '../media-item';
import { DemoTags } from './demo-tags';
import { SeededRandom } from './seeded-random';

export type DemoView = {
    Id: string;
    Name: string;
    CollectionType?: string;
};

export type DemoFolder = {
    Id: string;
    Name: string;
    ParentId: string;
    Type: BaseItemKind;
    LibraryId: string;
};

const adjectives = [
    'Silent', 'Crimson', 'Last', 'Hidden', 'Broken', 'Golden', 'Midnight', 'Electric', 'Forgotten', 'Burning',
    'Distant', 'Hollow', 'Savage', 'Gentle', 'Neon', 'Frozen', 'Wandering', 'Secret', 'Endless', 'Iron'
];

const nouns = [
    'Harbor', 'Empire', 'Garden', 'Signal', 'Horizon', 'Kingdom', 'Letter', 'Machine', 'River', 'Mirror',
    'Winter', 'Promise', 'Frontier', 'Shadow', 'Orchard', 'Voyage', 'Archive', 'Lantern', 'Tide', 'Witness'
];

const genres = ['Action', 'Comedy', 'Drama', 'Horror', 'Sci-Fi', 'Thriller', 'Romance', 'Animation', 'Documentary', 'Fantasy'];
const ratings = ['G', 'PG', 'PG-13', 'R', 'TV-14', 'TV-MA'];

export class DemoLibrary {
    readonly views: DemoView[] = [
        { Id: 'demo-view-movies', Name: 'Movies' },
        { Id: 'demo-view-series', Name: 'Series' },
        { Id: 'demo-view-folders', Name: 'Folders', CollectionType: 'folders' }
    ];

    readonly folders: DemoFolder[] = [
        { Id: 'demo-root-movies', Name: 'Movies', ParentId: 'demo-root', Type: BaseItemKind.Folder, LibraryId: 'demo-view-movies' },
        { Id: 'demo-root-series', Name: 'Series', ParentId: 'demo-root', Type: BaseItemKind.Folder, LibraryId: 'demo-view-series' },
        { Id: 'demo-folder-action', Name: 'Action', ParentId: 'demo-root-movies', Type: BaseItemKind.Folder, LibraryId: 'demo-view-movies' },
        { Id: 'demo-folder-classics', Name: 'Classics', ParentId: 'demo-folder-action', Type: BaseItemKind.Folder, LibraryId: 'demo-view-movies' },
        { Id: 'demo-folder-comedy', Name: 'Comedy', ParentId: 'demo-root-movies', Type: BaseItemKind.Folder, LibraryId: 'demo-view-movies' },
        { Id: 'demo-folder-drama', Name: 'Drama', ParentId: 'demo-root-movies', Type: BaseItemKind.Folder, LibraryId: 'demo-view-movies' },
        { Id: 'demo-folder-single', Name: 'Solitary Harbor (2019) [tmdbid-1001]', ParentId: 'demo-root-movies', Type: BaseItemKind.Folder, LibraryId: 'demo-view-movies' },
        { Id: 'demo-folder-empty', Name: 'Empty Signal (2021) [tmdbid-1002]', ParentId: 'demo-root-movies', Type: BaseItemKind.Folder, LibraryId: 'demo-view-movies' }
    ];

    private readonly genreFolderIds = ['demo-folder-action', 'demo-folder-classics', 'demo-folder-comedy', 'demo-folder-drama'];

    readonly items: MediaItem[] = [];
    readonly tags: string[];
    private readonly itemFolders = new Map<string, string>();

    constructor(movieCount = 400, seriesCount = 80, boxSetCount = 12) {
        const random = new SeededRandom(2214);
        const demoTags = new DemoTags(random);
        this.tags = demoTags.all();

        this.addItems(random, demoTags, BaseItemKind.Movie, movieCount, 'movie', this.genreFolderIds);
        this.addItems(random, demoTags, BaseItemKind.Series, seriesCount, 'series', ['demo-root-series']);
        this.addItems(random, demoTags, BaseItemKind.BoxSet, boxSetCount, 'movie');
        this.addItems(random, demoTags, BaseItemKind.Movie, 1, 'movie', ['demo-folder-single'], movieCount);
    }

    itemCountUnder(folderId: string): number {
        const folderIds = this.folderIdsUnder(folderId);
        return this.items.filter(item => folderIds.has(this.folderOf(item.Id) ?? '')).length;
    }

    childCountOf(folderId: string): number {
        return this.folders.filter(folder => folder.ParentId === folderId).length
            + this.items.filter(item => this.folderOf(item.Id) === folderId).length;
    }

    folderIdsUnder(folderId: string): Set<string> {
        const result = new Set<string>();
        if (!this.folders.some(folder => folder.Id === folderId)) return result;
        const pending = [folderId];
        while (pending.length > 0) {
            const current = pending.pop() as string;
            result.add(current);
            this.folders.filter(folder => folder.ParentId === current).forEach(folder => pending.push(folder.Id));
        }
        return result;
    }

    folderOf(itemId: string): string | undefined {
        return this.itemFolders.get(itemId);
    }

    private addItems(random: SeededRandom, demoTags: DemoTags, type: BaseItemKind, count: number, viewKind: 'movie' | 'series', folderIds: string[] = [], startIndex = 0) {
        const view = viewKind === 'movie' ? this.views[0] : this.views[1];
        for (let i = startIndex; i < startIndex + count; i++) {
            const id = `demo-${type.toLowerCase()}-${i}`;
            const year = 1960 + random.int(65);
            const name = `${random.pick(adjectives)} ${random.pick(nouns)} ${i + 1}`;
            const created = new Date(Date.UTC(2020 + random.int(6), random.int(12), 1 + random.int(28)));
            this.items.push({
                Id: id,
                Name: type === BaseItemKind.BoxSet ? `${name} Collection` : `${name} (${year})`,
                Type: type,
                Tags: demoTags.pickSome(),
                Genres: [random.pick(genres), random.pick(genres)].filter((g, index, all) => all.indexOf(g) === index),
                DateCreated: created.toISOString(),
                OfficialRating: random.int(10) === 0 ? undefined : random.pick(ratings),
                ImageTags: random.int(12) === 0 ? undefined : { Primary: `${id}-poster` },
                SourceLibraryId: view.Id
            });
            if (folderIds.length > 0) this.itemFolders.set(id, folderIds[(i - startIndex) % folderIds.length]);
        }
    }
}
