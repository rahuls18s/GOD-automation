// Local web interface. Open http://127.0.0.1:3210 after running `npm start`.
// Listens on this computer only.
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { exec, execFile } from 'node:child_process';
import { DATE_POSTED_OPTIONS, MAX_EXPERIENCE_YEARS, MAX_PAGES_LIMIT, SERVER_SETTINGS, UI_SETTINGS } from './config/search-config';
import { MAX_QUERIES, MAX_QUERY_LENGTH, defaultSettings, loadSettings, saveSettings, validateSettings } from './config/user-settings';
import { AutomationRunner } from './automation/runner';
import { toCsv } from './report/report-generator';
import { createExcelForSavedRun, listReports, resolveReportPath } from './report/report-library';

const PUBLIC_DIR = path.resolve(__dirname, '..', 'public');
// Same folder the runner saves to. REPORTS_DIR can point elsewhere for testing.
const REPORTS_DIR = process.env.REPORTS_DIR ? path.resolve(process.env.REPORTS_DIR) : path.resolve(__dirname, '..', 'reports');
const STATIC: Record<string, [string, string]> = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/fx.js': ['fx.js', 'text/javascript; charset=utf-8'],
  '/reports': ['reports.html', 'text/html; charset=utf-8'],
  '/reports.js': ['reports.js', 'text/javascript; charset=utf-8'],
  '/styles.css': ['styles.css', 'text/css; charset=utf-8'],
};

const FILE_TYPES: Record<string, { type: string; download: boolean }> = {
  '.xlsx': { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', download: true },
  '.csv': { type: 'text/csv; charset=utf-8', download: true },
  '.md': { type: 'text/plain; charset=utf-8', download: false },
  '.json': { type: 'application/json; charset=utf-8', download: false },
};

/**
 * Only this interface may ask the server to open files: requests from other web pages
 * carry their own Origin and are refused.
 */
function fromThisPage(req: http.IncomingMessage): boolean {
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    return new URL(origin).host === req.headers.host;
  } catch {
    return false;
  }
}

/** Opens a file with its program (Excel for .xlsx) or a folder in File Explorer. */
function openOnThisComputer(target: string): void {
  if (process.platform === 'win32') execFile('explorer.exe', [target]);
  else execFile(process.platform === 'darwin' ? 'open' : 'xdg-open', [target]);
}

const runner = new AutomationRunner();

function sendJson(res: http.ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

/** Settings can be changed only when no run is using them. */
const canEditSettings = () => ['idle', 'finished', 'error', 'waiting-for-login'].includes(runner.status.phase);

async function readJsonBody(req: http.IncomingMessage): Promise<unknown> {
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > 100_000) throw new Error('Request is too large.');
    chunks.push(chunk as Buffer);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || 'null');
}

