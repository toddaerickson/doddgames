/* ══════════════════════════════════════════════════════════
   HIDDEN FIGURES — Visuospatial disembedding
   ══════════════════════════════════════════════════════════
   Clinical background:
   - Witkin's Embedded Figures Test (1962) measures field independence:
     the ability to disembed a target shape from a surrounding context of
     overlapping geometry. High field-independent perceivers locate the
     target quickly; field-dependent perceivers struggle to isolate it
     from the visual field.
   - The classic test has the participant trace the hidden figure; this
     module uses the simpler multiple-choice variant from the Group
     Embedded Figures Test (Oltman, Raskin, & Witkin, 1971): show the
     target above four candidate complex figures, and ask which one
     contains the target as a constituent.
   - Headline metric is accuracy. Mean reaction time is reported as a
     secondary index of disembedding speed.
   ══════════════════════════════════════════════════════════ */
export class HiddenFiguresGame {
    constructor(app) {
        this.app = app;

        // Eight chiral target polygons in a 24×24 viewBox. Each is asymmetric
        // enough that an embedded copy is not trivially detected by simple
        // perimeter matching against the candidate's outline.
        this.TARGETS = [
            '4,4 20,4 20,10 12,10 12,20 4,20',          // L pentomino
            '4,4 12,4 12,12 20,12 20,20 4,20',          // S/Z shape
            '4,4 16,4 16,8 20,8 20,20 8,20 8,16 4,16',  // F-like
            '4,8 12,8 12,4 20,4 20,20 8,20 8,16 4,16',  // T-with-notch
            '12,4 20,12 12,20 4,12',                    // diamond
            '4,4 20,4 14,12 20,20 4,20',                // notched rectangle
            '4,4 14,4 20,14 14,20 4,20 10,12',          // arrow / pentagon
            '4,4 20,4 20,8 16,8 16,20 4,20',            // hook
        ];

        // Distractor polygons that never match any target outline.
        this.DISTRACTORS = [
            '6,6 18,6 18,18 6,18',                      // square
            '12,4 20,20 4,20',                          // triangle
            '4,12 12,4 20,12 12,20',                    // diamond (different)
            '4,4 20,4 20,20',                           // right triangle
            '4,12 20,12 12,4 12,20',                    // plus / asterisk-ish
            '8,4 16,4 20,12 16,20 8,20 4,12',           // hexagon
            '4,4 12,12 4,20',                           // arrowhead
            '4,4 20,8 16,20 8,16',                      // skewed quad
        ];

        this.FEEDBACK_MS = 350;
        this.NEXT_DELAY_MS = 250;

        this._reset();

        this._onCandidate = this._onCandidate.bind(this);
        this._onKey = this._onKey.bind(this);
    }

    _reset() {
        this.phase = 'idle';      // idle | stimulus | feedback | done
        this.trials = 0;
        this.correct = 0;
        this.rtSum = 0;
        this.currentTarget = null;
        this.correctIdx = 0;       // which candidate (0-3) holds the target
        this.stimulusOnset = 0;
        this.phaseTimer = null;
    }

    init() {
        this._reset();
        document.getElementById('hf-trial').textContent = '0';
        document.getElementById('hf-correct').textContent = '0';
        document.getElementById('hf-accuracy').textContent = '--';
        document.getElementById('hf-rt').textContent = '--';

        document.addEventListener('keydown', this._onKey);
        for (let i = 0; i < 4; i++) {
            document.getElementById(`hf-c${i}`).addEventListener('click', this._onCandidate);
        }
        this.phaseTimer = setTimeout(() => this._nextTrial(), 500);
    }

    cleanup() {
        document.removeEventListener('keydown', this._onKey);
        for (let i = 0; i < 4; i++) {
            const el = document.getElementById(`hf-c${i}`);
            if (el) el.removeEventListener('click', this._onCandidate);
        }
        clearTimeout(this.phaseTimer);
        this.phase = 'done';
    }

    /** Sample `n` items from `pool` without replacement. */
    _sample(pool, n) {
        const copy = [...pool];
        for (let i = copy.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [copy[i], copy[j]] = [copy[j], copy[i]];
        }
        return copy.slice(0, n);
    }

