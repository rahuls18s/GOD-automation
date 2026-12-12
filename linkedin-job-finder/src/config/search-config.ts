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
