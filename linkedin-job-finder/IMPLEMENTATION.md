# LinkedIn Job Finder — full implementation

Playwright 1.65.2 + TypeScript. Local interface at http://127.0.0.1:3210. Read-only: it never applies, saves or sends anything.

- Searches are editable in the interface (default: 3 queries), each with an On/Off switch. Date posted is a dropdown: Past 24 hours (default), Past 2 days, Past week, Past month.
- Your experience in years is a setting (default 2): a job matches when every required experience figure accepts it.
- The results have a company list (All companies or one company) beside the filter box.
- Pages per search is a setting (default 5); a search stops sooner when results run out.
- When LinkedIn states no experience, the employer's careers page behind the Apply ↗ button is read in a new tab, then the tool returns to LinkedIn.
- Date posted column: date from LinkedIn's relative time; for reposted matches the original date is looked up on the careers page.
- Favorite companies (with aliases) are highlighted with a soft row gradient and a ★ Favorite label.
- Each run is saved as an Excel report in `reports\Wednesday_09_Dec_26_8-51_AM\` style folders (":" is not allowed in Windows names, so 8-51 = 8:51), with a Found on page column. A Reports page lists every run with Open in Excel / Download links.
- Interface built on a small design system (tokens + components, light and dark): see DESIGN-SYSTEM.md.

## 1. Setup and run (Windows PowerShell)

````powershell
cd "C:\Users\rahul\Claude\GOD automations\linkedin-job-finder"
npm install                     # first time only
npx playwright install chromium # optional: only if Google Chrome is not installed
npm test                        # optional: 72 unit tests
npm start                       # opens http://127.0.0.1:3210
````

## 2. Folder tree

````
linkedin-job-finder/
├─ package.json
├─ tsconfig.json
├─ playwright.config.ts
├─ .gitignore
├─ README.md
├─ DESIGN-SYSTEM.md                   interface tokens, components, usability rules
├─ public/                            interface
│  ├─ index.html                      steps, run card, settings card, results tabs
│  ├─ app.js                          controls, live status, results filter/tabs, settings editor
│  ├─ reports.html                    Reports page
│  ├─ reports.js                      Reports page: list, open in Excel, download, create Excel
│  └─ styles.css                      design system (tokens, components, light/dark)
├─ src/
│  ├─ server.ts                       local web server + API (status, start, settings, CSV)
│  ├─ types.ts                        shared types
│  ├─ config/search-config.ts         default queries, Date posted options, page limit, India, delays
│  ├─ config/user-settings.ts         load / check / save settings.json
│  ├─ config/favorite-companies.ts    favorite companies, aliases, matching
│  ├─ dates/posted-date.ts            LinkedIn posting time, original date from careers page
│  ├─ linkedin/locators.ts            LinkedIn locators
│  ├─ linkedin/browser-helpers.ts     read-only script run inside the LinkedIn tab
│  ├─ linkedin/linkedin-page.ts       LinkedIn page interactions
│  ├─ careers/careers-page.ts         opens a careers page in a new tab, reads it, closes it
│  ├─ careers/careers-text.ts         Apply-link decoding, job-detail address, title check
│  ├─ matching/experience-matcher.ts  experience matching (2 years)
│  ├─ report/report-name.ts           names like Wednesday_09_Dec_26_8-51_AM (India time)
│  ├─ report/report-generator.ts      results; saves each run's folder (Excel, CSV, MD, JSON, summary)
│  ├─ report/excel-report.ts          the Excel report: Summary, Matches, Unclear, Unchecked, All jobs checked
│  ├─ report/report-library.ts        lists saved runs, safe paths, Excel for older runs
│  └─ automation/runner.ts            orchestration: login wait, queries, pages, careers check, retries
├─ tools/setup.sh                     one-step setup (Git Bash): checks, npm install, exceljs 4.4.0, tests
├─ tests/
│  ├─ experience-matcher.spec.ts
│  ├─ careers-text.spec.ts
│  ├─ user-settings.spec.ts
│  ├─ posted-date.spec.ts
│  ├─ favorite-companies.spec.ts
│  └─ excel-report.spec.ts
├─ settings.json                      created when you save settings
├─ browser-profile/                   created on first run (your login, keep private)
└─ reports/                           created on first run
````

## 3. Code

### `package.json`

````json
{
  "name": "linkedin-job-finder",
  "version": "1.0.0",
  "private": true,
  "description": "Finds LinkedIn jobs in India that accept 2 years of experience. Local web UI + Playwright.",
  "scripts": {
    "start": "tsx src/server.ts",
    "test": "playwright test",
    "typecheck": "tsc --noEmit"
  },
  "devDependencies": {
    "@playwright/test": "1.65.2",
    "@types/node": "^26.6.11",
    "tsx": "^4.23.15",
    "typescript": "^7.0.2"
  },
  "dependencies": {
    "exceljs": "4.4.0"
  },
  "overrides": {
    "unzipper": "0.12.5",
    "uuid": "11.1.1"
  }
}
````

### `tsconfig.json`

````json
{
  "compilerOptions": {
    "target": "ES2023",
    "lib": ["ES2023", "DOM"],
    "module": "preserve",
    "moduleResolution": "bundler",
    "strict": true,
    "noEmit": true,
    "skipLibCheck": true,
    "types": ["node"],
    "forceConsistentCasingInFileNames": true
  },
  "include": ["src", "tests", "playwright.config.ts"]
}
````

### `playwright.config.ts`

````ts
import { defineConfig } from '@playwright/test';

// Only unit tests live here; the LinkedIn automation runs from the web interface.
export default defineConfig({
  testDir: './tests',
  reporter: 'list',
});
````

### `.gitignore`

````text
node_modules/
browser-profile/
reports/
test-results/
playwright-report/
settings.json
ui-backup/
````

### `tools/setup.sh`

````bash
#!/usr/bin/env bash
# LinkedIn Job Finder: one-step setup.
#
# Checks Node.js, npm and Google Chrome, installs the packages (safely: never
# "npm audit fix --force", which breaks the Excel report), checks the Excel library
# version, runs the type check and the unit tests, then tells you how to start.
#
# Run from anywhere (Git Bash on Windows, or a terminal on macOS/Linux):
#   bash tools/setup.sh            set up and test
#   bash tools/setup.sh --start    set up, test, then start the tool
#   bash tools/setup.sh --no-tests set up without the type check and tests
#   bash tools/setup.sh --help
#
# It never logs in to LinkedIn, never deletes your settings, reports or browser-profile folder.

set -euo pipefail

START=false
TESTS=true
for arg in "$@"; do
  case "$arg" in
    --start) START=true ;;
    --no-tests) TESTS=false ;;
    -h | --help)
      sed -n '2,15p' "$0" | sed 's/^# \{0,1\}//'
      exit 0
      ;;
    *)
      echo "Unknown option: $arg (use --help)" >&2
      exit 2
      ;;
  esac
done

# Colours only when the output is a terminal.
if [ -t 1 ]; then
  BOLD=$'\e[1m' GREEN=$'\e[32m' YELLOW=$'\e[33m' RED=$'\e[31m' RESET=$'\e[0m'
else
  BOLD='' GREEN='' YELLOW='' RED='' RESET=''
fi
step() { printf '\n%s==> %s%s\n' "$BOLD" "$1" "$RESET"; }
ok() { printf '%s  ok%s  %s\n' "$GREEN" "$RESET" "$1"; }
warn() { printf '%s  !%s   %s\n' "$YELLOW" "$RESET" "$1"; }
fail() {
  printf '%s  x%s   %s\n' "$RED" "$RESET" "$1" >&2
  exit 1
}

# Work in the project folder (the one above tools/), wherever the script is run from.
PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$PROJECT_DIR"
[ -f package.json ] || fail "package.json not found in $PROJECT_DIR. Keep setup.sh inside the tools folder of the project."

printf '%sLinkedIn Job Finder setup%s\nFolder: %s\n' "$BOLD" "$RESET" "$PROJECT_DIR"

# ---------------------------------------------------------------- Node and npm
step "Checking Node.js and npm"
MIN_NODE=20
command -v node > /dev/null 2>&1 || fail "Node.js is not installed. Install the LTS version from https://nodejs.org, then run this again."
command -v npm > /dev/null 2>&1 || fail "npm is not installed (it comes with Node.js). Reinstall Node.js from https://nodejs.org."
NODE_VERSION="$(node --version)"
NODE_MAJOR="${NODE_VERSION#v}"
NODE_MAJOR="${NODE_MAJOR%%.*}"
if [ "$NODE_MAJOR" -lt "$MIN_NODE" ]; then
  fail "Node.js $NODE_VERSION is too old. Version $MIN_NODE or newer is needed: https://nodejs.org"
fi
ok "Node.js $NODE_VERSION, npm $(npm --version)"

# ---------------------------------------------------------------- Google Chrome
step "Checking Google Chrome"
# The tool opens your installed Chrome (BROWSER_SETTINGS.channel = 'chrome' in src/config/search-config.ts).
CHROME=""
for candidate in \
  "/c/Program Files/Google/Chrome/Application/chrome.exe" \
  "/c/Program Files (x86)/Google/Chrome/Application/chrome.exe" \
  "${LOCALAPPDATA:-}/Google/Chrome/Application/chrome.exe" \
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"; do
  if [ -n "$candidate" ] && [ -f "$candidate" ]; then
    CHROME="$candidate"
    break
  fi
done
if [ -z "$CHROME" ]; then
  for name in google-chrome google-chrome-stable chrome; do
    if command -v "$name" > /dev/null 2>&1; then
      CHROME="$(command -v "$name")"
      break
    fi
  done
fi
if [ -n "$CHROME" ]; then
  ok "Chrome found: $CHROME"
else
  warn "Google Chrome was not found. Install it from https://www.google.com/chrome/"
  warn "or set channel to undefined in src/config/search-config.ts and run: npx playwright install chromium"
fi

# ---------------------------------------------------------------- Packages
step "Installing packages (npm install)"
# Plain install only. "npm audit fix --force" swaps exceljs 4.4.0 for a very old version.
npm install --no-fund --no-audit
ok "Packages installed"
warn "Do not run \"npm audit fix --force\": it breaks the Excel report. The one moderate glob warning is not used here (see README)."
warn "The esbuild \"allow-scripts\" note from npm can be ignored."

step "Checking the Excel library version"
EXCELJS_VERSION="$(node -p "require('exceljs/package.json').version" 2> /dev/null || echo missing)"
if [ "$EXCELJS_VERSION" = "4.4.0" ]; then
  ok "exceljs $EXCELJS_VERSION"
else
  warn "exceljs is $EXCELJS_VERSION, expected 4.4.0 (the Excel report needs it). Fixing..."
  npm install exceljs@4.4.0 --save-exact --no-fund --no-audit
  ok "exceljs 4.4.0 installed"
fi

# ---------------------------------------------------------------- Checks
if [ "$TESTS" = true ]; then
  step "Type check (npm run typecheck)"
  npm run --silent typecheck
  ok "No type errors"

  step "Unit tests (npm test, no browser needed)"
  npm test --silent -- --reporter=dot
  rm -rf test-results
  ok "All tests passed"
else
  warn "Type check and tests skipped (--no-tests)"
fi

# ---------------------------------------------------------------- Done
step "Setup finished"
[ -f settings.json ] && ok "Your saved settings.json is kept" || ok "Default settings will be used (save your own in the interface)"
cat << EOF

Start the tool:
  npm start
Then open http://127.0.0.1:3210 (it opens by itself), check Search settings,
click Start Automation and log in to LinkedIn yourself in the Chrome window.
Stop the tool with Ctrl+C in this window.
EOF

if [ "$START" = true ]; then
  step "Starting the tool (npm start)"
  exec npm start
fi
````

### `src/types.ts`

````ts
// Shared types for the whole tool.
import type { PostedInfo } from './dates/posted-date';

export type Verdict = 'match' | 'no-match' | 'unclear';

/** One experience requirement found in a job description. */
export interface ExperienceRequirement {
  /** The original sentence or line it came from. */
  text: string;
  /** Minimum years asked for (0 when only a maximum is given). */
  min: number;
  /** Maximum years accepted, or null when there is no upper limit. */
  max: number | null;
  /** "more than 2 years" means strictly above 2. */
  strictMin: boolean;
  /** "less than 3 years" means strictly below 3. */
  strictMax: boolean;
  /** False when the line says preferred, nice to have, a plus, and so on. */
  mandatory: boolean;
}

export interface ExperienceAnalysis {
  verdict: Verdict;
  reason: string;
  requirements: ExperienceRequirement[];
  /** Exact text of the mandatory requirements, for the report. */
  evidence: string;
}

export interface JobDetails {
  jobId: string;
  title: string;
  company: string;
  location: string;
  url: string;
  description: string;
  /** Link behind LinkedIn's "Apply on company website" button, or null (Easy Apply or none). */
  applyHref: string | null;
  /** LinkedIn's line under the title: location · posting time · applicants. */
  postedLine: string;
}

/** What happened when the employer's careers page was checked. */
export interface CareersCheck {
  /** The careers page link taken from the Apply button. */
  url: string | null;
  /** True when the experience in the result came from the careers page. */
  used: boolean;
  note: string;
}

export interface JobRecord {
  jobId: string;
  title: string;
  company: string;
  location: string;
  url: string;
  /** Every search query whose results contained this job. */
  queries: string[];
  /** Result page where each search found it, e.g. [{ query: 'Q1', page: 2 }]. */
  foundOn: FoundOn[];
  analysis: ExperienceAnalysis;
  /** Set only when LinkedIn gave no required experience and the careers page was tried. */
  careers?: CareersCheck;
  /** Posting date (original date from the careers page for reposted jobs, when found). */
  posted: PostedInfo;
  checkedAt: string;
}

export interface FoundOn {
  query: string;
  page: number;
}

export interface UncheckedItem {
  kind: 'query' | 'page' | 'job' | 'careers-page';
  query: string;
  page?: number;
  jobId?: string;
  title?: string;
  url?: string;
  reason: string;
}

export type RunPhase =
  | 'idle'
  | 'launching'
  | 'waiting-for-login'
  | 'running'
  | 'paused'
  | 'stopping'
  | 'finished'
  | 'error';

export interface RunStatus {
  phase: RunPhase;
  message: string;
  totalQueries: number;
  /** Date posted label of the current run, e.g. "Past 24 hours". */
  datePosted: string | null;
  /** Years of experience this run matches against. */
  experienceYears: number | null;
  currentQueryIndex: number | null;
  currentQuery: string | null;
  page: number | null;
  jobOnPage: number | null;
  jobsOnPage: number | null;
  jobsChecked: number;
  uniqueMatches: number;
  uncheckedCount: number;
  startedAt: string | null;
  finishedAt: string | null;
  reportDir: string | null;
  /** Folder name of this run's report in reports\, e.g. "Wednesday_09_Dec_26_8-51_AM". */
  reportFolder: string | null;
  /** The Excel file in that folder. */
  reportExcel: string | null;
  log: string[];
}

export interface MatchRow {
  title: string;
  company: string;
  location: string;
  link: string;
  queries: string[];
  experience: string;
  /** 'LinkedIn' or 'Careers page'. */
  source: string;
  /** Careers page link when the experience came from there. */
  careersUrl: string | null;
  /** Text for the "Date posted" column. */
  posted: string;
  /** Careers page the original date came from (reposted jobs). */
  postedUrl: string | null;
  /** Name from your favorite companies list, or null. */
  favorite: string | null;
  /** Result page where each search found it. */
  foundOn: FoundOn[];
}

export interface RunResults {
  matches: MatchRow[];
  unclear: {
    title: string;
    company: string;
    link: string;
    queries: string[];
    reason: string;
    careersUrl: string | null;
    posted: string;
    favorite: string | null;
    foundOn: FoundOn[];
  }[];
  unchecked: UncheckedItem[];
}
````

### `src/config/search-config.ts`

````ts
// What to search for and how. Edit this file to change queries or speed.

export interface SearchQuery {
  /** Short label shown in the UI and reports. */
  id: string;
  /** Sent to LinkedIn exactly as written. */
  text: string;
}

/**
 * Default searches. Each line is one LinkedIn Jobs search, sent exactly as written.
 * You can change them in the interface ("Search settings"); that saves them to settings.json.
 */
export const DEFAULT_QUERY_TEXTS: readonly string[] = [
  'Angular AND Java AND ("Software Engineer" OR "Full Stack Developer" OR "Full Stack Engineer" OR "Fullstack Developer" OR "Technical Analyst" OR "Application Developer" OR "Software Developer")',
  '("Software Engineer" OR "Software Developer" OR "Full Stack Developer" OR "Java Full Stack Developer" OR "Application Developer") AND Angular AND Java AND "Spring Boot" AND ("2 years" OR "2+ years" OR "1-3 years" OR "1 to 3 years") NOT ("Senior" OR "Lead" OR "Principal" OR "Architect" OR "Manager")',
  '"Software Engineer" Angular Java Spring Boot "Software Developer" Angular Java Spring Boot "Full Stack Developer" Angular Spring Boot "Java Full Stack Developer" Angular "Application Developer" Angular Java "Associate Software Engineer" Angular Java',
];

/**
 * LinkedIn's Date posted choices: URL value (f_TPR = seconds back, "r" + seconds) and the label
 * LinkedIn shows in its Date posted filter.
 */
export const DATE_POSTED_OPTIONS = [
  { value: 'r86400', label: 'Past 24 hours' },
  { value: 'r172800', label: 'Past 2 days' },
  { value: 'r604800', label: 'Past week' },
  { value: 'r2592000', label: 'Past month' },
] as const;

export type DatePostedValue = (typeof DATE_POSTED_OPTIONS)[number]['value'];

export const DEFAULT_DATE_POSTED: DatePostedValue = 'r86400';

export function datePostedLabel(value: string): string {
  return DATE_POSTED_OPTIONS.find(o => o.value === value)?.label ?? 'Past 24 hours';
}

/** Pages scanned per search unless you change it in Search settings (LinkedIn shows 25 jobs a page). */
export const DEFAULT_MAX_PAGES = 5;
/** LinkedIn itself stops at about 40 pages. */
export const MAX_PAGES_LIMIT = 40;

/**
 * Your experience in years, unless you change it in Search settings. A job matches when every
 * required experience figure accepts this many years (2 matches "1-3 years" and "2+ years", not "3+ years").
 */
export const DEFAULT_EXPERIENCE_YEARS = 2;
export const MAX_EXPERIENCE_YEARS = 30;

export const SEARCH_SETTINGS = {
  /** Location for every search. */
  location: 'India',
  /** LinkedIn's id for India; keeps the location exact. */
  geoId: '102713980',
  /** Pause between opening jobs, so LinkedIn is not hammered. */
  delayBetweenJobsMs: 1500,
  /** Pause between pages and between searches. */
  delayBetweenPagesMs: 3000,
  pageLoadTimeoutMs: 30_000,
  jobDetailTimeoutMs: 15_000,
} as const;

/** When LinkedIn's description gives no required experience, read the employer's careers page. */
export const CAREERS_PAGE_SETTINGS = {
  /** Set to false to switch this off. */
  enabled: true,
  /** Longest wait for the careers page to open. */
  loadTimeoutMs: 30_000,
  /** Careers sites often load the job text late; wait up to this long for the text to stop changing. */
  settleTimeoutMs: 12_000,
} as const;

export const BROWSER_SETTINGS = {
  /** 'chrome' uses your installed Google Chrome. Set to undefined to use Playwright's Chromium. */
  channel: 'chrome' as 'chrome' | 'msedge' | undefined,
  /** Separate browser profile for this tool; keeps you logged in between runs. Never share this folder. */
  profileDir: 'browser-profile',
  viewport: { width: 1400, height: 900 },
};

export const UI_SETTINGS = {
  /** The large animated banner at the top of the Search and Reports pages. true shows it. Restart the tool after a change. */
  showHeroBanner: false,
};

export const SERVER_SETTINGS = {
  host: '127.0.0.1',
  port: Number(process.env.PORT ?? 3210),
};

export function buildSearchUrl(query: SearchQuery, datePosted: string): string {
  const url = new URL('https://www.linkedin.com/jobs/search-results/');
  url.searchParams.set('keywords', query.text);
  url.searchParams.set('location', SEARCH_SETTINGS.location);
  url.searchParams.set('geoId', SEARCH_SETTINGS.geoId);
  if (datePosted) url.searchParams.set('f_TPR', datePosted);
  return url.toString();
}

export function jobUrl(jobId: string): string {
  return `https://www.linkedin.com/jobs/view/${jobId}/`;
}
````

### `src/config/user-settings.ts`

````ts
// Settings you change in the interface: the search queries (each on or off), Date posted,
// pages per search and your years of experience.
// Saved to settings.json in the project folder; a run uses the settings saved when it starts.
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  DATE_POSTED_OPTIONS,
  DEFAULT_DATE_POSTED,
  DEFAULT_EXPERIENCE_YEARS,
  DEFAULT_MAX_PAGES,
  DEFAULT_QUERY_TEXTS,
  MAX_EXPERIENCE_YEARS,
  MAX_PAGES_LIMIT,
  type DatePostedValue,
  type SearchQuery,
} from './search-config';

export interface QuerySetting {
  /** One LinkedIn search, sent exactly as written. */
  text: string;
  /** Off = kept in the list but skipped when a run starts. */
  enabled: boolean;
}

export interface UserSettings {
  queries: QuerySetting[];
  /** LinkedIn's Date posted value: r86400 (24 hours), r172800 (2 days), r604800 (week), r2592000 (month). */
  datePosted: DatePostedValue;
  /** Most result pages scanned per search; a search stops earlier when LinkedIn has no more results. */
  maxPagesPerQuery: number;
  /** Your experience in years; a job matches when every required experience figure accepts it. */
  experienceYears: number;
}

export const MAX_QUERIES = 20;
export const MAX_QUERY_LENGTH = 2000;

export const SETTINGS_FILE = path.resolve(__dirname, '..', '..', 'settings.json');

export function defaultSettings(): UserSettings {
  return {
    queries: DEFAULT_QUERY_TEXTS.map(text => ({ text, enabled: true })),
    datePosted: DEFAULT_DATE_POSTED,
    maxPagesPerQuery: DEFAULT_MAX_PAGES,
    experienceYears: DEFAULT_EXPERIENCE_YEARS,
  };
}

/** Accepts { text, enabled } or a plain string (settings.json saved by an older version = on). */
function readQuery(q: unknown): QuerySetting {
  if (typeof q === 'string') return { text: q.trim(), enabled: true };
  if (q && typeof q === 'object') {
    const { text, enabled } = q as { text?: unknown; enabled?: unknown };
    return { text: typeof text === 'string' ? text.trim() : '', enabled: enabled !== false };
  }
  return { text: '', enabled: false };
}

/** Checks settings sent by the interface. Query text is kept exactly; only blank lines and outer spaces go. */
export function validateSettings(input: unknown): { ok: true; settings: UserSettings } | { ok: false; message: string } {
  if (!input || typeof input !== 'object') return { ok: false, message: 'Settings are missing.' };
  const raw = input as { queries?: unknown; datePosted?: unknown; maxPagesPerQuery?: unknown; experienceYears?: unknown };
  if (!Array.isArray(raw.queries)) return { ok: false, message: 'Queries must be a list.' };
  const queries = raw.queries.map(readQuery).filter(q => q.text.length > 0);
  if (queries.length === 0) return { ok: false, message: 'Add at least one search query.' };
  if (queries.length > MAX_QUERIES) return { ok: false, message: `Use at most ${MAX_QUERIES} queries.` };
  const tooLong = queries.findIndex(q => q.text.length > MAX_QUERY_LENGTH);
  if (tooLong !== -1) return { ok: false, message: `Query ${tooLong + 1} is longer than ${MAX_QUERY_LENGTH} characters.` };
  if (!queries.some(q => q.enabled)) return { ok: false, message: 'Turn on at least one search query.' };
  // Missing, or "Any time" ('') saved by an older version: use the default (Past 24 hours).
  const datePosted = raw.datePosted === undefined || raw.datePosted === '' ? DEFAULT_DATE_POSTED : raw.datePosted;
  const option = DATE_POSTED_OPTIONS.find(o => o.value === datePosted);
  if (!option) return { ok: false, message: 'Choose a Date posted option.' };
  // Missing in settings.json saved by an older version: use the default.
  const pages = raw.maxPagesPerQuery === undefined ? DEFAULT_MAX_PAGES : Number(raw.maxPagesPerQuery);
  if (!Number.isInteger(pages) || pages < 1 || pages > MAX_PAGES_LIMIT) {
    return { ok: false, message: `Pages per search must be a whole number from 1 to ${MAX_PAGES_LIMIT}.` };
  }
  // Missing in settings.json saved by an older version: use the default. A blank box is not 0 years.
  const blank = raw.experienceYears === null || (typeof raw.experienceYears === 'string' && raw.experienceYears.trim() === '');
  const years = raw.experienceYears === undefined ? DEFAULT_EXPERIENCE_YEARS : blank ? NaN : Number(raw.experienceYears);
  if (!Number.isFinite(years) || years < 0 || years > MAX_EXPERIENCE_YEARS || !Number.isInteger(years * 2)) {
    return { ok: false, message: `Years of experience must be from 0 to ${MAX_EXPERIENCE_YEARS}, in whole or half years (e.g. 2 or 2.5).` };
  }
  return { ok: true, settings: { queries, datePosted: option.value, maxPagesPerQuery: pages, experienceYears: years } };
}

/** Saved settings, or the defaults when nothing valid is saved yet. */
export async function loadSettings(): Promise<UserSettings> {
  try {
    const checked = validateSettings(JSON.parse(await fs.readFile(SETTINGS_FILE, 'utf8')));
    if (checked.ok) return checked.settings;
  } catch {
    // No file yet, or it was edited by hand into something unreadable.
  }
  return defaultSettings();
}

export async function saveSettings(settings: UserSettings): Promise<void> {
  await fs.writeFile(SETTINGS_FILE, JSON.stringify(settings, null, 2) + '\n', 'utf8');
}

/**
 * The searches a run does: only queries that are on. Each keeps its number from the editor,
 * so with Q2 off the run does Q1 and Q3.
 */
export function toSearchQueries(queries: QuerySetting[]): SearchQuery[] {
  return queries.flatMap((q, i) => (q.enabled ? [{ id: `Q${i + 1}`, text: q.text }] : []));
}
````

### `src/config/favorite-companies.ts`

````ts
// Your favorite companies. Their jobs are highlighted in the results.
// Matching ignores case, punctuation and spacing, and checks the start of LinkedIn's company name,
// so "Tata Consultancy Services", "TCS" and "HCL Tech" / "HCLTech" all match.
// To add a company: add { name, aliases } below. An alias must be the first word(s) of the company name.

export interface FavoriteCompany {
  /** Name shown in the interface. */
  name: string;
  /** Other names LinkedIn may use (the name itself is always checked too). */
  aliases: string[];
}

export const FAVORITE_COMPANIES: FavoriteCompany[] = [
  { name: 'EY', aliases: ['Ernst & Young', 'EY GDS', 'EY Global Delivery Services'] },
  { name: 'PwC', aliases: ['PricewaterhouseCoopers', 'PwC India', 'PwC Acceleration Center'] },
  { name: 'Deloitte', aliases: ['Deloitte USI', 'Deloitte India'] },
  { name: 'KPMG', aliases: ['KPMG India', 'KPMG Global Services'] },
  { name: 'UST Global', aliases: ['UST'] },
  // Quest Global and Quess Corp are different companies: each matches only its own names.
  { name: 'Quest Global', aliases: ['QuEST Global Engineering', 'QuEST Global Services'] },
  { name: 'Quess Corp Limited', aliases: ['Quess Corp', 'Quess', 'Quess IT Staffing'] },
  { name: 'Presidio', aliases: [] },
  { name: 'Photon', aliases: ['Photon Infotech', 'Photon Interactive'] },
  { name: 'TCS', aliases: ['Tata Consultancy Services'] },
  { name: 'Cognizant', aliases: ['Cognizant Technology Solutions'] },
  { name: 'Accenture', aliases: ['Accenture in India'] },
  { name: 'Infosys', aliases: [] },
  { name: 'Capgemini', aliases: ['Capgemini Engineering'] },
  { name: 'HCLTech', aliases: ['HCL Technologies', 'HCL Tech'] },
  { name: 'LTIMindtree', aliases: ['LTI Mindtree', 'Larsen & Toubro Infotech', 'Mindtree', 'LTI'] },
  { name: 'Tech Mahindra', aliases: [] },
  { name: 'KLA', aliases: ['KLA Corporation', 'KLA-Tencor'] },
  { name: 'IBM', aliases: ['International Business Machines'] },
  { name: 'Hexaware Technologies', aliases: ['Hexaware'] },
  { name: 'Onward Technologies', aliases: [] },
  { name: 'Freshworks', aliases: [] },
  { name: 'NielsenIQ (NIQ)', aliases: ['NielsenIQ', 'NIQ', 'Nielsen IQ'] },
  { name: 'Concentrix', aliases: [] },
  { name: 'Comcast', aliases: [] },
  { name: 'Genpact', aliases: [] },
  { name: 'Citi', aliases: ['Citigroup', 'Citibank', 'Citicorp'] },
  { name: 'Virtusa', aliases: [] },
  { name: 'Cisco', aliases: ['Cisco Systems'] },
  { name: 'DXC Technology', aliases: ['DXC'] },
  { name: 'BNP Paribas', aliases: [] },
  { name: 'NTT DATA', aliases: [] },
  { name: 'Siemens', aliases: [] },
  { name: 'Kyndryl', aliases: [] },
  { name: 'EPAM Systems', aliases: ['EPAM'] },
  { name: 'CGI', aliases: [] },
  { name: 'Publicis Sapient', aliases: [] },
  { name: 'Persistent Systems', aliases: ['Persistent'] },
  { name: 'Coforge', aliases: [] },
  { name: 'Mphasis', aliases: [] },
  { name: 'NatWest', aliases: ['NatWest Group'] },
  { name: 'Expedia', aliases: ['Expedia Group'] },
  { name: 'Pine Labs', aliases: [] },
  { name: 'MakeMyTrip', aliases: ['Make My Trip'] },
  { name: 'Ramco', aliases: ['Ramco Systems'] },
  { name: 'Amazon', aliases: ['Amazon Web Services', 'AWS'] },
  { name: 'Flipkart', aliases: [] },
  { name: 'Hewlett Packard', aliases: ['Hewlett Packard Enterprise', 'HPE', 'HP', 'HP Inc'] },
  { name: 'Walmart', aliases: ['Walmart Global Tech'] },
  { name: 'HTC Global Services', aliases: ['HTC Global'] },
];

/** "Ernst & Young" -> ["ernst", "young"]; "KLA-Tencor" -> ["kla", "tencor"]. */
function words(name: string): string[] {
  const list = name
    .toLowerCase()
    .replace(/&/g, ' ')
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  return list[0] === 'the' ? list.slice(1) : list;
}

/**
 * True when the company name starts with the alias, word by word ("Accenture in India" starts
 * with "Accenture"), or when its first words written together equal the alias written together
 * ("HCL Tech" = "HCLTech", "Make My Trip" = "MakeMyTrip"). Whole words only, so "Citi" does not
 * match "CitiusTech" and "Quest Global" does not match "Quess Corp".
 */
function startsWith(company: string[], alias: string[]): boolean {
  if (alias.length === 0 || company.length === 0) return false;
  if (alias.every((w, i) => company[i] === w)) return true;
  const aliasJoined = alias.join('');
  for (let n = 1; n <= Math.min(4, company.length); n++) {
    if (company.slice(0, n).join('') === aliasJoined) return true;
  }
  return false;
}

/** Name of the favorite company this LinkedIn company name belongs to, or null. */
export function favoriteCompany(company: string, list: FavoriteCompany[] = FAVORITE_COMPANIES): string | null {
  const companyWords = words(company);
  for (const fav of list) {
    for (const alias of [fav.name, ...fav.aliases]) {
      if (startsWith(companyWords, words(alias))) return fav.name;
    }
  }
  return null;
}
````

### `src/dates/posted-date.ts`

````ts
// Posting dates. LinkedIn shows only relative times ("5 days ago", "Reposted 14 hours ago"),
// so the date is worked out from that. For a reposted job the original date is looked for
// on the employer's careers page. No browser needed, so this is unit tested.

export interface LinkedInPosted {
  /** The text as LinkedIn showed it, e.g. "Reposted 2 days ago". */
  text: string;
  reposted: boolean;
  /** "2 days ago" (without "Reposted"). */
  ago: string;
  /** Date worked out from the relative time, or null if it could not be. */
  date: Date | null;
}

export interface CareersPostedDate {
  /** Date as shown in the table, e.g. "28 Nov 2026". */
  display: string;
  /** Where on the page it was found. */
  how: string;
}

export interface PostedInfo {
  linkedinText: string | null;
  reposted: boolean;
  /** Date from LinkedIn's relative time (YYYY-MM-DD), approximate. */
  linkedinDate: string | null;
  /** Original date from the careers page, for reposted jobs. */
  original: (CareersPostedDate & { url: string }) | null;
  /** Text for the "Date posted" column. */
  display: string;
}

const UNIT_MS: Record<string, number> = {
  second: 1_000,
  minute: 60_000,
  hour: 3_600_000,
  day: 86_400_000,
  week: 7 * 86_400_000,
  month: 30 * 86_400_000,
  year: 365 * 86_400_000,
};

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** "8 Dec 2026", in India time. */
export function formatDate(date: Date): string {
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
}

const isoDay = (date: Date) => date.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

const RELATIVE = /\b(\d+|an?|one)\+?\s*(second|minute|hour|day|week|month|year)s?\s+ago\b/i;

/** Date for a relative time such as "3 days ago", "an hour ago", "today", "yesterday". */
function relativeDate(text: string, now: Date): Date | null {
  if (/\b(just now|today)\b/i.test(text)) return now;
  if (/\byesterday\b/i.test(text)) return new Date(now.getTime() - UNIT_MS.day);
  const m = RELATIVE.exec(text);
  if (!m || text.includes('+')) return null; // "30+ days ago" is not a date
  const amount = /^\d+$/.test(m[1]) ? Number(m[1]) : 1;
  return new Date(now.getTime() - amount * UNIT_MS[m[2].toLowerCase()]);
}

/**
 * Finds the posting time in LinkedIn's line under the job title, e.g.
 * "Chennai, Tamil Nadu, India · Reposted 14 hours ago · Over 100 people clicked apply".
 */
export function parseLinkedInPosted(text: string | null | undefined, now = new Date()): LinkedInPosted | null {
  if (!text) return null;
  const part = text
    .split('·')
    .map(s => s.trim())
    .find(s => RELATIVE.test(s) || /^(reposted\s+)?(just now|today|yesterday)$/i.test(s) || /^(re)?posted\b/i.test(s));
  if (!part) return null;
  const reposted = /^reposted\b/i.test(part);
  const ago = part.replace(/^(re)?posted\s*(on\s*)?/i, '').trim();
  return { text: part, reposted, ago, date: relativeDate(ago, now) };
}

