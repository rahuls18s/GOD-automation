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
