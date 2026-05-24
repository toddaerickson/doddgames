import { describe, test, expect, beforeEach, afterAll } from 'vitest';
import {
    BLACK, WHITE,
    createBoard, applyMove, getValidMoves, isGameOver, countDiscs,
    aiChooseMove,
} from '../../reversi/app.js';

/** Mulberry32 PRNG. Seeding Math.random lets the tournament be fully
 *  deterministic in CI: the noise term inside the weaker AI's evaluation
 *  no longer varies run-to-run, so the suite can't flake.
 */
function mulberry32(seed) {
    let s = seed >>> 0;
    return function () {
        s = (s + 0x6D2B79F5) | 0;
        let t = Math.imul(s ^ (s >>> 15), 1 | s);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

const originalRandom = Math.random;
beforeEach(() => { Math.random = mulberry32(0xD0DDC0DE); });
afterAll(() => { Math.random = originalRandom; });

/** Play a full game between two AI levels. Two consecutive passes (both
 *  players have no legal moves) end the game, matching the canonical
 *  Othello rule for blocked positions that aren't yet full. */
function playGame(blackLevel, whiteLevel) {
    let board = createBoard();
    let turn = BLACK;
    let passes = 0;
    while (!isGameOver(board) && passes < 2) {
        const moves = getValidMoves(board, turn);
        if (moves.length === 0) {
            turn = turn === BLACK ? WHITE : BLACK;
            passes++;
            continue;
        }
        passes = 0;
        const level = turn === BLACK ? blackLevel : whiteLevel;
        const [r, c] = aiChooseMove(board, turn, level);
        [board] = applyMove(board, r, c, turn);
        turn = turn === BLACK ? WHITE : BLACK;
    }
    return countDiscs(board);
}

/** Run `n` alternating-color games and return wins + total disc margin
 *  for the stronger (higher-level) side. The margin gives the assertion
 *  a smooth scalar to check rather than the discrete win count. */
function tournament(strong, weak, n) {
    let strongWins = 0, weakWins = 0, draws = 0;
    let strongMargin = 0;
    for (let i = 0; i < n; i++) {
        const strongAsBlack = i % 2 === 0;
        const { black, white } = strongAsBlack
            ? playGame(strong, weak)
            : playGame(weak, strong);
        const strongScore = strongAsBlack ? black : white;
        const weakScore = strongAsBlack ? white : black;
        strongMargin += strongScore - weakScore;
        if (strongScore > weakScore) strongWins++;
        else if (weakScore > strongScore) weakWins++;
        else draws++;
    }
    return { strongWins, weakWins, draws, strongMargin };
}

// Seeded margins are deterministic. The bar is "strong wins outright by
// disc count summed across the series" — true at every depth-gap I sampled.
describe('Reversi: level monotonicity tournament', () => {
    test('Level 3 beats Level 1 on aggregate disc margin', { timeout: 30_000 }, () => {
        const { strongWins, strongMargin } = tournament(3, 1, 6);
        expect(strongMargin).toBeGreaterThan(0);
        expect(strongWins).toBeGreaterThanOrEqual(4);
    });

    test('Level 5 beats Level 2 on aggregate disc margin', { timeout: 30_000 }, () => {
        const { strongWins, strongMargin } = tournament(5, 2, 6);
        expect(strongMargin).toBeGreaterThan(0);
        expect(strongWins).toBeGreaterThanOrEqual(4);
    });

    test('Level 7 beats Level 4 on aggregate disc margin', { timeout: 60_000 }, () => {
        const { strongWins, strongMargin } = tournament(7, 4, 6);
        expect(strongMargin).toBeGreaterThan(0);
        expect(strongWins).toBeGreaterThanOrEqual(4);
    });
});
