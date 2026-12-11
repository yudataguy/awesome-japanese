// Run: node --test .github/scripts/
import { test } from "node:test";
import assert from "node:assert/strict";
import { AFFILIATED_RE, MARKER, ageText, formatReport } from "./contributor-stats.mjs";

const STATS = {
  login: "newdev",
  name: "New Dev",
  createdAt: "2026-11-26T00:00:00Z",
  bio: "I make   ExampleApp. Ping @friend",
  company: null,
  websiteUrl: "https://example.app",
  location: null,
  twitter: null,
  followers: 0,
  following: 0,
  sourceRepos: 0,
  forkRepos: 2,
  topRepos: [],
  contributedTo: 3,
  year: { total: 6, commits: 0, prs: 2, issues: 1, reviews: 0, private: 0, activeDays: 1 },
  mergedExternalPRs: 0,
  thisRepo: { issues: 1, prs: 0 },
  now: "2026-12-10T00:00:00Z",
};

test("ageText scales units", () => {
  assert.equal(ageText("2026-11-26T00:00:00Z", "2026-12-10T00:00:00Z"), "14 days");
  assert.equal(ageText("2026-01-01T00:00:00Z", "2026-12-10T00:00:00Z"), "11 months");
  assert.equal(ageText("2016-12-10T00:00:00Z", "2026-12-10T00:00:00Z"), "10.0 years");
});

test("report starts with the marker the workflow dedupes on", () => {
  assert.ok(formatReport(STATS).startsWith(MARKER));
});

test("report shows the key numbers", () => {
  const r = formatReport(STATS);
  assert.match(r, /\| Account age \| 14 days \(since 2026-11-26\) \|/);
  assert.match(r, /\| Public repos \(source \/ forks\) \| 0 \/ 2 \|/);
  assert.match(r, /\| Contributions, last 12 months \| 6 on 1 days \|/);
  assert.match(r, /_none_/);
});

test("bio mentions don't ping anyone", () => {
  const r = formatReport(STATS);
  assert.match(r, /I make ExampleApp\. Ping @​friend/);
  assert.doesNotMatch(r, /@friend/);
});

test("affiliation is detected from the issue form", () => {
  assert.ok(AFFILIATED_RE.test("### Your role\n\nI'm affiliated with this item (I built or work on it)"));
  assert.ok(!AFFILIATED_RE.test("### Your role\n\nI'm nominating someone else's resource"));
});
