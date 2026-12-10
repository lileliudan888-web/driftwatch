# Demo video script — 2:40, under the 5-minute cap

The Codegeist rules require footage of the project working in the environment it
was built for. Record on the installed Forge app in the free demo site, not on the
static preview. Anything not yet deployed stays unrecorded — the video must show
what actually works.

Preparation before recording:

1. `npm run build:ui && forge deploy && forge install --demo-site`.
2. In the demo site's Jira project, make sure a few `:::decision` blocks and one
   or two decision comments exist (the app also records decisions itself, so you
   can create them on camera in the Ledger tab).
3. Zoom the browser to 110%, close other tabs, hide bookmarks. 1080p, system audio
   off, voice over.
4. Have `docs/preview.html` open in a second tab only if you need the fallback.

| Time | On screen | Voice over |
| --- | --- | --- |
| 0:00–0:15 | Jira project, **Driftwatch** tab opening | "This team writes its decisions in Jira comments and Confluence pages. Here is what the work looks like against them." |
| 0:15–0:35 | Verdict banner: *At risk — 3 places…*, the five stats | "Driftwatch read the project's items, comments and decision pages, and typed seven decisions into constraints it can check." |
| 0:35–1:05 | Click the dependency finding, hover the two PR evidence rows | "On 12 November the team froze new dependencies in checkout. Two pull requests touched a manifest after that, and one added Stripe. Here are the links, and here is the person to ask." |
| 1:05–1:30 | Deadline finding, then the scope-cut finding | "The release was re-dated in a Confluence decision, but the Jira version still says 4 December. And CSV export was cut from v2.5 — both tickets are still in the version." |
| 1:30–1:50 | Ledger tab, click a superseded row | "Every decision, with its type, its source and its confidence. The older release date is marked superseded instead of being counted twice." |
| 1:50–2:15 | Record a decision in the Ledger tab → verdict updates | "Recording a decision writes it back in the same block format the parser reads, so the next scan checks it immediately." |
| 2:15–2:40 | Rovo Studio: custom agent, prompt *"Find decision drift in PAY and explain the top finding."* → tool output | "The same engine is an MCP server, so an agent can ask the project what it decided and where the work drifted — no dashboard required." |

Closing line: "Driftwatch doesn't summarise your decisions. It checks them."

Do not narrate anything that is not on screen, and do not claim a rule fired if
the demo project does not show it.