/** Builds a date from parts; null if impossible or in the future. */
function makeDate(year: number, month: number, day: number, now: Date): Date | null {
  if (year < 100) year += 2000;
  const d = new Date(Date.UTC(year, month, day, 6)); // 06:00 UTC = midday in India
  if (d.getUTCMonth() !== month || d.getUTCDate() !== day) return null;
  if (d.getTime() > now.getTime() + UNIT_MS.day) return null;
  return d;
}

const monthIndex = (name: string) => MONTHS.indexOf(name.slice(0, 3).toLowerCase());

/** Reads one written date. Returns the display text, or null when it is not a date. */
function readDate(raw: string, now: Date): string | null {
  const s = raw.trim();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s);
  if (m) {
    const d = makeDate(+m[1], +m[2] - 1, +m[3], now);
    return d ? formatDate(d) : null;
  }
  m = /^(\d{1,2})[\s\-./]+([A-Za-z]{3,9})[\s\-.,/]+(\d{2,4})\b/.exec(s); // 28 Nov 2026, 28-Nov-26
  if (m && monthIndex(m[2]) !== -1) {
    const d = makeDate(+m[3], monthIndex(m[2]), +m[1], now);
    return d ? formatDate(d) : null;
  }
  m = /^([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})\b/.exec(s); // Nov 28, 2026
  if (m && monthIndex(m[1]) !== -1) {
    const d = makeDate(+m[3], monthIndex(m[1]), +m[2], now);
    return d ? formatDate(d) : null;
  }
  m = /^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4})\b/.exec(s); // 28/11/2026 or 11/28/2026
  if (m) {
    const [a, b, y] = [+m[1], +m[2], +m[3]];
    if (a > 12) {
      const d = makeDate(y, b - 1, a, now);
      return d ? formatDate(d) : null;
    }
    if (b > 12) {
      const d = makeDate(y, a - 1, b, now);
      return d ? formatDate(d) : null;
    }
    // Could be day/month or month/day: show it exactly as written.
    return makeDate(y, b - 1, a, now) || makeDate(y, a - 1, b, now) ? `${m[0]} (as written)` : null;
  }
  const rel = relativeDate(s.slice(0, 30), now);
  if (rel) return formatDate(rel);
  if (/^\d+\+\s*days?\s+ago/i.test(s)) return `${s.match(/^\d+\+\s*days?\s+ago/i)![0]} (as written)`;
  return null;
}

/** Walks JSON-LD for a JobPosting's datePosted. */
function jsonLdDatePosted(blocks: string[]): string | null {
  const visit = (node: unknown): string | null => {
    if (!node || typeof node !== 'object') return null;
    if (Array.isArray(node)) {
      for (const n of node) {
        const found = visit(n);
        if (found) return found;
      }
      return null;
    }
    const obj = node as Record<string, unknown>;
    const type = obj['@type'];
    const isJob = type === 'JobPosting' || (Array.isArray(type) && type.includes('JobPosting'));
    if (isJob && typeof obj.datePosted === 'string') return obj.datePosted;
    return visit(obj['@graph']);
  };
  for (const block of blocks) {
    try {
      const found = visit(JSON.parse(block));
      if (found) return found;
    } catch {
      // Broken JSON-LD on the careers site: skip it.
    }
  }
  return null;
}

const DATE_LABEL =
  /\b(date posted|posted date|posting date|posted on|job posted on|job posted|publish(?:ed)? (?:date|on)|published|date published|opening date|posted)\b\s*[:\-–]?\s*/i;

/**
 * The original posting date on an employer's careers page: first the page's job data
 * (schema.org JobPosting "datePosted", used by Workday, Avature, Greenhouse and others),
 * then a "Posted on / Date posted / Posting date" line in the text.
 */
export function originalDateFromCareersPage(text: string, jsonLd: string[], now = new Date()): CareersPostedDate | null {
  const fromData = jsonLdDatePosted(jsonLd);
  if (fromData) {
    const shown = readDate(fromData, now);
    if (shown) return { display: shown, how: 'job data on the careers page' };
  }
  const lines = text.split('\n').map(s => s.trim()).filter(Boolean);
  for (let i = 0; i < lines.length; i++) {
    const m = DATE_LABEL.exec(lines[i]);
    if (!m) continue;
    const after = lines[i].slice(m.index + m[0].length);
    // The date is either on the same line ("Posted on: 28 Nov 2026") or the next ("Date posted" / "28 Nov 2026").
    for (const candidate of [after, after ? '' : lines[i + 1] ?? '']) {
      if (!candidate) continue;
      const shown = readDate(candidate, now);
      if (shown) return { display: shown, how: `"${lines[i].slice(0, 60)}${after ? '' : ' ' + candidate.slice(0, 30)}"` };
    }
  }
  return null;
}

/** The "Date posted" cell. */
export function buildPostedInfo(
  linkedin: LinkedInPosted | null,
  original: (CareersPostedDate & { url: string }) | null,
): PostedInfo {
  const base = {
    linkedinText: linkedin?.text ?? null,
    reposted: linkedin?.reposted ?? false,
    linkedinDate: linkedin?.date ? isoDay(linkedin.date) : null,
    original: null as PostedInfo['original'],
  };
  if (!linkedin) return { ...base, display: 'Unknown (LinkedIn showed no posting time)' };
  if (linkedin.reposted) {
    if (original) {
      return { ...base, original, display: `${original.display} — original date, from careers page (reposted ${linkedin.ago})` };
    }
    return { ...base, display: `Original date unknown (reposted ${linkedin.ago})` };
  }
  return { ...base, display: linkedin.date ? `${formatDate(linkedin.date)} (${linkedin.ago})` : linkedin.ago };
}
````

### `src/linkedin/locators.ts`

````ts
// Every LinkedIn selector in one place. Checked on LinkedIn's jobs page on 2026-12-08.
// LinkedIn's new jobs UI uses random CSS class names, so these rely on stable
// attributes (componentkey, data-testid, aria-label) and visible text instead.
// If LinkedIn changes its page, fix this file first.

export const SELECTORS = {
  /** A job card in the results list. Its componentkey ends with the job id. */
  jobCard: 'div[role="button"][componentkey^="job-card-component-ref-"]',
  jobCardKeyPrefix: 'job-card-component-ref-',
  /** Older LinkedIn layouts, kept as a fallback. */
  legacyJobCard: 'li[data-occludable-job-id], div[data-job-id]',

  /** Title link in the job detail panel, e.g. /jobs/view/4499014706/ */
  detailTitleLink: 'main a[href*="/jobs/view/"]',
  /** Each scrolling column (results list, detail panel) has this test id. */
  lazyColumn: '[data-testid="lazy-column"]',

  /** The description sits under the "About the job" heading. */
  descriptionHeadingText: 'About the job',
  expandableTextBox: '[data-testid="expandable-text-box"]',
  /** The "… more" button inside the description box. */
  expandableTextButton: '[data-testid="expandable-text-button"]',
  legacyDescription: '#job-details, .jobs-description__content, .jobs-box__html-content',

  /** Filter pills under the search box. */
  filtersBar: '[componentkey="JobsSearchFilters"]',
  resultsHeader: '[componentkey="searchResultsHeaderComponent"]',

  /** Pagination. On the last page the next button's test id ends with "-hidden". */
  nextPageButton: '[data-testid="pagination-controls-next-button-visible"]',
  currentPageButton: '[data-testid^="pagination-indicator-"][aria-current="true"]',

  /** The "Apply ↗" link of jobs applied for on the company's own site (never Easy Apply). */
  externalApplyLink: 'a[aria-label="Apply on company website"]',

  /** Location pill, aria-label "Location India". */
  locationButton: 'button[aria-label^="Location"], [role="button"][aria-label^="Location"]',
} as const;

export const TEXT = {
  /** Labels the Date posted pill can show. */
  datePostedPill: /^(Date posted|Any time|Past 24 hours|Past 2 days|Past week|Past month)$/i,
  showResults: /^Show results$/i,
  noResults: /No matching jobs found|No results found|We couldn.t find a match|0 results/i,
  securityCheck: /security verification|quick security check|let.s do a quick|verify you.re a human|unusual activity|are you a robot/i,
};

/** Pages that mean LinkedIn wants the user, not the tool. */
export const BLOCKED_URL = /\/checkpoint\/|\/authwall|\/uas\/login|\/login(\?|\/|$)|\/signup|captcha/i;

/** Name of LinkedIn's login cookie. Its presence means the user is signed in. */
export const LOGIN_COOKIE = 'li_at';
````

### `src/linkedin/browser-helpers.ts`

````ts
// JavaScript that runs inside the LinkedIn tab. It reads the page; it never clicks Apply,
// Save, Dismiss or anything that changes your LinkedIn account.
// Kept as plain JavaScript text so the TypeScript runner cannot alter it.
import { SELECTORS } from './locators';

export const BROWSER_HELPERS = `
(() => {
  if (window.__ljf) return;
  // tsx can add __name() calls to functions sent to the page; make them harmless.
  window.__name = window.__name || function (f) { return f; };
  var S = ${JSON.stringify(SELECTORS)};

  function cardElements() {
    var list = Array.prototype.slice.call(document.querySelectorAll(S.jobCard));
    if (list.length) return list;
    return Array.prototype.slice.call(document.querySelectorAll(S.legacyJobCard));
  }

  function cardId(el) {
    var key = el.getAttribute('componentkey') || '';
    if (key.indexOf(S.jobCardKeyPrefix) === 0) return key.slice(S.jobCardKeyPrefix.length);
    return el.getAttribute('data-occludable-job-id') || el.getAttribute('data-job-id') || '';
  }

  function listScroller() {
    var first = cardElements()[0];
    var el = first ? first.parentElement : null;
    while (el && el !== document.body) {
      var style = getComputedStyle(el).overflowY;
      if ((style === 'auto' || style === 'scroll') && el.scrollHeight > el.clientHeight + 10) return el;
      el = el.parentElement;
    }
    return null;
  }

  function detailLink(id) {
    var links = document.querySelectorAll(S.detailTitleLink);
    for (var i = 0; i < links.length; i++) {
      if (links[i].pathname.indexOf('/jobs/view/' + id) !== -1) return links[i];
    }
    return null;
  }

  function descriptionBox(root) {
    var heads = root.querySelectorAll('h1, h2, h3');
    var wanted = S.descriptionHeadingText.toLowerCase();
    for (var i = 0; i < heads.length; i++) {
      var head = heads[i];
      if ((head.textContent || '').trim().toLowerCase() !== wanted) continue;
      var el = head.parentElement;
      while (el && el !== document.body) {
        var boxes = el.querySelectorAll(S.expandableTextBox);
        for (var j = 0; j < boxes.length; j++) {
          if (head.compareDocumentPosition(boxes[j]) & Node.DOCUMENT_POSITION_FOLLOWING) return boxes[j];
        }
        el = el.parentElement;
      }
    }
    return root.querySelector(S.legacyDescription) || document.querySelector(S.legacyDescription);
  }

  window.__ljf = {
    /** Job cards now in the results list. */
    cards: function () {
      return cardElements().map(function (el) {
        return { jobId: cardId(el), cardText: (el.innerText || '').trim() };
      }).filter(function (c) { return /^\\d+$/.test(c.jobId); });
    },

    hasCard: function (id) {
      return cardElements().some(function (el) { return cardId(el) === id; });
    },

    firstCardId: function () {
      var first = cardElements()[0];
      return first ? cardId(first) : null;
    },

    /** Scrolls the results list down one step. Returns true at the bottom. */
    scrollListStep: function () {
      var s = listScroller();
      if (!s) return true;
      var before = s.scrollTop;
      s.scrollTop = before + Math.round(s.clientHeight * 0.8);
      return s.scrollTop === before || s.scrollTop + s.clientHeight >= s.scrollHeight - 5;
    },

    scrollListTop: function () {
      var s = listScroller();
      if (s) s.scrollTop = 0;
    },

    /** Details of the job open in the right panel, if it is the job asked for. */
    detail: function (id) {
      var link = detailLink(id);
      if (!link) return { ready: false };
      var root = link.closest(S.lazyColumn) || document.querySelector('main') || document.body;
      var box = descriptionBox(root);
      var description = box ? (box.innerText || '').trim() : '';
      var title = (link.innerText || '').trim();
      var company = '';
      var companyLinks = root.querySelectorAll('a[href*="/company/"]');
      for (var i = 0; i < companyLinks.length; i++) {
        var t = (companyLinks[i].innerText || '').trim();
        if (t) { company = t; break; }
      }
      var lines = (root.innerText || '').split('\\n').map(function (s) { return s.trim(); }).filter(Boolean);
      var titleAt = lines.indexOf(title);
      var location = '';
      // The line under the title, e.g. "Chennai, Tamil Nadu, India · Reposted 14 hours ago · Over 100 people clicked apply".
      var postedLine = '';
      if (titleAt !== -1) {
        var next = lines.slice(titleAt + 1, titleAt + 5);
        for (var k = 0; k < next.length; k++) {
          if (next[k].indexOf('\\u00b7') !== -1) { location = next[k].split('\\u00b7')[0].trim(); postedLine = next[k]; break; }
        }
      }
      var apply = root.querySelector(S.externalApplyLink) || document.querySelector('main ' + S.externalApplyLink);
      var applyHref = apply ? apply.href : null;
      return { ready: description.length > 30, title: title, company: company, location: location, description: description, applyHref: applyHref, postedLine: postedLine };
    },

    /** Tags the description's wrapper so Playwright can click its "… more" button.
        LinkedIn puts that button inside the box on some jobs and next to it on others,
        so the tag goes on the box's parent, which holds both. */
    markDescription: function (id) {
      var old = document.querySelectorAll('[data-ljf-description]');
      for (var i = 0; i < old.length; i++) old[i].removeAttribute('data-ljf-description');
      var link = detailLink(id);
      if (!link) return false;
      var box = descriptionBox(link.closest(S.lazyColumn) || document.querySelector('main') || document.body);
      if (!box) return false;
      (box.parentElement || box).setAttribute('data-ljf-description', '1');
      return true;
    },

    /** True when the Date posted filter shows the wanted option as selected. */
    datePostedActive: function (label) {
      var radios = document.querySelectorAll('input[type="radio"]');
      for (var i = 0; i < radios.length; i++) {
        if (radios[i].getAttribute('aria-label') === label && radios[i].checked) return true;
      }
      var bar = document.querySelector(S.filtersBar);
      if (!bar) return false;
      var boxes = bar.querySelectorAll('input[type="checkbox"]');
      for (var j = 0; j < boxes.length; j++) {
        if (!boxes[j].checked || !boxes[j].id) continue;
        var lab = document.querySelector('label[for="' + CSS.escape(boxes[j].id) + '"]');
        if (lab && (lab.textContent || '').trim() === label) return true;
      }
      return false;
    },

    currentPage: function () {
      var cur = document.querySelector(S.currentPageButton);
      return cur ? (cur.textContent || '').trim() : null;
    },

    /** Main text, used only when no jobs are shown, to spot a security check. */
    mainText: function () {
      var main = document.querySelector('main') || document.body;
      return (main.innerText || '').slice(0, 4000);
    },

    hasCaptchaFrame: function () {
      return !!document.querySelector('iframe[src*="captcha" i], iframe[title*="captcha" i], iframe[src*="challenge" i]');
    }
  };
})();
`;
````

### `src/linkedin/linkedin-page.ts`

````ts
// All interaction with LinkedIn pages: open a search, check the filter, list jobs,
// open a job, read its details, go to the next page.
import type { BrowserContext, Page } from '@playwright/test';
import { BLOCKED_URL, LOGIN_COOKIE, SELECTORS, TEXT } from './locators';
import { BROWSER_HELPERS } from './browser-helpers';
import {
  DEFAULT_DATE_POSTED,
  SEARCH_SETTINGS,
  buildSearchUrl,
  datePostedLabel,
  jobUrl,
  type DatePostedValue,
  type SearchQuery,
} from '../config/search-config';
import type { JobDetails } from '../types';

export interface CardInfo {
  jobId: string;
  cardText: string;
}

interface DetailSnapshot {
  ready: boolean;
  title?: string;
  company?: string;
  location?: string;
  description?: string;
  applyHref?: string | null;
  postedLine?: string;
}

/** LinkedIn is showing a sign-in or security page that the user must handle. */
export class LinkedInBlockedError extends Error {}

type Helpers = {
  cards(): CardInfo[];
  hasCard(id: string): boolean;
  firstCardId(): string | null;
  scrollListStep(): boolean;
  scrollListTop(): void;
  detail(id: string): DetailSnapshot;
  markDescription(id: string): boolean;
  datePostedActive(label: string): boolean;
  currentPage(): string | null;
  mainText(): string;
  hasCaptchaFrame(): boolean;
};
declare global {
  interface Window {
    __ljf: Helpers;
  }
}

export class LinkedInJobsPage {
  readonly page: Page;
  /** Date posted filter for every search (set by the runner from your settings). */
  datePosted: DatePostedValue = DEFAULT_DATE_POSTED;

  constructor(page: Page) {
    this.page = page;
  }

  static async isLoggedIn(context: BrowserContext): Promise<boolean> {
    const cookies = await context.cookies('https://www.linkedin.com');
    return cookies.some(c => c.name === LOGIN_COOKIE && c.value.length > 0);
  }

  /** Makes sure the helper script is in the page (it is added to every new page too). */
  private async helpers(): Promise<void> {
    const present = await this.page.evaluate(() => typeof window.__ljf === 'object').catch(() => false);
    if (!present) await this.page.evaluate(BROWSER_HELPERS);
  }

  /** Returns a reason when LinkedIn shows a sign-in page, security check or CAPTCHA. */
  async blockedReason(): Promise<string | null> {
    const url = this.page.url();
    if (BLOCKED_URL.test(url)) {
      return `LinkedIn opened a sign-in or security page (${new URL(url).pathname}).`;
    }
    if (!url.startsWith('https://www.linkedin.com/')) return null;
    await this.helpers();
    const state = await this.page.evaluate(() => ({
      captcha: window.__ljf.hasCaptchaFrame(),
      cards: window.__ljf.cards().length,
      text: window.__ljf.mainText(),
    }));
    if (state.captcha) return 'LinkedIn is showing a CAPTCHA.';
    if (state.cards === 0 && TEXT.securityCheck.test(state.text)) return 'LinkedIn is showing a security check.';
    return null;
  }

  /** Opens a search with location India and the chosen Date posted. */
  async openSearch(query: SearchQuery): Promise<'results' | 'empty'> {
    await this.page.goto(buildSearchUrl(query, this.datePosted), {
      waitUntil: 'domcontentloaded',
      timeout: SEARCH_SETTINGS.pageLoadTimeoutMs,
    });
    return this.waitForResults();
  }

  /** Waits until job cards or a "no results" message appear. */
  async waitForResults(): Promise<'results' | 'empty'> {
    const handle = await this.page.waitForFunction(
      ({ card, legacy, noResults, blocked }) => {
        if (new RegExp(blocked, 'i').test(location.href)) return 'blocked';
        if (document.querySelector(card) || document.querySelector(legacy)) return 'results';
        const main = document.querySelector('main');
        if (main && new RegExp(noResults, 'i').test(main.innerText)) return 'empty';
        return null;
      },
      {
        card: SELECTORS.jobCard,
        legacy: SELECTORS.legacyJobCard,
        noResults: TEXT.noResults.source,
        blocked: BLOCKED_URL.source,
      },
      { timeout: SEARCH_SETTINGS.pageLoadTimeoutMs, polling: 500 },
    );
    const state = (await handle.jsonValue()) as 'results' | 'empty' | 'blocked';
    if (state === 'blocked') throw new LinkedInBlockedError('LinkedIn asked you to sign in or pass a security check.');
    await this.helpers();
    return state;
  }

  get datePostedLabel(): string {
    return datePostedLabel(this.datePosted);
  }

  async isDatePostedActive(): Promise<boolean> {
    // "Any time" means no date filter, so there is nothing to check.
    if (!this.datePosted) return true;
    await this.helpers();
    return this.page.evaluate(label => window.__ljf.datePostedActive(label), this.datePostedLabel);
  }

  /**
   * Checks that the chosen Date posted option (e.g. Past 24 hours) is active. The search link already asks for it;
   * if LinkedIn did not apply it, sets it through the filter menu. Returns true when verified.
   */
  async ensureDatePosted(): Promise<boolean> {
    if (await this.isDatePostedActive()) return true;

    const pill = this.page.locator(SELECTORS.filtersBar).getByText(TEXT.datePostedPill).first();
    if ((await pill.count()) === 0) return false;
    await pill.click();

    const option = this.page.getByRole('radio', { name: this.datePostedLabel, exact: true });
    await option.check({ force: true, timeout: 10_000 });
    await this.page.getByRole('button', { name: TEXT.showResults }).first().click({ timeout: 10_000 });
    await this.waitForResults();
    // The pill updates a moment after the results.
    for (let i = 0; i < 10; i++) {
      if (await this.isDatePostedActive()) return true;
      await this.page.waitForTimeout(500);
    }
    return false;
  }

  /** Text of the location pill, e.g. "India", or null if the pill is not found. */
  async locationLabel(): Promise<string | null> {
    const button = this.page.locator(SELECTORS.locationButton).first();
    if ((await button.count()) === 0) return null;
    const label = await button.getAttribute('aria-label');
    return label ? label.replace(/^Location\s*/i, '').trim() : null;
  }

  /** Scrolls the whole results list and returns every job card on this page. */
  async collectCards(): Promise<CardInfo[]> {
    await this.helpers();
    const found = new Map<string, string>();
    let quietRounds = 0;
    for (let round = 0; round < 40 && quietRounds < 2; round++) {
      const before = found.size;
      for (const card of await this.page.evaluate(() => window.__ljf.cards())) {
        const known = found.get(card.jobId) ?? '';
        if (card.cardText.length > known.length) found.set(card.jobId, card.cardText);
      }
      const atBottom = await this.page.evaluate(() => window.__ljf.scrollListStep());
      quietRounds = atBottom && found.size === before ? quietRounds + 1 : 0;
      await this.page.waitForTimeout(400);
    }
    await this.page.evaluate(() => window.__ljf.scrollListTop());
    return [...found].map(([jobId, cardText]) => ({ jobId, cardText }));
  }

  async hasCard(jobId: string): Promise<boolean> {
    await this.helpers();
    return this.page.evaluate(id => window.__ljf.hasCard(id), jobId);
  }

  private cardLocator(jobId: string) {
    return this.page
      .locator(
        `${SELECTORS.jobCard}[componentkey="${SELECTORS.jobCardKeyPrefix}${jobId}"], ` +
          `[data-occludable-job-id="${jobId}"], [data-job-id="${jobId}"]`,
      )
      .first();
  }

  /** Clicks the job card and reads the full description (clicks "… more" when shown). */
  async readJob(jobId: string, cardText: string): Promise<JobDetails> {
    const card = this.cardLocator(jobId);
    await card.scrollIntoViewIfNeeded({ timeout: 10_000 });
    await card.click({ timeout: 10_000 });

    await this.page.waitForFunction(id => window.__ljf.detail(id).ready, jobId, {
      timeout: SEARCH_SETTINGS.jobDetailTimeoutMs,
      polling: 300,
    });

    if (await this.page.evaluate(id => window.__ljf.markDescription(id), jobId)) {
      const more = this.page.locator(`[data-ljf-description="1"] ${SELECTORS.expandableTextButton}`).first();
      if ((await more.count()) > 0 && (await more.isVisible())) {
        await more.click({ timeout: 5_000 });
        await more.waitFor({ state: 'detached', timeout: 3_000 }).catch(() => undefined);
      }
    }

    const detail = await this.page.evaluate(id => window.__ljf.detail(id), jobId);
    if (!detail.ready || !detail.description) throw new Error('Job description did not load');

    const fromCard = parseCardText(cardText);
    return {
      jobId,
      title: detail.title || fromCard.title,
      company: detail.company || fromCard.company,
      location: detail.location || fromCard.location,
      url: jobUrl(jobId),
      description: detail.description,
      applyHref: detail.applyHref ?? null,
      postedLine: detail.postedLine ?? '',
    };
  }

  /** Clicks "Next". Returns false when there is no next page. */
  async goToNextPage(currentPage: number): Promise<boolean> {
    const next = this.page.locator(SELECTORS.nextPageButton).first();
    if ((await next.count()) === 0 || !(await next.isVisible())) return false;

    const firstBefore = await this.page.evaluate(() => window.__ljf.firstCardId());
    await next.scrollIntoViewIfNeeded();
    await next.click();
    await this.page.waitForFunction(
      ({ wanted, firstBefore }) => {
        const helpers = window.__ljf;
        if (!helpers) return false;
        return helpers.currentPage() === wanted || (helpers.firstCardId() !== null && helpers.firstCardId() !== firstBefore);
      },
      { wanted: String(currentPage + 1), firstBefore },
      { timeout: SEARCH_SETTINGS.pageLoadTimeoutMs, polling: 500 },
    );
    await this.waitForResults();
    return true;
  }
}

/** Card text looks like: "<label>\nTitle\nCompany\nLocation\n...". Used only as a fallback. */
export function parseCardText(cardText: string): { title: string; company: string; location: string } {
  const lines = cardText.split('\n').map(s => s.trim()).filter(Boolean);
  const start = /^(Selected, )?.*\(Verified job\)$/.test(lines[0] ?? '') ? 1 : 0;
  return {
    title: lines[start] ?? '',
    company: lines[start + 1] ?? '',
    location: lines[start + 2] ?? '',
  };
}
````

### `src/careers/careers-page.ts`

````ts
// Opens an employer's careers page in a new tab, reads its text, and closes the tab.
// It only reads: it never clicks, fills a form, accepts cookies or applies.
import type { BrowserContext, Page } from '@playwright/test';
import { CAREERS_PAGE_SETTINGS } from '../config/search-config';

export interface CareersPageText {
  /** Address after any redirects. */
  finalUrl: string;
  title: string;
  text: string;
  /** schema.org JSON-LD blocks (job data with the posting date on many careers sites). */
  jsonLd: string[];
}

export class CareersPageError extends Error {}

/** Error text without wording that would be mistaken for the LinkedIn browser closing. */
const cleanMessage = (e: unknown) =>
  (e instanceof Error ? e.message.split('\n')[0] : String(e)).replace(/has been closed|Target closed/gi, 'closed');

/** Text of the page and of every frame in it (many careers sites put the job in an iframe). */
async function allFramesText(page: Page): Promise<string> {
  const parts: string[] = [];
  for (const frame of page.frames()) {
    const text = await frame.evaluate(() => (document.body ? document.body.innerText : '')).catch(() => '');
    if (text.trim()) parts.push(text.trim());
  }
  return parts.join('\n\n');
}

/** JSON-LD job data from the page and its frames. */
async function allFramesJsonLd(page: Page): Promise<string[]> {
  const blocks: string[] = [];
  for (const frame of page.frames()) {
    const found = await frame
      .evaluate(() => Array.from(document.querySelectorAll('script[type="application/ld+json"]')).map(s => s.textContent || ''))
      .catch(() => [] as string[]);
    blocks.push(...found.filter(b => b.trim()));
  }
  return blocks;
}

export async function readCareersPage(context: BrowserContext, url: string): Promise<CareersPageText> {
  // Outside the try: if the whole browser is gone, the runner must see the real error.
  const page = await context.newPage();
  // Never leave extra windows or blocking pop-ups behind.
  page.on('popup', popup => void popup.close().catch(() => undefined));
  page.on('dialog', dialog => void dialog.dismiss().catch(() => undefined));
  try {
    const response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: CAREERS_PAGE_SETTINGS.loadTimeoutMs });
    if (response && response.status() >= 400) throw new CareersPageError(`Careers page answered HTTP ${response.status()}`);

    // Careers sites often fill in the job text with JavaScript: wait until the text stops changing.
    const deadline = Date.now() + CAREERS_PAGE_SETTINGS.settleTimeoutMs;
    let text = '';
    let lastLength = -1;
    let steady = 0;
    while (Date.now() < deadline) {
      await page.waitForTimeout(1_000);
      text = await allFramesText(page);
      steady = text.length === lastLength && text.length > 200 ? steady + 1 : 0;
      if (steady >= 2) break;
      lastLength = text.length;
    }
    if (text.length < 100) throw new CareersPageError('Careers page showed almost no text');
    return { finalUrl: page.url(), title: await page.title().catch(() => ''), text, jsonLd: await allFramesJsonLd(page) };
  } catch (e) {
    if (e instanceof CareersPageError) throw e;
    throw new CareersPageError(`Careers page: ${cleanMessage(e)}`);
  } finally {
    await page.close().catch(() => undefined);
  }
}
````

### `src/careers/careers-text.ts`

````ts
// Small text helpers for the careers-page check. No browser needed, so they are unit tested.
import type { ExperienceAnalysis } from '../types';

/**
 * Turns the link behind LinkedIn's "Apply on company website" button into the careers page address.
 * LinkedIn wraps it as https://www.linkedin.com/safety/go/?url=<careers page>.
 * Returns null when there is no usable outside link.
 */
export function careersUrlFromApplyHref(href: string | null | undefined): string | null {
  if (!href) return null;
  let target: URL;
  try {
    target = new URL(href);
    if (isLinkedIn(target.hostname)) {
      const inner = target.searchParams.get('url');
      if (!inner) return null;
      target = new URL(inner);
    }
  } catch {
    return null;
  }
  if (!/^https?:$/.test(target.protocol) || isLinkedIn(target.hostname)) return null;
  return target.toString();
}

/**
 * The Apply link often opens the application step (a form) instead of the job description.
 * Returns the matching job-description addresses to try next, for common careers sites:
 *  - Avature: .../jobs/ApplicationMethods?jobId=1  ->  .../jobs/JobDetail?jobId=1
 *  - Workday, UPS and others: .../job/123/apply or .../Application  ->  .../job/123
 */
export function descriptionPageCandidates(url: string): string[] {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return [];
  }
  const found: string[] = [];
  const add = (pathname: string) => {
    if (pathname === u.pathname || pathname === '' || pathname === '/') return;
    const copy = new URL(u.toString());
    copy.pathname = pathname;
    if (!found.includes(copy.toString())) found.push(copy.toString());
  };
  if (/\/ApplicationMethods\/?$/i.test(u.pathname)) add(u.pathname.replace(/\/ApplicationMethods(\/?)$/i, '/JobDetail$1'));
  if (/\/(apply|application|applynow)\/?$/i.test(u.pathname)) add(u.pathname.replace(/\/(apply|application|applynow)\/?$/i, ''));
  return found;
}

function isLinkedIn(host: string): boolean {
  return /(^|\.)linkedin\.com$/i.test(host) || /(^|\.)lnkd\.in$/i.test(host);
}

/** True when LinkedIn's description gave no required experience at all (none, or only "preferred"). */
export function experienceNotStated(analysis: ExperienceAnalysis): boolean {
  return analysis.verdict === 'unclear' && !analysis.requirements.some(r => r.mandatory);
}

const STOP_WORDS = new Set(['and', 'the', 'for', 'with', 'of', 'in', 'at', 'to', 'a', 'an', 'or', 'on', 'job', 'role']);

function words(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9+#]+/g, ' ')
    .split(' ')
    .filter(w => w.length >= 2 && !STOP_WORDS.has(w));
}

/**
 * Checks that the careers page is about this job, not a general jobs list or a sign-in page:
 * at least 60% of the title's words must appear on the page.
 */
export function titleSeemsPresent(jobTitle: string, pageText: string): boolean {
  const wanted = [...new Set(words(jobTitle))];
  if (wanted.length === 0) return true;
  const onPage = new Set(words(pageText));
  const found = wanted.filter(w => onPage.has(w)).length;
  return found / wanted.length >= 0.6;
}

export function hostOf(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}
````

### `src/matching/experience-matcher.ts`

````ts
// Decides whether a job accepts a candidate with exactly N years of experience.
//
// Rules (from the request):
// - Every MANDATORY experience requirement must accept N years: the overall one and any
//   skill-specific one. "3+ years overall, 2 years Angular" is rejected.
// - Lines marked preferred / nice to have / a plus are not mandatory.
// - If it is unclear, the job is NOT a confirmed match (verdict "unclear").
import type { ExperienceAnalysis, ExperienceRequirement } from '../types';

const WORD_NUMBERS: Record<string, string> = {
  zero: '0', one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7',
  eight: '8', nine: '9', ten: '10', eleven: '11', twelve: '12', fifteen: '15',
};
const WORDS = Object.keys(WORD_NUMBERS).join('|');

const N = String.raw`(\d{1,2}(?:\.\d{1,2})?)`;
const Y = String.raw`(?:years?|yrs?)\b`;

type Found = Omit<ExperienceRequirement, 'text' | 'mandatory'>;

interface Rule {
  re: RegExp;
  build(m: RegExpExecArray): Found | null;
}

const num = (s: string | undefined) => (s === undefined ? NaN : Number(s));
const req = (min: number, max: number | null, strictMin = false, strictMax = false): Found | null =>
  Number.isFinite(min) && (max === null || (Number.isFinite(max) && max >= min))
    ? { min, max, strictMin, strictMax }
    : null;

// Most specific first. A span already used by one rule is not reused by a later one.
const RULES: Rule[] = [
  { // 6 months to 2 years
    re: new RegExp(String.raw`(\d{1,2})\s*months?\s*(?:-|to)\s*${N}\s*\+?\s*${Y}`, 'g'),
    build: m => req(Math.round((num(m[1]) / 12) * 100) / 100, num(m[2])),
  },
  { // between 1 and 3 years
    re: new RegExp(String.raw`between\s+${N}\s*(?:and|-|to)\s*${N}\s*\+?\s*${Y}`, 'g'),
    build: m => req(num(m[1]), num(m[2])),
  },
  { // 1-3 years, 2 to 4 yrs, 2-3+ years
    re: new RegExp(String.raw`${N}\s*\+?\s*(?:-|to)\s*${N}\s*(\+)?\s*${Y}`, 'g'),
    build: m => req(num(m[1]), m[3] ? null : num(m[2])),
  },
  { // Experience: 2-4   /   Exp: 3+   (years word optional)
    re: new RegExp(
      String.raw`\b(?:experience|exp|yoe)(?:\s+(?:required|needed|range|level))?\s*[:=]\s*${N}\s*(\+)?\s*(?:(?:-|to)\s*${N}\s*(\+)?)?(?:\s*${Y})?`,
      'g',
    ),
    build: m => (m[3] ? req(num(m[1]), m[4] ? null : num(m[3])) : req(num(m[1]), null)),
  },
  { // up to 2 years, maximum 3 years
    re: new RegExp(String.raw`(?:up\s*to|upto|maximum(?:\s+of)?|max\.?|not more than|no more than)\s*${N}\s*\+?\s*${Y}`, 'g'),
    build: m => req(0, num(m[1])),
  },
  { // less than 3 years
    re: new RegExp(String.raw`(?:less than|under|below|fewer than)\s*${N}\s*${Y}`, 'g'),
    build: m => req(0, num(m[1]), false, true),
  },
  { // minimum 2 years, at least 2 years
    re: new RegExp(String.raw`(?:minimum(?:\s+of)?|min\.?|at\s*least|atleast|no less than|not less than)\s*${N}\s*\+?\s*${Y}`, 'g'),
    build: m => req(num(m[1]), null),
  },
  { // more than 2 years, over 3 years
    re: new RegExp(String.raw`(?:more than|over|in excess of|greater than|above)\s*${N}\s*\+?\s*${Y}`, 'g'),
    build: m => req(num(m[1]), null, true),
  },
  { // 2 years or more
    re: new RegExp(String.raw`${N}\s*${Y}\s*(?:or more|or above|and above|and more|or greater|plus)`, 'g'),
    build: m => req(num(m[1]), null),
  },
  { // 2 or more years
    re: new RegExp(String.raw`${N}\s*(?:or more|or above|and above)\s*${Y}`, 'g'),
    build: m => req(num(m[1]), null),
  },
  { // 2+ years
    re: new RegExp(String.raw`${N}\s*\+\s*${Y}`, 'g'),
    build: m => req(num(m[1]), null),
  },
  { // 2 years+
    re: new RegExp(String.raw`${N}\s*${Y}\s*\+`, 'g'),
    build: m => req(num(m[1]), null),
  },
  { // 2 years
    re: new RegExp(String.raw`${N}\s*${Y}`, 'g'),
    build: m => req(num(m[1]), null),
  },
];

