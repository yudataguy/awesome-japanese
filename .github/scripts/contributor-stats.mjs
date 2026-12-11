// GitHub profile report for self-nominations (see "Eligibility for
// Self-Nominated Items" in contributing.md). Used by contributor-stats.yml to
// post a comment on a suggestion issue so a maintainer can judge whether the
// author has a meaningful GitHub presence. It never decides anything itself.
//
// No dependencies; pure functions are exported for contributor-stats.test.mjs.
//
// CLI (needs GITHUB_TOKEN; prints the markdown comment):
//   node .github/scripts/contributor-stats.mjs <login> <owner/repo>

import { fileURLToPath } from "node:url";

export const MARKER = "<!-- contributor-stats -->";
export const AFFILIATED_RE = /I'm affiliated with this item/i;

const QUERY = `query($login: String!, $since: DateTime!) {
  user(login: $login) {
    login name createdAt bio company websiteUrl location twitterUsername
    followers { totalCount }
    following { totalCount }
    repositories(ownerAffiliations: OWNER, isFork: false, privacy: PUBLIC, first: 5,
                 orderBy: { field: STARGAZERS, direction: DESC }) {
      totalCount
      nodes { nameWithOwner url stargazerCount pushedAt isArchived }
    }
    forks: repositories(ownerAffiliations: OWNER, isFork: true, privacy: PUBLIC) { totalCount }
    repositoriesContributedTo(contributionTypes: [COMMIT, PULL_REQUEST, ISSUE, PULL_REQUEST_REVIEW],
                              includeUserRepositories: false) { totalCount }
    contributionsCollection(from: $since) {
      totalCommitContributions totalPullRequestContributions
      totalIssueContributions totalPullRequestReviewContributions
      restrictedContributionsCount
      contributionCalendar { totalContributions weeks { contributionDays { contributionCount } } }
    }
  }
}`;

async function gh(path, token, init = {}) {
  const res = await fetch(`https://api.github.com${path}`, {
    ...init,
    headers: {
      authorization: `Bearer ${token}`,
      accept: "application/vnd.github+json",
      "user-agent": "awesome-japanese-contributor-stats",
      ...init.headers,
    },
  });
  if (!res.ok) throw new Error(`${path}: ${res.status} ${await res.text()}`);
  return res.json();
}

const searchCount = async (q, token) =>
  (await gh(`/search/issues?per_page=1&q=${encodeURIComponent(q)}`, token)).total_count;

// Everything the report needs, in one plain object.
export async function fetchStats(login, repo, token, now = new Date()) {
  const since = new Date(now);
  since.setFullYear(since.getFullYear() - 1);
  const gql = await gh("/graphql", token, {
    method: "POST",
    body: JSON.stringify({ query: QUERY, variables: { login, since: since.toISOString() } }),
  });
  if (gql.errors?.length) throw new Error(gql.errors.map((e) => e.message).join("; "));
  const u = gql.data.user;
  if (!u) throw new Error(`No GitHub user ${login}`);
  const cc = u.contributionsCollection;
  const days = cc.contributionCalendar.weeks.flatMap((w) => w.contributionDays);
  const [mergedExternalPRs, repoIssues, repoPRs] = await Promise.all([
    searchCount(`is:pr is:merged author:${login} -user:${login}`, token),
    searchCount(`repo:${repo} is:issue author:${login}`, token),
    searchCount(`repo:${repo} is:pr author:${login}`, token),
  ]);
  return {
    login: u.login,
    name: u.name,
    createdAt: u.createdAt,
    bio: u.bio,
    company: u.company,
    websiteUrl: u.websiteUrl,
    location: u.location,
    twitter: u.twitterUsername,
    followers: u.followers.totalCount,
    following: u.following.totalCount,
    sourceRepos: u.repositories.totalCount,
    forkRepos: u.forks.totalCount,
    topRepos: u.repositories.nodes,
    contributedTo: u.repositoriesContributedTo.totalCount,
    year: {
      total: cc.contributionCalendar.totalContributions,
      commits: cc.totalCommitContributions,
      prs: cc.totalPullRequestContributions,
      issues: cc.totalIssueContributions,
      reviews: cc.totalPullRequestReviewContributions,
      private: cc.restrictedContributionsCount,
      activeDays: days.filter((d) => d.contributionCount > 0).length,
    },
    mergedExternalPRs,
    thisRepo: { issues: repoIssues, prs: repoPRs },
    now: now.toISOString(),
  };
}

