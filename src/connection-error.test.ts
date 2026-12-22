import assert from 'node:assert/strict';
import { test } from 'node:test';
import { describeConnectionError, NoUsersError, UnexpectedResponseError } from './connection-error.ts';

const httpError = (status: number) => ({ isAxiosError: true, response: { status } });
const hintFor = (error: unknown) => describeConnectionError(error).hint;

test('always uses the same title', () => {
    assert.equal(describeConnectionError(httpError(401)).title, 'Connection Failed');
});

test('points to the token on 401', () => {
    assert.match(hintFor(httpError(401)), /rejected the API token.*VITE_JELLYFIN_TOKEN/);
});

test('points to the URL and reverse proxies on 403', () => {
    assert.match(hintFor(httpError(403)), /blocked \(403\).*VITE_JELLYFIN_URL.*reverse proxy/);
});

for (const status of [500, 502, 504]) {
    test(`points to the container logs on ${status}`, () => {
        assert.match(hintFor(httpError(status)), new RegExp(`could not reach Jellyfin \\(${status}\\).*docker logs jellytags`));
    });
}

test('asks to wait on 503', () => {
    assert.match(hintFor(httpError(503)), /starting or not available/);
});

test('shows any other status', () => {
    assert.match(hintFor(httpError(404)), /unexpected error \(404\)/);
});

test('tells a request without a response apart', () => {
    assert.match(hintFor({ isAxiosError: true }), /browser could not reach JellyTags/);
});

test('explains an answer that is not from Jellyfin', () => {
    assert.match(hintFor(new UnexpectedResponseError()), /Something other than Jellyfin/);
});

test('explains an empty user list', () => {
    assert.match(hintFor(new NoUsersError()), /No users found/);
});

test('falls back to the console for anything else', () => {
    for (const error of [new TypeError('secret detail'), undefined, null, 'text']) {
        assert.match(hintFor(error), /browser console/);
        assert.doesNotMatch(hintFor(error), /secret detail/);
    }
});
