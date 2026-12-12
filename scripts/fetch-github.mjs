import fs from 'node:fs';
import path from 'node:path';

const USERNAME = 'fawpie';
const TOKEN = process.env.GITHUB_TOKEN || '';
const headers = {
  Accept: 'application/vnd.github+json',
  'User-Agent': 'fawpie-github-pages-snapshot',
  ...(TOKEN ? { Authorization: `Bearer ${TOKEN}` } : {}),
};

async function gh(url) {
  const res = await fetch(url, { headers });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res.json();
}

async function fetchContributionCalendar() {
  if (!TOKEN) return null;
  const query = `
    query($login: String!) {
      user(login: $login) {
        contributionsCollection {
          contributionCalendar {
            totalContributions
            weeks {
              firstDay
              contributionDays {
                date
                contributionCount
                contributionLevel
              }
            }
          }
        }
      }
    }
  `;
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'User-Agent': 'fawpie-github-pages-snapshot',
      Authorization: `Bearer ${TOKEN}`,
    },
    body: JSON.stringify({ query, variables: { login: USERNAME } }),
  });
  if (!res.ok) return null;
  const json = await res.json();
  const cal = json?.data?.user?.contributionsCollection?.contributionCalendar;
  if (!cal) return null;

  const levelMap = {
    NONE: 0,
    FIRST_QUARTILE: 1,
    SECOND_QUARTILE: 2,
    THIRD_QUARTILE: 3,
    FOURTH_QUARTILE: 4,
  };
  return {
    totalContributions: cal.totalContributions || 0,
    weeks: (cal.weeks || []).map((w) => ({
      firstDay: w.firstDay,
      days: (w.contributionDays || []).map((d) => ({
        date: d.date,
        count: d.contributionCount || 0,
        level: levelMap[d.contributionLevel] ?? 0,
      })),
    })),
  };
}

const profile = await gh(`https://api.github.com/users/${USERNAME}`);
const repos = await gh(`https://api.github.com/users/${USERNAME}/repos?sort=updated&per_page=100`);
const events = await gh(`https://api.github.com/users/${USERNAME}/events/public?per_page=100`);
const contributions = await fetchContributionCalendar().catch(() => null);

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
  } else if (ev.type === 'ReleaseEvent' && ev.payload?.release) {
    commits.push({
      repo: ev.repo.name,
      sha: '',
      message: `Published release ${ev.payload.release.tag_name}`,
      date: ev.created_at,
    });
  } else if (ev.type === 'CreateEvent' && ev.payload?.ref_type === 'repository') {
    commits.push({
      repo: ev.repo.name,
      sha: '',
      message: `Created repository ${ev.repo.name}`,
      date: ev.created_at,
    });
  }
}

if (commits.length < 15) {
  for (const r of repos.slice(0, 6)) {
    try {
      const list = await gh(`https://api.github.com/repos/${USERNAME}/${r.name}/commits?per_page=5`);
      for (const item of list) {
        if (!commits.some((c) => c.sha === item.sha)) {
          commits.push({
            repo: `${USERNAME}/${r.name}`,
            sha: item.sha,
            message: (item.commit?.message || '').split('\n')[0],
            date: item.commit?.author?.date || r.pushed_at,
          });
        }
      }
    } catch {}
  }
}
commits.sort((a, b) => new Date(b.date) - new Date(a.date));

const releases = [];
for (const r of repos.slice(0, 15)) {
  try {
    const rel = await gh(`https://api.github.com/repos/${USERNAME}/${r.name}/releases/latest`);
    if (rel?.tag_name) {
      releases.push({
        repo: r.name,
        tag_name: rel.tag_name,
        name: rel.name || rel.tag_name,
        html_url: rel.html_url,
        published_at: rel.published_at,
        body: (rel.body || '').slice(0, 260),
      });
    }
  } catch {}
}
releases.sort((a, b) => new Date(b.published_at) - new Date(a.published_at));

const out = {
  generatedAt: new Date().toISOString(),
  profile: {
    login: profile.login,
    name: profile.name,
    bio: profile.bio,
    avatar_url: profile.avatar_url,
    public_repos: profile.public_repos,
    followers: profile.followers,
  },
  contributions,
  repos: repos.map((r) => ({
    name: r.name,
    html_url: r.html_url,
    homepage: r.homepage,
    description: r.description,
    language: r.language,
    stargazers_count: r.stargazers_count,
    forks_count: r.forks_count,
    fork: r.fork,
    updated_at: r.updated_at,
    pushed_at: r.pushed_at,
  })),
  commits: commits.slice(0, 30),
  releases: releases.slice(0, 12),
};

fs.mkdirSync('data', { recursive: true });
fs.writeFileSync(path.join('data', 'github.json'), JSON.stringify(out, null, 2));
console.log(
  `Snapshot generated: ${out.repos.length} repos, ${out.commits.length} commits, ${out.releases.length} releases, ${out.contributions?.totalContributions ?? 0} yearly contributions`
);
