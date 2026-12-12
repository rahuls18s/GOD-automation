// Shared types for the whole tool.
import type { PostedInfo } from './dates/posted-date';

export type Verdict = 'match' | 'no-match' | 'unclear';

/** One experience requirement found in a job description. */
export interface ExperienceRequirement {
  /** The original sentence or line it came from. */
  text: string;
  /** Minimum years asked for (0 when only a maximum is given). */
  min: number;
  /** Maximum years accepted, or null when there is no upper limit. */
  max: number | null;
  /** "more than 2 years" means strictly above 2. */
  strictMin: boolean;
  /** "less than 3 years" means strictly below 3. */
  strictMax: boolean;
  /** False when the line says preferred, nice to have, a plus, and so on. */
  mandatory: boolean;
}

export interface ExperienceAnalysis {
  verdict: Verdict;
  reason: string;
  requirements: ExperienceRequirement[];
  /** Exact text of the mandatory requirements, for the report. */
  evidence: string;
}

export interface JobDetails {
  jobId: string;
  title: string;
  company: string;
  location: string;
  url: string;
  description: string;
  /** Link behind LinkedIn's "Apply on company website" button, or null (Easy Apply or none). */
  applyHref: string | null;
  /** LinkedIn's line under the title: location · posting time · applicants. */
  postedLine: string;
}

/** What happened when the employer's careers page was checked. */
export interface CareersCheck {
  /** The careers page link taken from the Apply button. */
  url: string | null;
  /** True when the experience in the result came from the careers page. */
  used: boolean;
  note: string;
}

export interface JobRecord {
  jobId: string;
  title: string;
  company: string;
  location: string;
  url: string;
  /** Every search query whose results contained this job. */
  queries: string[];
  /** Result page where each search found it, e.g. [{ query: 'Q1', page: 2 }]. */
  foundOn: FoundOn[];
  analysis: ExperienceAnalysis;
  /** Set only when LinkedIn gave no required experience and the careers page was tried. */
  careers?: CareersCheck;
  /** Posting date (original date from the careers page for reposted jobs, when found). */
  posted: PostedInfo;
  checkedAt: string;
}

export interface FoundOn {
  query: string;
  page: number;
}

export interface UncheckedItem {
  kind: 'query' | 'page' | 'job' | 'careers-page';
  query: string;
  page?: number;
  jobId?: string;
  title?: string;
  url?: string;
  reason: string;
}

export type RunPhase =
  | 'idle'
  | 'launching'
  | 'waiting-for-login'
  | 'running'
  | 'paused'
  | 'stopping'
  | 'finished'
  | 'error';

export interface RunStatus {
  phase: RunPhase;
  message: string;
  totalQueries: number;
  /** Date posted label of the current run, e.g. "Past 24 hours". */
  datePosted: string | null;
  /** Years of experience this run matches against. */
  experienceYears: number | null;
  currentQueryIndex: number | null;
  currentQuery: string | null;
  page: number | null;
  jobOnPage: number | null;
  jobsOnPage: number | null;
  jobsChecked: number;
  uniqueMatches: number;
  uncheckedCount: number;
  startedAt: string | null;
  finishedAt: string | null;
  reportDir: string | null;
  /** Folder name of this run's report in reports\, e.g. "Wednesday_09_Dec_26_8-51_AM". */
  reportFolder: string | null;
  /** The Excel file in that folder. */
  reportExcel: string | null;
  log: string[];
}

export interface MatchRow {
  title: string;
  company: string;
  location: string;
  link: string;
  queries: string[];
  experience: string;
  /** 'LinkedIn' or 'Careers page'. */
  source: string;
  /** Careers page link when the experience came from there. */
  careersUrl: string | null;
  /** Text for the "Date posted" column. */
  posted: string;
  /** Careers page the original date came from (reposted jobs). */
  postedUrl: string | null;
  /** Name from your favorite companies list, or null. */
  favorite: string | null;
  /** Result page where each search found it. */
  foundOn: FoundOn[];
}

export interface RunResults {
  matches: MatchRow[];
  unclear: {
    title: string;
    company: string;
    link: string;
    queries: string[];
    reason: string;
    careersUrl: string | null;
    posted: string;
    favorite: string | null;
    foundOn: FoundOn[];
  }[];
  unchecked: UncheckedItem[];
}
