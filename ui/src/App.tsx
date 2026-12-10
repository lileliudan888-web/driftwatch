import { useEffect, useMemo, useState } from 'react';
import type { Decision, Finding, RadarReport, Severity } from '../../src/core/types.js';
import { formatDate } from '../../src/core/text.js';
import { loadRadar, recordDecision, type DataMode } from './api.js';

const SEVERITY_LABEL: Record<Severity, string> = {
  critical: 'Critical',
  high: 'High',
  medium: 'Medium',
  low: 'Low',
};

const KIND_LABEL: Record<string, string> = {
  'no-new-dependency': 'Dependency freeze',
  'api-freeze': 'API freeze',
  deadline: 'Deadline',
  'scope-cut': 'Scope cut',
  owner: 'Owner',
};

const RULE_LABEL: Record<string, string> = {
  'dependency-drift': 'Dependency freeze',
  'api-freeze-drift': 'API freeze',
  'deadline-drift': 'Deadline',
  'scope-cut-drift': 'Scope cut',
  'owner-drift': 'Owner',
  'silent-supersede': 'Superseded decision',
  'stale-decision': 'Stale decision',
};

const VERDICT_COPY: Record<RadarReport['verdict']['level'], string> = {
  'at-risk': 'At risk',
  watch: 'Watch',
  aligned: 'Aligned',
};

function Stat({ value, label }: { value: number | string; label: string }) {
  return (
    <div className="stat">
      <span className="stat__value">{value}</span>
      <span className="stat__label">{label}</span>
    </div>
  );
}

function EvidenceList({ finding }: { finding: Finding }) {
  return (
    <ul className="evidence">
      {finding.evidence.map((item) => (
        <li key={`${item.label}-${item.url}`}>
          <a href={item.url} target="_blank" rel="noreferrer">
            {item.label}
          </a>
          <span className="evidence__detail">{item.detail}</span>
          {item.at ? <time dateTime={item.at}>{formatDate(item.at)}</time> : null}
        </li>
      ))}
    </ul>
  );
}

function FindingCard({
  finding,
  selected,
  onSelect,
}: {
  finding: Finding;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <li>
      <button
        type="button"
        className={`card${selected ? ' card--selected' : ''}`}
        onClick={onSelect}
        aria-pressed={selected}
      >
        <span className={`pill pill--${finding.severity}`}>{SEVERITY_LABEL[finding.severity]}</span>
        <span className="card__title">{finding.title}</span>
        <span className="card__meta">
          {RULE_LABEL[finding.ruleId] ?? finding.ruleId} · decision {finding.decisionId}
        </span>
      </button>
    </li>
  );
}

function DetailPanel({ finding, report }: { finding: Finding | undefined; report: RadarReport }) {
  const decision = finding
    ? report.decisions.find((d) => d.id === finding.decisionId)
    : undefined;

  if (!finding) {
    return (
      <aside className="detail detail--empty">
        <p>Select a finding to see the decision it contradicts.</p>
      </aside>
    );
  }

  return (
    <aside className="detail">
      <div className="detail__head">
        <span className={`pill pill--${finding.severity}`}>{SEVERITY_LABEL[finding.severity]}</span>
        <span className="detail__score">confidence {(finding.confidence * 100).toFixed(0)}%</span>
      </div>
      <h2>{finding.title}</h2>
      <p className="detail__body">{finding.detail}</p>

      <h3>What to do</h3>
      <p className="detail__next">{finding.recommendation}</p>

      <h3>Evidence</h3>
      <EvidenceList finding={finding} />

      {decision ? (
        <>
          <h3>Decision on record</h3>
          <blockquote className="quote">
            “{decision.quote}”
            <footer>
              {decision.source.label} · {formatDate(decision.decidedAt)} ·{' '}
              {decision.constraint ? KIND_LABEL[decision.constraint.kind] : 'untyped'}
            </footer>
          </blockquote>
        </>
      ) : null}

      {finding.askPeople.length > 0 ? (
        <>
          <h3>Ask</h3>
          <ul className="chips">
            {finding.askPeople.map((person) => (
              <li key={person}>{person}</li>
            ))}
          </ul>
        </>
      ) : null}
    </aside>
  );
}

