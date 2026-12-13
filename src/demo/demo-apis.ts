import { BaseItemKind, type BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models';
import type { ItemsApi } from '@jellyfin/sdk/lib/generated-client/api/items-api';
import type { ItemUpdateApi } from '@jellyfin/sdk/lib/generated-client/api/item-update-api';
import type { SystemApi } from '@jellyfin/sdk/lib/generated-client/api/system-api';
import type { UserApi } from '@jellyfin/sdk/lib/generated-client/api/user-api';
import type { UserViewsApi } from '@jellyfin/sdk/lib/generated-client/api/user-views-api';
import type { JellyfinApis } from '../jellyfin-apis';
import type { MediaItem } from '../media-item';
import { DemoLibrary } from './demo-library';
import { DemoPoster } from './demo-poster';

type ItemsQuery = {
    ids?: string[];
    parentId?: string;
    includeItemTypes?: BaseItemKind[];
};

type UpdateRequest = {
    itemId: string;
    baseItemDto: BaseItemDto;
};

const demoUserId = 'demo-user';
const folderQueryDelayMs = 400;
const failFoldersParam = 'demo-fail-folders';

export class DemoApis {
    private readonly library = new DemoLibrary();

    create(): JellyfinApis {
        const itemsApi = {
            getItems: async (query: ItemsQuery = {}) => {
                if (this.library.folderIdsUnder(query.parentId ?? '').size > 0) {
                    await new Promise(resolve => setTimeout(resolve, folderQueryDelayMs));
                }
                if (query.includeItemTypes?.includes(BaseItemKind.Folder)) {
                    if (new URLSearchParams(window.location.search).has(failFoldersParam)) {
                        throw new Error('Simulated folder request failure.');
                    }
                    return { data: { Items: this.queryFolders(query) } };
                }
                return { data: { Items: this.queryItems(query) } };
            }
        };
        const updateApi = {
            updateItem: async (request: UpdateRequest) => {
                this.applyUpdate(request);
                return { data: undefined };
            }
        };
        const systemApi = {
            getPublicSystemInfo: async () => ({ data: { ServerName: 'JellyTags Demo' } })
        };
        const userApi = {
            getUsers: async () => ({ data: [{ Id: demoUserId, Name: 'demo', Policy: { IsAdministrator: true } }] })
        };
        const userViewsApi = {
            getUserViews: async () => ({ data: { Items: this.library.views } })
        };

        return {
            itemsApi: itemsApi as unknown as ItemsApi,
            updateApi: updateApi as unknown as ItemUpdateApi,
            systemApi: systemApi as unknown as SystemApi,
            userApi: userApi as unknown as UserApi,
            userViewsApi: userViewsApi as unknown as UserViewsApi,
            imageUrl: (itemId) => DemoPoster.dataUrl(itemId, this.library.items.find(item => item.Id === itemId)?.Name ?? '')
        };
    }

    private queryFolders(query: ItemsQuery): BaseItemDto[] {
        return this.library.folders
            .filter(folder => folder.LibraryId === query.parentId)
            .map(({ Id, Name, ParentId, Type }) => ({
                Id,
                Name,
                ParentId,
                Type,
                ChildCount: this.library.childCountOf(Id),
                RecursiveItemCount: this.library.itemCountUnder(Id)
            }));
    }

    private queryItems(query: ItemsQuery): MediaItem[] {
        const folderIds = query.parentId ? this.library.folderIdsUnder(query.parentId) : new Set<string>();
        const matches = this.library.items.filter(item => {
            if (query.ids) return query.ids.includes(item.Id);
            if (folderIds.size > 0) return folderIds.has(this.library.folderOf(item.Id) ?? '');
            if (query.parentId) return item.SourceLibraryId === query.parentId;
            return true;
        });
        return matches.map(item => ({ ...item, Tags: [...(item.Tags ?? [])], Genres: [...(item.Genres ?? [])] }));
    }

    private applyUpdate(request: UpdateRequest) {
        const item = this.library.items.find(candidate => candidate.Id === request.itemId);
        if (!item) throw new Error(`Item ${request.itemId} not found.`);
        item.Tags = [...(request.baseItemDto.Tags ?? [])];
        item.Genres = [...(request.baseItemDto.Genres ?? [])];
    }
}
