import { SeededRandom } from './seeded-random';

export class DemoPoster {
    static dataUrl(itemId: string, title: string): string {
        let seed = 0;
        for (let i = 0; i < itemId.length; i++) seed = (seed * 31 + itemId.charCodeAt(i)) >>> 0;
        const random = new SeededRandom(seed);
        const hue = random.int(360);
        const label = title.replace(/&/g, '&amp;').replace(/</g, '&lt;');
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 300">`
            + `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">`
            + `<stop offset="0" stop-color="hsl(${hue},55%,38%)"/>`
            + `<stop offset="1" stop-color="hsl(${(hue + 50) % 360},60%,16%)"/></linearGradient></defs>`
            + `<rect width="200" height="300" fill="url(#g)"/>`
            + `<text x="100" y="155" fill="#fff" font-family="sans-serif" font-size="16" text-anchor="middle">${label}</text>`
            + `</svg>`;
        return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    }
}
