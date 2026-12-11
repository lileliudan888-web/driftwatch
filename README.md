# Driftwatch

**Decision drift radar for Jira.** Teams write their decisions in comments and
Confluence pages, then plan, code and ship from a different set of facts.
Driftwatch reads both, types the decisions it can verify, and tells you exactly
where the work has drifted from what the team decided — with the evidence and
the people to ask.

Built for **Codegeist 2026 — Apps for Software Teams**, on Atlassian Forge, with
Teamwork Graph context and a Rovo MCP server.

```
$ npm run report

Payments Platform (PAY) — AT-RISK
3 places where the written decision and the live work disagree
decisions 7 · structured 7 · open items 9 · PRs 4

[high] Dependency freeze is leaking into 2 pull requests
  “We decided not to add any new third-party dependencies to the checkout
   service this quarter” (12 Nov 2026) froze new dependencies. Since then 2
   pull requests touched dependency manifests and added 1 package
   (stripe@14.2.0).
  → Either renew the freeze explicitly or revert the added dependency before
    the release ships.

[high] v2.5 date drifted 14 days from the decision
  The team decided v2.5 ships on 18 Dec 2026, but the Jira version is dated
  4 Dec 2026. Anyone reading the release is planning against the other date.
```

---

## The problem

"Ship with confidence" needs one thing above all: the work and the decisions
about the work telling the same story. In practice they don't, and nobody
notices until the retro:

- a decision freezes the public API, and three tickets still change it;
- a decision re-dates the release, and the Jira version keeps the old date;
- a decision cuts a feature, and it is still attached to the version;
- a decision names an owner, and the work sits with someone else;
- two decisions contradict each other and neither says which one won.

Each of these is invisible in a status report and expensive in a release
post-mortem. Driftwatch turns them into a ranked, evidence-linked list.

## What it does

1. **Reads the ledger.** Every Jira comment and Confluence page the viewer can
   already see is scanned for decision language ("we decided…", "Decision:",
   "we're cutting…", "DRI for … is …"). Teams that keep a written ledger can use
   a `:::decision` block, which is parsed with full confidence.
2. **Types the decision.** Instead of a summary, Driftwatch extracts a
   *machine-checkable constraint*: a dependency freeze, an API freeze, a release
   date, a scope cut, an owner. Sentences it cannot type stay in the ledger as
   unstructured — the tool never invents a constraint it cannot quote.
3. **Compares it to reality.** Seven drift rules run against Jira work items,
   versions, pull requests and the decision's own scope. Each finding cites the
   decision, the artefact that disagrees, and a concrete next step.
4. **Says who to ask.** Participants of the decision thread plus the people now
   holding the work.
5. **Answers agents.** The same engine is exposed as an MCP server
   (`rovo:mcp`), so a Rovo custom agent or any MCP client can ask "what has this
   team decided, and where has the work drifted from it?".

## The seven drift rules

| Rule | Compares | Fires when |
| --- | --- | --- |
| `dependency-drift` | "no new dependencies" vs. merged PRs | a PR in the decision's scope touches a manifest after the freeze |
| `api-freeze-drift` | API/contract freeze vs. open work | items on the frozen surface are still open or in progress |
| `deadline-drift` | decided date vs. Jira version date | the version has another date, or none at all |
| `scope-cut-drift` | "cut X from v" vs. the version | items for X are still attached to that release |
| `silent-supersede` | decision vs. later decision | same subject, different value, nothing marks the older one |
| `stale-decision` | decision age vs. activity | older than 30 days and still the only word while work moves |
| `owner-drift` | named owner vs. assignees | the work is assigned to someone else |

Rules are deterministic: the same snapshot always produces the same report
(asserted in the test suite).

A decision that names a version governs that version only. When Jira has no
version with that name, `deadline-drift` and `scope-cut-drift` report the
missing version instead of checking whichever release happens to be the single
unreleased one; only a decision that names no version falls back that way.

## Architecture