async function settingsResponse() {
  return {
    settings: await loadSettings(),
    defaults: defaultSettings(),
    dateOptions: DATE_POSTED_OPTIONS,
    limits: { maxQueries: MAX_QUERIES, maxQueryLength: MAX_QUERY_LENGTH, maxPages: MAX_PAGES_LIMIT, maxYears: MAX_EXPERIENCE_YEARS },
    editable: canEditSettings(),
  };
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  try {
    if (req.method === 'GET' && STATIC[url.pathname]) {
      const [file, type] = STATIC[url.pathname];
      res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store' });
      const body = await fs.readFile(path.join(PUBLIC_DIR, file));
      // The banners are in the pages but hidden; UI_SETTINGS.showHeroBanner reveals them.
      res.end(UI_SETTINGS.showHeroBanner && file.endsWith('.html') ? body.toString('utf8').replace(/ data-banner hidden/g, ' data-banner') : body);
      return;
    }
    if (req.method === 'GET' && url.pathname === '/api/status') {
      sendJson(res, 200, { status: runner.status, results: runner.results(), queries: runner.queryList });
      return;
    }
    if (req.method === 'GET' && url.pathname === '/api/matches.csv') {
      // Same columns as the matches.csv report, for the results shown right now.
      const day = new Date().toISOString().slice(0, 10);
      res.writeHead(200, {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="linkedin-matches-${day}.csv"`,
        'Cache-Control': 'no-store',
      });
      res.end(toCsv(runner.results(), runner.queryList));
      return;
    }
    if (req.method === 'GET' && url.pathname === '/api/reports') {
      sendJson(res, 200, { reportsDir: REPORTS_DIR, reports: await listReports(REPORTS_DIR) });
      return;
    }
    // /reports/files/<folder>/<file>: download or view one report file.
    const fileMatch = /^\/reports\/files\/([^/]+)\/([^/]+)$/.exec(url.pathname);
    if (req.method === 'GET' && fileMatch) {
      const [folder, file] = [decodeURIComponent(fileMatch[1]), decodeURIComponent(fileMatch[2])];
      const target = resolveReportPath(REPORTS_DIR, folder, file);
      const kind = FILE_TYPES[path.extname(file).toLowerCase()];
      if (!target || !kind) {
        sendJson(res, 404, { ok: false, message: 'Report file not found.' });
        return;
      }
      const body = await fs.readFile(target).catch(() => null);
      if (!body) {
        sendJson(res, 404, { ok: false, message: 'Report file not found.' });
        return;
      }
      res.writeHead(200, {
        'Content-Type': kind.type,
        'Content-Disposition': `${kind.download ? 'attachment' : 'inline'}; filename="${file}"`,
        'Cache-Control': 'no-store',
      });
      res.end(body);
      return;
    }
    if (req.method === 'POST' && url.pathname.startsWith('/api/reports/')) {
      if (!fromThisPage(req)) {
        sendJson(res, 403, { ok: false, message: 'Only this interface can do that.' });
        return;
      }
      if (url.pathname === '/api/reports/open-root') {
        await fs.mkdir(REPORTS_DIR, { recursive: true });
        openOnThisComputer(REPORTS_DIR);
        sendJson(res, 200, { ok: true, message: 'Opening the reports folder…' });
        return;
      }
      if (url.pathname !== '/api/reports/open' && url.pathname !== '/api/reports/excel') {
        sendJson(res, 404, { ok: false, message: 'Not found' });
        return;
      }
      const body = (await readJsonBody(req).catch(() => null)) as { folder?: unknown; file?: unknown } | null;
      const folder = typeof body?.folder === 'string' ? body.folder : '';
      const file = typeof body?.file === 'string' ? body.file : undefined;
      if (url.pathname === '/api/reports/excel') {
        try {
          const excelFile = await createExcelForSavedRun(REPORTS_DIR, folder);
          sendJson(res, 200, { ok: true, message: `Created ${excelFile}.`, excelFile });
        } catch (e) {
          sendJson(res, 400, { ok: false, message: e instanceof Error ? e.message : String(e) });
        }
        return;
      }
      const target = resolveReportPath(REPORTS_DIR, folder, file);
      const exists = target ? await fs.stat(target).then(() => true, () => false) : false;
      if (!target || !exists) {
        sendJson(res, 404, { ok: false, message: 'Report not found.' });
        return;
      }
      openOnThisComputer(target);
      sendJson(res, 200, { ok: true, message: file ? `Opening ${file}…` : 'Opening the folder…' });
      return;
    }
    if (req.method === 'GET' && url.pathname === '/api/settings') {
      sendJson(res, 200, await settingsResponse());
      return;
    }
    if (req.method === 'POST' && (url.pathname === '/api/settings' || url.pathname === '/api/settings/reset')) {
      if (!canEditSettings()) {
        sendJson(res, 409, { ok: false, message: 'Settings cannot change while a search is running.' });
        return;
      }
      let body: unknown;
      try {
        body = url.pathname.endsWith('/reset') ? defaultSettings() : await readJsonBody(req);
      } catch (e) {
        sendJson(res, 400, { ok: false, message: e instanceof Error ? e.message : 'Could not read the settings.' });
        return;
      }
      const checked = validateSettings(body);
      if (!checked.ok) {
        sendJson(res, 400, { ok: false, message: checked.message });
        return;
      }
      await saveSettings(checked.settings);
      sendJson(res, 200, { ok: true, message: 'Settings saved.', ...(await settingsResponse()) });
      return;
    }
    if (req.method === 'POST') {
      switch (url.pathname) {
        case '/api/start':
          if (!['idle', 'finished', 'error'].includes(runner.status.phase)) {
            sendJson(res, 409, { ok: false, message: 'A run is already in progress.' });
            return;
          }
          // Starts the browser; errors show up in the status.
          runner.start().catch(() => undefined);
          sendJson(res, 202, { ok: true, message: 'Opening LinkedIn…' });
          return;
        case '/api/confirm-login': {
          const result = await runner.confirmLogin();
          sendJson(res, result.ok ? 200 : 409, result);
          return;
        }
        case '/api/resume': {
          const result = runner.resume();
          sendJson(res, result.ok ? 200 : 409, result);
          return;
        }
        case '/api/stop': {
          const result = runner.stop();
          sendJson(res, result.ok ? 200 : 409, result);
          return;
        }
      }
    }
    sendJson(res, 404, { ok: false, message: 'Not found' });
  } catch (e) {
    sendJson(res, 500, { ok: false, message: e instanceof Error ? e.message : String(e) });
  }
});

server.on('error', (e: NodeJS.ErrnoException) => {
  if (e.code === 'EADDRINUSE') {
    console.error(`Port ${SERVER_SETTINGS.port} is busy. Close the other copy, or run: $env:PORT=3211; npm start`);
  } else {
    console.error(e);
  }
  process.exit(1);
});

server.listen(SERVER_SETTINGS.port, SERVER_SETTINGS.host, () => {
  const address = `http://${SERVER_SETTINGS.host}:${SERVER_SETTINGS.port}`;
  console.log(`LinkedIn Job Finder is running at ${address}`);
  console.log('Press Ctrl+C here to stop it.');
  if (process.platform === 'win32' && !process.env.NO_OPEN) exec(`start "" "${address}"`);
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, async () => {
    await runner.shutdown();
    process.exit(0);
  });
}
