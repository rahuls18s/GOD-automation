import { test, expect } from '@playwright/test';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import ExcelJS from 'exceljs';
import { buildResults, writeReports } from '../src/report/report-generator';
import { foundOnText, reportName } from '../src/report/report-name';
import { listReports, resolveReportPath } from '../src/report/report-library';
import type { JobRecord } from '../src/types';

test('report name is DayName_DD_Mon_YY_H-MM_AM in India time', () => {
  // 03:21 UTC = 8:51 AM in India, Wednesday 9 Dec 2026.
  expect(reportName(new Date('2026-12-09T03:21:00Z'))).toBe('Wednesday_09_Dec_26_8-51_AM');
  expect(reportName(new Date('2026-12-09T13:05:00Z'))).toBe('Wednesday_09_Dec_26_6-35_PM');
  expect(reportName(new Date('2026-09-01T06:30:00Z'))).toBe('Tuesday_01_Sep_26_12-00_PM');
  expect(foundOnText([{ query: 'Q1', page: 2 }, { query: 'Q3', page: 1 }])).toBe('Q1: page 2, Q3: page 1');
});

function job(id: string, company: string, verdict: 'match' | 'no-match' | 'unclear', page: number): JobRecord {
  return {
    jobId: id,
    title: `Java Developer ${id}`,
    company,
    location: 'Chennai, Tamil Nadu, India',
    url: `https://www.linkedin.com/jobs/view/${id}/`,
    queries: ['Q1'],
    foundOn: [{ query: 'Q1', page }],
    analysis: { verdict, reason: `reason ${id}`, requirements: [], evidence: '2+ years of Java' },
    posted: { linkedinText: '5 days ago', reposted: false, linkedinDate: '2026-12-04', original: null, display: '4 Dec 2026 (5 days ago)' },
    checkedAt: '2026-12-09T03:30:00Z',
  };
}

test('Excel report: named file, sheets, columns, page column, favorites, formulas', async () => {
  const base = await fs.mkdtemp(path.join(os.tmpdir(), 'ljf-report-'));
  try {
    const queries = [{ id: 'Q1', text: 'Angular AND Java' }];
    const jobs = [job('1', 'Tata Consultancy Services', 'match', 2), job('2', 'Acme Tech', 'match', 1), job('3', 'Zeta', 'no-match', 3), job('4', 'Infosys', 'unclear', 1)];
    const results = buildResults(jobs, [], queries);
    const data = { results, jobs, queries, datePosted: 'Past 24 hours', maxPagesPerQuery: 5, experienceYears: 3, startedAt: '2026-12-09T03:21:00Z', finishedAt: '2026-12-09T03:40:00Z' };

    const dir = await writeReports(base, data);
    expect(path.basename(dir)).toBe('Wednesday_09_Dec_26_8-51_AM');
    const files = (await fs.readdir(dir)).sort();
    expect(files).toEqual(['Wednesday_09_Dec_26_8-51_AM.xlsx', 'all-jobs.json', 'matches.csv', 'report.md', 'summary.json']);

    // A second run in the same minute gets its own folder.
    expect(path.basename(await writeReports(base, data))).toBe('Wednesday_09_Dec_26_8-51_AM_2');

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(path.join(dir, 'Wednesday_09_Dec_26_8-51_AM.xlsx'));
    expect(wb.worksheets.map(w => w.name)).toEqual(['Summary', 'Matches', 'Unclear', 'Unchecked', 'All jobs checked']);

    const matches = wb.getWorksheet('Matches')!;
    expect((matches.getRow(1).values as unknown[]).slice(1)).toEqual([
      'Job title',
      'Company',
      'Location',
      'Date posted',
      'LinkedIn job link',
      'Matched search queries',
      'Found on page',
      'Exact experience requirement from the description',
      'Favorite company',
    ]);
    const tcs = matches.getRow(2);
    expect(tcs.getCell(2).value).toBe('Tata Consultancy Services');
    expect(tcs.getCell(7).value).toBe('Q1: page 2');
    expect(tcs.getCell(9).value).toBe('TCS');
    expect((tcs.getCell(5).value as { hyperlink: string }).hyperlink).toBe('https://www.linkedin.com/jobs/view/1/');
    expect((tcs.getCell(1).fill as ExcelJS.FillPattern).fgColor?.argb).toBe('FFFFFBEB'); // favorite tint
    expect((matches.getRow(3).getCell(1).fill as ExcelJS.FillPattern | undefined)?.pattern ?? 'none').toBe('none'); // not a favorite
    expect(tcs.getCell(1).font?.name).toBe('Arial');

    const summary = wb.getWorksheet('Summary')!;
    expect(summary.getCell('A5').value).toEqual({ formula: 'COUNTA(Matches!A2:A5000)', result: 2 });
    expect(summary.getCell('B5').value).toEqual({ formula: 'COUNTIF(Matches!I2:I5000,"?*")', result: 1 });
    expect(summary.getCell('E5').value).toMatchObject({ result: 4 });

    const unclear = wb.getWorksheet('Unclear')!;
    expect(unclear.getRow(2).getCell(9).value).toBe('Infosys');

    const list = await listReports(base);
    expect(list.map(r => r.folder)).toContain('Wednesday_09_Dec_26_8-51_AM');
    expect(list[0].counts).toMatchObject({ matches: 2, favoriteMatches: 1, unclear: 1, checked: 4 });
  } finally {
    await fs.rm(base, { recursive: true, force: true });
  }
});

test('report paths cannot leave the reports folder', () => {
  const base = path.resolve('reports');
  expect(resolveReportPath(base, 'Wednesday_09_Dec_26_8-51_AM', 'report.md')).toBe(path.join(base, 'Wednesday_09_Dec_26_8-51_AM', 'report.md'));
  for (const [folder, file] of [['..', 'x.md'], ['a', '../b.md'], ['a/b', 'c.md'], ['a', '..'], ['a\\b', 'c.md'], ['a', 'c:md']]) {
    expect(resolveReportPath(base, folder, file), `${folder} / ${file}`).toBeNull();
  }
});
