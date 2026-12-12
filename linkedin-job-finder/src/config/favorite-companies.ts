// Your favorite companies. Their jobs are highlighted in the results.
// Matching ignores case, punctuation and spacing, and checks the start of LinkedIn's company name,
// so "Tata Consultancy Services", "TCS" and "HCL Tech" / "HCLTech" all match.
// To add a company: add { name, aliases } below. An alias must be the first word(s) of the company name.

export interface FavoriteCompany {
  /** Name shown in the interface. */
  name: string;
  /** Other names LinkedIn may use (the name itself is always checked too). */
  aliases: string[];
}

export const FAVORITE_COMPANIES: FavoriteCompany[] = [
  { name: 'EY', aliases: ['Ernst & Young', 'EY GDS', 'EY Global Delivery Services'] },
  { name: 'PwC', aliases: ['PricewaterhouseCoopers', 'PwC India', 'PwC Acceleration Center'] },
  { name: 'Deloitte', aliases: ['Deloitte USI', 'Deloitte India'] },
  { name: 'KPMG', aliases: ['KPMG India', 'KPMG Global Services'] },
  { name: 'UST Global', aliases: ['UST'] },
  // Quest Global and Quess Corp are different companies: each matches only its own names.
  { name: 'Quest Global', aliases: ['QuEST Global Engineering', 'QuEST Global Services'] },
  { name: 'Quess Corp Limited', aliases: ['Quess Corp', 'Quess', 'Quess IT Staffing'] },
  { name: 'Presidio', aliases: [] },
  { name: 'Photon', aliases: ['Photon Infotech', 'Photon Interactive'] },
  { name: 'TCS', aliases: ['Tata Consultancy Services'] },
  { name: 'Cognizant', aliases: ['Cognizant Technology Solutions'] },
  { name: 'Accenture', aliases: ['Accenture in India'] },
  { name: 'Infosys', aliases: [] },
  { name: 'Capgemini', aliases: ['Capgemini Engineering'] },
  { name: 'HCLTech', aliases: ['HCL Technologies', 'HCL Tech'] },
  { name: 'LTIMindtree', aliases: ['LTI Mindtree', 'Larsen & Toubro Infotech', 'Mindtree', 'LTI'] },
  { name: 'Tech Mahindra', aliases: [] },
  { name: 'KLA', aliases: ['KLA Corporation', 'KLA-Tencor'] },
  { name: 'IBM', aliases: ['International Business Machines'] },
  { name: 'Hexaware Technologies', aliases: ['Hexaware'] },
  { name: 'Onward Technologies', aliases: [] },
  { name: 'Freshworks', aliases: [] },
  { name: 'NielsenIQ (NIQ)', aliases: ['NielsenIQ', 'NIQ', 'Nielsen IQ'] },
  { name: 'Concentrix', aliases: [] },
  { name: 'Comcast', aliases: [] },
  { name: 'Genpact', aliases: [] },
  { name: 'Citi', aliases: ['Citigroup', 'Citibank', 'Citicorp'] },
  { name: 'Virtusa', aliases: [] },
  { name: 'Cisco', aliases: ['Cisco Systems'] },
  { name: 'DXC Technology', aliases: ['DXC'] },
  { name: 'BNP Paribas', aliases: [] },
  { name: 'NTT DATA', aliases: [] },
  { name: 'Siemens', aliases: [] },
  { name: 'Kyndryl', aliases: [] },
  { name: 'EPAM Systems', aliases: ['EPAM'] },
  { name: 'CGI', aliases: [] },
  { name: 'Publicis Sapient', aliases: [] },
  { name: 'Persistent Systems', aliases: ['Persistent'] },
  { name: 'Coforge', aliases: [] },
  { name: 'Mphasis', aliases: [] },
  { name: 'NatWest', aliases: ['NatWest Group'] },
  { name: 'Expedia', aliases: ['Expedia Group'] },
  { name: 'Pine Labs', aliases: [] },
  { name: 'MakeMyTrip', aliases: ['Make My Trip'] },
  { name: 'Ramco', aliases: ['Ramco Systems'] },
  { name: 'Amazon', aliases: ['Amazon Web Services', 'AWS'] },
  { name: 'Flipkart', aliases: [] },
  { name: 'Hewlett Packard', aliases: ['Hewlett Packard Enterprise', 'HPE', 'HP', 'HP Inc'] },
  { name: 'Walmart', aliases: ['Walmart Global Tech'] },
  { name: 'HTC Global Services', aliases: ['HTC Global'] },
];

/** "Ernst & Young" -> ["ernst", "young"]; "KLA-Tencor" -> ["kla", "tencor"]. */
function words(name: string): string[] {
  const list = name
    .toLowerCase()
    .replace(/&/g, ' ')
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  return list[0] === 'the' ? list.slice(1) : list;
}

/**
 * True when the company name starts with the alias, word by word ("Accenture in India" starts
 * with "Accenture"), or when its first words written together equal the alias written together
 * ("HCL Tech" = "HCLTech", "Make My Trip" = "MakeMyTrip"). Whole words only, so "Citi" does not
 * match "CitiusTech" and "Quest Global" does not match "Quess Corp".
 */
function startsWith(company: string[], alias: string[]): boolean {
  if (alias.length === 0 || company.length === 0) return false;
  if (alias.every((w, i) => company[i] === w)) return true;
  const aliasJoined = alias.join('');
  for (let n = 1; n <= Math.min(4, company.length); n++) {
    if (company.slice(0, n).join('') === aliasJoined) return true;
  }
  return false;
}

/** Name of the favorite company this LinkedIn company name belongs to, or null. */
export function favoriteCompany(company: string, list: FavoriteCompany[] = FAVORITE_COMPANIES): string | null {
  const companyWords = words(company);
  for (const fav of list) {
    for (const alias of [fav.name, ...fav.aliases]) {
      if (startsWith(companyWords, words(alias))) return fav.name;
    }
  }
  return null;
}
