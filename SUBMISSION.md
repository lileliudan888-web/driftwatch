# Devpost submission draft — Driftwatch

Everything below is submission copy for **Codegeist 2026: Build with context.
Ship with confidence.** Nothing here has been submitted to Devpost.

- **Category:** Apps for Software Teams
- **Bonus prize:** Best app with Atlassian MCP (`rovo:mcp`)
- **Deadline:** 22 Dec 2026, 12:00 PT (23 Dec, 04:00 Bangkok)
- **Repo:** _to publish (public, MIT)_
- **Video:** _to record — script in `docs/DEMO.md` (target 2:40)_
- **Installation link:** in `docs/DEPLOYMENT.md` (deployed, installed and tested on 11 Dec 2026)
- **App ID:** `ari:cloud:ecosystem::app/6155b1e1-8b0c-4dfa-ae0f-03c619dc9cbd`

---

## Project name

Driftwatch

## Elevator pitch (200 chars)

A decision drift radar for Jira: it types the decisions in your comments and
Confluence pages, then shows exactly where the live work, the release date or the
code has drifted from what the team decided.

## Inspiration

Every team has a version of this meeting. The release is about to ship and
someone asks why the API changed after the freeze, why the date moved, why the
feature we cut is still in the version. The answers exist — in last month's
comments and in a Confluence page nobody re-opened — but they are not connected
to the work, so the team re-decides the same question or, worse, ships past it.

The Codegeist brief asks for context that helps teams ship with confidence.
Confidence is not more information; it is knowing that what you wrote down still
matches what you are doing. That is a comparison, and a comparison can be
automated.

## What it does

Driftwatch reads the decision record and turns it into a checklist against
reality.

1. **Scans** the Jira comments and Confluence pages the viewer can already see
   for decision language, plus any `:::decision` block a team writes on purpose.
2. **Types** each decision into a machine-checkable constraint — dependency
   freeze, API freeze, release date, scope cut, owner — and keeps the sentence it
   came from. Sentences it cannot type stay unstructured; nothing is invented.
3. **Checks** those constraints against Jira work items, versions, linked pull
   requests and the decision's own scope, using seven drift rules.
4. **Ranks** the result with severity, a confidence score, evidence links, a
   concrete next step, and the people from the decision thread to ask.
5. **Answers agents.** The same engine is a Rovo MCP server, so a custom agent or
   any MCP client can ask what the team decided and where the work has drifted.

A verdict, not a dashboard: *"At risk — 3 places where the written decision and
the live work disagree."*

## How we built it

- **Forge + Custom UI.** A React panel in the Jira project page, one resolver
  (`getRadar`, `getLedger`, `recordDecision`), Forge storage for decisions
  recorded in the app.
- **A pure engine.** All judgement lives in `src/core`: sentence splitting,
  constraint parsing, seven rules, scoring and the verdict. It has no Forge or
  network dependency, so the app, the MCP tools, the CLI report and the tests run
  the identical code. The same snapshot always produces the same report.
- **Teamwork Graph.** `jiraWorkItemLinkedExternalPullRequests` supplies the pull
  requests linked to a work item, which is what lets the dependency rule see that
  a "no new dependencies" decision was broken in a merged PR. Calls run as the
  current user and degrade to Jira/Confluence REST instead of failing.
- **Rovo MCP.** `rovo:mcp` exposes `find-drift`, `list-decisions`,
  `explain-finding` and `record-decision` as tools, so the same findings reach
  agents working from Rovo Studio or an external MCP client.
- **Verification.** 53 tests cover extraction, constraint parsing (each type plus
  the sentences that must *not* become one), every rule in both directions, and
  an end-to-end run over a realistic snapshot. Typecheck and production bundle
  are part of the repo's CI.

## Challenges we ran into

- **Deciding what not to decide.** An extractor that guesses produces confident
  nonsense, which is worse than silence in a tool whose output people act on.
  Hedged language is scored below a threshold and dropped, and a decision without
  a typed constraint is shown as unstructured rather than turned into a finding.
- **Scope.** "We froze dependencies" must not flag a PR in another service.
  Scope comes from the labels, versions and issue keys named in the sentence, and
  the dependency rule matches the scope against the PR's file paths before it
  says anything.
