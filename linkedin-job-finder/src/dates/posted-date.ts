// Posting dates. LinkedIn shows only relative times ("5 days ago", "Reposted 14 hours ago"),
// so the date is worked out from that. For a reposted job the original date is looked for
// on the employer's careers page. No browser needed, so this is unit tested.

export interface LinkedInPosted {
  /** The text as LinkedIn showed it, e.g. "Reposted 2 days ago". */
  text: string;
  reposted: boolean;
  /** "2 days ago" (without "Reposted"). */
  ago: string;
  /** Date worked out from the relative time, or null if it could not be. */
  date: Date | null;
}

export interface CareersPostedDate {
  /** Date as shown in the table, e.g. "28 Nov 2026". */
  display: string;
  /** Where on the page it was found. */
  how: string;
}

export interface PostedInfo {
  linkedinText: string | null;
  reposted: boolean;
  /** Date from LinkedIn's relative time (YYYY-MM-DD), approximate. */
  linkedinDate: string | null;
  /** Original date from the careers page, for reposted jobs. */
  original: (CareersPostedDate & { url: string }) | null;
  /** Text for the "Date posted" column. */
  display: string;
}

const UNIT_MS: Record<string, number> = {
  second: 1_000,
  minute: 60_000,
  hour: 3_600_000,
  day: 86_400_000,
  week: 7 * 86_400_000,
  month: 30 * 86_400_000,
  year: 365 * 86_400_000,
};

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** "8 Dec 2026", in India time. */
export function formatDate(date: Date): string {
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
}

const isoDay = (date: Date) => date.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

const RELATIVE = /\b(\d+|an?|one)\+?\s*(second|minute|hour|day|week|month|year)s?\s+ago\b/i;

/** Date for a relative time such as "3 days ago", "an hour ago", "today", "yesterday". */
function relativeDate(text: string, now: Date): Date | null {
  if (/\b(just now|today)\b/i.test(text)) return now;
  if (/\byesterday\b/i.test(text)) return new Date(now.getTime() - UNIT_MS.day);
  const m = RELATIVE.exec(text);
  if (!m || text.includes('+')) return null; // "30+ days ago" is not a date
  const amount = /^\d+$/.test(m[1]) ? Number(m[1]) : 1;
  return new Date(now.getTime() - amount * UNIT_MS[m[2].toLowerCase()]);
}

/**
 * Finds the posting time in LinkedIn's line under the job title, e.g.
 * "Chennai, Tamil Nadu, India · Reposted 14 hours ago · Over 100 people clicked apply".
 */
export function parseLinkedInPosted(text: string | null | undefined, now = new Date()): LinkedInPosted | null {
  if (!text) return null;
  const part = text
    .split('·')
    .map(s => s.trim())
    .find(s => RELATIVE.test(s) || /^(reposted\s+)?(just now|today|yesterday)$/i.test(s) || /^(re)?posted\b/i.test(s));
  if (!part) return null;
  const reposted = /^reposted\b/i.test(part);
  const ago = part.replace(/^(re)?posted\s*(on\s*)?/i, '').trim();
  return { text: part, reposted, ago, date: relativeDate(ago, now) };
}

/** Builds a date from parts; null if impossible or in the future. */
function makeDate(year: number, month: number, day: number, now: Date): Date | null {
  if (year < 100) year += 2000;
  const d = new Date(Date.UTC(year, month, day, 6)); // 06:00 UTC = midday in India
  if (d.getUTCMonth() !== month || d.getUTCDate() !== day) return null;
  if (d.getTime() > now.getTime() + UNIT_MS.day) return null;
  return d;
}

const monthIndex = (name: string) => MONTHS.indexOf(name.slice(0, 3).toLowerCase());

