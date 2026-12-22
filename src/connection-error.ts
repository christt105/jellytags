export type ConnectionErrorMessage = {
    title: string;
    hint: string;
};

export class UnexpectedResponseError extends Error {}

export class NoUsersError extends Error {}

type RequestError = {
    isAxiosError?: boolean;
    response?: { status?: number };
};

function hintForStatus(status: number): string {
    switch (status) {
        case 401:
            return 'Jellyfin rejected the API token (401). Check VITE_JELLYFIN_TOKEN.';
        case 403:
            return 'The request was blocked (403). Check VITE_JELLYFIN_URL and any reverse proxy in front of Jellyfin.';
        case 500:
        case 502:
        case 504:
            return `JellyTags could not reach Jellyfin (${status}). Check VITE_JELLYFIN_URL and run "docker logs jellytags". If you use a short hostname, try the IP address.`;
        case 503:
            return 'Jellyfin is starting or not available (503). Try again in a moment.';
        default:
            return `Jellyfin answered with an unexpected error (${status}). Check VITE_JELLYFIN_URL.`;
    }
}

function hintForError(error: unknown): string {
    if (error instanceof NoUsersError) {
        return 'No users found. The API token needs admin permissions.';
    }
    if (error instanceof UnexpectedResponseError) {
        return 'Something other than Jellyfin answered. Check VITE_JELLYFIN_URL.';
    }

    const { isAxiosError, response } = (error ?? {}) as RequestError;
    if (response?.status) return hintForStatus(response.status);
    if (isAxiosError) return 'The browser could not reach JellyTags. Check that its container is running.';
    return 'Something unexpected went wrong. Check the browser console for details.';
}

export function describeConnectionError(error: unknown): ConnectionErrorMessage {
    return { title: 'Connection Failed', hint: hintForError(error) };
}
