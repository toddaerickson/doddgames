import { describe, test, expect, beforeEach, vi } from 'vitest';
import { TetrisGame } from '../../js/games/tetris.js';

function makeApp() {
    return {
        gamePaused: false,
        currentGame: 'tetris',
        audio: {
            playCorrect: vi.fn(),
            playWrong: vi.fn(),
            playBeep: vi.fn(),
            playLock: vi.fn(),
            playLineClear: vi.fn(),
            haptic: vi.fn(),
        },
    };
}

function seedDOM() {
    document.body.innerHTML = `
        <canvas id="tetris-canvas"></canvas>
        <canvas id="tetris-next-canvas"></canvas>
        <div id="tetris-touch"></div>
        <div id="tetris-score"></div>
        <div id="tetris-lines"></div>
        <div id="tetris-level"></div>
        <div id="tetris-gameovers"></div>
        <div id="tetris-timer"></div>
    `;
}

describe('TetrisGame: piece definitions', () => {
    let g;
    beforeEach(() => {
        seedDOM();
        g = new TetrisGame(makeApp());
    });

    test('has the 7 standard tetrominoes', () => {
        expect(g.SHAPES.length).toBe(7);
        expect(g.COLORS.length).toBe(7);
    });

    test('I-piece is 1x4 horizontal bar', () => {
        expect(g.SHAPES[0]).toEqual([[1, 1, 1, 1]]);
    });

    test('O-piece is 2x2 square', () => {
        expect(g.SHAPES[1]).toEqual([[1, 1], [1, 1]]);
    });

    test('every shape contains at least one filled cell', () => {
        for (const shape of g.SHAPES) {
            const filled = shape.flat().filter(v => v === 1).length;
            expect(filled).toBeGreaterThan(0);
        }
    });

    test('_spawnPiece returns a piece from the 7 shapes', () => {
        for (let i = 0; i < 30; i++) {
            const p = g._spawnPiece();
            expect(g.COLORS).toContain(p.color);
            expect(typeof p.x).toBe('number');
            expect(p.y).toBe(0);
            // Deep-copy check: mutating the spawned shape doesn't change SHAPES
            const originalLen = g.SHAPES[0].length;
            p.shape[0][0] = 9;
            expect(g.SHAPES[0].length).toBe(originalLen);
        }
    });
});

describe('TetrisGame: drop speed scaling', () => {
    let g;
    beforeEach(() => {
        seedDOM();
        g = new TetrisGame(makeApp());
    });

    test('level 1 drop speed is 500ms', () => {
        g.level = 1;
        expect(g._getDropSpeed()).toBe(500);
    });

    test('drop speed decreases by 50ms per level', () => {
        g.level = 5;
        expect(g._getDropSpeed()).toBe(500 - 4 * 50);
    });

    test('drop speed is floored at 80ms', () => {
        g.level = 50;
        expect(g._getDropSpeed()).toBe(80);
        g.level = 100;
        expect(g._getDropSpeed()).toBe(80);
    });
});

describe('TetrisGame: collision detection', () => {
    let g;
    beforeEach(() => {
        seedDOM();
        g = new TetrisGame(makeApp());
        g.grid = Array.from({ length: g.ROWS }, () => Array(g.COLS).fill(0));
    });

    test('piece inside empty grid does not collide', () => {
        const piece = { shape: [[1, 1], [1, 1]], x: 4, y: 5 };
        expect(g._collides(piece)).toBe(false);
    });

    test('piece off left edge collides', () => {
        const piece = { shape: [[1, 1]], x: -1, y: 5 };
        expect(g._collides(piece)).toBe(true);
    });

    test('piece off right edge collides', () => {
        const piece = { shape: [[1, 1]], x: g.COLS - 1, y: 5 };
        expect(g._collides(piece)).toBe(true);
    });

    test('piece below floor collides', () => {
        const piece = { shape: [[1]], x: 4, y: g.ROWS };
        expect(g._collides(piece)).toBe(true);
    });

    test('piece overlapping locked cells collides', () => {
        g.grid[10][5] = '#ff0000';
        const piece = { shape: [[1]], x: 5, y: 10 };
        expect(g._collides(piece)).toBe(true);
    });

    test('piece above visible area (negative y) is allowed', () => {
        const piece = { shape: [[1, 1]], x: 4, y: -1 };
        expect(g._collides(piece)).toBe(false);
    });
});

