import { describe, test, expect, beforeEach } from 'vitest';
import { ScoreManager } from '../../js/scores.js';

function entry(game, data, date = '2025-01-01T12:00:00') {
    return { game, data, displayText: '', date };
}

function load(sm, entries) {
    sm._history = entries;
    sm._loaded = true;
}

describe('ScoreManager: getHistory / getGameHistory', () => {
    let sm;
    beforeEach(() => { sm = new ScoreManager(); });

    test('empty history returns []', () => {
        expect(sm.getHistory()).toEqual([]);
        expect(sm.getGameHistory('schulte')).toEqual([]);
    });

    test('filters to a single game', () => {
        load(sm, [
            entry('schulte', { bestTime: 12.5 }),
            entry('tetris', { score: 4000 }),
            entry('schulte', { bestTime: 10.2 }),
        ]);
        expect(sm.getGameHistory('schulte').length).toBe(2);
        expect(sm.getGameHistory('tetris').length).toBe(1);
        expect(sm.getGameHistory('nback').length).toBe(0);
    });
});

describe('ScoreManager: getBest per game key', () => {
    let sm;
    beforeEach(() => { sm = new ScoreManager(); });

    test('schulte returns the minimum bestTime', () => {
        load(sm, [
            entry('schulte', { bestTime: 14.5 }),
            entry('schulte', { bestTime: 11.2 }),
            entry('schulte', { bestTime: 12.8 }),
        ]);
        expect(sm.getBest('schulte')).toBe(11.2);
    });

    test('schulte filters out sentinel 999 (never-completed) times', () => {
        load(sm, [
            entry('schulte', { bestTime: 999 }),
            entry('schulte', { bestTime: 18.3 }),
        ]);
        expect(sm.getBest('schulte')).toBe(18.3);
    });

    test('schulte returns null when only sentinel entries exist', () => {
        load(sm, [entry('schulte', { bestTime: 999 })]);
        expect(sm.getBest('schulte')).toBeNull();
    });

    test('trails-a / trails-b take the min like schulte', () => {
        load(sm, [
            entry('trails-a', { bestTime: 20 }),
            entry('trails-a', { bestTime: 18 }),
            entry('trails-b', { bestTime: 40 }),
            entry('trails-b', { bestTime: 35 }),
        ]);
        expect(sm.getBest('trails-a')).toBe(18);
        expect(sm.getBest('trails-b')).toBe(35);
    });

    test('tetris returns max score', () => {
        load(sm, [
            entry('tetris', { score: 1200 }),
            entry('tetris', { score: 5400 }),
            entry('tetris', { score: 3100 }),
        ]);
        expect(sm.getBest('tetris')).toBe(5400);
    });

    test('accuracy-based games take the max accuracy', () => {
        load(sm, [
            entry('stroop', { accuracy: 88 }),
            entry('stroop', { accuracy: 94 }),
            entry('gonogo', { accuracy: 70 }),
            entry('gonogo', { accuracy: 82 }),
            entry('cpt', { accuracy: 91 }),
            entry('mental-rotation', { accuracy: 73 }),
            entry('mental-rotation', { accuracy: 86 }),
        ]);
        expect(sm.getBest('stroop')).toBe(94);
        expect(sm.getBest('gonogo')).toBe(82);
        expect(sm.getBest('cpt')).toBe(91);
        expect(sm.getBest('mental-rotation')).toBe(86);
    });

    test('span and level games take the max', () => {
        load(sm, [
            entry('digit-span', { maxSpan: 5 }),
            entry('digit-span', { maxSpan: 7 }),
            entry('corsi', { maxSpan: 4 }),
            entry('corsi', { maxSpan: 6 }),
            entry('nback', { maxLevel: 2 }),
            entry('nback', { maxLevel: 4 }),
        ]);
        expect(sm.getBest('digit-span')).toBe(7);
        expect(sm.getBest('corsi')).toBe(6);
        expect(sm.getBest('nback')).toBe(4);
    });

    test('count-based games take the max', () => {
        load(sm, [
            entry('card-sort', { categoriesCompleted: 3 }),
            entry('card-sort', { categoriesCompleted: 5 }),
            entry('tower', { puzzlesSolved: 4 }),
            entry('tower', { puzzlesSolved: 7 }),
            entry('symbol-digit', { bestRoundScore: 42 }),
            entry('symbol-digit', { bestRoundScore: 51 }),
            entry('word-list', { totalRecalled: 22 }),
            entry('word-list', { totalRecalled: 30 }),
        ]);
        expect(sm.getBest('card-sort')).toBe(5);
        expect(sm.getBest('tower')).toBe(7);
        expect(sm.getBest('symbol-digit')).toBe(51);
        expect(sm.getBest('word-list')).toBe(30);
    });

    test('empty history for a game returns null', () => {
        load(sm, [entry('schulte', { bestTime: 10 })]);
        expect(sm.getBest('tetris')).toBeNull();
    });

    test('unknown game key returns null', () => {
        load(sm, [entry('unknown-game', { score: 100 })]);
        expect(sm.getBest('unknown-game')).toBeNull();
    });
});