    /** Build a candidate figure: 2-3 distractor polygons plus, if includeTarget,
     *  the target polygon overlaid. All rendered as stroked outlines so the
     *  target's vertices are visible inside the overlap. */
    _buildCandidate(includeTarget) {
        const count = 2 + Math.floor(Math.random() * 2);  // 2 or 3 distractors
        const distractors = this._sample(this.DISTRACTORS, count);
        const polys = distractors.slice();
        if (includeTarget) polys.push(this.currentTarget);
        // Shuffle so the target isn't always the last <polygon> in the DOM.
        for (let i = polys.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [polys[i], polys[j]] = [polys[j], polys[i]];
        }
        return polys;
    }

    _renderShape(elId, polys, { strong = false } = {}) {
        const el = document.getElementById(elId);
        if (!el) return;
        const strokeWidth = strong ? 2.5 : 1.6;
        const polyEls = polys.map(p =>
            `<polygon points="${p}" fill="none" stroke="currentColor" stroke-width="${strokeWidth}"/>`
        ).join('');
        el.innerHTML = `<svg viewBox="0 0 24 24" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg">${polyEls}</svg>`;
    }

    _nextTrial() {
        if (this.phase === 'done') return;
        if (this.app.gamePaused) { this.phaseTimer = setTimeout(() => this._nextTrial(), 100); return; }

        this.currentTarget = this.TARGETS[Math.floor(Math.random() * this.TARGETS.length)];
        this.correctIdx = Math.floor(Math.random() * 4);
        this.phase = 'stimulus';
        this.stimulusOnset = performance.now();

        // Render the target on its own (strong stroke); render each of the 4
        // candidates; only correctIdx contains the target among its polygons.
        this._renderShape('hf-target', [this.currentTarget], { strong: true });
        for (let i = 0; i < 4; i++) {
            const polys = this._buildCandidate(i === this.correctIdx);
            this._renderShape(`hf-c${i}`, polys);
            const el = document.getElementById(`hf-c${i}`);
            if (el) el.classList.remove('feedback-correct', 'feedback-wrong', 'tapped');
        }
    }

    _respond(idx) {
        if (this.app.gamePaused) return;
        if (this.phase !== 'stimulus') return;
        if (idx < 0 || idx > 3) return;

        const rt = performance.now() - this.stimulusOnset;
        const isCorrect = idx === this.correctIdx;
        this.trials++;
        this.rtSum += rt;
        if (isCorrect) this.correct++;

        const accuracy = Math.round((this.correct / this.trials) * 100);
        const meanRT = Math.round(this.rtSum / this.trials);
        document.getElementById('hf-trial').textContent = String(this.trials);
        document.getElementById('hf-correct').textContent = String(this.correct);
        document.getElementById('hf-accuracy').textContent = accuracy + '%';
        document.getElementById('hf-rt').textContent = meanRT + 'ms';

        const tapped = document.getElementById(`hf-c${idx}`);
        if (tapped) tapped.classList.add(isCorrect ? 'feedback-correct' : 'feedback-wrong');
        if (!isCorrect) {
            const reveal = document.getElementById(`hf-c${this.correctIdx}`);
            if (reveal) reveal.classList.add('feedback-correct');
        }
        if (isCorrect) {
            this.app.audio.playCorrect();
            this.app.audio.haptic(25);
        } else {
            this.app.audio.playWrong();
            this.app.audio.haptic([50, 30, 50]);
        }

        this.phase = 'feedback';
        this.phaseTimer = setTimeout(() => {
            this.phaseTimer = setTimeout(() => this._nextTrial(), this.NEXT_DELAY_MS);
        }, this.FEEDBACK_MS);
    }

    _onCandidate(e) {
        const idx = parseInt(e.currentTarget.dataset.idx, 10);
        this._respond(idx);
    }

    _onKey(e) {
        if (this.app.currentGame !== 'hidden-figures') return;
        if (this.phase !== 'stimulus') return;
        if (e.key >= '1' && e.key <= '4') {
            e.preventDefault();
            this._respond(parseInt(e.key, 10) - 1);
        }
    }

    getResults() {
        const accuracy = this.trials > 0 ? Math.round((this.correct / this.trials) * 100) : 0;
        const meanRT = this.trials > 0 ? Math.round(this.rtSum / this.trials) : 0;
        const data = {
            accuracy,
            totalTrials: this.trials,
            totalCorrect: this.correct,
            meanRT,
        };
        const displayText = `${accuracy}% | ${this.correct}/${this.trials} | ${meanRT}ms`;
        const summary = `Accuracy: ${accuracy}%<br>Correct: ${this.correct} / ${this.trials}<br>Mean RT: ${meanRT}ms`;
        return { data, displayText, summary };
    }
}
