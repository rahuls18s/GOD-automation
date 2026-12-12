// Browser code for the local interface: run controls, live status (polled every second),
// results with tabs and filter, and the Search settings editor.
const $ = id => document.getElementById(id);

/** How each run phase looks: header pill text, tone, and which step is current. */
const PHASES = {
  idle: { label: 'Ready', tone: 'neutral', step: 2 },
  launching: { label: 'Opening browser', tone: 'info', step: 2, live: true },
  'waiting-for-login': { label: 'Waiting for your login', tone: 'info', step: 2 },
  running: { label: 'Searching', tone: 'info', step: 3, live: true },
  paused: { label: 'Paused — needs you', tone: 'warning', step: 3 },
  stopping: { label: 'Stopping', tone: 'info', step: 3, live: true },
  finished: { label: 'Finished', tone: 'success', step: 4 },
  error: { label: 'Stopped with an error', tone: 'danger', step: 3 },
};
const ICONS = { neutral: 'ℹ', info: 'ℹ', warning: '⚠', success: '✓', danger: '✕' };
const EDITABLE_PHASES = ['idle', 'finished', 'error', 'waiting-for-login'];
const ACTIVE_PHASES = ['launching', 'waiting-for-login', 'running', 'paused', 'stopping'];

let lastData = null;
let lastResultsKey = '';
let lastFilter = '';
let companyFilter = ''; // exact company name picked in the company list; '' = all
let seenMatchLinks = null; // Set of links already shown, to highlight new matches
let busy = false;

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

