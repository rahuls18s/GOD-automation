// The Excel report of one run: Summary, Matches, Unclear, Unchecked and All jobs checked.
// Design: Arial, gray text (no pure black), one blue accent for links, light header rows,
// thin light borders, and the interface's soft amber tint for favorite companies.
// Totals on the Summary sheet are formulas, so they stay right if you delete rows.
import ExcelJS from 'exceljs';
import type { SearchQuery } from '../config/search-config';
import type { JobRecord, RunResults, UncheckedItem } from '../types';
import { favoriteCompany } from '../config/favorite-companies';
import { experienceCell } from './report-generator';
import { foundOnText, reportTitleDate } from './report-name';

/** Tailwind colors, as Excel ARGB. */
const C = {
  text: 'FF111827', // gray-900
  muted: 'FF6B7280', // gray-500
  border: 'FFE5E7EB', // gray-200
  headerFill: 'FFF3F4F6', // gray-100
  headerLine: 'FFD1D5DB', // gray-300
  link: 'FF0A66C2', // interface primary
  favoriteFill: 'FFFFFBEB', // amber-50
  favoriteEdge: 'FFF59E0B', // amber-500
  favoriteText: 'FF92400E', // amber-800
  match: 'FF047857', // emerald-700
  unclear: 'FF92400E', // amber-800
  kpiFill: 'FFF9FAFB', // gray-50
};
const FONT = 'Arial';
const LAST_ROW = 5000; // formula ranges cover up to this row

export interface ExcelReportData {
  results: RunResults;
  jobs: JobRecord[];
  queries: SearchQuery[];
  datePosted: string;
  maxPagesPerQuery: number | null;
  /** Years of experience the run matched against; null for runs saved before this setting (2 was used). */
  experienceYears: number | null;
  startedAt: string;
  finishedAt: string;
  folder: string;
}

interface Column {
  header: string;
  width: number;
  /** Explains the column; shown as a note on the header cell. */
  note?: string;
}

function font(extra: Partial<ExcelJS.Font> = {}): Partial<ExcelJS.Font> {
  return { name: FONT, size: 10, color: { argb: C.text }, ...extra };
}

function link(text: string, url: string | null | undefined): ExcelJS.CellValue {
  return url ? { text, hyperlink: url, tooltip: url } : text;
}

/** A data sheet with a styled header, frozen first row and filter buttons. */
function dataSheet(wb: ExcelJS.Workbook, name: string, columns: Column[]): ExcelJS.Worksheet {
  const ws = wb.addWorksheet(name, {
    views: [{ state: 'frozen', ySplit: 1, showGridLines: false }],
    pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 },
  });
  ws.columns = columns.map(c => ({ width: c.width }));
  const header = ws.getRow(1);
  columns.forEach((c, i) => {
    const cell = header.getCell(i + 1);
    cell.value = c.header;
    cell.font = font({ bold: true, color: { argb: C.text } });
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: C.headerFill } };
    cell.border = { bottom: { style: 'medium', color: { argb: C.headerLine } } };
    cell.alignment = { vertical: 'middle', wrapText: true };
    if (c.note) cell.note = c.note;
  });
  header.height = 30;
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: columns.length } };
  return ws;
}

/** Adds one row: wrapped text, top aligned, thin light line under it; links in the accent color. */
function addRow(ws: ExcelJS.Worksheet, values: ExcelJS.CellValue[], favorite = false): ExcelJS.Row {
  const row = ws.addRow(values);
  row.eachCell({ includeEmpty: true }, (cell, col) => {
    const isLink = typeof cell.value === 'object' && cell.value !== null && 'hyperlink' in cell.value;
    cell.font = font(isLink ? { color: { argb: C.link }, underline: true } : {});
    cell.alignment = { vertical: 'top', wrapText: true };
    cell.border = { bottom: { style: 'thin', color: { argb: C.border } } };
    if (favorite) {
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: C.favoriteFill } };
      if (col === 1) cell.border = { ...cell.border, left: { style: 'thick', color: { argb: C.favoriteEdge } } };
    }
  });
  return row;
}

function emptyNote(ws: ExcelJS.Worksheet, text: string): void {
  const row = ws.addRow([text]);
  row.getCell(1).font = font({ italic: true, color: { argb: C.muted } });
}

function whatUnchecked(u: UncheckedItem): string {
  if (u.kind === 'job') return `Job: ${u.title ?? ''}`.trim();
  if (u.kind === 'careers-page') return `Careers page: ${u.title ?? ''}`.trim();
  if (u.kind === 'page') return `Results page ${u.page ?? ''}`.trim();
  return 'Whole search';
}

