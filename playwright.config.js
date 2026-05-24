import { defineConfig, devices } from '@playwright/test';

const PYTHON = process.env.PLAYWRIGHT_PYTHON || 'python';
const PORT = process.env.PLAYWRIGHT_PORT || '3000';
const BASE_URL = `http://localhost:${PORT}`;

export default defineConfig({
    testDir: 'tests/e2e',
    fullyParallel: false,           // single Flask worker, share auth state across tests
    forbidOnly: !!process.env.CI,
    retries: process.env.CI ? 1 : 0,
    workers: 1,
    reporter: process.env.CI ? 'github' : 'list',
    use: {
        baseURL: BASE_URL,
        trace: 'retain-on-failure',
    },
    projects: [
        { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    ],
    webServer: {
        command: `${PYTHON} server.py`,
        url: `${BASE_URL}/health`,
        reuseExistingServer: !process.env.CI,
        env: {
            PORT,
            DATABASE_PATH: process.env.PLAYWRIGHT_DB || '/tmp/doddgames-e2e.db',
            SECRET_KEY: 'playwright-test-key',
        },
        timeout: 30_000,
        stdout: 'ignore',
        stderr: 'pipe',
    },
});
