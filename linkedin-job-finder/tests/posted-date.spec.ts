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
