# LinkedIn Job Finder

Finds LinkedIn jobs in India (Date posted: Past 24 hours by default) whose description accepts **your years of experience** (a setting, default 2).
When LinkedIn does not state the experience, it reads the employer's careers page behind the **Apply ↗** button.
It only **reads** jobs. It never clicks Apply, Save or Easy Apply, and never sends anything. You apply yourself.

## One-command setup on a new Windows PC

`GOD-setup.cmd` in the top folder does everything: checks Node.js and Chrome (offers to install them), installs the packages,
runs the type check and tests, and starts the tool. Double-click it, or in PowerShell in the top folder:

```powershell
.\GOD-setup.cmd
```

The step-by-step guide for a new user is at the top of that file (`.\GOD-setup.cmd --help` prints it).

## Quick setup (one script)

`tools/setup.sh` does the whole setup in one go. It checks Node.js (20 or newer), npm and Google Chrome, and installs the packages
(never `audit fix --force`). It also makes sure exceljs is 4.4.0 and runs the type check and the 72 tests, then tells you how to start.
It keeps your settings, reports and login. Run it in **Git Bash** (comes with Git for Windows) from any folder:

```bash
bash "/c/Users/rahul/Claude/GOD automations/linkedin-job-finder/tools/setup.sh"            # set up and test
bash "/c/Users/rahul/Claude/GOD automations/linkedin-job-finder/tools/setup.sh" --start    # ...then start the tool
bash "/c/Users/rahul/Claude/GOD automations/linkedin-job-finder/tools/setup.sh" --no-tests # skip type check and tests
```

From PowerShell, `bash tools/setup.sh` in the project folder works too, if Git Bash's `bash` is on your PATH.

## Run it (Windows PowerShell)

Run these from the `linkedin-job-finder` folder.

```powershell
cd "C:\Users\rahul\Claude\GOD automations\linkedin-job-finder"
```

Install the packages (first time only):

```powershell
npm install
```

Optional. The tool uses your installed Google Chrome. If Chrome is missing, install Playwright's own browser:

```powershell
npx playwright install chromium
```

Optional. Run the unit tests (72 tests, no browser needed):

```powershell
npm test
```