function formatDuration(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const pad = n => String(n).padStart(2, '0');
  return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`;
}

/** Query badges; with foundOn each shows the results page too, e.g. "Q1 · p2". */
function queryBadges(ids, foundOn = []) {
  const queries = lastData ? lastData.queries : [];
  return `<span class="badge-row">${ids
    .map(id => {
      const q = queries.find(x => x.id === id);
      const page = foundOn.find(f => f.query === id)?.page;
      const tip = `${q ? q.text : id}${page ? ` — found on results page ${page}` : ''}`;
      return `<span class="badge" title="${escapeHtml(tip)}">${escapeHtml(id)}${page ? ` · p${page}` : ''}</span>`;
    })
    .join('')}</span>`;
}

function externalLink(href, text, label) {
  return `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer"${
    label ? ` aria-label="${escapeHtml(label)}"` : ''
  }>${escapeHtml(text)}</a>`;
}

// ---------- run controls ----------

async function post(path, button) {
  busy = true;
  if (button) {
    button.disabled = true;
    button.setAttribute('aria-busy', 'true');
  }
  try {
    const res = await fetch(path, { method: 'POST' });
    const body = await res.json().catch(() => ({}));
    if (!res.ok && body.message) showAlert(body.message, 'warning');
  } catch {
    showAlert('Could not reach the tool. Is "npm start" still running?', 'danger');
  } finally {
    busy = false;
    if (button) button.removeAttribute('aria-busy');
    refresh();
  }
}

function showAlert(text, tone) {
  $('alert').dataset.tone = tone;
  $('alertIcon').textContent = ICONS[tone] || ICONS.neutral;
  $('message').textContent = text;
}

function renderControls(phase) {
  const canStart = ['idle', 'finished', 'error'].includes(phase);
  const start = $('start');
  // One clear next action: Start is replaced by "I'm logged in" or "Resume" when those are needed.
  start.hidden = phase === 'waiting-for-login' || phase === 'paused';
  start.disabled = !canStart || busy;
  start.dataset.mode = canStart ? 'ready' : 'running';
  start.querySelector('.btn__label').textContent = canStart
    ? phase === 'idle'
      ? 'Start Automation'
      : 'Start Automation again'
    : 'Search running…';
  $('confirm').hidden = phase !== 'waiting-for-login';
  $('resume').hidden = phase !== 'paused';
  if (!busy) {
    $('confirm').disabled = false;
    $('resume').disabled = false;
  }
  $('stop').disabled = !['waiting-for-login', 'running', 'paused'].includes(phase);
}

function renderSteps(phase) {
  let current = PHASES[phase]?.step ?? 2;
  if (current === 2 && phase === 'idle' && settingsDirty) current = 1;
  [1, 2, 3].forEach(n => {
    const el = $(`step${n}`);
    const state = n < current ? 'done' : n === current ? 'current' : 'todo';
    el.dataset.state = state;
    if (state === 'current') el.setAttribute('aria-current', 'step');
    else el.removeAttribute('aria-current');
  });
}

/**
 * Number ticker (idea from Magic UI number-ticker, MIT): counts from the shown number to the new one
 * in about half a second. With `bump`, the number pops once when it goes up (a new match).
 * Reduced motion: the number is simply set.
 */
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
function tickTo(el, value, bump = false) {
  const target = Number(value) || 0;
  const from = Number(el.dataset.value ?? el.textContent) || 0;
  if (el.dataset.value !== undefined && from === target) return;
  el.dataset.value = String(target);
  cancelAnimationFrame(Number(el.dataset.frame));
  if (reduceMotion.matches || from === target) {
    el.textContent = target;
    return;
  }
  const start = performance.now();
  const duration = 550;
  const step = now => {
    const t = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - t, 3);
    el.textContent = Math.round(from + (target - from) * eased);
    if (t < 1) el.dataset.frame = String(requestAnimationFrame(step));
  };
  el.dataset.frame = String(requestAnimationFrame(step));
  if (bump && target > from) {
    el.classList.remove('is-bumped');
    void el.offsetWidth; // restart the pop
    el.classList.add('is-bumped');
  }
}

// ---------- launch console: ring gauge and live tracks ----------
// Ring idea from Magic UI animated-circular-progress-bar (MIT); tracks from Trigger.dev run views
// (Apache-2.0). Rebuilt in plain JS: the ring is an SVG circle with pathLength 100, so the
// percentage is the dash length; the tracks are <li> segments with data-state and a --fill value.
const RING_LABELS = {
  idle: 'ready',
  launching: 'opening',
  'waiting-for-login': 'log in',
  running: 'done',
  paused: 'paused',
  stopping: 'stopping',
  finished: 'done',
  error: 'stopped',
};
let lastSeenIndex = null; // search number seen last while running (a finished run clears it on the server)
let lastSeenPercent = 0;

/** Makes `list` hold `count` segments and sets each one's state, fill (0-1) and tooltip. */
function syncTrack(list, count, describe) {
  if (list.children.length !== count) {
    list.innerHTML = Array.from({ length: count }, () => '<li class="track__seg"></li>').join('');
  }
  [...list.children].forEach((seg, i) => {
    const { state, fill = 0, title = '' } = describe(i);
    if (seg.dataset.state !== state) seg.dataset.state = state;
    seg.style.setProperty('--fill', String(fill));
    seg.title = title;
  });
}

function renderConsole(status) {
  const queries = lastData?.queries?.length
    ? lastData.queries
    : (settingsInfo?.settings.queries || []).filter(q => q.enabled !== false).map((q, i) => ({ id: `Q${i + 1}`, text: q.text }));
  const total = status.totalQueries || queries.length;
  const maxPages = Math.min(settingsInfo?.settings.maxPagesPerQuery || 5, 40);
  const index = status.currentQueryIndex;
  const stopped = status.phase === 'error' || (status.phase === 'finished' && /^Stopped/.test(status.message));
  if (index !== null) lastSeenIndex = index;
  if (status.phase === 'idle' || status.phase === 'launching') lastSeenIndex = null;

  // Share of the current search done: pages finished plus the part of this page already checked.
  const pageShare = status.page
    ? Math.min(1, (status.page - 1 + (status.jobsOnPage ? (status.jobOnPage || 0) / status.jobsOnPage : 0)) / maxPages)
    : 0;
  let percent = 0;
  if (status.phase === 'finished' && !stopped) percent = 100;
  else if (index !== null && total) percent = Math.floor(((index + pageShare) / total) * 100);
  else if (stopped || status.phase === 'stopping') percent = lastSeenPercent;
  if (status.phase === 'idle') percent = 0;
  lastSeenPercent = percent;

  const card = $('runCard');
  card.dataset.phase = status.phase;
  card.dataset.stopped = String(stopped);
  $('ringValue').style.strokeDasharray = `${percent} 100`;
  $('ringValue').classList.toggle('is-empty', percent === 0);
  tickTo($('ringPercent'), percent);
  $('ringLabel').textContent = status.phase === 'finished' && stopped ? 'stopped' : RING_LABELS[status.phase] || '';

  const reached = index ?? lastSeenIndex;
  // A finished run has no current search any more: say how far it got instead of "0 of 3".
  if (index === null && total && status.phase === 'finished' && !stopped) $('queryNum').textContent = `${total} of ${total}`;
  else if (index === null && reached !== null && stopped) $('queryNum').textContent = `${reached + 1} of ${total}`;
  syncTrack($('queryTrack'), total, i => {
    const title = queries[i] ? `${queries[i].id}: ${queries[i].text}` : `Search ${i + 1}`;
    if (status.phase === 'finished' && !stopped) return { state: 'done', fill: 1, title };
    if (reached === null || i > reached) return { state: 'todo', title };
    if (i < reached) return { state: 'done', fill: 1, title };
    if (index === null || status.phase === 'paused') return { state: 'stopped', fill: pageShare, title };
    return { state: 'current', fill: pageShare, title };
  });

  const page = index === null ? null : status.page;
  const jobShare = status.jobsOnPage ? (status.jobOnPage || 0) / status.jobsOnPage : 0;
  syncTrack($('pageTrack'), maxPages, i => {
    if (!page || i + 1 > page) return { state: 'todo', title: `Page ${i + 1}` };
    if (i + 1 < page) return { state: 'done', fill: 1, title: `Page ${i + 1}` };
    return { state: status.phase === 'paused' ? 'stopped' : 'current', fill: jobShare, title: `Page ${i + 1}` };
  });
  $('page').textContent = page ? `${page} of ${maxPages}` : '–';
  $('jobOnPage').textContent = status.jobOnPage ? `${status.jobOnPage} / ${status.jobsOnPage}` : '–';
}

// Mouse-aware light on the launch buttons (a soft spot follows the pointer).
for (const btn of document.querySelectorAll('.btn--launch')) {
  btn.addEventListener('pointermove', e => {
    const box = btn.getBoundingClientRect();
    btn.style.setProperty('--mx', `${e.clientX - box.left}px`);
    btn.style.setProperty('--my', `${e.clientY - box.top}px`);
  });
}

function renderStatus(status) {
  const phase = PHASES[status.phase] || { label: status.phase, tone: 'neutral' };
  const pill = $('phasePill');
  pill.textContent = phase.label;
  pill.dataset.tone = phase.tone;
  pill.dataset.live = phase.live ? 'true' : 'false';
  showAlert(status.message, phase.tone);
  $('alert').classList.toggle('is-live', Boolean(phase.live));

  renderControls(status.phase);
  renderSteps(status.phase);

  // Progress through the searches
  const total = status.totalQueries || 0;
  const index = status.currentQueryIndex;
  const progress = $('queryProgress');
  progress.max = Math.max(total, 1);
  progress.value = status.phase === 'finished' ? progress.max : index === null ? 0 : index;
  $('queryNum').textContent = index === null ? (total ? `0 of ${total}` : '–') : `${index + 1} of ${total}`;
  $('datePostedNow').textContent = status.datePosted || '–';
  const runYears = status.experienceYears ?? settingsInfo?.settings.experienceYears ?? 2;
  for (const el of document.querySelectorAll('[data-years]')) el.textContent = runYears;
  $('currentQuery').textContent = status.currentQuery || 'No search running.';

  renderConsole(status);
  tickTo($('checked'), status.jobsChecked);
  tickTo($('matches'), status.uniqueMatches, true);
  tickTo($('unchecked'), status.uncheckedCount);
  // Border beam on Matches and the dots beside "Search" only while LinkedIn is being searched.
  const searching = status.phase === 'running';
  $('stats').classList.toggle('is-live', searching);
  $('searchingDots').hidden = !searching;

  if (status.startedAt) {
    const end = status.finishedAt ? Date.parse(status.finishedAt) : Date.now();
    const took = formatDuration(end - Date.parse(status.startedAt));
    $('elapsed').textContent = status.finishedAt ? `Took ${took}` : `Running for ${took}`;
  } else {
    $('elapsed').textContent = '';
  }
  $('reportDir').textContent = status.reportDir
    ? `Report saved: ${status.reportDir}${status.reportExcel ? `\\${status.reportExcel}` : ''}`
    : ACTIVE_PHASES.includes(status.phase)
      ? 'Matches appear here as soon as they are found.'
      : 'Results appear here while the search runs.';
  // Buttons for this run's report, once it is saved.
  $('reportLinks').hidden = !status.reportFolder;
  if (status.reportFolder) {
    $('openExcel').hidden = !status.reportExcel;
    $('viewReports').href = `/reports#${encodeURIComponent(status.reportFolder)}`;
  }

  const log = $('log');
  const atBottom = log.scrollTop + log.clientHeight >= log.scrollHeight - 5;
  log.textContent = status.log.join('\n');
  if (atBottom) log.scrollTop = log.scrollHeight;

  document.title = `${status.uniqueMatches ? `(${status.uniqueMatches}) ` : ''}${phase.label} — LinkedIn Job Finder`;

  const editable = EDITABLE_PHASES.includes(status.phase);
  if (settingsInfo && editable === settingsLocked) lockSettings(!editable);
}

