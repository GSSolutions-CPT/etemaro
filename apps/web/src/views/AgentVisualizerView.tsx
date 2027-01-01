import { useEffect, useState } from 'react'
import { PhasePipeline } from '../components/PhasePipeline'
import { StrategySwitch } from '../components/StrategySwitch'
import { Pill, type PillTone } from '../components/ui'
import { useAgentsQuery } from '../hooks/useAgentsQuery'
import { inferPhase, lastDecision, lastTool } from '../lib/agentActivity'
import { isLiveAgent } from '../lib/agentSafety'
import { fmtAgo, shortAddr } from '../lib/format'
import type { StrategySummary } from '../lib/ipc'
import type { LogRecord } from '../lib/logs'
import type { AgentTelemetry } from '../stores/telemetryStore'
import { useTelemetryStore } from '../stores/telemetryStore'
import { useUiStore } from '../stores/uiStore'

const CLOCK_TICK_MS = 5000

interface Props {
  writeTools: ReadonlySet<string>
  strategies: StrategySummary[]
}

const STATUS_LABEL: Record<'running' | 'idle' | 'stopped' | 'error', string> = {
  running: 'Running',
  idle: 'Idle',
  stopped: 'Stopped',
  error: 'Error',
}

const STATUS_TONE: Record<'running' | 'idle' | 'stopped' | 'error', PillTone> = {
  running: 'success',
  idle: 'neutral',
  stopped: 'danger',
  error: 'danger',
}

function useNow(intervalMs: number): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), intervalMs)
    return () => window.clearInterval(id)
  }, [intervalMs])
  return now
}

export function AgentVisualizerView({ writeTools, strategies }: Props) {
  const token = useUiStore((s) => s.token)
  const now = useNow(CLOCK_TICK_MS)
  const agentsQuery = useAgentsQuery(token)
  const agents = agentsQuery.data?.agents ?? []
  const runningAgents = agents.filter((a) => a.running).length
  const idleAgents = agents.filter((a) => !a.running && a.config?.enabled).length
  const stoppedAgents = agents.filter((a) => !a.running && !a.config?.enabled).length
  const errorAgents = agents.filter((a) => a.config?.error).length

  const telemetry = useTelemetryStore((s) => s.byAgent)
  const logs = useTelemetryStore((s) => s.logs)

  return (
    <div className="stack">
      <section className="section-head">
        <div>
          <h2>Visualizer</h2>
          <p className="muted">
            Real-time fleet overview. Live data from each agent&apos;s IPC port. {runningAgents} running &middot;{' '}
            {idleAgents} idle &middot; {stoppedAgents} stopped &middot; {errorAgents} error.
          </p>
        </div>
        <div className="row">
          <Pill tone="success" dot>
            Live
          </Pill>
        </div>
      </section>

      {/* Fleet Overview — Agent Status Cards */}
      <section className="card">
        <h2>Fleet Overview</h2>
        {agents.length === 0 ? (
          <div className="empty">
            <p className="muted">No agents configured.</p>
            <p className="muted small">Create an agent from the Agents tab to get started.</p>
          </div>
        ) : (
          <div className="agent-grid">
            {agents.map((agent) => {
              const t = telemetry[agent.id]
              const agentLogs = logs[agent.id] ?? []
              const live = isLiveAgent(agent)
              const connected = t?.link === 'connected'
              const phase = live && t?.snapshot ? inferPhase(t.snapshot.logs, writeTools).phase : null
              const decision = live && t?.snapshot ? lastDecision(t.snapshot.logs) : null
              const tool = live && t?.snapshot ? lastTool(t.snapshot.logs) : null

              return (
                <AgentVisualizerCard
                  key={agent.id}
                  agent={agent}
                  telemetry={t}
                  logs={agentLogs}
                  writeTools={writeTools}
                  strategies={strategies}
                  now={now}
                  connected={connected}
                  phase={phase}
                  decision={decision}
                  tool={tool}
                />
              )
            })}
          </div>
        )}
      </section>

      {/* Agent Topology & State Inspection — detailed view for selected agent */}
      <section className="card">
        <h2>Agent Topology &amp; State Inspection</h2>
        <p className="muted small">
          Select an agent from the fleet overview above to inspect its pipeline, position metrics, and execution summary
          in detail.
        </p>
      </section>

      {/* Strategy Management */}
      <section className="card">
        <h2>Strategy Management</h2>
        <div className="row">
          <Pill tone="neutral">Strategy Catalog</Pill>
          <span className="muted small">{strategies.length} strategies available</span>
        </div>
        {strategies.length > 0 ? (
          <div className="row" style={{ gap: 'var(--space-3)', flexWrap: 'wrap' }}>
            {strategies.map((s) => (
              <div
                key={s.id}
                style={{
                  background: 'var(--surface)',
                  border: '1px solid var(--border)',
                  borderRadius: 'var(--radius)',
                  padding: 'var(--space-3) var(--space-4)',
                  minWidth: 200,
                  flex: 1,
                }}
              >
                <div style={{ fontWeight: 600, fontSize: 14 }}>{s.id}</div>
                <div className="muted small">{s.description ?? 'No description'}</div>
              </div>
            ))}
          </div>
        ) : (
          <p className="muted">No strategies loaded. Use the Tools tab to list strategies.</p>
        )}
      </section>
    </div>
  )
}

