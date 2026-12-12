/* fawpie — Live GitHub Activity & Contribution Dashboard */
const USERNAME = 'fawpie';
const SNAPSHOT_URL = 'data/github.json';
const DEFAULT_BIO =
  'Building open-source cross-platform apps, Android kernels, GSI toolkits, and lightweight system utilities.';

const LANG_COLORS = {
  Kotlin: '#A97BFF',
  TypeScript: '#3178C6',
  JavaScript: '#F7DF1E',
  C: '#555555',
  'C++': '#F34B7D',
  Shell: '#89E051',
  Python: '#3572A5',
  HTML: '#E34C26',
  CSS: '#563D7C',
  Rust: '#DEA584',
  Java: '#B07219',
};

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

let state = {
  profile: null,
  contributions: null,
  repos: [],
  commits: [],
  releases: [],
  generatedAt: null,
  sortBy: 'updated',
  langFilter: 'ALL',
  search: '',
};

function relTime(iso) {
  if (!iso) return '--';
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  const min = Math.floor(diffSec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  const days = Math.floor(hr / 24);
  if (days < 30) return `${days}d ago`;
  const mo = Math.floor(days / 30);
  if (mo < 12) return `${mo}mo ago`;
  return `${Math.floor(mo / 12)}y ago`;
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatDayLabel(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return `${MONTH_NAMES[(m || 1) - 1]} ${d}, ${y}`;
}

function updateClock() {
  const el = document.getElementById('os-clock');
  if (!el) return;
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  el.textContent = `${hh}:${mm}`;
}

function initControls() {
  document.getElementById('repo-search').addEventListener('input', (e) => {
    state.search = e.target.value.trim().toLowerCase();
    renderRepos();
  });

  document.querySelectorAll('.sort-group .chip').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.sort-group .chip').forEach((b) => b.classList.remove('chip--active'));
      btn.classList.add('chip--active');
      state.sortBy = btn.dataset.sort;
      renderRepos();
    });
  });

  updateClock();
  setInterval(updateClock, 15000);
}

function renderAll() {
  renderProfile();
  renderContributions();
  renderReleases();
  renderCommits();
  renderLangFilters();
  renderRepos();

  const footerUpdated = document.getElementById('footer-updated');
  footerUpdated.textContent = `Updated: ${state.generatedAt ? relTime(state.generatedAt) : 'just now'}`;
}

function renderProfile() {
  const p = state.profile;
  if (p) {
    if (p.avatar_url) document.getElementById('profile-avatar').src = p.avatar_url;
    document.getElementById('profile-name').textContent = p.name || p.login || USERNAME;
    const cleanBio = (p.bio || '').trim();
    document.getElementById('profile-bio').textContent = cleanBio.length >= 16 ? cleanBio : DEFAULT_BIO;
    document.getElementById('stat-repos').textContent = p.public_repos ?? state.repos.length;
    document.getElementById('stat-followers').textContent = p.followers ?? 0;
  }
  const totalStars = state.repos.reduce((acc, r) => acc + (r.stargazers_count || 0), 0);
  document.getElementById('stat-stars').textContent = totalStars;

  const sortedByPush = [...state.repos].sort(
    (a, b) => new Date(b.pushed_at || b.updated_at) - new Date(a.pushed_at || a.updated_at)
  );
  const latest = sortedByPush[0];
  if (latest) {
    document.getElementById('stat-lastpush').textContent = relTime(latest.pushed_at || latest.updated_at);
    const link = document.getElementById('spotlight-link');
    link.textContent = `${latest.name} (${latest.language || 'Code'}) ↗`;
    link.href = latest.html_url;
    document.getElementById('spotlight-desc').textContent =
      latest.description || 'Active open-source development repository.';
  }
}

