import { describe, test, expect, beforeEach, vi } from 'vitest';
import { CardSortGame } from '../../js/games/card-sort.js';

function makeApp() {
    return {
        gamePaused: false,
        currentGame: 'card-sort',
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
        <div id="cardsort-references"></div>
        <div id="cardsort-stimulus"></div>
        <div id="cardsort-feedback"></div>
        <div id="cardsort-categories"></div>
        <div id="cardsort-errors"></div>
        <div id="cardsort-persev"></div>
    `;
}

describe('CardSortGame: rule order generation', () => {
    let g;
    beforeEach(() => {
        seedDOM();
        g = new CardSortGame(makeApp());
    });

    test('ruleOrder has 12 entries (3 rules x 4 cycles)', () => {
        g._generateRuleOrder();
        expect(g.ruleOrder.length).toBe(12);
    });

    test('ruleOrder contains only valid rule names', () => {
        g._generateRuleOrder();
        for (const r of g.ruleOrder) {
            expect(['color', 'shape', 'count']).toContain(r);
        }
    });

    test('initial 3 rules cycle repeats for 4 cycles', () => {
        g._generateRuleOrder();
        const firstCycle = g.ruleOrder.slice(0, 3);
        for (let i = 0; i < 4; i++) {
            expect(g.ruleOrder.slice(i * 3, i * 3 + 3)).toEqual(firstCycle);
        }
    });

    test('initial cycle uses each rule exactly once', () => {
        g._generateRuleOrder();
        const firstCycle = g.ruleOrder.slice(0, 3);
        expect(new Set(firstCycle)).toEqual(new Set(['color', 'shape', 'count']));
    });
});

describe('CardSortGame: click handler - correct/wrong scoring', () => {
    let g;
    let refEls;

    beforeEach(() => {
        seedDOM();
        g = new CardSortGame(makeApp());
        // Set up rule order and references manually to skip init's _nextStimulus
        g.ruleOrder = ['color', 'shape', 'count', 'color', 'shape', 'count',
                       'color', 'shape', 'count', 'color', 'shape', 'count'];
        g.ruleIdx = 0;
        g.currentRule = 'color';
        // Build 4 reference card DOM elements with data-idx
        const container = document.getElementById('cardsort-references');
        for (let i = 0; i < 4; i++) {
            const el = document.createElement('div');
            el.className = 'cardsort-card cardsort-ref';
            el.dataset.idx = i;
            container.appendChild(el);
        }
        refEls = container.querySelectorAll('.cardsort-ref');
        // Stimulus matches reference 0 on color, ref 1 on shape, ref 2 on count
        // Reference cards: { color:0, shape:0, count:0 }, { color:1, shape:1, count:1 }, etc.
        // So stimulus { color:0, shape:1, count:2 } matches ref0 on color, ref1 on shape, ref2 on count
        g.stimulusCard = { color: 0, shape: 1, count: 2 };
        g.locked = false;
        vi.spyOn(globalThis, 'setTimeout').mockImplementation(() => 0);
    });

    test('clicking reference matching current rule (color) is correct', () => {
        const e = { target: refEls[0] };
        g._clickHandler(e);
        expect(g.consecutiveCorrect).toBe(1);
        expect(g.totalErrors).toBe(0);
        expect(g.app.audio.playCorrect).toHaveBeenCalled();
    });

    test('clicking reference NOT matching current rule is wrong and resets streak', () => {
        g.consecutiveCorrect = 5;
        const e = { target: refEls[2] }; // matches on count, not color
        g._clickHandler(e);
        expect(g.totalErrors).toBe(1);
        expect(g.consecutiveCorrect).toBe(0);
        expect(g.app.audio.playWrong).toHaveBeenCalled();
    });

    test('click while locked is ignored', () => {
        g.locked = true;
        const e = { target: refEls[0] };
        g._clickHandler(e);
        expect(g.consecutiveCorrect).toBe(0);
        expect(g.totalErrors).toBe(0);
    });
});

describe('CardSortGame: rule shifting after CONSECUTIVE_TO_SHIFT', () => {
    let g;
    let refEls;

    beforeEach(() => {
        seedDOM();
        g = new CardSortGame(makeApp());
        g.ruleOrder = ['color', 'shape', 'count', 'color', 'shape', 'count',
                       'color', 'shape', 'count', 'color', 'shape', 'count'];
        g.ruleIdx = 0;
        g.currentRule = 'color';
        g.consecutiveCorrect = g.CONSECUTIVE_TO_SHIFT - 1; // one shy
        const container = document.getElementById('cardsort-references');
        for (let i = 0; i < 4; i++) {
            const el = document.createElement('div');
            el.className = 'cardsort-card cardsort-ref';
            el.dataset.idx = i;
            container.appendChild(el);
        }
        refEls = container.querySelectorAll('.cardsort-ref');
        g.stimulusCard = { color: 0, shape: 1, count: 2 };
        vi.spyOn(globalThis, 'setTimeout').mockImplementation(() => 0);
    });

    test('hitting threshold triggers rule shift and category increment', () => {
        g.locked = false;
        const e = { target: refEls[0] };
        g._clickHandler(e);
        expect(g.categoriesCompleted).toBe(1);
        expect(g.previousRule).toBe('color');
        expect(g.currentRule).toBe('shape');
        expect(g.ruleIdx).toBe(1);
        expect(g.consecutiveCorrect).toBe(0); // reset after shift
    });

    test('ruleIdx wraps back to 0 after exhausting ruleOrder', () => {
        g.ruleIdx = g.ruleOrder.length - 1;
        g.currentRule = g.ruleOrder[g.ruleIdx];
        // Adjust stimulus to match current rule
        // currentRule is whatever ruleOrder[11] is — match on it via ref index 0
        g.stimulusCard = { color: 0, shape: 0, count: 0 };
        g.consecutiveCorrect = g.CONSECUTIVE_TO_SHIFT - 1;
        g.locked = false;
        const e = { target: refEls[0] };
        g._clickHandler(e);
        // After hitting threshold ruleIdx++ then wraps
        expect(g.ruleIdx).toBe(0);
        expect(g.currentRule).toBe(g.ruleOrder[0]);
    });
});

describe('CardSortGame: perseverative error detection', () => {
    let g;
    let refEls;

    beforeEach(() => {
        seedDOM();
        g = new CardSortGame(makeApp());
        g.ruleOrder = ['color', 'shape', 'count'];
        g.ruleIdx = 1;
        g.currentRule = 'shape';
        g.previousRule = 'color'; // previously the rule was color
        const container = document.getElementById('cardsort-references');
        for (let i = 0; i < 4; i++) {
            const el = document.createElement('div');
            el.className = 'cardsort-card cardsort-ref';
            el.dataset.idx = i;
            container.appendChild(el);
        }
        refEls = container.querySelectorAll('.cardsort-ref');
        // Stimulus matches ref0 on color (the OLD rule), ref1 on shape (the NEW rule)
        g.stimulusCard = { color: 0, shape: 1, count: 2 };
        vi.spyOn(globalThis, 'setTimeout').mockImplementation(() => 0);
    });

    test('wrong response that matches OLD rule is a perseverative error', () => {
        g.locked = false;
        // Click ref0 — matches on color (old rule) but NOT shape (current)
        const e = { target: refEls[0] };
        g._clickHandler(e);
        expect(g.totalErrors).toBe(1);
        expect(g.perseverativeErrors).toBe(1);
    });

    test('wrong response that does NOT match old rule is NOT perseverative', () => {
        g.locked = false;
        // Click ref2 — matches on count, not color or shape
        const e = { target: refEls[2] };
        g._clickHandler(e);
        expect(g.totalErrors).toBe(1);
        expect(g.perseverativeErrors).toBe(0);
    });

    test('errors before any rule shift cannot be perseverative (previousRule=null)', () => {
        g.previousRule = null;
        g.locked = false;
        const e = { target: refEls[2] };
        g._clickHandler(e);
        expect(g.totalErrors).toBe(1);
        expect(g.perseverativeErrors).toBe(0);
    });
});

describe('CardSortGame: getResults', () => {
    let g;
    beforeEach(() => {
        seedDOM();
        g = new CardSortGame(makeApp());
    });

    test('fresh game yields zero metrics', () => {
        const { data } = g.getResults();
        expect(data.categoriesCompleted).toBe(0);
        expect(data.totalErrors).toBe(0);
        expect(data.perseverativeErrors).toBe(0);
    });

    test('reports tallies in displayText', () => {
        g.categoriesCompleted = 4;
        g.totalErrors = 7;
        g.perseverativeErrors = 3;
        const { data, displayText } = g.getResults();
        expect(data.categoriesCompleted).toBe(4);
        expect(data.perseverativeErrors).toBe(3);
        expect(displayText).toMatch(/4 categories/);
        expect(displayText).toMatch(/7 errors/);
        expect(displayText).toMatch(/3 perseverative/);
    });
});
