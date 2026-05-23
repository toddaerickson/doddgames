import { describe, test, expect, beforeEach, vi } from 'vitest';
import { StroopGame } from '../../js/games/stroop.js';

function makeApp() {
    return {
        gamePaused: false,
        currentGame: 'stroop',
        audio: {
            playCorrect: vi.fn(),
            playWrong: vi.fn(),
            playBeep: vi.fn(),
            haptic: vi.fn(),
        },
    };
}

function seedDOM() {
    document.body.innerHTML = `
        <div id="stroop-difficulty">
            <button class="diff-btn" data-level="1"></button>
            <button class="diff-btn" data-level="2"></button>
            <button class="diff-btn" data-level="3"></button>
        </div>
        <div id="stroop-diff-label"></div>
        <div id="cb-toggle"></div>
        <div id="stroop-word"></div>
        <div id="stroop-buttons"></div>
        <div id="stroop-correct"></div>
        <div id="stroop-wrong"></div>
        <div id="stroop-streak"></div>
        <div id="stroop-accuracy"></div>
    `;
}

describe('StroopGame: _meanRT', () => {
    let g;
    beforeEach(() => {
        seedDOM();
        g = new StroopGame(makeApp());
    });

    test('empty array returns 0', () => {
        expect(g._meanRT([])).toBe(0);
    });

    test('rounds the arithmetic mean', () => {
        expect(g._meanRT([100, 200, 300])).toBe(200);
    });

    test('rounds non-integer means', () => {
        // (100 + 201) / 2 = 150.5 → 151 (Math.round, ties away from zero)
        expect(g._meanRT([100, 201])).toBe(151);
    });
});

describe('StroopGame: response scoring', () => {
    let g;
    beforeEach(() => {
        seedDOM();
        g = new StroopGame(makeApp());
        // Stub feedback delay so it doesn't fire a real follow-up trial
        vi.spyOn(globalThis, 'setTimeout').mockImplementation(() => 0);
        // Build buttons + seed a trial state
        g._buildButtons();
        g.currentAnswer = 'Red';
        g.isCongruent = false;
        g.trialStartTime = performance.now() - 400;
        g.locked = false;
    });

    test('correct incongruent response increments correct, streak, and incongruent RT', () => {
        const btn = document.querySelector('.stroop-btn');
        g._handleAnswer('Red', btn);
        expect(g.correctCount).toBe(1);
        expect(g.wrongCount).toBe(0);
        expect(g.streak).toBe(1);
        expect(g.bestStreak).toBe(1);
        expect(g.incongruentRTs.length).toBe(1);
        expect(g.congruentRTs.length).toBe(0);
        expect(g.reactionTimes.length).toBe(1);
    });

    test('wrong response increments wrong, resets streak, still records RT', () => {
        g.streak = 5;
        g.bestStreak = 5;
        const btn = document.querySelector('.stroop-btn');
        g._handleAnswer('Blue', btn);
        expect(g.correctCount).toBe(0);
        expect(g.wrongCount).toBe(1);
        expect(g.streak).toBe(0);
        expect(g.bestStreak).toBe(5);
        expect(g.reactionTimes.length).toBe(1);
    });

    test('congruent trial routes RT to congruentRTs', () => {
        g.isCongruent = true;
        const btn = document.querySelector('.stroop-btn');
        g._handleAnswer('Red', btn);
        expect(g.congruentRTs.length).toBe(1);
        expect(g.incongruentRTs.length).toBe(0);
    });

    test('double-press latched by locked flag (counts once)', () => {
        const btn = document.querySelector('.stroop-btn');
        g._handleAnswer('Red', btn);
        g._handleAnswer('Red', btn);
        expect(g.correctCount).toBe(1);
        expect(g.reactionTimes.length).toBe(1);
    });
});

