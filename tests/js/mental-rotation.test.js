import { describe, test, expect, beforeEach, vi } from 'vitest';
import { MentalRotationGame, shapeCenter } from '../../js/games/mental-rotation.js';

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

// ── Chirality verifier ───────────────────────────────────────────────────
// A shape is chiral iff its mirror is not equivalent to any rotation of
// itself. Equivalence here is vertex-set equality with float tolerance,
// since polygons trace the same outline under any starting vertex or
// winding direction.

function parsePolygon(pointsStr) {
    return pointsStr.split(/\s+/).filter(Boolean).map(p => p.split(',').map(Number));
}

function mirrorAcrossX(verts, cx) {
    return verts.map(([x, y]) => [2 * cx - x, y]);
}

function rotatePoints(verts, angleDeg, [cx, cy]) {
    const rad = (angleDeg * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    return verts.map(([x, y]) => {
        const dx = x - cx;
        const dy = y - cy;
        return [cx + dx * cos - dy * sin, cy + dx * sin + dy * cos];
    });
}

function canonicalSet(verts, eps = 0.01) {
    return verts
        .map(([x, y]) => [Math.round(x / eps) * eps, Math.round(y / eps) * eps])
        .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
}

function setsClose(a, b, tol = 0.5) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
        if (Math.abs(a[i][0] - b[i][0]) > tol) return false;
        if (Math.abs(a[i][1] - b[i][1]) > tol) return false;
    }
    return true;
}

function isChiral(pointsStr) {
    const verts = parsePolygon(pointsStr);
    const [cx, cy] = shapeCenter(pointsStr);
    const mirror = canonicalSet(mirrorAcrossX(verts, cx));
    // Sweep at fine angle granularity (5°) to catch near-symmetric cases.
    for (let angle = 0; angle < 360; angle += 5) {
        const rotated = canonicalSet(rotatePoints(verts, angle, [cx, cy]));
        if (setsClose(mirror, rotated)) return false;
    }
    return true;
}

// ── Shape library chirality ─────────────────────────────────────────────

describe('MentalRotationGame: shape library is fully chiral', () => {
    const g = new MentalRotationGame(makeApp());

    test('library has at least 14 shapes', () => {
        expect(g.SHAPES.length).toBeGreaterThanOrEqual(14);
    });

    for (const [i, shape] of g.SHAPES.entries()) {
        test(`shape #${i} is chiral`, () => {
            expect(isChiral(shape)).toBe(true);
        });
    }

    test('shapeCenter is the bounding-box midpoint', () => {
        const [cx, cy] = shapeCenter('10,20 30,20 30,80 90,80');
        expect(cx).toBe(50);  // (10 + 90) / 2
        expect(cy).toBe(50);  // (20 + 80) / 2
    });

    test('CENTERS array matches SHAPES length and content', () => {
        expect(g.CENTERS.length).toBe(g.SHAPES.length);
        for (let i = 0; i < g.SHAPES.length; i++) {
            const [cx, cy] = shapeCenter(g.SHAPES[i]);
            expect(g.CENTERS[i]).toEqual([cx, cy]);
        }
    });
});

// ── Existing response-scoring tests ─────────────────────────────────────

describe('MentalRotationGame: response scoring', () => {
    let g;
    beforeEach(() => {
        seedDOM();
        g = new MentalRotationGame(makeApp());
        g.phase = 'stimulus';
        g.stimulusOnset = performance.now() - 400;
        g.currentShape = g.SHAPES[0];
        g.currentCenter = g.CENTERS[0];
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
            expect(g.currentCenter).toHaveLength(2);
        }
    });
});
