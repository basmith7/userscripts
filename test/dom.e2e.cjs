// Runs the userscript on a mock x.com page (real FxTwitter API + video host) in Chromium.
// x.com itself won't render posts to an automated logged-out browser, so the page markup
// mirrors X's: article[data-testid=tweet], a status link wrapping <time>, role=group action bar.
// Run: node test/dom.e2e.cjs  (needs a playwright install; PLAYWRIGHT=path/to/playwright)
const fs = require('fs');
const path = require('path');
const { chromium, devices } = require(process.env.PLAYWRIGHT || 'playwright');

const post = (user, id, { video }) => `
  <article data-testid="tweet" data-post="${id}">
    <a href="/${user}/status/${id}"><time>1h</time></a>
    <div>post text</div>
    ${video ? '<div data-testid="videoPlayer"><video></video></div>' : ''}
    <div role="group"><button>reply</button><button>like</button></div>
  </article>`;

const page_html = `<!doctype html><html><head></head><body><main id="feed">
  ${post('FoxNews', '2045193742517141762', { video: true })}
  ${post('jack', '20', { video: false })}
  ${post('ghost', '1', { video: true })}
</main></body></html>`;

let failed = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`); if (!ok) failed++; };

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ ...devices['Pixel 7'], acceptDownloads: true });
  const page = await ctx.newPage();
  await page.route('https://x.com/home', (r) => r.fulfill({ contentType: 'text/html', body: page_html }));
  // Violentmonkey's GM_xmlhttpRequest, backed by Node's fetch (no CORS, like the real thing).
  await page.exposeFunction('__gmFetch', async (url) => {
    const res = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0' } });
    return { status: res.status, responseText: await res.text() };
  });
  await page.addInitScript(() => {
    window.GM_xmlhttpRequest = ({ url, onload, onerror }) => window.__gmFetch(url).then(onload, onerror);
    window.postOpened = 0;
    document.addEventListener('click', (e) => { if (e.target.closest('article')) window.postOpened++; });
  });
  await page.goto('https://x.com/home');
  await page.addScriptTag({ content: fs.readFileSync(path.join(__dirname, '..', 'x-save-video.user.js'), 'utf8') });

  const btn = (id) => page.locator(`article[data-post="${id}"] .xsv-save`);
  check('video post gets a Save button in its action bar', await btn('2045193742517141762').count() === 1);
  check('text-only post gets no button', await btn('20').count() === 0);

  const [download] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), btn('2045193742517141762').click()]);
  const file = await download.path();
  const size = fs.statSync(file).size;
  check('tap downloads the MP4 with a readable name', download.suggestedFilename() === 'FoxNews-2045193742517141762.mp4', download.suggestedFilename());
  check('downloaded file is the full video', size === 9880419 && fs.readFileSync(file).subarray(4, 8).toString() === 'ftyp', `${size} bytes`);
  await page.waitForFunction(() => document.querySelector('[data-post="2045193742517141762"] .xsv-save').dataset.state === 'done');
  check('button shows done', true);
  check('tap does not open the post underneath', await page.evaluate(() => window.postOpened) === 0);

  await btn('1').click();
  await page.waitForFunction(() => document.querySelector('[data-post="1"] .xsv-save').dataset.state !== 'busy', null, { timeout: 15000 });
  const ghost = await btn('1').evaluate((b) => [b.dataset.state, b.title]);
  check('deleted/unknown post fails cleanly instead of spinning', ghost[0] === 'fail', ghost[1]);

  await page.evaluate((html) => document.getElementById('feed').insertAdjacentHTML('beforeend', html), post('SpaceflightNow', '2105025233229156630', { video: true }));
  await page.waitForTimeout(300);
  check('post loaded later by scrolling gets a button', await btn('2105025233229156630').count() === 1);

  await page.evaluate(() => document.querySelector('[data-post="2045193742517141762"] .xsv-save').remove());
  await page.waitForTimeout(300);
  check('button comes back after X re-renders the action bar', await btn('2045193742517141762').count() === 1);
  check('no duplicate buttons after rescans', await page.locator('.xsv-save').count() === 3);

  await page.screenshot({ path: process.env.SHOT || path.join(__dirname, 'dom.png') });
  await browser.close();
  console.log(failed ? `${failed} failed` : 'all passed');
  process.exit(failed ? 1 : 0);
})();