function summarySheet(wb: ExcelJS.Workbook, data: ExcelReportData): void {
  const ws = wb.addWorksheet('Summary', { views: [{ showGridLines: false }] });
  ws.columns = [{ width: 22 }, { width: 18 }, { width: 18 }, { width: 18 }, { width: 18 }, { width: 40 }];
  const { results, jobs } = data;
  const years = data.experienceYears ?? 2;

  ws.getCell('A1').value = 'LinkedIn job search';
  ws.getCell('A1').font = font({ size: 18, bold: true });
  ws.getCell('A2').value = `${reportTitleDate(new Date(data.startedAt))} · India · jobs that accept ${years} years of experience`;
  ws.getCell('A2').font = font({ color: { argb: C.muted } });
  ws.getRow(1).height = 28;

  // Key numbers. Formulas count the rows of the other sheets; the cached result shows before Excel recalculates.
  const kpis: [string, string, number][] = [
    ['Matches', `COUNTA(Matches!A2:A${LAST_ROW})`, results.matches.length],
    ['Favorite matches', `COUNTIF(Matches!I2:I${LAST_ROW},"?*")`, results.matches.filter(m => m.favorite).length],
    ['Unclear', `COUNTA(Unclear!A2:A${LAST_ROW})`, results.unclear.length],
    ['Unchecked', `COUNTA(Unchecked!A2:A${LAST_ROW})`, results.unchecked.length],
    ['Jobs checked', `COUNTA('All jobs checked'!A2:A${LAST_ROW})`, jobs.length],
  ];
  kpis.forEach(([label, formula, value], i) => {
    const top = ws.getCell(4, i + 1);
    const num = ws.getCell(5, i + 1);
    top.value = label.toUpperCase();
    top.font = font({ size: 8, bold: true, color: { argb: C.muted } });
    num.value = { formula, result: value };
    num.font = font({ size: 20, bold: true, color: { argb: i === 0 ? C.match : i === 1 ? C.favoriteText : C.text } });
    num.numFmt = '0';
    for (const cell of [top, num]) {
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: i === 1 ? C.favoriteFill : C.kpiFill } };
      cell.alignment = { vertical: 'middle', indent: 1 };
    }
  });
  ws.getRow(5).height = 34;

  const heading = (row: number, text: string) => {
    const cell = ws.getCell(row, 1);
    cell.value = text;
    cell.font = font({ size: 12, bold: true });
    cell.border = { bottom: { style: 'thin', color: { argb: C.headerLine } } };
  };
  heading(7, 'Run details');
  const details: [string, string][] = [
    ['Started', reportTitleDate(new Date(data.startedAt))],
    ['Finished', reportTitleDate(new Date(data.finishedAt))],
    ['Date posted filter', data.datePosted || 'Past 24 hours'],
    ['Pages per search', data.maxPagesPerQuery ? `Up to ${data.maxPagesPerQuery} (25 jobs a page)` : '—'],
    ['Location', 'India'],
    ['Your experience', `${years} years${data.experienceYears === null ? ' (older run: always 2)' : ''}`],
    ['Experience rule', `Match = every required experience figure accepts ${years} years`],
    ['Report folder', data.folder],
  ];
  details.forEach(([label, value], i) => {
    const r = 8 + i;
    ws.getCell(r, 1).value = label;
    ws.getCell(r, 1).font = font({ color: { argb: C.muted } });
    ws.mergeCells(r, 2, r, 6);
    ws.getCell(r, 2).value = value;
    ws.getCell(r, 2).font = font();
  });

  const qStart = 8 + details.length + 1;
  heading(qStart, 'Search queries');
  data.queries.forEach((q, i) => {
    const r = qStart + 1 + i;
    ws.getCell(r, 1).value = q.id;
    ws.getCell(r, 1).font = font({ bold: true, color: { argb: C.link } });
    ws.mergeCells(r, 2, r, 6);
    ws.getCell(r, 2).value = q.text;
    ws.getCell(r, 2).font = font({ name: 'Consolas' });
    ws.getCell(r, 2).alignment = { wrapText: true, vertical: 'top' };
    ws.getRow(r).height = Math.min(120, 15 * Math.ceil(q.text.length / 95));
  });

  const legendRow = qStart + data.queries.length + 2;
  ws.getCell(legendRow, 1).value = 'How to read';
  ws.getCell(legendRow, 1).font = font({ bold: true, color: { argb: C.muted } });
  const notes = [
    'Amber rows = one of your favorite companies (also named in the "Favorite company" column).',
    'Date posted comes from LinkedIn\'s relative time ("5 days ago"), so it is approximate. For reposted jobs the original date is taken from the employer\'s careers page when it shows one.',
    '"Found on page" = the LinkedIn results page where each search found the job.',
    `Unclear jobs did not clearly say whether ${years} years is accepted; they are not counted as matches.`,
  ];
  notes.forEach((text, i) => {
    const r = legendRow + 1 + i;
    ws.mergeCells(r, 1, r, 6);
    ws.getCell(r, 1).value = text;
    ws.getCell(r, 1).font = font({ size: 9, color: { argb: C.muted } });
    ws.getCell(r, 1).alignment = { wrapText: true, vertical: 'top' };
    ws.getRow(r).height = text.length > 110 ? 26 : 14;
  });
}