/** Words showing the sentence talks about the candidate's experience. */
const EXPERIENCE_WORDS =
  /\b(experience|experienced|exp|expertise|hands[- ]on|work|worked|working|development|developing|developer|engineering|programming|coding|industry|professional|relevant)\b/;
/** Contexts where "N years" is not about the candidate's experience. */
const NON_EXPERIENCE_CONTEXT =
  /\b(degree|graduat\w*|bachelor\w*|master\w*|diploma|course|programme|program|study|studies|education|duration|tenure|contract|bond|warranty|founded|established|legacy|heritage|anniversary|history|old|age|ago)\b/;
const COMPANY_VOICE = /\b(we|our|we've|we're|us)\b|\b(company|organi[sz]ation|firm|group)\s+(has|have|with|brings)\b/;
const CANDIDATE_VOICE =
  /\b(you|your|candidate|candidates|applicant|applicants|must|should|required|requires|require|requirement|requirements|need|needs|looking for|seeking|minimum|at least|ideal)\b/;
const OPTIONAL_WORDS =
  /\b(preferred|preferably|prefer|nice[- ]to[- ]have|good[- ]to[- ]have|is a plus|a plus|plus point|an advantage|added advantage|advantageous|bonus|desirable|desired|optional|would be great|ideally)\b/;
const AFTER_NOT_EXPERIENCE = /^\s*(ago|old\b|of age|warranty|bond|degree|course|program)/;
const BEFORE_NOT_EXPERIENCE = /\b(last|past|previous|within|next|since)\s*$/;

const OPTIONAL_HEADING = /(preferred|nice[- ]to[- ]have|good[- ]to[- ]have|bonus|desir|plus|added advantage|optional)/;
const REQUIRED_HEADING =
  /(required|requirement|must[- ]have|mandatory|minimum|basic|qualification|what you|who you are|responsibilit|skills|about you|what we|key|role|job description|experience|eligibility|you have|you bring)/;
const HAS_YEARS = /\d\s*\+?\s*(years?|yrs?)\b/;

function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[‐-―−]/g, '-')
    .replace(/ /g, ' ')
    .replace(
      new RegExp(String.raw`\b(${WORDS})\b(?=\s*(?:\(\s*\d+\s*\)\s*)?(?:\+|-|to\b|and\b|or\b|years?\b|yrs?\b|months?\b))`, 'g'),
      w => WORD_NUMBERS[w],
    )
    .replace(new RegExp(String.raw`(\d+)\s*\(\s*(?:\d+|${WORDS})\s*\)`, 'g'), '$1');
}

/** Splits a description into lines, then sentences, remembering whether each sits under an optional heading. */
function segments(text: string): { original: string; optionalSection: boolean }[] {
  const out: { original: string; optionalSection: boolean }[] = [];
  let optionalSection = false;
  const lines = text.replace(/[•●▪◦]/g, '\n').split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    const lower = line.toLowerCase();
    if (line.length <= 80 && !HAS_YEARS.test(lower)) {
      if (OPTIONAL_HEADING.test(lower)) optionalSection = true;
      else if (REQUIRED_HEADING.test(lower)) optionalSection = false;
    }
    for (const sentence of line.split(/(?<=[.;!?])\s+/)) {
      if (sentence.trim()) out.push({ original: sentence.trim(), optionalSection });
    }
  }
  return out;
}

/** Finds every experience requirement in the text. */
export function extractRequirements(text: string): ExperienceRequirement[] {
  const found: ExperienceRequirement[] = [];
  for (const { original, optionalSection } of segments(text)) {
    const s = normalize(original);
    if (!/(years?|yrs?)\b|\b(experience|exp|yoe)\s*[:=]/.test(s)) continue;

    const hasExperienceWord = EXPERIENCE_WORDS.test(s);
    if (!hasExperienceWord && NON_EXPERIENCE_CONTEXT.test(s)) continue;
    if (COMPANY_VOICE.test(s) && !CANDIDATE_VOICE.test(s)) continue;

    const mandatory = !optionalSection && !OPTIONAL_WORDS.test(s);
    const used: [number, number][] = [];
    for (const rule of RULES) {
      rule.re.lastIndex = 0;
      let m: RegExpExecArray | null;
      while ((m = rule.re.exec(s))) {
        const start = m.index;
        const end = start + m[0].length;
        if (used.some(([a, b]) => start < b && end > a)) continue;
        if (AFTER_NOT_EXPERIENCE.test(s.slice(end, end + 30))) continue;
        if (BEFORE_NOT_EXPERIENCE.test(s.slice(Math.max(0, start - 30), start))) continue;
        const r = rule.build(m);
        if (!r || r.min > 40 || (r.max !== null && r.max > 40)) continue;
        if (r.min >= 15 && !CANDIDATE_VOICE.test(s)) continue; // "15+ years of excellence"
        used.push([start, end]);
        found.push({ ...r, text: original.replace(/\s+/g, ' ').slice(0, 300), mandatory });
      }
    }
  }
  return found;
}

export type Judgement = 'accept' | 'reject' | 'unclear';

/** Does this one requirement accept a candidate with `years` of experience? */
export function judge(r: ExperienceRequirement, years: number): Judgement {
  if (r.min > years) return 'reject';
  if (r.strictMin && r.min === years) return 'unclear'; // "more than 2 years"
  if (r.max !== null && (r.strictMax ? r.max <= years : r.max < years)) return 'reject';
  return 'accept';
}

export function describeRange(r: ExperienceRequirement): string {
  if (r.max === null) return `${r.strictMin ? 'more than ' : ''}${r.min}+ years`;
  if (r.min === 0) return `${r.strictMax ? 'under' : 'up to'} ${r.max} years`;
  return `${r.min}-${r.max} years`;
}

export function analyzeExperience(text: string, candidateYears = 2): ExperienceAnalysis {
  const requirements = extractRequirements(text);
  const mandatory = requirements.filter(r => r.mandatory);
  const evidence = [...new Set((mandatory.length ? mandatory : requirements).map(r => r.text))].join(' | ');

  if (requirements.length === 0) {
    return { verdict: 'unclear', reason: 'No experience requirement found in the description.', requirements, evidence: '' };
  }
  if (mandatory.length === 0) {
    return {
      verdict: 'unclear',
      reason: 'Only preferred or optional experience is mentioned.',
      requirements,
      evidence,
    };
  }
  const rejected = mandatory.find(r => judge(r, candidateYears) === 'reject');
  if (rejected) {
    return {
      verdict: 'no-match',
      reason: `Asks for ${describeRange(rejected)}: "${rejected.text}"`,
      requirements,
      evidence,
    };
  }
  const unclear = mandatory.find(r => judge(r, candidateYears) === 'unclear');
  if (unclear) {
    return {
      verdict: 'unclear',
      reason: `Wording is not clear for ${candidateYears} years: "${unclear.text}"`,
      requirements,
      evidence,
    };
  }
  return {
    verdict: 'match',
    reason: `Every stated experience requirement accepts ${candidateYears} years.`,
    requirements,
    evidence,
  };
}
````

### `src/report/report-name.ts`

````ts
// Names for the report of each run, in India time, e.g. "Wednesday_09_Dec_26_8-51_AM".
// Windows does not allow ":" in file names, so the time uses "-" (8-51 = 8:51).
import type { FoundOn } from '../types';

function partsOf(date: Date): Record<string, string> {
  const format = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata',
    weekday: 'long',
    day: '2-digit',
    month: 'short',
    year: '2-digit',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
  return Object.fromEntries(format.formatToParts(date).map(p => [p.type, p.value]));
}

/** "Wednesday_09_Dec_26_8-51_AM" */
export function reportName(date: Date): string {
  const p = partsOf(date);
  return `${p.weekday}_${p.day}_${p.month}_${p.year}_${p.hour}-${p.minute}_${p.dayPeriod.toUpperCase()}`;
}

/** "Wednesday, 09 Dec 2026, 8:51 AM" for headings. */
export function reportTitleDate(date: Date): string {
  const p = partsOf(date);
  const year = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Kolkata', year: 'numeric' }).format(date);
  return `${p.weekday}, ${p.day} ${p.month} ${year}, ${p.hour}:${p.minute} ${p.dayPeriod.toUpperCase()}`;
}

/** "Q1: page 2, Q3: page 1" */
export function foundOnText(foundOn: FoundOn[]): string {
  return foundOn.map(f => `${f.query}: page ${f.page}`).join(', ');
}
````

### `src/report/report-generator.ts`

````ts
// Turns the run data into the result table and saves the Excel, CSV, Markdown and JSON reports.
import fs from 'node:fs/promises';
import path from 'node:path';
import type { SearchQuery } from '../config/search-config';
import { favoriteCompany } from '../config/favorite-companies';
import { writeExcelReport } from './excel-report';
import { foundOnText, reportName } from './report-name';
import type { JobRecord, MatchRow, RunResults, UncheckedItem } from '../types';

export function buildResults(jobs: JobRecord[], unchecked: UncheckedItem[], queries: SearchQuery[]): RunResults {
  const order = (ids: string[]) => queries.filter(q => ids.includes(q.id)).map(q => q.id);
  const orderFound = (j: JobRecord) =>
    queries.flatMap(q => (j.foundOn ?? []).filter(f => f.query === q.id));
  const matches: MatchRow[] = jobs
    .filter(j => j.analysis.verdict === 'match')
    .map(j => ({
      title: j.title,
      company: j.company,
      location: j.location,
      link: j.url,
      queries: order(j.queries),
      experience: j.analysis.evidence,
      source: j.careers?.used ? 'Careers page' : 'LinkedIn',
      careersUrl: j.careers?.used ? j.careers.url : null,
      posted: j.posted.display,
      postedUrl: j.posted.original?.url ?? null,
      favorite: favoriteCompany(j.company),
      foundOn: orderFound(j),
    }));
  const unclear = jobs
    .filter(j => j.analysis.verdict === 'unclear')
    .map(j => ({
      title: j.title,
      company: j.company,
      link: j.url,
      queries: order(j.queries),
      reason: j.analysis.reason,
      careersUrl: j.careers?.url ?? null,
      posted: j.posted.display,
      favorite: favoriteCompany(j.company),
      foundOn: orderFound(j),
    }));
  return { matches, unclear, unchecked };
}

const csvCell = (v: string) => `"${v.replace(/"/g, '""')}"`;
const mdCell = (v: string) => v.replace(/\|/g, '\\|').replace(/\s+/g, ' ').trim();

/** The experience cell; says where the text came from when it was the careers page. */
export function experienceCell(m: MatchRow): string {
  return m.careersUrl ? `From careers page (${m.careersUrl}): ${m.experience}` : m.experience;
}

/** The Date posted cell; names the careers page when the original date came from there. */
export function postedCell(m: MatchRow): string {
  return m.postedUrl ? `${m.posted} [${m.postedUrl}]` : m.posted;
}

function queryText(ids: string[], queries: SearchQuery[]): string {
  return ids.map(id => `${id}: ${queries.find(q => q.id === id)?.text ?? ''}`).join(' || ');
}

export function toCsv(results: RunResults, queries: SearchQuery[]): string {
  const header = [
    'Job title',
    'Company',
    'Location',
    'Date posted',
    'LinkedIn job link',
    'Matched search queries',
    'Exact experience requirement from the description',
    'Found on page',
    'Favorite company',
  ];
  const rows = results.matches.map(m =>
    [m.title, m.company, m.location, postedCell(m), m.link, queryText(m.queries, queries), experienceCell(m), foundOnText(m.foundOn), m.favorite ?? '']
      .map(csvCell)
      .join(','),
  );
  // BOM so Excel opens UTF-8 correctly.
  return '﻿' + [header.map(csvCell).join(','), ...rows].join('\r\n') + '\r\n';
}

export function toMarkdown(
  results: RunResults,
  queries: SearchQuery[],
  startedAt: string,
  finishedAt: string,
  datePosted: string,
  experienceYears = 2,
): string {
  const lines: string[] = [];
  lines.push(`# LinkedIn jobs for ${experienceYears} years of experience (India, Date posted: ${datePosted || 'Past 24 hours'})`, '');
  lines.push(`Run: ${startedAt} to ${finishedAt}`, '');
  lines.push(`## Matches (${results.matches.length})`, '');
  lines.push('★ = one of your favorite companies.', '');
  lines.push('| Job title | Company | Location | Date posted | LinkedIn job link | Matched search queries | Found on page | Exact experience requirement from the description |');
  lines.push('|---|---|---|---|---|---|---|---|');
  for (const m of results.matches) {
    const company = m.favorite ? `★ ${mdCell(m.company)}` : mdCell(m.company);
    lines.push(`| ${mdCell(m.title)} | ${company} | ${mdCell(m.location)} | ${mdCell(postedCell(m))} | ${m.link} | ${m.queries.join(', ')} | ${foundOnText(m.foundOn)} | ${mdCell(experienceCell(m))} |`);
  }
  lines.push('', `## Unchecked jobs and pages (${results.unchecked.length})`, '');
  if (results.unchecked.length === 0) lines.push('None.');
  for (const u of results.unchecked) {
    const what =
      u.kind === 'job'
        ? `Job ${u.title ? `"${mdCell(u.title)}" ` : ''}${u.url ?? ''}`
        : u.kind === 'careers-page'
          ? `Careers page of ${u.title ? `"${mdCell(u.title)}" ` : ''}${u.url ?? ''}`
          : u.kind === 'page'
            ? `Page ${u.page}`
            : 'Whole search';
    lines.push(`- ${u.query}: ${what} — ${mdCell(u.reason)}`);
  }
  lines.push('', `## Unclear, not counted as matches (${results.unclear.length})`, '');
  if (results.unclear.length === 0) lines.push('None.');
  for (const u of results.unclear) {
    lines.push(`- [${mdCell(u.title)} — ${mdCell(u.company)}](${u.link}) (${u.queries.join(', ')}): ${mdCell(u.reason)}${u.careersUrl ? ` Careers page: ${u.careersUrl}` : ''}`);
  }
  lines.push('', '## Search queries', '');
  for (const q of queries) lines.push(`- **${q.id}**: \`${q.text}\``);
  return lines.join('\n') + '\n';
}

/** What the Reports page shows for each run (summary.json in the run's folder). */
export interface ReportSummary {
  name: string;
  excelFile: string;
  startedAt: string;
  finishedAt: string;
  datePosted: string;
  maxPagesPerQuery: number | null;
  /** Years of experience the run matched against (missing in runs saved before this setting). */
  experienceYears?: number;
  counts: { matches: number; favoriteMatches: number; unclear: number; unchecked: number; checked: number };
  /** Set when the Excel file could not be written. */
  excelError?: string;
}

/** A free folder name: "Wednesday_09_Dec_26_8-51_AM", or "..._2" if a run started in the same minute. */
async function freeFolder(baseDir: string, name: string): Promise<string> {
  for (let n = 1; ; n++) {
    const candidate = n === 1 ? name : `${name}_${n}`;
    try {
      await fs.access(path.join(baseDir, candidate));
    } catch {
      return candidate;
    }
  }
}

/**
 * Saves the reports of one run in reports\<name>\ and returns the folder. <name> is the start time,
 * e.g. "Wednesday_09_Dec_26_8-51_AM". Files: <name>.xlsx (main report), matches.csv, report.md,
 * all-jobs.json, and summary.json (for the Reports page).
 */
export async function writeReports(
  baseDir: string,
  data: {
    results: RunResults;
    jobs: JobRecord[];
    queries: SearchQuery[];
    datePosted: string;
    maxPagesPerQuery: number | null;
    experienceYears: number;
    startedAt: string;
    finishedAt: string;
  },
): Promise<string> {
  await fs.mkdir(baseDir, { recursive: true });
  const name = await freeFolder(baseDir, reportName(new Date(data.startedAt)));
  const dir = path.join(baseDir, name);
  await fs.mkdir(dir, { recursive: true });

  // The small files first, so a problem with the Excel file never loses the results.
  await fs.writeFile(path.join(dir, 'matches.csv'), toCsv(data.results, data.queries), 'utf8');
  await fs.writeFile(
    path.join(dir, 'report.md'),
    toMarkdown(data.results, data.queries, data.startedAt, data.finishedAt, data.datePosted, data.experienceYears),
    'utf8',
  );
  await fs.writeFile(
    path.join(dir, 'all-jobs.json'),
    JSON.stringify({ startedAt: data.startedAt, finishedAt: data.finishedAt, datePosted: data.datePosted, queries: data.queries, ...data.results, allCheckedJobs: data.jobs }, null, 2),
    'utf8',
  );

  const excelFile = `${name}.xlsx`;
  let excelError: string | undefined;
  try {
    await writeExcelReport(path.join(dir, excelFile), { ...data, folder: dir });
  } catch (e) {
    // Keep the other files; the runner reports that the Excel file is missing.
    excelError = e instanceof Error ? e.message : String(e);
  }

  const summary: ReportSummary = {
    name,
    excelFile,
    startedAt: data.startedAt,
    finishedAt: data.finishedAt,
    datePosted: data.datePosted,
    maxPagesPerQuery: data.maxPagesPerQuery,
    experienceYears: data.experienceYears,
    counts: {
      matches: data.results.matches.length,
      favoriteMatches: data.results.matches.filter(m => m.favorite).length,
      unclear: data.results.unclear.length,
      unchecked: data.results.unchecked.length,
      checked: data.jobs.length,
    },
    ...(excelError ? { excelError } : {}),
  };
  await fs.writeFile(path.join(dir, 'summary.json'), JSON.stringify(summary, null, 2), 'utf8');
  return dir;
}
````

### `src/report/excel-report.ts`

````ts
// The Excel report of one run: Summary, Matches, Unclear, Unchecked and All jobs checked.
// Design: Arial, gray text (no pure black), one blue accent for links, light header rows,
// thin light borders, and the interface's soft amber tint for favorite companies.
// Totals on the Summary sheet are formulas, so they stay right if you delete rows.
import ExcelJS from 'exceljs';
import type { SearchQuery } from '../config/search-config';
import type { JobRecord, RunResults, UncheckedItem } from '../types';
import { favoriteCompany } from '../config/favorite-companies';
import { experienceCell } from './report-generator';
import { foundOnText, reportTitleDate } from './report-name';

/** Tailwind colors, as Excel ARGB. */
const C = {
  text: 'FF111827', // gray-900
  muted: 'FF6B7280', // gray-500
  border: 'FFE5E7EB', // gray-200
  headerFill: 'FFF3F4F6', // gray-100
  headerLine: 'FFD1D5DB', // gray-300
  link: 'FF0A66C2', // interface primary
  favoriteFill: 'FFFFFBEB', // amber-50
  favoriteEdge: 'FFF59E0B', // amber-500
  favoriteText: 'FF92400E', // amber-800
  match: 'FF047857', // emerald-700
  unclear: 'FF92400E', // amber-800
  kpiFill: 'FFF9FAFB', // gray-50
};
const FONT = 'Arial';
const LAST_ROW = 5000; // formula ranges cover up to this row

export interface ExcelReportData {
  results: RunResults;
  jobs: JobRecord[];
  queries: SearchQuery[];
  datePosted: string;
  maxPagesPerQuery: number | null;
  /** Years of experience the run matched against; null for runs saved before this setting (2 was used). */
  experienceYears: number | null;
  startedAt: string;
  finishedAt: string;
  folder: string;
}

interface Column {
  header: string;
  width: number;
  /** Explains the column; shown as a note on the header cell. */
  note?: string;
}

function font(extra: Partial<ExcelJS.Font> = {}): Partial<ExcelJS.Font> {
  return { name: FONT, size: 10, color: { argb: C.text }, ...extra };
}

function link(text: string, url: string | null | undefined): ExcelJS.CellValue {
  return url ? { text, hyperlink: url, tooltip: url } : text;
}

/** A data sheet with a styled header, frozen first row and filter buttons. */
function dataSheet(wb: ExcelJS.Workbook, name: string, columns: Column[]): ExcelJS.Worksheet {
  const ws = wb.addWorksheet(name, {
    views: [{ state: 'frozen', ySplit: 1, showGridLines: false }],
    pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 },
  });
  ws.columns = columns.map(c => ({ width: c.width }));
  const header = ws.getRow(1);
  columns.forEach((c, i) => {
    const cell = header.getCell(i + 1);
    cell.value = c.header;
    cell.font = font({ bold: true, color: { argb: C.text } });
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: C.headerFill } };
    cell.border = { bottom: { style: 'medium', color: { argb: C.headerLine } } };
    cell.alignment = { vertical: 'middle', wrapText: true };
    if (c.note) cell.note = c.note;
  });
  header.height = 30;
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: columns.length } };
  return ws;
}

/** Adds one row: wrapped text, top aligned, thin light line under it; links in the accent color. */
function addRow(ws: ExcelJS.Worksheet, values: ExcelJS.CellValue[], favorite = false): ExcelJS.Row {
  const row = ws.addRow(values);
  row.eachCell({ includeEmpty: true }, (cell, col) => {
    const isLink = typeof cell.value === 'object' && cell.value !== null && 'hyperlink' in cell.value;
    cell.font = font(isLink ? { color: { argb: C.link }, underline: true } : {});
    cell.alignment = { vertical: 'top', wrapText: true };
    cell.border = { bottom: { style: 'thin', color: { argb: C.border } } };
    if (favorite) {
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: C.favoriteFill } };
      if (col === 1) cell.border = { ...cell.border, left: { style: 'thick', color: { argb: C.favoriteEdge } } };
    }
  });
  return row;
}

function emptyNote(ws: ExcelJS.Worksheet, text: string): void {
  const row = ws.addRow([text]);
  row.getCell(1).font = font({ italic: true, color: { argb: C.muted } });
}

function whatUnchecked(u: UncheckedItem): string {
  if (u.kind === 'job') return `Job: ${u.title ?? ''}`.trim();
  if (u.kind === 'careers-page') return `Careers page: ${u.title ?? ''}`.trim();
  if (u.kind === 'page') return `Results page ${u.page ?? ''}`.trim();
  return 'Whole search';
}

function summarySheet(wb: ExcelJS.Workbook, data: ExcelReportData): void {
  const ws = wb.addWorksheet('Summary', { views: [{ showGridLines: false }] });
  ws.columns = [{ width: 22 }, { width: 18 }, { width: 18 }, { width: 18 }, { width: 18 }, { width: 40 }];
  const { results, jobs } = data;
  const years = data.experienceYears ?? 2;

  ws.getCell('A1').value = 'LinkedIn job search';
  ws.getCell('A1').font = font({ size: 18, bold: true });
  ws.getCell('A2').value = `${reportTitleDate(new Date(data.startedAt))} · India · jobs that accept ${years} years of experience`;
  ws.getCell('A2').font = font({ color: { argb: C.muted } });
  ws.getRow(1).height = 28;

  // Key numbers. Formulas count the rows of the other sheets; the cached result shows before Excel recalculates.
  const kpis: [string, string, number][] = [
    ['Matches', `COUNTA(Matches!A2:A${LAST_ROW})`, results.matches.length],
    ['Favorite matches', `COUNTIF(Matches!I2:I${LAST_ROW},"?*")`, results.matches.filter(m => m.favorite).length],
    ['Unclear', `COUNTA(Unclear!A2:A${LAST_ROW})`, results.unclear.length],
    ['Unchecked', `COUNTA(Unchecked!A2:A${LAST_ROW})`, results.unchecked.length],
    ['Jobs checked', `COUNTA('All jobs checked'!A2:A${LAST_ROW})`, jobs.length],
  ];
  kpis.forEach(([label, formula, value], i) => {
    const top = ws.getCell(4, i + 1);
    const num = ws.getCell(5, i + 1);
    top.value = label.toUpperCase();
    top.font = font({ size: 8, bold: true, color: { argb: C.muted } });
    num.value = { formula, result: value };
    num.font = font({ size: 20, bold: true, color: { argb: i === 0 ? C.match : i === 1 ? C.favoriteText : C.text } });
    num.numFmt = '0';
    for (const cell of [top, num]) {
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: i === 1 ? C.favoriteFill : C.kpiFill } };
      cell.alignment = { vertical: 'middle', indent: 1 };
    }
  });
  ws.getRow(5).height = 34;

  const heading = (row: number, text: string) => {
    const cell = ws.getCell(row, 1);
    cell.value = text;
    cell.font = font({ size: 12, bold: true });
    cell.border = { bottom: { style: 'thin', color: { argb: C.headerLine } } };
  };
  heading(7, 'Run details');
  const details: [string, string][] = [
    ['Started', reportTitleDate(new Date(data.startedAt))],
    ['Finished', reportTitleDate(new Date(data.finishedAt))],
    ['Date posted filter', data.datePosted || 'Past 24 hours'],
    ['Pages per search', data.maxPagesPerQuery ? `Up to ${data.maxPagesPerQuery} (25 jobs a page)` : '—'],
    ['Location', 'India'],
    ['Your experience', `${years} years${data.experienceYears === null ? ' (older run: always 2)' : ''}`],
    ['Experience rule', `Match = every required experience figure accepts ${years} years`],
    ['Report folder', data.folder],
  ];
  details.forEach(([label, value], i) => {
    const r = 8 + i;
    ws.getCell(r, 1).value = label;
    ws.getCell(r, 1).font = font({ color: { argb: C.muted } });
    ws.mergeCells(r, 2, r, 6);
    ws.getCell(r, 2).value = value;
    ws.getCell(r, 2).font = font();
  });

  const qStart = 8 + details.length + 1;
  heading(qStart, 'Search queries');
  data.queries.forEach((q, i) => {
    const r = qStart + 1 + i;
    ws.getCell(r, 1).value = q.id;
    ws.getCell(r, 1).font = font({ bold: true, color: { argb: C.link } });
    ws.mergeCells(r, 2, r, 6);
    ws.getCell(r, 2).value = q.text;
    ws.getCell(r, 2).font = font({ name: 'Consolas' });
    ws.getCell(r, 2).alignment = { wrapText: true, vertical: 'top' };
    ws.getRow(r).height = Math.min(120, 15 * Math.ceil(q.text.length / 95));
  });

  const legendRow = qStart + data.queries.length + 2;
  ws.getCell(legendRow, 1).value = 'How to read';
  ws.getCell(legendRow, 1).font = font({ bold: true, color: { argb: C.muted } });
  const notes = [
    'Amber rows = one of your favorite companies (also named in the "Favorite company" column).',
    'Date posted comes from LinkedIn\'s relative time ("5 days ago"), so it is approximate. For reposted jobs the original date is taken from the employer\'s careers page when it shows one.',
    '"Found on page" = the LinkedIn results page where each search found the job.',
    `Unclear jobs did not clearly say whether ${years} years is accepted; they are not counted as matches.`,
  ];
  notes.forEach((text, i) => {
    const r = legendRow + 1 + i;
    ws.mergeCells(r, 1, r, 6);
    ws.getCell(r, 1).value = text;
    ws.getCell(r, 1).font = font({ size: 9, color: { argb: C.muted } });
    ws.getCell(r, 1).alignment = { wrapText: true, vertical: 'top' };
    ws.getRow(r).height = text.length > 110 ? 26 : 14;
  });
}

/** Builds the workbook and saves it to `filePath`. */
export async function writeExcelReport(filePath: string, data: ExcelReportData): Promise<void> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'LinkedIn Job Finder';
  wb.created = new Date(data.finishedAt);
  const queryNote = 'IDs of the searches that found this job. The full query text is on the Summary sheet.';

  summarySheet(wb, data);

  // Matches: the 6 columns you asked for, plus Date posted, Found on page and Favorite company.
  const matches = dataSheet(wb, 'Matches', [
    { header: 'Job title', width: 34 },
    { header: 'Company', width: 24 },
    { header: 'Location', width: 24 },
    { header: 'Date posted', width: 30, note: 'From LinkedIn\'s relative time (approximate). Reposted jobs: original date from the careers page when found (cell links to it).' },
    { header: 'LinkedIn job link', width: 16 },
    { header: 'Matched search queries', width: 14, note: queryNote },
    { header: 'Found on page', width: 18, note: 'LinkedIn results page where each search found the job.' },
    { header: 'Exact experience requirement from the description', width: 60 },
    { header: 'Favorite company', width: 18 },
  ]);
  if (data.results.matches.length === 0) emptyNote(matches, 'No matching jobs in this run.');
  for (const m of data.results.matches) {
    addRow(
      matches,
      [
        m.title,
        m.company,
        m.location,
        link(m.posted, m.postedUrl),
        link('Open job', m.link),
        m.queries.join(', '),
        foundOnText(m.foundOn),
        experienceCell(m),
        m.favorite ?? '',
      ],
      Boolean(m.favorite),
    );
  }

  const unclear = dataSheet(wb, 'Unclear', [
    { header: 'Job title', width: 34 },
    { header: 'Company', width: 24 },
    { header: 'Date posted', width: 30 },
    { header: 'LinkedIn job link', width: 16 },
    { header: 'Matched search queries', width: 14, note: queryNote },
    { header: 'Found on page', width: 18 },
    { header: 'Why it is unclear', width: 60 },
    { header: 'Careers page', width: 16 },
    { header: 'Favorite company', width: 18 },
  ]);
  if (data.results.unclear.length === 0) emptyNote(unclear, 'No unclear jobs in this run.');
  for (const u of data.results.unclear) {
    addRow(
      unclear,
      [
        u.title,
        u.company,
        u.posted,
        link('Open job', u.link),
        u.queries.join(', '),
        foundOnText(u.foundOn),
        u.reason,
        u.careersUrl ? link('Open careers page', u.careersUrl) : '',
        u.favorite ?? '',
      ],
      Boolean(u.favorite),
    );
  }

  const unchecked = dataSheet(wb, 'Unchecked', [
    { header: 'Search', width: 12 },
    { header: 'What', width: 44 },
    { header: 'Page', width: 8 },
    { header: 'Link', width: 16 },
    { header: 'Reason', width: 60 },
  ]);
  if (data.results.unchecked.length === 0) emptyNote(unchecked, 'Nothing unchecked: every page and job loaded.');
  for (const u of data.results.unchecked) {
    addRow(unchecked, [u.query, whatUnchecked(u), u.page ?? '', u.url ? link('Open', u.url) : '', u.reason]);
  }

  const all = dataSheet(wb, 'All jobs checked', [
    { header: 'Job title', width: 34 },
    { header: 'Company', width: 24 },
    { header: 'Location', width: 24 },
    { header: 'Result', width: 11 },
    { header: 'Date posted', width: 30 },
    { header: 'LinkedIn job link', width: 16 },
    { header: 'Matched search queries', width: 14, note: queryNote },
    { header: 'Found on page', width: 18 },
    { header: 'Reason', width: 60 },
  ]);
  const order = { match: 0, unclear: 1, 'no-match': 2 } as const;
  const sorted = [...data.jobs].sort((a, b) => order[a.analysis.verdict] - order[b.analysis.verdict]);
  if (sorted.length === 0) emptyNote(all, 'No jobs were checked in this run.');
  for (const j of sorted) {
    const verdict = j.analysis.verdict === 'match' ? 'Match' : j.analysis.verdict === 'unclear' ? 'Unclear' : 'No match';
    const row = addRow(
      all,
      [
        j.title,
        j.company,
        j.location,
        verdict,
        j.posted?.display ?? '',
        link('Open job', j.url),
        j.queries.join(', '),
        foundOnText(j.foundOn ?? []),
        j.analysis.reason,
      ],
      Boolean(favoriteCompany(j.company)),
    );
    const color = verdict === 'Match' ? C.match : verdict === 'Unclear' ? C.unclear : C.muted;
    row.getCell(4).font = font({ bold: verdict !== 'No match', color: { argb: color } });
  }

  await wb.xlsx.writeFile(filePath);
}
````

### `src/report/report-library.ts`

````ts
// The saved reports: lists every run folder in reports\, finds files safely, and can build the
// Excel file for runs saved before Excel reports existed.
import fs from 'node:fs/promises';
import path from 'node:path';
import { favoriteCompany } from '../config/favorite-companies';
import type { SearchQuery } from '../config/search-config';
import type { JobRecord, RunResults } from '../types';
import { writeExcelReport } from './excel-report';
import type { ReportSummary } from './report-generator';
import { reportName } from './report-name';

export interface ReportFile {
  name: string;
  kind: 'excel' | 'csv' | 'markdown' | 'json' | 'other';
  size: number;
}

export interface ReportEntry {
  folder: string;
  /** Full path, to show and copy. */
  path: string;
  startedAt: string | null;
  finishedAt: string | null;
  datePosted: string | null;
  maxPagesPerQuery: number | null;
  experienceYears: number | null;
  counts: ReportSummary['counts'] | null;
  excelFile: string | null;
  files: ReportFile[];
}

/** Folder and file names are only letters, digits, "_", "-" and "." (never ".."). */
const SAFE_NAME = /^[A-Za-z0-9_.\-]+$/;

const kindOf = (file: string): ReportFile['kind'] =>
  file.endsWith('.xlsx') ? 'excel' : file.endsWith('.csv') ? 'csv' : file.endsWith('.md') ? 'markdown' : file.endsWith('.json') ? 'json' : 'other';

/** Absolute path of reports\<folder>[\<file>], or null when the names are unsafe or outside reports\. */
export function resolveReportPath(baseDir: string, folder: string, file?: string): string | null {
  if (!SAFE_NAME.test(folder) || folder.includes('..')) return null;
  if (file !== undefined && (!SAFE_NAME.test(file) || file.includes('..'))) return null;
  const base = path.resolve(baseDir);
  const target = path.resolve(base, folder, file ?? '');
  return target.startsWith(base + path.sep) ? target : null;
}

async function readJson<T>(file: string): Promise<T | null> {
  try {
    return JSON.parse(await fs.readFile(file, 'utf8')) as T;
  } catch {
    return null;
  }
}

