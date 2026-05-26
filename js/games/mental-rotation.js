/* ══════════════════════════════════════════════════════════
   MENTAL ROTATION — Visuospatial reasoning
   ══════════════════════════════════════════════════════════
   Clinical background:
   - Asymmetric (chiral) 2D figures appear in pairs. The right figure is
     rotated from the reference; it is either the same shape (rotation
     only) or its mirror. The player decides "same" or "mirror".
   - Each shape's mirror is not equal to any rotation of itself, so the
     answer is always decidable. A vitest chirality check verifies this
     for every shape in the library at build time.
   - The classic finding is a linear RT-by-angle relationship (Shepard &
     Metzler, 1971). Per-angle RT is captured in data.rtByAngle and the
     OLS slope in data.rtSlope.
   - Headline metric is accuracy. The full angle-by-RT breakdown lives in
     data for downstream analysis.
   ══════════════════════════════════════════════════════════ */

/** Bounding-box center of a polygon defined by "x,y x,y ..." string.
 *  Used as the rotation/mirror pivot so the shape stays visually in
 *  place across angles regardless of its vertex distribution. */
function shapeCenter(pointsStr) {
    let xMin = Infinity, xMax = -Infinity, yMin = Infinity, yMax = -Infinity;
    for (const p of pointsStr.split(/\s+/)) {
        const [x, y] = p.split(',').map(Number);
        if (x < xMin) xMin = x;
        if (x > xMax) xMax = x;
        if (y < yMin) yMin = y;
        if (y > yMax) yMax = y;
    }
    return [(xMin + xMax) / 2, (yMin + yMax) / 2];
}

export class MentalRotationGame {
    constructor(app) {
        this.app = app;

        // 14 chiral polygons in a 100×100 viewBox. Each shape's mirror image
        // is not equivalent to any rotation of itself; see the chirality test
        // in tests/js/mental-rotation.test.js for the verifier. Bounding box
        // is non-square (≈80 wide × 60 tall) so no shape has accidental
        // diagonal reflection symmetry.
        this.SHAPES = [
            // L with unequal arms
            '10,10 90,10 90,40 50,40 50,70 10,70',
            // Stepped Z
            '10,10 70,10 70,35 90,35 90,70 10,70',
            // F (three asymmetric notches)
            '10,10 90,10 90,25 50,25 50,45 75,45 75,60 50,60 50,70 10,70',
            // Hook
            '10,10 90,10 90,30 40,30 40,55 75,55 75,70 10,70',
            // Step block
            '10,10 60,10 60,40 90,40 90,70 10,70',
            // Inverted F (different aspect)
            '10,10 90,10 90,55 50,55 50,40 30,40 30,70 10,70',
            // Pentagonal hat
            '10,25 30,10 50,25 90,25 90,55 65,55 65,70 30,70 30,55 10,55',
            // Asymmetric arrowhead
            '10,10 70,10 90,30 65,55 90,70 50,70 10,70',
            // Comb-like
            '10,10 90,10 90,30 40,30 40,55 60,55 60,40 80,40 80,70 10,70',
            // K-spine
            '10,10 35,10 35,40 75,10 90,25 55,55 90,70 65,70 35,55 35,70 10,70',
            // Inverted L (chiral partner)
            '40,10 90,10 90,70 10,70 10,40 40,40',
            // Lightning bolt
            '10,10 55,10 35,40 70,40 30,70 50,55 20,55',
            // P-with-tail
            '20,10 80,10 80,40 30,40 30,70 10,70 10,10',
            // Stepped arrow
            '10,30 40,30 40,10 70,10 90,25 70,50 70,70 40,70 40,50 10,50',
        ];

        // Bounding-box center per shape, precomputed once so _renderShape
        // doesn't recompute every trial.
        this.CENTERS = this.SHAPES.map(shapeCenter);

        // Canonical Shepard angles. 0/360 cases excluded — an unrotated
        // pair is a giveaway and dilutes the angle-by-RT signal.
        this.ANGLES = [30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330];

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
        this.rtByAngle = Object.fromEntries(this.ANGLES.map(a => [a, { n: 0, sum: 0 }]));
        this.currentShape = null;
        this.currentCenter = [50, 50];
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

    /** Render a shape with rotation and optional mirror, pivoting about
     *  the shape's bounding-box center so it stays in place visually. */
    _renderShape(targetId, angle, mirror) {
        const el = document.getElementById(targetId);
        if (!el) return;
        const [cx, cy] = this.currentCenter;
        const scaleX = mirror ? -1 : 1;
        el.innerHTML = `
            <svg viewBox="0 0 100 100" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg">
                <g transform="translate(${cx},${cy}) scale(${scaleX},1) rotate(${angle}) translate(${-cx},${-cy})">
                    <polygon points="${this.currentShape}" fill="currentColor"/>
                </g>
            </svg>
        `;
    }

    _nextTrial() {
        if (this.phase === 'done') return;
        if (this.app.gamePaused) { this.phaseTimer = setTimeout(() => this._nextTrial(), 100); return; }

        const idx = Math.floor(Math.random() * this.SHAPES.length);
        this.currentShape = this.SHAPES[idx];
        this.currentCenter = this.CENTERS[idx];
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

    /* OLS slope of RT (y) on angle (x) across the buckets that have data.
       The classic Shepard linear-RT-with-angle finding produces a positive
       slope; an empty or single-bucket sample returns 0. */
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

// Export the helper so the test suite can verify chirality against the
// same center-of-rotation the runtime uses.
export { shapeCenter };
