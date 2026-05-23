import { describe, test, expect, beforeEach, vi } from 'vitest';
import { NBackGame } from '../../js/games/nback.js';

function makeApp() {
    return {
        gamePaused: false,
        currentGame: 'nback',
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
        <div id="nback-level"></div>
        <div id="nback-level-inline"></div>
        <div id="nback-hits"></div>
        <div id="nback-false-alarms"></div>
        <div id="nback-accuracy"></div>
        <div id="nback-area"></div>
        <button id="nback-match-btn"></button>
        <div id="nback-grid">
            <div class="nback-cell" id="nback-cell-0"></div>
            <div class="nback-cell" id="nback-cell-1"></div>
            <div class="nback-cell" id="nback-cell-2"></div>
            <div class="nback-cell" id="nback-cell-3"></div>
            <div class="nback-cell" id="nback-cell-4"></div>
            <div class="nback-cell" id="nback-cell-5"></div>
            <div class="nback-cell" id="nback-cell-6"></div>
            <div class="nback-cell" id="nback-cell-7"></div>
            <div class="nback-cell" id="nback-cell-8"></div>
        </div>
    `;
}

describe('NBackGame: invNorm (inverse standard-normal CDF)', () => {
    const g = new NBackGame(makeApp());

    test('inv(0.5) ≈ 0', () => {
        expect(g._invNorm(0.5)).toBeCloseTo(0, 4);
    });
    test('inv(0.975) ≈ 1.96', () => {
        expect(g._invNorm(0.975)).toBeCloseTo(1.96, 2);
    });
    test('inv(0.025) ≈ -1.96', () => {
        expect(g._invNorm(0.025)).toBeCloseTo(-1.96, 2);
    });
    test('inv(0.84) ≈ 1.0', () => {
        expect(g._invNorm(0.8413)).toBeCloseTo(1.0, 2);
    });
    test('inv(0.001) handles tail', () => {
        expect(g._invNorm(0.001)).toBeCloseTo(-3.09, 1);
    });
});

describe('NBackGame: block sequence generation', () => {
    let g;
    beforeEach(() => {
        seedDOM();
        g = new NBackGame(makeApp());
    });

    test('block length is N + BLOCK_SCORED', () => {
        g.N = 2;
        g._startBlock();
        expect(g.sequence.length).toBe(2 + g.BLOCK_SCORED);
    });

    test('all positions are valid grid cells (0-8)', () => {
        g.N = 3;
        g._startBlock();
        for (const pos of g.sequence) {
            expect(pos).toBeGreaterThanOrEqual(0);
            expect(pos).toBeLessThan(9);
        }
    });

    test('non-target trials never match the N-back reference', () => {
        g.N = 2;
        // Force MATCH_RATE = 0 so every eligible trial should be a non-match.
        g.MATCH_RATE = 0;
        g._startBlock();
        for (let i = g.N; i < g.sequence.length; i++) {
            expect(g.sequence[i]).not.toBe(g.sequence[i - g.N]);
        }
    });

    test('MATCH_RATE=1 makes every eligible trial a target', () => {
        g.N = 2;
        g.MATCH_RATE = 1;
        g._startBlock();
        for (let i = g.N; i < g.sequence.length; i++) {
            expect(g.sequence[i]).toBe(g.sequence[i - g.N]);
        }
    });
});

describe('NBackGame: adaptive staircase', () => {
    let g;
    beforeEach(() => {
        seedDOM();
        g = new NBackGame(makeApp());
        g.N = 2;
        g.maxLevel = 0;
    });

    test('passing block (>= LEVEL_UP) advances N and updates maxLevel', () => {
        g.bHits = 5; g.bMiss = 0; g.bFA = 0; g.bCR = 10; // 100% accuracy
        g._endBlock();
        expect(g.maxLevel).toBe(2);
        expect(g.N).toBe(3);
    });

    test('failing block (<= LEVEL_DOWN) drops N', () => {
        g.N = 4;
        g.bHits = 0; g.bMiss = 5; g.bFA = 5; g.bCR = 5; // 33% accuracy
        g._endBlock();
        expect(g.N).toBe(3);
    });

    test('middle accuracy holds N steady', () => {
        g.bHits = 3; g.bMiss = 2; g.bFA = 2; g.bCR = 8; // ~73%
        g._endBlock();
        expect(g.N).toBe(2);
        expect(g.maxLevel).toBe(0);
    });

    test('N never drops below 1', () => {
        g.N = 1;
        g.bHits = 0; g.bMiss = 5; g.bFA = 5; g.bCR = 5;
        g._endBlock();
        expect(g.N).toBe(1);
    });

    test('empty block (no scored trials) is a no-op', () => {
        g.bHits = 0; g.bMiss = 0; g.bFA = 0; g.bCR = 0;
        g._endBlock();
        expect(g.N).toBe(2);
        expect(g.maxLevel).toBe(0);
    });
});

describe('NBackGame: response scoring', () => {
    let g;
    beforeEach(() => {
        seedDOM();
        g = new NBackGame(makeApp());
        g.N = 2;
        g._startBlock();
        // Place game in an open response window on a known trial.
        g.phase = 'stimulus';
        g.stimulusOnset = performance.now() - 250;
    });

    test('hit on target trial increments hits and records RT', () => {
        g.eligible = true;
        g.isTarget = true;
        g.responded = false;
        g._respond();
        expect(g.hits).toBe(1);
        expect(g.reactionTimes.length).toBe(1);
        expect(g.falseAlarms).toBe(0);
    });

    test('false alarm on non-target trial increments FA', () => {
        g.eligible = true;
        g.isTarget = false;
        g.responded = false;
        g._respond();
        expect(g.falseAlarms).toBe(1);
        expect(g.hits).toBe(0);
        expect(g.reactionTimes.length).toBe(0);
    });

    test('warm-up response (eligible=false) is ignored', () => {
        g.eligible = false;
        g.isTarget = false;
        g.responded = false;
        g._respond();
        expect(g.hits).toBe(0);
        expect(g.falseAlarms).toBe(0);
    });

    test('double-press within one trial counts once', () => {
        g.eligible = true;
        g.isTarget = true;
        g.responded = false;
        g._respond();
        g._respond();
        expect(g.hits).toBe(1);
    });

    test('response while paused is ignored', () => {
        g.app.gamePaused = true;
        g.eligible = true;
        g.isTarget = true;
        g.responded = false;
        g._respond();
        expect(g.hits).toBe(0);
    });

    test('response outside stimulus/isi phase is ignored', () => {
        g.phase = 'done';
        g.eligible = true;
        g.isTarget = true;
        g.responded = false;
        g._respond();
        expect(g.hits).toBe(0);
    });
});

describe('NBackGame: getResults', () => {
    let g;
    beforeEach(() => {
        seedDOM();
        g = new NBackGame(makeApp());
    });

    test('zero trials returns 0 accuracy and finite d-prime', () => {
        const { data } = g.getResults();
        expect(data.accuracy).toBe(0);
        expect(data.totalTrials).toBe(0);
        expect(Number.isFinite(data.dPrime)).toBe(true);
    });

    test('perfect performance yields high d-prime', () => {
        g.hits = 30;
        g.misses = 0;
        g.falseAlarms = 0;
        g.correctRejections = 70;
        g.maxLevel = 4;
        g.reactionTimes = [500, 600, 700];
        const { data } = g.getResults();
        expect(data.accuracy).toBe(100);
        expect(data.dPrime).toBeGreaterThan(3);
        expect(data.maxLevel).toBe(4);
        expect(data.avgRT).toBe(600);
    });

    test('chance performance yields d-prime near zero', () => {
        g.hits = 15;
        g.misses = 15;
        g.falseAlarms = 35;
        g.correctRejections = 35;
        const { data } = g.getResults();
        expect(Math.abs(data.dPrime)).toBeLessThan(0.5);
    });

    test('log-linear correction keeps d-prime finite at ceiling', () => {
        g.hits = 30;
        g.misses = 0;
        g.falseAlarms = 0;
        g.correctRejections = 70;
        const { data } = g.getResults();
        expect(Number.isFinite(data.dPrime)).toBe(true);
    });
});
