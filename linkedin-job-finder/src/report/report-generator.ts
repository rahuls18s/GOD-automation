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