// ---------- results ----------

function matchesFilter(text) {
  return !lastFilter || text.toLowerCase().includes(lastFilter);
}

/** True when the item is from the company picked in "All companies" (or none is picked). */
function matchesCompany(item) {
  return !companyFilter || item.company === companyFilter;
}

/**
 * Fills the company list from the current matches and unclear jobs: favorites first, then A–Z,
 * each with its count. Keeps the picked company, even while it has no jobs yet.
 */
function renderCompanyOptions(results) {
  const counts = new Map();
  const favorite = new Map();
  for (const item of [...results.matches, ...results.unclear]) {
    counts.set(item.company, (counts.get(item.company) || 0) + 1);
    if (item.favorite) favorite.set(item.company, true);
  }
  if (companyFilter && !counts.has(companyFilter)) counts.set(companyFilter, 0);
  const names = [...counts.keys()].sort(
    (a, b) => Number(Boolean(favorite.get(b))) - Number(Boolean(favorite.get(a))) || a.localeCompare(b),
  );
  const total = results.matches.length + results.unclear.length;
  const select = $('companyFilter');
  select.innerHTML =
    `<option value="">All companies (${names.length})</option>` +
    names
      .map(n => `<option value="${escapeHtml(n)}">${favorite.get(n) ? '★ ' : ''}${escapeHtml(n)} (${counts.get(n)})</option>`)
      .join('');
  select.value = companyFilter;
  select.disabled = total === 0 && !companyFilter;
  select.classList.toggle('is-active', Boolean(companyFilter));
}

