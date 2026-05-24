import { test, expect } from '@playwright/test';

// All 15 brain games and the two strategy entries listed on the landing page.
// The test asserts each card's clickable element renders, the wordmark loads,
// and no JS console errors fire during the initial render.
const BRAIN_GAMES = [
    'Schulte Table', 'Trail Making A', 'Symbol Digit',
    'Tetris', 'Trail Making B', 'Card Sort', 'Tower',
    'Stroop', 'Go / No-Go', 'AX-CPT',
    'Word List', 'Digit Span', 'N-Back', 'Corsi Block-Tapping',
    'Mental Rotation', 'Hidden Figures',
];

test.describe('Landing page', () => {
    test('renders the wordmark and a clean console', async ({ page }) => {
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });

        await page.goto('/');
        await page.locator('#auth-guest-btn').click();
        await page.waitForSelector('#auth-overlay', { state: 'hidden' });

        await expect(page.locator('#landing h1')).toContainText('DoddGames');
        expect(errors, `console errors: ${errors.join(' | ')}`).toEqual([]);
    });

    for (const name of BRAIN_GAMES) {
        test(`shows the "${name}" card`, async ({ page }) => {
            await page.goto('/');
            await page.locator('#auth-guest-btn').click();
            await page.waitForSelector('#auth-overlay', { state: 'hidden' });
            await expect(page.locator('.card', { hasText: name }).first()).toBeVisible();
        });
    }

    test('shows the Reversi and Rummy 5000 strategy links', async ({ page }) => {
        await page.goto('/');
        await page.locator('#auth-guest-btn').click();
        await page.waitForSelector('#auth-overlay', { state: 'hidden' });
        await expect(page.locator('a.card[href="/reversi/"]')).toBeVisible();
        await expect(page.locator('a.card[href="/rummy5000"]')).toBeVisible();
    });
});
