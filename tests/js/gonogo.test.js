import { describe, test, expect, beforeEach, vi } from 'vitest';
import { GoNoGoGame } from '../../js/games/gonogo.js';

function makeApp() {
    return {
        gamePaused: false,
        currentGame: 'gonogo',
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
        <div id="gonogo-hits"></div>
        <div id="gonogo-false-alarms"></div>
        <div id="gonogo-misses"></div>
        <div id="gonogo-rt"></div>
        <div id="gonogo-area">
            <div id="gonogo-circle" class="gonogo-circle"></div>
        </div>
        <button id="gonogo-tap-btn"></button>
    `;
}

describe('GoNoGoGame: _generateTrials', () => {
    let g;
    beforeEach(() => {
        seedDOM();
        g = new GoNoGoGame(makeApp());
    });

    test('produces exactly TOTAL_TRIALS trials', () => {
        g._generateTrials();
        expect(g.trials.length).toBe(g.TOTAL_TRIALS);
    });

    test('all trials are either "go" or "nogo"', () => {
        g._generateTrials();
        for (const t of g.trials) {
            expect(t === 'go' || t === 'nogo').toBe(true);
        }
    });

    test('go ratio is approximately 75% over the block (probabilistic)', () => {
        g._generateTrials();
        const goCount = g.trials.filter(t => t === 'go').length;
        // Loose bounds: with n=120 and p=0.75, ±15% is well within tolerance
        expect(goCount).toBeGreaterThan(g.TOTAL_TRIALS * 0.6);
        expect(goCount).toBeLessThan(g.TOTAL_TRIALS * 0.9);
    });
});

describe('GoNoGoGame: _respond scoring', () => {
    let g;
    beforeEach(() => {
        seedDOM();
        g = new GoNoGoGame(makeApp());
        g._generateTrials();
        // Deterministically control trial[0]
        g.currentTrialIdx = 0;
        g.phase = 'stimulus';
        g.responded = false;
        g.stimulusOnset = performance.now() - 350;
        vi.spyOn(globalThis, 'setTimeout').mockImplementation(() => 0);
    });

    test('responding on a "go" trial → hit + RT recorded', () => {
        g.trials[0] = 'go';
        g._respond();
        expect(g.hits).toBe(1);
        expect(g.falseAlarms).toBe(0);
        expect(g.reactionTimes.length).toBe(1);
    });

    test('responding on a "nogo" trial → false alarm, no RT', () => {
        g.trials[0] = 'nogo';
        g._respond();
        expect(g.falseAlarms).toBe(1);
        expect(g.hits).toBe(0);
        expect(g.reactionTimes.length).toBe(0);
    });

    test('double-press within one trial counts once (latched by responded)', () => {
        g.trials[0] = 'go';
        g._respond();
        g._respond();
        expect(g.hits).toBe(1);
        expect(g.reactionTimes.length).toBe(1);
    });

    test('response while paused is ignored', () => {
        g.trials[0] = 'go';
        g.app.gamePaused = true;
        g._respond();
        expect(g.hits).toBe(0);
    });

    test('response in idle/done phase is ignored', () => {
        g.trials[0] = 'go';
        g.phase = 'done';
        g._respond();
        expect(g.hits).toBe(0);
        g.phase = 'idle';
        g._respond();
        expect(g.hits).toBe(0);
    });

    test('response is accepted during isi phase too', () => {
        g.trials[0] = 'go';
        g.phase = 'isi';
        g._respond();
        expect(g.hits).toBe(1);
    });
});

describe('GoNoGoGame: _endStimulus omissions / correct rejections', () => {
    let g;
    beforeEach(() => {
        seedDOM();
        g = new GoNoGoGame(makeApp());
        g._generateTrials();
        g.currentTrialIdx = 0;
        g.phase = 'stimulus';
        g.responded = false;
        vi.spyOn(globalThis, 'setTimeout').mockImplementation(() => 0);
    });

    test('no response on go trial → miss', () => {
        g.trials[0] = 'go';
        g._endStimulus();
        expect(g.misses).toBe(1);
        expect(g.correctRejections).toBe(0);
    });

    test('no response on nogo trial → correct rejection', () => {
        g.trials[0] = 'nogo';
        g._endStimulus();
        expect(g.correctRejections).toBe(1);
        expect(g.misses).toBe(0);
    });

    test('response present on go → not a miss', () => {
        g.trials[0] = 'go';
        g.responded = true;
        g._endStimulus();
        expect(g.misses).toBe(0);
    });
});

describe('GoNoGoGame: _rtSD', () => {
    let g;
    beforeEach(() => {
        seedDOM();
        g = new GoNoGoGame(makeApp());
    });

    test('fewer than 2 samples returns 0', () => {
        g.reactionTimes = [];
        expect(g._rtSD()).toBe(0);
        g.reactionTimes = [400];
        expect(g._rtSD()).toBe(0);
    });

    test('constant RTs yield SD of 0', () => {
        g.reactionTimes = [400, 400, 400, 400];
        expect(g._rtSD()).toBe(0);
    });

    test('sample SD (Bessel n-1) of [400,500] is 71 rounded', () => {
        // mean=450, variance = ((50)^2 + (50)^2)/1 = 5000, sd ≈ 70.71 → 71
        g.reactionTimes = [400, 500];
        expect(g._rtSD()).toBe(71);
    });
});

describe('GoNoGoGame: getResults', () => {
    let g;
    beforeEach(() => {
        seedDOM();
        g = new GoNoGoGame(makeApp());
        g._generateTrials();
    });

    test('zero trials returns 0 metrics', () => {
        g.currentTrialIdx = -1;
        g.trials = [];
        const { data } = g.getResults();
        expect(data.accuracy).toBe(0);
        expect(data.commissionRate).toBe(0);
        expect(data.omissionRate).toBe(0);
        expect(data.avgRT).toBe(0);
    });

    test('commissionRate = falseAlarms / nogoTrials', () => {
        // Build a 10-trial deterministic mix: 6 go + 4 nogo
        g.trials = ['go','go','go','go','go','go','nogo','nogo','nogo','nogo'];
        g.currentTrialIdx = 9; // totalTrials = 10
        g.hits = 6; g.misses = 0;
        g.falseAlarms = 2; g.correctRejections = 2;
        g.reactionTimes = [400, 500, 600];
        const { data } = g.getResults();
        expect(data.totalTrials).toBe(10);
        // accuracy = (6 + 2) / 10 = 80%
        expect(data.accuracy).toBe(80);
        // commission = 2 / 4 = 50%
        expect(data.commissionRate).toBe(50);
        // omission = 0 / 6 = 0%
        expect(data.omissionRate).toBe(0);
        expect(data.avgRT).toBe(500);
    });

    test('all hits and correct rejections → 100% accuracy', () => {
        g.trials = ['go','go','nogo','nogo'];
        g.currentTrialIdx = 3;
        g.hits = 2; g.correctRejections = 2;
        g.falseAlarms = 0; g.misses = 0;
        const { data } = g.getResults();
        expect(data.accuracy).toBe(100);
    });
});