function emptyRow(cols, title, text) {
  return `<tr><td colspan="${cols}"><div class="empty"><span class="empty__title">${escapeHtml(title)}</span>${escapeHtml(text)}</div></td></tr>`;
}

function filterLabel() {
  return [companyFilter, lastFilter && `“${lastFilter}”`].filter(Boolean).join(' + ');
}

function emptyText(kind, phase) {
  if (lastFilter || companyFilter) return [`Nothing matches ${filterLabel()}.`, 'Choose “All companies” or clear the filter box to see everything.'];
  const active = ACTIVE_PHASES.includes(phase);
  if (kind === 'matches') {
    if (phase === 'finished' || phase === 'error') return ['No matching jobs this time.', 'Try Past week in Search settings, or other queries.'];
    if (active) return ['No matches yet.', 'They appear here as soon as they are found.'];
    return ['No results yet.', 'Start a search to see matching jobs here.'];
  }
  if (kind === 'unchecked') return ['Nothing unchecked.', 'Every page and job loaded fine.'];
  return ['Nothing here.', ''];
}

/** Star badge for a favorite company; the text says it too, so color is not the only signal. */
function favoriteBadge(name) {
  return name ? ` <span class="badge badge--favorite" title="One of your favorite companies (${escapeHtml(name)})">★ Favorite</span>` : '';
}

