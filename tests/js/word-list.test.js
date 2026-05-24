import { describe, test, expect, beforeEach, vi } from 'vitest';
import { WordListGame } from '../../js/games/word-list.js';

function makeApp() {
    return {
        gamePaused: false,
        currentGame: 'word-list',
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
        <div id="wordlist-trial"></div>
        <div id="wordlist-recalled"></div>
        <div id="wordlist-phase"></div>
        <div id="wordlist-learning-curve"></div>
        <div id="wordlist-display"></div>
        <div id="wordlist-input-area" style="display:none">
            <input id="wordlist-input" />
            <button id="wordlist-submit"></button>
        </div>
        <div id="wordlist-recall-timer"></div>
        <div id="wordlist-recognition" style="display:none">
            <button class="wordlist-recog-btn" data-response="old"></button>
            <button class="wordlist-recog-btn" data-response="new"></button>
        </div>
        <div id="wordlist-recog-progress"></div>
        <div id="wordlist-feedback"></div>
    `;
}

describe('WordListGame: _submitWord recall scoring', () => {
    let g;
    beforeEach(() => {
        seedDOM();
        g = new WordListGame(makeApp());
        // Use a known list deterministically
        g.currentList = ['drum', 'curtain', 'bell', 'coffee', 'school'];
        g.recalledWords = new Set();
        g.phase = 'recall';
        vi.spyOn(globalThis, 'setTimeout').mockImplementation(() => 0);
    });

    test('valid word adds to recalledWords and updates count', () => {
        document.getElementById('wordlist-input').value = 'drum';
        g._submitWord();
        expect(g.recalledWords.has('drum')).toBe(true);
        expect(g.recalledWords.size).toBe(1);
        expect(document.getElementById('wordlist-recalled').textContent).toBe('1');
    });

    test('case-insensitive: "DRUM" is accepted', () => {
        document.getElementById('wordlist-input').value = 'DRUM';
        g._submitWord();
        expect(g.recalledWords.has('drum')).toBe(true);
    });

    test('duplicate submission does not double-count', () => {
        document.getElementById('wordlist-input').value = 'bell';
        g._submitWord();
        document.getElementById('wordlist-input').value = 'bell';
        g._submitWord();
        expect(g.recalledWords.size).toBe(1);
    });

    test('intrusion (word not in list) does not increment count', () => {
        document.getElementById('wordlist-input').value = 'zebra';
        g._submitWord();
        expect(g.recalledWords.size).toBe(0);
        expect(g.app.audio.playWrong).toHaveBeenCalled();
    });

    test('empty submission is a no-op', () => {
        document.getElementById('wordlist-input').value = '   ';
        g._submitWord();
        expect(g.recalledWords.size).toBe(0);
        expect(g.app.audio.playCorrect).not.toHaveBeenCalled();
    });
});

describe('WordListGame: _handleRecognitionClick scoring', () => {
    let g;
    beforeEach(() => {
        seedDOM();
        g = new WordListGame(makeApp());
        g.recognitionItems = [
            { word: 'drum', isOld: true },
            { word: 'chair', isOld: false },
            { word: 'bell', isOld: true },
            { word: 'flower', isOld: false },
        ];
        g.recognitionIdx = 0;
        g.recognitionHits = 0;
        g.recognitionFalseAlarms = 0;
        g.recognitionTotal = 0;
        g.phase = 'recognition';
        vi.spyOn(globalThis, 'setTimeout').mockImplementation(() => 0);
    });

    function click(response) {
        const btn = document.querySelector(`.wordlist-recog-btn[data-response="${response}"]`);
        g._handleRecognitionClick({ target: btn });
    }

    test('old→old = hit', () => {
        click('old');
        expect(g.recognitionHits).toBe(1);
        expect(g.recognitionFalseAlarms).toBe(0);
        expect(g.recognitionIdx).toBe(1);
    });

    test('old→new on a foil = false alarm', () => {
        g.recognitionIdx = 1; // 'chair' isOld=false
        click('old');
        expect(g.recognitionFalseAlarms).toBe(1);
        expect(g.recognitionHits).toBe(0);
    });

    test('new→new on a foil = correct (no FA, no hit)', () => {
        g.recognitionIdx = 1; // 'chair'
        click('new');
        expect(g.recognitionFalseAlarms).toBe(0);
        expect(g.recognitionHits).toBe(0);
        expect(g.recognitionTotal).toBe(1);
    });

    test('new→old on an old word = miss (no hit credit)', () => {
        g.recognitionIdx = 0; // 'drum' isOld=true
        click('new');
        expect(g.recognitionHits).toBe(0);
        expect(g.recognitionFalseAlarms).toBe(0);
    });

    test('click on non-button is ignored', () => {
        g._handleRecognitionClick({ target: document.getElementById('wordlist-display') });
        expect(g.recognitionTotal).toBe(0);
    });
});

describe('WordListGame: getResults', () => {
    let g;
    beforeEach(() => {
        seedDOM();
        g = new WordListGame(makeApp());
    });

    test('no data yields zero counts and zero rates', () => {
        const { data } = g.getResults();
        expect(data.trial1).toBe(0);
        expect(data.trial2).toBe(0);
        expect(data.trial3).toBe(0);
        expect(data.totalRecalled).toBe(0);
        expect(data.hitRate).toBe(0);
        expect(data.faRate).toBe(0);
    });

    test('learning curve summed across trials', () => {
        g.trialRecalls = [7, 10, 13];
        g.recognitionHits = 12;
        g.recognitionFalseAlarms = 3;
        const { data } = g.getResults();
        expect(data.trial1).toBe(7);
        expect(data.trial2).toBe(10);
        expect(data.trial3).toBe(13);
        expect(data.totalRecalled).toBe(30);
        expect(data.hitRate).toBe(Math.round((12 / 15) * 100));
        expect(data.faRate).toBe(Math.round((3 / 15) * 100));
    });

    test('displayText shows curve arrow notation', () => {
        g.trialRecalls = [5, 8, 11];
        g.recognitionHits = 15;
        const { displayText } = g.getResults();
        expect(displayText).toMatch(/5.+8.+11/);
        expect(displayText).toMatch(/100% hits/);
    });
});
