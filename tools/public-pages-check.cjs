const vaultOutput = require('./vault-output.cjs');
// Local signed-out regression check. Uses an existing Playwright installation.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'C:/Program Files/WindowsApps/OpenAI.CodexPrimaryRuntime.v26-1119-907-0_26.1119.907.0_x64__3k8sg7r9htsxt/dependencies/node/node_modules/playwright');
const base = process.env.PUBLIC_PAGES_URL || 'http://127.0.0.1:4179';
assert(['localhost', '127.0.0.1'].includes(new URL(base).hostname), 'Local verification only');
const pages = { '/support': 'Customer Support', '/privacy-policy': 'Privacy Policy', '/terms-of-service': 'Terms of Service' };
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.BROWSER_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true });
  const results = [];
  fs.mkdirSync(vaultOutput('public-pages'), { recursive: true });
  try {
    for (const width of [1440, 390]) {
      const context = await browser.newContext({ viewport: { width, height: 900 } });
      // Prevent any hosted-service requests. No authentication or API responses are mocked.
      await context.route('**/*', route => new URL(route.request().url()).origin === new URL(base).origin ? route.continue() : route.abort());
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      for (const [path, title] of Object.entries(pages)) {
        const response = await page.goto(base + path);
        assert.equal(response.status(), 200);
        await page.getByRole('heading', { level: 1, name: title, exact: true }).waitFor();
        await page.reload();
        await page.getByRole('heading', { level: 1, name: title, exact: true }).waitFor();
        assert.equal(await page.locator('#alpha-access-password').count(), 0);
        assert.equal(await page.evaluate(() => localStorage.getItem('deltapets_alpha_access')), null);
        assert.equal(await page.evaluate(() => Object.keys(sessionStorage).some(k => k.endsWith('-auth-token'))), false);
        assert.equal(await page.locator('footer a[href="mailto:deltapets.support@gmail.com"]').count(), 1);
        const layout = await page.evaluate(() => ({
          viewport: innerWidth, width: document.documentElement.scrollWidth,
          font: parseFloat(getComputedStyle(document.querySelector('.publicPageCopy')).fontSize),
        }));
        assert(layout.width <= width, `Overflow on ${path} at ${width}`);
        assert(layout.font >= 16);
        const shell = await page.evaluate(() => ({
          root: document.getElementById('root').getBoundingClientRect().bottom,
          footer: document.querySelector('footer').getBoundingClientRect().bottom,
        }));
        assert(shell.root >= shell.footer - 1, 'Public page shell must contain the footer');
        await page.screenshot({ path: vaultOutput(`public-pages/${path.slice(1)}-${width}.png`), fullPage: true });
        for (const [target, heading] of Object.entries(pages)) {
          await page.locator(`footer a[href="${target}"]`).click();
          await page.getByRole('heading', { level: 1, name: heading, exact: true }).waitFor();
          assert.equal(new URL(page.url()).pathname, target);
        }
        results.push({ path, width, direct: true, refresh: true, signedOut: true, links: true, layout });
      }
      await page.goto(base + '/pet');
      await page.locator('#alpha-access-password').waitFor();
      await page.locator('footer a[href="/support"]').click();
      await page.getByRole('heading', { name: 'Customer Support', exact: true }).waitFor();
      // Simulate only the existing local gate marker; there is still no auth session.
      await page.evaluate(() => localStorage.setItem('deltapets_alpha_access', 'granted'));
      await page.goto(base + '/pet');
      await page.waitForURL('**/signin');
      assert.deepEqual(errors, []);
      results.push({ width, alphaGatePreserved: true, authRedirectPreserved: true, runtimeErrors: errors });
      await context.close();
    }
    fs.writeFileSync(vaultOutput('public-pages/verification.json'), JSON.stringify(results, null, 2));
    console.log(JSON.stringify(results, null, 2));
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