/** Coloured monogram for a company: the same name always gets the same colour. */
function companyCell(m) {
  const name = m.company || '?';
  const hue = [...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
  return `<span class="company"><span class="company__mark" style="--hue:${hue}" aria-hidden="true">${escapeHtml(name.trim().charAt(0).toUpperCase())}</span><span>${escapeHtml(m.company)}${favoriteBadge(m.favorite)}</span></span>`;
}

/** Date posted cell; links the careers page when the original date came from there. */
function postedHtml(m) {
  const text = escapeHtml(m.posted || 'Unknown');
  return m.postedUrl ? `${text} ${externalLink(m.postedUrl, '↗', 'Careers page with the original date')}` : text;
}

function renderResults(results, phase) {
  // Matches
  renderCompanyOptions(results);
  const matches = results.matches.filter(m =>
    matchesCompany(m) &&
    matchesFilter(`${m.title} ${m.company} ${m.location} ${m.posted} ${m.experience} ${m.queries.join(' ')} ${m.favorite ? 'favorite' : ''}`),
  );
  const firstRender = seenMatchLinks === null;
  if (firstRender) seenMatchLinks = new Set();
  $('matchRows').innerHTML = matches.length
    ? matches
        .map(m => {
          const isNew = !firstRender && !seenMatchLinks.has(m.link);
          const long = m.experience.length > 180;
          const source = m.careersUrl
            ? `<span class="badge badge--source">From ${externalLink(m.careersUrl, 'careers page')}</span> `
            : '';
          const rowClass = [isNew ? 'is-new' : '', m.favorite ? 'is-favorite' : ''].filter(Boolean).join(' ');
          return `<tr${rowClass ? ` class="${rowClass}"` : ''}>
            <td class="cell-title">${escapeHtml(m.title)}</td>
            <td>${companyCell(m)}</td>
            <td class="cell-muted">${escapeHtml(m.location)}</td>
            <td class="cell-posted">${postedHtml(m)}</td>
            <td>${externalLink(m.link, 'Open job ↗', `Open ${m.title} at ${m.company} on LinkedIn`)}</td>
            <td>${queryBadges(m.queries, m.foundOn)}</td>
            <td class="cell-evidence">${source}<div class="clamp">${escapeHtml(m.experience)}</div>${
              long ? '<button class="link-btn" type="button" data-toggle-clamp aria-expanded="false">Show more</button>' : ''
            }</td>
          </tr>`;
        })
        .join('')
    : emptyRow(7, ...emptyText('matches', phase));
  results.matches.forEach(m => seenMatchLinks.add(m.link));

  // Unclear
  const unclear = results.unclear.filter(u => matchesCompany(u) && matchesFilter(`${u.title} ${u.company} ${u.reason} ${u.posted}`));
  $('unclearList').innerHTML = unclear.length
    ? unclear
        .map(
          u => `<li${u.favorite ? ' class="is-favorite"' : ''}>
            <strong>${externalLink(u.link, `${u.title} — ${u.company}`)}</strong>${favoriteBadge(u.favorite)} ${queryBadges(u.queries, u.foundOn)}
            <div class="item-list__meta">Date posted: ${escapeHtml(u.posted)} · ${escapeHtml(u.reason)}${
              u.careersUrl ? ` · ${externalLink(u.careersUrl, 'Careers page ↗')}` : ''
            }</div>
          </li>`,
        )
        .join('')
    : `<li class="empty"><span class="empty__title">${escapeHtml(lastFilter || companyFilter ? `Nothing matches ${filterLabel()}.` : 'No unclear jobs.')}</span></li>`;

  // Unchecked
  const unchecked = results.unchecked.filter(u => matchesFilter(`${u.query} ${u.title || ''} ${u.reason}`));
  $('uncheckedRows').innerHTML = unchecked.length
    ? unchecked
        .map(u => {
          const what =
            u.kind === 'job'
              ? `Job: ${externalLink(u.url, u.title || u.url)}`
              : u.kind === 'careers-page'
                ? `Careers page: ${externalLink(u.url, u.title || u.url)}`
                : u.kind === 'page'
                  ? `Page ${escapeHtml(u.page)}`
                  : 'Whole search';
          return `<tr><td>${escapeHtml(u.query)}</td><td>${what}</td><td class="cell-muted">${escapeHtml(u.reason)}</td></tr>`;
        })
        .join('')
    : emptyRow(3, ...emptyText('unchecked', phase));

  $('matchCount').textContent = results.matches.length;
  $('unclearCount').textContent = results.unclear.length;
  $('uncheckedCount').textContent = results.unchecked.length;

  const csv = $('downloadCsv');
  const noMatches = results.matches.length === 0;
  csv.setAttribute('aria-disabled', String(noMatches));
  csv.style.pointerEvents = noMatches ? 'none' : '';
  csv.style.opacity = noMatches ? '0.45' : '';
  csv.tabIndex = noMatches ? -1 : 0;
}

function renderQueries(queries) {
  $('queryList').innerHTML = queries.length
    ? queries.map(q => `<li><span class="badge">${escapeHtml(q.id)}</span> <code>${escapeHtml(q.text)}</code></li>`).join('')
    : '<li class="empty"><span class="empty__title">No run yet.</span>The saved Search settings are used when a run starts.</li>';
}

function render(data) {
  lastData = data;
  renderStatus(data.status);
  // Tables are rebuilt only when results, the filter or the phase change.
  const key = JSON.stringify([data.results, data.status.phase, lastFilter, companyFilter]);
  if (key !== lastResultsKey) {
    lastResultsKey = key;
    renderResults(data.results, data.status.phase);
    renderQueries(data.queries);
  }
}

async function refresh() {
  try {
    const res = await fetch('/api/status', { cache: 'no-store' });
    render(await res.json());
  } catch {
    showAlert('Could not reach the tool. Is "npm start" still running?', 'danger');
    $('phasePill').textContent = 'Not connected';
    $('phasePill').dataset.tone = 'danger';
  }
}

// "Show more" for long experience text
$('matchRows').addEventListener('click', e => {
  const btn = e.target.closest('[data-toggle-clamp]');
  if (!btn) return;
  const clamp = btn.previousElementSibling;
  const open = clamp.classList.toggle('is-open');
  btn.textContent = open ? 'Show less' : 'Show more';
  btn.setAttribute('aria-expanded', String(open));
});

$('companyFilter').addEventListener('change', e => {
  companyFilter = e.target.value;
  if (lastData) render(lastData);
});

$('filter').addEventListener('input', e => {
  lastFilter = e.target.value.trim().toLowerCase();
  if (lastData) render(lastData);
});

// ---------- tabs (arrow keys move between tabs) ----------
const tabs = [...document.querySelectorAll('[role="tab"]')];

function selectTab(tab, focus) {
  tabs.forEach(t => {
    const selected = t === tab;
    t.setAttribute('aria-selected', String(selected));
    t.tabIndex = selected ? 0 : -1;
    $(t.getAttribute('aria-controls')).hidden = !selected;
  });
  if (focus) tab.focus();
}

tabs.forEach((tab, i) => {
  tab.addEventListener('click', () => selectTab(tab, false));
  tab.addEventListener('keydown', e => {
    const moves = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 };
    if (!(e.key in moves)) return;
    e.preventDefault();
    selectTab(tabs[(moves[e.key] + tabs.length) % tabs.length], true);
  });
});

