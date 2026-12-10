import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import fixture from '../fixtures/pay-project.json';
import { analyze } from '../src/core/analyze.js';
import type { ProjectState } from '../src/core/types.js';
import { App } from '../ui/src/App.js';

/**
 * Render the real component tree to a static page, so the UI can be reviewed
 * (and screenshotted) without a Jira site. Run with `npm run preview:html`.
 */
const report = analyze(fixture as unknown as ProjectState);
const body = renderToStaticMarkup(createElement(App, { initialReport: report }));
const css = readFileSync(new URL('../ui/src/styles.css', import.meta.url), 'utf8');
const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Driftwatch — ${report.projectKey}</title>
<style>${css}</style>
</head><body>${body}</body></html>`;

mkdirSync(new URL('../docs/', import.meta.url), { recursive: true });
const out = new URL('../docs/preview.html', import.meta.url);
writeFileSync(out, html);
console.log(`wrote ${out.pathname} (${report.findings.length} findings)`);
