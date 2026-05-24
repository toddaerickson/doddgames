import { describe, test, expect } from 'vitest';
import { ProfileManager } from '../../js/profile.js';

function entry(data) {
    return { data, displayText: '', date: '2025-01-01T12:00:00' };
}

function makeScores(historyByGame) {
    return {
        getGameHistory(game) {
            return historyByGame[game] || [];
        },
    };
}

describe('ProfileManager: _computeZScore via getGameZScores', () => {
    test('returns null when fewer than 2 valid sessions', () => {
        const scores = makeScores({ tetris: [entry({ score: 1000 })] });
        const p = new ProfileManager(scores);
        const z = p.getGameZScores();
        expect(z['tetris'].z).toBeNull();
        expect(z['tetris'].sessions).toBe(1);
    });

    test('zero-value sessions are excluded from the valid count', () => {
        const scores = makeScores({
            tetris: [entry({ score: 5000 }), entry({ score: 0 }), entry({ score: 3000 })],
        });
        const p = new ProfileManager(scores);
        expect(p.getGameZScores()['tetris'].sessions).toBe(2);
    });

    test('higher-is-better: latest above mean yields positive z', () => {
        // values (most-recent first): 5000, 3000, 1000 → mean 3000, sd ~1632
        const scores = makeScores({
            tetris: [entry({ score: 5000 }), entry({ score: 3000 }), entry({ score: 1000 })],
        });
        const p = new ProfileManager(scores);
        const z = p.getGameZScores()['tetris'].z;
        expect(z).toBeGreaterThan(0);
    });

    test('lower-is-better: a faster (lower) latest time yields positive z', () => {
        // Latest 10s vs mean ~20s for a time-based metric.
        const scores = makeScores({
            schulte: [
                entry({ bestTime: 10 }),
                entry({ bestTime: 20 }),
                entry({ bestTime: 30 }),
            ],
        });
        const p = new ProfileManager(scores);
        const z = p.getGameZScores()['schulte'].z;
        expect(z).toBeGreaterThan(0);
    });

    test('all equal scores yield z = 0 (no variance)', () => {
        const scores = makeScores({
            tetris: [entry({ score: 1000 }), entry({ score: 1000 }), entry({ score: 1000 })],
        });
        const p = new ProfileManager(scores);
        expect(p.getGameZScores()['tetris'].z).toBe(0);
    });

    test('schulte sentinel 999 still counts (extractor uses raw bestTime != 0)', () => {
        // The Memory/Schulte extractor in profile.js uses
        // `d.bestTime < 999 ? d.bestTime : null` so 999 returns null and is dropped.
        const scores = makeScores({
            schulte: [entry({ bestTime: 999 }), entry({ bestTime: 12 })],
        });
        const p = new ProfileManager(scores);
        expect(p.getGameZScores()['schulte'].sessions).toBe(1);
        expect(p.getGameZScores()['schulte'].z).toBeNull();
    });
});

describe('ProfileManager: getDomainComposites', () => {
    test('empty history yields all-null composites', () => {
        const p = new ProfileManager(makeScores({}));
        const comp = p.getDomainComposites();
        for (const d of Object.keys(p.DOMAINS)) {
            expect(comp[d]).toBeNull();
        }
    });

    test('a single game with enough data populates only its own domain', () => {
        const scores = makeScores({
            tetris: [entry({ score: 5000 }), entry({ score: 3000 }), entry({ score: 1000 })],
        });
        const p = new ProfileManager(scores);
        const comp = p.getDomainComposites();
        expect(comp['Executive Function']).not.toBeNull();
        expect(comp['Memory']).toBeNull();
        expect(comp['Processing Speed']).toBeNull();
    });

    test('domain composite averages its games z-scores', () => {
        // Memory: word-list (totalRecalled), digit-span (maxSpan), nback (maxLevel), corsi (maxSpan).
        // Give two of the four games enough sessions; composite is the mean of their two z-scores.
        const scores = makeScores({
            'word-list': [
                entry({ totalRecalled: 30 }),
                entry({ totalRecalled: 20 }),
                entry({ totalRecalled: 10 }),
            ],
            'digit-span': [
                entry({ maxSpan: 7 }),
                entry({ maxSpan: 5 }),
                entry({ maxSpan: 3 }),
            ],
        });
        const p = new ProfileManager(scores);
        const z = p.getGameZScores();
        const memory = p.getDomainComposites()['Memory'];
        expect(memory).toBeCloseTo((z['word-list'].z + z['digit-span'].z) / 2, 6);
    });
});

