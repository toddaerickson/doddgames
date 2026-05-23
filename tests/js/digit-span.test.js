import { describe, test, expect, beforeEach, vi } from 'vitest';
import { DigitSpanGame } from '../../js/games/digit-span.js';

function makeApp() {
    return {
        gamePaused: false,
        currentGame: 'digit-span',
        stopTimer: vi.fn(),
        audio: {
            playCorrect: vi.fn(),
            playWrong: vi.fn(),
            playBeep: vi.fn(),
            playLock: vi.fn(),
            haptic: vi.fn(),
        },
    };
}

function seedDOM() {
    document.body.innerHTML = `
        <div id="digit-span-display"></div>
        <div id="digit-span-input"></div>
        <div id="digit-span-phase"></div>
        <div id="digit-span-stat"></div>
        <div id="digit-span-trial"></div>
        <div id="digit-span-correct"></div>
        <div id="digit-span-feedback" class="digit-span-feedback"></div>
        <div id="digit-span-numpad">
            <button class="digit-btn" data-digit="1"></button>
            <button class="digit-btn" data-digit="2"></button>
        </div>
        <button id="digit-span-submit"></button>
        <button id="digit-span-backspace"></button>
        <div id="digit-span-instruction"></div>
    `;
}

// Wire up the internal DOM refs the way init() does, but without starting the loop.
function bootstrap(g) {
    g._digitDisplay = document.getElementById('digit-span-display');
    g._inputDisplay = document.getElementById('digit-span-input');
    g._phaseLabel = document.getElementById('digit-span-phase');
    g._spanStat = document.getElementById('digit-span-stat');
    g._trialStat = document.getElementById('digit-span-trial');
    g._correctStat = document.getElementById('digit-span-correct');
    g._feedback = document.getElementById('digit-span-feedback');
    g._numpad = document.getElementById('digit-span-numpad');
    g._submitBtn = document.getElementById('digit-span-submit');
    g._backspaceBtn = document.getElementById('digit-span-backspace');
    g._instructionEl = document.getElementById('digit-span-instruction');
}

describe('DigitSpanGame: _generateSequence', () => {
    let g;
    beforeEach(() => {
        seedDOM();
        g = new DigitSpanGame(makeApp());
    });

    test('returns a sequence of the requested length', () => {
        for (const len of [2, 3, 5, 8]) {
            expect(g._generateSequence(len).length).toBe(len);
        }
    });

    test('digits are within 1..9', () => {
        const seq = g._generateSequence(20);
        for (const d of seq) {
            expect(d).toBeGreaterThanOrEqual(1);
            expect(d).toBeLessThanOrEqual(9);
        }
    });

    test('no two consecutive digits are equal', () => {
        for (let trial = 0; trial < 50; trial++) {
            const seq = g._generateSequence(9);
            for (let i = 1; i < seq.length; i++) {
                expect(seq[i]).not.toBe(seq[i - 1]);
            }
        }
    });
});

describe('DigitSpanGame: _addDigit / _removeDigit', () => {
    let g;
    beforeEach(() => {
        seedDOM();
        g = new DigitSpanGame(makeApp());
        bootstrap(g);
        g.phase = 'forward';
        g.currentSpan = 3;
        g.presenting = false;
        g.playerInput = [];
    });

    test('addDigit appends to playerInput', () => {
        g._addDigit(5);
        g._addDigit(2);
        expect(g.playerInput).toEqual([5, 2]);
    });

    test('addDigit ignored while presenting', () => {
        g.presenting = true;
        g._addDigit(1);
        expect(g.playerInput).toEqual([]);
    });

    test('addDigit ignored in idle/done phase', () => {
        g.phase = 'idle';
        g._addDigit(1);
        expect(g.playerInput).toEqual([]);
        g.phase = 'done';
        g._addDigit(1);
        expect(g.playerInput).toEqual([]);
    });

    test('addDigit capped at currentSpan length', () => {
        g.currentSpan = 2;
        g._addDigit(1); g._addDigit(2); g._addDigit(3);
        expect(g.playerInput).toEqual([1, 2]);
    });

    test('removeDigit pops the last entry; no-op when empty', () => {
        g._addDigit(7);
        g._removeDigit();
        expect(g.playerInput).toEqual([]);
        g._removeDigit(); // shouldn't throw or go negative
        expect(g.playerInput).toEqual([]);
    });
});