// ---------- search settings (queries and Date posted) ----------
let settingsInfo = null; // { settings, defaults, dateOptions, limits, editable }
let settingsDirty = false;
let settingsLocked = false;

function settingsMessage(text, tone) {
  const el = $('settingsMessage');
  el.textContent = text;
  if (tone) el.dataset.tone = tone;
  else delete el.dataset.tone;
}

function queryRows() {
  return [...$('queryEditor').querySelectorAll('.query-item')];
}

function isQueryOn(row) {
  return row.querySelector('[data-toggle]').getAttribute('aria-checked') === 'true';
}

function updateQueryRows() {
  const rows = queryRows();
  const maxLength = settingsInfo ? settingsInfo.limits.maxQueryLength : 2000;
  rows.forEach((row, i) => {
    const id = `Q${i + 1}`;
    const on = isQueryOn(row);
    const box = row.querySelector('textarea');
    row.classList.toggle('is-off', !on);
    row.querySelector('.query-item__id').textContent = id;
    box.setAttribute('aria-label', `Search query ${id}`);
    row.querySelector('.query-item__meta').textContent =
      `${on ? '' : 'Off — skipped when a run starts · '}${box.value.trim().length} / ${maxLength} characters`;
    const toggle = row.querySelector('[data-toggle]');
    toggle.querySelector('.switch__text').textContent = on ? 'On' : 'Off';
    toggle.setAttribute('aria-label', `Run query ${id}`);
    toggle.title = on ? `${id} runs. Click to turn it off (it stays in the list).` : `${id} is skipped. Click to turn it on.`;
    toggle.disabled = settingsLocked;
    const remove = row.querySelector('[data-remove]');
    remove.disabled = settingsLocked || rows.length === 1;
    remove.setAttribute('aria-label', `Remove query ${id}`);
  });
  const max = settingsInfo ? settingsInfo.limits.maxQueries : 20;
  $('addQuery').disabled = settingsLocked || rows.length >= max;
  const onCount = rows.filter(isQueryOn).length;
  const summary = $('queriesOn');
  summary.textContent = onCount === 0 ? 'All off — turn on at least one' : `${onCount} of ${rows.length} on`;
  summary.dataset.tone = onCount === 0 ? 'danger' : '';
}

