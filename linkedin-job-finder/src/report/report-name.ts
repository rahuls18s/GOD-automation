// Names for the report of each run, in India time, e.g. "Wednesday_09_Dec_26_8-51_AM".
// Windows does not allow ":" in file names, so the time uses "-" (8-51 = 8:51).
import type { FoundOn } from '../types';

function partsOf(date: Date): Record<string, string> {
  const format = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata',
    weekday: 'long',
    day: '2-digit',
    month: 'short',
    year: '2-digit',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
  return Object.fromEntries(format.formatToParts(date).map(p => [p.type, p.value]));
}

/** "Wednesday_09_Dec_26_8-51_AM" */
export function reportName(date: Date): string {
  const p = partsOf(date);
  return `${p.weekday}_${p.day}_${p.month}_${p.year}_${p.hour}-${p.minute}_${p.dayPeriod.toUpperCase()}`;
}

/** "Wednesday, 09 Dec 2026, 8:51 AM" for headings. */
export function reportTitleDate(date: Date): string {
  const p = partsOf(date);
  const year = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Kolkata', year: 'numeric' }).format(date);
  return `${p.weekday}, ${p.day} ${p.month} ${year}, ${p.hour}:${p.minute} ${p.dayPeriod.toUpperCase()}`;
}

/** "Q1: page 2, Q3: page 1" */
export function foundOnText(foundOn: FoundOn[]): string {
  return foundOn.map(f => `${f.query}: page ${f.page}`).join(', ');
}
