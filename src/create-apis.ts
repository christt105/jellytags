import { Jellyfin } from '@jellyfin/sdk';
import { getItemsApi } from '@jellyfin/sdk/lib/utils/api/items-api';
import { getItemUpdateApi } from '@jellyfin/sdk/lib/utils/api/item-update-api';
import { getSystemApi } from '@jellyfin/sdk/lib/utils/api/system-api';
import { getUserApi } from '@jellyfin/sdk/lib/utils/api/user-api';
import { getUserViewsApi } from '@jellyfin/sdk/lib/utils/api/user-views-api';
import type { JellyfinApis } from './jellyfin-apis';

const apiBase = '/jellyfin';

function createRealApis(): JellyfinApis {
    const jellyfin = new Jellyfin({
        clientInfo: { name: 'JellyTags', version: '1.0.0' },
        deviceInfo: { name: 'Browser', id: 'browser-uuid' }
    });
    const api = jellyfin.createApi(apiBase);

    return {
        itemsApi: getItemsApi(api),
        updateApi: getItemUpdateApi(api),
        systemApi: getSystemApi(api),
        userApi: getUserApi(api),
        userViewsApi: getUserViewsApi(api),
        imageUrl: (itemId, tag, maxWidth) => `${apiBase}/Items/${itemId}/Images/Primary?tag=${tag}&maxWidth=${maxWidth}`
    };
}

export async function createApis(): Promise<JellyfinApis> {
    if (import.meta.env.MODE === 'demo') {
        const { DemoApis } = await import('./demo/demo-apis');
        return new DemoApis().create();
    }
    return createRealApis();
}
