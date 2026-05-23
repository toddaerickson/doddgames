/* ══════════════════════════════════════════════════════════
   MENTAL ROTATION — Visuospatial reasoning
   ══════════════════════════════════════════════════════════
   Clinical background:
   - Asymmetric (chiral) 2D figures appear in pairs. The right figure is
     rotated by some angle from the reference; it is either the same shape
     (rotation only) or its mirror. The player decides "same" or "mirror".
   - Each shape's mirror is not equivalent to any rotation, so the only way
     to answer is to mentally rotate the test figure and check identity.
     This is the construct Shepard & Metzler isolated in 1971.
   - The classic finding is a linear relationship between rotation angle
     and reaction time: people "rotate" at a steady angular rate. RT slope
     across angles is reported in data alongside accuracy.
   - Headline metric is accuracy. The full angle-by-RT breakdown lives in
     data for downstream analysis.
   ══════════════════════════════════════════════════════════ */
export class MentalRotationGame {
    constructor(app) {
        this.app = app;

        // Chiral polygons in a 24×24 viewBox. None has a mirror that maps
        // onto a rotation of itself, so "same" vs "mirror" is always decidable.
        this.SHAPES = [
            '4,4 20,4 20,12 12,12 12,20 4,20',
            '4,4 12,4 12,12 20,12 20,20 4,20',
            '4,4 16,4 16,8 20,8 20,20 8,20 8,16 4,16',
            '4,8 12,8 12,4 20,4 20,20 8,20 8,16 4,16',
            '4,4 14,4 14,10 20,10 20,20 10,20 10,14 4,14',
            '4,4 20,4 20,8 10,8 10,14 18,14 18,20 4,20',
        ];

        // Canonical Shepard angles. The 0/360 cases are excluded; an unrotated
        // pair is a giveaway and dilutes the angle-by-RT signal.
        this.ANGLES = [30, 60, 90, 120, 150, 180];

        this.FEEDBACK_MS = 350;
        this.NEXT_DELAY_MS = 250;

        this._reset();

        this._onKey = this._onKey.bind(this);
        this._onSame = () => this._respond('same');
        this._onMirror = () => this._respond('mirror');
    }

    _reset() {
        this.phase = 'idle';      // idle | stimulus | feedback | done
        this.trials = 0;
        this.correct = 0;
        this.rtSum = 0;
        // Per-angle RT accumulators for the Shepard slope.
        this.rtByAngle = Object.fromEntries(this.ANGLES.map(a => [a, { n: 0, sum: 0 }]));
        this.currentShape = null;
        this.currentAngle = 0;
        this.currentMirror = false;
        this.stimulusOnset = 0;
        this.phaseTimer = null;
    }

    init() {
        this._reset();
        document.getElementById('mrot-trial').textContent = '0';
        document.getElementById('mrot-correct').textContent = '0';
        document.getElementById('mrot-accuracy').textContent = '--';
        document.getElementById('mrot-rt').textContent = '--';

        document.addEventListener('keydown', this._onKey);
        document.getElementById('mrot-same-btn').addEventListener('click', this._onSame);
        document.getElementById('mrot-mirror-btn').addEventListener('click', this._onMirror);

        this.phaseTimer = setTimeout(() => this._nextTrial(), 500);
    }

    cleanup() {
        document.removeEventListener('keydown', this._onKey);
        const same = document.getElementById('mrot-same-btn');
        const mirror = document.getElementById('mrot-mirror-btn');
        if (same) same.removeEventListener('click', this._onSame);
        if (mirror) mirror.removeEventListener('click', this._onMirror);
        clearTimeout(this.phaseTimer);
        this.phase = 'done';
    }

    _renderShape(targetId, angle, mirror) {
        const el = document.getElementById(targetId);
        if (!el) return;
        const scaleX = mirror ? -1 : 1;
        el.innerHTML = `
            <svg viewBox="0 0 24 24" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg">
                <g transform="translate(12,12) scale(${scaleX},1) rotate(${angle}) translate(-12,-12)">
                    <polygon points="${this.currentShape}" fill="currentColor"/>
                </g>
            </svg>
        `;
    }