function addQueryRow(query, focus) {
  const row = document.createElement('li');
  row.className = 'query-item';
  row.innerHTML =
    '<span class="query-item__id"></span>' +
    '<textarea class="textarea" rows="2" spellcheck="false"></textarea>' +
    '<span class="query-item__actions">' +
    '<button class="switch" type="button" role="switch" data-toggle><span class="switch__track" aria-hidden="true"></span><span class="switch__text"></span></button>' +
    '<button class="btn btn--ghost btn--sm" type="button" data-remove>Remove</button>' +
    '</span>' +
    '<span class="query-item__meta"></span>';
  const box = row.querySelector('textarea');
  box.value = query.text;
  const toggle = row.querySelector('[data-toggle]');
  toggle.setAttribute('aria-checked', String(query.enabled !== false));
  toggle.addEventListener('click', () => {
    toggle.setAttribute('aria-checked', String(!isQueryOn(row)));
    updateQueryRows();
    markSettingsDirty();
  });
  if (settingsInfo) box.maxLength = settingsInfo.limits.maxQueryLength;
  box.disabled = settingsLocked;
  box.addEventListener('input', () => {
    updateQueryRows();
    markSettingsDirty();
  });
  row.querySelector('[data-remove]').addEventListener('click', () => {
    const next = row.nextElementSibling || row.previousElementSibling;
    row.remove();
    updateQueryRows();
    markSettingsDirty();
    next?.querySelector('textarea')?.focus();
  });
  $('queryEditor').append(row);
  updateQueryRows();
  if (focus) box.focus();
}

function fillSettingsForm(settings) {
  $('datePosted').value = settings.datePosted;
  $('maxPages').value = settings.maxPagesPerQuery ?? 5;
  $('experienceYears').value = settings.experienceYears ?? 2;
  $('yearsNow').textContent = settings.experienceYears ?? 2;
  document.querySelectorAll('.years-now').forEach(el => (el.textContent = settings.experienceYears ?? 2));
  $('queryEditor').innerHTML = '';
  settings.queries.forEach(q => addQueryRow(typeof q === 'string' ? { text: q, enabled: true } : q, false));
  settingsDirty = false;
}

function readSettingsForm() {
  return {
    queries: queryRows().map(row => ({ text: row.querySelector('textarea').value, enabled: isQueryOn(row) })),
    datePosted: $('datePosted').value,
    maxPagesPerQuery: Number($('maxPages').value),
    // Sent as typed, so the server can refuse a blank box instead of reading it as 0.
    experienceYears: $('experienceYears').value,
  };
}

function markSettingsDirty() {
  settingsDirty = true;
  settingsMessage('Unsaved changes — click “Save settings” (starting a run also saves them).', 'warning');
  if (lastData) renderSteps(lastData.status.phase);
}

function lockSettings(locked) {
  settingsLocked = locked;
  for (const el of $('settingsPanel').querySelectorAll('textarea, select, input, button')) el.disabled = locked;
  updateQueryRows();
  if (locked) settingsMessage('Locked while a search is running.', '');
  else if (!settingsDirty) settingsMessage('', '');
}