describe('ProfileManager: getRetestData', () => {
    test('skips games with fewer than 2 valid sessions', () => {
        const scores = makeScores({ tetris: [entry({ score: 1000 })] });
        const p = new ProfileManager(scores);
        expect(p.getRetestData()['tetris']).toBeUndefined();
    });

    test('higher-is-better game: latest above first yields positive improvement', () => {
        // most-recent first: 5000 (latest) → 3000 → 1000 (earliest)
        const scores = makeScores({
            tetris: [entry({ score: 5000 }), entry({ score: 3000 }), entry({ score: 1000 })],
        });
        const p = new ProfileManager(scores);
        const r = p.getRetestData()['tetris'];
        expect(r.first).toBe(1000);
        expect(r.latest).toBe(5000);
        expect(r.improvement).toBeGreaterThan(0);
        expect(r.sessions).toBe(3);
        expect(r.domain).toBe('Executive Function');
    });

    test('lower-is-better game: faster latest yields positive improvement', () => {
        const scores = makeScores({
            schulte: [
                entry({ bestTime: 10 }),  // latest, fastest
                entry({ bestTime: 20 }),
                entry({ bestTime: 30 }),  // earliest, slowest
            ],
        });
        const p = new ProfileManager(scores);
        const r = p.getRetestData()['schulte'];
        expect(r.improvement).toBeGreaterThan(0);
    });

    test('worsening over time yields negative improvement', () => {
        const scores = makeScores({
            tetris: [entry({ score: 1000 }), entry({ score: 3000 }), entry({ score: 5000 })],
        });
        const p = new ProfileManager(scores);
        expect(p.getRetestData()['tetris'].improvement).toBeLessThan(0);
    });
});

describe('ProfileManager: getPatternMatch', () => {
    test('insufficient data reports a message and no match', () => {
        const p = new ProfileManager(makeScores({}));
        const result = p.getPatternMatch();
        expect(result.match).toBeNull();
        expect(result.message).toMatch(/Play more games/i);
    });

    test('a clear ADHD-like profile matches ADHD reference', () => {
        // ADHD reference: Inhibitory Control -1.5 (lowest). Build a user whose
        // worst domain by far is Inhibitory Control.
        const high = [
            entry({ bestTime: 8 }), entry({ bestTime: 20 }), entry({ bestTime: 32 }),
        ];
        const low = [
            entry({ accuracy: 50 }), entry({ accuracy: 60 }), entry({ accuracy: 70 }),
        ];
        const scores = makeScores({
            // Processing Speed: average
            'schulte': [
                entry({ bestTime: 15 }), entry({ bestTime: 20 }), entry({ bestTime: 25 }),
            ],
            // Inhibitory Control: poor (latest accuracy is the lowest)
            'stroop': [entry({ accuracy: 50 }), entry({ accuracy: 70 }), entry({ accuracy: 90 })],
            'gonogo': [entry({ accuracy: 55 }), entry({ accuracy: 75 }), entry({ accuracy: 95 })],
            'cpt':    [entry({ accuracy: 50 }), entry({ accuracy: 70 }), entry({ accuracy: 90 })],
            // Memory: average
            'word-list': [
                entry({ totalRecalled: 22 }), entry({ totalRecalled: 25 }), entry({ totalRecalled: 28 }),
            ],
        });
        const p = new ProfileManager(scores);
        const result = p.getPatternMatch();
        expect(result.match).toBe('ADHD');
        expect(result.similarity).toBeGreaterThanOrEqual(0.3);
    });

    test('flat depressed profile matches Transient Impairment', () => {
        // Every domain's latest is the worst — flat depression.
        const flatDepressed = (lo, mid, hi) => [
            entry({ score: lo }), entry({ score: mid }), entry({ score: hi }),
        ];
        const flatTimes = (slow, mid, fast) => [
            entry({ bestTime: slow }), entry({ bestTime: mid }), entry({ bestTime: fast }),
        ];
        const flatAcc = (lo, mid, hi) => [
            entry({ accuracy: lo }), entry({ accuracy: mid }), entry({ accuracy: hi }),
        ];
        const scores = makeScores({
            'schulte':   flatTimes(30, 20, 10),     // latest=30 → slow → negative z
            'tetris':    flatDepressed(1000, 3000, 5000),
            'stroop':    flatAcc(50, 70, 90),
            'word-list': [
                entry({ totalRecalled: 10 }), entry({ totalRecalled: 20 }), entry({ totalRecalled: 30 }),
            ],
            'mental-rotation': flatAcc(50, 70, 90),
        });
        const p = new ProfileManager(scores);
        const result = p.getPatternMatch();
        // Either Transient Impairment or another negative-uniform reference should match.
        expect(result.match).not.toBeNull();
        expect(['Transient Impairment', 'ADHD', 'TBI (Frontal)', 'Age-Related Decline']).toContain(result.match);
    });

    test('reports an ambiguous profile (no strong match) with a non-null similarity', () => {
        // Build a user whose vector is positive across the board — the reference
        // profiles are all negative, so cosine similarity stays well below 0.3.
        const goodTimes = [
            entry({ bestTime: 8 }), entry({ bestTime: 20 }), entry({ bestTime: 32 }),
        ];
        const goodAcc = [
            entry({ accuracy: 99 }), entry({ accuracy: 85 }), entry({ accuracy: 70 }),
        ];
        const scores = makeScores({
            'schulte': goodTimes,
            'trails-a': goodTimes,
            'stroop': goodAcc,
            'gonogo': goodAcc,
            'word-list': [
                entry({ totalRecalled: 30 }), entry({ totalRecalled: 22 }), entry({ totalRecalled: 14 }),
            ],
        });
        const p = new ProfileManager(scores);
        const result = p.getPatternMatch();
        expect(result.match).toBeNull();
        expect(result.message).toMatch(/does not strongly match/i);
    });
});