Start the interface (it opens http://127.0.0.1:3210 in your browser):

```powershell
npm start
```

If port 3210 is busy:

```powershell
$env:PORT=3211; npm start
```

Stop the tool with **Ctrl+C** in the PowerShell window.

## How to use

1. Optional: in **Search settings**, edit the queries (one LinkedIn search per box, **+ Add query**, **Remove**), turn a query **On/Off**
   (Off keeps it in the list but skips it; at least one must be on; numbers stay the same, so with Q2 off the run does Q1 and Q3), and pick **Date posted**
   (Past 24 hours, Past 2 days, Past week, Past month; default Past 24 hours), **Pages per search** (default 5, 1–40; 25 jobs a page)
   and **Your experience (years)** (default 2; 0–30, half years allowed, e.g. 2.5).
   Click **Save settings**. **Restore defaults** brings back the 3 default queries, Past 24 hours and 5 pages.
   Settings are saved in `settings.json` and locked while a search runs.
2. Click **Start Automation**. A separate Chrome window opens on LinkedIn.
3. Log in to LinkedIn in that window yourself. The tool never types your password.
   The login is saved in the `browser-profile` folder, so next time you may already be logged in.
4. Click **I'm logged in — start searching**. The saved settings are used, and all searches run one by one in that same window.
5. Watch the progress: steps 1-2-3 at the top, the status pill, a progress bar over the searches, elapsed time, page, job number,
   jobs checked and matches. The browser tab title shows the match count, e.g. `(3) Searching`.
6. If LinkedIn shows a security check, the tool **pauses** (orange). Solve it yourself in the Chrome window, then click **Resume**.
7. Matches appear in **Results** as soon as they are found (new rows flash green). Use the tabs **Matches / Unclear / Unchecked / Queries of this run**,
   the **company list** (All companies, or one company; favorites first, with counts), the filter box (title, company, place… or type `favorite`), **Show more** for long experience text, and **Download CSV**.
   Jobs from your **favorite companies** have a soft gold row and a **★ Favorite** label (see below).
   When the run ends, **Open Excel report**, **Open folder** and **All reports →** appear under Results.

## Reports

Every run is saved in its own folder, named by the day and time it started (India time), for example
`reports\Wednesday_09_Dec_26_8-51_AM\`. Windows does not allow `:` in file names, so `8-51` means 8:51.
If two runs start in the same minute, the second gets `_2`.

- `Wednesday_09_Dec_26_8-51_AM.xlsx` – **the main report** (Arial, light header row, filters, frozen header):
  - **Summary** – match, favorite, unclear, unchecked and checked counts (formulas), run details, search queries
  - **Matches** – Job title, Company, Location, Date posted, LinkedIn job link (clickable), Matched search queries,
    **Found on page** (e.g. `Q1: page 2, Q3: page 1`), Exact experience requirement, Favorite company. Favorite rows are amber.
  - **Unclear**, **Unchecked**, **All jobs checked** (every job with Match / Unclear / No match and the reason)
- `matches.csv` – the matches only (also has Found on page)
- `report.md` – matches, unchecked items, unclear jobs, query list
- `all-jobs.json` – every job checked, with the reason for its result
- `summary.json` – counts for the Reports page

The **Reports** page (top right, or http://127.0.0.1:3210/reports) lists every run, newest first, with its counts.
Each row has **Open in Excel** (opens the file on this PC), **Download**, **Open folder**, and links to the CSV, text and JSON files.
Runs saved before Excel reports existed show **Create Excel file**, which builds the Excel file from their saved data
(their Date posted and Found on page say "Not recorded").

The matches table in the interface also shows the page on each query badge, e.g. `Q1 · p2`.

**Stop** ends the run after the current step. The results found so far are still saved.

## What each search does

- Opens LinkedIn Jobs search with the query text exactly as written, location **India**, and the chosen **Date posted** (default Past 24 hours).
- Checks that the Date posted filter is really on. If it is not, sets it from the filter menu and checks again.
- Scrolls the results list to load every card, opens each job, clicks **… more**, and reads the full description.
- Clicks **Next** up to the **Pages per search** limit (default 5). It stops sooner when there is no Next button or a page has no jobs.
- A page or description that fails to load is retried once. If it fails again, it goes into the **Unchecked** list.
- A job found by several queries appears once, with all its queries listed.

## When LinkedIn does not state the experience

If the LinkedIn description has no required experience (none at all, or only "preferred"), and the job has an
**Apply ↗** button ("Apply on company website", not Easy Apply), the tool:

1. Takes the careers page address from that button's link. It does **not** click Apply on LinkedIn, so LinkedIn never asks "Did you apply?".
2. Opens it in a new tab and reads the text (also inside frames). It never clicks, fills a form, accepts cookies or applies.
3. If the link lands on an application step (for example `.../ApplicationMethods` or `.../apply`), it also reads the matching job-description page (`.../JobDetail` or the address without `/apply`).
4. Uses the page only if the job title is on it (so a sign-in page or a general jobs list is ignored), then applies the same 2-year rule.
5. Closes the tab and goes back to the LinkedIn tab.

Matches found this way say **From careers page** with the link in the experience column. If the careers page fails to load (after one retry),
the job goes into the Unchecked list as "careers page". Switch this off with `CAREERS_PAGE_SETTINGS.enabled = false` in `src/config/search-config.ts`.

## Date posted column

LinkedIn shows only a relative time under the job title, for example `5 days ago` or `Reposted 14 hours ago`. The tool turns it into a date:

| LinkedIn shows | Date posted column |
|---|---|
| `5 days ago` | `4 Dec 2026 (5 days ago)` (approximate, from LinkedIn's relative time) |
| `Reposted 2 days ago`, original date found | `20 Nov 2026 — original date, from careers page (reposted 2 days ago)` + link |
| `Reposted 2 days ago`, original date not found | `Original date unknown (reposted 2 days ago)` |

For a reposted **match**, the tool opens the employer's job page (the Apply ↗ link, same way as the experience check) and looks for the
original date: first the page's job data (schema.org `datePosted`, used by Workday, Avature, Greenhouse and others), then a line such as
"Posted on", "Date posted" or "Posting date". Dates like `03/11/2026` that could be day/month or month/day are shown "as written".
Easy Apply jobs have no careers page, so their original date stays unknown. The column is also in `matches.csv` and `report.md`.

## Favorite companies

The 50 companies you gave are in `src/config/favorite-companies.ts`. Matching ignores case, spacing and punctuation and checks the start
of LinkedIn's company name, so "Tata Consultancy Services" = TCS, "UST" = UST Global, "HCL Technologies" / "HCL Tech" = HCLTech,
"Accenture in India" = Accenture. Whole words only: Quest Global and Quess Corp Limited stay separate, and "CitiusTech" is not Citi.
To add a company or another name for it, add a line to that file. `matches.csv` has a "Favorite company" column and `report.md` marks them with ★.

## Experience rule

A job is a **match** only if **every** required experience figure (overall and skill-specific) accepts **your years of experience** (Search settings, default 2). The examples below are for 2 years.

| Description says | Result |
|---|---|
| 2 years, 2+, 1–3, 2–4, at least 2, up to 3, 0–2 | match |
| 3+, 3–5, 1 year max, less than 2, more than 2 | not a match |
| 3+ years overall with 2 years Angular | not a match (3+ fails) |
| no years stated, or only "preferred" years | careers page checked; if it still has none → unclear, left out |

"Preferred / nice to have / a plus" figures do not count as required. Degree years, bonds and company facts ("20 years in business") are ignored.
Unclear jobs are listed separately in the interface and `report.md`, so you can check them yourself.

## Change the searches

Use **Search settings** in the interface for the queries, Date posted and pages per search.
The defaults are in `src/config/search-config.ts` (`DEFAULT_QUERY_TEXTS`, `DEFAULT_DATE_POSTED`, `DEFAULT_MAX_PAGES`); other options there: `SEARCH_SETTINGS` (location, years, delays)
and `CAREERS_PAGE_SETTINGS`.

## Folder layout

```
linkedin-job-finder/
├─ package.json              scripts: start, test, typecheck
├─ tsconfig.json
├─ playwright.config.ts      unit test settings
├─ README.md
├─ DESIGN-SYSTEM.md          interface tokens, components, usability rules
├─ public/                   the local web interface
│  ├─ index.html            Search page
│  ├─ app.js                controls, live status, results tabs/filter, settings editor
│  ├─ reports.html          Reports page: every saved run
│  ├─ reports.js            Reports page: list, open in Excel, download
│  └─ styles.css            design system: tokens and components (light and dark)
├─ src/
│  ├─ server.ts              local web server + API (127.0.0.1 only)
│  ├─ types.ts               shared types
│  ├─ config/
│  │  ├─ search-config.ts    default queries, Date posted options, location, delays
│  │  ├─ user-settings.ts    load / check / save settings.json
│  │  └─ favorite-companies.ts  your favorite companies and their other names
│  ├─ dates/
│  │  └─ posted-date.ts      LinkedIn posting time, original date from careers page
│  ├─ careers/
│  │  ├─ careers-page.ts     opens a careers page in a new tab and reads its text
│  │  └─ careers-text.ts     Apply-link decoding, job-detail address, title check
│  ├─ linkedin/
│  │  ├─ locators.ts         LinkedIn selectors and texts
│  │  ├─ browser-helpers.ts  read-only script that runs in the LinkedIn tab
│  │  └─ linkedin-page.ts    page actions: search, filter, scroll, open job, next page
│  ├─ matching/
│  │  └─ experience-matcher.ts  the 2-years rule
│  ├─ report/
│  │  ├─ report-generator.ts    builds results; saves each run's folder
│  │  ├─ excel-report.ts       the Excel report (sheets, styles, formulas)
│  │  ├─ report-name.ts        names like Wednesday_09_Dec_26_8-51_AM
│  │  └─ report-library.ts     lists saved runs, safe file paths, Excel for older runs
│  └─ automation/
│     └─ runner.ts           runs all searches, retries, pause/resume/stop
├─ tools/
│  └─ setup.sh              one-step setup: checks Node + Chrome, npm install, tests (Git Bash)
├─ tests/
│  ├─ experience-matcher.spec.ts
│  ├─ careers-text.spec.ts
│  ├─ user-settings.spec.ts
│  ├─ posted-date.spec.ts
│  ├─ favorite-companies.spec.ts
│  └─ excel-report.spec.ts
├─ settings.json             created when you save settings (queries, Date posted, pages per search)
├─ browser-profile/          created on first run: your LinkedIn login (keep private)
└─ reports/                  created on first run: one folder per run, e.g. Wednesday_09_Dec_26_8-51_AM
```

## npm audit warnings

Do not run `npm audit fix --force`. It replaces exceljs 4.4.0 with a very old version (1.7.0 or older), and the Excel report stops working.
`package.json` pins exceljs to 4.4.0 and uses `overrides` to pull in fixed versions of `unzipper` and `uuid`.
What `npm audit` still shows is 5 lines for one moderate `glob` issue. It is about ignore patterns when searching folders,
which this tool never does: exceljs only zips the report it builds in memory. If you ran it by mistake: `npm install exceljs@4.4.0 --save-exact`.

The `allow-scripts` warning about esbuild can be ignored. `npm start` works without that install script.

## Safety notes

- `browser-profile\` holds your LinkedIn session. Never share or upload it. Delete it to log out the tool.
- The tool only reads pages, on LinkedIn and on careers sites. It does not solve CAPTCHAs or security checks; it waits for you.
- It waits 1.5 s between jobs and 3 s between pages (`SEARCH_SETTINGS`) to stay gentle. Automated use may still be against LinkedIn's terms; use it for your own job search at your own risk.
- LinkedIn changes its page often. If cards or descriptions stop being found, update `src/linkedin/locators.ts`.
- LinkedIn's new AI job search may not apply Boolean operators (AND, OR, NOT) strictly. The tool sends the text exactly as written, and the experience rule still filters every job.