interface SavedRun extends Partial<RunResults> {
  startedAt?: string;
  finishedAt?: string;
  datePosted?: string;
  queries?: SearchQuery[];
  allCheckedJobs?: JobRecord[];
}

/** Every run in reports\, newest first. */
export async function listReports(baseDir: string): Promise<ReportEntry[]> {
  let folders: string[];
  try {
    folders = (await fs.readdir(baseDir, { withFileTypes: true })).filter(d => d.isDirectory()).map(d => d.name);
  } catch {
    return [];
  }
  const entries: ReportEntry[] = [];
  for (const folder of folders.filter(f => SAFE_NAME.test(f))) {
    const dir = path.join(baseDir, folder);
    const files: ReportFile[] = [];
    for (const name of await fs.readdir(dir).catch(() => [] as string[])) {
      if (!SAFE_NAME.test(name)) continue;
      const stat = await fs.stat(path.join(dir, name)).catch(() => null);
      if (stat?.isFile()) files.push({ name, kind: kindOf(name), size: stat.size });
    }
    const order = ['excel', 'csv', 'markdown', 'json', 'other'];
    files.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || a.name.localeCompare(b.name));

    const summary = await readJson<ReportSummary>(path.join(dir, 'summary.json'));
    let entry: ReportEntry;
    if (summary) {
      entry = {
        folder,
        path: dir,
        startedAt: summary.startedAt,
        finishedAt: summary.finishedAt,
        datePosted: summary.datePosted,
        maxPagesPerQuery: summary.maxPagesPerQuery,
        experienceYears: summary.experienceYears ?? null,
        counts: summary.counts,
        excelFile: files.some(f => f.name === summary.excelFile) ? summary.excelFile : null,
        files,
      };
    } else {
      // A run saved before summary.json existed: read the counts from all-jobs.json.
      const saved = await readJson<SavedRun>(path.join(dir, 'all-jobs.json'));
      const matches = saved?.matches ?? [];
      entry = {
        folder,
        path: dir,
        startedAt: saved?.startedAt ?? null,
        finishedAt: saved?.finishedAt ?? null,
        datePosted: saved?.datePosted ?? null,
        maxPagesPerQuery: null,
        experienceYears: null,
        counts: saved
          ? {
              matches: matches.length,
              favoriteMatches: matches.filter(m => favoriteCompany(m.company)).length,
              unclear: saved.unclear?.length ?? 0,
              unchecked: saved.unchecked?.length ?? 0,
              checked: saved.allCheckedJobs?.length ?? 0,
            }
          : null,
        excelFile: files.find(f => f.kind === 'excel')?.name ?? null,
        files,
      };
    }
    entries.push(entry);
  }
  const time = (e: ReportEntry) => (e.startedAt ? Date.parse(e.startedAt) : 0);
  return entries.sort((a, b) => time(b) - time(a));
}

/**
 * Builds the Excel file for a run saved before Excel reports existed (from its all-jobs.json).
 * Fields those runs did not record (Date posted, Found on page) say "Not recorded".
 */
export async function createExcelForSavedRun(baseDir: string, folder: string): Promise<string> {
  const dir = resolveReportPath(baseDir, folder);
  if (!dir) throw new Error('Unknown report folder.');
  const saved = await readJson<SavedRun>(path.join(dir, 'all-jobs.json'));
  if (!saved?.startedAt) throw new Error('This run has no all-jobs.json to build the Excel file from.');

  const notRecorded = 'Not recorded (older run)';
  const results: RunResults = {
    matches: (saved.matches ?? []).map(m => ({
      ...m,
      posted: m.posted ?? notRecorded,
      postedUrl: m.postedUrl ?? null,
      favorite: m.favorite ?? favoriteCompany(m.company),
      foundOn: m.foundOn ?? [],
    })),
    unclear: (saved.unclear ?? []).map(u => ({
      ...u,
      posted: u.posted ?? notRecorded,
      favorite: u.favorite ?? favoriteCompany(u.company),
      foundOn: u.foundOn ?? [],
    })),
    unchecked: saved.unchecked ?? [],
  };
  const jobs = (saved.allCheckedJobs ?? []).map(j => ({
    ...j,
    foundOn: j.foundOn ?? [],
    posted: j.posted ?? { linkedinText: null, reposted: false, linkedinDate: null, original: null, display: notRecorded },
  }));
  const excelFile = `${reportName(new Date(saved.startedAt))}.xlsx`;
  await writeExcelReport(path.join(dir, excelFile), {
    results,
    jobs,
    queries: saved.queries ?? [],
    datePosted: saved.datePosted ?? '',
    maxPagesPerQuery: null,
    experienceYears: null,
    startedAt: saved.startedAt,
    finishedAt: saved.finishedAt ?? saved.startedAt,
    folder: dir,
  });
  return excelFile;
}
````

### `src/automation/runner.ts`

````ts
// Runs the whole job: opens the browser, waits for your login, runs every search,
// checks every job, and keeps the live status the web interface shows.
import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium, type BrowserContext, type Page } from '@playwright/test';
import {
  BROWSER_SETTINGS,
  CAREERS_PAGE_SETTINGS,
  DEFAULT_EXPERIENCE_YEARS,
  DEFAULT_MAX_PAGES,
  SEARCH_SETTINGS,
  jobUrl,
  type SearchQuery,
} from '../config/search-config';
import { loadSettings, toSearchQueries, type UserSettings } from '../config/user-settings';
import { readCareersPage, type CareersPageText } from '../careers/careers-page';
import { buildPostedInfo, originalDateFromCareersPage, parseLinkedInPosted, type PostedInfo } from '../dates/posted-date';
import {
  careersUrlFromApplyHref,
  descriptionPageCandidates,
  experienceNotStated,
  hostOf,
  titleSeemsPresent,
} from '../careers/careers-text';
import { BROWSER_HELPERS } from '../linkedin/browser-helpers';
import { LinkedInBlockedError, LinkedInJobsPage, parseCardText, type CardInfo } from '../linkedin/linkedin-page';
import { analyzeExperience } from '../matching/experience-matcher';
import { buildResults, writeReports } from '../report/report-generator';
import type {
  CareersCheck,
  ExperienceAnalysis,
  JobDetails,
  JobRecord,
  RunPhase,
  RunResults,
  RunStatus,
  UncheckedItem,
} from '../types';

const PROJECT_ROOT = path.resolve(__dirname, '..', '..');

class StopRequested extends Error {}

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const messageOf = (e: unknown) => (e instanceof Error ? e.message.split('\n')[0] : String(e));
const isBrowserGone = (e: unknown) => /has been closed|Target closed|browser has disconnected/i.test(messageOf(e));

export class AutomationRunner {
  /** Queries and Date posted of the current (or last) run, read from settings when it starts. */
  private queries: SearchQuery[] = [];
  private settings: UserSettings | null = null;
  private context: BrowserContext | null = null;
  private page: Page | null = null;
  private li: LinkedInJobsPage | null = null;

  private jobs = new Map<string, JobRecord>();
  /** Every search a job appeared in, even before it was checked. */
  private seenIn = new Map<string, Set<string>>();
  /** Result page where each search first found a job: jobId -> (query id -> page). */
  private pageIn = new Map<string, Map<string, number>>();
  private unchecked: UncheckedItem[] = [];
  private stopRequested = false;
  private resumeWaiter: (() => void) | null = null;

  status: RunStatus = this.freshStatus();

  /** Years of experience the current run matches against. */
  private get years(): number {
    return this.settings?.experienceYears ?? DEFAULT_EXPERIENCE_YEARS;
  }

  private freshStatus(): RunStatus {
    return {
      phase: 'idle',
      message: 'Click "Start Automation" to begin.',
      totalQueries: this.queries.length,
      datePosted: null,
      experienceYears: null,
      currentQueryIndex: null,
      currentQuery: null,
      page: null,
      jobOnPage: null,
      jobsOnPage: null,
      jobsChecked: 0,
      uniqueMatches: 0,
      uncheckedCount: 0,
      startedAt: null,
      finishedAt: null,
      reportDir: null,
      reportFolder: null,
      reportExcel: null,
      log: [],
    };
  }

  get queryList(): SearchQuery[] {
    return this.queries;
  }

  results(): RunResults {
    return buildResults([...this.jobs.values()], this.unchecked, this.queries);
  }

  private log(text: string): void {
    const line = `${new Date().toLocaleTimeString()}  ${text}`;
    this.status.log.push(line);
    if (this.status.log.length > 300) this.status.log.splice(0, this.status.log.length - 300);
    console.log(line);
  }

  private setPhase(phase: RunPhase, message: string): void {
    this.status.phase = phase;
    this.status.message = message;
    this.log(message);
  }

  private refreshCounts(): void {
    this.status.jobsChecked = this.jobs.size;
    this.status.uniqueMatches = [...this.jobs.values()].filter(j => j.analysis.verdict === 'match').length;
    this.status.uncheckedCount = this.unchecked.length;
  }

  // ---------- controls called by the web interface ----------

  /** Step 1: open LinkedIn in a visible browser and wait for the user to log in. */
  async start(): Promise<void> {
    if (!['idle', 'finished', 'error'].includes(this.status.phase)) {
      throw new Error('A run is already in progress.');
    }
    this.jobs.clear();
    this.seenIn.clear();
    this.pageIn.clear();
    this.unchecked = [];
    this.stopRequested = false;
    this.status = this.freshStatus();
    this.setPhase('launching', 'Opening LinkedIn in a browser window…');

    try {
      if (!this.context) await this.launchBrowser();
      const page = this.page!;
      const loggedIn = await LinkedInJobsPage.isLoggedIn(this.context!);
      await page.goto(loggedIn ? 'https://www.linkedin.com/feed/' : 'https://www.linkedin.com/login', {
        waitUntil: 'domcontentloaded',
      });
      await page.bringToFront();
      this.setPhase(
        'waiting-for-login',
        loggedIn
          ? 'LinkedIn is open and you seem to be logged in. Check the browser window, then click "I\'m logged in — start searching".'
          : 'Log in to LinkedIn in the browser window. Then click "I\'m logged in — start searching".',
      );
    } catch (e) {
      this.setPhase('error', `Could not open the browser: ${messageOf(e)}`);
      throw e;
    }
  }

  /** Step 2: the user says they are logged in. Checks it, then runs every search in the background. */
  async confirmLogin(): Promise<{ ok: boolean; message: string }> {
    if (this.status.phase !== 'waiting-for-login' || !this.context) {
      return { ok: false, message: 'Click "Start Automation" first.' };
    }
    if (!(await LinkedInJobsPage.isLoggedIn(this.context))) {
      return { ok: false, message: 'LinkedIn login not detected yet. Finish logging in, then click the button again.' };
    }
    // Use the settings saved right now (you may have edited them while logging in).
    this.settings = await loadSettings();
    this.queries = toSearchQueries(this.settings.queries);
    this.li!.datePosted = this.settings.datePosted;
    this.status.totalQueries = this.queries.length;
    this.status.datePosted = this.li!.datePostedLabel;
    this.status.experienceYears = this.settings.experienceYears;
    this.status.startedAt = new Date().toISOString();
    const skipped = this.settings.queries.flatMap((q, i) => (q.enabled ? [] : [`Q${i + 1}`]));
    this.setPhase(
      'running',
      `Login confirmed. Starting ${this.queries.length} searches (India, Date posted: ${this.li!.datePostedLabel}, up to ${this.settings.maxPagesPerQuery} pages each, ` +
        `matching jobs that accept ${this.settings.experienceYears} years of experience).` +
        (skipped.length ? ` Turned off, skipped: ${skipped.join(', ')}.` : ''),
    );
    void this.runAll();
    return { ok: true, message: 'Searching started.' };
  }

  resume(): { ok: boolean; message: string } {
    if (this.status.phase !== 'paused' || !this.resumeWaiter) return { ok: false, message: 'Nothing is paused.' };
    const go = this.resumeWaiter;
    this.resumeWaiter = null;
    go();
    return { ok: true, message: 'Resuming.' };
  }

  stop(): { ok: boolean; message: string } {
    if (this.status.phase === 'waiting-for-login') {
      this.setPhase('idle', 'Stopped before searching. Click "Start Automation" to try again.');
      return { ok: true, message: 'Stopped.' };
    }
    if (!['running', 'paused'].includes(this.status.phase)) return { ok: false, message: 'Nothing is running.' };
    this.stopRequested = true;
    this.setPhase('stopping', 'Stopping after the current step…');
    this.resumeWaiter?.();
    this.resumeWaiter = null;
    return { ok: true, message: 'Stopping.' };
  }

  async shutdown(): Promise<void> {
    await this.context?.close().catch(() => undefined);
  }

  // ---------- browser ----------

  private async launchBrowser(): Promise<void> {
    const profile = path.join(PROJECT_ROOT, BROWSER_SETTINGS.profileDir);
    const options = { headless: false, viewport: BROWSER_SETTINGS.viewport };
    let context: BrowserContext;
    try {
      context = await chromium.launchPersistentContext(profile, { ...options, channel: BROWSER_SETTINGS.channel });
    } catch (e) {
      if (!BROWSER_SETTINGS.channel) throw e;
      this.log(`Could not start ${BROWSER_SETTINGS.channel} (${messageOf(e)}). Trying Playwright's Chromium.`);
      context = await chromium.launchPersistentContext(profile, options);
    }
    await context.addInitScript(BROWSER_HELPERS);
    context.on('close', () => {
      this.context = null;
      this.page = null;
      this.li = null;
    });
    this.context = context;
    this.page = context.pages()[0] ?? (await context.newPage());
    this.li = new LinkedInJobsPage(this.page);
  }

  // ---------- the run ----------

  private async runAll(): Promise<void> {
    try {
      for (let i = 0; i < this.queries.length; i++) {
        await this.runQuery(this.queries[i], i);
        if (i < this.queries.length - 1) await sleep(SEARCH_SETTINGS.delayBetweenPagesMs);
      }
      await this.finish('finished', 'All searches are done.');
    } catch (e) {
      if (e instanceof StopRequested) await this.finish('finished', 'Stopped by you. Showing the results found so far.');
      else if (isBrowserGone(e)) await this.finish('error', 'The browser window was closed. Showing the results found so far.');
      else await this.finish('error', `Run failed: ${messageOf(e)}. Showing the results found so far.`);
    }
  }

  private async finish(phase: RunPhase, message: string): Promise<void> {
    this.status.finishedAt = new Date().toISOString();
    this.status.currentQueryIndex = null;
    this.status.jobOnPage = null;
    this.status.jobsOnPage = null;
    this.refreshCounts();
    try {
      this.status.reportDir = await writeReports(path.join(PROJECT_ROOT, 'reports'), {
        results: this.results(),
        jobs: [...this.jobs.values()],
        queries: this.queries,
        datePosted: this.status.datePosted ?? '',
        maxPagesPerQuery: this.settings?.maxPagesPerQuery ?? null,
        experienceYears: this.years,
        startedAt: this.status.startedAt ?? this.status.finishedAt,
        finishedAt: this.status.finishedAt,
      });
      this.status.reportFolder = path.basename(this.status.reportDir);
      const excel = `${this.status.reportFolder}.xlsx`;
      const excelSaved = await fs.access(path.join(this.status.reportDir, excel)).then(() => true, () => false);
      this.status.reportExcel = excelSaved ? excel : null;
      this.setPhase(
        phase,
        `${message} Reports saved to ${this.status.reportDir}` + (excelSaved ? '' : ' (the Excel file could not be written; CSV and report.md are there).'),
      );
    } catch (e) {
      this.setPhase(phase, `${message} (Could not save report files: ${messageOf(e)})`);
    }
  }

  private markUnchecked(item: UncheckedItem): void {
    this.unchecked.push(item);
    this.refreshCounts();
    this.log(`Unchecked: ${item.query} ${item.kind}${item.page ? ' page ' + item.page : ''}${item.jobId ? ' job ' + item.jobId : ''} — ${item.reason}`);
  }

  /** Stops here if the user asked; pauses if LinkedIn shows a sign-in or security page. */
  private async checkpoint(): Promise<void> {
    if (this.stopRequested) throw new StopRequested();
    const reason = await this.li!.blockedReason();
    if (reason) await this.pauseForUser(reason);
  }

  private async pauseForUser(reason: string): Promise<void> {
    this.setPhase('paused', `${reason} Please handle it yourself in the LinkedIn window, then click "Resume".`);
    await this.page?.bringToFront().catch(() => undefined);
    await new Promise<void>(resolve => {
      this.resumeWaiter = resolve;
    });
    if (this.stopRequested) throw new StopRequested();
    this.setPhase('running', 'Resumed.');
  }

  /** Runs a step; on failure tries once more. Returns null when both tries fail. */
  private async tryTwice<T>(label: string, step: () => Promise<T>): Promise<{ value: T } | { error: string }> {
    let lastError = '';
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        await this.checkpoint();
        return { value: await step() };
      } catch (e) {
        if (e instanceof StopRequested || isBrowserGone(e)) throw e;
        if (e instanceof LinkedInBlockedError) await this.pauseForUser(e.message);
        lastError = messageOf(e);
        this.log(`${label} failed (try ${attempt} of 2): ${lastError}`);
        if (attempt === 1) await sleep(2000);
      }
    }
    return { error: lastError };
  }

  /** Opens the search, verifies Past 24 hours and India. */
  private async openSearch(query: SearchQuery): Promise<'results' | 'empty'> {
    const li = this.li!;
    const state = await li.openSearch(query);
    if (state === 'empty') return 'empty';
    if (!(await li.ensureDatePosted())) {
      throw new Error(`Could not confirm the "${li.datePostedLabel}" filter is active`);
    }
    const location = await li.locationLabel();
    if (location && !/india/i.test(location)) throw new Error(`Location shows "${location}" instead of India`);
    if (!location) this.log('Location pill not found; the search link sets India.');
    return 'results';
  }

  /** Gets back to a results page after LinkedIn lost it (e.g. after a security check). */
  private async reopenPage(query: SearchQuery, pageNum: number): Promise<void> {
    if ((await this.openSearch(query)) === 'empty') throw new Error('Search shows no results any more');
    for (let p = 1; p < pageNum; p++) {
      if (!(await this.li!.goToNextPage(p))) throw new Error(`Could not get back to page ${pageNum}`);
    }
  }

  private async runQuery(query: SearchQuery, index: number): Promise<void> {
    this.status.currentQueryIndex = index;
    this.status.currentQuery = `${query.id}: ${query.text}`;
    this.status.page = 1;
    this.status.jobOnPage = null;
    this.status.jobsOnPage = null;
    this.log(`Search ${index + 1} of ${this.queries.length} (${query.id}): ${query.text}`);

    const opened = await this.tryTwice(`Opening search ${query.id}`, () => this.openSearch(query));
    if ('error' in opened) {
      this.markUnchecked({ kind: 'query', query: query.id, page: 1, reason: opened.error });
      return;
    }
    if (opened.value === 'empty') {
      this.log(`${query.id}: no jobs posted in the past 24 hours.`);
      return;
    }
    this.log(`${query.id}: "Past 24 hours" filter and India location confirmed.`);

    for (let pageNum = 1; ; pageNum++) {
      this.status.page = pageNum;
      const cards = await this.tryTwice(`Reading page ${pageNum} of ${query.id}`, () => this.li!.collectCards());
      if ('error' in cards) {
        this.markUnchecked({ kind: 'page', query: query.id, page: pageNum, reason: cards.error });
      } else {
        this.log(`${query.id} page ${pageNum}: ${cards.value.length} jobs.`);
        if (cards.value.length === 0) {
          this.log(`${query.id}: no more results.`);
          return;
        }
        this.status.jobsOnPage = cards.value.length;
        for (const [i, card] of cards.value.entries()) {
          this.status.jobOnPage = i + 1;
          await this.checkJob(query, pageNum, card);
        }
      }

      const maxPages = this.settings?.maxPagesPerQuery ?? DEFAULT_MAX_PAGES;
      if (pageNum >= maxPages) {
        this.log(`${query.id}: reached the ${maxPages}-page limit set in Search settings.`);
        return;
      }
      const firstId = 'value' in cards ? cards.value[0]?.jobId : undefined;
      const moved = await this.tryTwice(`Opening page ${pageNum + 1} of ${query.id}`, async () => {
        // If LinkedIn lost our place (e.g. after a security check), get back to this page first.
        if (!firstId || !(await this.li!.hasCard(firstId))) await this.reopenPage(query, pageNum);
        return this.li!.goToNextPage(pageNum);
      });
      if ('error' in moved) {
        this.markUnchecked({ kind: 'page', query: query.id, page: pageNum + 1, reason: `Could not open: ${moved.error}` });
        return;
      }
      if (!moved.value) {
        this.log(`${query.id}: no more pages.`);
        return;
      }
      await sleep(SEARCH_SETTINGS.delayBetweenPagesMs);
    }
  }

  private async checkJob(query: SearchQuery, pageNum: number, card: CardInfo): Promise<void> {
    const seen = this.seenIn.get(card.jobId) ?? new Set<string>();
    seen.add(query.id);
    this.seenIn.set(card.jobId, seen);
    const pages = this.pageIn.get(card.jobId) ?? new Map<string, number>();
    if (!pages.has(query.id)) pages.set(query.id, pageNum);
    this.pageIn.set(card.jobId, pages);
    const foundOn = () => [...pages].map(([q, page]) => ({ query: q, page }));

    const known = this.jobs.get(card.jobId);
    if (known) {
      known.queries = [...seen];
      known.foundOn = foundOn();
      return;
    }

    const read = await this.tryTwice(`Job ${card.jobId}`, async () => {
      if (!(await this.li!.hasCard(card.jobId))) await this.reopenPage(query, pageNum);
      return this.li!.readJob(card.jobId, card.cardText);
    });
    if ('error' in read) {
      const fromCard = parseCardText(card.cardText);
      this.unchecked = this.unchecked.filter(u => u.jobId !== card.jobId);
      this.markUnchecked({
        kind: 'job',
        query: [...seen].join(', '),
        page: pageNum,
        jobId: card.jobId,
        title: fromCard.title ? `${fromCard.title} — ${fromCard.company}` : undefined,
        url: jobUrl(card.jobId),
        reason: read.error,
      });
      return;
    }

    const job = read.value;
    // A job that failed in an earlier search but worked now is no longer unchecked.
    this.unchecked = this.unchecked.filter(u => !(u.jobId === job.jobId && u.kind === 'job'));

    let analysis = analyzeExperience(`${job.title}\n${job.description}`, this.years);
    const queryLabel = [...seen].join(', ');
    const linkedinPosted = parseLinkedInPosted(job.postedLine);
    let careers: CareersCheck | undefined;
    let original: PostedInfo['original'] = null;
    if (CAREERS_PAGE_SETTINGS.enabled && experienceNotStated(analysis)) {
      const checked = await this.checkCareersPage(job, queryLabel, pageNum);
      careers = checked.careers;
      original = checked.original;
      analysis = checked.analysis ?? { ...analysis, reason: `${analysis.reason} ${careers.note}` };
    }
    // A reposted match: look for the original posting date on the employer's job page
    // (skipped when the careers page was already read above).
    if (CAREERS_PAGE_SETTINGS.enabled && linkedinPosted?.reposted && analysis.verdict === 'match' && !careers) {
      original = await this.findOriginalDate(job);
    }
    const posted = buildPostedInfo(linkedinPosted, original);

    this.jobs.set(job.jobId, {
      jobId: job.jobId,
      title: job.title,
      company: job.company,
      location: job.location,
      url: job.url,
      queries: [...seen],
      foundOn: foundOn(),
      analysis,
      careers,
      posted,
      checkedAt: new Date().toISOString(),
    });
    this.refreshCounts();
    const mark = analysis.verdict === 'match' ? 'MATCH' : analysis.verdict === 'unclear' ? 'unclear' : 'no';
    this.log(`[${mark}] ${job.title} — ${job.company}. ${analysis.reason} Date posted: ${posted.display}.`);
    await sleep(SEARCH_SETTINGS.delayBetweenJobsMs);
  }

  /**
   * Reads the employer's careers page (the address behind LinkedIn's "Apply on company website"
   * button) in a new tab, then returns to the LinkedIn tab. The Apply button itself is never clicked.
   * The Apply link often opens the application step, so the matching job-description page is tried
   * too (up to 3 pages). `inspect` returns true when the page gave what was wanted, or a note.
   */
  private async visitCareersPages(
    job: JobDetails,
    startUrl: string,
    inspect: (page: CareersPageText) => true | string,
  ): Promise<{ done: boolean; anyRead: boolean; lastUrl: string; note: string }> {
    const queue = [startUrl];
    const tried: string[] = [];
    let lastUrl = startUrl;
    let note = 'could not be read';
    let anyRead = false;
    try {
      while (queue.length > 0 && tried.length < 3) {
        const next = queue.shift()!;
        if (tried.includes(next)) continue;
        tried.push(next);

        const read = await this.tryTwice(`Careers page for job ${job.jobId}`, () => readCareersPage(this.context!, next));
        if ('error' in read) {
          note = `could not be read (${read.error})`;
          for (const c of descriptionPageCandidates(next)) if (!tried.includes(c) && !queue.includes(c)) queue.push(c);
          continue;
        }
        anyRead = true;
        const careersPage = read.value;
        lastUrl = careersPage.finalUrl;
        for (const c of [...descriptionPageCandidates(careersPage.finalUrl), ...descriptionPageCandidates(next)]) {
          if (!tried.includes(c) && !queue.includes(c)) queue.push(c);
        }
        const result = inspect(careersPage);
        if (result === true) return { done: true, anyRead, lastUrl, note: '' };
        note = result;
      }
    } finally {
      // Back to the LinkedIn tab.
      await this.page?.bringToFront().catch(() => undefined);
    }
    return { done: false, anyRead, lastUrl, note };
  }

  /** LinkedIn gave no required experience: try the careers page. Also notes its posting date. */
  private async checkCareersPage(
    job: JobDetails,
    queryLabel: string,
    pageNum: number,
  ): Promise<{ careers: CareersCheck; analysis?: ExperienceAnalysis; original: PostedInfo['original'] }> {
    const url = careersUrlFromApplyHref(job.applyHref);
    if (!url) {
      return {
        careers: { url: null, used: false, note: 'No "Apply on company website" link to check (Easy Apply or none).' },
        original: null,
      };
    }
    this.log(`No experience stated on LinkedIn for ${job.title} — ${job.company}. Checking careers page (${hostOf(url)})…`);

    const found: { analysis?: ExperienceAnalysis; original: PostedInfo['original'] } = { original: null };
    const visit = await this.visitCareersPages(job, url, careersPage => {
      if (!titleSeemsPresent(job.title, `${careersPage.title}\n${careersPage.text}`)) {
        return 'did not show this job title, so it was not used';
      }
      if (!found.original) {
        const date = originalDateFromCareersPage(careersPage.text, careersPage.jsonLd);
        if (date) found.original = { ...date, url: careersPage.finalUrl };
      }
      const fromCareers = analyzeExperience(`${job.title}\n${careersPage.text}`, this.years);
      if (experienceNotStated(fromCareers)) return 'does not state required experience either';
      found.analysis = { ...fromCareers, reason: `Careers page: ${fromCareers.reason}` };
      return true;
    });

    if (visit.done) {
      return {
        careers: { url: visit.lastUrl, used: true, note: 'Experience taken from the careers page.' },
        analysis: found.analysis,
        original: found.original,
      };
    }
    if (!visit.anyRead) {
      this.markUnchecked({
        kind: 'careers-page',
        query: queryLabel,
        page: pageNum,
        jobId: job.jobId,
        title: `${job.title} — ${job.company}`,
        url,
        reason: visit.note,
      });
    }
    return { careers: { url: visit.lastUrl, used: false, note: `Careers page ${visit.note}.` }, original: found.original };
  }

  /** A reposted job: look for its original posting date on the employer's job page. */
  private async findOriginalDate(job: JobDetails): Promise<PostedInfo['original']> {
    const url = careersUrlFromApplyHref(job.applyHref);
    if (!url) {
      this.log(`${job.title} — ${job.company} was reposted; no careers page link (Easy Apply), so the original date is unknown.`);
      return null;
    }
    this.log(`${job.title} — ${job.company} was reposted. Looking for the original date on the careers page (${hostOf(url)})…`);
    const found: { original: PostedInfo['original'] } = { original: null };
    const visit = await this.visitCareersPages(job, url, careersPage => {
      if (!titleSeemsPresent(job.title, `${careersPage.title}\n${careersPage.text}`)) return 'did not show this job title';
      const date = originalDateFromCareersPage(careersPage.text, careersPage.jsonLd);
      if (!date) return 'shows no posting date';
      found.original = { ...date, url: careersPage.finalUrl };
      return true;
    });
    this.log(
      found.original
        ? `Original date ${found.original.display}, from ${found.original.how}.`
        : `Original date not found: careers page ${visit.note}.`,
    );
    return found.original;
  }
}
````

### `src/server.ts`

````ts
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
````

### `public/index.html`

````html
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>LinkedIn Job Finder</title>
  <link rel="stylesheet" href="/styles.css">
</head>
<body>
  <header class="app-header">
    <div class="app-header__inner">
      <div>
        <h1 class="app-title">LinkedIn Job Finder</h1>
        <p class="app-subtitle">Jobs in India that accept <span id="yearsNow">2</span> years of experience. It only reads jobs — you apply yourself.</p>
      </div>
      <div class="app-header__end">
        <span id="phasePill" class="status-pill" role="status">Loading…</span>
        <nav class="app-nav" aria-label="Pages">
          <a class="app-nav__link" href="/" aria-current="page">Search</a>
          <a class="app-nav__link" href="/reports">Reports</a>
        </nav>
      </div>
    </div>
  </header>

  <main class="layout">
    <!-- Banner: hidden unless UI_SETTINGS.showHeroBanner is true (src/config/search-config.ts) -->
    <section class="hero" aria-labelledby="heroTitle" data-banner hidden>
      <span class="hero__aurora" aria-hidden="true"></span>
      <canvas class="hero__particles" id="heroParticles" aria-hidden="true"></canvas>
      <div class="hero__copy">
        <p class="hero__eyebrow"><span class="hero__ping" aria-hidden="true"></span>Job search on autopilot</p>
        <h2 class="hero__title" id="heroTitle">Jobs that fit your <span class="aurora-text"><span class="years-now">2</span>-year</span> experience.</h2>
        <p class="hero__lead">It searches LinkedIn India, reads every description and keeps only the roles you can really apply for.</p>
        <ul class="hero__chips">
          <li>Reads, never applies</li>
          <li>Checks careers pages</li>
          <li>★ Favorite companies</li>
          <li>Excel report</li>
        </ul>
      </div>
      <div class="radar" aria-hidden="true">
        <span class="radar__sweep"></span>
        <span class="radar__blip radar__blip--1"></span>
        <span class="radar__blip radar__blip--2"></span>
        <span class="radar__blip radar__blip--3"></span>
        <span class="radar__core">&gt;_</span>
      </div>
    </section>

    <!-- What to do next -->
    <ol class="steps" aria-label="Steps">
      <li class="step" id="step1">
        <span><span class="step__title">Check your searches</span><span class="step__text">Edit the queries and Date posted in Search settings, if needed.</span></span>
      </li>
      <li class="step" id="step2">
        <span><span class="step__title">Open LinkedIn and log in</span><span class="step__text">Click Start Automation, then log in in the Chrome window.</span></span>
      </li>
      <li class="step" id="step3">
        <span><span class="step__title">Search and review</span><span class="step__text">Click “I’m logged in”. Matches appear below as they are found.</span></span>
      </li>
    </ol>

    <div class="layout__columns">
      <!-- Run control and progress -->
      <section class="card run-card" id="runCard" data-phase="idle" aria-labelledby="runTitle">
        <div class="card__header">
          <h2 class="card__title" id="runTitle">Run</h2>
          <span class="card__hint mt-0" id="elapsed"></span>
        </div>

        <!-- Launch console: ring gauge + launch button + live status (see styles.css section 9) -->
        <div class="console">
          <div class="ring" id="ring" aria-hidden="true">
            <svg class="ring__svg" viewBox="0 0 120 120">
              <circle class="ring__track" cx="60" cy="60" r="52" pathLength="100"></circle>
              <circle class="ring__value" id="ringValue" cx="60" cy="60" r="52" pathLength="100"></circle>
            </svg>
            <span class="ring__scan"></span>
            <span class="ring__center">
              <span class="ring__number"><span id="ringPercent">0</span><small>%</small></span>
              <span class="ring__label" id="ringLabel">ready</span>
            </span>
          </div>

          <div class="console__main">
            <div class="alert" id="alert" data-tone="neutral">
              <span class="alert__icon" id="alertIcon" aria-hidden="true">ℹ</span>
              <span class="live-dot" aria-hidden="true"></span>
              <p class="alert__text" id="message" role="status" aria-live="polite">Loading…</p>
            </div>

            <div class="btn-row">
              <button id="start" class="btn btn--primary btn--lg btn--shimmer btn--launch" type="button">
                <span class="btn__icon" aria-hidden="true"></span><span class="btn__label">Start Automation</span>
              </button>
              <button id="confirm" class="btn btn--primary btn--lg btn--shimmer btn--launch" type="button" hidden>
                <span class="btn__icon" aria-hidden="true"></span><span class="btn__label">I’m logged in — start searching</span>
              </button>
              <button id="resume" class="btn btn--primary btn--lg btn--shimmer btn--launch" type="button" hidden>
                <span class="btn__icon" aria-hidden="true"></span><span class="btn__label">Resume</span>
              </button>
              <button id="stop" class="btn btn--danger" type="button" disabled>Stop</button>
            </div>
          </div>
        </div>

        <!-- Live progress: one segment per search and one per page of the current search -->
        <div class="progress">
          <div class="progress__label">
            <span>Search <strong id="queryNum">–</strong><span class="dots-loader" id="searchingDots" hidden aria-hidden="true"><span></span><span></span><span></span></span></span>
            <span>Date posted: <strong id="datePostedNow">–</strong></span>
          </div>
          <progress class="visually-hidden" id="queryProgress" max="1" value="0" aria-label="Searches completed"></progress>
          <ol class="track" id="queryTrack" aria-hidden="true"></ol>
        </div>
        <p class="current-query"><code id="currentQuery">No search running.</code></p>
        <div class="progress progress--pages">
          <div class="progress__label">
            <span>Page <strong id="page">–</strong></span>
            <span>Job on page <strong id="jobOnPage">–</strong></span>
          </div>
          <ol class="track track--pages" id="pageTrack" aria-hidden="true"></ol>
        </div>

        <dl class="stats" id="stats">
          <div class="stat"><dt>Jobs checked</dt><dd id="checked">0</dd></div>
          <div class="stat stat--highlight"><dt>Matches</dt><dd id="matches">0</dd></div>
          <div class="stat"><dt>Unchecked</dt><dd id="unchecked">0</dd></div>
        </dl>

        <details class="disclosure">
          <summary>Activity log</summary>
          <pre class="log" id="log" tabindex="0" aria-label="Activity log"></pre>
        </details>
      </section>

      <!-- Search settings -->
      <section class="card" id="settingsPanel" aria-labelledby="settingsTitle">
        <div class="card__header">
          <div>
            <h2 class="card__title" id="settingsTitle">Search settings</h2>
            <p class="card__hint">Each box is one LinkedIn search, sent exactly as written. Location is always India.</p>
          </div>
        </div>

        <div class="field-row">
          <div class="field">
            <label class="field__label" for="datePosted">Date posted</label>
            <select id="datePosted" class="select"></select>
          </div>
          <div class="field">
            <label class="field__label" for="maxPages">Pages per search</label>
            <input id="maxPages" class="input input--narrow" type="number" min="1" max="40" step="1" inputmode="numeric" aria-describedby="maxPagesHint">
            <span class="field__hint" id="maxPagesHint">Up to this many pages (25 jobs each). Stops sooner when results run out.</span>
          </div>
          <div class="field">
            <label class="field__label" for="experienceYears">Your experience (years)</label>
            <input id="experienceYears" class="input input--narrow" type="number" min="0" max="30" step="0.5" inputmode="decimal" aria-describedby="experienceYearsHint">
            <span class="field__hint" id="experienceYearsHint">A job matches when every required experience figure accepts this. With 2: "1-3 years" and "2+ years" match, "3+ years" does not.</span>
          </div>
        </div>

        <div class="query-list__header">
          <span class="field__label" id="queriesLabel">Search queries</span>
          <span class="form-message mt-0" id="queriesOn" aria-live="polite"></span>
        </div>
        <ol id="queryEditor" class="query-list" aria-labelledby="queriesLabel"></ol>

        <div class="btn-row">
          <button id="addQuery" class="btn btn--ghost btn--sm" type="button">+ Add query</button>
          <span style="flex: 1"></span>
          <button id="resetSettings" class="btn btn--ghost btn--sm" type="button">Restore defaults</button>
          <button id="saveSettings" class="btn btn--secondary btn--sm" type="button">Save settings</button>
        </div>
        <p id="settingsMessage" class="form-message" role="status" aria-live="polite"></p>
      </section>
    </div>

    <!-- Results -->
    <section class="card" aria-labelledby="resultsTitle">
      <div class="card__header">
        <div>
          <h2 class="card__title" id="resultsTitle">Results</h2>
          <p class="card__hint" id="reportDir">Results appear here while the search runs.</p>
          <div class="report-links" id="reportLinks" hidden>
            <button class="btn btn--primary btn--sm" type="button" id="openExcel">Open Excel report</button>
            <button class="btn btn--ghost btn--sm" type="button" id="openFolder">Open folder</button>
            <a class="btn btn--ghost btn--sm" id="viewReports" href="/reports">All reports →</a>
            <span class="form-message mt-0" id="reportLinkMessage" role="status" aria-live="polite"></span>
          </div>
          <p class="card__hint"><span class="legend-swatch" aria-hidden="true"></span> Highlighted rows with <span class="badge badge--favorite">★ Favorite</span> are your favorite companies.</p>
        </div>
        <div class="toolbar">
          <label class="visually-hidden" for="companyFilter">Filter by company</label>
          <select id="companyFilter" class="select select--compact" title="Show jobs from one company">
            <option value="">All companies</option>
          </select>
          <label class="visually-hidden" for="filter">Filter results</label>
          <input id="filter" class="input" type="search" placeholder="Filter by title, company, place…" autocomplete="off">
          <a id="downloadCsv" class="btn btn--secondary btn--sm" href="/api/matches.csv" download>Download CSV</a>
        </div>
      </div>

      <div class="tabs" role="tablist" aria-label="Result lists">
        <button class="tab" role="tab" id="tab-matches" aria-controls="panel-matches" aria-selected="true" type="button">Matches<span class="count" id="matchCount">0</span></button>
        <button class="tab" role="tab" id="tab-unclear" aria-controls="panel-unclear" aria-selected="false" tabindex="-1" type="button">Unclear<span class="count" id="unclearCount">0</span></button>
        <button class="tab" role="tab" id="tab-unchecked" aria-controls="panel-unchecked" aria-selected="false" tabindex="-1" type="button">Unchecked<span class="count" id="uncheckedCount">0</span></button>
        <button class="tab" role="tab" id="tab-queries" aria-controls="panel-queries" aria-selected="false" tabindex="-1" type="button">Queries of this run</button>
      </div>

      <div role="tabpanel" id="panel-matches" aria-labelledby="tab-matches">
        <div class="table-wrap">
          <table class="table">
            <thead>
              <tr>
                <th scope="col">Job title</th>
                <th scope="col">Company</th>
                <th scope="col">Location</th>
                <th scope="col">Date posted</th>
                <th scope="col">LinkedIn job link</th>
                <th scope="col">Matched search queries (page)</th>
                <th scope="col">Exact experience requirement from the description</th>
              </tr>
            </thead>
            <tbody id="matchRows"></tbody>
          </table>
        </div>
      </div>

      <div role="tabpanel" id="panel-unclear" aria-labelledby="tab-unclear" hidden>
        <p class="card__hint mt-0" style="margin-bottom: var(--space-3)">The description (and the careers page, when there was one) did not clearly say whether <span data-years>2</span> years is accepted. Not counted as matches — check them yourself if you like.</p>
        <ul class="item-list" id="unclearList"></ul>
      </div>

      <div role="tabpanel" id="panel-unchecked" aria-labelledby="tab-unchecked" hidden>
        <div class="table-wrap">
          <table class="table">
            <thead><tr><th scope="col">Search</th><th scope="col">What</th><th scope="col">Reason</th></tr></thead>
            <tbody id="uncheckedRows"></tbody>
          </table>
        </div>
      </div>

      <div role="tabpanel" id="panel-queries" aria-labelledby="tab-queries" hidden>
        <ol class="item-list" id="queryList"></ol>
      </div>
    </section>
  </main>

  <script src="/app.js"></script>
  <script src="/fx.js"></script>
