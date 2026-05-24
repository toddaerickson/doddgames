import { test, expect } from '@playwright/test';

test.describe('Strategy game entries load without errors', () => {
    test('Reversi page renders the menu', async ({ page }) => {
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });

        await page.goto('/reversi/');
        // #screen-menu is the entry view; the Play button confirms JS booted.
        await expect(page.locator('#screen-menu')).toBeVisible({ timeout: 5_000 });
        await expect(page.locator('#btn-play')).toBeVisible();
        expect(errors, `console errors: ${errors.join(' | ')}`).toEqual([]);
    });

    test('Rummy 5000 entry loads without errors', async ({ page }) => {
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });

        await page.goto('/rummy5000/');
        // Rummy shows either a profile picker or the game; both have <body>
        // populated by the bundled JS module. Confirm something rendered.
        await page.waitForLoadState('networkidle');
        const bodyText = await page.locator('body').innerText();
        expect(bodyText.length).toBeGreaterThan(0);
        expect(errors, `console errors: ${errors.join(' | ')}`).toEqual([]);
    });
});
