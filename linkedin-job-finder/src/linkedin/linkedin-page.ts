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
