import { describe, test, expect, beforeEach, vi } from 'vitest';
import { SchulteGame } from '../../js/games/schulte.js';

function makeApp() {
    return {
        gamePaused: false,
        currentGame: 'schulte',
        audio: {
            playCorrect: vi.fn(),
            playWrong: vi.fn(),
            playBeep: vi.fn(),
            haptic: vi.fn(),
        },
        stopTimer: vi.fn(),
        endSession: vi.fn(),
    };
}

function seedDOM() {
    document.body.innerHTML = `
        <div id="schulte-difficulty">
            <button class="diff-btn" data-size="3"></button>
            <button class="diff-btn" data-size="5"></button>
            <button class="diff-btn" data-size="7"></button>
        </div>
        <div id="schulte-board"></div>
        <div id="schulte-next"></div>
        <div id="schulte-errors"></div>
        <div id="schulte-best"></div>
        <div id="schulte-table-num"></div>
    `;
}

describe('SchulteGame: setSize and grid configuration', () => {
    let g;
    beforeEach(() => {
        seedDOM();
        g = new SchulteGame(makeApp());
    });

    test('3x3 grid has 9 cells and 8 tables goal', () => {
        g.setSize(3);
        expect(g.gridSize).toBe(3);
        expect(g.totalCells).toBe(9);
        expect(g.tablesGoal).toBe(8);
    });

    test('5x5 grid has 25 cells and 5 tables goal', () => {
        g.setSize(5);
        expect(g.totalCells).toBe(25);
        expect(g.tablesGoal).toBe(5);
    });

    test('7x7 grid has 49 cells and 3 tables goal', () => {
        g.setSize(7);
        expect(g.totalCells).toBe(49);
        expect(g.tablesGoal).toBe(3);
    });
});

describe('SchulteGame: board generation', () => {
    let g;
    beforeEach(() => {
        seedDOM();
        g = new SchulteGame(makeApp());
    });

    test('generated board contains exactly totalCells cells', () => {
        g.setSize(5);
        const cells = document.querySelectorAll('.schulte-cell');
        expect(cells.length).toBe(25);
    });

    test('numbers on the board are 1..N with no duplicates', () => {
        g.setSize(5);
        const nums = Array.from(document.querySelectorAll('.schulte-cell'))
            .map(c => parseInt(c.textContent))
            .sort((a, b) => a - b);
        expect(nums).toEqual(Array.from({ length: 25 }, (_, i) => i + 1));
    });

    test('exactly one cell is marked as the center-marker', () => {
        g.setSize(5);
        const markers = document.querySelectorAll('.schulte-cell.center-marker');
        expect(markers.length).toBe(1);
    });

    test('center marker is positioned at floor(totalCells/2)', () => {
        g.setSize(5);
        const cells = Array.from(document.querySelectorAll('.schulte-cell'));
        expect(cells[Math.floor(25 / 2)].classList.contains('center-marker')).toBe(true);
    });

    test('generateBoard resets next to 1 and starts timer', () => {
        g.setSize(5);
        g.next = 7;
        g.generateBoard();
        expect(g.next).toBe(1);
        expect(g.tableStart).toBeGreaterThan(0);
    });
});

describe('SchulteGame: click handler scoring', () => {
    let g;
    beforeEach(() => {
        seedDOM();
        g = new SchulteGame(makeApp());
        g.setSize(5);
        vi.spyOn(globalThis, 'setTimeout').mockImplementation(() => 0);
    });

    test('correct click advances next and plays correct audio', () => {
        const cell = document.createElement('div');
        g.handleClick(cell, 1);
        expect(g.next).toBe(2);
        expect(g.app.audio.playCorrect).toHaveBeenCalled();
        expect(cell.classList.contains('correct')).toBe(true);
    });

    test('wrong click increments errorCount and plays wrong audio', () => {
        const cell = document.createElement('div');
        g.handleClick(cell, 5);
        expect(g.errorCount).toBe(1);
        expect(g.next).toBe(1);
        expect(g.app.audio.playWrong).toHaveBeenCalled();
        expect(cell.classList.contains('wrong')).toBe(true);
    });

    test('completing all numbers in a table records bestTime and increments tablesCompleted', () => {
        g.tableStart = performance.now() - 5000; // 5 seconds ago
        // Click 1..24
        for (let i = 1; i <= 24; i++) {
            g.handleClick(document.createElement('div'), i);
        }
        expect(g.tablesCompleted).toBe(0);
        g.handleClick(document.createElement('div'), 25);
        expect(g.tablesCompleted).toBe(1);
        expect(g.bestTime).toBeGreaterThan(0);
        expect(g.bestTime).toBeLessThan(Infinity);
    });

    test('reaching tablesGoal ends the session', () => {
        g.tablesCompleted = g.tablesGoal - 1; // one to go
        for (let i = 1; i < 25; i++) {
            g.handleClick(document.createElement('div'), i);
        }
        g.handleClick(document.createElement('div'), 25);
        expect(g.app.stopTimer).toHaveBeenCalled();
        expect(g.app.endSession).toHaveBeenCalledWith('schulte');
    });
});

describe('SchulteGame: getResults', () => {
    let g;
    beforeEach(() => {
        seedDOM();
        g = new SchulteGame(makeApp());
    });

    test('no tables completed yields bestTime sentinel 999 and dash display', () => {
        const { data, displayText } = g.getResults();
        expect(data.bestTime).toBe(999);
        expect(data.tablesCompleted).toBe(0);
        expect(displayText).toMatch(/Best: --/);
    });

    test('reports tablesCompleted, errors, and bestTime', () => {
        g.setSize(5);
        g.tablesCompleted = 3;
        g.errorCount = 4;
        g.bestTime = 12.3456;
        const { data, displayText } = g.getResults();
        expect(data.tablesCompleted).toBe(3);
        expect(data.totalErrors).toBe(4);
        expect(data.bestTime).toBe(12.3);
        expect(data.gridSize).toBe(5);
        expect(displayText).toMatch(/3\/5 tables/);
        expect(displayText).toMatch(/4 errors/);
        expect(displayText).toMatch(/12\.3s/);
    });
});
