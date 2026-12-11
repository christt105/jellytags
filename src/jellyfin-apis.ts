import type { ItemsApi } from '@jellyfin/sdk/lib/generated-client/api/items-api';
import type { ItemUpdateApi } from '@jellyfin/sdk/lib/generated-client/api/item-update-api';
import type { SystemApi } from '@jellyfin/sdk/lib/generated-client/api/system-api';
import type { UserApi } from '@jellyfin/sdk/lib/generated-client/api/user-api';
import type { UserViewsApi } from '@jellyfin/sdk/lib/generated-client/api/user-views-api';

export type JellyfinApis = {
    itemsApi: ItemsApi;
    updateApi: ItemUpdateApi;
    systemApi: SystemApi;
    userApi: UserApi;
    userViewsApi: UserViewsApi;
    imageUrl: (itemId: string, tag: string, maxWidth: number) => string;
};
