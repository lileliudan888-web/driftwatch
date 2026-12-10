/**
 * Public privacy policy page. Served by the `privacy-policy` web trigger so the
 * app's distribution page can link to a policy that lives with the app itself
 * rather than on a separate host.
 */
const POLICY_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Driftwatch — Privacy Policy</title>
<style>
  :root { color-scheme: light dark; }
  body { margin: 0 auto; max-width: 46rem; padding: 2.5rem 1.25rem 4rem;
         font: 16px/1.65 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
  h1 { font-size: 1.9rem; line-height: 1.2; margin: 0 0 .25rem; }
  h2 { font-size: 1.1rem; margin: 2rem 0 .5rem; }
  p, li { color: inherit; }
  .meta { opacity: .7; margin-top: 0; }
  code { font-size: .95em; }
</style>
</head>
<body>
<h1>Driftwatch — Privacy Policy</h1>
<p class="meta">Last updated: 11 December 2026</p>

<p>Driftwatch is an Atlassian Forge app. It runs entirely inside the Atlassian
site where it is installed, and it sends no data outside Atlassian.</p>

<h2>What Driftwatch reads</h2>
<ul>
  <li>Jira work items, versions and comments, and Confluence pages, <strong>only
  for the signed-in viewer and only where that viewer already has permission to
  read them</strong>. Calls are made as the current user, so the app never sees
  more than the person using it.</li>
  <li>Linked pull request metadata from Teamwork Graph, again only for content
  the current user can already see.</li>
</ul>

<h2>What Driftwatch stores</h2>
<ul>
  <li>Decisions recorded through the app ("Record a decision"), kept in
  Atlassian Forge storage for the site where the app is installed. Forge storage
  is part of the site's own Atlassian tenancy; Driftwatch keeps no copy
  elsewhere.</li>
  <li>Nothing else: no analytics, no advertising identifiers, no cookies of its
  own, and no third-party servers.</li>
</ul>

<h2>Who can see it</h2>
<p>Recorded decisions are visible to users of the same Jira project through the
app. Site administrators control who has access, as with any other content in
the site.</p>

<h2>Retention and deletion</h2>
<p>Recorded decisions stay in Forge storage until they are deleted by a project
administrator or until the app is uninstalled, at which point Atlassian removes
the app's storage for that site.</p>

<h2>Contact</h2>
<p>Questions about this policy:
<a href="mailto:lileliudan888@gmail.com">lileliudan888@gmail.com</a></p>
</body>
</html>
`;

export const privacyPolicy = async () => ({
  statusCode: 200,
  headers: { 'Content-Type': ['text/html; charset=utf-8'] },
  body: POLICY_HTML,
});
