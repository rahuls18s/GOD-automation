// JavaScript that runs inside the LinkedIn tab. It reads the page; it never clicks Apply,
// Save, Dismiss or anything that changes your LinkedIn account.
// Kept as plain JavaScript text so the TypeScript runner cannot alter it.
import { SELECTORS } from './locators';

export const BROWSER_HELPERS = `
(() => {
  if (window.__ljf) return;
  // tsx can add __name() calls to functions sent to the page; make them harmless.
  window.__name = window.__name || function (f) { return f; };
  var S = ${JSON.stringify(SELECTORS)};

  function cardElements() {
    var list = Array.prototype.slice.call(document.querySelectorAll(S.jobCard));
    if (list.length) return list;
    return Array.prototype.slice.call(document.querySelectorAll(S.legacyJobCard));
  }

  function cardId(el) {
    var key = el.getAttribute('componentkey') || '';
    if (key.indexOf(S.jobCardKeyPrefix) === 0) return key.slice(S.jobCardKeyPrefix.length);
    return el.getAttribute('data-occludable-job-id') || el.getAttribute('data-job-id') || '';
  }

  function listScroller() {
    var first = cardElements()[0];
    var el = first ? first.parentElement : null;
    while (el && el !== document.body) {
      var style = getComputedStyle(el).overflowY;
      if ((style === 'auto' || style === 'scroll') && el.scrollHeight > el.clientHeight + 10) return el;
      el = el.parentElement;
    }
    return null;
  }

  function detailLink(id) {
    var links = document.querySelectorAll(S.detailTitleLink);
    for (var i = 0; i < links.length; i++) {
      if (links[i].pathname.indexOf('/jobs/view/' + id) !== -1) return links[i];
    }
    return null;
  }

  function descriptionBox(root) {
    var heads = root.querySelectorAll('h1, h2, h3');
    var wanted = S.descriptionHeadingText.toLowerCase();
    for (var i = 0; i < heads.length; i++) {
      var head = heads[i];
      if ((head.textContent || '').trim().toLowerCase() !== wanted) continue;
      var el = head.parentElement;
      while (el && el !== document.body) {
        var boxes = el.querySelectorAll(S.expandableTextBox);
        for (var j = 0; j < boxes.length; j++) {
          if (head.compareDocumentPosition(boxes[j]) & Node.DOCUMENT_POSITION_FOLLOWING) return boxes[j];
        }
        el = el.parentElement;
      }
    }
    return root.querySelector(S.legacyDescription) || document.querySelector(S.legacyDescription);
  }

  window.__ljf = {
    /** Job cards now in the results list. */
    cards: function () {
      return cardElements().map(function (el) {
        return { jobId: cardId(el), cardText: (el.innerText || '').trim() };
      }).filter(function (c) { return /^\\d+$/.test(c.jobId); });
    },

    hasCard: function (id) {
      return cardElements().some(function (el) { return cardId(el) === id; });
    },

    firstCardId: function () {
      var first = cardElements()[0];
      return first ? cardId(first) : null;
    },

    /** Scrolls the results list down one step. Returns true at the bottom. */
    scrollListStep: function () {
      var s = listScroller();
      if (!s) return true;
      var before = s.scrollTop;
      s.scrollTop = before + Math.round(s.clientHeight * 0.8);
      return s.scrollTop === before || s.scrollTop + s.clientHeight >= s.scrollHeight - 5;
    },

    scrollListTop: function () {
      var s = listScroller();
      if (s) s.scrollTop = 0;
    },

    /** Details of the job open in the right panel, if it is the job asked for. */
    detail: function (id) {
      var link = detailLink(id);
      if (!link) return { ready: false };
      var root = link.closest(S.lazyColumn) || document.querySelector('main') || document.body;
      var box = descriptionBox(root);
      var description = box ? (box.innerText || '').trim() : '';
      var title = (link.innerText || '').trim();
      var company = '';
      var companyLinks = root.querySelectorAll('a[href*="/company/"]');
      for (var i = 0; i < companyLinks.length; i++) {
        var t = (companyLinks[i].innerText || '').trim();
        if (t) { company = t; break; }
      }
      var lines = (root.innerText || '').split('\\n').map(function (s) { return s.trim(); }).filter(Boolean);
      var titleAt = lines.indexOf(title);
      var location = '';
      // The line under the title, e.g. "Chennai, Tamil Nadu, India · Reposted 14 hours ago · Over 100 people clicked apply".
      var postedLine = '';
      if (titleAt !== -1) {
        var next = lines.slice(titleAt + 1, titleAt + 5);
        for (var k = 0; k < next.length; k++) {
          if (next[k].indexOf('\\u00b7') !== -1) { location = next[k].split('\\u00b7')[0].trim(); postedLine = next[k]; break; }
        }
      }
      var apply = root.querySelector(S.externalApplyLink) || document.querySelector('main ' + S.externalApplyLink);
      var applyHref = apply ? apply.href : null;
      return { ready: description.length > 30, title: title, company: company, location: location, description: description, applyHref: applyHref, postedLine: postedLine };
    },

    /** Tags the description's wrapper so Playwright can click its "… more" button.
        LinkedIn puts that button inside the box on some jobs and next to it on others,
        so the tag goes on the box's parent, which holds both. */
    markDescription: function (id) {
      var old = document.querySelectorAll('[data-ljf-description]');
      for (var i = 0; i < old.length; i++) old[i].removeAttribute('data-ljf-description');
      var link = detailLink(id);
      if (!link) return false;
      var box = descriptionBox(link.closest(S.lazyColumn) || document.querySelector('main') || document.body);
      if (!box) return false;
      (box.parentElement || box).setAttribute('data-ljf-description', '1');
      return true;
    },

    /** True when the Date posted filter shows the wanted option as selected. */
    datePostedActive: function (label) {
      var radios = document.querySelectorAll('input[type="radio"]');
      for (var i = 0; i < radios.length; i++) {
        if (radios[i].getAttribute('aria-label') === label && radios[i].checked) return true;
      }
      var bar = document.querySelector(S.filtersBar);
      if (!bar) return false;
      var boxes = bar.querySelectorAll('input[type="checkbox"]');
      for (var j = 0; j < boxes.length; j++) {
        if (!boxes[j].checked || !boxes[j].id) continue;
        var lab = document.querySelector('label[for="' + CSS.escape(boxes[j].id) + '"]');
        if (lab && (lab.textContent || '').trim() === label) return true;
      }
      return false;
    },

    currentPage: function () {
      var cur = document.querySelector(S.currentPageButton);
      return cur ? (cur.textContent || '').trim() : null;
    },

    /** Main text, used only when no jobs are shown, to spot a security check. */
    mainText: function () {
      var main = document.querySelector('main') || document.body;
      return (main.innerText || '').slice(0, 4000);
    },

    hasCaptchaFrame: function () {
      return !!document.querySelector('iframe[src*="captcha" i], iframe[title*="captcha" i], iframe[src*="challenge" i]');
    }
  };
})();
`;