function buildFallbackCalendar() {
  const counts = {};
  state.commits.forEach((c) => {
    const day = (c.date || '').slice(0, 10);
    if (day) counts[day] = (counts[day] || 0) + 1;
  });
  const today = new Date();
  const end = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
  const start = new Date(end);
  start.setUTCDate(start.getUTCDate() - 364);
  start.setUTCDate(start.getUTCDate() - start.getUTCDay()); // align to Sunday

  const weeks = [];
  let total = 0;
  const cur = new Date(start);
  while (cur <= end) {
    const days = [];
    const firstDay = cur.toISOString().slice(0, 10);
    for (let d = 0; d < 7; d++) {
      const iso = cur.toISOString().slice(0, 10);
      if (cur <= end) {
        const count = counts[iso] || 0;
        total += count;
        const level = count === 0 ? 0 : count === 1 ? 1 : count <= 3 ? 2 : count <= 6 ? 3 : 4;
        days.push({ date: iso, count, level });
      }
      cur.setUTCDate(cur.getUTCDate() + 1);
    }
    weeks.push({ firstDay, days });
  }
  return { totalContributions: total, weeks };
}

function renderContributions() {
  const totalEl = document.getElementById('contrib-total');
  const monthsEl = document.getElementById('contrib-months');
  const gridEl = document.getElementById('contrib-grid');
  const tooltip = document.getElementById('contrib-tooltip');

  const cal = state.contributions?.weeks?.length ? state.contributions : buildFallbackCalendar();
  totalEl.textContent = `${cal.totalContributions} contributions in the last year`;

  // Month header labels positioned above the week column where a new month begins
  let lastMonth = -1;
  monthsEl.innerHTML = cal.weeks
    .map((w, idx) => {
      const firstDate = w.days?.[0]?.date || w.firstDay;
      const month = Number((firstDate || '').split('-')[1]) - 1;
      let label = '';
      if (!Number.isNaN(month) && month !== lastMonth) {
        // Avoid crowded label on the very last partial column
        if (idx < cal.weeks.length - 1) label = MONTH_NAMES[month];
        lastMonth = month;
      }
      return `<span>${label}</span>`;
    })
    .join('');

  gridEl.innerHTML = cal.weeks
    .map(
      (w) =>
        `<div class="contrib-week">${(w.days || [])
          .map(
            (d) =>
              `<span class="cell lvl-${d.level}" data-date="${escapeHtml(d.date)}" data-count="${d.count}"></span>`
          )
          .join('')}</div>`
    )
    .join('');

  gridEl.onmouseover = (e) => {
    const cell = e.target.closest('.cell');
    if (!cell) return;
    const count = Number(cell.dataset.count || 0);
    const label = `${count === 0 ? 'No' : count} contribution${count === 1 ? '' : 's'} on ${formatDayLabel(cell.dataset.date)}`;
    tooltip.textContent = label;
    tooltip.hidden = false;
    const rect = cell.getBoundingClientRect();
    tooltip.style.left = `${Math.min(window.innerWidth - 220, Math.max(8, rect.left - 40))}px`;
    tooltip.style.top = `${Math.max(8, rect.top - 34)}px`;
  };
  gridEl.onmouseleave = () => {
    tooltip.hidden = true;
  };
}

