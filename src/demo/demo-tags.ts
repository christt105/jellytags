import { SeededRandom } from './seeded-random';

const themes = [
    'heist', 'revenge', 'time-travel', 'coming-of-age', 'road-trip', 'found-family', 'dystopia', 'space-opera',
    'noir', 'courtroom', 'survival', 'conspiracy', 'war', 'sports', 'musical', 'biopic', 'haunted-house',
    'post-apocalyptic', 'cyberpunk', 'slow-burn', 'twist-ending', 'anti-hero', 'small-town', 'undercover'
];

const moods = [
    'cozy', 'tense', 'melancholic', 'uplifting', 'gritty', 'whimsical', 'cerebral', 'bleak', 'nostalgic', 'campy'
];

const people = [
    'nolan', 'villeneuve', 'gerwig', 'miyazaki', 'fincher', 'wright', 'coen', 'scorsese', 'tarantino', 'kurosawa',
    'bong', 'anderson', 'lanthimos', 'aster', 'del-toro', 'spielberg', 'kubrick', 'hitchcock', 'varda', 'chazelle'
];

const places = [
    'tokyo', 'paris', 'new-york', 'berlin', 'lisbon', 'mumbai', 'seoul', 'cairo', 'oslo', 'mexico-city',
    'buenos-aires', 'reykjavik', 'istanbul', 'sydney', 'havana'
];

const collections = [
    'family-night', 'rainy-sunday', 'with-friends', 'date-night', 'kids-ok', 'rewatch', 'to-review', 'criterion',
    'festival-pick', 'hidden-gem', 'guilty-pleasure', 'comfort-watch'
];

export class DemoTags {
    private readonly tags: string[];

    constructor(private readonly random: SeededRandom) {
        const generated = new Set<string>();
        themes.forEach(theme => generated.add(theme));
        moods.forEach(mood => generated.add(`mood-${mood}`));
        people.forEach(person => generated.add(`director-${person}`));
        places.forEach(place => generated.add(`set-in-${place}`));
        collections.forEach(collection => generated.add(collection));
        for (let decade = 1950; decade <= 2020; decade += 10) generated.add(`${decade}s`);
        themes.forEach(theme => moods.forEach(mood => generated.add(`${mood}-${theme}`)));
        people.forEach(person => themes.forEach(theme => generated.add(`${person}-${theme}`)));
        generated.add('a-very-long-tag-name-that-goes-on-and-on-to-test-how-the-dropdown-wraps-and-truncates-text');
        generated.add('Ünïcödé Tág with spaces and CAPS');
        this.tags = Array.from(generated);
    }

    all(): string[] {
        return this.tags;
    }

    pickSome(): string[] {
        const count = this.random.int(14);
        const chosen = new Set<string>();
        for (let i = 0; i < count; i++) chosen.add(this.random.pick(this.tags));
        return Array.from(chosen);
    }
}
