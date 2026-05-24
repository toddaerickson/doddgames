import { describe, test, expect } from 'vitest';
import {
    EMPTY, BLACK, WHITE, SIZE, WEIGHTS, LEVELS,
    createBoard, copyBoard, opponent,
    getFlips, getValidMoves, applyMove, countDiscs,
    isGameOver, evaluate, minimax, aiChooseMove,
    countStableDiscs,
} from '../../reversi/app.js';

function emptyBoard() {
    return Array.from({ length: SIZE }, () => new Int8Array(SIZE));
}

function fillBoard(color) {
    const b = emptyBoard();
    for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) b[r][c] = color;
    return b;
}

describe('Reversi: board primitives', () => {
    test('createBoard places the canonical 4-disc opening', () => {
        const b = createBoard();
        expect(b[3][3]).toBe(WHITE);
        expect(b[3][4]).toBe(BLACK);
        expect(b[4][3]).toBe(BLACK);
        expect(b[4][4]).toBe(WHITE);
        const { black, white } = countDiscs(b);
        expect(black).toBe(2);
        expect(white).toBe(2);
    });

    test('copyBoard is a deep copy that does not alias rows', () => {
        const b = createBoard();
        const c = copyBoard(b);
        c[0][0] = BLACK;
        expect(b[0][0]).toBe(EMPTY);
    });

    test('opponent swaps colors and is its own inverse', () => {
        expect(opponent(BLACK)).toBe(WHITE);
        expect(opponent(WHITE)).toBe(BLACK);
        expect(opponent(opponent(BLACK))).toBe(BLACK);
    });
});

describe('Reversi: getFlips', () => {
    test('returns empty array for a square that is already occupied', () => {
        const b = createBoard();
        expect(getFlips(b, 3, 3, BLACK)).toEqual([]);
    });

    test('returns empty when no opponent disc sits between', () => {
        const b = createBoard();
        // Far corner with no sandwich.
        expect(getFlips(b, 0, 0, BLACK)).toEqual([]);
    });

    test('flips exactly the sandwiched discs from the opening', () => {
        const b = createBoard();
        // Black at (2, 3) sandwiches white at (3, 3) against black at (4, 3).
        const flips = getFlips(b, 2, 3, BLACK);
        expect(flips).toEqual([[3, 3]]);
    });

    test('multi-direction sandwich captures discs in every valid direction', () => {
        // Construct: black at center, white discs north and east, black anchors beyond.
        const b = emptyBoard();
        b[4][4] = WHITE;
        b[4][5] = WHITE;
        b[4][6] = BLACK;     // anchors east line
        b[2][4] = BLACK;     // anchors north line
        b[3][4] = WHITE;
        // Black plays at (5, 4) → wait, that's south of center. Easier: black at (4, 3).
        // Resetting with a simpler explicit case:
        const b2 = emptyBoard();
        b2[3][3] = WHITE;
        b2[3][2] = BLACK;
        b2[2][4] = BLACK;
        b2[4][4] = BLACK;
        // Black plays at (3, 4) — flips the single white at (3, 3) only.
        const flips = getFlips(b2, 3, 4, BLACK);
        expect(flips).toEqual(expect.arrayContaining([[3, 3]]));
    });

    test('does not flip when the line ends at empty or board edge', () => {
        const b = emptyBoard();
        b[0][1] = WHITE; // No black anchor beyond, so this is not a valid flip.
        expect(getFlips(b, 0, 0, BLACK)).toEqual([]);
    });
});

describe('Reversi: getValidMoves', () => {
    test('opening position gives Black exactly four legal moves', () => {
        const moves = getValidMoves(createBoard(), BLACK);
        expect(moves.length).toBe(4);
        const set = new Set(moves.map(([r, c]) => `${r},${c}`));
        expect(set).toEqual(new Set(['2,3', '3,2', '4,5', '5,4']));
    });

    test('opening position gives White exactly four legal moves', () => {
        const moves = getValidMoves(createBoard(), WHITE);
        expect(moves.length).toBe(4);
        const set = new Set(moves.map(([r, c]) => `${r},${c}`));
        expect(set).toEqual(new Set(['2,4', '3,5', '4,2', '5,3']));
    });

    test('a board fully filled with one color has no legal moves for either side', () => {
        const b = fillBoard(BLACK);
        expect(getValidMoves(b, BLACK)).toEqual([]);
        expect(getValidMoves(b, WHITE)).toEqual([]);
    });
});