describe('ScoreManager: _extractMetric per game key', () => {
    const sm = new ScoreManager();

    test('returns null for missing data', () => {
        expect(sm._extractMetric('schulte', {})).toBeNull();
    });

    test('time games map bestTime', () => {
        expect(sm._extractMetric('schulte', { data: { bestTime: 12.3 } })).toBe(12.3);
        expect(sm._extractMetric('trails-a', { data: { bestTime: 18.5 } })).toBe(18.5);
        expect(sm._extractMetric('trails-b', { data: { bestTime: 36.7 } })).toBe(36.7);
    });

    test('time games drop sentinel 999', () => {
        expect(sm._extractMetric('schulte', { data: { bestTime: 999 } })).toBeNull();
    });

    test('accuracy games map accuracy; tetris maps score', () => {
        expect(sm._extractMetric('stroop', { data: { accuracy: 85 } })).toBe(85);
        expect(sm._extractMetric('gonogo', { data: { accuracy: 76 } })).toBe(76);
        expect(sm._extractMetric('cpt', { data: { accuracy: 91 } })).toBe(91);
        expect(sm._extractMetric('mental-rotation', { data: { accuracy: 68 } })).toBe(68);
        expect(sm._extractMetric('tetris', { data: { score: 5000 } })).toBe(5000);
    });

    test('memory and visuospatial spans map to their canonical fields', () => {
        expect(sm._extractMetric('digit-span', { data: { maxSpan: 6 } })).toBe(6);
        expect(sm._extractMetric('corsi', { data: { maxSpan: 5 } })).toBe(5);
        expect(sm._extractMetric('nback', { data: { maxLevel: 3 } })).toBe(3);
    });

    test('unknown game returns null', () => {
        expect(sm._extractMetric('mystery', { data: { whatever: 1 } })).toBeNull();
    });
});

describe('ScoreManager: getRollingAverage', () => {
    let sm;
    beforeEach(() => { sm = new ScoreManager(); });

    test('returns null for no entries', () => {
        expect(sm.getRollingAverage('tetris', 5)).toBeNull();
    });

    test('averages last N entries (most recent first ordering)', () => {
        // _history is iterated as-is; first item is "most recent" in the UI.
        load(sm, [
            entry('tetris', { score: 100 }),
            entry('tetris', { score: 200 }),
            entry('tetris', { score: 300 }),
            entry('tetris', { score: 400 }),
        ]);
        expect(sm.getRollingAverage('tetris', 2)).toBe(150);     // (100+200)/2
        expect(sm.getRollingAverage('tetris', 4)).toBe(250);     // (100+200+300+400)/4
    });

    test('skips entries whose metric is null (sentinel times)', () => {
        load(sm, [
            entry('schulte', { bestTime: 12 }),
            entry('schulte', { bestTime: 999 }),  // dropped
            entry('schulte', { bestTime: 8 }),
        ]);
        expect(sm.getRollingAverage('schulte', 3)).toBe(10);     // (12+8)/2
    });

    test('returns null when all entries have null metric', () => {
        load(sm, [entry('schulte', { bestTime: 999 })]);
        expect(sm.getRollingAverage('schulte', 5)).toBeNull();
    });
});

describe('ScoreManager: getSparklineData', () => {
    let sm;
    beforeEach(() => { sm = new ScoreManager(); });

    test('returns reversed (oldest-to-newest) array of metric values', () => {
        load(sm, [
            entry('tetris', { score: 400 }),     // most recent
            entry('tetris', { score: 300 }),
            entry('tetris', { score: 200 }),
            entry('tetris', { score: 100 }),     // oldest
        ]);
        expect(sm.getSparklineData('tetris', 4)).toEqual([100, 200, 300, 400]);
    });

    test('respects the n window', () => {
        load(sm, [
            entry('tetris', { score: 5 }),
            entry('tetris', { score: 4 }),
            entry('tetris', { score: 3 }),
            entry('tetris', { score: 2 }),
            entry('tetris', { score: 1 }),
        ]);
        expect(sm.getSparklineData('tetris', 2)).toEqual([4, 5]);
    });

    test('null metrics become 0 in the sparkline', () => {
        load(sm, [
            entry('schulte', { bestTime: 10 }),
            entry('schulte', { bestTime: 999 }),
        ]);
        expect(sm.getSparklineData('schulte', 2)).toEqual([0, 10]);
    });
});

describe('ScoreManager: getDayStreak', () => {
    let sm;
    beforeEach(() => { sm = new ScoreManager(); });

    test('zero entries returns 0', () => {
        expect(sm.getDayStreak()).toBe(0);
    });

    test('one entry today counts as a streak of 1', () => {
        const today = new Date().toISOString();
        load(sm, [entry('tetris', { score: 1 }, today)]);
        expect(sm.getDayStreak()).toBe(1);
    });

    test('two consecutive days counts as 2', () => {
        const today = new Date();
        const yesterday = new Date(today.getTime() - 86400000);
        load(sm, [
            entry('tetris', { score: 1 }, today.toISOString()),
            entry('tetris', { score: 1 }, yesterday.toISOString()),
        ]);
        expect(sm.getDayStreak()).toBe(2);
    });

    test('gap breaks the streak — only the most recent run counts', () => {
        const today = new Date();
        const yesterday = new Date(today.getTime() - 86400000);
        const twoWeeksAgo = new Date(today.getTime() - 14 * 86400000);
        load(sm, [
            entry('tetris', { score: 1 }, today.toISOString()),
            entry('tetris', { score: 1 }, yesterday.toISOString()),
            entry('tetris', { score: 1 }, twoWeeksAgo.toISOString()),
        ]);
        expect(sm.getDayStreak()).toBe(2);
    });
});
