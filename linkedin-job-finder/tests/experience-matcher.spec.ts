// Unit tests for the experience rules. No browser and no LinkedIn needed.
import { test, expect } from '@playwright/test';
import { analyzeExperience } from '../src/matching/experience-matcher';

const cases: [string, string, 'match' | 'no-match' | 'unclear'][] = [
  ['exact 2 years', '2 years of experience in Java', 'match'],
  ['2+ years', 'Need 2+ years of experience with Angular', 'match'],
  ['1-3 years', '1-3 years of experience', 'match'],
  ['1 to 3 years', '1 to 3 years of relevant experience', 'match'],
  ['en dash 2–4', '2–4 years of experience in full stack development', 'match'],
  ['2-3+ years', '2-3+ years experience with Spring Boot', 'match'],
  ['between 1 and 3', 'Between 1 and 3 years of experience', 'match'],
  ['at least 2', 'At least 2 years of hands-on experience', 'match'],
  ['minimum 1 year', 'Minimum 1 year of experience in Angular', 'match'],
  ['label with range', 'Experience: 2 - 5 Yrs\nLocation: Pune', 'match'],
  ['word numbers', 'Two (2) years of experience with Angular', 'match'],
  ['word range', 'two to four years of experience', 'match'],
  ['months to years', '6 months to 2 years of experience', 'match'],
  ['18 months - 3 years', 'Experience: 18 months - 3 years in Java', 'match'],
  ['up to 2 years', 'Up to 2 years experience', 'match'],
  ['more than 1 year', 'More than 1 year of experience', 'match'],
  ['2 years or more', '2 years or more of experience', 'match'],

  ['3+ overall beats 2 years Angular', '3+ years of experience overall. 2 years of Angular experience.', 'no-match'],
  ['skill needs more', 'Must have 2+ yrs in Angular and 4+ yrs in Java', 'no-match'],
  ['minimum 3', 'Minimum 3 years of experience', 'no-match'],
  ['0-1 years', '0-1 years of experience', 'no-match'],
  ['4-9 years', '4-9 years of experience in Full Stack, Frontend, or Backend Software Development', 'no-match'],
  ['label without years word', 'Experience: 3-6', 'no-match'],
  ['less than 2', 'less than 2 years of experience', 'no-match'],
  ['2.5+', '2.5+ years of experience', 'no-match'],
  ['5+ alone', '5+ years', 'no-match'],
  ['range in title', 'Java Developer (3-5 Yrs)\nAngular experience needed', 'no-match'],
  ['3 required, 2 Angular', '3 years experience required, 2 years in Angular acceptable', 'no-match'],

  ['more than 2 is unclear', 'More than 2 years of experience', 'unclear'],
  ['no requirement', 'We are hiring freshers and experienced people. Great culture.', 'unclear'],
  ['only preferred', 'Preferred: 2+ years of experience with AWS', 'unclear'],

  ['optional line ignored', 'Required: 2+ years of Java experience. Nice to have: 5+ years of AWS.', 'match'],
  [
    'optional section ignored',
    'Requirements\n2-4 years of experience in Angular\nPreferred Qualifications\n5+ years of experience with cloud',
    'match',
  ],
  ['company boast ignored', 'We have 25 years of experience serving clients. You need 2+ years of experience in Angular.', 'match'],
  ['bond ignored', 'Candidates must sign a 2 year bond.\n1-3 years of experience.', 'match'],
  ['degree ignored', "Bachelor's degree (4 years).\n2+ years of experience in Java.", 'match'],
  ['future period ignored', 'This role offers growth over the next 3 years. 2 years of experience required.', 'match'],
];

for (const [name, text, expected] of cases) {
  test(`${expected}: ${name}`, () => {
    const result = analyzeExperience(text, 2);
    expect(result.verdict, `${result.reason}\n${JSON.stringify(result.requirements, null, 1)}`).toBe(expected);
  });
}

test('evidence quotes the mandatory requirement', () => {
  const result = analyzeExperience('About us\nGreat place.\nYou bring 2-4 years of experience building Angular apps.', 2);
  expect(result.verdict).toBe('match');
  expect(result.evidence).toBe('You bring 2-4 years of experience building Angular apps.');
});