export function ageText(fromIso, nowIso) {
  const days = Math.floor((Date.parse(nowIso) - Date.parse(fromIso)) / 86_400_000);
  if (days < 60) return `${days} days`;
  if (days < 730) return `${Math.floor(days / 30.44)} months`;
  return `${(days / 365.25).toFixed(1)} years`;
}

// Short warnings shown above the numbers, to draw the maintainer's eye.
// Returns an array of strings; empty means nothing stood out.
export function signals(s) {
  // TODO(maintainer): decide what counts as a red flag. See PR description.
  return [];
}

export function formatReport(s) {
  const y = s.year;
  const flags = signals(s);
  const profile = [s.name, s.company, s.location].filter(Boolean).join(" · ");
  const links = [
    s.websiteUrl && `[website](${s.websiteUrl})`,
    s.twitter && `[@${s.twitter} on X](https://x.com/${s.twitter})`,
  ].filter(Boolean);
  const repos = s.topRepos.length
    ? s.topRepos
        .map((r) => `| [${r.nameWithOwner}](${r.url}) | ${r.stargazerCount} | ${r.pushedAt.slice(0, 10)}${r.isArchived ? " (archived)" : ""} |`)
        .join("\n")
    : "| _none_ | | |";
  return `${MARKER}
### GitHub profile: [@${s.login}](https://github.com/${s.login})

Self-nominated items need the submitter to have a meaningful GitHub presence ([contributing.md](../blob/main/contributing.md#eligibility-for-self-nominated-items)). These numbers are for the maintainer's review; they aren't a pass/fail score.
${flags.length ? `\n> [!NOTE]\n${flags.map((f) => `> - ${f}`).join("\n")}\n` : ""}
${profile ? `**${profile}**  \n` : ""}${s.bio ? `_${s.bio.replace(/\s+/g, " ").replace(/@/g, "@​").trim()}_  \n` : ""}${links.length ? links.join(" · ") : ""}

| | |
|---|---|
| Account age | ${ageText(s.createdAt, s.now)} (since ${s.createdAt.slice(0, 10)}) |
| Followers / following | ${s.followers} / ${s.following} |
| Public repos (source / forks) | ${s.sourceRepos} / ${s.forkRepos} |
| Contributions, last 12 months | ${y.total} on ${y.activeDays} days |
| ↳ commits · PRs · issues · reviews | ${y.commits} · ${y.prs} · ${y.issues} · ${y.reviews} |
| ↳ private (count only) | ${y.private} |
| Merged PRs to others' repos (all time) | ${s.mergedExternalPRs} |
| Others' repos contributed to (last 12 months) | ${s.contributedTo} |
| Issues / PRs in this repo (incl. this one) | ${s.thisRepo.issues} / ${s.thisRepo.prs} |

**Top repos by stars**

| Repo | ★ | Last push |
|---|---|---|
${repos}

_Posted automatically by the contributor stats workflow. A maintainer can rerun it with \`/stats\` or \`/stats @user\`._
`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [login, repo] = process.argv.slice(2);
  const token = process.env.GITHUB_TOKEN;
  if (!login || !repo || !token) {
    console.error("usage: GITHUB_TOKEN=… node contributor-stats.mjs <login> <owner/repo>");
    process.exit(2);
  }
  process.stdout.write(formatReport(await fetchStats(login, repo, token)));
}
