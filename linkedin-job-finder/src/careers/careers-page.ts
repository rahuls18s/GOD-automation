// Opens an employer's careers page in a new tab, reads its text, and closes the tab.
// It only reads: it never clicks, fills a form, accepts cookies or applies.
import type { BrowserContext, Page } from '@playwright/test';
import { CAREERS_PAGE_SETTINGS } from '../config/search-config';

export interface CareersPageText {
  /** Address after any redirects. */
  finalUrl: string;
  title: string;
  text: string;
  /** schema.org JSON-LD blocks (job data with the posting date on many careers sites). */
  jsonLd: string[];
}

export class CareersPageError extends Error {}

/** Error text without wording that would be mistaken for the LinkedIn browser closing. */
const cleanMessage = (e: unknown) =>
  (e instanceof Error ? e.message.split('\n')[0] : String(e)).replace(/has been closed|Target closed/gi, 'closed');

/** Text of the page and of every frame in it (many careers sites put the job in an iframe). */
async function allFramesText(page: Page): Promise<string> {
  const parts: string[] = [];
  for (const frame of page.frames()) {
    const text = await frame.evaluate(() => (document.body ? document.body.innerText : '')).catch(() => '');
    if (text.trim()) parts.push(text.trim());
  }
  return parts.join('\n\n');
}

/** JSON-LD job data from the page and its frames. */
async function allFramesJsonLd(page: Page): Promise<string[]> {
  const blocks: string[] = [];
  for (const frame of page.frames()) {
    const found = await frame
      .evaluate(() => Array.from(document.querySelectorAll('script[type="application/ld+json"]')).map(s => s.textContent || ''))
      .catch(() => [] as string[]);
    blocks.push(...found.filter(b => b.trim()));
  }
  return blocks;
}

export async function readCareersPage(context: BrowserContext, url: string): Promise<CareersPageText> {
  // Outside the try: if the whole browser is gone, the runner must see the real error.
  const page = await context.newPage();
  // Never leave extra windows or blocking pop-ups behind.
  page.on('popup', popup => void popup.close().catch(() => undefined));
  page.on('dialog', dialog => void dialog.dismiss().catch(() => undefined));
  try {
    const response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: CAREERS_PAGE_SETTINGS.loadTimeoutMs });
    if (response && response.status() >= 400) throw new CareersPageError(`Careers page answered HTTP ${response.status()}`);

    // Careers sites often fill in the job text with JavaScript: wait until the text stops changing.
    const deadline = Date.now() + CAREERS_PAGE_SETTINGS.settleTimeoutMs;
    let text = '';
    let lastLength = -1;
    let steady = 0;
    while (Date.now() < deadline) {
      await page.waitForTimeout(1_000);
      text = await allFramesText(page);
      steady = text.length === lastLength && text.length > 200 ? steady + 1 : 0;
      if (steady >= 2) break;
      lastLength = text.length;
    }
    if (text.length < 100) throw new CareersPageError('Careers page showed almost no text');
    return { finalUrl: page.url(), title: await page.title().catch(() => ''), text, jsonLd: await allFramesJsonLd(page) };
  } catch (e) {
    if (e instanceof CareersPageError) throw e;
    throw new CareersPageError(`Careers page: ${cleanMessage(e)}`);
  } finally {
    await page.close().catch(() => undefined);
  }
}
