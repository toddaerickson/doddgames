import { describe, test, expect, beforeEach, vi } from 'vitest';
import { HiddenFiguresGame } from '../../js/games/hidden-figures.js';

function makeApp() {
    return {
        gamePaused: false,
        currentGame: 'hidden-figures',
        audio: {
            playCorrect: vi.fn(),
            playWrong: vi.fn(),
            haptic: vi.fn(),
        },
    };
}

function seedDOM() {
    document.body.innerHTML = `
        <div id="hf-trial"></div>
        <div id="hf-correct"></div>
        <div id="hf-accuracy"></div>
        <div id="hf-rt"></div>
        <div id="hf-target"></div>
        <button id="hf-c0" data-idx="0"></button>
        <button id="hf-c1" data-idx="1"></button>
        <button id="hf-c2" data-idx="2"></button>
        <button id="hf-c3" data-idx="3"></button>
    `;
}

describe('HiddenFiguresGame: candidate construction', () => {
    let g;
    beforeEach(() => {
        seedDOM();
        g = new HiddenFiguresGame(makeApp());
        g.currentTarget = g.TARGETS[0];
    });

    test('a candidate built with includeTarget=true contains the target polygon', () => {
        const polys = g._buildCandidate(true);
        expect(polys).toContain(g.currentTarget);
    });

    test('a candidate built with includeTarget=false omits the target polygon', () => {
        for (let i = 0; i < 30; i++) {
            const polys = g._buildCandidate(false);
            expect(polys).not.toContain(g.currentTarget);
        }
    });

    test('a candidate has between 2 and 4 polygons total', () => {
        for (let i = 0; i < 30; i++) {
            const polys = g._buildCandidate(Math.random() < 0.5);
            expect(polys.length).toBeGreaterThanOrEqual(2);
            expect(polys.length).toBeLessThanOrEqual(4);
        }
    });

    test('_sample returns the requested count without duplicates', () => {
        const out = g._sample(g.DISTRACTORS, 3);
        expect(out.length).toBe(3);
        expect(new Set(out).size).toBe(3);
    });
});

describe('HiddenFiguresGame: response scoring', () => {
    let g;
    beforeEach(() => {
        seedDOM();
        g = new HiddenFiguresGame(makeApp());
        g.phase = 'stimulus';
        g.stimulusOnset = performance.now() - 500;
        g.currentTarget = g.TARGETS[0];
        vi.spyOn(globalThis, 'setTimeout').mockImplementation(() => 0);
    });

    test('clicking the correct candidate increments correct and trials', () => {
        g.correctIdx = 2;
        g._respond(2);
        expect(g.trials).toBe(1);
        expect(g.correct).toBe(1);
    });

    test('clicking a wrong candidate increments trials only', () => {
        g.correctIdx = 1;
        g._respond(3);
        expect(g.trials).toBe(1);
        expect(g.correct).toBe(0);
    });

    test('response outside stimulus phase is ignored', () => {
        g.correctIdx = 0;
        g.phase = 'feedback';
        g._respond(0);
        expect(g.trials).toBe(0);
    });

    test('response while paused is ignored', () => {
        g.app.gamePaused = true;
        g.correctIdx = 0;
        g._respond(0);
        expect(g.trials).toBe(0);
    });

    test('out-of-range idx is ignored', () => {
        g.correctIdx = 0;
        g._respond(-1);
        g._respond(4);
        expect(g.trials).toBe(0);
    });

    test('RT is accumulated on each scored response', () => {
        g.correctIdx = 0;
        g._respond(0);
        expect(g.rtSum).toBeGreaterThan(0);
    });
});

describe('HiddenFiguresGame: getResults', () => {
    let g;
    beforeEach(() => {
        seedDOM();
        g = new HiddenFiguresGame(makeApp());
    });

    test('zero trials yields zero accuracy', () => {
        const { data } = g.getResults();
        expect(data.accuracy).toBe(0);
        expect(data.totalTrials).toBe(0);
        expect(data.meanRT).toBe(0);
    });

    test('three of four correct yields 75% accuracy', () => {
        g.trials = 4;
        g.correct = 3;
        g.rtSum = 4 * 1200;
        const { data, displayText } = g.getResults();
        expect(data.accuracy).toBe(75);
        expect(data.meanRT).toBe(1200);
        expect(displayText).toMatch(/75%/);
        expect(displayText).toMatch(/3\/4/);
    });
});