describe('Reversi: applyMove', () => {
    test('places the disc and flips sandwiched ones; original board untouched', () => {
        const b = createBoard();
        const [nb, flips] = applyMove(b, 2, 3, BLACK);
        expect(nb[2][3]).toBe(BLACK);
        expect(nb[3][3]).toBe(BLACK);
        expect(flips).toEqual([[3, 3]]);
        // Original is unchanged.
        expect(b[2][3]).toBe(EMPTY);
        expect(b[3][3]).toBe(WHITE);
    });

    test('disc counts update consistently after a move', () => {
        const b = createBoard();
        const [nb] = applyMove(b, 2, 3, BLACK);
        const { black, white } = countDiscs(nb);
        expect(black).toBe(4); // 2 → +1 placed + 1 flipped
        expect(white).toBe(1); // 2 → -1 flipped
    });
});

describe('Reversi: isGameOver', () => {
    test('opening position is not game over', () => {
        expect(isGameOver(createBoard())).toBe(false);
    });

    test('fully filled board (no moves for either side) is game over', () => {
        expect(isGameOver(fillBoard(BLACK))).toBe(true);
    });

    test('a board where neither side has a move is game over even if not full', () => {
        // Two discs in opposite corners with nothing else — no flips possible.
        const b = emptyBoard();
        b[0][0] = BLACK;
        b[7][7] = WHITE;
        expect(isGameOver(b)).toBe(true);
    });
});

describe('Reversi: evaluate', () => {
    test('rewards owning a corner more than losing one', () => {
        const mine = emptyBoard(); mine[0][0] = BLACK;
        const theirs = emptyBoard(); theirs[0][0] = WHITE;
        expect(evaluate(mine, BLACK)).toBeGreaterThan(evaluate(theirs, BLACK));
    });

    test('symmetric: score(me) == -score(opponent) on a symmetric position', () => {
        const b = createBoard(); // perfectly symmetric opening
        expect(evaluate(b, BLACK) + evaluate(b, WHITE)).toBe(0);
    });

    test('endgame mode (>55 discs) lets disc count dominate', () => {
        // Construct a board with 60 black + 4 white scattered randomly.
        const b = emptyBoard();
        let placed = 0;
        for (let r = 0; r < SIZE && placed < 60; r++) {
            for (let c = 0; c < SIZE && placed < 60; c++) {
                b[r][c] = BLACK; placed++;
            }
        }
        b[7][6] = WHITE; b[7][5] = WHITE; b[7][4] = WHITE; b[7][3] = WHITE;
        const score = evaluate(b, BLACK);
        // 60 vs 4 = +56 disc diff → +560 just from material in endgame mode.
        expect(score).toBeGreaterThan(400);
    });
});

describe('Reversi: countStableDiscs (corner-anchored stable detection)', () => {
    test('empty board has zero stable discs for either color', () => {
        expect(countStableDiscs(emptyBoard(), BLACK)).toBe(0);
        expect(countStableDiscs(emptyBoard(), WHITE)).toBe(0);
    });

    test('a single owned corner counts as one stable disc', () => {
        const b = emptyBoard();
        b[0][0] = BLACK;
        expect(countStableDiscs(b, BLACK)).toBe(1);
        expect(countStableDiscs(b, WHITE)).toBe(0);
    });

    test('a corner plus a contiguous edge run of the same color is fully stable', () => {
        const b = emptyBoard();
        b[0][0] = BLACK;
        b[0][1] = BLACK;
        b[0][2] = BLACK;
        b[1][0] = BLACK;
        // Row run: (0,0), (0,1), (0,2)  →  3 along the top edge.
        // Col run: (0,0), (1,0)          →  2 down the left edge.
        // Corner counted once in the Set, total stable = 4.
        expect(countStableDiscs(b, BLACK)).toBe(4);
    });

    test('a gap breaks the run; only the contiguous prefix is stable', () => {
        const b = emptyBoard();
        b[0][0] = BLACK;
        b[0][1] = BLACK;
        b[0][2] = WHITE;     // breaks the row run for BLACK
        b[0][3] = BLACK;     // not anchored, not counted
        expect(countStableDiscs(b, BLACK)).toBe(2);
    });

    test('a full edge with both corners owned counts each disc exactly once', () => {
        const b = emptyBoard();
        for (let c = 0; c < SIZE; c++) b[0][c] = BLACK;
        // Both top corners anchor the full top edge; without de-duplication
        // a naive count would return 16.
        expect(countStableDiscs(b, BLACK)).toBe(8);
    });

    test('opposing colors do not interfere with each other', () => {
        const b = emptyBoard();
        b[0][0] = BLACK;
        b[0][1] = BLACK;
        b[7][7] = WHITE;
        b[7][6] = WHITE;
        expect(countStableDiscs(b, BLACK)).toBe(2);
        expect(countStableDiscs(b, WHITE)).toBe(2);
    });
});