async function loadSettingsForm() {
  try {
    const res = await fetch('/api/settings', { cache: 'no-store' });
    settingsInfo = await res.json();
    $('maxPages').max = settingsInfo.limits.maxPages;
    if (settingsInfo.limits.maxYears) $('experienceYears').max = settingsInfo.limits.maxYears;
    $('datePosted').innerHTML = settingsInfo.dateOptions
      .map(o => `<option value="${escapeHtml(o.value)}">${escapeHtml(o.label)}</option>`)
      .join('');
    fillSettingsForm(settingsInfo.settings);
    lockSettings(!settingsInfo.editable);
  } catch {
    settingsMessage('Could not load the search settings.', 'danger');
  }
}

/** Saves the form (or restores defaults). Returns true when saved. */
async function saveSettingsForm(reset, button) {
  if (button) button.setAttribute('aria-busy', 'true');
  try {
    const res = await fetch(reset ? '/api/settings/reset' : '/api/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: reset ? '{}' : JSON.stringify(readSettingsForm()),
    });
    const body = await res.json();
    if (!res.ok) {
      settingsMessage(body.message || 'Could not save the settings.', 'danger');
      return false;
    }
    settingsInfo = body;
    fillSettingsForm(body.settings);
    lockSettings(!body.editable);
    const label = body.dateOptions.find(o => o.value === body.settings.datePosted)?.label ?? '';
    const total = body.settings.queries.length;
    const onCount = body.settings.queries.filter(q => q.enabled).length;
    settingsMessage(
      `${reset ? 'Defaults restored' : 'Saved'}: ${onCount} of ${total} search ${total === 1 ? 'query' : 'queries'} on, Date posted: ${label}, up to ${body.settings.maxPagesPerQuery} pages per search, your experience: ${body.settings.experienceYears} years.`,
      'success',
    );
    if (lastData) renderSteps(lastData.status.phase);
    return true;
  } catch {
    settingsMessage('Could not reach the tool. Is "npm start" still running?', 'danger');
    return false;
  } finally {
    if (button) button.removeAttribute('aria-busy');
  }
}

$('datePosted').addEventListener('change', markSettingsDirty);
$('maxPages').addEventListener('input', markSettingsDirty);
$('experienceYears').addEventListener('input', markSettingsDirty);
$('addQuery').addEventListener('click', () => {
  addQueryRow({ text: '', enabled: true }, true);
  markSettingsDirty();
});
$('saveSettings').addEventListener('click', e => saveSettingsForm(false, e.currentTarget));
$('resetSettings').addEventListener('click', e => saveSettingsForm(true, e.currentTarget));
// Ctrl+S inside the settings saves them.
$('settingsPanel').addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
    e.preventDefault();
    if (!settingsLocked) saveSettingsForm(false, $('saveSettings'));
  }
});
window.addEventListener('beforeunload', e => {
  if (settingsDirty) e.preventDefault();
});

// ---------- buttons ----------
$('start').addEventListener('click', async e => {
  const button = e.currentTarget;
  button.disabled = true;
  if (settingsDirty && !(await saveSettingsForm(false))) {
    refresh();
    return;
  }
  seenMatchLinks = null;
  post('/api/start', button);
});
$('confirm').addEventListener('click', async e => {
  const button = e.currentTarget;
  if (settingsDirty && !(await saveSettingsForm(false))) return;
  post('/api/confirm-login', button);
});
$('resume').addEventListener('click', e => post('/api/resume', e.currentTarget));

/** Opens this run's Excel report (or its folder) on this computer. */
async function openReport(button, withFile) {
  const status = lastData?.status;
  if (!status?.reportFolder) return;
  button.setAttribute('aria-busy', 'true');
  const out = $('reportLinkMessage');
  try {
    const res = await fetch('/api/reports/open', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ folder: status.reportFolder, file: withFile ? status.reportExcel : undefined }),
    });
    const body = await res.json().catch(() => ({}));
    out.textContent = body.message || '';
    out.dataset.tone = res.ok ? 'success' : 'danger';
  } catch {
    out.textContent = 'Could not reach the tool.';
    out.dataset.tone = 'danger';
  } finally {
    button.removeAttribute('aria-busy');
  }
}
$('openExcel').addEventListener('click', e => openReport(e.currentTarget, true));
$('openFolder').addEventListener('click', e => openReport(e.currentTarget, false));
$('stop').addEventListener('click', e => post('/api/stop', e.currentTarget));

loadSettingsForm();
refresh();
setInterval(refresh, 1000);
