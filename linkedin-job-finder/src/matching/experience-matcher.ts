// Decides whether a job accepts a candidate with exactly N years of experience.
//
// Rules (from the request):
// - Every MANDATORY experience requirement must accept N years: the overall one and any
//   skill-specific one. "3+ years overall, 2 years Angular" is rejected.
// - Lines marked preferred / nice to have / a plus are not mandatory.
// - If it is unclear, the job is NOT a confirmed match (verdict "unclear").
import type { ExperienceAnalysis, ExperienceRequirement } from '../types';

const WORD_NUMBERS: Record<string, string> = {
  zero: '0', one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7',
  eight: '8', nine: '9', ten: '10', eleven: '11', twelve: '12', fifteen: '15',
};
const WORDS = Object.keys(WORD_NUMBERS).join('|');

const N = String.raw`(\d{1,2}(?:\.\d{1,2})?)`;
const Y = String.raw`(?:years?|yrs?)\b`;

type Found = Omit<ExperienceRequirement, 'text' | 'mandatory'>;

interface Rule {
  re: RegExp;
  build(m: RegExpExecArray): Found | null;
}

const num = (s: string | undefined) => (s === undefined ? NaN : Number(s));
const req = (min: number, max: number | null, strictMin = false, strictMax = false): Found | null =>
  Number.isFinite(min) && (max === null || (Number.isFinite(max) && max >= min))
    ? { min, max, strictMin, strictMax }
    : null;

// Most specific first. A span already used by one rule is not reused by a later one.
const RULES: Rule[] = [
  { // 6 months to 2 years
    re: new RegExp(String.raw`(\d{1,2})\s*months?\s*(?:-|to)\s*${N}\s*\+?\s*${Y}`, 'g'),
    build: m => req(Math.round((num(m[1]) / 12) * 100) / 100, num(m[2])),
  },
  { // between 1 and 3 years
    re: new RegExp(String.raw`between\s+${N}\s*(?:and|-|to)\s*${N}\s*\+?\s*${Y}`, 'g'),
    build: m => req(num(m[1]), num(m[2])),
  },
  { // 1-3 years, 2 to 4 yrs, 2-3+ years
    re: new RegExp(String.raw`${N}\s*\+?\s*(?:-|to)\s*${N}\s*(\+)?\s*${Y}`, 'g'),
    build: m => req(num(m[1]), m[3] ? null : num(m[2])),
  },
  { // Experience: 2-4   /   Exp: 3+   (years word optional)
    re: new RegExp(
      String.raw`\b(?:experience|exp|yoe)(?:\s+(?:required|needed|range|level))?\s*[:=]\s*${N}\s*(\+)?\s*(?:(?:-|to)\s*${N}\s*(\+)?)?(?:\s*${Y})?`,
      'g',
    ),
    build: m => (m[3] ? req(num(m[1]), m[4] ? null : num(m[3])) : req(num(m[1]), null)),
  },
  { // up to 2 years, maximum 3 years
    re: new RegExp(String.raw`(?:up\s*to|upto|maximum(?:\s+of)?|max\.?|not more than|no more than)\s*${N}\s*\+?\s*${Y}`, 'g'),
    build: m => req(0, num(m[1])),
  },
  { // less than 3 years
    re: new RegExp(String.raw`(?:less than|under|below|fewer than)\s*${N}\s*${Y}`, 'g'),
    build: m => req(0, num(m[1]), false, true),
  },
  { // minimum 2 years, at least 2 years
    re: new RegExp(String.raw`(?:minimum(?:\s+of)?|min\.?|at\s*least|atleast|no less than|not less than)\s*${N}\s*\+?\s*${Y}`, 'g'),
    build: m => req(num(m[1]), null),
  },
  { // more than 2 years, over 3 years
    re: new RegExp(String.raw`(?:more than|over|in excess of|greater than|above)\s*${N}\s*\+?\s*${Y}`, 'g'),
    build: m => req(num(m[1]), null, true),
  },
  { // 2 years or more
    re: new RegExp(String.raw`${N}\s*${Y}\s*(?:or more|or above|and above|and more|or greater|plus)`, 'g'),
    build: m => req(num(m[1]), null),
  },
  { // 2 or more years
    re: new RegExp(String.raw`${N}\s*(?:or more|or above|and above)\s*${Y}`, 'g'),
    build: m => req(num(m[1]), null),
  },
  { // 2+ years
    re: new RegExp(String.raw`${N}\s*\+\s*${Y}`, 'g'),
    build: m => req(num(m[1]), null),
  },
  { // 2 years+
    re: new RegExp(String.raw`${N}\s*${Y}\s*\+`, 'g'),
    build: m => req(num(m[1]), null),
  },
  { // 2 years
    re: new RegExp(String.raw`${N}\s*${Y}`, 'g'),
    build: m => req(num(m[1]), null),
  },
];