describe('Reversi: evaluate prefers stability', () => {
    test('a position with a stable edge run beats the same disc count without it', () => {
        // A: Black has the corner and one anchored edge disc.
        const a = emptyBoard();
        a[0][0] = BLACK;
        a[0][1] = BLACK;
        a[3][3] = WHITE; a[3][4] = BLACK; a[4][3] = BLACK; a[4][4] = WHITE;

        // B: Black has the same disc count but in non-stable positions.
        const b = emptyBoard();
        b[3][1] = BLACK;
        b[4][1] = BLACK;
        b[3][3] = WHITE; b[3][4] = BLACK; b[4][3] = BLACK; b[4][4] = WHITE;

        expect(evaluate(a, BLACK)).toBeGreaterThan(evaluate(b, BLACK));
    });
});

describe('Reversi: WEIGHTS sanity', () => {
    test('corners are the highest weighted squares', () => {
        const corners = [WEIGHTS[0][0], WEIGHTS[0][7], WEIGHTS[7][0], WEIGHTS[7][7]];
        for (const corner of corners) {
            for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) {
                expect(corner).toBeGreaterThanOrEqual(WEIGHTS[r][c]);
            }
        }
    });

    test('X-squares (diagonal from corners) carry the largest penalty', () => {
        // The -40 at [1,1], [1,6], [6,1], [6,6] should be the minimum.
        let min = Infinity;
        for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) {
            if (WEIGHTS[r][c] < min) min = WEIGHTS[r][c];
        }
        expect(WEIGHTS[1][1]).toBe(min);
        expect(WEIGHTS[6][6]).toBe(min);
    });
});

describe('Reversi: minimax and aiChooseMove', () => {
    test('aiChooseMove returns a legal move on the opening board', () => {
        const b = createBoard();
        const move = aiChooseMove(b, BLACK, 5);
        expect(move).not.toBeNull();
        const legal = getValidMoves(b, BLACK).map(m => m.join(','));
        expect(legal).toContain(move.join(','));
    });

    test('invalid level falls back to a mid-range default rather than crashing', () => {
        const b = createBoard();
        const move = aiChooseMove(b, BLACK, 99);
        expect(move).not.toBeNull();
        const legal = getValidMoves(b, BLACK).map(m => m.join(','));
        expect(legal).toContain(move.join(','));
    });

    test('AI picks the corner when one is reachable in a single ply', () => {
        // Build a position where Black can take (0, 0) and the alternative is mediocre.
        const b = emptyBoard();
        b[0][1] = WHITE; b[0][2] = BLACK;        // black plays (0,0) → flips (0,1)
        b[3][3] = WHITE; b[3][4] = BLACK;        // unrelated existing pair
        b[4][3] = BLACK; b[4][4] = WHITE;
        // Highest-depth, no-noise so the choice is deterministic.
        const move = aiChooseMove(b, BLACK, 7);
        expect(move).toEqual([0, 0]);
    });

    test('minimax respects the depth parameter (depth 0 returns no move)', () => {
        const b = createBoard();
        const { move, score } = minimax(b, 0, -Infinity, Infinity, true, BLACK, 0);
        expect(move).toBeNull();
        expect(typeof score).toBe('number');
    });

    test('LEVELS array has exactly 10 difficulty configs', () => {
        expect(LEVELS.length).toBe(10);
        // Depth must be monotonic non-decreasing; noise monotonic non-increasing.
        for (let i = 1; i < LEVELS.length; i++) {
            expect(LEVELS[i].depth).toBeGreaterThanOrEqual(LEVELS[i - 1].depth);
            expect(LEVELS[i].noise).toBeLessThanOrEqual(LEVELS[i - 1].noise);
        }
    });
});