</body>
</html>
````

### `public/app.js`

````js
// Browser code for the local interface: run controls, live status (polled every second),
// results with tabs and filter, and the Search settings editor.
const $ = id => document.getElementById(id);

/** How each run phase looks: header pill text, tone, and which step is current. */
const PHASES = {
  idle: { label: 'Ready', tone: 'neutral', step: 2 },
  launching: { label: 'Opening browser', tone: 'info', step: 2, live: true },
  'waiting-for-login': { label: 'Waiting for your login', tone: 'info', step: 2 },
  running: { label: 'Searching', tone: 'info', step: 3, live: true },
  paused: { label: 'Paused — needs you', tone: 'warning', step: 3 },
  stopping: { label: 'Stopping', tone: 'info', step: 3, live: true },
  finished: { label: 'Finished', tone: 'success', step: 4 },
  error: { label: 'Stopped with an error', tone: 'danger', step: 3 },
};
const ICONS = { neutral: 'ℹ', info: 'ℹ', warning: '⚠', success: '✓', danger: '✕' };
const EDITABLE_PHASES = ['idle', 'finished', 'error', 'waiting-for-login'];
const ACTIVE_PHASES = ['launching', 'waiting-for-login', 'running', 'paused', 'stopping'];

let lastData = null;
let lastResultsKey = '';
let lastFilter = '';
let companyFilter = ''; // exact company name picked in the company list; '' = all
let seenMatchLinks = null; // Set of links already shown, to highlight new matches
let busy = false;

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

function formatDuration(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const pad = n => String(n).padStart(2, '0');
  return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`;
}

/** Query badges; with foundOn each shows the results page too, e.g. "Q1 · p2". */
function queryBadges(ids, foundOn = []) {
  const queries = lastData ? lastData.queries : [];
  return `<span class="badge-row">${ids
    .map(id => {
      const q = queries.find(x => x.id === id);
      const page = foundOn.find(f => f.query === id)?.page;
      const tip = `${q ? q.text : id}${page ? ` — found on results page ${page}` : ''}`;
      return `<span class="badge" title="${escapeHtml(tip)}">${escapeHtml(id)}${page ? ` · p${page}` : ''}</span>`;
    })
    .join('')}</span>`;
}

function externalLink(href, text, label) {
  return `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer"${
    label ? ` aria-label="${escapeHtml(label)}"` : ''
  }>${escapeHtml(text)}</a>`;
}

// ---------- run controls ----------

async function post(path, button) {
  busy = true;
  if (button) {
    button.disabled = true;
    button.setAttribute('aria-busy', 'true');
  }
  try {
    const res = await fetch(path, { method: 'POST' });
    const body = await res.json().catch(() => ({}));
    if (!res.ok && body.message) showAlert(body.message, 'warning');
  } catch {
    showAlert('Could not reach the tool. Is "npm start" still running?', 'danger');
  } finally {
    busy = false;
    if (button) button.removeAttribute('aria-busy');
    refresh();
  }
}

function showAlert(text, tone) {
  $('alert').dataset.tone = tone;
  $('alertIcon').textContent = ICONS[tone] || ICONS.neutral;
  $('message').textContent = text;
}

function renderControls(phase) {
  const canStart = ['idle', 'finished', 'error'].includes(phase);
  const start = $('start');
  // One clear next action: Start is replaced by "I'm logged in" or "Resume" when those are needed.
  start.hidden = phase === 'waiting-for-login' || phase === 'paused';
  start.disabled = !canStart || busy;
  start.dataset.mode = canStart ? 'ready' : 'running';
  start.querySelector('.btn__label').textContent = canStart
    ? phase === 'idle'
      ? 'Start Automation'
      : 'Start Automation again'
    : 'Search running…';
  $('confirm').hidden = phase !== 'waiting-for-login';
  $('resume').hidden = phase !== 'paused';
  if (!busy) {
    $('confirm').disabled = false;
    $('resume').disabled = false;
  }
  $('stop').disabled = !['waiting-for-login', 'running', 'paused'].includes(phase);
}

function renderSteps(phase) {
  let current = PHASES[phase]?.step ?? 2;
  if (current === 2 && phase === 'idle' && settingsDirty) current = 1;
  [1, 2, 3].forEach(n => {
    const el = $(`step${n}`);
    const state = n < current ? 'done' : n === current ? 'current' : 'todo';
    el.dataset.state = state;
    if (state === 'current') el.setAttribute('aria-current', 'step');
    else el.removeAttribute('aria-current');
  });
}

/**
 * Number ticker (idea from Magic UI number-ticker, MIT): counts from the shown number to the new one
 * in about half a second. With `bump`, the number pops once when it goes up (a new match).
 * Reduced motion: the number is simply set.
 */
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
function tickTo(el, value, bump = false) {
  const target = Number(value) || 0;
  const from = Number(el.dataset.value ?? el.textContent) || 0;
  if (el.dataset.value !== undefined && from === target) return;
  el.dataset.value = String(target);
  cancelAnimationFrame(Number(el.dataset.frame));
  if (reduceMotion.matches || from === target) {
    el.textContent = target;
    return;
  }
  const start = performance.now();
  const duration = 550;
  const step = now => {
    const t = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - t, 3);
    el.textContent = Math.round(from + (target - from) * eased);
    if (t < 1) el.dataset.frame = String(requestAnimationFrame(step));
  };
  el.dataset.frame = String(requestAnimationFrame(step));
  if (bump && target > from) {
    el.classList.remove('is-bumped');
    void el.offsetWidth; // restart the pop
    el.classList.add('is-bumped');
  }
}

// ---------- launch console: ring gauge and live tracks ----------
// Ring idea from Magic UI animated-circular-progress-bar (MIT); tracks from Trigger.dev run views
// (Apache-2.0). Rebuilt in plain JS: the ring is an SVG circle with pathLength 100, so the
// percentage is the dash length; the tracks are <li> segments with data-state and a --fill value.
const RING_LABELS = {
  idle: 'ready',
  launching: 'opening',
  'waiting-for-login': 'log in',
  running: 'done',
  paused: 'paused',
  stopping: 'stopping',
  finished: 'done',
  error: 'stopped',
};
let lastSeenIndex = null; // search number seen last while running (a finished run clears it on the server)
let lastSeenPercent = 0;

/** Makes `list` hold `count` segments and sets each one's state, fill (0-1) and tooltip. */
function syncTrack(list, count, describe) {
  if (list.children.length !== count) {
    list.innerHTML = Array.from({ length: count }, () => '<li class="track__seg"></li>').join('');
  }
  [...list.children].forEach((seg, i) => {
    const { state, fill = 0, title = '' } = describe(i);
    if (seg.dataset.state !== state) seg.dataset.state = state;
    seg.style.setProperty('--fill', String(fill));
    seg.title = title;
  });
}

function renderConsole(status) {
  const queries = lastData?.queries?.length
    ? lastData.queries
    : (settingsInfo?.settings.queries || []).filter(q => q.enabled !== false).map((q, i) => ({ id: `Q${i + 1}`, text: q.text }));
  const total = status.totalQueries || queries.length;
  const maxPages = Math.min(settingsInfo?.settings.maxPagesPerQuery || 5, 40);
  const index = status.currentQueryIndex;
  const stopped = status.phase === 'error' || (status.phase === 'finished' && /^Stopped/.test(status.message));
  if (index !== null) lastSeenIndex = index;
  if (status.phase === 'idle' || status.phase === 'launching') lastSeenIndex = null;

  // Share of the current search done: pages finished plus the part of this page already checked.
  const pageShare = status.page
    ? Math.min(1, (status.page - 1 + (status.jobsOnPage ? (status.jobOnPage || 0) / status.jobsOnPage : 0)) / maxPages)
    : 0;
  let percent = 0;
  if (status.phase === 'finished' && !stopped) percent = 100;
  else if (index !== null && total) percent = Math.floor(((index + pageShare) / total) * 100);
  else if (stopped || status.phase === 'stopping') percent = lastSeenPercent;
  if (status.phase === 'idle') percent = 0;
  lastSeenPercent = percent;

  const card = $('runCard');
  card.dataset.phase = status.phase;
  card.dataset.stopped = String(stopped);
  $('ringValue').style.strokeDasharray = `${percent} 100`;
  $('ringValue').classList.toggle('is-empty', percent === 0);
  tickTo($('ringPercent'), percent);
  $('ringLabel').textContent = status.phase === 'finished' && stopped ? 'stopped' : RING_LABELS[status.phase] || '';

  const reached = index ?? lastSeenIndex;
  // A finished run has no current search any more: say how far it got instead of "0 of 3".
  if (index === null && total && status.phase === 'finished' && !stopped) $('queryNum').textContent = `${total} of ${total}`;
  else if (index === null && reached !== null && stopped) $('queryNum').textContent = `${reached + 1} of ${total}`;
  syncTrack($('queryTrack'), total, i => {
    const title = queries[i] ? `${queries[i].id}: ${queries[i].text}` : `Search ${i + 1}`;
    if (status.phase === 'finished' && !stopped) return { state: 'done', fill: 1, title };
    if (reached === null || i > reached) return { state: 'todo', title };
    if (i < reached) return { state: 'done', fill: 1, title };
    if (index === null || status.phase === 'paused') return { state: 'stopped', fill: pageShare, title };
    return { state: 'current', fill: pageShare, title };
  });

  const page = index === null ? null : status.page;
  const jobShare = status.jobsOnPage ? (status.jobOnPage || 0) / status.jobsOnPage : 0;
  syncTrack($('pageTrack'), maxPages, i => {
    if (!page || i + 1 > page) return { state: 'todo', title: `Page ${i + 1}` };
    if (i + 1 < page) return { state: 'done', fill: 1, title: `Page ${i + 1}` };
    return { state: status.phase === 'paused' ? 'stopped' : 'current', fill: jobShare, title: `Page ${i + 1}` };
  });
  $('page').textContent = page ? `${page} of ${maxPages}` : '–';
  $('jobOnPage').textContent = status.jobOnPage ? `${status.jobOnPage} / ${status.jobsOnPage}` : '–';
}

// Mouse-aware light on the launch buttons (a soft spot follows the pointer).
for (const btn of document.querySelectorAll('.btn--launch')) {
  btn.addEventListener('pointermove', e => {
    const box = btn.getBoundingClientRect();
    btn.style.setProperty('--mx', `${e.clientX - box.left}px`);
    btn.style.setProperty('--my', `${e.clientY - box.top}px`);
  });
}

function renderStatus(status) {
  const phase = PHASES[status.phase] || { label: status.phase, tone: 'neutral' };
  const pill = $('phasePill');
  pill.textContent = phase.label;
  pill.dataset.tone = phase.tone;
  pill.dataset.live = phase.live ? 'true' : 'false';
  showAlert(status.message, phase.tone);
  $('alert').classList.toggle('is-live', Boolean(phase.live));

  renderControls(status.phase);
  renderSteps(status.phase);

  // Progress through the searches
  const total = status.totalQueries || 0;
  const index = status.currentQueryIndex;
  const progress = $('queryProgress');
  progress.max = Math.max(total, 1);
  progress.value = status.phase === 'finished' ? progress.max : index === null ? 0 : index;
  $('queryNum').textContent = index === null ? (total ? `0 of ${total}` : '–') : `${index + 1} of ${total}`;
  $('datePostedNow').textContent = status.datePosted || '–';
  const runYears = status.experienceYears ?? settingsInfo?.settings.experienceYears ?? 2;
  for (const el of document.querySelectorAll('[data-years]')) el.textContent = runYears;
  $('currentQuery').textContent = status.currentQuery || 'No search running.';

  renderConsole(status);
  tickTo($('checked'), status.jobsChecked);
  tickTo($('matches'), status.uniqueMatches, true);
  tickTo($('unchecked'), status.uncheckedCount);
  // Border beam on Matches and the dots beside "Search" only while LinkedIn is being searched.
  const searching = status.phase === 'running';
  $('stats').classList.toggle('is-live', searching);
  $('searchingDots').hidden = !searching;

  if (status.startedAt) {
    const end = status.finishedAt ? Date.parse(status.finishedAt) : Date.now();
    const took = formatDuration(end - Date.parse(status.startedAt));
    $('elapsed').textContent = status.finishedAt ? `Took ${took}` : `Running for ${took}`;
  } else {
    $('elapsed').textContent = '';
  }
  $('reportDir').textContent = status.reportDir
    ? `Report saved: ${status.reportDir}${status.reportExcel ? `\\${status.reportExcel}` : ''}`
    : ACTIVE_PHASES.includes(status.phase)
      ? 'Matches appear here as soon as they are found.'
      : 'Results appear here while the search runs.';
  // Buttons for this run's report, once it is saved.
  $('reportLinks').hidden = !status.reportFolder;
  if (status.reportFolder) {
    $('openExcel').hidden = !status.reportExcel;
    $('viewReports').href = `/reports#${encodeURIComponent(status.reportFolder)}`;
  }

  const log = $('log');
  const atBottom = log.scrollTop + log.clientHeight >= log.scrollHeight - 5;
  log.textContent = status.log.join('\n');
  if (atBottom) log.scrollTop = log.scrollHeight;

  document.title = `${status.uniqueMatches ? `(${status.uniqueMatches}) ` : ''}${phase.label} — LinkedIn Job Finder`;

  const editable = EDITABLE_PHASES.includes(status.phase);
  if (settingsInfo && editable === settingsLocked) lockSettings(!editable);
}

// ---------- results ----------

function matchesFilter(text) {
  return !lastFilter || text.toLowerCase().includes(lastFilter);
}

/** True when the item is from the company picked in "All companies" (or none is picked). */
function matchesCompany(item) {
  return !companyFilter || item.company === companyFilter;
}

/**
 * Fills the company list from the current matches and unclear jobs: favorites first, then A–Z,
 * each with its count. Keeps the picked company, even while it has no jobs yet.
 */
function renderCompanyOptions(results) {
  const counts = new Map();
  const favorite = new Map();
  for (const item of [...results.matches, ...results.unclear]) {
    counts.set(item.company, (counts.get(item.company) || 0) + 1);
    if (item.favorite) favorite.set(item.company, true);
  }
  if (companyFilter && !counts.has(companyFilter)) counts.set(companyFilter, 0);
  const names = [...counts.keys()].sort(
    (a, b) => Number(Boolean(favorite.get(b))) - Number(Boolean(favorite.get(a))) || a.localeCompare(b),
  );
  const total = results.matches.length + results.unclear.length;
  const select = $('companyFilter');
  select.innerHTML =
    `<option value="">All companies (${names.length})</option>` +
    names
      .map(n => `<option value="${escapeHtml(n)}">${favorite.get(n) ? '★ ' : ''}${escapeHtml(n)} (${counts.get(n)})</option>`)
      .join('');
  select.value = companyFilter;
  select.disabled = total === 0 && !companyFilter;
  select.classList.toggle('is-active', Boolean(companyFilter));
}

function emptyRow(cols, title, text) {
  return `<tr><td colspan="${cols}"><div class="empty"><span class="empty__title">${escapeHtml(title)}</span>${escapeHtml(text)}</div></td></tr>`;
}

function filterLabel() {
  return [companyFilter, lastFilter && `“${lastFilter}”`].filter(Boolean).join(' + ');
}

function emptyText(kind, phase) {
  if (lastFilter || companyFilter) return [`Nothing matches ${filterLabel()}.`, 'Choose “All companies” or clear the filter box to see everything.'];
  const active = ACTIVE_PHASES.includes(phase);
  if (kind === 'matches') {
    if (phase === 'finished' || phase === 'error') return ['No matching jobs this time.', 'Try Past week in Search settings, or other queries.'];
    if (active) return ['No matches yet.', 'They appear here as soon as they are found.'];
    return ['No results yet.', 'Start a search to see matching jobs here.'];
  }
  if (kind === 'unchecked') return ['Nothing unchecked.', 'Every page and job loaded fine.'];
  return ['Nothing here.', ''];
}

/** Star badge for a favorite company; the text says it too, so color is not the only signal. */
function favoriteBadge(name) {
  return name ? ` <span class="badge badge--favorite" title="One of your favorite companies (${escapeHtml(name)})">★ Favorite</span>` : '';
}

/** Coloured monogram for a company: the same name always gets the same colour. */
function companyCell(m) {
  const name = m.company || '?';
  const hue = [...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
  return `<span class="company"><span class="company__mark" style="--hue:${hue}" aria-hidden="true">${escapeHtml(name.trim().charAt(0).toUpperCase())}</span><span>${escapeHtml(m.company)}${favoriteBadge(m.favorite)}</span></span>`;
}

/** Date posted cell; links the careers page when the original date came from there. */
function postedHtml(m) {
  const text = escapeHtml(m.posted || 'Unknown');
  return m.postedUrl ? `${text} ${externalLink(m.postedUrl, '↗', 'Careers page with the original date')}` : text;
}

function renderResults(results, phase) {
  // Matches
  renderCompanyOptions(results);
  const matches = results.matches.filter(m =>
    matchesCompany(m) &&
    matchesFilter(`${m.title} ${m.company} ${m.location} ${m.posted} ${m.experience} ${m.queries.join(' ')} ${m.favorite ? 'favorite' : ''}`),
  );
  const firstRender = seenMatchLinks === null;
  if (firstRender) seenMatchLinks = new Set();
  $('matchRows').innerHTML = matches.length
    ? matches
        .map(m => {
          const isNew = !firstRender && !seenMatchLinks.has(m.link);
          const long = m.experience.length > 180;
          const source = m.careersUrl
            ? `<span class="badge badge--source">From ${externalLink(m.careersUrl, 'careers page')}</span> `
            : '';
          const rowClass = [isNew ? 'is-new' : '', m.favorite ? 'is-favorite' : ''].filter(Boolean).join(' ');
          return `<tr${rowClass ? ` class="${rowClass}"` : ''}>
            <td class="cell-title">${escapeHtml(m.title)}</td>
            <td>${companyCell(m)}</td>
            <td class="cell-muted">${escapeHtml(m.location)}</td>
            <td class="cell-posted">${postedHtml(m)}</td>
            <td>${externalLink(m.link, 'Open job ↗', `Open ${m.title} at ${m.company} on LinkedIn`)}</td>
            <td>${queryBadges(m.queries, m.foundOn)}</td>
            <td class="cell-evidence">${source}<div class="clamp">${escapeHtml(m.experience)}</div>${
              long ? '<button class="link-btn" type="button" data-toggle-clamp aria-expanded="false">Show more</button>' : ''
            }</td>
          </tr>`;
        })
        .join('')
    : emptyRow(7, ...emptyText('matches', phase));
  results.matches.forEach(m => seenMatchLinks.add(m.link));

  // Unclear
  const unclear = results.unclear.filter(u => matchesCompany(u) && matchesFilter(`${u.title} ${u.company} ${u.reason} ${u.posted}`));
  $('unclearList').innerHTML = unclear.length
    ? unclear
        .map(
          u => `<li${u.favorite ? ' class="is-favorite"' : ''}>
            <strong>${externalLink(u.link, `${u.title} — ${u.company}`)}</strong>${favoriteBadge(u.favorite)} ${queryBadges(u.queries, u.foundOn)}
            <div class="item-list__meta">Date posted: ${escapeHtml(u.posted)} · ${escapeHtml(u.reason)}${
              u.careersUrl ? ` · ${externalLink(u.careersUrl, 'Careers page ↗')}` : ''
            }</div>
          </li>`,
        )
        .join('')
    : `<li class="empty"><span class="empty__title">${escapeHtml(lastFilter || companyFilter ? `Nothing matches ${filterLabel()}.` : 'No unclear jobs.')}</span></li>`;

  // Unchecked
  const unchecked = results.unchecked.filter(u => matchesFilter(`${u.query} ${u.title || ''} ${u.reason}`));
  $('uncheckedRows').innerHTML = unchecked.length
    ? unchecked
        .map(u => {
          const what =
            u.kind === 'job'
              ? `Job: ${externalLink(u.url, u.title || u.url)}`
              : u.kind === 'careers-page'
                ? `Careers page: ${externalLink(u.url, u.title || u.url)}`
                : u.kind === 'page'
                  ? `Page ${escapeHtml(u.page)}`
                  : 'Whole search';
          return `<tr><td>${escapeHtml(u.query)}</td><td>${what}</td><td class="cell-muted">${escapeHtml(u.reason)}</td></tr>`;
        })
        .join('')
    : emptyRow(3, ...emptyText('unchecked', phase));

  $('matchCount').textContent = results.matches.length;
  $('unclearCount').textContent = results.unclear.length;
  $('uncheckedCount').textContent = results.unchecked.length;

  const csv = $('downloadCsv');
  const noMatches = results.matches.length === 0;
  csv.setAttribute('aria-disabled', String(noMatches));
  csv.style.pointerEvents = noMatches ? 'none' : '';
  csv.style.opacity = noMatches ? '0.45' : '';
  csv.tabIndex = noMatches ? -1 : 0;
}

function renderQueries(queries) {
  $('queryList').innerHTML = queries.length
    ? queries.map(q => `<li><span class="badge">${escapeHtml(q.id)}</span> <code>${escapeHtml(q.text)}</code></li>`).join('')
    : '<li class="empty"><span class="empty__title">No run yet.</span>The saved Search settings are used when a run starts.</li>';
}

function render(data) {
  lastData = data;
  renderStatus(data.status);
  // Tables are rebuilt only when results, the filter or the phase change.
  const key = JSON.stringify([data.results, data.status.phase, lastFilter, companyFilter]);
  if (key !== lastResultsKey) {
    lastResultsKey = key;
    renderResults(data.results, data.status.phase);
    renderQueries(data.queries);
  }
}

async function refresh() {
  try {
    const res = await fetch('/api/status', { cache: 'no-store' });
    render(await res.json());
  } catch {
    showAlert('Could not reach the tool. Is "npm start" still running?', 'danger');
    $('phasePill').textContent = 'Not connected';
    $('phasePill').dataset.tone = 'danger';
  }
}

// "Show more" for long experience text
$('matchRows').addEventListener('click', e => {
  const btn = e.target.closest('[data-toggle-clamp]');
  if (!btn) return;
  const clamp = btn.previousElementSibling;
  const open = clamp.classList.toggle('is-open');
  btn.textContent = open ? 'Show less' : 'Show more';
  btn.setAttribute('aria-expanded', String(open));
});

$('companyFilter').addEventListener('change', e => {
  companyFilter = e.target.value;
  if (lastData) render(lastData);
});

$('filter').addEventListener('input', e => {
  lastFilter = e.target.value.trim().toLowerCase();
  if (lastData) render(lastData);
});

// ---------- tabs (arrow keys move between tabs) ----------
const tabs = [...document.querySelectorAll('[role="tab"]')];

function selectTab(tab, focus) {
  tabs.forEach(t => {
    const selected = t === tab;
    t.setAttribute('aria-selected', String(selected));
    t.tabIndex = selected ? 0 : -1;
    $(t.getAttribute('aria-controls')).hidden = !selected;
  });
  if (focus) tab.focus();
}

tabs.forEach((tab, i) => {
  tab.addEventListener('click', () => selectTab(tab, false));
  tab.addEventListener('keydown', e => {
    const moves = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 };
    if (!(e.key in moves)) return;
    e.preventDefault();
    selectTab(tabs[(moves[e.key] + tabs.length) % tabs.length], true);
  });
});

// ---------- search settings (queries and Date posted) ----------
let settingsInfo = null; // { settings, defaults, dateOptions, limits, editable }
let settingsDirty = false;
let settingsLocked = false;

function settingsMessage(text, tone) {
  const el = $('settingsMessage');
  el.textContent = text;
  if (tone) el.dataset.tone = tone;
  else delete el.dataset.tone;
}

function queryRows() {
  return [...$('queryEditor').querySelectorAll('.query-item')];
}

function isQueryOn(row) {
  return row.querySelector('[data-toggle]').getAttribute('aria-checked') === 'true';
}

function updateQueryRows() {
  const rows = queryRows();
  const maxLength = settingsInfo ? settingsInfo.limits.maxQueryLength : 2000;
  rows.forEach((row, i) => {
    const id = `Q${i + 1}`;
    const on = isQueryOn(row);
    const box = row.querySelector('textarea');
    row.classList.toggle('is-off', !on);
    row.querySelector('.query-item__id').textContent = id;
    box.setAttribute('aria-label', `Search query ${id}`);
    row.querySelector('.query-item__meta').textContent =
      `${on ? '' : 'Off — skipped when a run starts · '}${box.value.trim().length} / ${maxLength} characters`;
    const toggle = row.querySelector('[data-toggle]');
    toggle.querySelector('.switch__text').textContent = on ? 'On' : 'Off';
    toggle.setAttribute('aria-label', `Run query ${id}`);
    toggle.title = on ? `${id} runs. Click to turn it off (it stays in the list).` : `${id} is skipped. Click to turn it on.`;
    toggle.disabled = settingsLocked;
    const remove = row.querySelector('[data-remove]');
    remove.disabled = settingsLocked || rows.length === 1;
    remove.setAttribute('aria-label', `Remove query ${id}`);
  });
  const max = settingsInfo ? settingsInfo.limits.maxQueries : 20;
  $('addQuery').disabled = settingsLocked || rows.length >= max;
  const onCount = rows.filter(isQueryOn).length;
  const summary = $('queriesOn');
  summary.textContent = onCount === 0 ? 'All off — turn on at least one' : `${onCount} of ${rows.length} on`;
  summary.dataset.tone = onCount === 0 ? 'danger' : '';
}

function addQueryRow(query, focus) {
  const row = document.createElement('li');
  row.className = 'query-item';
  row.innerHTML =
    '<span class="query-item__id"></span>' +
    '<textarea class="textarea" rows="2" spellcheck="false"></textarea>' +
    '<span class="query-item__actions">' +
    '<button class="switch" type="button" role="switch" data-toggle><span class="switch__track" aria-hidden="true"></span><span class="switch__text"></span></button>' +
    '<button class="btn btn--ghost btn--sm" type="button" data-remove>Remove</button>' +
    '</span>' +
    '<span class="query-item__meta"></span>';
  const box = row.querySelector('textarea');
  box.value = query.text;
  const toggle = row.querySelector('[data-toggle]');
  toggle.setAttribute('aria-checked', String(query.enabled !== false));
  toggle.addEventListener('click', () => {
    toggle.setAttribute('aria-checked', String(!isQueryOn(row)));
    updateQueryRows();
    markSettingsDirty();
  });
  if (settingsInfo) box.maxLength = settingsInfo.limits.maxQueryLength;
  box.disabled = settingsLocked;
  box.addEventListener('input', () => {
    updateQueryRows();
    markSettingsDirty();
  });
  row.querySelector('[data-remove]').addEventListener('click', () => {
    const next = row.nextElementSibling || row.previousElementSibling;
    row.remove();
    updateQueryRows();
    markSettingsDirty();
    next?.querySelector('textarea')?.focus();
  });
  $('queryEditor').append(row);
  updateQueryRows();
  if (focus) box.focus();
}

function fillSettingsForm(settings) {
  $('datePosted').value = settings.datePosted;
  $('maxPages').value = settings.maxPagesPerQuery ?? 5;
  $('experienceYears').value = settings.experienceYears ?? 2;
  $('yearsNow').textContent = settings.experienceYears ?? 2;
  document.querySelectorAll('.years-now').forEach(el => (el.textContent = settings.experienceYears ?? 2));
  $('queryEditor').innerHTML = '';
  settings.queries.forEach(q => addQueryRow(typeof q === 'string' ? { text: q, enabled: true } : q, false));
  settingsDirty = false;
}

function readSettingsForm() {
  return {
    queries: queryRows().map(row => ({ text: row.querySelector('textarea').value, enabled: isQueryOn(row) })),
    datePosted: $('datePosted').value,
    maxPagesPerQuery: Number($('maxPages').value),
    // Sent as typed, so the server can refuse a blank box instead of reading it as 0.
    experienceYears: $('experienceYears').value,
  };
}

function markSettingsDirty() {
  settingsDirty = true;
  settingsMessage('Unsaved changes — click “Save settings” (starting a run also saves them).', 'warning');
  if (lastData) renderSteps(lastData.status.phase);
}

function lockSettings(locked) {
  settingsLocked = locked;
  for (const el of $('settingsPanel').querySelectorAll('textarea, select, input, button')) el.disabled = locked;
  updateQueryRows();
  if (locked) settingsMessage('Locked while a search is running.', '');
  else if (!settingsDirty) settingsMessage('', '');
}

async function loadSettingsForm() {
  try {
    const res = await fetch('/api/settings', { cache: 'no-store' });
    settingsInfo = await res.json();
    $('maxPages').max = settingsInfo.limits.maxPages;
    if (settingsInfo.limits.maxYears) $('experienceYears').max = settingsInfo.limits.maxYears;
    $('datePosted').innerHTML = settingsInfo.dateOptions
      .map(o => `<option value="${escapeHtml(o.value)}">${escapeHtml(o.label)}</option>`)
      .join('');
    fillSettingsForm(settingsInfo.settings);
    lockSettings(!settingsInfo.editable);
  } catch {
    settingsMessage('Could not load the search settings.', 'danger');
  }
}

