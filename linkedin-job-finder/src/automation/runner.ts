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