/** Reads one written date. Returns the display text, or null when it is not a date. */
function readDate(raw: string, now: Date): string | null {
  const s = raw.trim();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s);
  if (m) {
    const d = makeDate(+m[1], +m[2] - 1, +m[3], now);
    return d ? formatDate(d) : null;
  }
  m = /^(\d{1,2})[\s\-./]+([A-Za-z]{3,9})[\s\-.,/]+(\d{2,4})\b/.exec(s); // 28 Nov 2026, 28-Nov-26
  if (m && monthIndex(m[2]) !== -1) {
    const d = makeDate(+m[3], monthIndex(m[2]), +m[1], now);
    return d ? formatDate(d) : null;
  }
  m = /^([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})\b/.exec(s); // Nov 28, 2026
  if (m && monthIndex(m[1]) !== -1) {
    const d = makeDate(+m[3], monthIndex(m[1]), +m[2], now);
    return d ? formatDate(d) : null;
  }
  m = /^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4})\b/.exec(s); // 28/11/2026 or 11/28/2026
  if (m) {
    const [a, b, y] = [+m[1], +m[2], +m[3]];
    if (a > 12) {
      const d = makeDate(y, b - 1, a, now);
      return d ? formatDate(d) : null;
    }
    if (b > 12) {
      const d = makeDate(y, a - 1, b, now);
      return d ? formatDate(d) : null;
    }
    // Could be day/month or month/day: show it exactly as written.
    return makeDate(y, b - 1, a, now) || makeDate(y, a - 1, b, now) ? `${m[0]} (as written)` : null;
  }
  const rel = relativeDate(s.slice(0, 30), now);
  if (rel) return formatDate(rel);
  if (/^\d+\+\s*days?\s+ago/i.test(s)) return `${s.match(/^\d+\+\s*days?\s+ago/i)![0]} (as written)`;
  return null;
}

/** Walks JSON-LD for a JobPosting's datePosted. */
function jsonLdDatePosted(blocks: string[]): string | null {
  const visit = (node: unknown): string | null => {
    if (!node || typeof node !== 'object') return null;
    if (Array.isArray(node)) {
      for (const n of node) {
        const found = visit(n);
        if (found) return found;
      }
      return null;
    }
    const obj = node as Record<string, unknown>;
    const type = obj['@type'];
    const isJob = type === 'JobPosting' || (Array.isArray(type) && type.includes('JobPosting'));
    if (isJob && typeof obj.datePosted === 'string') return obj.datePosted;
    return visit(obj['@graph']);
  };
  for (const block of blocks) {
    try {
      const found = visit(JSON.parse(block));
      if (found) return found;
    } catch {
      // Broken JSON-LD on the careers site: skip it.
    }
  }
  return null;
}

const DATE_LABEL =
  /\b(date posted|posted date|posting date|posted on|job posted on|job posted|publish(?:ed)? (?:date|on)|published|date published|opening date|posted)\b\s*[:\-–]?\s*/i;

/**
 * The original posting date on an employer's careers page: first the page's job data
 * (schema.org JobPosting "datePosted", used by Workday, Avature, Greenhouse and others),
 * then a "Posted on / Date posted / Posting date" line in the text.
 */
export function originalDateFromCareersPage(text: string, jsonLd: string[], now = new Date()): CareersPostedDate | null {
  const fromData = jsonLdDatePosted(jsonLd);
  if (fromData) {
    const shown = readDate(fromData, now);
    if (shown) return { display: shown, how: 'job data on the careers page' };
  }
  const lines = text.split('\n').map(s => s.trim()).filter(Boolean);
  for (let i = 0; i < lines.length; i++) {
    const m = DATE_LABEL.exec(lines[i]);
    if (!m) continue;
    const after = lines[i].slice(m.index + m[0].length);
    // The date is either on the same line ("Posted on: 28 Nov 2026") or the next ("Date posted" / "28 Nov 2026").
    for (const candidate of [after, after ? '' : lines[i + 1] ?? '']) {
      if (!candidate) continue;
      const shown = readDate(candidate, now);
      if (shown) return { display: shown, how: `"${lines[i].slice(0, 60)}${after ? '' : ' ' + candidate.slice(0, 30)}"` };
    }
  }
  return null;
}

/** The "Date posted" cell. */
export function buildPostedInfo(
  linkedin: LinkedInPosted | null,
  original: (CareersPostedDate & { url: string }) | null,
): PostedInfo {
  const base = {
    linkedinText: linkedin?.text ?? null,
    reposted: linkedin?.reposted ?? false,
    linkedinDate: linkedin?.date ? isoDay(linkedin.date) : null,
    original: null as PostedInfo['original'],
  };
  if (!linkedin) return { ...base, display: 'Unknown (LinkedIn showed no posting time)' };
  if (linkedin.reposted) {
    if (original) {
      return { ...base, original, display: `${original.display} — original date, from careers page (reposted ${linkedin.ago})` };
    }
    return { ...base, display: `Original date unknown (reposted ${linkedin.ago})` };
  }
  return { ...base, display: linkedin.date ? `${formatDate(linkedin.date)} (${linkedin.ago})` : linkedin.ago };
}