```
src/core/            pure TypeScript engine — no Forge, no network, no clock
  types.ts             domain model (Decision, Constraint, Finding, ProjectState)
  text.ts              wiki/ADF-tolerant sentence splitting
  constraints.ts       decision language → typed constraint
  extract.ts            comment/page scan → decision ledger
  rules.ts             seven drift rules, each with evidence and scoring
  analyze.ts           verdict, filtering, single entry point
  ledger.ts            decisions recorded in-app, written back as :::decision
src/forge/           Forge integration
  data-source.ts       Jira REST + Confluence REST + Teamwork Graph → ProjectState
  adf.ts               ADF / storage-format → text
  twg.ts               Teamwork Graph (Preview) queries, degrade-never-throw
  store.ts             Forge storage (kvs) for recorded decisions
  resolvers.ts         Custom UI resolver: getRadar / getLedger / recordDecision
src/mcp/tools.ts      rovo:mcp tools: find-drift, list-decisions,
                      explain-finding, record-decision
ui/                  Custom UI app (React + Vite)
fixtures/            a realistic demo snapshot (PAY, 7 decisions, 4 PRs)
tests/               53 tests over extraction, constraints, rules, integration
```

The UI and the MCP tools call the same `analyze()`; the local preview calls it
with the bundled snapshot. There is one implementation of every judgement.

### Teamwork Graph

`jiraWorkItemLinkedExternalPullRequests` gives Driftwatch the pull requests
linked to a work item, which is what makes the dependency rule work without a
separate SCM integration. Scopes requested: `read:graph:issue:jira`,
`read:graph:page:confluence`. Every call runs as the current user, so the graph
returns only what that user can already see. If the graph is unavailable, the
app continues on Jira/Confluence REST and says so in the log rather than
inventing findings.

### MCP tools

| Tool | Input | Returns |
| --- | --- | --- |
| `find-drift` | `projectKey`, `minSeverity` | ranked findings with evidence links |
| `list-decisions` | `projectKey` | the ledger with typed constraints and sources |
| `explain-finding` | `projectKey`, `findingId` | one finding plus the decision it contradicts |
| `record-decision` | `projectKey`, `statement`, `kind` | writes to the ledger, returns the new state |

## Run it locally

No Jira site needed for the engine, the tests or the UI preview.

```bash
npm install
npm test                 # 53 tests
npm run report           # text report over fixtures/pay-project.json
npm run preview:html     # docs/preview.html — the real UI, static
npm run dev:ui           # http://127.0.0.1:5173 — same UI, live filtering
npm run build:ui         # ui/dist, the bundle Forge serves
```

## Deploy to a Jira site

Deployed and running: see **[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)** for the
app ID, the developer site, the signed installation link for judges, and the
exact commands used. Requires Node 20+ and an Atlassian account (a free
developer site is enough).

```bash
npm install -g @forge/cli
forge login                      # Atlassian email + API token
forge register                   # creates the app and prints its app id
                                 # paste that id into manifest.yml
forge site provision             # free dev site with Jira, Confluence, Rovo
npm run build:ui
forge deploy
forge install --demo-site        # or install into your own site
```

Then open a Jira project → **Driftwatch** in the project tabs.

`forge lint`, `forge deploy` and `forge install` have been run against a live
dev site; see [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## What is verified, and what is not

Verified in this repository, on every run:

- extraction, constraint parsing and all seven rules — 53 tests;
- the fixture report above, byte-identical across runs;
- TypeScript typecheck and the production UI bundle;
- the rendered UI (`docs/preview.html`), produced from the same component tree.

Verified on a live Jira site (11 Dec 2026, `docs/DEPLOYMENT.md`):

- `forge lint` clean, `forge deploy` to production, install into Jira and
  Confluence, and the judge installation link;
- the project page reading real Jira work items, comments and versions, and
  rendering findings with evidence links;
- **Record a decision** writing into Forge storage and showing up in the ledger.

Still unexercised:

- the Teamwork Graph pull-request query against a site with a connected SCM
  (no pull requests on the demo site, so that rule stays quiet);
- calling the MCP tools from Rovo Studio or an external MCP client;
- Confluence decision pages from the Jira page context (cross-product consent
  currently degrades to Jira-only; the app logs it and keeps working).

## Limits

- Decisions are found in comments and pages, not in chat or meetings; a decision
  that was only spoken does not exist for Driftwatch.
- The extractor is deliberately conservative: a hedged "I think we should…"
  never becomes a finding, so some real decisions will be missing. Recording
  them with `record-decision` is the intended fix.
- Pull request file lists and added dependencies come from the SCM data linked
  in Jira; without that link the dependency rule stays quiet instead of guessing.
- English decision language is covered; other languages need their own cue sets.

## License

MIT — see [LICENSE](LICENSE).
