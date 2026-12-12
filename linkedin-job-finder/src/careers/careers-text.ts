// Small text helpers for the careers-page check. No browser needed, so they are unit tested.
import type { ExperienceAnalysis } from '../types';

/**
 * Turns the link behind LinkedIn's "Apply on company website" button into the careers page address.
 * LinkedIn wraps it as https://www.linkedin.com/safety/go/?url=<careers page>.
 * Returns null when there is no usable outside link.
 */
export function careersUrlFromApplyHref(href: string | null | undefined): string | null {
  if (!href) return null;
  let target: URL;
  try {
    target = new URL(href);
    if (isLinkedIn(target.hostname)) {
      const inner = target.searchParams.get('url');
      if (!inner) return null;
      target = new URL(inner);
    }
  } catch {
    return null;
  }
  if (!/^https?:$/.test(target.protocol) || isLinkedIn(target.hostname)) return null;
  return target.toString();
}

/**
 * The Apply link often opens the application step (a form) instead of the job description.
 * Returns the matching job-description addresses to try next, for common careers sites:
 *  - Avature: .../jobs/ApplicationMethods?jobId=1  ->  .../jobs/JobDetail?jobId=1
 *  - Workday, UPS and others: .../job/123/apply or .../Application  ->  .../job/123
 */
export function descriptionPageCandidates(url: string): string[] {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return [];
  }
  const found: string[] = [];
  const add = (pathname: string) => {
    if (pathname === u.pathname || pathname === '' || pathname === '/') return;
    const copy = new URL(u.toString());
    copy.pathname = pathname;
    if (!found.includes(copy.toString())) found.push(copy.toString());
  };
  if (/\/ApplicationMethods\/?$/i.test(u.pathname)) add(u.pathname.replace(/\/ApplicationMethods(\/?)$/i, '/JobDetail$1'));
  if (/\/(apply|application|applynow)\/?$/i.test(u.pathname)) add(u.pathname.replace(/\/(apply|application|applynow)\/?$/i, ''));
  return found;
}

function isLinkedIn(host: string): boolean {
  return /(^|\.)linkedin\.com$/i.test(host) || /(^|\.)lnkd\.in$/i.test(host);
}

/** True when LinkedIn's description gave no required experience at all (none, or only "preferred"). */
export function experienceNotStated(analysis: ExperienceAnalysis): boolean {
  return analysis.verdict === 'unclear' && !analysis.requirements.some(r => r.mandatory);
}

const STOP_WORDS = new Set(['and', 'the', 'for', 'with', 'of', 'in', 'at', 'to', 'a', 'an', 'or', 'on', 'job', 'role']);

function words(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9+#]+/g, ' ')
    .split(' ')
    .filter(w => w.length >= 2 && !STOP_WORDS.has(w));
}

/**
 * Checks that the careers page is about this job, not a general jobs list or a sign-in page:
 * at least 60% of the title's words must appear on the page.
 */
export function titleSeemsPresent(jobTitle: string, pageText: string): boolean {
  const wanted = [...new Set(words(jobTitle))];
  if (wanted.length === 0) return true;
  const onPage = new Set(words(pageText));
  const found = wanted.filter(w => onPage.has(w)).length;
  return found / wanted.length >= 0.6;
}

export function hostOf(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}