function renderReleases() {
  const list = document.getElementById('releases-list');
  const badge = document.getElementById('releases-count');
  badge.textContent = `${state.releases.length} LATEST`;
  if (!state.releases.length) {
    list.innerHTML = '<div class="skeleton">No public releases yet.</div>';
    return;
  }
  list.innerHTML = state.releases
    .slice(0, 8)
    .map(
      (r) => `
      <article class="release-card">
        <div class="release-card__top">
          <a class="release-repo" href="${escapeHtml(r.html_url)}" target="_blank" rel="noopener">${escapeHtml(r.repo)}</a>
          <span class="tag-badge">${escapeHtml(r.tag_name)}</span>
        </div>
        <div class="release-meta">
          <span>${escapeHtml(r.name || r.tag_name)}</span>
          <span>${relTime(r.published_at)}</span>
        </div>
        ${r.body ? `<p class="release-notes">${escapeHtml(r.body.replace(/[#*`>]/g, '').slice(0, 180))}</p>` : ''}
      </article>`
    )
    .join('');
}

function renderCommits() {
  const feed = document.getElementById('commits-list');
  const strip = document.getElementById('activity-strip');
  const badge = document.getElementById('commits-count');
  badge.textContent = `${state.commits.length} EVENTS`;

  const buckets = new Array(14).fill(0);
  const nowMs = Date.now();
  state.commits.forEach((c) => {
    const ageDays = Math.floor((nowMs - new Date(c.date).getTime()) / 86400000);
    if (ageDays >= 0 && ageDays < 14) buckets[13 - ageDays] += 1;
  });
  const maxB = Math.max(1, ...buckets);
  strip.innerHTML = buckets
    .map((n) => `<div class="activity-bar" style="height:${Math.max(14, Math.round((n / maxB) * 100))}%" title="${n} events"></div>`)
    .join('');

  if (!state.commits.length) {
    feed.innerHTML = '<div class="skeleton">No recent public activity found.</div>';
    return;
  }
  feed.innerHTML = state.commits
    .slice(0, 20)
    .map(
      (c) => `
      <div class="commit-row">
        <div class="commit-row__top">
          <a class="commit-repo" href="https://github.com/${escapeHtml(c.repo)}" target="_blank" rel="noopener">${escapeHtml(c.repo.replace(`${USERNAME}/`, ''))}</a>
          <span class="commit-time">${relTime(c.date)}</span>
        </div>
        <div class="commit-msg">${escapeHtml(c.message)}</div>
        ${c.sha ? `<a class="commit-sha" href="https://github.com/${escapeHtml(c.repo)}/commit/${escapeHtml(c.sha)}" target="_blank" rel="noopener">#${escapeHtml(c.sha.slice(0, 7))} ↗</a>` : ''}
      </div>`
    )
    .join('');
}

function renderLangFilters() {
  const wrap = document.getElementById('lang-filters');
  const langs = ['ALL', ...new Set(state.repos.map((r) => r.language).filter(Boolean))];
  wrap.innerHTML = langs
    .map((l) => `<button class="chip ${state.langFilter === l ? 'chip--active' : ''}" data-lang="${escapeHtml(l)}" type="button">${escapeHtml(l)}</button>`)
    .join('');
  wrap.querySelectorAll('.chip').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.langFilter = btn.dataset.lang;
      renderLangFilters();
      renderRepos();
    });
  });
}

function renderRepos() {
  const grid = document.getElementById('repos-grid');
  const badge = document.getElementById('repos-count');
  let list = state.repos.filter((r) => !r.fork || r.name === 'veloce-music');
  if (state.langFilter !== 'ALL') {
    list = list.filter((r) => r.language === state.langFilter);
  }
  if (state.search) {
    list = list.filter((r) =>
      `${r.name} ${r.description || ''} ${r.language || ''}`.toLowerCase().includes(state.search)
    );
  }
  list.sort((a, b) =>
    state.sortBy === 'stars'
      ? (b.stargazers_count || 0) - (a.stargazers_count || 0)
      : new Date(b.pushed_at || b.updated_at) - new Date(a.pushed_at || a.updated_at)
  );

  badge.textContent = `${list.length} SHOWN`;
  if (!list.length) {
    grid.innerHTML = '<div class="skeleton">No matching repositories.</div>';
    return;
  }

  grid.innerHTML = list
    .map((r) => {
      const dot = LANG_COLORS[r.language] || 'var(--amber)';
      return `
      <article class="repo-card">
        <div>
          <div class="repo-card__head">
            <a class="repo-card__name" href="${escapeHtml(r.html_url)}" target="_blank" rel="noopener">${escapeHtml(r.name)}</a>
            ${r.homepage ? `<a class="commit-sha" href="${escapeHtml(r.homepage)}" target="_blank" rel="noopener">LIVE ↗</a>` : ''}
          </div>
          <p class="repo-card__desc">${escapeHtml(r.description || 'Open-source repository by fawpie.')}</p>
        </div>
        <div class="repo-card__foot">
          <span>${r.language ? `<span class="lang-dot" style="background:${dot}"></span>${escapeHtml(r.language)}` : 'Code'}</span>
          <span>★ ${r.stargazers_count || 0} · ⑂ ${r.forks_count || 0} · ${relTime(r.pushed_at || r.updated_at)}</span>
        </div>
      </article>`;
    })
    .join('');
}

async function fetchJson(url) {
  const res = await fetch(url, { headers: { Accept: 'application/vnd.github+json' } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

async function loadSnapshot() {
  try {
    const snap = await fetchJson(`${SNAPSHOT_URL}?t=${Math.floor(Date.now() / 60000)}`);
    state = { ...state, ...snap };
    renderAll();
  } catch (_) {}
}

function mergeTodayLiveActivity(events) {
  if (!state.contributions?.weeks?.length || !events?.length) return;
  const todayIso = new Date().toISOString().slice(0, 10);
  const liveTodayCount = events.reduce((acc, ev) => {
    if ((ev.created_at || '').slice(0, 10) !== todayIso) return acc;
    if (ev.type === 'PushEvent') return acc + (ev.payload?.commits?.length || 1);
    if (ev.type === 'CreateEvent' || ev.type === 'ReleaseEvent') return acc + 1;
    return acc;
  }, 0);
  if (liveTodayCount <= 0) return;

  for (const w of state.contributions.weeks) {
    for (const d of w.days || []) {
      if (d.date === todayIso && liveTodayCount > d.count) {
        state.contributions.totalContributions += liveTodayCount - d.count;
        d.count = liveTodayCount;
        d.level = d.count === 1 ? 1 : d.count <= 3 ? 2 : d.count <= 6 ? 3 : 4;
      }
    }
  }
}

async function refreshLiveFromGitHub() {
  try {
    const [profile, repos, events] = await Promise.all([
      fetchJson(`https://api.github.com/users/${USERNAME}`),
      fetchJson(`https://api.github.com/users/${USERNAME}/repos?sort=updated&per_page=100`),
      fetchJson(`https://api.github.com/users/${USERNAME}/events/public?per_page=60`),
    ]);

    const commits = [];
    for (const ev of events) {
      if (ev.type === 'PushEvent' && ev.payload?.commits?.length) {
        for (const c of ev.payload.commits.slice().reverse()) {
          commits.push({
            repo: ev.repo.name,
            sha: c.sha,
            message: (c.message || '').split('\n')[0],
            date: ev.created_at,
          });
        }
      } else if (ev.type === 'CreateEvent' && ev.payload?.ref_type === 'repository') {
        commits.push({
          repo: ev.repo.name,
          sha: '',
          message: `Created repository ${ev.repo.name}`,
          date: ev.created_at,
        });
      } else if (ev.type === 'ReleaseEvent' && ev.payload?.release) {
        commits.push({
          repo: ev.repo.name,
          sha: '',
          message: `Published release ${ev.payload.release.tag_name}`,
          date: ev.created_at,
        });
      }
    }

    const topRepos = repos.slice(0, 6);
    const relResults = await Promise.allSettled(
      topRepos.map((r) =>
        fetchJson(`https://api.github.com/repos/${USERNAME}/${r.name}/releases/latest`).then((rel) => ({
          repo: r.name,
          ...rel,
        }))
      )
    );
    const liveReleases = relResults
      .filter((x) => x.status === 'fulfilled' && x.value?.tag_name)
      .map((x) => ({
        repo: x.value.repo,
        tag_name: x.value.tag_name,
        name: x.value.name,
        html_url: x.value.html_url,
        published_at: x.value.published_at,
        body: x.value.body || '',
      }))
      .sort((a, b) => new Date(b.published_at) - new Date(a.published_at));

    state.profile = profile;
    state.repos = repos;
    if (commits.length) state.commits = commits;
    if (liveReleases.length) state.releases = liveReleases;
    mergeTodayLiveActivity(events);
    state.generatedAt = new Date().toISOString();
    renderAll();
  } catch (_) {}
}

document.addEventListener('DOMContentLoaded', async () => {
  initControls();
  await loadSnapshot();
  refreshLiveFromGitHub();
});
