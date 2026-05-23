/* ══════════════════════════════════════════════════════════
   CORSI BLOCK-TAPPING — Visuospatial memory span
   ══════════════════════════════════════════════════════════
   Clinical background:
   - Nine blocks sit at irregular positions on a board (the Milner board
     layout). The classic asymmetric arrangement defeats grid-based
     sequential strategies, isolating spatial sequence memory.
   - The examiner flashes a sequence of blocks; the participant taps them
     in the same order. The block-span score is the longest sequence
     reproduced correctly. It is the visuospatial twin of Digit Span:
     same staircase, different modality.
   - Two trials per span; advance on at least one correct of the pair,
     terminate on two consecutive failures, then restart at span 2 so the
     remaining time keeps measuring (multiple attempts give a more stable
     estimate over the 5-minute session). maxSpan is the best ever passed.
   ══════════════════════════════════════════════════════════ */
export class CorsiGame {
    constructor(app) {
        this.app = app;

        // Nine asymmetric block positions as (x%, y%) within the board. The
        // irregularity is the whole point of the paradigm — a regular grid
        // would let the participant encode by row/column.
        this.POSITIONS = [
            [12, 18], [34, 8],  [58, 22], [80, 12],
            [88, 50], [62, 42], [42, 62], [18, 50],
            [60, 82],
        ];

        // Sequence pace: 600ms lit + 250ms gap is the conventional Corsi rate.
        this.STIM = 600;
        this.GAP = 250;
        this.FEEDBACK = 700;
        this.TRIALS_PER_SPAN = 2;

        this._reset();
        this._onCellClick = this._onCellClick.bind(this);
    }

    _reset() {
        this.phase = 'idle';           // idle | showing | recall | feedback | done
        this.span = 2;
        this.maxSpan = 0;
        this.trialsAtSpan = 0;
        this.correctAtSpan = 0;
        this.sequence = [];
        this.tapped = [];
        this.totalTrials = 0;
        this.totalCorrect = 0;
        this.phaseTimer = null;
    }

    init() {
        this._reset();
        document.getElementById('corsi-span').textContent = String(this.span);
        document.getElementById('corsi-max-span').textContent = '0';
        document.getElementById('corsi-trial').textContent = '0';
        document.getElementById('corsi-correct').textContent = '0';

        const board = document.getElementById('corsi-board');
        board.innerHTML = '';
        for (let i = 0; i < 9; i++) {
            const b = document.createElement('div');
            b.className = 'corsi-block';
            b.dataset.idx = String(i);
            const [x, y] = this.POSITIONS[i];
            b.style.left = `${x}%`;
            b.style.top = `${y}%`;
            b.addEventListener('click', this._onCellClick);
            board.appendChild(b);
        }
        this._setInstruction('Get ready...');
        this.phaseTimer = setTimeout(() => this._startTrial(), 700);
    }

    cleanup() {
        clearTimeout(this.phaseTimer);
        this.phase = 'done';
    }

    _setInstruction(text) {
        const el = document.getElementById('corsi-instruction');
        if (el) el.textContent = text;
    }

    /* Sample `span` distinct block indices without replacement (Fisher-Yates
       shuffle then take the prefix) — a non-repeating sequence is the
       traditional form, since revisits would alias span semantics. */
    _generateSequence() {
        const indices = [0, 1, 2, 3, 4, 5, 6, 7, 8];
        for (let i = indices.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [indices[i], indices[j]] = [indices[j], indices[i]];
        }
        return indices.slice(0, this.span);
    }

    _startTrial() {
        if (this.phase === 'done') return;
        if (this.app.gamePaused) { this.phaseTimer = setTimeout(() => this._startTrial(), 100); return; }

        this.sequence = this._generateSequence();
        this.tapped = [];
        document.getElementById('corsi-span').textContent = String(this.span);
        this._setInstruction('Watch the sequence...');
        document.getElementById('corsi-board').classList.add('showing');
        this.phase = 'showing';
        this._playSequence(0);
    }