/** Saves the form (or restores defaults). Returns true when saved. */
async function saveSettingsForm(reset, button) {
  if (button) button.setAttribute('aria-busy', 'true');
  try {
    const res = await fetch(reset ? '/api/settings/reset' : '/api/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: reset ? '{}' : JSON.stringify(readSettingsForm()),
    });
    const body = await res.json();
    if (!res.ok) {
      settingsMessage(body.message || 'Could not save the settings.', 'danger');
      return false;
    }
    settingsInfo = body;
    fillSettingsForm(body.settings);
    lockSettings(!body.editable);
    const label = body.dateOptions.find(o => o.value === body.settings.datePosted)?.label ?? '';
    const total = body.settings.queries.length;
    const onCount = body.settings.queries.filter(q => q.enabled).length;
    settingsMessage(
      `${reset ? 'Defaults restored' : 'Saved'}: ${onCount} of ${total} search ${total === 1 ? 'query' : 'queries'} on, Date posted: ${label}, up to ${body.settings.maxPagesPerQuery} pages per search, your experience: ${body.settings.experienceYears} years.`,
      'success',
    );
    if (lastData) renderSteps(lastData.status.phase);
    return true;
  } catch {
    settingsMessage('Could not reach the tool. Is "npm start" still running?', 'danger');
    return false;
  } finally {
    if (button) button.removeAttribute('aria-busy');
  }
}

$('datePosted').addEventListener('change', markSettingsDirty);
$('maxPages').addEventListener('input', markSettingsDirty);
$('experienceYears').addEventListener('input', markSettingsDirty);
$('addQuery').addEventListener('click', () => {
  addQueryRow({ text: '', enabled: true }, true);
  markSettingsDirty();
});
$('saveSettings').addEventListener('click', e => saveSettingsForm(false, e.currentTarget));
$('resetSettings').addEventListener('click', e => saveSettingsForm(true, e.currentTarget));
// Ctrl+S inside the settings saves them.
$('settingsPanel').addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
    e.preventDefault();
    if (!settingsLocked) saveSettingsForm(false, $('saveSettings'));
  }
});
window.addEventListener('beforeunload', e => {
  if (settingsDirty) e.preventDefault();
});

// ---------- buttons ----------
$('start').addEventListener('click', async e => {
  const button = e.currentTarget;
  button.disabled = true;
  if (settingsDirty && !(await saveSettingsForm(false))) {
    refresh();
    return;
  }
  seenMatchLinks = null;
  post('/api/start', button);
});
$('confirm').addEventListener('click', async e => {
  const button = e.currentTarget;
  if (settingsDirty && !(await saveSettingsForm(false))) return;
  post('/api/confirm-login', button);
});
$('resume').addEventListener('click', e => post('/api/resume', e.currentTarget));

/** Opens this run's Excel report (or its folder) on this computer. */
async function openReport(button, withFile) {
  const status = lastData?.status;
  if (!status?.reportFolder) return;
  button.setAttribute('aria-busy', 'true');
  const out = $('reportLinkMessage');
  try {
    const res = await fetch('/api/reports/open', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ folder: status.reportFolder, file: withFile ? status.reportExcel : undefined }),
    });
    const body = await res.json().catch(() => ({}));
    out.textContent = body.message || '';
    out.dataset.tone = res.ok ? 'success' : 'danger';
  } catch {
    out.textContent = 'Could not reach the tool.';
    out.dataset.tone = 'danger';
  } finally {
    button.removeAttribute('aria-busy');
  }
}
$('openExcel').addEventListener('click', e => openReport(e.currentTarget, true));
$('openFolder').addEventListener('click', e => openReport(e.currentTarget, false));
$('stop').addEventListener('click', e => post('/api/stop', e.currentTarget));

loadSettingsForm();
refresh();
setInterval(refresh, 1000);
````

### `public/fx.js`

````js
// Visual effects shared by the Search and Reports pages (god-design). Decoration only: the tool works without it.
// - Mouse spotlight on cards: Magic UI magic-card (MIT) and React Bits SpotlightCard (MIT + Commons Clause), rebuilt
//   as two CSS variables (--mx, --my) set on whichever card is under the pointer.
// - Particle field behind the hero: Magic UI particles by magicuidesign (MIT), rebuilt on a plain canvas.
(() => {
  const still = window.matchMedia('(prefers-reduced-motion: reduce)');

  document.addEventListener(
    'pointermove',
    e => {
      const card = e.target.closest?.('.card, .step, .hero');
      if (!card) return;
      const box = card.getBoundingClientRect();
      card.style.setProperty('--mx', `${e.clientX - box.left}px`);
      card.style.setProperty('--my', `${e.clientY - box.top}px`);
    },
    { passive: true },
  );

  const canvas = document.getElementById('heroParticles');
  const ctx = canvas?.getContext('2d');
  if (!ctx) return;
  const mouse = { x: -999, y: -999 };
  let dots = [];
  let width = 0;
  let height = 0;
  let frame = 0;
  let visible = true;

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    const count = Math.min(90, Math.round(width / 14));
    dots = Array.from({ length: count }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      vx: (Math.random() - 0.5) * 0.22,
      vy: (Math.random() - 0.5) * 0.22,
      r: Math.random() * 1.4 + 0.4,
    }));
    draw();
  }

  function draw() {
    ctx.clearRect(0, 0, width, height);
    for (const d of dots) {
      // Dots near the pointer link to it.
      const near = 1 - Math.hypot(d.x - mouse.x, d.y - mouse.y) / 130;
      if (near > 0) {
        ctx.strokeStyle = `rgba(168, 255, 83, ${near * 0.45})`;
        ctx.beginPath();
        ctx.moveTo(d.x, d.y);
        ctx.lineTo(mouse.x, mouse.y);
        ctx.stroke();
      }
      ctx.fillStyle = `rgba(200, 255, 170, ${near > 0 ? 0.9 : 0.35})`;
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function tick() {
    for (const d of dots) {
      d.x = (d.x + d.vx + width) % width;
      d.y = (d.y + d.vy + height) % height;
    }
    draw();
    frame = requestAnimationFrame(tick);
  }

  // Runs only while the hero is on screen, the tab is in front and motion is allowed.
  function sync() {
    cancelAnimationFrame(frame);
    if (visible && !document.hidden && !still.matches) frame = requestAnimationFrame(tick);
  }

  const hero = canvas.parentElement;
  hero.addEventListener('pointermove', e => {
    const box = canvas.getBoundingClientRect();
    mouse.x = e.clientX - box.left;
    mouse.y = e.clientY - box.top;
  });
  hero.addEventListener('pointerleave', () => (mouse.x = mouse.y = -999));
  new ResizeObserver(resize).observe(canvas);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    sync();
  }).observe(canvas);
  document.addEventListener('visibilitychange', sync);
  still.addEventListener('change', sync);
})();
````

### `public/reports.html`

````html
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Reports — LinkedIn Job Finder</title>
  <link rel="stylesheet" href="/styles.css">
</head>
<body>
  <header class="app-header">
    <div class="app-header__inner">
      <div>
        <h1 class="app-title">LinkedIn Job Finder</h1>
        <p class="app-subtitle">Every run is saved as an Excel report named by day, date and time.</p>
      </div>
      <nav class="app-nav" aria-label="Pages">
        <a class="app-nav__link" href="/">Search</a>
        <a class="app-nav__link" href="/reports" aria-current="page">Reports</a>
      </nav>
    </div>
  </header>

  <main class="layout">
    <section class="hero hero--compact" aria-labelledby="heroTitle" data-banner hidden>
      <span class="hero__aurora" aria-hidden="true"></span>
      <canvas class="hero__particles" id="heroParticles" aria-hidden="true"></canvas>
      <div class="hero__copy">
        <p class="hero__eyebrow"><span class="hero__ping" aria-hidden="true"></span>Run history</p>
        <h2 class="hero__title" id="heroTitle">Every search, <span class="aurora-text">saved</span>.</h2>
        <p class="hero__lead">Open any past run in Excel and pick up where you left off.</p>
      </div>
    </section>

    <section class="card" aria-labelledby="reportsTitle">
      <div class="card__header">
        <div>
          <h2 class="card__title" id="reportsTitle">Reports <span class="count" id="reportCount">0</span></h2>
          <p class="card__hint">Saved in <code id="reportsDir">…</code></p>
        </div>
        <div class="toolbar">
          <label class="visually-hidden" for="reportFilter">Filter reports</label>
          <input id="reportFilter" class="input" type="search" placeholder="Filter by day or date, e.g. Monday or 08 Dec" autocomplete="off">
          <button id="openReportsFolder" class="btn btn--secondary btn--sm" type="button">Open reports folder</button>
        </div>
      </div>

      <p id="reportsMessage" class="form-message mt-0" role="status" aria-live="polite"></p>

      <div class="table-wrap">
        <table class="table">
          <thead>
            <tr>
              <th scope="col">Run</th>
              <th scope="col">Matches</th>
              <th scope="col">Results</th>
              <th scope="col">Settings</th>
              <th scope="col">Excel report</th>
              <th scope="col">Other files</th>
            </tr>
          </thead>
          <tbody id="reportRows">
            <tr><td colspan="6"><div class="empty"><span class="empty__title">Loading reports…</span></div></td></tr>
          </tbody>
        </table>
      </div>
    </section>
  </main>

  <script src="/reports.js"></script>
  <script src="/fx.js"></script>
</body>
</html>
````

### `public/reports.js`

````js
// Reports page: every saved run, newest first, with links to open or download its files.
const $ = id => document.getElementById(id);
let reports = [];
let filterText = '';

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

/** "Wednesday_09_Dec_26_8-51_AM" -> "Wednesday, 09 Dec 26 · 8:51 AM". Older folders use their start time. */
function prettyName(folder, startedAt) {
  const m = /^([A-Za-z]+)_(\d{2})_([A-Za-z]{3})_(\d{2})_(\d{1,2})-(\d{2})_(AM|PM)(?:_(\d+))?$/.exec(folder);
  if (m) return `${m[1]}, ${m[2]} ${m[3]} ${m[4]} · ${m[5]}:${m[6]} ${m[7]}${m[8] ? ` (run ${m[8]})` : ''}`;
  if (!startedAt) return folder;
  const d = new Date(startedAt);
  const part = o => d.toLocaleString('en-US', { timeZone: 'Asia/Kolkata', ...o });
  return `${part({ weekday: 'long' })}, ${part({ day: '2-digit' })} ${part({ month: 'short' })} ${part({ year: '2-digit' })} · ${part({ hour: 'numeric', minute: '2-digit', hour12: true })}`;
}