describe('DigitSpanGame: _submitResponse staircase logic', () => {
    let g;
    beforeEach(() => {
        seedDOM();
        g = new DigitSpanGame(makeApp());
        bootstrap(g);
        g.phase = 'forward';
        g.currentSpan = 3;
        g.sequence = [4, 1, 7];
        g.presenting = false;
        g.trialInSpan = 0;
        g.failuresAtSpan = 0;
        vi.spyOn(globalThis, 'setTimeout').mockImplementation(() => 0);
    });

    test('correct forward response increments forwardSpan and totalCorrect', () => {
        g.playerInput = [4, 1, 7];
        g._submitResponse();
        expect(g.totalCorrect).toBe(1);
        expect(g.totalTrials).toBe(1);
        expect(g.forwardSpan).toBe(3);
    });

    test('reverse-phase response is checked against reversed sequence', () => {
        g.phase = 'reverse';
        g.sequence = [2, 9, 4];
        g.playerInput = [4, 9, 2];
        g._submitResponse();
        expect(g.totalCorrect).toBe(1);
        expect(g.reverseSpan).toBe(3);
        expect(g.forwardSpan).toBe(0);
    });

    test('wrong response increments failuresAtSpan, not totalCorrect', () => {
        g.playerInput = [1, 4, 7]; // wrong order
        g._submitResponse();
        expect(g.totalCorrect).toBe(0);
        expect(g.totalTrials).toBe(1);
        expect(g.failuresAtSpan).toBe(1);
        expect(g.forwardSpan).toBe(0);
    });

    test('short response (length mismatch) is wrong', () => {
        g.playerInput = [4, 1]; // missing last digit
        g._submitResponse();
        expect(g.totalCorrect).toBe(0);
        expect(g.failuresAtSpan).toBe(1);
    });

    test('empty playerInput is a no-op (no trial counted)', () => {
        g.playerInput = [];
        g._submitResponse();
        expect(g.totalTrials).toBe(0);
        expect(g.failuresAtSpan).toBe(0);
    });

    test('after 1 correct + 1 wrong (2 trials, 1 failure) → advance span', () => {
        g.playerInput = [4, 1, 7];
        g._submitResponse(); // correct, trialInSpan=1
        expect(g.trialInSpan).toBe(1);
        expect(g.currentSpan).toBe(3);
        // Second trial wrong: but wait — _submitResponse triggers the setTimeout
        // which moves to the next trial / advances span. We stub setTimeout to
        // be a no-op, so the staircase branch must be exercised manually by
        // setting state and calling again with the original sequence still in
        // place.
        g.playerInput = [1, 1, 1]; // wrong
        g._submitResponse();
        // Now trialInSpan should be 2; failuresAtSpan=1 (< 2) → advance branch
        // but advance happens in the setTimeout callback (stubbed). Verify the
        // immediate state increments correctly.
        expect(g.trialInSpan).toBe(2);
        expect(g.failuresAtSpan).toBe(1);
    });
});

describe('DigitSpanGame: getResults', () => {
    let g;
    beforeEach(() => {
        seedDOM();
        g = new DigitSpanGame(makeApp());
    });

    test('returns null when no trials attempted', () => {
        expect(g.getResults()).toBeNull();
    });

    test('maxSpan = max(forward, reverse)', () => {
        g.totalTrials = 8;
        g.totalCorrect = 6;
        g.forwardSpan = 6;
        g.reverseSpan = 4;
        const { data } = g.getResults();
        expect(data.maxSpan).toBe(6);
        expect(data.forwardSpan).toBe(6);
        expect(data.reverseSpan).toBe(4);
    });

    test('reverseSpan higher than forwardSpan still rolls up to maxSpan', () => {
        g.totalTrials = 4;
        g.totalCorrect = 3;
        g.forwardSpan = 3;
        g.reverseSpan = 5;
        const { data } = g.getResults();
        expect(data.maxSpan).toBe(5);
    });

    test('displayText shows both forward and reverse spans', () => {
        g.totalTrials = 4; g.totalCorrect = 4;
        g.forwardSpan = 5; g.reverseSpan = 3;
        const { displayText } = g.getResults();
        expect(displayText).toMatch(/Fwd: 5/);
        expect(displayText).toMatch(/Rev: 3/);
    });
});
