import { describe, test, expect } from 'vitest';
import {
    BLACK, WHITE,
    createBoard, applyMove, getValidMoves, isGameOver, countDiscs,
    aiChooseMove,
} from '../../reversi/app.js';

/** Play a full game between two AI levels. Returns the final disc counts.
 *  Two consecutive passes (both players have no legal moves) terminate the
 *  game, which is the canonical Othello rule for blocked positions that
 *  technically aren't yet full. */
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

/** Run `n` alternating-color games between two levels and tally wins for
 *  the "strong" (higher-level) side. Alternating eliminates the
 *  first-mover advantage as a confound. */
function tournament(strong, weak, n) {
    let strongWins = 0, weakWins = 0, draws = 0;
    for (let i = 0; i < n; i++) {
        const strongAsBlack = i % 2 === 0;
        const { black, white } = strongAsBlack
            ? playGame(strong, weak)
            : playGame(weak, strong);
        const strongScore = strongAsBlack ? black : white;
        const weakScore = strongAsBlack ? white : black;
        if (strongScore > weakScore) strongWins++;
        else if (weakScore > strongScore) weakWins++;
        else draws++;
    }
    return { strongWins, weakWins, draws };
}

// Empirical margins in this engine (sampled at 10 games):
//   L3 vs L1 → 10-0
//   L5 vs L2 → 10-0
//   L7 vs L4 → 5-1
// The assertions below use majority + plenty of safety margin so a single
// unlucky game from the noise term on the weaker side can't flake the suite.
describe('Reversi: level monotonicity tournament', () => {
    test('Level 3 outperforms Level 1 across alternating games', { timeout: 30_000 }, () => {
        const { strongWins } = tournament(3, 1, 6);
        expect(strongWins).toBeGreaterThanOrEqual(4);
    });

    test('Level 5 outperforms Level 2 across alternating games', { timeout: 30_000 }, () => {
        const { strongWins } = tournament(5, 2, 6);
        expect(strongWins).toBeGreaterThanOrEqual(4);
    });

    test('Level 7 outperforms Level 4 across alternating games', { timeout: 60_000 }, () => {
        const { strongWins } = tournament(7, 4, 4);
        expect(strongWins).toBeGreaterThanOrEqual(3);
    });
});