function duration(start, end) {
  if (!start || !end) return '';
  const s = Math.max(0, Math.round((Date.parse(end) - Date.parse(start)) / 1000));
  const m = Math.floor(s / 60);
  return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min ${s % 60} s`;
}

function size(bytes) {
  return bytes > 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

const fileUrl = (folder, file) => `/reports/files/${encodeURIComponent(folder)}/${encodeURIComponent(file)}`;
const LABELS = { csv: 'Matches CSV', markdown: 'Report (text)', json: 'All data (JSON)' };

function message(text, tone) {
  const el = $('reportsMessage');
  el.textContent = text;
  if (tone) el.dataset.tone = tone;
  else delete el.dataset.tone;
}

async function post(path, body, button) {
  if (button) button.setAttribute('aria-busy', 'true');
  try {
    const res = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({}));
    message(data.message || (res.ok ? 'Done.' : 'That did not work.'), res.ok ? 'success' : 'danger');
    return res.ok ? data : null;
  } catch {
    message('Could not reach the tool. Is "npm start" still running?', 'danger');
    return null;
  } finally {
    if (button) button.removeAttribute('aria-busy');
  }
}

function render() {
  const shown = reports.filter(r => !filterText || `${r.folder} ${prettyName(r.folder, r.startedAt)}`.toLowerCase().includes(filterText));
  $('reportCount').textContent = reports.length;
  if (shown.length === 0) {
    const [title, text] = filterText
      ? [`No report matches “${filterText}”.`, 'Clear the filter to see all reports.']
      : ['No reports yet.', 'A report is saved here when a search run finishes.'];
    $('reportRows').innerHTML = `<tr><td colspan="6"><div class="empty"><span class="empty__title">${escapeHtml(title)}</span>${escapeHtml(text)}</div></td></tr>`;
    return;
  }
  $('reportRows').innerHTML = shown
    .map((r, i) => {
      const c = r.counts;
      const excel = r.excelFile
        ? `<div class="btn-row">
             <button class="btn btn--primary btn--sm" type="button" data-open="${escapeHtml(r.folder)}" data-file="${escapeHtml(r.excelFile)}">Open in Excel</button>
             <a class="btn btn--ghost btn--sm" href="${fileUrl(r.folder, r.excelFile)}" download>Download</a>
           </div>
           <div class="item-list__meta"><code>${escapeHtml(r.excelFile)}</code></div>`
        : `<button class="btn btn--secondary btn--sm" type="button" data-make-excel="${escapeHtml(r.folder)}">Create Excel file</button>
           <div class="item-list__meta">Older run, saved before Excel reports.</div>`;
      const others = r.files
        .filter(f => f.kind !== 'excel' && LABELS[f.kind] && f.name !== 'summary.json')
        .map(f => `<li><a href="${fileUrl(r.folder, f.name)}" ${f.kind === 'csv' ? 'download' : 'target="_blank" rel="noopener"'}>${escapeHtml(LABELS[f.kind])}</a> <span class="cell-muted">${size(f.size)}</span></li>`)
        .join('');
      return `<tr${i === 0 && !filterText ? ' class="is-latest"' : ''}>
        <td class="cell-title">
          ${escapeHtml(prettyName(r.folder, r.startedAt))}${i === 0 && !filterText ? ' <span class="badge">Latest</span>' : ''}
          <div class="item-list__meta">${escapeHtml(duration(r.startedAt, r.finishedAt))}</div>
          <button class="link-btn" type="button" data-open="${escapeHtml(r.folder)}">Open folder</button>
        </td>
        <td>
          <span class="report-number report-number--match">${c ? c.matches : '–'}</span>
          ${c && c.favoriteMatches ? `<div><span class="badge badge--favorite">★ ${c.favoriteMatches} favorite</span></div>` : ''}
        </td>
        <td class="cell-muted">${c ? `${c.checked} checked<br>${c.unclear} unclear<br>${c.unchecked} unchecked` : '–'}</td>
        <td class="cell-muted">${escapeHtml(r.datePosted || "–")}${r.maxPagesPerQuery ? `<br>Up to ${r.maxPagesPerQuery} pages` : ""}<br>${r.experienceYears ?? 2} yrs experience</td>
        <td>${excel}</td>
        <td><ul class="file-list">${others || '<li class="cell-muted">–</li>'}</ul></td>
      </tr>`;
    })
    .join('');
}

async function load() {
  try {
    const res = await fetch('/api/reports', { cache: 'no-store' });
    const data = await res.json();
    reports = data.reports;
    $('reportsDir').textContent = data.reportsDir;
    render();
  } catch {
    message('Could not load the reports. Is "npm start" still running?', 'danger');
  }
}

$('reportRows').addEventListener('click', async e => {
  const open = e.target.closest('[data-open]');
  if (open) {
    await post('/api/reports/open', { folder: open.dataset.open, file: open.dataset.file }, open);
    return;
  }
  const make = e.target.closest('[data-make-excel]');
  if (make) {
    make.disabled = true;
    if (await post('/api/reports/excel', { folder: make.dataset.makeExcel }, make)) await load();
    make.disabled = false;
  }
});

$('openReportsFolder').addEventListener('click', e => post('/api/reports/open-root', {}, e.currentTarget));
$('reportFilter').addEventListener('input', e => {
  filterText = e.target.value.trim().toLowerCase();
  render();
});

// Link from the Search page: /reports#<folder> highlights that run.
load().then(() => {
  const wanted = decodeURIComponent(location.hash.slice(1));
  if (wanted) {
    $('reportFilter').value = wanted;
    filterText = wanted.toLowerCase();
    render();
  }
});
````

### `public/styles.css`

````css
/* =========================================================
   LinkedIn Job Finder — design system
   1. Tokens  2. Base  3. Layout  4. Components  5. Utilities
   Every color, size and space below comes from a token.
   ========================================================= */

/* ---------- 1. Tokens ---------- */
:root {
  color-scheme: light dark;

  /* Color: neutrals */
  --color-bg: #f4f5f7;
  --color-surface: #ffffff;
  --color-surface-2: #f0f2f5;
  --color-border: #dde1e6;
  --color-border-strong: #c3c9d1;
  --color-text: #1a1d21;
  --color-text-muted: #5a636e;
  --color-text-on-primary: #ffffff;

  /* Color: brand and states (each has a strong and a soft tone) */
  --color-primary: #0a66c2;
  --color-primary-hover: #084e96;
  --color-primary-soft: #e7f0fa;
  --color-success: #0d7a43;
  --color-success-soft: #e4f4eb;
  --color-warning: #9a5a00;
  --color-warning-soft: #fff3df;
  --color-danger: #b3261e;
  --color-danger-soft: #fcebea;
  --color-focus: #5aa9f5;

  /* Favorite companies: a warm tint that keeps body text at full contrast */
  --color-favorite: #b7791f;
  --color-favorite-soft: #fdf3e1;
  --color-favorite-text: #7a4b00;
  --gradient-favorite: linear-gradient(90deg, var(--color-favorite-soft) 0%, var(--color-surface) 85%);

  /* Code / log */
  --color-code-bg: #16191d;
  --color-code-text: #e6e8eb;

  /* Typography */
  --font-sans: "Segoe UI", system-ui, -apple-system, sans-serif;
  --font-mono: "Cascadia Mono", Consolas, monospace;
  --text-xs: 12px;
  --text-sm: 13px;
  --text-md: 14px;
  --text-lg: 16px;
  --text-xl: 20px;
  --weight-semibold: 600;
  --weight-bold: 700;
  --leading-tight: 1.25;
  --leading-normal: 1.5;

  /* Spacing (4px scale) */
  --space-1: 4px;
  --space-2: 8px;
  --space-3: 12px;
  --space-4: 16px;
  --space-5: 24px;
  --space-6: 32px;

  /* Shape and depth */
  --radius-sm: 6px;
  --radius-md: 10px;
  --radius-lg: 14px;
  --radius-pill: 999px;
  --border: 1px solid var(--color-border);
  --shadow-sm: 0 1px 2px rgb(16 24 40 / 6%);

  /* Motion */
  --motion-fast: 120ms ease-out;
  --motion-base: 200ms ease-out;

  /* Layout */
  --content-width: 1320px;
}

@media (prefers-color-scheme: dark) {
  :root {
    --color-bg: #111418;
    --color-surface: #1a1e23;
    --color-surface-2: #22272e;
    --color-border: #2f363e;
    --color-border-strong: #444c56;
    --color-text: #e8eaed;
    --color-text-muted: #a0a8b3;
    --color-primary: #4b9ae8;
    --color-primary-hover: #6eb0f0;
    --color-primary-soft: #1b2b3d;
    --color-text-on-primary: #0b1520;
    --color-success: #4cc283;
    --color-success-soft: #15291e;
    --color-warning: #f0b453;
    --color-warning-soft: #30250f;
    --color-danger: #f28b82;
    --color-danger-soft: #36191a;
    --color-code-bg: #0b0d10;
    --color-favorite: #e0a84a;
    --color-favorite-soft: #33270f;
    --color-favorite-text: #f2c97d;
    --shadow-sm: none;
  }
}

/* ---------- 2. Base ---------- */
*,
*::before,
*::after {
  box-sizing: border-box;
}

body {
  margin: 0;
  font-family: var(--font-sans);
  font-size: var(--text-md);
  line-height: var(--leading-normal);
  color: var(--color-text);
  background: var(--color-bg);
}

h1,
h2,
h3 {
  margin: 0;
  line-height: var(--leading-tight);
}

a {
  color: var(--color-primary);
}

a:hover {
  color: var(--color-primary-hover);
}

code {
  font-family: var(--font-mono);
  font-size: var(--text-sm);
  overflow-wrap: anywhere;
}

:focus-visible {
  outline: 3px solid var(--color-focus);
  outline-offset: 2px;
}

[hidden] {
  display: none !important;
}

@media (prefers-reduced-motion: reduce) {
  *,
  *::before,
  *::after {
    animation: none !important;
    transition: none !important;
  }
}

/* ---------- 3. Layout ---------- */
.app-header {
  background: var(--color-surface);
  border-bottom: var(--border);
}

.app-header__inner,
.layout {
  max-width: var(--content-width);
  margin: 0 auto;
  padding-inline: var(--space-5);
}

.app-header__inner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-4);
  padding-block: var(--space-4);
}

.app-title {
  font-size: var(--text-xl);
  font-weight: var(--weight-bold);
}

.app-subtitle {
  margin: var(--space-1) 0 0;
  color: var(--color-text-muted);
  font-size: var(--text-sm);
}

.layout {
  display: grid;
  gap: var(--space-4);
  padding-block: var(--space-5) var(--space-6);
}

/* Let wide tables scroll inside their card instead of stretching the page. */
.layout > *,
.layout__columns > * {
  min-width: 0;
}

.layout__columns {
  display: grid;
  grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr);
  gap: var(--space-4);
  align-items: start;
}

@media (max-width: 980px) {
  .layout__columns {
    grid-template-columns: 1fr;
  }
}

/* ---------- 4. Components ---------- */

/* Card */
.card {
  background: var(--color-surface);
  border: var(--border);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-sm);
  padding: var(--space-5);
}

.card__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
  margin-bottom: var(--space-4);
}

.card__title {
  font-size: var(--text-lg);
  font-weight: var(--weight-semibold);
}

.card__hint {
  margin: var(--space-1) 0 0;
  color: var(--color-text-muted);
  font-size: var(--text-sm);
}

/* Steps: what to do next */
.steps {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: var(--space-3);
  margin: 0;
  padding: 0;
  list-style: none;
  counter-reset: step;
}

@media (max-width: 760px) {
  .steps {
    grid-template-columns: 1fr;
  }
}

.step {
  display: flex;
  gap: var(--space-3);
  align-items: flex-start;
  padding: var(--space-3) var(--space-4);
  border: var(--border);
  border-radius: var(--radius-md);
  background: var(--color-surface);
  color: var(--color-text-muted);
  counter-increment: step;
  transition: border-color var(--motion-base), background var(--motion-base);
}

.step::before {
  content: counter(step);
  flex: none;
  display: grid;
  place-items: center;
  width: 26px;
  height: 26px;
  border-radius: var(--radius-pill);
  background: var(--color-surface-2);
  color: var(--color-text-muted);
  font-weight: var(--weight-bold);
  font-size: var(--text-sm);
}

.step__title {
  display: block;
  color: var(--color-text);
  font-weight: var(--weight-semibold);
}

.step__text {
  font-size: var(--text-sm);
}

.step[data-state="current"] {
  border-color: var(--color-primary);
  background: var(--color-primary-soft);
}

.step[data-state="current"]::before {
  background: var(--color-primary);
  color: var(--color-text-on-primary);
}

.step[data-state="done"]::before {
  content: "✓";
  background: var(--color-success-soft);
  color: var(--color-success);
}

/* Button */
.btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-2);
  min-height: 40px;
  padding: var(--space-2) var(--space-4);
  border: 1px solid transparent;
  border-radius: var(--radius-pill);
  font: inherit;
  font-weight: var(--weight-semibold);
  cursor: pointer;
  text-decoration: none;
  transition: background var(--motion-fast), border-color var(--motion-fast), color var(--motion-fast);
}

.btn--primary {
  background: var(--color-primary);
  color: var(--color-text-on-primary);
}

.btn--primary:hover:not(:disabled) {
  background: var(--color-primary-hover);
  color: var(--color-text-on-primary);
}

.btn--secondary {
  background: var(--color-surface);
  border-color: var(--color-primary);
  color: var(--color-primary);
}

.btn--secondary:hover:not(:disabled) {
  background: var(--color-primary-soft);
}

.btn--ghost {
  background: transparent;
  color: var(--color-text-muted);
}

.btn--ghost:hover:not(:disabled) {
  background: var(--color-surface-2);
  color: var(--color-text);
}

.btn--danger {
  background: var(--color-surface);
  border-color: var(--color-danger);
  color: var(--color-danger);
}

.btn--danger:hover:not(:disabled) {
  background: var(--color-danger-soft);
}

.btn--sm {
  min-height: 32px;
  padding: var(--space-1) var(--space-3);
  font-size: var(--text-sm);
}

.btn--lg {
  min-height: 46px;
  padding-inline: var(--space-5);
  font-size: var(--text-lg);
}

.btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.btn[aria-busy="true"]::after {
  content: "";
  width: 14px;
  height: 14px;
  border: 2px solid currentcolor;
  border-right-color: transparent;
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

.btn-row {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  align-items: center;
}

/* Status pill (header) */
.status-pill {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-1) var(--space-3);
  border-radius: var(--radius-pill);
  background: var(--color-surface-2);
  color: var(--color-text-muted);
  font-size: var(--text-sm);
  font-weight: var(--weight-semibold);
  white-space: nowrap;
}

.status-pill::before {
  content: "";
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: currentcolor;
}

.status-pill[data-tone="info"] {
  background: var(--color-primary-soft);
  color: var(--color-primary);
}

.status-pill[data-tone="success"] {
  background: var(--color-success-soft);
  color: var(--color-success);
}

.status-pill[data-tone="warning"] {
  background: var(--color-warning-soft);
  color: var(--color-warning);
}

.status-pill[data-tone="danger"] {
  background: var(--color-danger-soft);
  color: var(--color-danger);
}

.status-pill[data-live="true"]::before {
  animation: pulse 1.4s ease-in-out infinite;
}

@keyframes pulse {
  50% {
    opacity: 0.3;
  }
}

/* Alert (run message) */
.alert {
  display: flex;
  gap: var(--space-3);
  align-items: flex-start;
  margin-bottom: var(--space-4);
  padding: var(--space-3) var(--space-4);
  border-radius: var(--radius-md);
  border-left: 4px solid var(--color-border-strong);
  background: var(--color-surface-2);
}

.alert__icon {
  flex: none;
  font-weight: var(--weight-bold);
}

.alert__text {
  margin: 0;
  overflow-wrap: anywhere;
}

.alert[data-tone="info"] {
  border-left-color: var(--color-primary);
  background: var(--color-primary-soft);
}

.alert[data-tone="success"] {
  border-left-color: var(--color-success);
  background: var(--color-success-soft);
}

.alert[data-tone="warning"] {
  border-left-color: var(--color-warning);
  background: var(--color-warning-soft);
}

.alert[data-tone="danger"] {
  border-left-color: var(--color-danger);
  background: var(--color-danger-soft);
}

/* Progress */
.progress {
  margin: var(--space-4) 0 var(--space-3);
}

.progress__label {
  display: flex;
  justify-content: space-between;
  gap: var(--space-3);
  margin-bottom: var(--space-2);
  font-size: var(--text-sm);
  color: var(--color-text-muted);
}

.progress__label strong {
  color: var(--color-text);
}

progress {
  width: 100%;
  height: 8px;
  border: none;
  border-radius: var(--radius-pill);
  background: var(--color-surface-2);
  overflow: hidden;
  appearance: none;
}

progress::-webkit-progress-bar {
  background: var(--color-surface-2);
}

progress::-webkit-progress-value {
  background: var(--color-primary);
  border-radius: var(--radius-pill);
  transition: width var(--motion-base);
}

progress::-moz-progress-bar {
  background: var(--color-primary);
}

.current-query {
  margin: 0 0 var(--space-4);
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius-sm);
  background: var(--color-surface-2);
  font-size: var(--text-sm);
  max-height: 72px;
  overflow: auto;
}

/* Stat grid */
.stats {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(110px, 1fr));
  gap: var(--space-2);
  margin: 0;
}

.stat {
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius-md);
  background: var(--color-surface-2);
}

.stat dt {
  font-size: var(--text-xs);
  color: var(--color-text-muted);
  text-transform: uppercase;
  letter-spacing: 0.04em;
}

.stat dd {
  margin: var(--space-1) 0 0;
  font-size: var(--text-xl);
  font-weight: var(--weight-semibold);
  font-variant-numeric: tabular-nums;
}

.stat--highlight {
  background: var(--color-success-soft);
}

.stat--highlight dd {
  color: var(--color-success);
}

/* Disclosure (details/summary) */
.disclosure {
  margin-top: var(--space-4);
  border-top: var(--border);
  padding-top: var(--space-3);
}

.disclosure > summary {
  cursor: pointer;
  font-weight: var(--weight-semibold);
  color: var(--color-text-muted);
}

.log {
  max-height: 280px;
  overflow: auto;
  margin: var(--space-3) 0 0;
  padding: var(--space-3);
  border-radius: var(--radius-sm);
  background: var(--color-code-bg);
  color: var(--color-code-text);
  font-family: var(--font-mono);
  font-size: var(--text-xs);
  white-space: pre-wrap;
}

/* Form fields */
.field {
  display: grid;
  gap: var(--space-1);
  margin-bottom: var(--space-4);
}

.field__label {
  font-weight: var(--weight-semibold);
  font-size: var(--text-sm);
}

.input,
.select,
.textarea {
  width: 100%;
  padding: var(--space-2) var(--space-3);
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-sm);
  background: var(--color-surface);
  color: var(--color-text);
  font: inherit;
}

.field-row {
  display: flex;
  flex-wrap: wrap;
  gap: 0 var(--space-5);
  align-items: flex-start;
}

.field__hint {
  max-width: 240px;
  font-size: var(--text-xs);
  color: var(--color-text-muted);
}

.input--narrow {
  width: 96px;
}

.select {
  width: auto;
  min-width: 200px;
}

.textarea {
  font-family: var(--font-mono);
  font-size: var(--text-sm);
  resize: vertical;
  min-height: 64px;
}

.input:disabled,
.select:disabled,
.textarea:disabled {
  background: var(--color-surface-2);
  color: var(--color-text-muted);
}

.form-message {
  min-height: 1.5em;
  margin: var(--space-3) 0 0;
  font-size: var(--text-sm);
  color: var(--color-text-muted);
}

.form-message[data-tone="success"] {
  color: var(--color-success);
  font-weight: var(--weight-semibold);
}

.form-message[data-tone="danger"] {
  color: var(--color-danger);
  font-weight: var(--weight-semibold);
}

.form-message[data-tone="warning"] {
  color: var(--color-warning);
  font-weight: var(--weight-semibold);
}

/* Query editor */
.query-list {
  display: grid;
  gap: var(--space-3);
  margin: 0 0 var(--space-4);
  padding: 0;
  list-style: none;
}

.query-item {
  display: grid;
  grid-template-columns: 40px minmax(0, 1fr) auto;
  gap: var(--space-1) var(--space-2);
  align-items: start;
}

.query-item__id {
  padding-top: var(--space-2);
  font-weight: var(--weight-bold);
  color: var(--color-primary);
}

.query-item__meta {
  grid-column: 2;
  font-size: var(--text-xs);
  color: var(--color-text-muted);
}

.query-item__actions {
  display: flex;
  align-items: center;
  gap: var(--space-1);
}

.query-list__header {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--space-3);
  margin-bottom: var(--space-2);
}

.query-list__header .form-message {
  min-height: 0;
}

/* A query that is off stays in the list, dimmed, and is skipped by the run. */
.query-item.is-off .textarea {
  opacity: 0.55;
  text-decoration: line-through;
  text-decoration-color: var(--color-border-strong);
}

.query-item.is-off .query-item__id {
  color: var(--color-text-muted);
}

/* Switch (on/off) */
.switch {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  min-height: 32px;
  padding: var(--space-1) var(--space-2);
  border: none;
  border-radius: var(--radius-pill);
  background: none;
  color: var(--color-text-muted);
  font: inherit;
  font-size: var(--text-sm);
  font-weight: var(--weight-semibold);
  cursor: pointer;
}

.switch:hover:not(:disabled) {
  background: var(--color-surface-2);
}

.switch:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.switch__track {
  position: relative;
  width: 34px;
  height: 20px;
  border-radius: var(--radius-pill);
  background: var(--color-border-strong);
  transition: background var(--motion-fast);
}

.switch__track::after {
  content: "";
  position: absolute;
  top: 2px;
  left: 2px;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: var(--color-surface);
  box-shadow: var(--shadow-sm);
  transition: transform var(--motion-fast);
}

.switch__text {
  min-width: 2em;
  text-align: left;
}

.switch[aria-checked="true"] {
  color: var(--color-success);
}

.switch[aria-checked="true"] .switch__track {
  background: var(--color-success);
}

.switch[aria-checked="true"] .switch__track::after {
  transform: translateX(14px);
}

/* Badge */
.badge {
  display: inline-block;
  padding: 1px var(--space-2);
  border-radius: var(--radius-sm);
  background: var(--color-primary-soft);
  color: var(--color-primary);
  font-size: var(--text-xs);
  font-weight: var(--weight-semibold);
  cursor: help;
}

.badge--favorite {
  margin-left: var(--space-1);
  background: var(--color-favorite-soft);
  color: var(--color-favorite-text);
  border: 1px solid var(--color-favorite);
  white-space: nowrap;
}

.legend-swatch {
  display: inline-block;
  width: 28px;
  height: 12px;
  vertical-align: middle;
  border-left: 3px solid var(--color-favorite);
  border-radius: 2px;
  background: var(--gradient-favorite);
}

.cell-posted {
  min-width: 150px;
  font-size: var(--text-sm);
}

.badge--source {
  background: var(--color-warning-soft);
  color: var(--color-warning);
  cursor: default;
}

.badge-row {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1);
}

/* Count bubble */
.count {
  display: inline-grid;
  place-items: center;
  min-width: 22px;
  height: 20px;
  margin-left: var(--space-1);
  padding: 0 var(--space-2);
  border-radius: var(--radius-pill);
  background: var(--color-surface-2);
  color: var(--color-text-muted);
  font-size: var(--text-xs);
  font-weight: var(--weight-bold);
}

/* Tabs */
.tabs {
  display: flex;
  gap: var(--space-1);
  border-bottom: var(--border);
  margin-bottom: var(--space-4);
  overflow-x: auto;
}

.tab {
  padding: var(--space-2) var(--space-3);
  border: none;
  border-bottom: 3px solid transparent;
  background: none;
  color: var(--color-text-muted);
  font: inherit;
  font-weight: var(--weight-semibold);
  cursor: pointer;
  white-space: nowrap;
}

.tab:hover {
  color: var(--color-text);
}

.tab[aria-selected="true"] {
  color: var(--color-primary);
  border-bottom-color: var(--color-primary);
}

.tab[aria-selected="true"] .count {
  background: var(--color-primary);
  color: var(--color-text-on-primary);
}

/* Toolbar above results */
.toolbar {
  display: flex;
  gap: var(--space-2);
  align-items: center;
  flex-wrap: wrap;
}

.toolbar .input {
  width: 260px;
}

/* Table */
.table-wrap {
  overflow-x: auto;
  border: var(--border);
  border-radius: var(--radius-md);
}

.table {
  width: 100%;
  border-collapse: collapse;
  font-size: var(--text-md);
}

.table th,
.table td {
  padding: var(--space-3);
  text-align: left;
  vertical-align: top;
  border-bottom: var(--border);
}

.table th {
  background: var(--color-surface-2);
  font-size: var(--text-xs);
  font-weight: var(--weight-semibold);
  text-transform: uppercase;
  letter-spacing: 0.03em;
  color: var(--color-text-muted);
}

.table tbody tr:last-child td {
  border-bottom: none;
}

.table tbody tr:hover {
  background: var(--color-surface-2);
}

/* Favorite company: soft gradient over the whole row, gold edge on the first cell. */
.table tbody tr.is-favorite {
  background: var(--gradient-favorite);
}

.table tbody tr.is-favorite:hover {
  background: linear-gradient(90deg, var(--color-favorite-soft) 0%, var(--color-surface-2) 100%);
}

.table tbody tr.is-favorite > td:first-child {
  box-shadow: inset 4px 0 0 var(--color-favorite);
}

.item-list li.is-favorite {
  background: var(--gradient-favorite);
  border-left: 4px solid var(--color-favorite);
}

.table tr.is-new {
  animation: flash 2.4s ease-out;
}

@keyframes flash {
  from {
    background: var(--color-success-soft);
  }
}

.cell-title {
  font-weight: var(--weight-semibold);
  min-width: 180px;
}

.cell-muted {
  color: var(--color-text-muted);
}

.cell-evidence {
  min-width: 280px;
  max-width: 460px;
}

.clamp {
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.clamp.is-open {
  display: block;
}

.link-btn {
  padding: 0;
  border: none;
  background: none;
  color: var(--color-primary);
  font: inherit;
  font-size: var(--text-sm);
  cursor: pointer;
}

/* Empty state */
.empty {
  padding: var(--space-6) var(--space-4);
  text-align: center;
  color: var(--color-text-muted);
}

.empty__title {
  display: block;
  margin-bottom: var(--space-1);
  color: var(--color-text);
  font-weight: var(--weight-semibold);
}

/* Plain list (unclear jobs, queries) */
.item-list {
  display: grid;
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}

.item-list li {
  padding: var(--space-3) var(--space-4);
  border: var(--border);
  border-radius: var(--radius-md);
}

.item-list__meta {
  margin-top: var(--space-1);
  font-size: var(--text-sm);
  color: var(--color-text-muted);
}

/* ---------- 5. Utilities ---------- */
.visually-hidden {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
}

.mt-0 {
  margin-top: 0 !important;
}

/* ---------- 6. Navigation and reports ---------- */
.app-header__end {
  display: flex;
  align-items: center;
  gap: var(--space-4);
  flex-wrap: wrap;
  justify-content: flex-end;
}

.app-nav {
  display: flex;
  gap: var(--space-1);
  padding: var(--space-1);
  border-radius: var(--radius-pill);
  background: var(--color-surface-2);
}

.app-nav__link {
  padding: var(--space-1) var(--space-3);
  border-radius: var(--radius-pill);
  color: var(--color-text-muted);
  font-weight: var(--weight-semibold);
  font-size: var(--text-sm);
  text-decoration: none;
}

.app-nav__link:hover {
  color: var(--color-text);
}

.app-nav__link[aria-current="page"] {
  background: var(--color-surface);
  color: var(--color-primary);
  box-shadow: var(--shadow-sm);
}

.report-links {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
  margin-top: var(--space-2);
}

.report-number {
  font-size: var(--text-xl);
  font-weight: var(--weight-bold);
  font-variant-numeric: tabular-nums;
}

.report-number--match {
  color: var(--color-success);
}

.table tr.is-latest > td:first-child {
  box-shadow: inset 4px 0 0 var(--color-primary);
}

.file-list {
  display: grid;
  gap: var(--space-1);
  margin: 0;
  padding: 0;
  list-style: none;
  font-size: var(--text-sm);
  white-space: nowrap;
}

/* Company filter beside the results filter box */
.toolbar .select--compact {
  max-width: 240px;
  padding-block: calc(var(--space-2) - 1px);
  font-size: var(--text-sm);
}

.toolbar .select--compact.is-active {
  border-color: var(--color-primary);
  color: var(--color-primary);
  font-weight: var(--weight-semibold);
}

/* ---------- 7. Motion components (god-design library, rebuilt in plain CSS) ----------
   Based on Magic UI (dot-pattern, shimmer-button, border-beam, blur-fade, number-ticker) by
   Dillion Verma / magicuidesign (MIT) and the Uiverse dots loader by adamgiebl (MIT),
   rebuilt for LinkedIn Job Finder: no React or motion library, colors from the tokens above.
   The reduced-motion rule in section 2 switches every animation here off. */

:root {
  --color-dot: rgb(10 102 194 / 16%);
  --color-shimmer: rgb(255 255 255 / 90%);
  --motion-enter: 450ms cubic-bezier(0.2, 0.7, 0.2, 1);
}

@media (prefers-color-scheme: dark) {
  :root {
    --color-dot: rgb(75 154 232 / 20%);
    --color-shimmer: rgb(255 255 255 / 75%);
  }
}

@property --sweep-angle {
  syntax: "<angle>";
  inherits: false;
  initial-value: 0deg;
}

@keyframes sweep {
  to {
    --sweep-angle: 360deg;
  }
}

/* Dot pattern (Magic UI dot-pattern): soft dots in the header, fading out to the left. */
.app-header {
  position: relative;
  isolation: isolate;
}

.app-header::before {
  content: "";
  position: absolute;
  inset: 0;
  z-index: -1;
  background-image: radial-gradient(var(--color-dot) 1px, transparent 1.4px);
  background-size: 16px 16px;
  background-position: 1px 1px;
  mask-image: radial-gradient(ellipse 60% 140% at 100% 0%, #000 20%, transparent 75%);
  pointer-events: none;
}

/* Shimmer button (Magic UI shimmer-button): a light runs round the edge of the main action. */
.btn--shimmer {
  position: relative;
  isolation: isolate;
  overflow: hidden;
  box-shadow: inset 0 -8px 10px rgb(255 255 255 / 12%);
  transition: box-shadow var(--motion-base), transform var(--motion-fast);
}

.btn--shimmer::before,
.btn--shimmer::after {
  content: "";
  position: absolute;
  border-radius: inherit;
  pointer-events: none;
}

/* The light: a narrow slice of a turning cone, seen only at the 2px rim. */
.btn--shimmer::before {
  inset: 0;
  z-index: -2;
  background: conic-gradient(from var(--sweep-angle), transparent 0 72%, var(--color-shimmer) 86%, transparent 96%);
  filter: blur(1px);
  animation: sweep 3.5s linear infinite;
}

/* The button face, covering the cone except at the rim. */
.btn--shimmer::after {
  inset: 2px;
  z-index: -1;
  background: var(--color-primary);
  transition: background var(--motion-fast);
}

.btn--shimmer:hover:not(:disabled) {
  box-shadow: inset 0 -6px 10px rgb(255 255 255 / 25%);
}

.btn--shimmer:hover:not(:disabled)::after {
  background: var(--color-primary-hover);
}

.btn--shimmer:active:not(:disabled) {
  transform: translateY(1px);
  box-shadow: inset 0 -10px 10px rgb(255 255 255 / 25%);
}

.btn--shimmer:disabled::before {
  animation: none;
  opacity: 0;
}

/* Border beam (Magic UI border-beam): a light travels round the Matches box while searching. */
.stat {
  position: relative;
}

.stats.is-live .stat--highlight::after {
  content: "";
  position: absolute;
  inset: 0;
  padding: 1.5px;
  border-radius: inherit;
  background: conic-gradient(
    from var(--sweep-angle),
    transparent 0 68%,
    var(--color-success) 84%,
    var(--color-primary) 94%,
    transparent 100%
  );
  mask:
    linear-gradient(#000 0 0) content-box,
    linear-gradient(#000 0 0);
  mask-composite: exclude;
  animation: sweep 4s linear infinite;
  pointer-events: none;
}

/* Number ticker (Magic UI number-ticker): app.js counts the number up; the box pops once. */
.stat dd.is-bumped {
  animation: bump 500ms var(--motion-enter);
}

@keyframes bump {
  40% {
    transform: scale(1.18);
  }
}

/* Dots loader (Uiverse, adamgiebl): shown beside "Search" while a search runs. */
.dots-loader {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-left: var(--space-2);
  vertical-align: middle;
}

.dots-loader span {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--color-primary);
  animation: dot-pulse 1.2s ease-in-out infinite;
}

.dots-loader span:nth-child(2) {
  animation-delay: 0.15s;
}

.dots-loader span:nth-child(3) {
  animation-delay: 0.3s;
}

@keyframes dot-pulse {
  0%,
  100% {
    transform: scale(0.6);
    opacity: 0.35;
  }

  50% {
    transform: scale(1.1);
    opacity: 1;
  }
}

/* Blur fade (Magic UI blur-fade): the page's blocks ease in once, one after another. */
.layout > :not(.layout__columns),
.layout__columns > * {
  animation: blur-fade var(--motion-enter) both;
}

.layout__columns > :nth-child(1) {
  animation-delay: 60ms;
}

.layout__columns > :nth-child(2) {
  animation-delay: 120ms;
}

.layout > :nth-child(n + 3) {
  animation-delay: 180ms;
}

@keyframes blur-fade {
  from {
    opacity: 0;
    transform: translateY(6px);
    filter: blur(6px);
  }
}

/* ---------- 8. Dev-tool dark theme (god-design, 2026-12-12) ----------
   Look: "Dev-tool dark", studied from the Trigger.dev website and app UI (app UI: Apache-2.0),
   rebuilt for LinkedIn Job Finder. Only tokens and looks change here: no HTML or JS change.
   Remove this whole section to go back to the earlier theme (backup in ui-backup/). */

:root {
  color-scheme: dark;

  --color-bg: #121317;
  --color-surface: #16181d;
  --color-surface-2: #1c1f25;
  --color-border: rgb(255 255 255 / 7%);
  --color-border-strong: rgb(255 255 255 / 14%);
  --color-text: #d7d9dd;
  --color-text-muted: #878c99;

  --color-primary: #a8ff53;
  --color-primary-hover: #c1ff85;
  --color-primary-soft: rgb(168 255 83 / 9%);
  --color-text-on-primary: #121317;
  --color-success: #41ff54;
  --color-success-soft: rgb(65 255 84 / 9%);
  --color-warning: #ffb547;
  --color-warning-soft: rgb(255 181 71 / 10%);
  --color-danger: #ff6b6b;
  --color-danger-soft: rgb(255 107 107 / 10%);
  --color-focus: #a8ff53;

  --color-favorite: #e0a84a;
  --color-favorite-soft: rgb(224 168 74 / 12%);
  --color-favorite-text: #f2c97d;

  --color-code-bg: #0d0e11;
  --color-code-text: #c9ccd3;

  --font-sans: "Geist", "Inter", "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif;
  --font-display: "Satoshi", "Geist", "Segoe UI Variable Display", "Segoe UI", system-ui, sans-serif;
  --font-mono: "Geist Mono", "Cascadia Code", "Cascadia Mono", Consolas, monospace;

  --radius-sm: 4px;
  --radius-md: 6px;
  --radius-lg: 8px;
  --shadow-sm: none;

  --color-dot: rgb(255 255 255 / 5%);
  --color-shimmer: rgb(255 255 255 / 95%);
  --motion-enter: 600ms cubic-bezier(0.22, 1, 0.36, 1);
  --motion-fast: 150ms cubic-bezier(0.22, 1, 0.36, 1);
  --motion-base: 250ms cubic-bezier(0.22, 1, 0.36, 1);
}

/* Same values in dark mode (overrides the older dark block too). */
@media (prefers-color-scheme: dark) {
  :root {
    --color-bg: #121317;
    --color-surface: #16181d;
    --color-surface-2: #1c1f25;
    --color-border: rgb(255 255 255 / 7%);
    --color-border-strong: rgb(255 255 255 / 14%);
    --color-text: #d7d9dd;
    --color-text-muted: #878c99;
    --color-primary: #a8ff53;
    --color-primary-hover: #c1ff85;
    --color-primary-soft: rgb(168 255 83 / 9%);
    --color-text-on-primary: #121317;
    --color-success: #41ff54;
    --color-success-soft: rgb(65 255 84 / 9%);
    --color-warning: #ffb547;
    --color-warning-soft: rgb(255 181 71 / 10%);
    --color-danger: #ff6b6b;
    --color-danger-soft: rgb(255 107 107 / 10%);
    --color-code-bg: #0d0e11;
    --color-favorite: #e0a84a;
    --color-favorite-soft: rgb(224 168 74 / 12%);
    --color-favorite-text: #f2c97d;
    --color-dot: rgb(255 255 255 / 5%);
    --color-shimmer: rgb(255 255 255 / 95%);
  }
}

/* Page: faint lime glow at the top + fine grain */
body {
  background:
    radial-gradient(900px 320px at 50% -140px, rgb(168 255 83 / 7%), transparent 70%),
    var(--color-bg);
  -webkit-font-smoothing: antialiased;
  font-feature-settings: "ss01", "cv11";
}

body::after {
  content: "";
  position: fixed;
  inset: 0;
  z-index: 100;
  pointer-events: none;
  opacity: 0.03;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E");
}

::selection {
  background: rgb(168 255 83 / 25%);
  color: #fff;
}

a {
  text-underline-offset: 3px;
}

/* Header: sticky glass bar with a grid pattern instead of dots */
.app-header {
  position: sticky;
  top: 0;
  z-index: 10;
  background: rgb(18 19 23 / 78%);
  backdrop-filter: blur(14px) saturate(1.3);
}

.app-header::before {
  background-image:
    linear-gradient(var(--color-dot) 1px, transparent 1px),
    linear-gradient(90deg, var(--color-dot) 1px, transparent 1px);
  background-size: 24px 24px;
  background-position: -1px -1px;
  mask-image: radial-gradient(ellipse 55% 160% at 100% 0%, #000 15%, transparent 75%);
}

.app-header__inner {
  padding-block: var(--space-3);
}

.app-title {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  font-family: var(--font-display);
  font-size: 18px;
  letter-spacing: -0.02em;
}

/* Logo mark: a lime terminal square */
.app-title::before {
  content: ">_";
  display: grid;
  place-items: center;
  width: 26px;
  height: 26px;
  border-radius: var(--radius-sm);
  background: var(--color-primary);
  color: var(--color-text-on-primary);
  font-family: var(--font-mono);
  font-size: 12px;
  font-weight: var(--weight-bold);
  letter-spacing: -0.05em;
  box-shadow: 0 0 18px rgb(168 255 83 / 35%);
}

.app-subtitle {
  font-size: var(--text-xs);
}

/* Nav: segmented control */
.app-nav {
  border: var(--border);
  border-radius: var(--radius-md);
  background: var(--color-surface);
}

.app-nav__link {
  border-radius: var(--radius-sm);
}

.app-nav__link[aria-current="page"] {
  background: var(--color-surface-2);
  color: var(--color-text);
  box-shadow: inset 0 0 0 1px var(--color-border-strong);
}

/* Status pill: mono, bordered, glowing dot */
.status-pill {
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-sm);
  background: var(--color-surface);
  font-family: var(--font-mono);
  font-size: var(--text-xs);
  font-weight: 500;
  letter-spacing: 0.02em;
}

.status-pill[data-tone] {
  border-color: color-mix(in srgb, currentcolor 35%, transparent);
}

.status-pill::before {
  box-shadow: 0 0 8px currentcolor;
}

/* Cards: flat panels, header separated by a hairline */
.card {
  background: linear-gradient(180deg, var(--color-surface-2), var(--color-surface) 120px);
  padding: 0 0 var(--space-5);
  overflow: hidden;
}

.card > * {
  margin-inline: var(--space-5);
}

.card > .card__header {
  margin: 0 0 var(--space-4);
  padding: var(--space-3) var(--space-5);
  border-bottom: var(--border);
  background: rgb(255 255 255 / 1.5%);
}

.card__title {
  font-family: var(--font-display);
  font-size: 15px;
  letter-spacing: -0.01em;
}

.card__hint {
  font-size: var(--text-xs);
}

/* Steps: numbered with mono 01 02 03, current one glows lime */
.step {
  background: var(--color-surface);
  border-radius: var(--radius-lg);
  transition: border-color var(--motion-base), background var(--motion-base), box-shadow var(--motion-base);
}

.step::before {
  content: "0" counter(step);
  width: 30px;
  height: 30px;
  border-radius: var(--radius-sm);
  border: var(--border);
  background: var(--color-surface-2);
  font-family: var(--font-mono);
  font-size: var(--text-xs);
}

.step[data-state="current"] {
  border-color: rgb(168 255 83 / 45%);
  background: linear-gradient(180deg, rgb(168 255 83 / 7%), var(--color-surface));
  box-shadow: 0 0 0 1px rgb(168 255 83 / 10%), 0 12px 32px -16px rgb(168 255 83 / 35%);
}

.step[data-state="current"]::before {
  border-color: transparent;
  box-shadow: 0 0 14px rgb(168 255 83 / 40%);
}

.step[data-state="done"]::before {
  border-color: rgb(65 255 84 / 30%);
}

.step__title {
  font-size: var(--text-md);
}

.step__text {
  font-size: var(--text-xs);
}

/* Buttons: square-ish like a dev tool; primary is lime with dark text */
.btn {
  border-radius: var(--radius-sm);
  letter-spacing: -0.005em;
  transition: background var(--motion-fast), border-color var(--motion-fast), color var(--motion-fast),
    box-shadow var(--motion-base), transform var(--motion-fast);
}

.btn:active:not(:disabled) {
  transform: scale(0.98);
}

.btn--primary:not(:disabled) {
  box-shadow: 0 0 0 1px rgb(168 255 83 / 40%), 0 8px 28px -10px rgb(168 255 83 / 55%);
}

.btn--primary:hover:not(:disabled) {
  box-shadow: 0 0 0 1px rgb(168 255 83 / 60%), 0 10px 36px -8px rgb(168 255 83 / 70%);
}

.btn--secondary {
  background: var(--color-surface-2);
  border-color: var(--color-border-strong);
  color: var(--color-text);
}

.btn--secondary:hover:not(:disabled) {
  background: var(--color-surface-2);
  border-color: rgb(168 255 83 / 50%);
  color: var(--color-primary);
}

.btn--ghost:hover:not(:disabled) {
  background: rgb(255 255 255 / 5%);
}

.btn--danger {
  background: transparent;
  border-color: rgb(255 107 107 / 40%);
}

.btn--lg {
  min-height: 44px;
  font-size: var(--text-md);
}

.btn:disabled {
  opacity: 0.35;
}

/* Alert: terminal-style message line */
.alert {
  border: var(--border);
  border-left-width: 2px;
  border-radius: var(--radius-md);
  font-size: var(--text-sm);
}

.alert__icon {
  font-family: var(--font-mono);
}

/* Progress: thin lime bar with glow */
progress {
  height: 4px;
}

progress::-webkit-progress-value {
  background: linear-gradient(90deg, rgb(168 255 83 / 60%), var(--color-primary));
  box-shadow: 0 0 10px var(--color-primary);
}

.progress__label {
  font-family: var(--font-mono);
  font-size: var(--text-xs);
  text-transform: uppercase;
  letter-spacing: 0.06em;
}

.progress__label strong {
  color: var(--color-primary);
}

.current-query {
  border: var(--border);
  background: var(--color-code-bg);
}

.current-query code {
  color: var(--color-code-text);
  font-size: var(--text-xs);
}

.current-query code::before {
  content: "$ ";
  color: var(--color-primary);
}

/* Stats: bordered tiles, big mono numbers */
.stats {
  border: var(--border);
  border-radius: var(--radius-md);
  overflow: hidden;
  background: var(--color-border);
  gap: 1px;
}

.stat {
  border-radius: 0;
  background: var(--color-surface);
  padding: var(--space-3);
}

.stat dt {
  font-family: var(--font-mono);
  font-size: 10.5px;
  letter-spacing: 0.08em;
}

.stat dd {
  font-family: var(--font-mono);
  font-size: 26px;
  font-weight: 500;
  letter-spacing: -0.04em;
}

.stat--highlight {
  background: linear-gradient(180deg, rgb(65 255 84 / 8%), var(--color-surface));
}

.stat--highlight dd {
  text-shadow: 0 0 18px rgb(65 255 84 / 45%);
}

/* Activity log: terminal window */
.disclosure > summary {
  font-family: var(--font-mono);
  font-size: var(--text-xs);
  text-transform: uppercase;
  letter-spacing: 0.06em;
}

.disclosure > summary:hover {
  color: var(--color-text);
}

.log {
  border: var(--border);
  line-height: 1.7;
}

/* Fields */
.field__label {
  font-size: var(--text-xs);
  color: var(--color-text-muted);
  text-transform: uppercase;
  letter-spacing: 0.06em;
  font-family: var(--font-mono);
  font-weight: 500;
}

.input,
.select,
.textarea {
  border-color: var(--color-border-strong);
  background: var(--color-code-bg);
  transition: border-color var(--motion-fast), box-shadow var(--motion-fast);
}

.input:hover:not(:disabled),
.select:hover:not(:disabled),
.textarea:hover:not(:disabled) {
  border-color: rgb(255 255 255 / 24%);
}

.input:focus,
.select:focus,
.textarea:focus {
  outline: none;
  border-color: rgb(168 255 83 / 60%);
  box-shadow: 0 0 0 3px rgb(168 255 83 / 12%);
}

.textarea {
  font-size: var(--text-xs);
  line-height: 1.6;
}

.query-item__id {
  font-family: var(--font-mono);
  font-size: var(--text-xs);
}

/* Switch: lime when on */
.switch[aria-checked="true"] {
  color: var(--color-primary);
}

.switch[aria-checked="true"] .switch__track {
  background: var(--color-primary);
  box-shadow: 0 0 10px rgb(168 255 83 / 40%);
}

.switch__track::after {
  background: #f2f3f5;
}

.switch[aria-checked="true"] .switch__track::after {
  background: var(--color-text-on-primary);
}

/* Badges and counts: mono chips */
.badge,
.count {
  font-family: var(--font-mono);
  border-radius: var(--radius-sm);
}

.badge {
  border: 1px solid rgb(168 255 83 / 20%);
}

/* Tabs: underline in lime */
.tab {
  font-size: var(--text-sm);
  border-bottom-width: 2px;
  transition: color var(--motion-fast), border-color var(--motion-fast);
}

.tab[aria-selected="true"] {
  color: var(--color-text);
}

/* Table: dense dev-tool table */
.table-wrap {
  border-radius: var(--radius-md);
  background: var(--color-surface);
}

.table {
  font-size: var(--text-sm);
}

.table th,
.table td {
  padding: var(--space-2) var(--space-3);
}

.table th {
  position: sticky;
  top: 0;
  background: var(--color-surface-2);
  font-family: var(--font-mono);
  font-size: 10.5px;
  font-weight: 500;
  letter-spacing: 0.08em;
}

.table tbody tr {
  transition: background var(--motion-fast);
}

.table tbody tr:hover {
  background: rgb(255 255 255 / 3%);
}

.table tr.is-new {
  animation: flash-lime 2.4s ease-out;
}

@keyframes flash-lime {
  from {
    background: rgb(168 255 83 / 14%);
  }
}

.cell-posted,
.report-number {
  font-family: var(--font-mono);
}

/* Lists and empty state */
.item-list li {
  background: var(--color-surface);
  transition: border-color var(--motion-fast);
}

.item-list li:hover {
  border-color: var(--color-border-strong);
}

.empty {
  font-size: var(--text-sm);
}

.empty__title {
  font-family: var(--font-display);
}

/* Shimmer border on the main action: keep the light white over lime */
.btn--shimmer::after {
  inset: 1.5px;
}

/* Scrollbars that match the theme */
* {
  scrollbar-width: thin;
  scrollbar-color: rgb(255 255 255 / 15%) transparent;
}

/* ---------- 9. Launch console on the Run card (god-design, 2026-12-12) ----------
   Rebuilt in plain CSS/JS for LinkedIn Job Finder from:
   - Magic UI animated-circular-progress-bar, pulsating-button and interactive-hover-button
     by Dillion Verma / magicuidesign (MIT): ring gauge, ping on the run button, sliding icon on hover.
   - Trigger.dev PulsingDot and TextShimmer by triggerdotdev (Apache-2.0): live dot and shimmering status line.
   Track segments and the mouse light are our own. Motion uses transform and opacity (plus the ring's
   dash length and the shimmer's gradient position). The reduced-motion rule in section 2 stops it all. */

.run-card {
  --ease-out-quint: cubic-bezier(0.22, 1, 0.36, 1);
  position: relative;
  container-type: inline-size;
}

/* A soft lime light behind the ring */
.run-card::before {
  content: "";
  position: absolute;
  top: 24px;
  left: -96px;
  width: 380px;
  height: 280px;
  background: radial-gradient(closest-side, rgb(168 255 83 / 7%), transparent);
  pointer-events: none;
}

.console {
  position: relative;
  display: grid;
  grid-template-columns: 152px minmax(0, 1fr);
  gap: var(--space-5);
  align-items: center;
  margin-bottom: var(--space-5);
}

.console__main {
  display: grid;
  gap: var(--space-4);
  min-width: 0;
}

.console__main .alert {
  margin: 0;
}

@container (max-width: 470px) {
  .console {
    grid-template-columns: 1fr;
    justify-items: center;
  }

  .console__main,
  .console__main .btn-row {
    width: 100%;
  }

  .console__main .btn--launch {
    flex: 1;
  }
}

/* Ring gauge: an SVG circle with pathLength 100, so the dash length is the percentage */
.ring {
  position: relative;
  display: grid;
  place-items: center;
  width: 152px;
  aspect-ratio: 1;
  animation: ring-in 900ms var(--ease-out-quint) 120ms both;
}

/* Inner dashed dial, like a gauge face */
.ring::before {
  content: "";
  position: absolute;
  inset: 22px;
  border: 1px dashed rgb(255 255 255 / 9%);
  border-radius: 50%;
}

.ring__svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  overflow: visible;
  transform: rotate(-90deg);
}

.ring__track,
.ring__value {
  fill: none;
  stroke-width: 6;
}

.ring__track {
  stroke: rgb(255 255 255 / 6%);
}

.ring__value {
  stroke: var(--color-primary);
  stroke-linecap: round;
  stroke-dasharray: 0 100;
  filter: drop-shadow(0 0 6px rgb(168 255 83 / 55%));
  transition: stroke-dasharray 900ms var(--ease-out-quint), stroke 300ms ease-out, opacity 300ms ease-out;
}

.ring__value.is-empty {
  opacity: 0;
}

/* Scanner: a faint light circling the ring while the tool is working */
.ring__scan {
  position: absolute;
  inset: 0;
  border-radius: 50%;
  background: conic-gradient(transparent 0 72%, rgb(168 255 83 / 45%) 100%);
  mask: radial-gradient(closest-side, transparent 80%, #000 81%, #000 92%, transparent 93%);
  opacity: 0;
  transition: opacity 400ms ease-out;
}

.run-card:is([data-phase="launching"], [data-phase="running"], [data-phase="stopping"]) .ring__scan {
  opacity: 1;
  animation: spin 2.4s linear infinite;
}

.ring__center {
  position: relative;
  display: grid;
  justify-items: center;
  gap: 2px;
}

.ring__number {
  font-family: var(--font-display);
  font-size: 40px;
  font-weight: 600;
  line-height: 1;
  letter-spacing: -0.045em;
  font-variant-numeric: tabular-nums;
  color: var(--color-text);
}

.ring__number small {
  margin-left: 2px;
  font-size: 16px;
  font-weight: 500;
  letter-spacing: 0;
  color: var(--color-text-muted);
}

.ring__label {
  font-family: var(--font-mono);
  font-size: 10.5px;
  text-transform: uppercase;
  letter-spacing: 0.12em;
  color: var(--color-text-muted);
}

/* Ring colours per phase: green when all done, amber when paused or stopped, red on error */
.run-card[data-phase="finished"][data-stopped="false"] .ring__value {
  stroke: var(--color-success);
  filter: drop-shadow(0 0 8px rgb(65 255 84 / 55%));
}

.run-card[data-phase="finished"][data-stopped="false"] .ring__label {
  color: var(--color-success);
}

.run-card:is([data-phase="paused"], [data-stopped="true"]) .ring__value {
  stroke: var(--color-warning);
  filter: drop-shadow(0 0 6px rgb(255 181 71 / 45%));
}

.run-card[data-phase="error"] .ring__value {
  stroke: var(--color-danger);
  filter: drop-shadow(0 0 6px rgb(255 107 107 / 45%));
}

.run-card:is([data-phase="paused"], [data-phase="error"]) .ring__label {
  color: var(--color-warning);
}

@keyframes ring-in {
  from {
    opacity: 0;
    transform: scale(0.9) rotate(-24deg);
  }
}

/* Launch button: icon tile + label, ping while it waits for you, light that follows the mouse */
.btn--launch {
  min-height: 52px;
  padding: 0 var(--space-5) 0 var(--space-2);
  gap: var(--space-3);
  font-family: var(--font-display);
  font-size: 15px;
  letter-spacing: -0.01em;
  white-space: nowrap;
}

.btn__icon {
  position: relative;
  display: grid;
  flex: none;
  place-items: center;
  width: 36px;
  height: 36px;
  border-radius: var(--radius-sm);
  background: var(--color-text-on-primary);
  transition: transform var(--motion-base);
}

/* Play triangle */
.btn__icon::before {
  content: "";
  width: 11px;
  height: 13px;
  margin-left: 2px;
  background: var(--color-primary);
  clip-path: polygon(0 0, 100% 50%, 0 100%);
}

/* Ping ring (PulsingDot / pulsating-button idea) */
.btn__icon::after {
  content: "";
  position: absolute;
  inset: 0;
  border: 1.5px solid var(--color-text-on-primary);
  border-radius: inherit;
  opacity: 0;
}

.btn--launch:not(:disabled) .btn__icon::after {
  animation: ping 1.8s cubic-bezier(0, 0, 0.2, 1) infinite;
}

.btn__label {
  transition: transform var(--motion-base);
}

.btn--launch:hover:not(:disabled) .btn__icon {
  transform: translateX(3px) scale(1.04);
}

.btn--launch:hover:not(:disabled) .btn__label {
  transform: translateX(3px);
}

/* The button face (from the shimmer button) gets a soft light under the pointer */
.btn--launch::after {
  background:
    radial-gradient(150px circle at var(--mx, 50%) var(--my, 50%), rgb(255 255 255 / 0%), transparent 70%),
    var(--color-primary);
}

.btn--launch:hover:not(:disabled)::after {
  background:
    radial-gradient(150px circle at var(--mx, 50%) var(--my, 50%), rgb(255 255 255 / 50%), transparent 70%),
    var(--color-primary);
}

/* While a search runs, or a click is being sent: spinner in the icon tile */
.btn--launch[data-mode="running"] .btn__icon::before,
.btn--launch[aria-busy="true"] .btn__icon::before {
  width: 14px;
  height: 14px;
  margin: 0;
  border: 2px solid var(--color-primary);
  border-right-color: transparent;
  border-radius: 50%;
  background: none;
  clip-path: none;
  animation: spin 0.8s linear infinite;
}

.btn--launch[aria-busy="true"]::after {
  width: auto;
  height: auto;
  border: 0;
  border-radius: inherit;
  animation: none;
}

.btn--launch[data-mode="running"]:disabled {
  opacity: 0.6;
}

@keyframes ping {
  0% {
    transform: scale(1);
    opacity: 0.65;
  }

  80%,
  100% {
    transform: scale(1.45);
    opacity: 0;
  }
}

/* Live status line: pulsing dot + shimmering text while the tool is working */
.live-dot {
  position: relative;
  display: none;
  flex: none;
  width: 8px;
  height: 8px;
  margin: 6px 2px 0;
  border-radius: 50%;
  background: currentcolor;
  color: var(--color-primary);
  box-shadow: 0 0 8px currentcolor;
}

.live-dot::after {
  content: "";
  position: absolute;
  inset: 0;
  border: 1px solid currentcolor;
  border-radius: 50%;
  animation: ping 1.2s cubic-bezier(0, 0, 0.2, 1) infinite;
}

.alert.is-live .alert__icon {
  display: none;
}

.alert.is-live .live-dot {
  display: block;
}

.alert.is-live .alert__text {
  background: linear-gradient(90deg, var(--color-text-muted) 35%, #ffffff 50%, var(--color-text-muted) 65%) 0 0 / 250% 100%;
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
  animation: text-shimmer 2.4s linear infinite;
}

@keyframes text-shimmer {
  from {
    background-position: 100% 0;
  }

  to {
    background-position: 0 0;
  }
}

/* Tracks: one segment per search, one per page; the current one fills and has a light passing over it */
.progress {
  margin-block: 0 var(--space-3);
}

.progress--pages {
  margin-block: var(--space-3) var(--space-5);
}

.track {
  display: flex;
  gap: 3px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.track__seg {
  position: relative;
  flex: 1 1 0;
  height: 8px;
  overflow: hidden;
  border-radius: 2px;
  background: rgb(255 255 255 / 6%);
  transition: background var(--motion-base), box-shadow var(--motion-base);
}

.track--pages .track__seg {
  height: 4px;
}

.track__seg::after {
  content: "";
  position: absolute;
  inset: 0;
  background: var(--color-primary);
  transform: scaleX(var(--fill, 0));
  transform-origin: left;
  transition: transform 700ms var(--ease-out-quint), background var(--motion-base);
}

.track__seg[data-state="done"]::after {
  opacity: 0.7;
}

.track__seg[data-state="current"] {
  background: rgb(168 255 83 / 14%);
  box-shadow: 0 0 12px rgb(168 255 83 / 30%);
}

.track__seg[data-state="current"]::before {
  content: "";
  position: absolute;
  inset: 0;
  z-index: 1;
  background: linear-gradient(90deg, transparent, rgb(255 255 255 / 55%), transparent);
  transform: translateX(-100%);
  animation: track-scan 1.6s ease-in-out infinite;
}

.track__seg[data-state="stopped"] {
  background: rgb(255 181 71 / 14%);
}

.track__seg[data-state="stopped"]::after {
  background: var(--color-warning);
}

.run-card[data-phase="finished"][data-stopped="false"] .track__seg::after {
  background: var(--color-success);
  opacity: 0.85;
}

@keyframes track-scan {
  to {
    transform: translateX(100%);
  }
}

/* Three result tiles in one row */
.run-card .stats {
  grid-template-columns: repeat(3, minmax(0, 1fr));
}

@media (prefers-reduced-motion: reduce) {
  .alert.is-live .alert__text {
    background: none;
    color: var(--color-text);
  }
}

/* ---------- 10. Ultimate layer (god-design, 2026-12-12) ----------
   Rebuilt in plain CSS from the local library:
   - Magic UI aurora-text, magic-card, scroll-progress and orbit/radar idea, by magicuidesign (MIT)
   - React Bits SpotlightCard and Aurora ideas (MIT + Commons Clause)
   Particles and pointer position: public/fx.js. The reduced-motion rule in section 2 stops all of it. */

/* Scroll progress line under the header (browsers without scroll timelines show nothing) */
@supports (animation-timeline: scroll()) {
  .app-header::after {
    content: "";
    position: absolute;
    inset: auto 0 -1px;
    height: 2px;
    background: linear-gradient(90deg, var(--color-primary), #41e8c8);
    transform-origin: left;
    animation: read-progress linear both;
    animation-timeline: scroll(root);
  }
}
@keyframes read-progress {
  from { transform: scaleX(0); }
}

/* ---- Hero ---- */
.hero {
  position: relative;
  isolation: isolate;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-6);
  overflow: hidden;
  padding: 40px;
  border: var(--border);
  border-radius: 16px;
  background: #101115;
}
.hero--compact { padding-block: 28px; }
.hero[hidden] { display: none; }
.hero__aurora {
  position: absolute;
  inset: -60% -10%;
  z-index: -2;
  background:
    radial-gradient(34% 40% at 22% 40%, rgb(168 255 83 / 20%), transparent 70%),
    radial-gradient(30% 36% at 64% 52%, rgb(65 232 200 / 17%), transparent 70%),
    radial-gradient(26% 34% at 82% 34%, rgb(96 130 255 / 14%), transparent 70%);
  animation: aurora-drift 14s ease-in-out infinite alternate;
}
@keyframes aurora-drift {
  to { transform: translate3d(7%, 5%, 0) rotate(6deg) scale(1.08); }
}
/* grid floor, fading out */
.hero::before {
  content: "";
  position: absolute;
  inset: 0;
  z-index: -1;
  background-image:
    linear-gradient(rgb(255 255 255 / 4%) 1px, transparent 1px),
    linear-gradient(90deg, rgb(255 255 255 / 4%) 1px, transparent 1px);
  background-size: 34px 34px;
  mask-image: radial-gradient(ellipse 80% 100% at 30% 0%, #000 20%, transparent 80%);
}
.hero__particles {
  position: absolute;
  inset: 0;
  z-index: -1;
  width: 100%;
  height: 100%;
}
.hero__copy { max-width: 720px; }
.hero__eyebrow {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  margin: 0 0 14px;
  padding: 4px 12px;
  border: 1px solid rgb(168 255 83 / 25%);
  border-radius: 999px;
  background: rgb(168 255 83 / 6%);
  font-family: var(--font-mono);
  font-size: 11px;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: var(--color-primary);
}
.hero__ping {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: currentcolor;
  box-shadow: 0 0 10px currentcolor;
  animation: hero-ping 1.8s ease-in-out infinite;
}
@keyframes hero-ping {
  50% { opacity: 0.35; transform: scale(0.7); }
}
.hero__title {
  margin: 0;
  font-family: var(--font-display);
  font-size: clamp(30px, 4.4vw, 54px);
  font-weight: 700;
  line-height: 1.07;
  letter-spacing: -0.035em;
  color: #f2f4f7;
  text-wrap: balance;
}
.hero--compact .hero__title { font-size: clamp(28px, 3.4vw, 42px); }
.aurora-text {
  background: linear-gradient(100deg, #a8ff53, #41e8c8, #7ea2ff, #a8ff53) 0 0 / 250% 100%;
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
  white-space: nowrap;
  animation: aurora-shift 7s linear infinite;
}
@keyframes aurora-shift {
  to { background-position: -250% 0; }
}
.hero__lead {
  max-width: 560px;
  margin: 14px 0 0;
  font-size: 16px;
  color: #a6adba;
}
.hero__chips {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin: 20px 0 0;
  padding: 0;
  list-style: none;
}
.hero__chips li {
  padding: 5px 12px;
  border: 1px solid rgb(255 255 255 / 10%);
  border-radius: 999px;
  background: rgb(255 255 255 / 3%);
  backdrop-filter: blur(6px);
  font-size: 12px;
  color: var(--color-text);
  transition: border-color var(--motion-fast), transform var(--motion-base);
}
.hero__chips li:hover {
  border-color: rgb(168 255 83 / 50%);
  transform: translateY(-2px);
}

/* ---- Radar ---- */
.radar {
  position: relative;
  flex: none;
  width: 220px;
  aspect-ratio: 1;
  margin-right: var(--space-5);
  border-radius: 50%;
  border: 1px solid rgb(168 255 83 / 22%);
  background:
    repeating-radial-gradient(circle, transparent 0 34px, rgb(168 255 83 / 13%) 35px, transparent 36px),
    radial-gradient(circle, rgb(168 255 83 / 9%), transparent 70%);
  box-shadow: 0 0 60px -10px rgb(168 255 83 / 22%);
}
.radar__sweep {
  position: absolute;
  inset: 0;
  border-radius: 50%;
  background: conic-gradient(transparent 0 70%, rgb(168 255 83 / 32%) 100%);
  animation: spin 3.6s linear infinite;
}
.radar__blip {
  position: absolute;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--color-primary);
  box-shadow: 0 0 12px var(--color-primary);
  animation: blip 3.6s ease-out infinite;
}
.radar__blip--1 { top: 26%; left: 66%; animation-delay: 0.5s; }
.radar__blip--2 { top: 68%; left: 58%; animation-delay: 1.4s; }
.radar__blip--3 { top: 44%; left: 20%; animation-delay: 2.7s; }
@keyframes blip {
  0% { opacity: 1; transform: scale(1.5); }
  60%, 100% { opacity: 0.12; transform: scale(0.8); }
}
.radar__core {
  position: absolute;
  inset: 0;
  margin: auto;
  display: grid;
  place-items: center;
  width: 46px;
  height: 46px;
  border-radius: 10px;
  background: var(--color-primary);
  color: var(--color-text-on-primary);
  font: 700 18px var(--font-mono);
  box-shadow: 0 0 28px rgb(168 255 83 / 55%);
}
@media (max-width: 860px) {
  .radar { display: none; }
}
@media (max-width: 560px) {
  .hero { padding: 24px 20px; }
  .hero__chips,
  .hero__lead { display: none; }
  .hero__eyebrow { margin-bottom: 10px; }
}

/* ---- Spotlight: a lit border follows the pointer on cards, steps and the hero ---- */
.card,
.step {
  position: relative;
  isolation: isolate;
}
.card::after,
.step::after,
.hero::after {
  content: "";
  position: absolute;
  inset: 0;
  padding: 1px;
  border-radius: inherit;
  background: radial-gradient(260px circle at var(--mx, -999px) var(--my, -999px), rgb(168 255 83 / 65%), transparent 70%);
  mask:
    linear-gradient(#000 0 0) content-box exclude,
    linear-gradient(#000 0 0);
  opacity: 0;
  pointer-events: none;
  transition: opacity 300ms ease-out;
}
.card:hover::after,
.step:hover::after,
.hero:hover::after { opacity: 1; }
.step { transition: transform var(--motion-base), border-color var(--motion-base), box-shadow var(--motion-base); }
.step:hover { transform: translateY(-3px); }
.stat { transition: background var(--motion-base); }
.stat:hover { background-color: var(--color-surface-2); }

/* ---- Results: pill tabs, company monograms, row accent, radar empty state ---- */
.company {
  display: inline-flex;
  align-items: center;
  gap: 10px;
}
.company__mark {
  display: grid;
  flex: none;
  place-items: center;
  width: 30px;
  height: 30px;
  border-radius: 8px;
  border: 1px solid hsl(var(--hue) 80% 65% / 35%);
  background: hsl(var(--hue) 70% 55% / 16%);
  color: hsl(var(--hue) 90% 76%);
  font: 700 13px var(--font-display);
}
.table tbody tr > td:first-child {
  box-shadow: inset 0 0 0 0 var(--color-primary);
  transition: box-shadow var(--motion-fast);
}
.table tbody tr:hover > td:first-child { box-shadow: inset 3px 0 0 0 var(--color-primary); }
.cell-title { font-weight: var(--weight-semibold); color: #f2f4f7; }

.card > .tabs {
  gap: 4px;
  width: fit-content;
  max-width: calc(100% - 2 * var(--space-5));
  padding: 4px;
  border: var(--border);
  border-radius: 10px;
  background: var(--color-code-bg);
}
.tabs .tab {
  border: 0;
  border-radius: 7px;
  white-space: nowrap;
}
.tabs .tab[aria-selected="true"] {
  background: var(--color-surface-2);
  box-shadow: inset 0 0 0 1px rgb(168 255 83 / 35%);
}

.table .empty { padding-block: 40px; }
.table .empty::before {
  content: "";
  display: block;
  width: 56px;
  height: 56px;
  margin: 0 auto 14px;
  border-radius: 50%;
  border: 1px solid rgb(168 255 83 / 30%);
  background:
    conic-gradient(transparent 0 68%, rgb(168 255 83 / 40%)),
    repeating-radial-gradient(circle, transparent 0 8px, rgb(168 255 83 / 18%) 9px, transparent 10px);
  animation: spin 3s linear infinite;
}
````

### `tests/experience-matcher.spec.ts`

````ts
// Unit tests for the experience rules. No browser and no LinkedIn needed.
import { test, expect } from '@playwright/test';
import { analyzeExperience } from '../src/matching/experience-matcher';

const cases: [string, string, 'match' | 'no-match' | 'unclear'][] = [
  ['exact 2 years', '2 years of experience in Java', 'match'],
  ['2+ years', 'Need 2+ years of experience with Angular', 'match'],
  ['1-3 years', '1-3 years of experience', 'match'],
  ['1 to 3 years', '1 to 3 years of relevant experience', 'match'],
  ['en dash 2–4', '2–4 years of experience in full stack development', 'match'],
  ['2-3+ years', '2-3+ years experience with Spring Boot', 'match'],
  ['between 1 and 3', 'Between 1 and 3 years of experience', 'match'],
  ['at least 2', 'At least 2 years of hands-on experience', 'match'],
  ['minimum 1 year', 'Minimum 1 year of experience in Angular', 'match'],
  ['label with range', 'Experience: 2 - 5 Yrs\nLocation: Pune', 'match'],
  ['word numbers', 'Two (2) years of experience with Angular', 'match'],
  ['word range', 'two to four years of experience', 'match'],
  ['months to years', '6 months to 2 years of experience', 'match'],
  ['18 months - 3 years', 'Experience: 18 months - 3 years in Java', 'match'],
  ['up to 2 years', 'Up to 2 years experience', 'match'],
  ['more than 1 year', 'More than 1 year of experience', 'match'],
  ['2 years or more', '2 years or more of experience', 'match'],

  ['3+ overall beats 2 years Angular', '3+ years of experience overall. 2 years of Angular experience.', 'no-match'],
  ['skill needs more', 'Must have 2+ yrs in Angular and 4+ yrs in Java', 'no-match'],
  ['minimum 3', 'Minimum 3 years of experience', 'no-match'],
  ['0-1 years', '0-1 years of experience', 'no-match'],
  ['4-9 years', '4-9 years of experience in Full Stack, Frontend, or Backend Software Development', 'no-match'],
  ['label without years word', 'Experience: 3-6', 'no-match'],
  ['less than 2', 'less than 2 years of experience', 'no-match'],
  ['2.5+', '2.5+ years of experience', 'no-match'],
  ['5+ alone', '5+ years', 'no-match'],
  ['range in title', 'Java Developer (3-5 Yrs)\nAngular experience needed', 'no-match'],
  ['3 required, 2 Angular', '3 years experience required, 2 years in Angular acceptable', 'no-match'],

  ['more than 2 is unclear', 'More than 2 years of experience', 'unclear'],
  ['no requirement', 'We are hiring freshers and experienced people. Great culture.', 'unclear'],
  ['only preferred', 'Preferred: 2+ years of experience with AWS', 'unclear'],

  ['optional line ignored', 'Required: 2+ years of Java experience. Nice to have: 5+ years of AWS.', 'match'],
  [
    'optional section ignored',
    'Requirements\n2-4 years of experience in Angular\nPreferred Qualifications\n5+ years of experience with cloud',
    'match',
  ],
  ['company boast ignored', 'We have 25 years of experience serving clients. You need 2+ years of experience in Angular.', 'match'],
  ['bond ignored', 'Candidates must sign a 2 year bond.\n1-3 years of experience.', 'match'],
  ['degree ignored', "Bachelor's degree (4 years).\n2+ years of experience in Java.", 'match'],
  ['future period ignored', 'This role offers growth over the next 3 years. 2 years of experience required.', 'match'],
];

for (const [name, text, expected] of cases) {
  test(`${expected}: ${name}`, () => {
    const result = analyzeExperience(text, 2);
    expect(result.verdict, `${result.reason}\n${JSON.stringify(result.requirements, null, 1)}`).toBe(expected);
  });
}

test('evidence quotes the mandatory requirement', () => {
  const result = analyzeExperience('About us\nGreat place.\nYou bring 2-4 years of experience building Angular apps.', 2);
  expect(result.verdict).toBe('match');
  expect(result.evidence).toBe('You bring 2-4 years of experience building Angular apps.');
});
````

### `tests/careers-text.spec.ts`

````ts
import { test, expect } from '@playwright/test';
import {
  careersUrlFromApplyHref,
  descriptionPageCandidates,
  experienceNotStated,
  titleSeemsPresent,
} from '../src/careers/careers-text';

test.describe('descriptionPageCandidates', () => {
  test('Avature application step -> job detail', () => {
    expect(descriptionPageCandidates('https://x.avature.net/en_US/jobs/ApplicationMethods?jobId=395717&source=LinkedIn')).toEqual([
      'https://x.avature.net/en_US/jobs/JobDetail?jobId=395717&source=LinkedIn',
    ]);
  });
  test('apply / Application endings are removed', () => {
    expect(descriptionPageCandidates('https://kla.wd1.myworkdayjobs.com/en-US/Search/job/Chennai/SE_R1/apply')).toEqual([
      'https://kla.wd1.myworkdayjobs.com/en-US/Search/job/Chennai/SE_R1',
    ]);
    expect(descriptionPageCandidates('https://www.jobs-ups.com/imea/fr/job/R24040695/Application?a=1')).toEqual([
      'https://www.jobs-ups.com/imea/fr/job/R24040695?a=1',
    ]);
  });
  test('a normal job page has no candidates', () => {
    expect(descriptionPageCandidates('https://careers.cisco.com/global/en/job/1234/Software-Engineer')).toEqual([]);
  });
});
import { analyzeExperience } from '../src/matching/experience-matcher';

test.describe('careersUrlFromApplyHref', () => {
  test('unwraps the LinkedIn safety redirect', () => {
    const careers = 'https://www.jobs-ups.com/imea/job/R24040695/Application?src=linkedin&a=1';
    const href = `https://www.linkedin.com/safety/go/?url=${encodeURIComponent(careers)}&urlhash=abc&mt=x&isSdui=true`;
    expect(careersUrlFromApplyHref(href)).toBe(careers);
  });

  test('keeps a direct outside link', () => {
    expect(careersUrlFromApplyHref('https://careers.cisco.com/job/123')).toBe('https://careers.cisco.com/job/123');
  });

  test('rejects LinkedIn-only, missing and non-web links', () => {
    expect(careersUrlFromApplyHref(null)).toBeNull();
    expect(careersUrlFromApplyHref('https://www.linkedin.com/safety/go/?urlhash=abc')).toBeNull();
    expect(careersUrlFromApplyHref('https://www.linkedin.com/jobs/view/123/')).toBeNull();
    expect(careersUrlFromApplyHref(`https://www.linkedin.com/safety/go/?url=${encodeURIComponent('javascript:alert(1)')}`)).toBeNull();
    expect(careersUrlFromApplyHref('not a url')).toBeNull();
  });
});