function LedgerTable({
  decisions,
  onSelect,
}: {
  decisions: Decision[];
  onSelect: (id: string) => void;
}) {
  return (
    <div className="ledger">
      <table>
        <thead>
          <tr>
            <th>Decided</th>
            <th>Type</th>
            <th>Statement</th>
            <th>Recorded in</th>
            <th>Confidence</th>
          </tr>
        </thead>
        <tbody>
          {decisions.map((decision) => (
            <tr key={decision.id} className={decision.supersededBy ? 'ledger__row--superseded' : ''}>
              <td className="nowrap">{formatDate(decision.decidedAt)}</td>
              <td>
                <span className="kind">
                  {decision.constraint ? KIND_LABEL[decision.constraint.kind] : 'Unstructured'}
                </span>
              </td>
              <td>
                <button type="button" className="linkbutton" onClick={() => onSelect(decision.id)}>
                  {decision.statement}
                </button>
                {decision.supersededBy ? <span className="tag">superseded</span> : null}
              </td>
              <td>
                <a href={decision.source.url} target="_blank" rel="noreferrer">
                  {decision.source.label}
                </a>
              </td>
              <td className="nowrap">{(decision.confidence * 100).toFixed(0)}%</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function RecordDecision({
  mode,
  projectKey,
  onRecorded,
}: {
  mode: DataMode;
  projectKey: string;
  onRecorded: (report: RadarReport) => void;
}) {
  const [statement, setStatement] = useState('');
  const [kind, setKind] = useState('api-freeze');
  const [status, setStatus] = useState<'idle' | 'saving' | 'error'>('idle');
  const [message, setMessage] = useState('');

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setStatus('saving');
    setMessage('');
    try {
      const { report } = await recordDecision({ projectKey, statement, kind });
      setStatement('');
      setStatus('idle');
      onRecorded(report);
    } catch (error) {
      setStatus('error');
      setMessage((error as Error).message);
    }
  }

  return (
    <form className="record" onSubmit={submit}>
      <div className="record__head">
        <h3>Record a decision</h3>
        <p>
          Written to the project ledger in the same <code>:::decision</code> format the parser
          reads, so it is checkable the moment it lands.
        </p>
      </div>
      <label>
        Statement
        <input
          value={statement}
          onChange={(event) => setStatement(event.target.value)}
          placeholder="e.g. Freeze the public REST API until v2.6 ships"
          minLength={8}
          required
        />
      </label>
      <label>
        Type
        <select value={kind} onChange={(event) => setKind(event.target.value)}>
          <option value="api-freeze">API freeze</option>
          <option value="no-new-dependency">Dependency freeze</option>
          <option value="deadline">Deadline</option>
          <option value="scope-cut">Scope cut</option>
          <option value="owner">Owner</option>
        </select>
      </label>
      <button type="submit" className="primary" disabled={status === 'saving' || mode !== 'forge'}>
        {status === 'saving' ? 'Recording…' : 'Record'}
      </button>
      {mode !== 'forge' ? (
        <p className="hint">
          Demo snapshot: install the app on a Jira site to write decisions into its ledger.
        </p>
      ) : null}
      {status === 'error' ? <p className="error">{message}</p> : null}
    </form>
  );
}

export function App({ initialReport }: { initialReport?: RadarReport }) {
  const [report, setReport] = useState<RadarReport | null>(initialReport ?? null);
  const [mode, setMode] = useState<DataMode>(initialReport ? 'snapshot' : 'snapshot');
  const [error, setError] = useState('');
  const [tab, setTab] = useState<'radar' | 'ledger'>('radar');
  const [selectedId, setSelectedId] = useState<string>(initialReport?.findings[0]?.id ?? '');
  const [filter, setFilter] = useState<'all' | Severity>('all');

  useEffect(() => {
    if (initialReport) return;
    let cancelled = false;
    loadRadar()
      .then(({ report: next, mode: nextMode }) => {
        if (cancelled) return;
        setReport(next);
        setMode(nextMode);
        setSelectedId(next.findings[0]?.id ?? '');
      })
      .catch((err: Error) => setError(err.message));
    return () => {
      cancelled = true;
    };
  }, [initialReport]);

  const visibleFindings = useMemo(() => {
    if (!report) return [];
    return filter === 'all'
      ? report.findings
      : report.findings.filter((finding) => finding.severity === filter);
  }, [report, filter]);

  const selected = report?.findings.find((finding) => finding.id === selectedId);

  if (error) {
    return (
      <div className="app">
        <p className="error">Driftwatch could not read this project: {error}</p>
      </div>
    );
  }

  if (!report) {
    return (
      <div className="app app--loading">
        <span className="spinner" aria-hidden="true" /> Reading decisions and work items…
      </div>
    );
  }

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span className="logo" aria-hidden="true">
            ◈
          </span>
          <span className="brand__name">Driftwatch</span>
        </div>
        <div className="project">
          <strong>{report.projectKey}</strong> · {report.projectName}
        </div>
        <div className={`mode mode--${mode}`}>
          {mode === 'forge' ? 'live project' : 'demo snapshot'}
        </div>
      </header>

      <section className={`verdict verdict--${report.verdict.level}`}>
        <div className="verdict__level">{VERDICT_COPY[report.verdict.level]}</div>
        <h1>{report.verdict.headline}</h1>
        <div className="verdict__stats">
          <Stat value={report.stats.decisions} label="decisions" />
          <Stat value={report.stats.structuredDecisions} label="machine-checkable" />
          <Stat value={report.stats.openWorkItems} label="open items" />
          <Stat value={report.stats.pullRequests} label="pull requests" />
          <Stat value={report.stats.sourcesScanned} label="sources read" />
        </div>
      </section>

      <nav className="tabs">
        <button
          type="button"
          className={tab === 'radar' ? 'tab tab--active' : 'tab'}
          onClick={() => setTab('radar')}
        >
          Radar <span className="count">{report.findings.length}</span>
        </button>
        <button
          type="button"
          className={tab === 'ledger' ? 'tab tab--active' : 'tab'}
          onClick={() => setTab('ledger')}
        >
          Ledger <span className="count">{report.decisions.length}</span>
        </button>
        <span className="tabs__generated">as of {formatDate(report.generatedAt)}</span>
      </nav>

      {tab === 'radar' ? (
        <main className="grid">
          <div className="column">
            <div className="filters" role="group" aria-label="Filter findings">
              {(['all', 'high', 'medium', 'low'] as const).map((level) => (
                <button
                  key={level}
                  type="button"
                  className={filter === level ? 'chip chip--active' : 'chip'}
                  onClick={() => setFilter(level)}
                >
                  {level === 'all' ? 'All' : SEVERITY_LABEL[level]}
                </button>
              ))}
            </div>
            <ul className="cards">
              {visibleFindings.map((finding) => (
                <FindingCard
                  key={finding.id}
                  finding={finding}
                  selected={finding.id === selectedId}
                  onSelect={() => setSelectedId(finding.id)}
                />
              ))}
              {visibleFindings.length === 0 ? (
                <li className="empty">Nothing at this severity.</li>
              ) : null}
            </ul>
          </div>
          <DetailPanel finding={selected} report={report} />
        </main>
      ) : (
        <main className="column">
          <LedgerTable
            decisions={report.decisions}
            onSelect={(id) => {
              const finding = report.findings.find((f) => f.decisionId === id);
              if (finding) setSelectedId(finding.id);
              setTab('radar');
            }}
          />
          <RecordDecision
            mode={mode}
            projectKey={report.projectKey}
            onRecorded={(next) => setReport(next)}
          />
        </main>
      )}

      <footer className="footer">
        Deterministic engine · same output on every run · reads only what the viewer can already
        see.
      </footer>
    </div>
  );
}
