# Deployment record — Driftwatch on Atlassian Forge

Everything below was executed and verified against the live Atlassian site on
**11 December 2026**. Use it to redeploy, to fill the Devpost form, or to hand a
judge a working install.

## Identifiers

| What | Value |
| --- | --- |
| App ID | `ari:cloud:ecosystem::app/6155b1e1-8b0c-4dfa-ae0f-03c619dc9cbd` |
| Developer Space | `Driftwatch` (`5ca1542c-24d8-49ea-9bfe-ee82a993effc`) |
| Atlassian account | `lileliudan888@gmail.com` (sign-in method: Google) |
| Developer site | https://one-atlas-xpui.atlassian.net (free developer site, Jira + Confluence) |
| Demo project used for testing | `TD` — Tally Dev |
| Production version deployed | `3.2.0` (11 Dec 2026) — `3.1.0` was the first judged build |
| Privacy policy (served by the app) | https://6155b1e1-8b0c-4dfa-ae0f-03c619dc9cbd.hello.atlassian-dev.net/x1/xExZGSIfhT-VPoyQvmiP2N4ZV9I |

## Installation link for judges

Distribution is set to **Sharing with anyone**, for **Jira** and **Confluence**:

```
https://developer.atlassian.com/console/install/6155b1e1-8b0c-4dfa-ae0f-03c619dc9cbd?signature=AYABeN%2BK%2Fv%2BgbLZWMf4Bu3OYFUEAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBWUP6Si28KOHUxnEazWtyBgAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDD%2FA%2Fg0BxG3zJ7EUMgIBEIA7PME5NhPaa%2BncH3pJcqG9h9SeLkUD2EiUsRbs8jW%2B1bAeWDbktfOZoVc07%2BDHxkED70G9vlXFa3Ia8Q0AB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgFDCrRI1NRBDFqNUQeZID%2FbAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQM5ScDvtmKtDzxCtigAgEQgDt9p4klyB9%2Br4z3SUP9VHgEOf6cw17FpoSDIeBLq8J7iGB0lKTgf18ntsYEQBLw4j7o57QIEsosFhKdzwAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEARcmCSyeb3yCHiDniXaPyCAAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAw2SR6d50AsiCz6Q6sCARCAO8GNj9co%2BSbvEkEoHvfoMM%2FCae4lXQmlnRpcE4APpDI7f8%2BmJIxtt1VgUS2tAZT8zBmaAc4ljuPHgFSSAgAAAAAMAAAQAAAAAAAAAAAAAAAAAPx2GLlmjdvUQxlelpkHfh7%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADJWWhcW7hQqGYVY7LZmh1%2B2086gPnyVCdAjCD2xiO4l6qamxzJ2uOsrglVnZf9FMp7JYO0BxJKxOvyzRw5PS2jcKC0%3D&product=jira&product=confluence
```

Regenerate it any time at
`https://developer.atlassian.com/console/myapps/6155b1e1-8b0c-4dfa-ae0f-03c619dc9cbd/manage/distribution`.

## What was run

```bash
# toolchain: Node 22.24.0 + Forge CLI 16.1.0
forge lint                                  # No issues found
forge register driftwatch -s <developer-space-id>
forge site provision                        # demo site: one-atlas-xpui.atlassian.net
npm run build:ui
forge deploy -e production --approve MAJOR_VERSION_RULE
forge install -e production -p Jira       -s one-atlas-xpui.atlassian.net --confirm-scopes
forge install -e production -p Confluence -s one-atlas-xpui.atlassian.net --confirm-scopes
forge webtrigger create -f privacy-policy -s one-atlas-xpui.atlassian.net -e production -p Jira
```

`forge lint` and `forge deploy` authenticate with `FORGE_EMAIL` and
`FORGE_API_TOKEN`; the token lives in the operator's vault, not in this repo.

A later code-only release uses the same flow without the approval flag:

```bash
npm run build:ui
forge deploy -e production          # 3.2.0, no scope change, installs stay on major version 3
```

`3.2.0` fixes the release resolver in `src/core/rules.ts`: a decision that names
a version Jira does not have is now reported as a missing version instead of
being checked against whichever release happened to be the only unreleased one.

## Verified on the live site

Re-checked after the `3.2.0` deploy on 11 Dec 2026, 12:33 (Asia/Bangkok): the
**Driftwatch** tab on Tally Dev (`TD`) loads the new build and renders a live
verdict — *At risk — 1 place where the written decision and the live work
disagree* — with 10 decisions / 9 machine-checkable / 9 open items / 0 pull
requests / 12 sources read. The project has no connected repository at the
moment, which is why the pull-request count is 0.

- The **Driftwatch** project tab appears under a Jira project (Tally Dev, `TD`)
  and renders a real verdict from live Jira data: *"At risk — 1 place where the
  written decision and the live work disagree"*, 8 decisions / 7
  machine-checkable / 5 open items / 8 sources read, with findings for the
  release-date drift (high), the API freeze (medium) and the owner drift (low).
- **Record a decision** writes into Forge storage and the new decision appears in
  the ledger immediately (`DRIFTWATCH-LEDGER`, confidence 100%), superseding the
  older freeze decision it replaces.
- The privacy policy web trigger answers `200 text/html`.

## Two deployment-specific notes

1. **`app.rovo` is mandatory from 5 January 2027** for any app with `rovo:mcp`.
   `manifest.yml` now declares `app.rovo` (tag `drift`), so later deploys keep
   working past that date. Older Forge CLI versions reject the field — use
   16.1.0 or newer.
2. **No longer "Runs on Atlassian" eligible.** The privacy policy is served by a
   `webtrigger`, which makes the app ineligible for the Runs on Atlassian trust
   programme. That only affects a Marketplace listing badge, not judging. If RoA
   matters more than self-hosting the policy, host `docs/PRIVACY.md` on the
   public repo instead, drop the `webtrigger` module and redeploy.

## Known limitation

When the resolver runs from the Jira project page, the Confluence content search
can come back `Authentication Required` (cross-product user consent). The app
degrades to Jira-only data and logs a warning instead of failing; the Confluence
install is in place, so a fresh consent for the Confluence product fixes it.
