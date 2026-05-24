import { describe, test, expect, beforeEach, vi } from 'vitest';
import { SymbolDigitGame } from '../../js/games/symbol-digit.js';

function makeApp() {
    return {
        gamePaused: false,
        currentGame: 'symbol-digit',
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
        <div id="sdmt-key"></div>
        <div id="sdmt-digits"></div>
        <div id="sdmt-stimulus"></div>
        <div id="sdmt-correct"></div>
        <div id="sdmt-errors"></div>
        <div id="sdmt-round"></div>
        <div id="sdmt-best"></div>
        <div id="sdmt-round-timer"></div>
    `;
}

describe('SymbolDigitGame: symbol-digit mapping', () => {
    let g;
    beforeEach(() => {
        seedDOM();
        g = new SymbolDigitGame(makeApp());
    });

    test('_shuffleMapping assigns each of the 9 symbols a unique digit 1-9', () => {
        g._shuffleMapping();
        const digits = Object.values(g.DIGIT_MAP);
        expect(digits.length).toBe(9);
        expect(new Set(digits).size).toBe(9);
        for (const d of digits) {
            expect(d).toBeGreaterThanOrEqual(1);
            expect(d).toBeLessThanOrEqual(9);
        }
    });

    test('all 9 symbols are present as keys in the mapping', () => {
        g._shuffleMapping();
        for (const sym of g.SYMBOLS) {
            expect(g.DIGIT_MAP).toHaveProperty(sym);
        }
    });

    test('mapping changes across multiple shuffles (probabilistic)', () => {
        const snapshots = new Set();
        for (let i = 0; i < 30; i++) {
            g._shuffleMapping();
            snapshots.add(g.SYMBOLS.map(s => g.DIGIT_MAP[s]).join(','));
        }
        // With 9! = 362880 permutations, 30 shuffles essentially never collide on a single value
        expect(snapshots.size).toBeGreaterThan(1);
    });
});

describe('SymbolDigitGame: _checkAnswer scoring', () => {
    let g;
    beforeEach(() => {
        seedDOM();
        g = new SymbolDigitGame(makeApp());
        g._shuffleMapping();
        g.currentSymbol = g.SYMBOLS[0];
        g.locked = false;
        vi.spyOn(globalThis, 'setTimeout').mockImplementation(() => 0);
    });

    test('correct digit increments correctCount and totalCorrect', () => {
        const correctDigit = g.DIGIT_MAP[g.currentSymbol];
        g._checkAnswer(correctDigit);
        expect(g.correctCount).toBe(1);
        expect(g.totalCorrect).toBe(1);
        expect(g.errorCount).toBe(0);
        expect(g.app.audio.playCorrect).toHaveBeenCalled();
    });

    test('wrong digit increments errorCount and totalErrors', () => {
        const correctDigit = g.DIGIT_MAP[g.currentSymbol];
        const wrongDigit = correctDigit === 9 ? 1 : correctDigit + 1;
        g._checkAnswer(wrongDigit);
        expect(g.errorCount).toBe(1);
        expect(g.totalErrors).toBe(1);
        expect(g.correctCount).toBe(0);
        expect(g.app.audio.playWrong).toHaveBeenCalled();
    });

    test('_checkAnswer locks input immediately', () => {
        g._checkAnswer(g.DIGIT_MAP[g.currentSymbol]);
        expect(g.locked).toBe(true);
    });

    test('keyboard handler ignores input when locked', () => {
        g.locked = true;
        const before = g.totalCorrect + g.totalErrors;
        g._handleKey({ key: '5' });
        expect(g.totalCorrect + g.totalErrors).toBe(before);
    });

    test('keyboard handler ignores non-digit keys', () => {
        g.locked = false;
        g._handleKey({ key: 'a' });
        g._handleKey({ key: '0' });
        g._handleKey({ key: 'Enter' });
        expect(g.totalCorrect).toBe(0);
        expect(g.totalErrors).toBe(0);
    });
});

describe('SymbolDigitGame: _endRound', () => {
    let g;
    beforeEach(() => {
        seedDOM();
        g = new SymbolDigitGame(makeApp());
        g._shuffleMapping();
        vi.spyOn(globalThis, 'setTimeout').mockImplementation(() => 0);
        vi.spyOn(globalThis, 'setInterval').mockImplementation(() => 0);
        vi.spyOn(globalThis, 'clearInterval').mockImplementation(() => {});
    });

    test('increments roundsCompleted and updates bestRoundScore', () => {
        g.correctCount = 25;
        g.bestRoundScore = 10;
        g._endRound();
        expect(g.roundsCompleted).toBe(1);
        expect(g.bestRoundScore).toBe(25);
    });

    test('bestRoundScore is not lowered by a worse round', () => {
        g.correctCount = 5;
        g.bestRoundScore = 30;
        g._endRound();
        expect(g.bestRoundScore).toBe(30);
    });
});

describe('SymbolDigitGame: getResults', () => {
    let g;
    beforeEach(() => {
        seedDOM();
        g = new SymbolDigitGame(makeApp());
    });

    test('zero rounds yields all-zero data', () => {
        const { data } = g.getResults();
        expect(data.totalCorrect).toBe(0);
        expect(data.totalErrors).toBe(0);
        expect(data.roundsCompleted).toBe(0);
        expect(data.bestRoundScore).toBe(0);
    });

    test('reports totals and bestRoundScore in displayText', () => {
        g.totalCorrect = 73;
        g.totalErrors = 4;
        g.bestRoundScore = 48;
        g.roundsCompleted = 2;
        const { data, displayText } = g.getResults();
        expect(data.totalCorrect).toBe(73);
        expect(data.bestRoundScore).toBe(48);
        expect(displayText).toMatch(/73 correct/);
        expect(displayText).toMatch(/4 errors/);
        expect(displayText).toMatch(/Best round: 48/);
    });
});
