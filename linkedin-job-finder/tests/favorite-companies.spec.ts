import { test, expect } from '@playwright/test';
import { FAVORITE_COMPANIES, favoriteCompany } from '../src/config/favorite-companies';

test('the whole list is there', () => {
  expect(FAVORITE_COMPANIES).toHaveLength(50);
});

test('common LinkedIn company names and aliases match, ignoring case', () => {
  const cases: [string, string][] = [
    ['Tata Consultancy Services', 'TCS'],
    ['TCS', 'TCS'],
    ['tcs', 'TCS'],
    ['UST', 'UST Global'],
    ['UST Global', 'UST Global'],
    ['HCLTech', 'HCLTech'],
    ['HCL Technologies', 'HCLTech'],
    ['HCL Tech', 'HCLTech'],
    ['Accenture in India', 'Accenture'],
    ['Deloitte India (Offices of the US)', 'Deloitte'],
    ['EY', 'EY'],
    ['Ernst & Young', 'EY'],
    ['PwC Acceleration Centers in India', 'PwC'],
    ['NielsenIQ', 'NielsenIQ (NIQ)'],
    ['NIQ', 'NielsenIQ (NIQ)'],
    ['LTIMindtree', 'LTIMindtree'],
    ['Make My Trip', 'MakeMyTrip'],
    ['NTT DATA, Inc.', 'NTT DATA'],
    ['Hewlett Packard Enterprise', 'Hewlett Packard'],
    ['Walmart Global Tech India', 'Walmart'],
    ['Amazon Development Centre India', 'Amazon'],
    ['KLA', 'KLA'],
    ['IBM India Pvt Ltd', 'IBM'],
    ['The Citi Group', 'Citi'],
  ];
  for (const [linkedin, expected] of cases) expect(favoriteCompany(linkedin), linkedin).toBe(expected);
});

test('Quest Global and Quess Corp stay separate', () => {
  expect(favoriteCompany('Quest Global')).toBe('Quest Global');
  expect(favoriteCompany('QuEST Global Engineering Services')).toBe('Quest Global');
  expect(favoriteCompany('Quess Corp Limited')).toBe('Quess Corp Limited');
  expect(favoriteCompany('Quess IT Staffing')).toBe('Quess Corp Limited');
  expect(favoriteCompany('Quest Diagnostics')).toBeNull();
});

test('look-alike names do not match', () => {
  for (const name of ['CitiusTech', 'Ustream', 'Infosysco', 'HCL Healthcare Inc', 'Rohde & Schwarz', 'Siemensx', 'Photonics Ltd', 'Expedite Labs']) {
    expect(favoriteCompany(name), name).toBeNull();
  }
});
