import { describe, test, expect, beforeEach, vi } from 'vitest';
import { MentalRotationGame } from '../../js/games/mental-rotation.js';

function makeApp() {
    return {
        gamePaused: false,
        currentGame: 'mental-rotation',
        audio: {
            playCorrect: vi.fn(),
            playWrong: vi.fn(),
            haptic: vi.fn(),
        },
    };
}

function seedDOM() {
    document.body.innerHTML = `
        <div id="mrot-trial"></div>
        <div id="mrot-correct"></div>
        <div id="mrot-accuracy"></div>
        <div id="mrot-rt"></div>
        <div id="mrot-board">
            <div id="mrot-reference"></div>
            <div id="mrot-test"></div>
        </div>
        <button id="mrot-same-btn"></button>
        <button id="mrot-mirror-btn"></button>
    `;
}

describe('MentalRotationGame: response scoring', () => {
    let g;
    beforeEach(() => {
        seedDOM();
        g = new MentalRotationGame(makeApp());
        g.phase = 'stimulus';
        g.stimulusOnset = performance.now() - 400;
        g.currentShape = g.SHAPES[0];
        g.currentAngle = 90;
        vi.spyOn(globalThis, 'setTimeout').mockImplementation(() => 0);
    });

    test('correct "same" on a non-mirror trial scores correct', () => {
        g.currentMirror = false;
        g._respond('same');
        expect(g.trials).toBe(1);
        expect(g.correct).toBe(1);
    });

    test('correct "mirror" on a mirror trial scores correct', () => {
        g.currentMirror = true;
        g._respond('mirror');
        expect(g.trials).toBe(1);
        expect(g.correct).toBe(1);
    });

    test('"same" on a mirror trial scores wrong', () => {
        g.currentMirror = true;
        g._respond('same');
        expect(g.trials).toBe(1);
        expect(g.correct).toBe(0);
    });

    test('"mirror" on a non-mirror trial scores wrong', () => {
        g.currentMirror = false;
        g._respond('mirror');
        expect(g.trials).toBe(1);
        expect(g.correct).toBe(0);
    });

    test('response outside stimulus phase is ignored', () => {
        g.phase = 'feedback';
        g.currentMirror = false;
        g._respond('same');
        expect(g.trials).toBe(0);
    });

    test('response while paused is ignored', () => {
        g.app.gamePaused = true;
        g.currentMirror = false;
        g._respond('same');
        expect(g.trials).toBe(0);
    });

    test('RT is accumulated and bucketed by angle', () => {
        g.currentMirror = false;
        g.currentAngle = 60;
        g._respond('same');
        expect(g.rtSum).toBeGreaterThan(0);
        expect(g.rtByAngle[60].n).toBe(1);
        expect(g.rtByAngle[60].sum).toBeGreaterThan(0);
        expect(g.rtByAngle[30].n).toBe(0);
    });
});

describe('MentalRotationGame: Shepard slope (RT vs angle)', () => {
    let g;
    beforeEach(() => {
        seedDOM();
        g = new MentalRotationGame(makeApp());
    });

    test('empty data returns slope 0', () => {
        expect(g._rtSlope()).toBe(0);
    });

    test('single bucket returns slope 0', () => {
        g.rtByAngle[90] = { n: 1, sum: 800 };
        expect(g._rtSlope()).toBe(0);
    });

    test('linearly rising RT with angle yields positive slope', () => {
        // 30→600, 60→700, 90→800, 120→900, 150→1000, 180→1100  → slope = 100/30
        for (const [a, ms] of [[30, 600], [60, 700], [90, 800], [120, 900], [150, 1000], [180, 1100]]) {
            g.rtByAngle[a] = { n: 1, sum: ms };
        }
        const slope = g._rtSlope();
        expect(slope).toBeGreaterThan(3);
        expect(slope).toBeLessThan(4);
    });

    test('flat RT across angles yields slope ~0', () => {
        for (const a of g.ANGLES) {
            g.rtByAngle[a] = { n: 1, sum: 800 };
        }
        expect(Math.abs(g._rtSlope())).toBeLessThan(1e-6);
    });
});

describe('MentalRotationGame: getResults', () => {
    let g;
    beforeEach(() => {
        seedDOM();
        g = new MentalRotationGame(makeApp());
    });

    test('zero trials returns zeros and null per-angle buckets', () => {
        const { data } = g.getResults();
        expect(data.accuracy).toBe(0);
        expect(data.totalTrials).toBe(0);
        expect(data.meanRT).toBe(0);
        expect(Object.values(data.rtByAngle).every(v => v === null)).toBe(true);
    });

    test('reports per-angle mean RT where data exists', () => {
        g.trials = 4;
        g.correct = 3;
        g.rtSum = 4 * 750;
        g.rtByAngle[30] = { n: 2, sum: 1200 };
        g.rtByAngle[180] = { n: 2, sum: 1800 };
        const { data } = g.getResults();
        expect(data.accuracy).toBe(75);
        expect(data.meanRT).toBe(750);
        expect(data.rtByAngle[30]).toBe(600);
        expect(data.rtByAngle[180]).toBe(900);
        expect(data.rtByAngle[60]).toBeNull();
    });

    test('displayText surfaces accuracy, count, mean RT, slope', () => {
        g.trials = 10;
        g.correct = 8;
        g.rtSum = 10 * 720;
        for (const a of g.ANGLES) g.rtByAngle[a] = { n: 1, sum: 600 + (a - 30) * 3 };
        const { displayText } = g.getResults();
        expect(displayText).toMatch(/80%/);
        expect(displayText).toMatch(/8\/10/);
        expect(displayText).toMatch(/720ms/);
        expect(displayText).toMatch(/slope/);
    });
});

describe('MentalRotationGame: trial setup randomness', () => {
    test('picks shape from library and angle from canonical set', () => {
        seedDOM();
        const g = new MentalRotationGame(makeApp());
        vi.spyOn(globalThis, 'setTimeout').mockImplementation(() => 0);
        for (let i = 0; i < 50; i++) {
            g._nextTrial();
            expect(g.SHAPES).toContain(g.currentShape);
            expect(g.ANGLES).toContain(g.currentAngle);
            expect(typeof g.currentMirror).toBe('boolean');
        }
    });
});
