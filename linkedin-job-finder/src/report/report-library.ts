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
