import { describe, test, expect, beforeEach, vi } from 'vitest';
import { TrailsAGame } from '../../js/games/trails-a.js';

function makeApp() {
    return {
        gamePaused: false,
        currentGame: 'trails-a',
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
        <canvas id="trails-a-canvas"></canvas>
        <div id="trails-a-num"></div>
        <div id="trails-a-best"></div>
        <div id="trails-a-errors"></div>
    `;
}

describe('TrailsAGame: circle generation', () => {
    let g;
    beforeEach(() => {
        seedDOM();
        g = new TrailsAGame(makeApp());
        // _generateCircles doesn't touch ctx, so safe to call without init
        g._generateCircles();
    });

    test('generates exactly NUM_CIRCLES (25) circles', () => {
        expect(g.circles.length).toBe(25);
    });

    test('circles are numbered 1..25 with no duplicates', () => {
        const nums = g.circles.map(c => c.num).sort((a, b) => a - b);
        expect(nums).toEqual(Array.from({ length: 25 }, (_, i) => i + 1));
    });

    test('all circles start unfound', () => {
        for (const c of g.circles) {
            expect(c.found).toBe(false);
        }
    });

    test('circles fit within canvas with padding', () => {
        const pad = g.RADIUS + 10;
        for (const c of g.circles) {
            expect(c.x).toBeGreaterThanOrEqual(pad);
            expect(c.x).toBeLessThanOrEqual(g.CANVAS_W - pad);
            expect(c.y).toBeGreaterThanOrEqual(pad);
            expect(c.y).toBeLessThanOrEqual(g.CANVAS_H - pad);
        }
    });

    test('nextTarget resets to 1 after generation', () => {
        g.nextTarget = 17;
        g._generateCircles();
        expect(g.nextTarget).toBe(1);
    });
});

describe('TrailsAGame: _processClick scoring', () => {
    let g;
    beforeEach(() => {
        seedDOM();
        g = new TrailsAGame(makeApp());
        // Replace ctx with a noop stub so _draw / _flashError don't crash
        g.ctx = {
            beginPath: vi.fn(), arc: vi.fn(), fill: vi.fn(), stroke: vi.fn(),
            fillRect: vi.fn(), fillText: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn(),
            scale: vi.fn(),
            fillStyle: '', strokeStyle: '', lineWidth: 0, font: '',
            textAlign: '', textBaseline: '',
        };
        // Place known circles for deterministic hit-testing
        g.circles = [
            { num: 1, x: 100, y: 100, found: false },
            { num: 2, x: 200, y: 200, found: false },
            { num: 3, x: 300, y: 300, found: false },
        ];
        g.NUM_CIRCLES = 3; // shorten for completion tests
        g.nextTarget = 1;
        g.trailStart = performance.now();
        vi.spyOn(globalThis, 'setTimeout').mockImplementation(() => 0);
    });

    test('correct click advances nextTarget and marks circle found', () => {
        g._processClick(100, 100);
        expect(g.nextTarget).toBe(2);
        expect(g.circles[0].found).toBe(true);
        expect(g.app.audio.playCorrect).toHaveBeenCalled();
    });

    test('clicking the wrong circle increments errorCount but not nextTarget', () => {
        g._processClick(200, 200); // clicks #2 when #1 expected
        expect(g.errorCount).toBe(1);
        expect(g.nextTarget).toBe(1);
        expect(g.circles[1].found).toBe(false);
        expect(g.app.audio.playWrong).toHaveBeenCalled();
    });

    test('click outside any circle is ignored', () => {
        g._processClick(500, 450);
        expect(g.errorCount).toBe(0);
        expect(g.nextTarget).toBe(1);
    });

    test('completing all circles increments trailsCompleted and records bestTime', () => {
        g.trailStart = performance.now() - 2000;
        g._processClick(100, 100); // 1
        g._processClick(200, 200); // 2
        g._processClick(300, 300); // 3 -> trail complete
        expect(g.trailsCompleted).toBe(1);
        expect(g.bestTime).toBeGreaterThan(0);
        expect(g.bestTime).toBeLessThan(Infinity);
    });

    test('already-found circle is skipped by hit-testing', () => {
        g.circles[0].found = true;
        g._processClick(100, 100);
        expect(g.errorCount).toBe(0);
        expect(g.nextTarget).toBe(1);
    });
});

describe('TrailsAGame: getResults', () => {
    let g;
    beforeEach(() => {
        seedDOM();
        g = new TrailsAGame(makeApp());
    });

    test('no trails completed yields bestTime sentinel 999 and dash display', () => {
        const { data, displayText } = g.getResults();
        expect(data.bestTime).toBe(999);
        expect(data.trailsCompleted).toBe(0);
        expect(displayText).toMatch(/Best: --/);
    });

    test('formats bestTime to one decimal place', () => {
        g.trailsCompleted = 2;
        g.errorCount = 1;
        g.bestTime = 23.456;
        const { data, displayText } = g.getResults();
        expect(data.bestTime).toBe(23.5);
        expect(displayText).toMatch(/23\.5s/);
        expect(displayText).toMatch(/2 trails/);
        expect(displayText).toMatch(/1 errors/);
    });
});