test.describe('experienceNotStated', () => {
  test('true when no years are given', () => {
    expect(experienceNotStated(analyzeExperience('Java developer. Strong Angular skills.'))).toBe(true);
  });
  test('true when years are only preferred', () => {
    expect(experienceNotStated(analyzeExperience('Nice to have: 3+ years of Angular experience.'))).toBe(true);
  });
  test('false when a requirement is stated', () => {
    expect(experienceNotStated(analyzeExperience('Minimum 4 years of experience in Java.'))).toBe(false);
    expect(experienceNotStated(analyzeExperience('2+ years of experience in Java.'))).toBe(false);
  });
});

test.describe('titleSeemsPresent', () => {
  test('finds the job title on its page', () => {
    expect(
      titleSeemsPresent('Application Developer - Java, Angular, Oracle', 'Application Developer (Java / Angular / Oracle)\nBengaluru'),
    ).toBe(true);
  });
  test('rejects a page about something else', () => {
    expect(titleSeemsPresent('Java Full Stack Developer', 'Sign in to your account. Email. Password. Forgot password?')).toBe(false);
  });
});
````

### `tests/user-settings.spec.ts`

````ts
import { test, expect } from '@playwright/test';
import { DATE_POSTED_OPTIONS, DEFAULT_QUERY_TEXTS, buildSearchUrl } from '../src/config/search-config';
import { analyzeExperience } from '../src/matching/experience-matcher';
import { defaultSettings, toSearchQueries, validateSettings } from '../src/config/user-settings';

const on = (text: string) => ({ text, enabled: true });

test('defaults are the 3 queries, all on, and Past 24 hours', () => {
  const d = defaultSettings();
  expect(d.queries).toHaveLength(3);
  expect(d.queries.every(q => q.enabled)).toBe(true);
  expect(d.queries[0].text.startsWith('Angular AND Java AND (')).toBe(true);
  expect(d.queries[1].text).toContain('NOT ("Senior" OR "Lead" OR "Principal" OR "Architect" OR "Manager")');
  expect(d.queries[2].text.startsWith('"Software Engineer" Angular Java Spring Boot "Software Developer"')).toBe(true);
  expect(d.datePosted).toBe('r86400');
  expect(d.maxPagesPerQuery).toBe(5);
});

test('query text is kept exactly; blank lines are dropped', () => {
  const q = '("A" OR "B") AND Java NOT "Senior"';
  const r = validateSettings({ queries: [on('  ' + q + '  '), on(''), on('   ')], datePosted: 'r604800' });
  expect(r).toEqual({ ok: true, settings: { queries: [on(q)], datePosted: 'r604800', maxPagesPerQuery: 5, experienceYears: 2 } });
});

test('old settings.json with plain strings still loads, all on', () => {
  const r = validateSettings({ queries: ['Java', 'Angular'], datePosted: 'r86400' });
  expect(r).toEqual({ ok: true, settings: { queries: [on('Java'), on('Angular')], datePosted: 'r86400', maxPagesPerQuery: 5, experienceYears: 2 } });
});

test('rejects empty lists, all queries off, unknown dates and bad input', () => {
  expect(validateSettings({ queries: [on(' ')], datePosted: 'r86400' }).ok).toBe(false);
  expect(validateSettings({ queries: [on('Java')], datePosted: 'r1' }).ok).toBe(false);
  expect(validateSettings({ queries: 'Java', datePosted: 'r86400' }).ok).toBe(false);
  expect(validateSettings(null).ok).toBe(false);
  expect(validateSettings({ queries: Array(21).fill(on('Java')), datePosted: 'r86400' }).ok).toBe(false);
  const allOff = validateSettings({ queries: [{ text: 'Java', enabled: false }], datePosted: 'r86400' });
  expect(allOff).toEqual({ ok: false, message: 'Turn on at least one search query.' });
});

test('pages per search: default 5, any whole number from 1 to 40', () => {
  const pages = (v: unknown) => validateSettings({ queries: [on('Java')], datePosted: 'r86400', maxPagesPerQuery: v });
  expect(pages(8)).toMatchObject({ ok: true, settings: { maxPagesPerQuery: 8 } });
  expect(pages('12')).toMatchObject({ ok: true, settings: { maxPagesPerQuery: 12 } });
  expect(pages(undefined)).toMatchObject({ ok: true, settings: { maxPagesPerQuery: 5 } });
  for (const bad of [0, 41, 2.5, 'abc', null]) expect(pages(bad).ok, String(bad)).toBe(false);
});

test('a run does only the queries that are on, keeping their numbers', () => {
  const r = validateSettings({
    queries: [on('Java'), { text: 'Angular', enabled: false }, on('Spring Boot')],
    datePosted: 'r86400',
  });
  expect(r.ok).toBe(true);
  if (!r.ok) return;
  expect(r.settings.queries[1]).toEqual({ text: 'Angular', enabled: false });
  expect(toSearchQueries(r.settings.queries)).toEqual([
    { id: 'Q1', text: 'Java' },
    { id: 'Q3', text: 'Spring Boot' },
  ]);
});

test('Date posted: 24 hours, 2 days, week, month; old "Any time" becomes Past 24 hours', () => {
  const date = (v: unknown) => validateSettings({ queries: [on('Java')], datePosted: v });
  for (const v of ['r86400', 'r172800', 'r604800', 'r2592000']) expect(date(v)).toMatchObject({ ok: true, settings: { datePosted: v } });
  expect(date('')).toMatchObject({ ok: true, settings: { datePosted: 'r86400' } });
  expect(date(undefined)).toMatchObject({ ok: true, settings: { datePosted: 'r86400' } });
  expect(date('r999').ok).toBe(false);
  expect(DATE_POSTED_OPTIONS.map(o => o.label)).toEqual(['Past 24 hours', 'Past 2 days', 'Past week', 'Past month']);
});

test('years of experience: default 2, 0 to 30 in whole or half years', () => {
  const years = (v: unknown) => validateSettings({ queries: [on('Java')], datePosted: 'r86400', experienceYears: v });
  expect(defaultSettings().experienceYears).toBe(2);
  expect(years(undefined)).toMatchObject({ ok: true, settings: { experienceYears: 2 } });
  expect(years(3)).toMatchObject({ ok: true, settings: { experienceYears: 3 } });
  expect(years('1.5')).toMatchObject({ ok: true, settings: { experienceYears: 1.5 } });
  expect(years(0)).toMatchObject({ ok: true, settings: { experienceYears: 0 } });
  for (const bad of [-1, 31, 2.3, 'two', null, '', ' ']) expect(years(bad).ok, String(bad)).toBe(false);
});

test('the years setting changes which jobs match', () => {
  expect(analyzeExperience('3+ years of experience in Java', 2).verdict).toBe('no-match');
  expect(analyzeExperience('3+ years of experience in Java', 3).verdict).toBe('match');
  expect(analyzeExperience('1-3 years of experience in Java', 4).verdict).toBe('no-match');
});

test('search link keeps the query and sets India and the date filter', () => {
  const [query] = toSearchQueries([on(DEFAULT_QUERY_TEXTS[1])]);
  expect(query.id).toBe('Q1');
  const url = new URL(buildSearchUrl(query, 'r86400'));
  expect(url.searchParams.get('keywords')).toBe(DEFAULT_QUERY_TEXTS[1]);
  expect(url.searchParams.get('location')).toBe('India');
  expect(url.searchParams.get('f_TPR')).toBe('r86400');
});
````

### `tests/posted-date.spec.ts`

````ts
import { test, expect } from '@playwright/test';
import { buildPostedInfo, originalDateFromCareersPage, parseLinkedInPosted } from '../src/dates/posted-date';

// 9 Dec 2026, 12:00 in India.
const NOW = new Date('2026-12-09T06:30:00Z');

test('reads the posting time from the line under the title (real LinkedIn formats)', () => {
  const p = parseLinkedInPosted('Chennai, Tamil Nadu, India · 5 days ago · Over 100 people clicked apply', NOW)!;
  expect(p).toMatchObject({ text: '5 days ago', reposted: false, ago: '5 days ago' });
  expect(buildPostedInfo(p, null).display).toBe('4 Dec 2026 (5 days ago)');

  const h = parseLinkedInPosted('Bengaluru, Karnataka, India · 13 hours ago · Over 100 people clicked apply', NOW)!;
  expect(buildPostedInfo(h, null).display).toBe('8 Dec 2026 (13 hours ago)');

  const w = parseLinkedInPosted('India · 2 weeks ago · 40 applicants', NOW)!;
  expect(buildPostedInfo(w, null)).toMatchObject({ linkedinDate: '2026-11-25' });
});

test('reposted without an original date says so exactly', () => {
  const p = parseLinkedInPosted('Pune, Maharashtra, India · Reposted 2 days ago · 31 applicants', NOW)!;
  expect(p.reposted).toBe(true);
  expect(p.ago).toBe('2 days ago');
  expect(buildPostedInfo(p, null).display).toBe('Original date unknown (reposted 2 days ago)');
});

test('reposted with an original date from the careers page', () => {
  const p = parseLinkedInPosted('India · Reposted 14 hours ago · Over 100 people clicked apply', NOW)!;
  const info = buildPostedInfo(p, { display: '20 Nov 2026', how: 'job data', url: 'https://jobs.example.com/1' });
  expect(info.display).toBe('20 Nov 2026 — original date, from careers page (reposted 14 hours ago)');
  expect(info.original?.url).toBe('https://jobs.example.com/1');
});

test('no posting time on LinkedIn', () => {
  expect(parseLinkedInPosted('Chennai, Tamil Nadu, India · Over 100 applicants', NOW)).toBeNull();
  expect(buildPostedInfo(null, null).display).toBe('Unknown (LinkedIn showed no posting time)');
});

test('careers page: schema.org JobPosting datePosted wins', () => {
  const jsonLd = [
    '{"@context":"https://schema.org","@graph":[{"@type":"Organization"},{"@type":"JobPosting","title":"Dev","datePosted":"2026-11-20T10:00:00Z"}]}',
  ];
  expect(originalDateFromCareersPage('Posted on: 1 Dec 2026', jsonLd, NOW)).toMatchObject({ display: '20 Nov 2026' });
});

test('careers page: dates written in the text', () => {
  const read = (text: string) => originalDateFromCareersPage(text, [], NOW)?.display ?? null;
  expect(read('Job ID 123\nPosted on: 28 Nov 2026\nApply')).toBe('28 Nov 2026');
  expect(read('Date Posted\nNovember 28, 2026')).toBe('28 Nov 2026');
  expect(read('Posting Date: 2026-11-28')).toBe('28 Nov 2026');
  expect(read('Posted Date 28/11/2026')).toBe('28 Nov 2026');
  expect(read('Posted Date 03/11/2026')).toBe('03/11/2026 (as written)');
  expect(read('posted on\nPosted 30+ Days Ago')).toBe('30+ Days Ago (as written)'); // Workday style
  expect(read('Posted 30+ Days Ago')).toBe('30+ Days Ago (as written)');
  expect(read('Posted 3 Days Ago')).toBe('6 Dec 2026');
  expect(read('We have reposted this role. Salary: competitive')).toBe(null);
  expect(read('Posted on: 28 Nov 2030')).toBe(null); // future date is not a posting date
  expect(read('No dates here at all')).toBe(null);
});
````

### `tests/favorite-companies.spec.ts`

````ts
import { test, expect } from '@playwright/test';
import { FAVORITE_COMPANIES, favoriteCompany } from '../src/config/favorite-companies';

test('the whole list is there', () => {
  expect(FAVORITE_COMPANIES).toHaveLength(50);
});

test('common LinkedIn company names and aliases match, ignoring case', () => {
  const cases: [string, string][] = [
    ['Tata Consultancy Services', 'TCS'],
    ['TCS', 'TCS'],
    ['tcs', 'TCS'],
    ['UST', 'UST Global'],
    ['UST Global', 'UST Global'],
    ['HCLTech', 'HCLTech'],
    ['HCL Technologies', 'HCLTech'],
    ['HCL Tech', 'HCLTech'],
    ['Accenture in India', 'Accenture'],
    ['Deloitte India (Offices of the US)', 'Deloitte'],
    ['EY', 'EY'],
    ['Ernst & Young', 'EY'],
    ['PwC Acceleration Centers in India', 'PwC'],
    ['NielsenIQ', 'NielsenIQ (NIQ)'],
    ['NIQ', 'NielsenIQ (NIQ)'],
    ['LTIMindtree', 'LTIMindtree'],
    ['Make My Trip', 'MakeMyTrip'],
    ['NTT DATA, Inc.', 'NTT DATA'],
    ['Hewlett Packard Enterprise', 'Hewlett Packard'],
    ['Walmart Global Tech India', 'Walmart'],
    ['Amazon Development Centre India', 'Amazon'],
    ['KLA', 'KLA'],
    ['IBM India Pvt Ltd', 'IBM'],
    ['The Citi Group', 'Citi'],
  ];
  for (const [linkedin, expected] of cases) expect(favoriteCompany(linkedin), linkedin).toBe(expected);
});

test('Quest Global and Quess Corp stay separate', () => {
  expect(favoriteCompany('Quest Global')).toBe('Quest Global');
  expect(favoriteCompany('QuEST Global Engineering Services')).toBe('Quest Global');
  expect(favoriteCompany('Quess Corp Limited')).toBe('Quess Corp Limited');
  expect(favoriteCompany('Quess IT Staffing')).toBe('Quess Corp Limited');
  expect(favoriteCompany('Quest Diagnostics')).toBeNull();
});

test('look-alike names do not match', () => {
  for (const name of ['CitiusTech', 'Ustream', 'Infosysco', 'HCL Healthcare Inc', 'Rohde & Schwarz', 'Siemensx', 'Photonics Ltd', 'Expedite Labs']) {
    expect(favoriteCompany(name), name).toBeNull();
  }
});
````

### `tests/excel-report.spec.ts`

````ts
import { test, expect } from '@playwright/test';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import ExcelJS from 'exceljs';
import { buildResults, writeReports } from '../src/report/report-generator';
import { foundOnText, reportName } from '../src/report/report-name';
import { listReports, resolveReportPath } from '../src/report/report-library';
import type { JobRecord } from '../src/types';

test('report name is DayName_DD_Mon_YY_H-MM_AM in India time', () => {
  // 03:21 UTC = 8:51 AM in India, Wednesday 9 Dec 2026.
  expect(reportName(new Date('2026-12-09T03:21:00Z'))).toBe('Wednesday_09_Dec_26_8-51_AM');
  expect(reportName(new Date('2026-12-09T13:05:00Z'))).toBe('Wednesday_09_Dec_26_6-35_PM');
  expect(reportName(new Date('2026-09-01T06:30:00Z'))).toBe('Tuesday_01_Sep_26_12-00_PM');
  expect(foundOnText([{ query: 'Q1', page: 2 }, { query: 'Q3', page: 1 }])).toBe('Q1: page 2, Q3: page 1');
});

function job(id: string, company: string, verdict: 'match' | 'no-match' | 'unclear', page: number): JobRecord {
  return {
    jobId: id,
    title: `Java Developer ${id}`,
    company,
    location: 'Chennai, Tamil Nadu, India',
    url: `https://www.linkedin.com/jobs/view/${id}/`,
    queries: ['Q1'],
    foundOn: [{ query: 'Q1', page }],
    analysis: { verdict, reason: `reason ${id}`, requirements: [], evidence: '2+ years of Java' },
    posted: { linkedinText: '5 days ago', reposted: false, linkedinDate: '2026-12-04', original: null, display: '4 Dec 2026 (5 days ago)' },
    checkedAt: '2026-12-09T03:30:00Z',
  };
}

test('Excel report: named file, sheets, columns, page column, favorites, formulas', async () => {
  const base = await fs.mkdtemp(path.join(os.tmpdir(), 'ljf-report-'));
  try {
    const queries = [{ id: 'Q1', text: 'Angular AND Java' }];
    const jobs = [job('1', 'Tata Consultancy Services', 'match', 2), job('2', 'Acme Tech', 'match', 1), job('3', 'Zeta', 'no-match', 3), job('4', 'Infosys', 'unclear', 1)];
    const results = buildResults(jobs, [], queries);
    const data = { results, jobs, queries, datePosted: 'Past 24 hours', maxPagesPerQuery: 5, experienceYears: 3, startedAt: '2026-12-09T03:21:00Z', finishedAt: '2026-12-09T03:40:00Z' };

    const dir = await writeReports(base, data);
    expect(path.basename(dir)).toBe('Wednesday_09_Dec_26_8-51_AM');
    const files = (await fs.readdir(dir)).sort();
    expect(files).toEqual(['Wednesday_09_Dec_26_8-51_AM.xlsx', 'all-jobs.json', 'matches.csv', 'report.md', 'summary.json']);

    // A second run in the same minute gets its own folder.
    expect(path.basename(await writeReports(base, data))).toBe('Wednesday_09_Dec_26_8-51_AM_2');

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(path.join(dir, 'Wednesday_09_Dec_26_8-51_AM.xlsx'));
    expect(wb.worksheets.map(w => w.name)).toEqual(['Summary', 'Matches', 'Unclear', 'Unchecked', 'All jobs checked']);

    const matches = wb.getWorksheet('Matches')!;
    expect((matches.getRow(1).values as unknown[]).slice(1)).toEqual([
      'Job title',
      'Company',
      'Location',
      'Date posted',
      'LinkedIn job link',
      'Matched search queries',
      'Found on page',
      'Exact experience requirement from the description',
      'Favorite company',
    ]);
    const tcs = matches.getRow(2);
    expect(tcs.getCell(2).value).toBe('Tata Consultancy Services');
    expect(tcs.getCell(7).value).toBe('Q1: page 2');
    expect(tcs.getCell(9).value).toBe('TCS');
    expect((tcs.getCell(5).value as { hyperlink: string }).hyperlink).toBe('https://www.linkedin.com/jobs/view/1/');
    expect((tcs.getCell(1).fill as ExcelJS.FillPattern).fgColor?.argb).toBe('FFFFFBEB'); // favorite tint
    expect((matches.getRow(3).getCell(1).fill as ExcelJS.FillPattern | undefined)?.pattern ?? 'none').toBe('none'); // not a favorite
    expect(tcs.getCell(1).font?.name).toBe('Arial');

    const summary = wb.getWorksheet('Summary')!;
    expect(summary.getCell('A5').value).toEqual({ formula: 'COUNTA(Matches!A2:A5000)', result: 2 });
    expect(summary.getCell('B5').value).toEqual({ formula: 'COUNTIF(Matches!I2:I5000,"?*")', result: 1 });
    expect(summary.getCell('E5').value).toMatchObject({ result: 4 });

    const unclear = wb.getWorksheet('Unclear')!;
    expect(unclear.getRow(2).getCell(9).value).toBe('Infosys');

    const list = await listReports(base);
    expect(list.map(r => r.folder)).toContain('Wednesday_09_Dec_26_8-51_AM');
    expect(list[0].counts).toMatchObject({ matches: 2, favoriteMatches: 1, unclear: 1, checked: 4 });
  } finally {
    await fs.rm(base, { recursive: true, force: true });
  }
});

test('report paths cannot leave the reports folder', () => {
  const base = path.resolve('reports');
  expect(resolveReportPath(base, 'Wednesday_09_Dec_26_8-51_AM', 'report.md')).toBe(path.join(base, 'Wednesday_09_Dec_26_8-51_AM', 'report.md'));
  for (const [folder, file] of [['..', 'x.md'], ['a', '../b.md'], ['a/b', 'c.md'], ['a', '..'], ['a\\b', 'c.md'], ['a', 'c:md']]) {
    expect(resolveReportPath(base, folder, file), `${folder} / ${file}`).toBeNull();
  }
});
````
