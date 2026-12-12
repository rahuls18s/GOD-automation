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