/** Words showing the sentence talks about the candidate's experience. */
const EXPERIENCE_WORDS =
  /\b(experience|experienced|exp|expertise|hands[- ]on|work|worked|working|development|developing|developer|engineering|programming|coding|industry|professional|relevant)\b/;
/** Contexts where "N years" is not about the candidate's experience. */
const NON_EXPERIENCE_CONTEXT =
  /\b(degree|graduat\w*|bachelor\w*|master\w*|diploma|course|programme|program|study|studies|education|duration|tenure|contract|bond|warranty|founded|established|legacy|heritage|anniversary|history|old|age|ago)\b/;
const COMPANY_VOICE = /\b(we|our|we've|we're|us)\b|\b(company|organi[sz]ation|firm|group)\s+(has|have|with|brings)\b/;
const CANDIDATE_VOICE =
  /\b(you|your|candidate|candidates|applicant|applicants|must|should|required|requires|require|requirement|requirements|need|needs|looking for|seeking|minimum|at least|ideal)\b/;
const OPTIONAL_WORDS =
  /\b(preferred|preferably|prefer|nice[- ]to[- ]have|good[- ]to[- ]have|is a plus|a plus|plus point|an advantage|added advantage|advantageous|bonus|desirable|desired|optional|would be great|ideally)\b/;
const AFTER_NOT_EXPERIENCE = /^\s*(ago|old\b|of age|warranty|bond|degree|course|program)/;
const BEFORE_NOT_EXPERIENCE = /\b(last|past|previous|within|next|since)\s*$/;

const OPTIONAL_HEADING = /(preferred|nice[- ]to[- ]have|good[- ]to[- ]have|bonus|desir|plus|added advantage|optional)/;
const REQUIRED_HEADING =
  /(required|requirement|must[- ]have|mandatory|minimum|basic|qualification|what you|who you are|responsibilit|skills|about you|what we|key|role|job description|experience|eligibility|you have|you bring)/;
const HAS_YEARS = /\d\s*\+?\s*(years?|yrs?)\b/;

function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[‐-―−]/g, '-')
    .replace(/ /g, ' ')
    .replace(
      new RegExp(String.raw`\b(${WORDS})\b(?=\s*(?:\(\s*\d+\s*\)\s*)?(?:\+|-|to\b|and\b|or\b|years?\b|yrs?\b|months?\b))`, 'g'),
      w => WORD_NUMBERS[w],
    )
    .replace(new RegExp(String.raw`(\d+)\s*\(\s*(?:\d+|${WORDS})\s*\)`, 'g'), '$1');
}

/** Splits a description into lines, then sentences, remembering whether each sits under an optional heading. */
function segments(text: string): { original: string; optionalSection: boolean }[] {
  const out: { original: string; optionalSection: boolean }[] = [];
  let optionalSection = false;
  const lines = text.replace(/[•●▪◦]/g, '\n').split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    const lower = line.toLowerCase();
    if (line.length <= 80 && !HAS_YEARS.test(lower)) {
      if (OPTIONAL_HEADING.test(lower)) optionalSection = true;
      else if (REQUIRED_HEADING.test(lower)) optionalSection = false;
    }
    for (const sentence of line.split(/(?<=[.;!?])\s+/)) {
      if (sentence.trim()) out.push({ original: sentence.trim(), optionalSection });
    }
  }
  return out;
}

