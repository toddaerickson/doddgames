import { describe, test, expect, beforeEach, vi } from 'vitest';
import { TrailsBGame } from '../../js/games/trails-b.js';

function makeApp() {
    return {
        gamePaused: false,
        currentGame: 'trails-b',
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
        <canvas id="trails-b-canvas"></canvas>
        <div id="trails-b-num"></div>
        <div id="trails-b-best"></div>
        <div id="trails-b-errors"></div>
        <div id="trails-b-next-target"></div>
    `;
}

describe('TrailsBGame: sequence construction', () => {
    let g;
    beforeEach(() => {
        seedDOM();
        g = new TrailsBGame(makeApp());
        g._buildSequence();
    });

    test('sequence interleaves numbers and letters: 1,A,2,B,...,12,L,13', () => {
        expect(g.sequence.length).toBe(25); // 13 numbers + 12 letters
        expect(g.sequence[0]).toBe('1');
        expect(g.sequence[1]).toBe('A');
        expect(g.sequence[2]).toBe('2');
        expect(g.sequence[3]).toBe('B');
        expect(g.sequence[g.sequence.length - 1]).toBe('13');
        expect(g.sequence[g.sequence.length - 2]).toBe('L');
    });

    test('all 13 numbers (as strings) are present', () => {
        for (let n = 1; n <= 13; n++) {
            expect(g.sequence).toContain(String(n));
        }
    });

    test('all 12 letters A-L are present', () => {
        for (const l of 'ABCDEFGHIJKL'.split('')) {
            expect(g.sequence).toContain(l);
        }
    });
});

describe('TrailsBGame: circle generation', () => {
    let g;
    beforeEach(() => {
        seedDOM();
        g = new TrailsBGame(makeApp());
        g._buildSequence();
        g._generateCircles();
    });

    test('generates 25 circles total', () => {
        expect(g.circles.length).toBe(25);
    });

    test('has exactly 13 number circles and 12 letter circles', () => {
        const numbers = g.circles.filter(c => !c.isLetter);
        const letters = g.circles.filter(c => c.isLetter);
        expect(numbers.length).toBe(13);
        expect(letters.length).toBe(12);
    });

    test('labels are unique', () => {
        const labels = g.circles.map(c => c.label);
        expect(new Set(labels).size).toBe(25);
    });

    test('all circles fit within canvas padding', () => {
        const pad = g.RADIUS + 10;
        for (const c of g.circles) {
            expect(c.x).toBeGreaterThanOrEqual(pad);
            expect(c.x).toBeLessThanOrEqual(g.CANVAS_W - pad);
            expect(c.y).toBeGreaterThanOrEqual(pad);
            expect(c.y).toBeLessThanOrEqual(g.CANVAS_H - pad);
        }
    });
});

describe('TrailsBGame: _processClick alternating logic', () => {
    let g;
    beforeEach(() => {
        seedDOM();
        g = new TrailsBGame(makeApp());
        g._buildSequence();
        g.ctx = {
            beginPath: vi.fn(), arc: vi.fn(), fill: vi.fn(), stroke: vi.fn(),
            fillRect: vi.fn(), fillText: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn(),
            scale: vi.fn(),
            fillStyle: '', strokeStyle: '', lineWidth: 0, font: '',
            textAlign: '', textBaseline: '',
        };
        // Deterministic placement: place '1' at (100,100), 'A' at (200,200), '2' at (300,300)
        g.circles = [
            { label: '1', x: 100, y: 100, found: false, isLetter: false },
            { label: 'A', x: 200, y: 200, found: false, isLetter: true },
            { label: '2', x: 300, y: 300, found: false, isLetter: false },
            { label: 'B', x: 400, y: 400, found: false, isLetter: true },
        ];
        g.nextIdx = 0;
        g.trailStart = performance.now();
        vi.spyOn(globalThis, 'setTimeout').mockImplementation(() => 0);
    });

    test('correct first click on "1" advances nextIdx', () => {
        g._processClick(100, 100);
        expect(g.nextIdx).toBe(1);
        expect(g.circles[0].found).toBe(true);
        expect(g.app.audio.playCorrect).toHaveBeenCalled();
    });

    test('clicking "2" before "A" is an error', () => {
        g._processClick(100, 100); // 1 OK
        g._processClick(300, 300); // 2 instead of A -> wrong
        expect(g.errorCount).toBe(1);
        expect(g.nextIdx).toBe(1);
        expect(g.circles[2].found).toBe(false);
    });

    test('correct alternating sequence 1,A,2,B advances through nextIdx', () => {
        g._processClick(100, 100); // 1
        g._processClick(200, 200); // A
        g._processClick(300, 300); // 2
        g._processClick(400, 400); // B
        expect(g.nextIdx).toBe(4);
        expect(g.errorCount).toBe(0);
    });

    test('click outside any circle is ignored', () => {
        g._processClick(600, 480);
        expect(g.errorCount).toBe(0);
        expect(g.nextIdx).toBe(0);
    });

    test('completing the full sequence increments trailsCompleted', () => {
        // Trim sequence + circles to a quick 2-step trail for the test
        g.sequence = ['1', 'A'];
        g.circles = [
            { label: '1', x: 100, y: 100, found: false, isLetter: false },
            { label: 'A', x: 200, y: 200, found: false, isLetter: true },
        ];
        g.nextIdx = 0;
        g.trailStart = performance.now() - 1000;
        g._processClick(100, 100);
        g._processClick(200, 200);
        expect(g.trailsCompleted).toBe(1);
        expect(g.bestTime).toBeGreaterThan(0);
        expect(g.bestTime).toBeLessThan(Infinity);
    });
});

describe('TrailsBGame: getResults', () => {
    let g;
    beforeEach(() => {
        seedDOM();
        g = new TrailsBGame(makeApp());
    });

    test('no trails completed yields bestTime sentinel 999', () => {
        const { data, displayText } = g.getResults();
        expect(data.bestTime).toBe(999);
        expect(data.trailsCompleted).toBe(0);
        expect(displayText).toMatch(/Best: --/);
    });

    test('formats bestTime and totals', () => {
        g.trailsCompleted = 2;
        g.errorCount = 3;
        g.bestTime = 45.678;
        const { data, displayText, summary } = g.getResults();
        expect(data.bestTime).toBe(45.7);
        expect(displayText).toMatch(/2 trails/);
        expect(displayText).toMatch(/3 errors/);
        expect(displayText).toMatch(/45\.7s/);
        expect(summary).toMatch(/B.{1,3}A difference/);
    });
});
