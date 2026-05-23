import { describe, test, expect, beforeEach, vi } from 'vitest';
import { TowerGame } from '../../js/games/tower.js';

function makeApp() {
    return {
        gamePaused: false,
        currentGame: 'tower',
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
        <div id="tower-solved"></div>
        <div id="tower-moves"></div>
        <div id="tower-optimal"></div>
        <div id="tower-planning"></div>
        <div id="tower-feedback"></div>
        <div id="tower-peg-0"><div class="tower-discs"></div></div>
        <div id="tower-peg-1"><div class="tower-discs"></div></div>
        <div id="tower-peg-2"><div class="tower-discs"></div></div>
        <div id="tower-goal-0"><div class="tower-discs"></div></div>
        <div id="tower-goal-1"><div class="tower-discs"></div></div>
        <div id="tower-goal-2"><div class="tower-discs"></div></div>
    `;
}

describe('TowerGame: _isSolved', () => {
    let g;
    beforeEach(() => {
        seedDOM();
        g = new TowerGame(makeApp());
    });

    test('returns true when current pegs exactly match goal', () => {
        g.pegs = [[2, 0], [1], []];
        g.goalState = [[2, 0], [1], []];
        expect(g._isSolved()).toBe(true);
    });

    test('returns false when peg lengths differ', () => {
        g.pegs = [[2], [1, 0], []];
        g.goalState = [[2, 0], [1], []];
        expect(g._isSolved()).toBe(false);
    });

    test('returns false when disc order differs at same length', () => {
        g.pegs = [[0, 2], [1], []];
        g.goalState = [[2, 0], [1], []];
        expect(g._isSolved()).toBe(false);
    });

    test('returns true for the canonical start state', () => {
        g.pegs = [[2, 1, 0], [], []];
        g.goalState = [[2, 1, 0], [], []];
        expect(g._isSolved()).toBe(true);
    });
});

describe('TowerGame: _shufflePuzzles ordering', () => {
    let g;
    beforeEach(() => {
        seedDOM();
        g = new TowerGame(makeApp());
        g._shufflePuzzles();
    });

    test('queue contains every defined puzzle', () => {
        expect(g._puzzleQueue.length).toBe(g.PUZZLES.length);
    });

    test('queue is sorted by optimal move count ascending (easy → hard)', () => {
        const optimals = g._puzzleQueue.map(p => p.optimal);
        for (let i = 1; i < optimals.length; i++) {
            expect(optimals[i]).toBeGreaterThanOrEqual(optimals[i - 1]);
        }
    });
});

describe('TowerGame: _clickPeg interaction', () => {
    let g;
    beforeEach(() => {
        seedDOM();
        g = new TowerGame(makeApp());
        // Bypass full init/loop — set up a deterministic puzzle state
        g.pegs = [[2, 1, 0], [], []];
        g.goalState = [[2, 1], [], [0]];
        g.optimalMoves = 2;
        g.moveCount = 0;
        g.selectedPeg = -1;
        g.madeFirstMove = false;
        g.puzzleStart = performance.now();
        vi.spyOn(globalThis, 'setTimeout').mockImplementation(() => 0);
    });

    test('selecting an empty peg is a no-op', () => {
        g._clickPeg(1);
        expect(g.selectedPeg).toBe(-1);
    });

    test('selecting a non-empty peg sets selectedPeg', () => {
        g._clickPeg(0);
        expect(g.selectedPeg).toBe(0);
    });

    test('re-clicking the selected peg deselects', () => {
        g._clickPeg(0);
        g._clickPeg(0);
        expect(g.selectedPeg).toBe(-1);
    });

    test('valid move pops source and pushes onto destination', () => {
        g._clickPeg(0);
        g._clickPeg(2); // peg 2 cap is 1, currently empty — move allowed
        expect(g.pegs[0]).toEqual([2, 1]);
        expect(g.pegs[2]).toEqual([0]);
        expect(g.moveCount).toBe(1);
        expect(g.selectedPeg).toBe(-1);
    });

    test('move blocked when destination peg is at capacity', () => {
        // Fill peg 2 to its cap (1)
        g.pegs = [[2, 1], [], [0]];
        g._clickPeg(0); // select peg 0 top disc (1)
        g._clickPeg(2); // peg 2 full → rejected
        expect(g.pegs[0]).toEqual([2, 1]); // unchanged
        expect(g.pegs[2]).toEqual([0]);
        expect(g.moveCount).toBe(0);
        expect(g.app.audio.playWrong).toHaveBeenCalled();
    });

    test('completing the goal increments puzzlesSolved and tracks excess moves', () => {
        // 2-move puzzle: move disc 0 from peg 0 → peg 2 (or peg 1) ... goal [[2,1],[],[0]]
        // start: [[2,1,0],[],[]] → click peg 0 → peg 2 = solve in 1 move? No, [[2,1],[],[0]]
        // matches goal in 1 click. But optimal=2. We can just orchestrate a solve.
        g._clickPeg(0);
        g._clickPeg(2);
        // pegs now [[2,1],[],[0]] — that IS our chosen goal
        expect(g.puzzlesSolved).toBe(1);
        // moveCount=1, optimal=2 → excess = max(0, 1-2) = 0
        expect(g.totalExcessMoves).toBe(0);
    });

    test('planning time captured exactly once per puzzle', () => {
        g._clickPeg(0);
        g._clickPeg(1);
        expect(g.planningTimes.length).toBe(1);
        const first = g.planningTimes[0];
        // Subsequent moves should not add to planningTimes
        g._clickPeg(0);
        g._clickPeg(2);
        expect(g.planningTimes.length).toBe(1);
        expect(g.planningTimes[0]).toBe(first);
    });
});

describe('TowerGame: getResults', () => {
    let g;
    beforeEach(() => {
        seedDOM();
        g = new TowerGame(makeApp());
    });

    test('zero puzzles solved yields 0 efficiency and 0 planning', () => {
        const { data } = g.getResults();
        expect(data.puzzlesSolved).toBe(0);
        expect(data.efficiency).toBe(0);
        expect(data.avgPlanningTime).toBe(0);
    });

    test('efficiency = (1 - excess / (solved*3)) * 100', () => {
        g.puzzlesSolved = 4;
        g.totalExcessMoves = 3; // 3 excess across 4 puzzles
        const { data } = g.getResults();
        // 1 - 3/12 = 0.75 → 75
        expect(data.efficiency).toBe(75);
    });

    test('perfect run → 100% efficiency', () => {
        g.puzzlesSolved = 5;
        g.totalExcessMoves = 0;
        const { data } = g.getResults();
        expect(data.efficiency).toBe(100);
    });

    test('avgPlanningTime in seconds (1 decimal)', () => {
        g.planningTimes = [1000, 2000, 3000]; // mean 2000ms = 2.0s
        const { data } = g.getResults();
        expect(data.avgPlanningTime).toBe(2);
    });
});