/** Finds every experience requirement in the text. */
export function extractRequirements(text: string): ExperienceRequirement[] {
  const found: ExperienceRequirement[] = [];
  for (const { original, optionalSection } of segments(text)) {
    const s = normalize(original);
    if (!/(years?|yrs?)\b|\b(experience|exp|yoe)\s*[:=]/.test(s)) continue;

    const hasExperienceWord = EXPERIENCE_WORDS.test(s);
    if (!hasExperienceWord && NON_EXPERIENCE_CONTEXT.test(s)) continue;
    if (COMPANY_VOICE.test(s) && !CANDIDATE_VOICE.test(s)) continue;

    const mandatory = !optionalSection && !OPTIONAL_WORDS.test(s);
    const used: [number, number][] = [];
    for (const rule of RULES) {
      rule.re.lastIndex = 0;
      let m: RegExpExecArray | null;
      while ((m = rule.re.exec(s))) {
        const start = m.index;
        const end = start + m[0].length;
        if (used.some(([a, b]) => start < b && end > a)) continue;
        if (AFTER_NOT_EXPERIENCE.test(s.slice(end, end + 30))) continue;
        if (BEFORE_NOT_EXPERIENCE.test(s.slice(Math.max(0, start - 30), start))) continue;
        const r = rule.build(m);
        if (!r || r.min > 40 || (r.max !== null && r.max > 40)) continue;
        if (r.min >= 15 && !CANDIDATE_VOICE.test(s)) continue; // "15+ years of excellence"
        used.push([start, end]);
        found.push({ ...r, text: original.replace(/\s+/g, ' ').slice(0, 300), mandatory });
      }
    }
  }
  return found;
}

export type Judgement = 'accept' | 'reject' | 'unclear';

/** Does this one requirement accept a candidate with `years` of experience? */
export function judge(r: ExperienceRequirement, years: number): Judgement {
  if (r.min > years) return 'reject';
  if (r.strictMin && r.min === years) return 'unclear'; // "more than 2 years"
  if (r.max !== null && (r.strictMax ? r.max <= years : r.max < years)) return 'reject';
  return 'accept';
}

export function describeRange(r: ExperienceRequirement): string {
  if (r.max === null) return `${r.strictMin ? 'more than ' : ''}${r.min}+ years`;
  if (r.min === 0) return `${r.strictMax ? 'under' : 'up to'} ${r.max} years`;
  return `${r.min}-${r.max} years`;
}

export function analyzeExperience(text: string, candidateYears = 2): ExperienceAnalysis {
  const requirements = extractRequirements(text);
  const mandatory = requirements.filter(r => r.mandatory);
  const evidence = [...new Set((mandatory.length ? mandatory : requirements).map(r => r.text))].join(' | ');

  if (requirements.length === 0) {
    return { verdict: 'unclear', reason: 'No experience requirement found in the description.', requirements, evidence: '' };
  }
  if (mandatory.length === 0) {
    return {
      verdict: 'unclear',
      reason: 'Only preferred or optional experience is mentioned.',
      requirements,
      evidence,
    };
  }
  const rejected = mandatory.find(r => judge(r, candidateYears) === 'reject');
  if (rejected) {
    return {
      verdict: 'no-match',
      reason: `Asks for ${describeRange(rejected)}: "${rejected.text}"`,
      requirements,
      evidence,
    };
  }
  const unclear = mandatory.find(r => judge(r, candidateYears) === 'unclear');
  if (unclear) {
    return {
      verdict: 'unclear',
      reason: `Wording is not clear for ${candidateYears} years: "${unclear.text}"`,
      requirements,
      evidence,
    };
  }
  return {
    verdict: 'match',
    reason: `Every stated experience requirement accepts ${candidateYears} years.`,
    requirements,
    evidence,
  };
}
