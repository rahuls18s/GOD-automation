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