    _nextTrial() {
        if (this.phase === 'done') return;
        if (this.app.gamePaused) { this.phaseTimer = setTimeout(() => this._nextTrial(), 100); return; }

        this.currentShape = this.SHAPES[Math.floor(Math.random() * this.SHAPES.length)];
        this.currentAngle = this.ANGLES[Math.floor(Math.random() * this.ANGLES.length)];
        this.currentMirror = Math.random() < 0.5;
        this.phase = 'stimulus';
        this.stimulusOnset = performance.now();

        this._renderShape('mrot-reference', 0, false);
        this._renderShape('mrot-test', this.currentAngle, this.currentMirror);
        this._setBoardClass('');
    }

    _respond(choice) {
        if (this.app.gamePaused) return;
        if (this.phase !== 'stimulus') return;

        const rt = performance.now() - this.stimulusOnset;
        const isCorrect = (choice === 'mirror') === this.currentMirror;
        this.trials++;
        this.rtSum += rt;
        const angleBucket = this.rtByAngle[this.currentAngle];
        angleBucket.n++;
        angleBucket.sum += rt;

        if (isCorrect) {
            this.correct++;
            this._setBoardClass('feedback-correct');
            this.app.audio.playCorrect();
            this.app.audio.haptic(25);
        } else {
            this._setBoardClass('feedback-wrong');
            this.app.audio.playWrong();
            this.app.audio.haptic([50, 30, 50]);
        }

        const accuracy = Math.round((this.correct / this.trials) * 100);
        const meanRT = Math.round(this.rtSum / this.trials);
        document.getElementById('mrot-trial').textContent = String(this.trials);
        document.getElementById('mrot-correct').textContent = String(this.correct);
        document.getElementById('mrot-accuracy').textContent = accuracy + '%';
        document.getElementById('mrot-rt').textContent = meanRT + 'ms';

        this.phase = 'feedback';
        this.phaseTimer = setTimeout(() => {
            this._setBoardClass('');
            this.phaseTimer = setTimeout(() => this._nextTrial(), this.NEXT_DELAY_MS);
        }, this.FEEDBACK_MS);
    }

    _setBoardClass(cls) {
        const board = document.getElementById('mrot-board');
        if (!board) return;
        board.classList.remove('feedback-correct', 'feedback-wrong');
        if (cls) board.classList.add(cls);
    }

    _onKey(e) {
        if (this.app.currentGame !== 'mental-rotation') return;
        if (this.phase !== 'stimulus') return;
        if (e.key === 's' || e.key === 'S') {
            e.preventDefault();
            this._respond('same');
        } else if (e.key === 'm' || e.key === 'M') {
            e.preventDefault();
            this._respond('mirror');
        }
    }

    /* Ordinary-least-squares slope of RT (y) on angle (x) across the six
       buckets that have data. The classic Shepard linear-RT-with-angle
       finding produces a positive slope; an empty or single-bucket sample
       returns 0. */
    _rtSlope() {
        const points = [];
        for (const a of this.ANGLES) {
            const b = this.rtByAngle[a];
            if (b.n > 0) points.push([a, b.sum / b.n]);
        }
        if (points.length < 2) return 0;
        const n = points.length;
        const sx = points.reduce((s, p) => s + p[0], 0);
        const sy = points.reduce((s, p) => s + p[1], 0);
        const sxx = points.reduce((s, p) => s + p[0] * p[0], 0);
        const sxy = points.reduce((s, p) => s + p[0] * p[1], 0);
        const denom = n * sxx - sx * sx;
        if (denom === 0) return 0;
        return (n * sxy - sx * sy) / denom;
    }

    getResults() {
        const accuracy = this.trials > 0 ? Math.round((this.correct / this.trials) * 100) : 0;
        const meanRT = this.trials > 0 ? Math.round(this.rtSum / this.trials) : 0;
        const rtSlope = Math.round(this._rtSlope() * 100) / 100;
        const rtByAngle = {};
        for (const a of this.ANGLES) {
            const b = this.rtByAngle[a];
            rtByAngle[a] = b.n > 0 ? Math.round(b.sum / b.n) : null;
        }

        const data = {
            accuracy,
            totalTrials: this.trials,
            totalCorrect: this.correct,
            meanRT,
            rtSlope,
            rtByAngle,
        };
        const displayText = `${accuracy}% | ${this.correct}/${this.trials} | ${meanRT}ms | slope ${rtSlope}ms/°`;
        const summary = `Accuracy: ${accuracy}%<br>Correct: ${this.correct} / ${this.trials}<br>Mean RT: ${meanRT}ms<br>RT slope: ${rtSlope} ms/degree`;
        return { data, displayText, summary };
    }
}