    _playSequence(i) {
        if (this.phase === 'done') return;
        if (this.app.gamePaused) { this.phaseTimer = setTimeout(() => this._playSequence(i), 100); return; }

        if (i >= this.sequence.length) {
            this.phase = 'recall';
            document.getElementById('corsi-board').classList.remove('showing');
            this._setInstruction(`Tap the ${this.span} blocks in order`);
            return;
        }
        const idx = this.sequence[i];
        const block = document.querySelector(`#corsi-board .corsi-block[data-idx="${idx}"]`);
        if (block) block.classList.add('lit');
        this.app.audio.playBeep();
        this.phaseTimer = setTimeout(() => {
            if (block) block.classList.remove('lit');
            this.phaseTimer = setTimeout(() => this._playSequence(i + 1), this.GAP);
        }, this.STIM);
    }

    _onCellClick(e) {
        if (this.app.gamePaused) return;
        if (this.phase !== 'recall') return;
        const idx = parseInt(e.currentTarget.dataset.idx, 10);
        if (this.tapped.includes(idx)) return;
        this.tapped.push(idx);
        e.currentTarget.classList.add('tapped');
        if (this.tapped.length >= this.sequence.length) {
            this._evaluate();
        }
    }

    _evaluate() {
        this.phase = 'feedback';
        const correct = this.tapped.every((v, i) => v === this.sequence[i]);
        this.totalTrials++;
        this.trialsAtSpan++;
        document.getElementById('corsi-trial').textContent = String(this.totalTrials);
        if (correct) {
            this.totalCorrect++;
            this.correctAtSpan++;
            this.maxSpan = Math.max(this.maxSpan, this.span);
            document.getElementById('corsi-correct').textContent = String(this.totalCorrect);
            document.getElementById('corsi-max-span').textContent = String(this.maxSpan);
            this._flashFeedback('correct');
            this.app.audio.playCorrect();
        } else {
            this._flashFeedback('wrong');
            this.app.audio.playWrong();
        }
        this.phaseTimer = setTimeout(() => this._nextTrial(), this.FEEDBACK);
    }

    _flashFeedback(kind) {
        const board = document.getElementById('corsi-board');
        if (!board) return;
        const cls = kind === 'correct' ? 'feedback-correct' : 'feedback-wrong';
        board.classList.add(cls);
        setTimeout(() => board.classList.remove(cls), 350);
        document.querySelectorAll('#corsi-board .corsi-block').forEach(b => {
            b.classList.remove('tapped', 'lit');
        });
    }

    /* Two-trials-per-span staircase. After both trials at a span are scored,
       advance if at least one was correct; otherwise terminate this run and
       restart at span 2 so the rest of the timed session keeps measuring. */
    _nextTrial() {
        if (this.phase === 'done') return;
        if (this.app.gamePaused) { this.phaseTimer = setTimeout(() => this._nextTrial(), 100); return; }

        if (this.trialsAtSpan >= this.TRIALS_PER_SPAN) {
            if (this.correctAtSpan >= 1) {
                this.span = Math.min(9, this.span + 1);
            } else {
                this.span = 2;
            }
            this.trialsAtSpan = 0;
            this.correctAtSpan = 0;
        }
        this._startTrial();
    }

    getResults() {
        const accuracy = this.totalTrials > 0
            ? Math.round((this.totalCorrect / this.totalTrials) * 100)
            : 0;
        const data = {
            maxSpan: this.maxSpan,
            totalTrials: this.totalTrials,
            totalCorrect: this.totalCorrect,
            accuracy,
        };
        const displayText = `Span ${this.maxSpan} | ${this.totalCorrect}/${this.totalTrials} correct | ${accuracy}%`;
        const summary = `Max Span: ${this.maxSpan}<br>Correct: ${this.totalCorrect} / ${this.totalTrials}<br>Accuracy: ${accuracy}%`;
        return { data, displayText, summary };
    }
}