/** Builds the workbook and saves it to `filePath`. */
export async function writeExcelReport(filePath: string, data: ExcelReportData): Promise<void> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'LinkedIn Job Finder';
  wb.created = new Date(data.finishedAt);
  const queryNote = 'IDs of the searches that found this job. The full query text is on the Summary sheet.';

  summarySheet(wb, data);

  // Matches: the 6 columns you asked for, plus Date posted, Found on page and Favorite company.
  const matches = dataSheet(wb, 'Matches', [
    { header: 'Job title', width: 34 },
    { header: 'Company', width: 24 },
    { header: 'Location', width: 24 },
    { header: 'Date posted', width: 30, note: 'From LinkedIn\'s relative time (approximate). Reposted jobs: original date from the careers page when found (cell links to it).' },
    { header: 'LinkedIn job link', width: 16 },
    { header: 'Matched search queries', width: 14, note: queryNote },
    { header: 'Found on page', width: 18, note: 'LinkedIn results page where each search found the job.' },
    { header: 'Exact experience requirement from the description', width: 60 },
    { header: 'Favorite company', width: 18 },
  ]);
  if (data.results.matches.length === 0) emptyNote(matches, 'No matching jobs in this run.');
  for (const m of data.results.matches) {
    addRow(
      matches,
      [
        m.title,
        m.company,
        m.location,
        link(m.posted, m.postedUrl),
        link('Open job', m.link),
        m.queries.join(', '),
        foundOnText(m.foundOn),
        experienceCell(m),
        m.favorite ?? '',
      ],
      Boolean(m.favorite),
    );
  }

  const unclear = dataSheet(wb, 'Unclear', [
    { header: 'Job title', width: 34 },
    { header: 'Company', width: 24 },
    { header: 'Date posted', width: 30 },
    { header: 'LinkedIn job link', width: 16 },
    { header: 'Matched search queries', width: 14, note: queryNote },
    { header: 'Found on page', width: 18 },
    { header: 'Why it is unclear', width: 60 },
    { header: 'Careers page', width: 16 },
    { header: 'Favorite company', width: 18 },
  ]);
  if (data.results.unclear.length === 0) emptyNote(unclear, 'No unclear jobs in this run.');
  for (const u of data.results.unclear) {
    addRow(
      unclear,
      [
        u.title,
        u.company,
        u.posted,
        link('Open job', u.link),
        u.queries.join(', '),
        foundOnText(u.foundOn),
        u.reason,
        u.careersUrl ? link('Open careers page', u.careersUrl) : '',
        u.favorite ?? '',
      ],
      Boolean(u.favorite),
    );
  }

  const unchecked = dataSheet(wb, 'Unchecked', [
    { header: 'Search', width: 12 },
    { header: 'What', width: 44 },
    { header: 'Page', width: 8 },
    { header: 'Link', width: 16 },
    { header: 'Reason', width: 60 },
  ]);
  if (data.results.unchecked.length === 0) emptyNote(unchecked, 'Nothing unchecked: every page and job loaded.');
  for (const u of data.results.unchecked) {
    addRow(unchecked, [u.query, whatUnchecked(u), u.page ?? '', u.url ? link('Open', u.url) : '', u.reason]);
  }

  const all = dataSheet(wb, 'All jobs checked', [
    { header: 'Job title', width: 34 },
    { header: 'Company', width: 24 },
    { header: 'Location', width: 24 },
    { header: 'Result', width: 11 },
    { header: 'Date posted', width: 30 },
    { header: 'LinkedIn job link', width: 16 },
    { header: 'Matched search queries', width: 14, note: queryNote },
    { header: 'Found on page', width: 18 },
    { header: 'Reason', width: 60 },
  ]);
  const order = { match: 0, unclear: 1, 'no-match': 2 } as const;
  const sorted = [...data.jobs].sort((a, b) => order[a.analysis.verdict] - order[b.analysis.verdict]);
  if (sorted.length === 0) emptyNote(all, 'No jobs were checked in this run.');
  for (const j of sorted) {
    const verdict = j.analysis.verdict === 'match' ? 'Match' : j.analysis.verdict === 'unclear' ? 'Unclear' : 'No match';
    const row = addRow(
      all,
      [
        j.title,
        j.company,
        j.location,
        verdict,
        j.posted?.display ?? '',
        link('Open job', j.url),
        j.queries.join(', '),
        foundOnText(j.foundOn ?? []),
        j.analysis.reason,
      ],
      Boolean(favoriteCompany(j.company)),
    );
    const color = verdict === 'Match' ? C.match : verdict === 'Unclear' ? C.unclear : C.muted;
    row.getCell(4).font = font({ bold: verdict !== 'No match', color: { argb: color } });
  }

  await wb.xlsx.writeFile(filePath);
}
