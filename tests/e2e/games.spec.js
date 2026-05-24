import { test, expect } from '@playwright/test';

// For each brain game key, click the landing card, wait through the ~3.5s
// countdown for the game screen to activate, confirm no JS errors fire, and
// return home. Catches the regression class unit tests can't: missing DOM
// ids, broken event wiring, missing VALID_GAME_KEYS entries, runtime imports.
const GAMES = [
    { key: 'schulte',          name: 'Schulte Table' },
    { key: 'trails-a',         name: 'Trail Making A' },
    { key: 'symbol-digit',     name: 'Symbol Digit' },
    { key: 'tetris',           name: 'Tetris' },
    { key: 'trails-b',         name: 'Trail Making B' },
    { key: 'card-sort',        name: 'Card Sort' },
    { key: 'tower',            name: 'Tower' },
    { key: 'stroop',           name: 'Stroop' },
    { key: 'gonogo',           name: 'Go / No-Go' },
    { key: 'cpt',              name: 'AX-CPT' },
    { key: 'word-list',        name: 'Word List' },
    { key: 'digit-span',       name: 'Digit Span' },
    { key: 'nback',            name: 'N-Back' },
    { key: 'corsi',            name: 'Corsi Block-Tapping' },
    { key: 'mental-rotation',  name: 'Mental Rotation' },
    { key: 'hidden-figures',   name: 'Hidden Figures' },
];

async function dismissAuth(page) {
    const guest = page.locator('#auth-guest-btn');
    if (await guest.isVisible().catch(() => false)) {
        await guest.click();
        await page.waitForSelector('#auth-overlay', { state: 'hidden' });
    }
}

for (const { key, name } of GAMES) {
    test(`${name}: screen activates from the landing card`, async ({ page }) => {
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });

        await page.goto('/');
        await dismissAuth(page);

        await page.locator('.card', { hasText: name }).first().click();

        // 3-2-1-GO countdown is 3.5s; allow a generous buffer for slow CI.
        await page.waitForSelector(`#${key}-screen.active`, { timeout: 10_000 });

        // The shared timer is the most reliable signal the game's init() ran.
        await expect(page.locator(`#${key}-timer`)).toBeVisible();

        expect(errors, `console errors during ${name}: ${errors.join(' | ')}`).toEqual([]);

        // Back to landing — exercises the goHome cleanup path too.
        await page.locator(`#${key}-screen .back-btn`).click();
        await expect(page.locator('#landing')).toBeVisible();
    });
}
