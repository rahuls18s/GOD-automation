import { test, expect } from '@playwright/test';
import {
  careersUrlFromApplyHref,
  descriptionPageCandidates,
  experienceNotStated,
  titleSeemsPresent,
} from '../src/careers/careers-text';

test.describe('descriptionPageCandidates', () => {
  test('Avature application step -> job detail', () => {
    expect(descriptionPageCandidates('https://x.avature.net/en_US/jobs/ApplicationMethods?jobId=395717&source=LinkedIn')).toEqual([
      'https://x.avature.net/en_US/jobs/JobDetail?jobId=395717&source=LinkedIn',
    ]);
  });
  test('apply / Application endings are removed', () => {
    expect(descriptionPageCandidates('https://kla.wd1.myworkdayjobs.com/en-US/Search/job/Chennai/SE_R1/apply')).toEqual([
      'https://kla.wd1.myworkdayjobs.com/en-US/Search/job/Chennai/SE_R1',
    ]);
    expect(descriptionPageCandidates('https://www.jobs-ups.com/imea/fr/job/R24040695/Application?a=1')).toEqual([
      'https://www.jobs-ups.com/imea/fr/job/R24040695?a=1',
    ]);
  });
  test('a normal job page has no candidates', () => {
    expect(descriptionPageCandidates('https://careers.cisco.com/global/en/job/1234/Software-Engineer')).toEqual([]);
  });
});
import { analyzeExperience } from '../src/matching/experience-matcher';

test.describe('careersUrlFromApplyHref', () => {
  test('unwraps the LinkedIn safety redirect', () => {
    const careers = 'https://www.jobs-ups.com/imea/job/R24040695/Application?src=linkedin&a=1';
    const href = `https://www.linkedin.com/safety/go/?url=${encodeURIComponent(careers)}&urlhash=abc&mt=x&isSdui=true`;
    expect(careersUrlFromApplyHref(href)).toBe(careers);
  });

  test('keeps a direct outside link', () => {
    expect(careersUrlFromApplyHref('https://careers.cisco.com/job/123')).toBe('https://careers.cisco.com/job/123');
  });

  test('rejects LinkedIn-only, missing and non-web links', () => {
    expect(careersUrlFromApplyHref(null)).toBeNull();
    expect(careersUrlFromApplyHref('https://www.linkedin.com/safety/go/?urlhash=abc')).toBeNull();
    expect(careersUrlFromApplyHref('https://www.linkedin.com/jobs/view/123/')).toBeNull();
    expect(careersUrlFromApplyHref(`https://www.linkedin.com/safety/go/?url=${encodeURIComponent('javascript:alert(1)')}`)).toBeNull();
    expect(careersUrlFromApplyHref('not a url')).toBeNull();
  });
});

test.describe('experienceNotStated', () => {
  test('true when no years are given', () => {
    expect(experienceNotStated(analyzeExperience('Java developer. Strong Angular skills.'))).toBe(true);
  });
  test('true when years are only preferred', () => {
    expect(experienceNotStated(analyzeExperience('Nice to have: 3+ years of Angular experience.'))).toBe(true);
  });
  test('false when a requirement is stated', () => {
    expect(experienceNotStated(analyzeExperience('Minimum 4 years of experience in Java.'))).toBe(false);
    expect(experienceNotStated(analyzeExperience('2+ years of experience in Java.'))).toBe(false);
  });
});

test.describe('titleSeemsPresent', () => {
  test('finds the job title on its page', () => {
    expect(
      titleSeemsPresent('Application Developer - Java, Angular, Oracle', 'Application Developer (Java / Angular / Oracle)\nBengaluru'),
    ).toBe(true);
  });
  test('rejects a page about something else', () => {
    expect(titleSeemsPresent('Java Full Stack Developer', 'Sign in to your account. Email. Password. Forgot password?')).toBe(false);
  });
});