describe('TetrisGame: line clearing and scoring', () => {
    let g;
    beforeEach(() => {
        seedDOM();
        g = new TetrisGame(makeApp());
        g.grid = Array.from({ length: g.ROWS }, () => Array(g.COLS).fill(0));
        g.score = 0;
        g.linesCleared = 0;
        g.level = 1;
    });

    test('a single full row gives 100 points at level 1', () => {
        g.grid[g.ROWS - 1] = Array(g.COLS).fill('#ff0000');
        g._clearLines();
        expect(g.score).toBe(100);
        expect(g.linesCleared).toBe(1);
    });

    test('a Tetris (4 lines) gives 800 points at level 1', () => {
        for (let i = 1; i <= 4; i++) {
            g.grid[g.ROWS - i] = Array(g.COLS).fill('#ff0000');
        }
        g._clearLines();
        expect(g.score).toBe(800);
        expect(g.linesCleared).toBe(4);
    });

    test('score scales with level', () => {
        g.level = 3;
        g.grid[g.ROWS - 1] = Array(g.COLS).fill('#ff0000');
        g._clearLines();
        expect(g.score).toBe(300); // 100 * 3
    });

    test('clearing 5 lines bumps level from 1 to 2', () => {
        // Five separate single-row clears
        for (let i = 0; i < 5; i++) {
            g.grid[g.ROWS - 1] = Array(g.COLS).fill('#ff0000');
            g._clearLines();
        }
        expect(g.linesCleared).toBe(5);
        expect(g.level).toBe(2);
    });

    test('empty rows are not cleared', () => {
        g._clearLines();
        expect(g.score).toBe(0);
        expect(g.linesCleared).toBe(0);
    });
});

describe('TetrisGame: _merge', () => {
    let g;
    beforeEach(() => {
        seedDOM();
        g = new TetrisGame(makeApp());
        g.grid = Array.from({ length: g.ROWS }, () => Array(g.COLS).fill(0));
    });

    test('merging stamps piece colors into the grid and increments piecesPlaced', () => {
        const piece = { shape: [[1, 1], [1, 1]], color: '#abc123', x: 3, y: 5 };
        g._merge(piece);
        expect(g.grid[5][3]).toBe('#abc123');
        expect(g.grid[5][4]).toBe('#abc123');
        expect(g.grid[6][3]).toBe('#abc123');
        expect(g.grid[6][4]).toBe('#abc123');
        expect(g.piecesPlaced).toBe(1);
    });
});

describe('TetrisGame: getResults', () => {
    let g;
    beforeEach(() => {
        seedDOM();
        g = new TetrisGame(makeApp());
    });

    test('fresh game has zero scores', () => {
        const { data } = g.getResults();
        expect(data.score).toBe(0);
        expect(data.lines).toBe(0);
        expect(data.level).toBe(1);
        expect(data.gameOvers).toBe(0);
        expect(data.piecesPlaced).toBe(0);
    });

    test('reports session totals', () => {
        g.score = 1500;
        g.linesCleared = 12;
        g.level = 3;
        g.gameOverCount = 2;
        g.piecesPlaced = 40;
        const { data, displayText } = g.getResults();
        expect(data.score).toBe(1500);
        expect(data.lines).toBe(12);
        expect(data.level).toBe(3);
        expect(displayText).toMatch(/Score: 1500/);
        expect(displayText).toMatch(/12 lines/);
        expect(displayText).toMatch(/Lvl 3/);
        expect(displayText).toMatch(/2 game overs/);
    });
});
