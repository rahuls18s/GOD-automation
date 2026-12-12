// Reports page: every saved run, newest first, with links to open or download its files.
const $ = id => document.getElementById(id);
let reports = [];
let filterText = '';

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

/** "Wednesday_09_Dec_26_8-51_AM" -> "Wednesday, 09 Dec 26 · 8:51 AM". Older folders use their start time. */
function prettyName(folder, startedAt) {
  const m = /^([A-Za-z]+)_(\d{2})_([A-Za-z]{3})_(\d{2})_(\d{1,2})-(\d{2})_(AM|PM)(?:_(\d+))?$/.exec(folder);
  if (m) return `${m[1]}, ${m[2]} ${m[3]} ${m[4]} · ${m[5]}:${m[6]} ${m[7]}${m[8] ? ` (run ${m[8]})` : ''}`;
  if (!startedAt) return folder;
  const d = new Date(startedAt);
  const part = o => d.toLocaleString('en-US', { timeZone: 'Asia/Kolkata', ...o });
  return `${part({ weekday: 'long' })}, ${part({ day: '2-digit' })} ${part({ month: 'short' })} ${part({ year: '2-digit' })} · ${part({ hour: 'numeric', minute: '2-digit', hour12: true })}`;
}

function duration(start, end) {
  if (!start || !end) return '';
  const s = Math.max(0, Math.round((Date.parse(end) - Date.parse(start)) / 1000));
  const m = Math.floor(s / 60);
  return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min ${s % 60} s`;
}

function size(bytes) {
  return bytes > 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

const fileUrl = (folder, file) => `/reports/files/${encodeURIComponent(folder)}/${encodeURIComponent(file)}`;
const LABELS = { csv: 'Matches CSV', markdown: 'Report (text)', json: 'All data (JSON)' };

function message(text, tone) {
  const el = $('reportsMessage');
  el.textContent = text;
  if (tone) el.dataset.tone = tone;
  else delete el.dataset.tone;
}

async function post(path, body, button) {
  if (button) button.setAttribute('aria-busy', 'true');
  try {
    const res = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({}));
    message(data.message || (res.ok ? 'Done.' : 'That did not work.'), res.ok ? 'success' : 'danger');
    return res.ok ? data : null;
  } catch {
    message('Could not reach the tool. Is "npm start" still running?', 'danger');
    return null;
  } finally {
    if (button) button.removeAttribute('aria-busy');
  }
}

function render() {
  const shown = reports.filter(r => !filterText || `${r.folder} ${prettyName(r.folder, r.startedAt)}`.toLowerCase().includes(filterText));
  $('reportCount').textContent = reports.length;
  if (shown.length === 0) {
    const [title, text] = filterText
      ? [`No report matches “${filterText}”.`, 'Clear the filter to see all reports.']
      : ['No reports yet.', 'A report is saved here when a search run finishes.'];
    $('reportRows').innerHTML = `<tr><td colspan="6"><div class="empty"><span class="empty__title">${escapeHtml(title)}</span>${escapeHtml(text)}</div></td></tr>`;
    return;
  }
  $('reportRows').innerHTML = shown
    .map((r, i) => {
      const c = r.counts;
      const excel = r.excelFile
        ? `<div class="btn-row">
             <button class="btn btn--primary btn--sm" type="button" data-open="${escapeHtml(r.folder)}" data-file="${escapeHtml(r.excelFile)}">Open in Excel</button>
             <a class="btn btn--ghost btn--sm" href="${fileUrl(r.folder, r.excelFile)}" download>Download</a>
           </div>
           <div class="item-list__meta"><code>${escapeHtml(r.excelFile)}</code></div>`
        : `<button class="btn btn--secondary btn--sm" type="button" data-make-excel="${escapeHtml(r.folder)}">Create Excel file</button>
           <div class="item-list__meta">Older run, saved before Excel reports.</div>`;
      const others = r.files
        .filter(f => f.kind !== 'excel' && LABELS[f.kind] && f.name !== 'summary.json')
        .map(f => `<li><a href="${fileUrl(r.folder, f.name)}" ${f.kind === 'csv' ? 'download' : 'target="_blank" rel="noopener"'}>${escapeHtml(LABELS[f.kind])}</a> <span class="cell-muted">${size(f.size)}</span></li>`)
        .join('');
      return `<tr${i === 0 && !filterText ? ' class="is-latest"' : ''}>
        <td class="cell-title">
          ${escapeHtml(prettyName(r.folder, r.startedAt))}${i === 0 && !filterText ? ' <span class="badge">Latest</span>' : ''}
          <div class="item-list__meta">${escapeHtml(duration(r.startedAt, r.finishedAt))}</div>
          <button class="link-btn" type="button" data-open="${escapeHtml(r.folder)}">Open folder</button>
        </td>
        <td>
          <span class="report-number report-number--match">${c ? c.matches : '–'}</span>
          ${c && c.favoriteMatches ? `<div><span class="badge badge--favorite">★ ${c.favoriteMatches} favorite</span></div>` : ''}
        </td>
        <td class="cell-muted">${c ? `${c.checked} checked<br>${c.unclear} unclear<br>${c.unchecked} unchecked` : '–'}</td>
        <td class="cell-muted">${escapeHtml(r.datePosted || "–")}${r.maxPagesPerQuery ? `<br>Up to ${r.maxPagesPerQuery} pages` : ""}<br>${r.experienceYears ?? 2} yrs experience</td>
        <td>${excel}</td>
        <td><ul class="file-list">${others || '<li class="cell-muted">–</li>'}</ul></td>
      </tr>`;
    })
    .join('');
}

async function load() {
  try {
    const res = await fetch('/api/reports', { cache: 'no-store' });
    const data = await res.json();
    reports = data.reports;
    $('reportsDir').textContent = data.reportsDir;
    render();
  } catch {
    message('Could not load the reports. Is "npm start" still running?', 'danger');
  }
}

$('reportRows').addEventListener('click', async e => {
  const open = e.target.closest('[data-open]');
  if (open) {
    await post('/api/reports/open', { folder: open.dataset.open, file: open.dataset.file }, open);
    return;
  }
  const make = e.target.closest('[data-make-excel]');
  if (make) {
    make.disabled = true;
    if (await post('/api/reports/excel', { folder: make.dataset.makeExcel }, make)) await load();
    make.disabled = false;
  }
});

$('openReportsFolder').addEventListener('click', e => post('/api/reports/open-root', {}, e.currentTarget));
$('reportFilter').addEventListener('input', e => {
  filterText = e.target.value.trim().toLowerCase();
  render();
});

// Link from the Search page: /reports#<folder> highlights that run.
load().then(() => {
  const wanted = decodeURIComponent(location.hash.slice(1));
  if (wanted) {
    $('reportFilter').value = wanted;
    filterText = wanted.toLowerCase();
    render();
  }
});
