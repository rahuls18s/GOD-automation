# Playwright: End-to-End Guide

Reference for building automations and tests. Based on the official docs of **v1.65.2** (docs snapshot taken 2026-12-08).
TypeScript first. Windows + PowerShell.

**Related files**
- [PLAYWRIGHT-API-INDEX.md](PLAYWRIGHT-API-INDEX.md): every class, method, option and event. Search it, do not read it all.
- `playwright-docs/ts-only/`: the full official docs, TypeScript view only.
- `playwright-docs/source/docs/src/`: the original docs in all languages (Java, Python, .NET).

> Code in this guide comes from reading the docs. It has not been run on this machine yet.

## Contents

1. [Mental model](#1-mental-model)
2. [Setup](#2-setup)
3. [Commands](#3-commands)
4. [Locators](#4-locators)
5. [Actions and auto-waiting](#5-actions-and-auto-waiting)
6. [Assertions](#6-assertions)
7. [Test structure](#7-test-structure)
8. [Fixtures and page objects](#8-fixtures-and-page-objects)
9. [Configuration](#9-configuration)
10. [Parallel, timeouts, retries](#10-parallel-timeouts-retries)
11. [Login and sessions](#11-login-and-sessions)
12. [Network, mocking, API testing](#12-network-mocking-api-testing)
13. [Pages, frames, dialogs, files](#13-pages-frames-dialogs-files)
14. [Browser features](#14-browser-features)
15. [Visual, ARIA, accessibility, component tests](#15-visual-aria-accessibility-component-tests)
16. [Debugging](#16-debugging)
17. [Reports and CI](#17-reports-and-ci)
18. [Automation scripts without the test runner](#18-automation-scripts-without-the-test-runner)
19. [AI tools: agents, MCP, CLI](#19-ai-tools-agents-mcp-cli)
20. [Java](#20-java)
21. [Version notes and traps](#21-version-notes-and-traps)
22. [Checklist for a new automation](#22-checklist-for-a-new-automation)
23. [Where to look in the docs](#23-where-to-look-in-the-docs)

---

## 1. Mental model

```
Browser            one real browser process (Chromium, Firefox, WebKit)
 └─ BrowserContext   a fresh private profile: cookies, storage, permissions
     └─ Page           one tab
         └─ Frame        the page itself or an iframe
             └─ Locator    a recipe to find elements, looked up again on every use
```

- **Two packages.** `@playwright/test` = test runner + browser API (use for testing). `playwright` = browser API only (use for scripts, bots, scraping).
- **Auto-wait.** Actions wait until the element is ready. Assertions retry until true. Fixed sleeps are almost never needed.
- **Isolation.** Each test gets its own context and page. Tests must not depend on each other.
- **Everything is async.** Put `await` on every action and assertion.

## 2. Setup

Needs Node.js 22, 24 or 26. Windows 11, Windows Server 2019+, WSL, macOS 14+, Debian 12/13 or Ubuntu 22.04/24.04/26.04.

```powershell
npm init playwright@latest
```
Asks: TypeScript or JavaScript, test folder, GitHub Actions file, install browsers.

```powershell
npx playwright test
```
```powershell
npx playwright show-report
```

Update:
```powershell
npm install -D @playwright/test@latest
```
```powershell
npx playwright install --with-deps
```
```powershell
npx playwright --version
```

**Browsers**
- Stored in `%USERPROFILE%\AppData\Local\ms-playwright`.
- Install one: `npx playwright install chromium`. Headless only: add `--only-shell`.
- Real Chrome or Edge: `use: { channel: 'chrome' }` or `'msedge'`.
- `channel: 'chromium'` = the new headless mode (closer to real Chrome).
- Company proxy: set `$env:HTTPS_PROXY`; custom certificate: `$env:NODE_EXTRA_CA_CERTS`.

**Recommended layout**
```
my-automation/
  playwright.config.ts
  tests/
    auth.setup.ts        # login once
    fixtures.ts          # custom fixtures
    *.spec.ts            # tests
  pages/                 # page objects
  test-data/
  playwright/.auth/      # saved sessions, ADD TO .gitignore
  .env                   # secrets, ADD TO .gitignore
```

**TypeScript.** Works out of the box, but Playwright does **not** type-check. Run `npx tsc --noEmit`, and enable the ESLint rule `@typescript-eslint/no-floating-promises` to catch a missing `await`.

## 3. Commands

| Need | Command |
|---|---|
| Run all | `npx playwright test` |
| One file / line | `npx playwright test tests/login.spec.ts:12` |
| By title | `npx playwright test -g "add item"` |
| Exclude by title | `--grep-invert "@slow"` or `-G` |
| One browser | `--project=chromium` (`"*"` = all) |
| See the browser | `--headed` |
| Interactive runner | `--ui` |
| Step debugger | `--debug` |
| Only failures from last run | `--last-failed` |
| Only changed files | `--only-changed=main` |
| Force a trace | `--trace on` |
| Workers / retries | `--workers=4 --retries=2` |
| Stop early | `-x` or `--max-failures=5` |
| Hunt flaky tests | `--repeat-each=10`, `--shuffle`, `--fail-on-flaky-tests` |
| List without running | `--list` |
| Update snapshots | `-u` |
| Split across machines | `--shard=1/4` |
| Record code | `npx playwright codegen https://site` |
| Open a trace | `npx playwright show-trace trace.zip` |
| Open a report | `npx playwright show-report` |
| Merge shard reports | `npx playwright merge-reports --reporter html ./all-blob-reports` |

`codegen` extras: `--device`, `--viewport-size`, `--color-scheme`, `--lang`, `--timezone`, `--geolocation`, `--save-storage=auth.json`, `--load-storage=auth.json`.

PowerShell sets variables like this: `$env:PWDEBUG="1"`.

## 4. Locators

Use the first one that fits:

| Priority | Locator | Use for |
|---|---|---|
| 1 | `page.getByRole('button', { name: 'Save' })` | buttons, links, inputs, headings, rows |
| 2 | `page.getByLabel('Password')` | form fields |
| 3 | `page.getByPlaceholder('Search')` | fields without a label |
| 4 | `page.getByText('Welcome')` | plain text |
| 5 | `page.getByAltText('logo')`, `getByTitle('Close')` | images, titled elements |
| 6 | `page.getByTestId('cart')` | stable `data-testid` (name set by `use.testIdAttribute`) |
| last | `page.locator('css or xpath')` | only when nothing else works |

**Narrowing**
```ts
const row = page.getByRole('listitem').filter({ hasText: 'Product 2' });
await row.getByRole('button', { name: 'Add to cart' }).click();

page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: 'Product 2' }) });
page.getByRole('listitem').filter({ hasNotText: 'Out of stock' });

page.getByRole('button').and(page.getByTitle('Subscribe'));   // both must match
page.getByRole('button', { name: 'New' }).or(page.getByText('Confirm')).first();
page.getByRole('button', { name: 'Save' }).within(page.getByTestId('settings'));
page.locator('button').visible();
```

**Rules**
- Locators are **strict**: an action on a locator that matches 2+ elements fails. Narrow it; avoid `first()`, `nth()`.
- Lists: `await expect(items).toHaveText(['a', 'b'])`. To loop: `for (const item of await items.all())`, but wait with `toHaveCount` first because `all()` does not wait.
- Shadow DOM is searched automatically (not with XPath, not in closed shadow roots).
- Iframes: `page.frameLocator('#pay').getByLabel('Card number')`. `page.frameLocator()` with no selector searches any frame.

## 5. Actions and auto-waiting

```ts
await page.getByLabel('Name').fill('Asha');                      // also date and time inputs
await page.getByLabel('I agree').check();
await page.getByLabel('Color').selectOption('blue');             // value or { label: 'Blue' }
await page.getByText('Item').click({ button: 'right' });
await page.getByText('Item').dblclick();
await page.getByText('Item').click({ modifiers: ['ControlOrMeta'] });
await page.getByText('Menu').hover();
await page.getByLabel('Search').press('Enter');
await page.getByLabel('Code').pressSequentially('1234');         // only if the page reacts per key
await page.getByLabel('Upload').setInputFiles('data/cv.pdf');    // [] clears
await page.locator('#from').dragTo(page.locator('#to'));
await page.locator('#dropzone').drop({ files: 'data/a.png' });   // files dragged from outside
await page.getByText('Footer').scrollIntoViewIfNeeded();
```

**What each action waits for**

| Action | Visible | Stable | Not covered | Enabled | Editable | Not inert |
|---|---|---|---|---|---|---|
| click, dblclick, check, uncheck, tap | ✓ | ✓ | ✓ | ✓ | | ✓ |
| hover, dragTo | ✓ | ✓ | ✓ | | | |
| fill, clear | ✓ | | | ✓ | ✓ | ✓ |
| selectOption | ✓ | | | ✓ | | ✓ |
| screenshot | ✓ | ✓ | | | | |
| focus, press, pressSequentially, setInputFiles, dispatchEvent | no checks | | | | | |

`force: true` skips the non-essential checks. Treat it as a last resort, as it can hide real bugs.

**Random popups** (cookie banner, newsletter):
```ts
await page.addLocatorHandler(page.getByRole('dialog', { name: 'Sign up' }), async () => {
  await page.getByRole('button', { name: 'No thanks' }).click();
});
```

**Waiting for something special**
```ts
await page.waitForURL('**/dashboard');
const resp = page.waitForResponse('**/api/orders');   // start BEFORE the click
await page.getByRole('button', { name: 'Load' }).click();
await resp;
await page.getByTestId('chart').waitForFunction(el => el.childElementCount > 0);
```
Avoid `waitForTimeout()` and `waitForLoadState('networkidle')`; assert on what the user sees.

## 6. Assertions

**Retrying (web-first), use these.** Default timeout 5 s.
```ts
await expect(locator).toBeVisible();
await expect(locator).toHaveText('Done');
await expect(page).toHaveURL(/dashboard/);
```

- Element: `toBeAttached` `toBeVisible` `toBeHidden` `toBeEnabled` `toBeDisabled` `toBeEditable` `toBeChecked` `toBeEmpty` `toBeFocused` `toBeInViewport`
- Content: `toHaveText` `toContainText` `toHaveValue` `toHaveValues` `toHaveCount` `toHaveAttribute` `toHaveClass` `toContainClass` `toHaveCSS` `toHaveId` `toHaveJSProperty`
- Accessibility: `toHaveRole` `toHaveAccessibleName` `toHaveAccessibleDescription` `toHaveAccessibleErrorMessage` `toMatchAriaSnapshot`
- Page and API: `toHaveTitle` `toHaveURL` `toHaveScreenshot` `toBeOK`

**Wrong vs right**
```ts
expect(await locator.isVisible()).toBe(true);   // WRONG: checks once
await expect(locator).toBeVisible();            // RIGHT: retries
```

**Other forms**
```ts
await expect(locator, 'user should be logged in').toBeVisible();
await expect.soft(locator).toHaveText('x');                 // keep going after a failure
const slow = expect.configure({ timeout: 10_000 });
await expect.poll(async () => (await page.request.get('/api/job')).status()).toBe(200);
await expect(async () => {
  expect((await page.request.get('/api/job')).status()).toBe(200);
}).toPass({ timeout: 30_000 });                             // toPass has NO timeout by default
```

Plain values: `toBe` `toEqual` `toContain` `toMatch` `toThrow`, and `expect.any`, `expect.objectContaining`, `expect.arrayContaining`, `expect.stringMatching`.
Custom matchers: `expect.extend`. Combine fixture or matcher files: `mergeTests`, `mergeExpects`.

## 7. Test structure

```ts
import { test, expect } from '@playwright/test';

test.describe('Cart', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/shop');                    // relative to baseURL
  });

  test('adds a product', { tag: '@smoke' }, async ({ page }) => {
    await test.step('add to cart', async () => {
      await page.getByRole('button', { name: 'Add to cart' }).first().click();
    });
    await expect(page.getByTestId('cart-count')).toHaveText('1');
  });
});
```

- Hooks: `beforeEach`, `afterEach`, `beforeAll`, `afterAll` (the `All` ones run once **per worker**).
- Marks: `test.only`, `test.skip`, `test.fail`, `test.fixme`, `test.slow`. Can be conditional: `test.skip(browserName === 'webkit', 'reason')`.
- Tags: run with `--grep @smoke`.
- Notes in report: `{ annotation: { type: 'issue', description: 'link' } }`.

**Data-driven tests**
```ts
for (const user of [{ name: 'admin' }, { name: 'guest' }]) {
  test(`login as ${user.name}`, async ({ page }) => { /* titles must be unique */ });
}
```
Data can also come from `.env` (with `dotenv`), CSV (`csv-parse/sync`), JSON, or project options.

## 8. Fixtures and page objects

Built-in fixtures: `page`, `context`, `browser`, `browserName`, `request`, `mount`.

A **fixture** is setup + teardown that runs only when a test asks for it.

```ts
// pages/login-page.ts
import { type Page, type Locator } from '@playwright/test';

export class LoginPage {
  readonly email: Locator;
  readonly password: Locator;
  readonly submit: Locator;

  constructor(readonly page: Page) {          // assign locators here, not in field initializers
    this.email = page.getByLabel('Email');
    this.password = page.getByLabel('Password');
    this.submit = page.getByRole('button', { name: 'Sign in' });
  }

  async goto() { await this.page.goto('/login'); }

  async login(email: string, password: string) {
    await this.email.fill(email);
    await this.password.fill(password);
    await this.submit.click();
  }
}
```

```ts
// tests/fixtures.ts
import { test as base } from '@playwright/test';
import { LoginPage } from '../pages/login-page';

type Fixtures = { loginPage: LoginPage };
type WorkerFixtures = { workerTag: string };

export const test = base.extend<Fixtures, WorkerFixtures>({
  loginPage: async ({ page }, use) => {
    await use(new LoginPage(page));           // before use = setup, after use = teardown
  },
  workerTag: [async ({}, use, workerInfo) => {
    await use(`w${workerInfo.workerIndex}`);
  }, { scope: 'worker' }],
});
export { expect } from '@playwright/test';
```

Fixture options: `scope: 'worker'` (shared by one worker), `auto: true` (always runs, good for global hooks such as log capture), `option: true` (value settable in config), `timeout`, `box`, `title`.
Order: dependencies are set up first and torn down last.

## 9. Configuration

A solid starting `playwright.config.ts`:

```ts
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  globalTimeout: process.env.CI ? 60 * 60_000 : 0,
  reporter: process.env.CI ? [['blob'], ['github']] : [['list'], ['html', { open: 'on-failure' }]],

  use: {
    baseURL: process.env.BASE_URL ?? 'http://localhost:4200',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },

  projects: [
    { name: 'setup', testMatch: /.*\.setup\.ts/ },
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], storageState: 'playwright/.auth/user.json' },
      dependencies: ['setup'],
    },
    // add firefox / webkit / 'Pixel 5' / 'iPhone 13' the same way
  ],

  // start your app before the tests (example: Angular + Spring Boot on Windows)
  webServer: [
    { command: '.\\mvnw.cmd spring-boot:run', cwd: '../backend',
      url: 'http://localhost:8080/actuator/health', reuseExistingServer: !process.env.CI, timeout: 180_000 },
    { command: 'npm start', cwd: '../frontend',
      url: 'http://localhost:4200', reuseExistingServer: !process.env.CI, timeout: 120_000 },
  ],
});
```
Delete `webServer` when the app is already running or is a remote site. Without the `setup` project, remove `storageState` and `dependencies`.

**Scopes, weakest to strongest:** global `use` → project `use` → `test.use()` in a file or `describe`.

**`use` options**
- Where: `baseURL`, `storageState`
- Emulation: `viewport`, `screen`, `isMobile`, `hasTouch`, `deviceScaleFactor`, `locale`, `timezoneId`, `geolocation`, `permissions`, `colorScheme`, `reducedMotion`, `forcedColors`, `contrast`, `userAgent`
- Network: `extraHTTPHeaders`, `httpCredentials`, `ignoreHTTPSErrors`, `offline`, `proxy`, `clientCertificates`, `serviceWorkers`
- Artifacts: `trace`, `video`, `screenshot`
- Browser: `browserName`, `channel`, `headless`, `launchOptions`, `contextOptions`, `connectOptions`, `reuseContext`
- Behaviour: `actionTimeout`, `navigationTimeout`, `testIdAttribute`, `acceptDownloads`, `javaScriptEnabled`, `bypassCSP`

`trace` and `video` values: `off`, `on`, `on-first-retry`, `on-all-retries`, `retain-on-failure`, `retain-on-first-failure`, `retain-on-failure-and-retries`.

**Other useful config:** `testMatch`, `testIgnore`, `outputDir` (default `test-results`), `expect.timeout`, `snapshotPathTemplate`, `maxFailures`, `failOnFlakyTests`, `retryStrategy: 'isolated'`, `updateSnapshots`, `tsconfig`. A project can set `default: false` (kept, but runs only when named).

**webServer details:** `url` is polled until ready (default 60 s); or use `wait: { stdout: /regex/ }`. `gracefulShutdown` is ignored on Windows.

**One-time setup:** prefer a **setup project** with `dependencies` (and optional `teardown`) over `globalSetup`. Setup projects show in the report, record traces and can use fixtures; `globalSetup` cannot.

## 10. Parallel, timeouts, retries

**Parallel**
- Files run in parallel; tests inside one file run in order, unless `fullyParallel` or `test.describe.configure({ mode: 'parallel' })`.
- Each worker is a separate process with its own browser.
- Shared resource? Use a lock; tests with the same lock never overlap:
  ```ts
  test('change settings', { lock: 'user-settings' }, async ({ page }) => {});
  test('restart server', { lock: '-exclusive-' }, async () => {});   // runs alone
  ```
- Unique data: use `testInfo.testId` or `parallelIndex` (0 to workers-1). Files: `testInfo.outputPath('x.txt')`.
- `mode: 'serial'` is discouraged: one failure skips the rest.

**Timeouts**

| Timeout | Default | Change |
|---|---|---|
| Test (includes fixtures + beforeEach) | 30 s | `timeout`, `test.setTimeout()`, `test.slow()` (x3) |
| Assertion | 5 s | `expect.timeout`, `{ timeout }` |
| Action | none | `use.actionTimeout` |
| Navigation | none | `use.navigationTimeout` |
| Whole run | none | `globalTimeout` |

(In the plain library, most operations default to 30 s.)

**Retries.** Results are passed, flaky (passed on retry) or failed. A failed test restarts the worker, so `beforeAll` runs again. Check `testInfo.retry` to clean up before a retry.

## 11. Login and sessions

Log in once, save the state, reuse it. **The saved file can be used to impersonate the account: never commit it.**

```ts
// tests/auth.setup.ts
import { test as setup, expect } from '@playwright/test';
const authFile = 'playwright/.auth/user.json';

setup('authenticate', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Email').fill(process.env.E2E_USER!);
  await page.getByLabel('Password').fill(process.env.E2E_PASSWORD!);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('button', { name: 'Account' })).toBeVisible();   // wait until logged in
  await page.context().storageState({ path: authFile });
});
```

| Situation | Do this |
|---|---|
| Tests that change server data | one account per worker (worker fixture keyed by `parallelIndex`) |
| API login (faster) | `await request.post('/login', ...)` then `request.storageState({ path })` |
| Several roles | one state file per role; `test.use({ storageState: 'admin.json' })` or two contexts |
| Test logged out | `test.use({ storageState: { cookies: [], origins: [] } })` |
| App keeps token in IndexedDB | `storageState({ path, indexedDB: true })` |
| App uses passkeys | `context.credentials` + `storageState({ credentials: true })` |
| App uses sessionStorage | not saved: restore it with `context.addInitScript` |

UI mode does not run setup projects by default; run the setup test once by hand there.

## 12. Network, mocking, API testing

```ts
await page.route('**/api/fruits', route => route.fulfill({ json: [{ name: 'Mango', id: 1 }] }));

await page.route('**/api/fruits', async route => {          // change the real response
  const response = await route.fetch();
  const json = await response.json();
  json.push({ name: 'Extra', id: 100 });
  await route.fulfill({ response, json });
});

await page.route('**/*.{png,jpg}', route => route.abort()); // block
await page.route('**/api/**', route => route.continue({ headers: { ...route.request().headers(), 'x-test': '1' } }));

await page.routeFromHAR('hars/api.har', { url: '**/api/**', update: false });  // replay; update: true records

await page.routeWebSocket('wss://example.com/ws', ws => {
  ws.onMessage(message => { if (message === 'ping') ws.send('pong'); });
});
```

- Register routes **before** `goto`. `context.route` covers every page and popup.
- Glob: `*` stops at `/`, `**` does not; the pattern must match the whole URL.
- Missing events or mocks not applied? Set `serviceWorkers: 'block'`.
- Watch traffic: `page.on('request' | 'response')`.

**API testing**
```ts
test('creates an issue', async ({ request, page }) => {
  const created = await request.post('/api/issues', { data: { title: 'Bug' } });
  expect(created.ok()).toBeTruthy();
  await page.goto('/issues');
  await expect(page.getByText('Bug')).toBeVisible();
});
```
- The `request` fixture uses `baseURL` and `extraHTTPHeaders`.
- `page.request` shares cookies with the browser; `playwright.request.newContext()` is separate (call `dispose()`).
- Good use: create data by API, check it in the UI, delete it by API.

## 13. Pages, frames, dialogs, files

**Start waiting before the click.**
```ts
const popupPromise = page.waitForEvent('popup');
await page.getByText('Open').click();
const popup = await popupPromise;

const downloadPromise = page.waitForEvent('download');
await page.getByText('Export').click();
const download = await downloadPromise;
await download.saveAs('downloads/' + download.suggestedFilename());   // temp files vanish with the context

const chooserPromise = page.waitForEvent('filechooser');
await page.getByText('Upload').click();
await (await chooserPromise).setFiles('data/cv.pdf');
```

**Dialogs** (`alert`, `confirm`, `prompt`) are dismissed automatically. If you add a handler, it **must** accept or dismiss, or the action hangs.
```ts
page.on('dialog', dialog => dialog.accept());
```

`goto` waits for the `load` event. Pages that attach listeners late (hydration) can swallow early clicks: assert on a ready state first.

## 14. Browser features

```ts
await page.clock.install({ time: new Date('2026-01-01T08:00:00') });  // before anything else
await page.goto('/');
await page.clock.pauseAt(new Date('2026-01-01T10:00:00'));
await page.clock.fastForward('30:00');
await page.clock.runFor(2000);
await page.clock.setFixedTime(new Date('2026-02-02'));                // only freeze Date.now

await context.grantPermissions(['notifications']);
await context.setGeolocation({ latitude: 13.08, longitude: 80.27 });
await context.setOffline(true);
await page.emulateMedia({ colorScheme: 'dark' });

const title = await page.evaluate(arg => document.title + arg, ' ok'); // runs in the browser
await page.addInitScript(() => { Math.random = () => 0.42; });         // runs before page scripts

await page.localStorage.setItem('token', 'abc');
await page.screenshot({ path: 'full.png', fullPage: true });
await page.pdf({ path: 'page.pdf' });                                  // Chromium only
await page.screencast.start({ path: 'video.webm' }); await page.screencast.stop();
```
- Variables from your script are not visible inside `evaluate`; pass them as the argument.
- `ElementHandle` is discouraged; use locators.

## 15. Visual, ARIA, accessibility, component tests

**Screenshot comparison**
```ts
await expect(page).toHaveScreenshot('home.png', { maxDiffPixels: 100, mask: [page.getByTestId('clock')] });
```
The first run writes the baseline and fails. Update with `-u`. Screens differ per OS and browser, so create baselines where they will be checked (same Docker image or CI).

**ARIA snapshot** (checks structure, not pixels)
```ts
await expect(page.getByRole('navigation')).toMatchAriaSnapshot(`
  - list:
    - listitem:
      - link "Home"
    - listitem:
      - link /Orders \d+/
`);
```
An empty string generates the snapshot.

**Accessibility** (`npm install -D @axe-core/playwright`)
```ts
import AxeBuilder from '@axe-core/playwright';
const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
expect(results.violations).toEqual([]);
```

**Component tests:** the `mount` fixture opens a "story gallery" page served by your own dev server. Set it up with `npx playwright init-skills`. The old `experimental-ct-*` packages are removed. See `test-components-js.md`.

## 16. Debugging

| Tool | How |
|---|---|
| UI mode (best for writing tests) | `npx playwright test --ui` |
| Inspector | `--debug`, or `await page.pause()` in the test |
| Trace viewer (best for CI failures) | `show-trace trace.zip` or https://trace.playwright.dev |
| API log | `$env:DEBUG="pw:api"` |
| Browser console helpers | `$env:PWDEBUG="console"` |
| Slow motion | `use: { headless: false, launchOptions: { slowMo: 300 } }` |
| VS Code extension | run, debug, record, pick locator |

Also: `page.consoleMessages()`, `page.pageErrors()`, `page.requests()`, `locator.highlight()`, `testInfo.attach()`.
Manual trace: `await context.tracing.start({ screenshots: true, snapshots: true }); ... await context.tracing.stop({ path: 'trace.zip' });`

**Common failures**

| Symptom | Usual cause and fix |
|---|---|
| "strict mode violation" | locator matches several elements: narrow it |
| Click times out | element covered, disabled or inert: read the call log in the error |
| Passes locally, fails on CI | shared data, timing assumptions, OS fonts: open the trace |
| Passes alone, fails together | tests share state: isolate or add a lock |
| Mock ignored | route added after `goto`, wrong glob, or a service worker |
| Popup or download missed | `waitForEvent` started after the click |

## 17. Reports and CI

Reporters: `list`, `line`, `dot`, `failures`, `html`, `blob`, `json`, `junit`, `github`, `perfetto`, `null`, or your own class (`onBegin`, `onTestBegin`, `onTestEnd`, `onEnd`).

**GitHub Actions**
```yaml
name: Playwright Tests
on: [push, pull_request]
jobs:
  test:
    runs-on: ubuntu-latest
    timeout-minutes: 60
    steps:
      - uses: actions/checkout@v6
      - uses: actions/setup-node@v6
        with: { node-version: lts/* }
      - run: npm ci
      - run: npx playwright install --with-deps
      - run: npx playwright test --reporter=html
      - uses: actions/upload-artifact@v5
        if: ${{ !cancelled() }}
        with: { name: playwright-report, path: playwright-report/, retention-days: 30 }
```

**Sharding:** run `--shard=${{ matrix.shardIndex }}/${{ matrix.shardTotal }}` with the `blob` reporter, upload `blob-report`, then one job runs `merge-reports`. Details: `test-sharding-js.md`.

**CI advice:** 1 worker per small machine, shard to go faster; set `globalTimeout`; install only the browsers you use; do not cache browser files; traces and reports can contain passwords and tokens.

**Docker:** `mcr.microsoft.com/playwright:v1.65.2-noble` (keep the tag equal to the package version). Use `--init --ipc=host`. Alpine is not supported.
Jenkins: `agent { docker { image 'mcr.microsoft.com/playwright:v1.65.2-noble' } }`. Azure, GitLab, CircleCI examples: `ci.md`.
Remote browsers: `npx playwright run-server --port 3000` + `PW_TEST_CONNECT_WS_ENDPOINT`. Selenium Grid (Chrome/Edge only, experimental): `SELENIUM_REMOTE_URL`.

## 18. Automation scripts without the test runner

For bots, data collection, form filling, PDF export.

```powershell
npm install -D playwright
```
```ts
// run: node script.ts   (Node 24 strips the types; no type-check)
import { chromium } from 'playwright';

const browser = await chromium.launch({ headless: false });
const context = await browser.newContext({ acceptDownloads: true });
const page = await context.newPage();
try {
  await page.goto('https://example.com');
  await page.getByRole('link', { name: 'More information' }).click();
  const headings = await page.getByRole('heading').allTextContents();
  console.log(headings);
} catch (error) {
  await page.screenshot({ path: 'error.png' });
  throw error;
} finally {
  await context.close();
  await browser.close();
}
```
Top-level `await` needs an ES module (`"type": "module"` in `package.json`).

- **Keep a login between runs:** `chromium.launchPersistentContext('./profile', { headless: false })`. Use your own folder, not your daily Chrome profile.
- **Attach to a running browser:** `chromium.connectOverCDP('http://localhost:9222')` (also how WebView2 desktop apps are automated).
- **Chrome extensions:** persistent context + bundled Chromium (`chrome-extensions-js-python.md`).
- **Desktop and mobile:** Electron and Android APIs exist (see the API index).
- No web-first assertions here; use `locator.waitFor()`.
- **Stay within the rules:** respect site terms and rate limits; do not bypass CAPTCHA or bot checks; ask before any automated submit or send.

## 19. AI tools: agents, MCP, CLI

| Tool | What it is | Start |
|---|---|---|
| **Test agents** | planner (writes a test plan), generator (writes tests), healer (fixes failing tests) | `npx playwright init-agents --loop=claude` |
| **playwright-cli** | short browser commands for coding agents, uses few tokens | `npm install -g @playwright/cli@latest`, then `playwright-cli install --skills` |
| **MCP server** | browser tools for any AI client | `claude mcp add playwright npx @playwright/mcp@latest` |

- Agents use `specs/*.md` (plans) and `tests/seed.spec.ts` (shows setup and fixtures). Regenerate the agent files after each Playwright update.
- CLI loop: `playwright-cli open <url> --headed` → `snapshot` → `click e15` / `fill e5 "text"` → `screenshot`.
- MCP flags: `--headless`, `--isolated`, `--storage-state`, `--browser`, `--extension`, `--port`.
- Text and tools coming from a web page are **untrusted input**. `browser_run_code_unsafe` runs any code: trusted clients only.
- In this Claude Code setup a Playwright plugin (`browser_*` tools) is already available.

## 20. Java

Same engine and same ideas; the runner is JUnit or TestNG instead of Playwright Test.

```xml
<dependency>
  <groupId>com.microsoft.playwright</groupId>
  <artifactId>playwright</artifactId>
  <version><!-- check Maven Central for the latest --></version>
</dependency>
```
```java
import com.microsoft.playwright.Page;
import com.microsoft.playwright.junit.UsePlaywright;
import com.microsoft.playwright.options.AriaRole;
import org.junit.jupiter.api.Test;
import static com.microsoft.playwright.assertions.PlaywrightAssertions.assertThat;

@UsePlaywright
public class HomeTest {
  @Test
  void opensDocs(Page page) {
    page.navigate("https://playwright.dev");
    page.getByRole(AriaRole.LINK, new Page.GetByRoleOptions().setName("Get started")).click();
    assertThat(page).hasURL(java.util.regex.Pattern.compile(".*intro"));
  }
}
```
```powershell
mvn exec:java -e -D exec.mainClass=com.microsoft.playwright.CLI -D exec.args="install"
```
- `goto` is `navigate`; assertions are `assertThat(...)`.
- Playwright Java is **not thread safe**: one `Playwright` instance per thread.
- Many TypeScript runner features (projects, fixtures system, HTML report, UI mode) are not part of Java.
- Docs: `playwright-docs/source/docs/src/*-java.md`.

## 21. Version notes and traps

**New in recent releases**

| Version | Highlights |
|---|---|
| 1.65 | runs under Bun; `failures` reporter; `onlyFailures`; `-exclusive-` lock |
| 1.64 | `locator.within()`; `--shuffle`; project `default: false`; WebMCP; `page.getByRef` |
| 1.63 | test `lock`; `locator.visible()`; `frameLocator()` with no selector; `perfetto` reporter |
| 1.62 | story-based component testing; `signal` (cancel) option; WebP snapshots; `retryStrategy` |
| 1.61 | passkeys (`context.credentials`); `page.localStorage` / `sessionStorage` |
| 1.60 | `locator.drop()`; `test.abort()`; HAR via tracing |

**Traps when upgrading to 1.64 or 1.65**
- Page objects: a field initializer that uses a constructor property now fails. Assign in the constructor.
- Clicks and fills wait for elements to stop being `inert`.
- Node 20 is no longer tested.
- Cookie matching is stricter; proxy credentials are no longer sent to websites.
- Device presets now set `screen`; elements in hidden iframes count as hidden.
- Accessible names ignore text the browser does not draw, which can change `getByRole` and ARIA snapshots.

## 22. Checklist for a new automation

1. Is it a **test** (`@playwright/test`) or a **script** (`playwright`)?
2. Am I allowed to automate this site? Any step that sends, pays or submits needs a human yes.
3. Record a first draft with `codegen`, then clean the locators.
4. Role and label locators; no XPath, no `nth` unless unavoidable.
5. Assert after each important step; no fixed sleeps.
6. Secrets in `.env`; session files in `playwright/.auth`; both gitignored.
7. Log in once (setup project or persistent profile).
8. Each test creates its own data and can run in any order.
9. Mock third-party services.
10. Turn on traces and screenshots on failure.
11. Run `tsc --noEmit` and `--repeat-each=5` before trusting it.
12. Pin the version; Docker tag must match.

**Moving from other tools:** guides exist for Puppeteer, Testing Library and Protractor (`puppeteer-js.md`, `testing-library-js.md`, `protractor-js.md`).

## 23. Where to look in the docs

All paths are under `playwright-docs/ts-only/`.

| Topic | Files |
|---|---|
| Start | `intro-js.md`, `writing-tests-js.md`, `running-tests-js.md`, `best-practices-js.md` |
| Finding and acting | `locators.md`, `other-locators.md`, `input.md`, `actionability.md` |
| Assertions | `test-assertions-js.md`, `aria-snapshots.md`, `test-snapshots-js.md` |
| Runner | `test-configuration-js.md`, `test-use-options-js.md`, `test-fixtures-js.md`, `test-projects-js.md`, `test-parallel-js.md`, `test-timeouts-js.md` |
| Auth and network | `auth.md`, `network.md`, `mock.md`, `api-testing-js.md` |
| Debug and CI | `debug.md`, `trace-viewer.md`, `ci.md`, `docker.md`, `test-sharding-js.md`, `test-reporters-js.md` |
| AI | `test-agents-js.md`, `getting-started-mcp.md`, `getting-started-cli.md` |
| API details | `api/class-*.md`, `test-api/class-*.md` |
| What changed | `release-notes-js.md` |

**Refresh the docs for a newer version:** clone `https://github.com/microsoft/playwright` at the new tag and replace `playwright-docs/source/docs/src`.