describe('StroopGame: getResults', () => {
    let g;
    beforeEach(() => {
        seedDOM();
        g = new StroopGame(makeApp());
    });

    test('zero trials yields 0 accuracy and 0 interference', () => {
        const { data } = g.getResults();
        expect(data.accuracy).toBe(0);
        expect(data.interferenceScore).toBe(0);
        expect(data.avgRT).toBe(0);
    });

    test('all-correct session yields 100% accuracy', () => {
        g.correctCount = 10;
        g.wrongCount = 0;
        g.bestStreak = 10;
        const { data } = g.getResults();
        expect(data.accuracy).toBe(100);
        expect(data.bestStreak).toBe(10);
    });

    test('interference score = incongruentRT − congruentRT when both populated', () => {
        g.correctCount = 4;
        g.congruentRTs = [400, 500];
        g.incongruentRTs = [700, 800];
        g.reactionTimes = [400, 500, 700, 800];
        const { data } = g.getResults();
        expect(data.congruentRT).toBe(450);
        expect(data.incongruentRT).toBe(750);
        expect(data.interferenceScore).toBe(300);
    });

    test('interference score is 0 if either condition has no trials', () => {
        g.correctCount = 2;
        g.congruentRTs = [];
        g.incongruentRTs = [600, 700];
        g.reactionTimes = [600, 700];
        const { data } = g.getResults();
        expect(data.interferenceScore).toBe(0);
    });

    test('displayText includes accuracy and difficulty label', () => {
        g.correctCount = 7;
        g.wrongCount = 3;
        g.bestStreak = 4;
        g.difficulty = 1;
        const { displayText } = g.getResults();
        expect(displayText).toMatch(/70%/);
        expect(displayText).toMatch(/Easy/);
        expect(displayText).toMatch(/7 correct/);
    });
});

describe('StroopGame: _nextRound conflict generation', () => {
    let g;
    beforeEach(() => {
        seedDOM();
        g = new StroopGame(makeApp());
        g._buildButtons();
    });

    test('isCongruent set true when word index == ink index (Math.random pinned)', () => {
        // First call to Math.random picks wordIdx; second decides congruent vs not
        // (< 0.8 → force incongruent); on the congruent branch (>= 0.8) we let the
        // initial inkIdx through.
        const seq = [0, 0, 0.9, 0]; // wordIdx=0, inkIdx=0 (initial), 0.9 -> congruent path
        let i = 0;
        vi.spyOn(Math, 'random').mockImplementation(() => seq[i++ % seq.length]);
        g._nextRound();
        expect(g.isCongruent).toBe(true);
        expect(g.currentAnswer).toBe(g._getColors()[0].name);
        Math.random.mockRestore();
    });

    test('isCongruent set false when forced into incongruent branch', () => {
        // wordIdx=0, inkIdx=0 initially, 0.5 (< 0.8) forces incongruent path,
        // re-rolls until inkIdx != 0. Next sample 1 yields inkIdx=1.
        // Math.floor(1 * N) wraps to 0; use a fraction that resolves to index 1.
        const palette = new StroopGame(makeApp())._getColors();
        const incongruentSample = 1 / palette.length; // index 1
        const seq = [0, 0, 0.5, incongruentSample];
        let i = 0;
        vi.spyOn(Math, 'random').mockImplementation(() => seq[i++ % seq.length]);
        g._nextRound();
        expect(g.isCongruent).toBe(false);
        Math.random.mockRestore();
    });
});

describe('StroopGame: pause guard', () => {
    test('_nextRound re-queues when paused (no word change)', () => {
        seedDOM();
        const g = new StroopGame(makeApp());
        g._buildButtons();
        g.app.gamePaused = true;
        const stub = vi.spyOn(globalThis, 'setTimeout').mockImplementation(() => 0);
        const before = document.getElementById('stroop-word').textContent;
        g._nextRound();
        expect(document.getElementById('stroop-word').textContent).toBe(before);
        expect(stub).toHaveBeenCalled();
        stub.mockRestore();
    });
});
