import { describe, test, expect, beforeEach, vi } from 'vitest';
import { CorsiGame } from '../../js/games/corsi.js';

function makeApp() {
    return {
        gamePaused: false,
        currentGame: 'corsi',
        audio: {
            playCorrect: vi.fn(),
            playWrong: vi.fn(),
            playBeep: vi.fn(),
        },
    };
}

function seedDOM() {
    document.body.innerHTML = `
        <div id="corsi-span"></div>
        <div id="corsi-max-span"></div>
        <div id="corsi-trial"></div>
        <div id="corsi-correct"></div>
        <p id="corsi-instruction"></p>
        <div id="corsi-board"></div>
    `;
}

describe('CorsiGame: sequence generation', () => {
    let g;
    beforeEach(() => {
        seedDOM();
        g = new CorsiGame(makeApp());
    });

    test('sequence length equals current span', () => {
        for (const span of [2, 4, 6, 9]) {
            g.span = span;
            const seq = g._generateSequence();
            expect(seq.length).toBe(span);
        }
    });

    test('sequence contains only valid block indices (0-8)', () => {
        g.span = 9;
        const seq = g._generateSequence();
        for (const idx of seq) {
            expect(idx).toBeGreaterThanOrEqual(0);
            expect(idx).toBeLessThan(9);
        }
    });

    test('sequence has no repeated indices', () => {
        g.span = 9;
        const seq = g._generateSequence();
        expect(new Set(seq).size).toBe(seq.length);
    });

    test('span 2 sequence has exactly 2 distinct indices', () => {
        g.span = 2;
        for (let i = 0; i < 20; i++) {
            const seq = g._generateSequence();
            expect(seq.length).toBe(2);
            expect(new Set(seq).size).toBe(2);
        }
    });
});

describe('CorsiGame: trial evaluation', () => {
    let g;
    beforeEach(() => {
        seedDOM();
        g = new CorsiGame(makeApp());
        g.span = 3;
        g.sequence = [4, 1, 7];
        g.totalTrials = 0;
        g.totalCorrect = 0;
        g.trialsAtSpan = 0;
        g.correctAtSpan = 0;
        g.maxSpan = 0;
        // Stub the post-eval timeout so it doesn't fire real follow-up work.
        vi.spyOn(globalThis, 'setTimeout').mockImplementation(() => 0);
    });

    test('exact-match tap sequence scores correct and updates maxSpan', () => {
        g.tapped = [4, 1, 7];
        g._evaluate();
        expect(g.totalCorrect).toBe(1);
        expect(g.totalTrials).toBe(1);
        expect(g.correctAtSpan).toBe(1);
        expect(g.maxSpan).toBe(3);
    });

    test('out-of-order tap counts as wrong', () => {
        g.tapped = [1, 4, 7];
        g._evaluate();
        expect(g.totalCorrect).toBe(0);
        expect(g.totalTrials).toBe(1);
        expect(g.maxSpan).toBe(0);
    });

    test('partial match counts as wrong', () => {
        g.tapped = [4, 1, 2];
        g._evaluate();
        expect(g.totalCorrect).toBe(0);
        expect(g.totalTrials).toBe(1);
    });

    test('maxSpan never decreases on a wrong trial', () => {
        g.maxSpan = 5;
        g.tapped = [1, 4, 7];
        g._evaluate();
        expect(g.maxSpan).toBe(5);
    });
});

describe('CorsiGame: staircase logic', () => {
    let g;
    beforeEach(() => {
        seedDOM();
        g = new CorsiGame(makeApp());
        g.span = 3;
        g.maxSpan = 0;
        vi.spyOn(globalThis, 'setTimeout').mockImplementation(() => 0);
    });

    function fakeTrial(g, correct) {
        g.totalTrials++;
        g.trialsAtSpan++;
        if (correct) {
            g.totalCorrect++;
            g.correctAtSpan++;
            g.maxSpan = Math.max(g.maxSpan, g.span);
        }
    }

    test('advances span after passing at least one of two trials', () => {
        fakeTrial(g, true);
        fakeTrial(g, false);
        g._nextTrial();
        expect(g.span).toBe(4);
        expect(g.trialsAtSpan).toBe(0);
        expect(g.maxSpan).toBe(3);
    });

    test('advances span after passing both trials', () => {
        fakeTrial(g, true);
        fakeTrial(g, true);
        g._nextTrial();
        expect(g.span).toBe(4);
        expect(g.maxSpan).toBe(3);
    });

    test('restarts at span 2 after failing both trials', () => {
        g.maxSpan = 4;
        fakeTrial(g, false);
        fakeTrial(g, false);
        g._nextTrial();
        expect(g.span).toBe(2);
        expect(g.trialsAtSpan).toBe(0);
        expect(g.maxSpan).toBe(4); // preserved across restart
    });

    test('first trial of a span does not trigger staircase decision', () => {
        fakeTrial(g, true);
        g._nextTrial();
        expect(g.span).toBe(3);
        expect(g.trialsAtSpan).toBe(1);
    });

    test('span is capped at 9', () => {
        g.span = 9;
        fakeTrial(g, true);
        fakeTrial(g, true);
        g._nextTrial();
        expect(g.span).toBe(9);
    });
});

describe('CorsiGame: tap handling', () => {
    let g;
    beforeEach(() => {
        seedDOM();
        g = new CorsiGame(makeApp());
        g.span = 3;
        g.sequence = [2, 5, 8];
        g.tapped = [];
        g.phase = 'recall';
        // Real DOM block element so currentTarget works.
        const block = document.createElement('div');
        block.className = 'corsi-block';
        block.dataset.idx = '2';
        document.getElementById('corsi-board').appendChild(block);
    });

    test('tap during recall records the index', () => {
        const e = { currentTarget: document.querySelector('.corsi-block') };
        g._onCellClick(e);
        expect(g.tapped).toEqual([2]);
    });

    test('tap outside recall phase is ignored', () => {
        g.phase = 'showing';
        const e = { currentTarget: document.querySelector('.corsi-block') };
        g._onCellClick(e);
        expect(g.tapped).toEqual([]);
    });

    test('duplicate tap on same block is ignored', () => {
        const e = { currentTarget: document.querySelector('.corsi-block') };
        g._onCellClick(e);
        g._onCellClick(e);
        expect(g.tapped).toEqual([2]);
    });

    test('tap while paused is ignored', () => {
        g.app.gamePaused = true;
        const e = { currentTarget: document.querySelector('.corsi-block') };
        g._onCellClick(e);
        expect(g.tapped).toEqual([]);
    });
});

describe('CorsiGame: getResults', () => {
    let g;
    beforeEach(() => {
        seedDOM();
        g = new CorsiGame(makeApp());
    });

    test('zero trials yields 0 accuracy', () => {
        const { data } = g.getResults();
        expect(data.accuracy).toBe(0);
        expect(data.maxSpan).toBe(0);
        expect(data.totalTrials).toBe(0);
    });

    test('half correct yields 50% accuracy', () => {
        g.totalTrials = 10;
        g.totalCorrect = 5;
        g.maxSpan = 4;
        const { data } = g.getResults();
        expect(data.accuracy).toBe(50);
        expect(data.maxSpan).toBe(4);
    });

    test('returns displayText including maxSpan and accuracy', () => {
        g.totalTrials = 8;
        g.totalCorrect = 6;
        g.maxSpan = 5;
        const { displayText } = g.getResults();
        expect(displayText).toMatch(/Span 5/);
        expect(displayText).toMatch(/6\/8/);
        expect(displayText).toMatch(/75%/);
    });
});
