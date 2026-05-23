import { describe, test, expect, beforeEach, vi } from 'vitest';
import { CPTGame } from '../../js/games/cpt.js';

function makeApp() {
    return {
        gamePaused: false,
        currentGame: 'cpt',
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
        <div id="cpt-hits"></div>
        <div id="cpt-false-alarms"></div>
        <div id="cpt-ax-inhibit"></div>
        <div id="cpt-rt"></div>
        <div id="cpt-letter" class="cpt-letter"></div>
        <div id="cpt-area"></div>
        <button id="cpt-tap-btn"></button>
    `;
}

describe('CPTGame: _probit (inverse normal)', () => {
    const g = new CPTGame(makeApp());

    test('probit(0.5) === 0', () => {
        expect(g._probit(0.5)).toBe(0);
    });

    test('probit(0.975) ≈ 1.96', () => {
        expect(g._probit(0.975)).toBeCloseTo(1.96, 2);
    });

    test('probit(0.025) ≈ -1.96', () => {
        expect(g._probit(0.025)).toBeCloseTo(-1.96, 2);
    });

    test('clamps p <= 0 to 0.01', () => {
        expect(g._probit(0)).toBeCloseTo(g._probit(0.01), 5);
    });

    test('clamps p >= 1 to 0.99', () => {
        expect(g._probit(1)).toBeCloseTo(g._probit(0.99), 5);
    });
});

describe('CPTGame: _generateTrialSequence ratios', () => {
    let g;
    beforeEach(() => {
        seedDOM();
        g = new CPTGame(makeApp());
        g._generateTrialSequence();
    });

    test('block size equals BLOCK_TRIALS exactly', () => {
        expect(g.trialSequence.length).toBe(g.BLOCK_TRIALS);
    });

    test('AX count is 20% of block (Math.round)', () => {
        const ax = g.trialSequence.filter(t => t.type === 'AX').length;
        expect(ax).toBe(Math.round(g.BLOCK_TRIALS * g.AX_RATIO));
    });

    test('AX trials have context=A, probe=X', () => {
        for (const t of g.trialSequence.filter(t => t.type === 'AX')) {
            expect(t.context).toBe('A');
            expect(t.probe).toBe('X');
        }
    });

    test('BX trials have probe=X with non-A context', () => {
        for (const t of g.trialSequence.filter(t => t.type === 'BX')) {
            expect(t.probe).toBe('X');
            expect(t.context).not.toBe('A');
        }
    });

    test('AY trials have context=A, probe not X', () => {
        for (const t of g.trialSequence.filter(t => t.type === 'AY')) {
            expect(t.context).toBe('A');
            expect(t.probe).not.toBe('X');
        }
    });
});

describe('CPTGame: _handleInput scoring (probe responses)', () => {
    let g;
    beforeEach(() => {
        seedDOM();
        g = new CPTGame(makeApp());
        g.currentLetter = 'X';
        g.responded = false;
        g.stimulusStart = performance.now() - 300;
    });

    test('responding to X on BX trial = hit + RT', () => {
        g.currentTrialType = 'BX';
        g._handleInput({ type: 'click' });
        expect(g.bxHits).toBe(1);
        expect(g.reactionTimes.length).toBe(1);
        expect(g.axFalseAlarms).toBe(0);
    });

    test('responding to X on AX trial = AX false alarm', () => {
        g.currentTrialType = 'AX';
        g._handleInput({ type: 'click' });
        expect(g.axFalseAlarms).toBe(1);
        expect(g.bxHits).toBe(0);
        expect(g.reactionTimes.length).toBe(0);
    });

    test('responding to a non-X letter = total false alarm (commission)', () => {
        g.currentLetter = 'B';
        g.currentTrialType = 'BY';
        g._handleInput({ type: 'click' });
        expect(g.totalFalseAlarms).toBe(1);
        expect(g.bxHits).toBe(0);
        expect(g.axFalseAlarms).toBe(0);
    });

    test('double-press latched by responded flag', () => {
        g.currentTrialType = 'BX';
        g._handleInput({ type: 'click' });
        g._handleInput({ type: 'click' });
        expect(g.bxHits).toBe(1);
    });

    test('input while paused ignored', () => {
        g.app.gamePaused = true;
        g.currentTrialType = 'BX';
        g._handleInput({ type: 'click' });
        expect(g.bxHits).toBe(0);
    });

    test('non-Space/Enter keydown ignored', () => {
        g.currentTrialType = 'BX';
        g._handleInput({ type: 'keydown', key: 'a', preventDefault() {} });
        expect(g.bxHits).toBe(0);
    });

    test('Space keydown accepted', () => {
        g.currentTrialType = 'BX';
        g._handleInput({ type: 'keydown', key: ' ', preventDefault() {} });
        expect(g.bxHits).toBe(1);
    });
});

describe('CPTGame: _evaluateTrial (post-probe scoring on no-response)', () => {
    let g;
    beforeEach(() => {
        seedDOM();
        g = new CPTGame(makeApp());
        // Place a single trial under cursor: idx-1 is the active trial
        g.trialSequence = [{ type: 'AX', context: 'A', probe: 'X' }];
        g.trialIdx = 1;
    });

    test('AX with no response → correct inhibit', () => {
        g.responded = false;
        g._evaluateTrial();
        expect(g.axCorrectInhibits).toBe(1);
        expect(g.bxMisses).toBe(0);
    });

    test('BX with no response → BX miss', () => {
        g.trialSequence = [{ type: 'BX', context: 'B', probe: 'X' }];
        g.responded = false;
        g._evaluateTrial();
        expect(g.bxMisses).toBe(1);
    });

    test('AY with no response → AY correct reject', () => {
        g.trialSequence = [{ type: 'AY', context: 'A', probe: 'C' }];
        g.responded = false;
        g._evaluateTrial();
        expect(g.ayCorrectRejects).toBe(1);
    });

    test('BY with no response → BY correct reject', () => {
        g.trialSequence = [{ type: 'BY', context: 'B', probe: 'C' }];
        g.responded = false;
        g._evaluateTrial();
        expect(g.byCorrectRejects).toBe(1);
    });

    test('AX with response → no correct-inhibit credit', () => {
        g.responded = true;
        g._evaluateTrial();
        expect(g.axCorrectInhibits).toBe(0);
    });
});

describe('CPTGame: getResults', () => {
    let g;
    beforeEach(() => {
        seedDOM();
        g = new CPTGame(makeApp());
    });

    test('zero trials yields dPrime computed from default 0.5 rates (= 0)', () => {
        const { data } = g.getResults();
        expect(data.dPrime).toBe(0);
        expect(data.accuracy).toBe(0);
        expect(data.totalTrials).toBe(0);
    });

    test('perfect performance produces high d-prime', () => {
        g.bxHits = 16; g.bxMisses = 0;
        g.axFalseAlarms = 0; g.axCorrectInhibits = 16;
        g.ayCorrectRejects = 16; g.byCorrectRejects = 32;
        g.totalTrials = 80;
        g.reactionTimes = [400, 500, 600];
        const { data } = g.getResults();
        expect(data.dPrime).toBeGreaterThan(3);
        expect(data.accuracy).toBe(100);
        expect(data.avgRT).toBe(500);
    });

    test('chance-level (50/50) yields dPrime near zero', () => {
        g.bxHits = 8; g.bxMisses = 8;
        g.axFalseAlarms = 8; g.axCorrectInhibits = 8;
        g.totalTrials = 32;
        const { data } = g.getResults();
        expect(Math.abs(data.dPrime)).toBeLessThan(0.01);
    });
});