- **Two generations of one decision.** A re-dated release produced two findings
  for the same release. The rules now treat only the newest decision per release
  (and per API surface) as operative, and report the older one as superseded
  instead of counting it twice.
- **Preview APIs.** Teamwork Graph is in Preview, so its field shapes are read
  defensively: a missing field costs one enrichment, never a finding.

## What's next

- Issue-panel view so the drift nearest an issue is visible while you work in it.
- Resolution flow: mark a finding "decided differently" and write the new
  decision back as a `:::decision` block, closing the loop in one click.
- A Confluence page macro for a weekly drift digest per release.
- More cue sets (starting with Portuguese and Japanese) and more scopes (Compass
  components, service ownership).

## How the project meets the technology requirement

It is a Forge app that integrates Jira (work items, versions, comments) and
Confluence (decision pages), consumes Teamwork Graph data for linked pull
requests, and exposes its engine through the `rovo:mcp` module as four MCP tools.
`manifest.yml` declares `jira:projectPage`, `rovo:mcp`, the four `action`
modules and the scopes they need.

## Judge testing instructions

1. Open the installation link and install the app on your test site.
2. Open any Jira project → **Driftwatch** in the project tab.
3. The project page reads that project's last 150 items, their comments and the
   decision pages in Confluence, then shows the verdict and findings.
4. Click a finding for its evidence, the decision quote and who to ask.
5. Ledger tab lists every decision with its typed constraint; **Record a
   decision** writes one back in the same format the parser reads.
6. For the MCP bonus: in Rovo Studio, add a custom agent with the Driftwatch
   tools and ask it *"Find decision drift in PAY and explain the top finding."*

If a project has no decision language yet, the report stays quiet and says so —
that is the honest state, not an error.

## Built with

`forge`, `react`, `typescript`, `vite`, `teamwork-graph`, `rovo-mcp`, `jira-rest`,
`confluence-rest`, `vitest`

---

# The Devpost form, field by field

The draft at `devpost.com/submit-to/31572-.../submissions/1344571` is empty (1/5
steps). These are the fields the form actually asks for, with answers ready.

**Step 1 — Project overview (public)**

- Project name: `Driftwatch`
- Elevator pitch (200 chars): `A decision drift radar for Jira: it types the decisions in your comments and Confluence pages, then shows exactly where the live work has drifted from what the team decided.`
- Thumbnail: 3:2 JPG/PNG, 5 MB max — `docs/thumbnail-3x2.png` (1600×1067, a real
  screenshot of the deployed app on the live Jira site).

**Step 2 — Project details (public)**

- About: the story in this file, section by section.
- Built with / tags: as listed above.
- "Try it out" links: repo URL + installation link.
- Video demo link: YouTube, public, under 5 minutes.

**Step 3 — Additional info (judges only, not public)**

| Field | Answer |
| --- | --- |
| Submitter type | Individual |
| Submitter country of residence | _only the user can answer this_ |
| Canada province | N/A |
| Organization name | N/A |
| Project start date | 2026-12-11 (first commit) |
| New or existing | New |
| Installation link URL | `docs/DEPLOYMENT.md` — current signed link, sharing on for Jira + Confluence |
| Testing instructions | Judge steps in this file |
| **App ID (Developer Console)** | `ari:cloud:ecosystem::app/6155b1e1-8b0c-4dfa-ae0f-03c619dc9cbd` |
| How it meets the technology requirement | See section above |
| Category | Apps for Software Teams |
| Why this category | "The product exists for one software-team moment: shipping. It reads the decisions a dev team already writes and checks them against the release it is about to ship." |
| Bonus prize | Best app with Atlassian MCP |
| Marketplace URL | leave empty unless listed |
| Experience building with Forge | Write from the real build: the pure-engine split made the app testable without a site; Teamwork Graph Preview field shapes were the friction. |
| Which AI tools | Answer honestly — this build was produced with an AI coding assistant. |
| Skills / likelihood questions | The user's own answer. |
| Three eligibility checkboxes | Tick only if true for the user. |

**Step 4 — Submit** — nothing is submitted until the user does this.

### Thumbnail

`docs/thumbnail-3x2.png` (1600×1067, 3:2) is a real screenshot of the deployed
app: the verdict banner with the top three findings, taken on the live Jira site
(Tally Dev). `docs/DEPLOYMENT.md` records how it was produced and how to retake
it after a UI change.