interface AgentVisualizerCardProps {
  agent: {
    id: string
    name: string
    running: boolean
    config?: { enabled?: boolean; error?: string; strategy?: string; dryRun?: boolean }
  }
  telemetry: AgentTelemetry | undefined
  logs: readonly LogRecord[]
  writeTools: ReadonlySet<string>
  strategies: StrategySummary[]
  now: number
  connected: boolean
  phase: string | null
  decision: string | null
  tool: string | null
}

function AgentVisualizerCard({
  agent,
  telemetry,
  logs,
  writeTools,
  strategies,
  now,
  connected,
  phase,
  decision,
  tool,
}: AgentVisualizerCardProps) {
  const [_expanded, _setExpanded] = useState(false)
  const live = isLiveAgent(agent)
  const status: 'running' | 'idle' | 'stopped' | 'error' = agent.config?.error
    ? 'error'
    : agent.running
      ? connected
        ? 'running'
        : 'idle'
      : agent.config?.enabled
        ? 'idle'
        : 'stopped'

  return (
    <article className={`agent-card status-${status}`}>
      <header className="agent-card-head">
        <div className="agent-title">
          <p style={{ fontWeight: 650, fontSize: 15 }}>{agent.name}</p>
          <p className="mono small muted">#{shortAddr(agent.id)}</p>
        </div>
        <div className="row" style={{ gap: 'var(--space-2)' }}>
          <Pill tone={STATUS_TONE[status]} dot>
            {STATUS_LABEL[status]}
          </Pill>
        </div>
      </header>

      <PhasePipeline
        currentPhase={phase ?? 'idle'}
        phases={['idle', 'evaluating', 'rebalancing', 'settled']}
        labels={['Idle', 'Evaluating', 'Rebalancing', 'Settled']}
      />

      <dl className="kv-grid">
        <div className="kv">
          <dt>Strategy</dt>
          <dd className="mono">{agent.config?.strategy ?? '&mdash;'}</dd>
        </div>
        <div className="kv">
          <dt>Status</dt>
          <dd>{connected ? 'Connected' : (telemetry?.link ?? 'Disconnected')}</dd>
        </div>
        <div className="kv">
          <dt>Last Decision</dt>
          <dd className="clamp mono">{decision ?? '&mdash;'}</dd>
        </div>
        <div className="kv">
          <dt>Last Tool</dt>
          <dd className="mono">{tool ?? '&mdash;'}</dd>
        </div>
        <div className="kv">
          <dt>Uptime</dt>
          <dd>{live && telemetry?.snapshot?.startedAt ? fmtAgo(telemetry.snapshot.startedAt, now) : '&mdash;'}</dd>
        </div>
        <div className="kv">
          <dt>Heartbeat</dt>
          <dd>{telemetry?.snapshot?.lastHeartbeat ? fmtAgo(telemetry.snapshot.lastHeartbeat, now) : '&mdash;'}</dd>
        </div>
      </dl>

      <div className="row" style={{ gap: 'var(--space-2)' }}>
        <StrategySwitch
          agentId={agent.id}
          currentStrategy={agent.config?.strategy ?? ''}
          strategies={strategies}
          writeTools={writeTools}
          disabled={!live || !connected}
        />
      </div>

      <details className="recent-logs">
        <summary>Recent logs ({logs.length})</summary>
        <div className="log-list compact" style={{ marginTop: 'var(--space-2)' }}>
          {logs.slice(-8).map((l) => (
            <div key={l.id} className={`log-line${l.severity ? ` sev-${l.severity}` : ''}`}>
              <span className="ts mono">{new Date(l.ts).toLocaleTimeString()}</span>
              <span className="cat">{l.category}</span>
              <span className="msg-text">{l.message}</span>
            </div>
          ))}
          {logs.length === 0 && (
            <div className="muted small" style={{ padding: 'var(--space-2)' }}>
              No logs
            </div>
          )}
        </div>
      </details>
    </article>
  )
}
