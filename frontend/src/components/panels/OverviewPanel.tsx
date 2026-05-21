'use client';
import { AlertTriangle, Activity, Brain, Zap, CheckCircle, Clock } from 'lucide-react';
import { Incident, MetricsSnapshot, PlatformEvent } from '@/lib/types';
import { ScoreBar, formatRelTime, EmptyState } from '@/components/ui';
import { CpuMemChart, LatencyChart, AnomalyScoreChart } from '@/components/charts';
import { format } from 'date-fns';

interface Props {
  snapshot: MetricsSnapshot | null;
  incidents: Incident[];
  events: PlatformEvent[];
  history: MetricsSnapshot[];
}

function kpiColor(val: number, warn: number, crit: number) {
  if (val >= crit) return 'var(--status-critical)';
  if (val >= warn) return 'var(--status-medium)';
  return 'var(--status-low)';
}

export default function OverviewPanel({ snapshot, incidents, events, history }: Props) {
  const infra = snapshot?.infra;
  const active = incidents.filter(i => i.status === 'active' || i.status === 'investigating');
  const llmInf = snapshot?.llm?.find(l => l.service === 'llm-inference');
  const anomalyState = snapshot?.anomaly_state;

  // Build chart data
  const cpuMemData = history.slice(-40).map(h => ({
    t: format(new Date(h.timestamp), 'HH:mm'),
    cpu: h.infra.cpu_percent,
    mem: h.infra.memory_percent,
  }));

  const latencyData = history.slice(-40).map(h => {
    const obj: { t: string; [key: string]: string | number } = { t: format(new Date(h.timestamp), 'HH:mm') };
    h.services.forEach(s => { obj[s.service.replace('-', '_')] = Math.round(s.latency_p50_ms); });
    return obj;
  });

  const anomalyData = history.slice(-40).map(h => ({
    t: format(new Date(h.timestamp), 'HH:mm'),
    score: h.anomalies?.reduce((s, a) => Math.max(s, a.anomaly_score), 0) || 0,
    threshold: 0.6,
  }));

  const avgAnomalyScore = (snapshot?.anomalies?.reduce((s, a) => s + a.anomaly_score, 0) ?? 0) / Math.max(snapshot?.anomalies?.length ?? 1, 1);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Anomaly Alert Banner */}
      {anomalyState?.active && (
        <div style={{
          background: 'var(--status-critical-dim)', border: '1px solid rgba(239,68,68,0.4)',
          borderRadius: 12, padding: '14px 20px', display: 'flex', alignItems: 'center', gap: 12,
        }} className="animate-in">
          <AlertTriangle size={18} color="var(--status-critical)" />
          <div>
            <span style={{ fontWeight: 700, color: 'var(--status-critical)' }}>ACTIVE ANOMALY</span>
            <span style={{ color: 'var(--text-secondary)', marginLeft: 10, fontSize: 13 }}>
              {anomalyState.type?.replace('_', ' ')} detected on <strong>{anomalyState.service}</strong> — Agent analyzing...
            </span>
          </div>
          <div style={{ marginLeft: 'auto', fontSize: 11, color: 'var(--text-muted)' }}>
            {anomalyState.countdown * 5}s remaining
          </div>
        </div>
      )}

      {/* KPI Grid */}
      <div className="kpi-grid">
        <KpiCard
          icon={<AlertTriangle size={16} />}
          iconBg="var(--status-critical-dim)"
          iconColor="var(--status-critical)"
          label="Active Incidents"
          value={active.length}
          sub={`${incidents.filter(i => i.status === 'resolved').length} resolved today`}
          valueColor={active.length > 0 ? 'var(--status-critical)' : 'var(--status-low)'}
        />
        <KpiCard
          icon={<Activity size={16} />}
          iconBg="var(--accent-cyan-dim)"
          iconColor="var(--accent-cyan)"
          label="Avg Anomaly Score"
          value={avgAnomalyScore.toFixed(3)}
          sub="Isolation Forest"
          valueColor={kpiColor(avgAnomalyScore, 0.5, 0.75)}
        />
        <KpiCard
          icon={<Brain size={16} />}
          iconBg="var(--accent-violet-dim)"
          iconColor="#a78bfa"
          label="LLM Latency"
          value={llmInf ? `${llmInf.prompt_latency_ms.toFixed(0)}ms` : '—'}
          sub={`Hallucination: ${llmInf ? (llmInf.hallucination_score * 100).toFixed(1) : 0}%`}
          valueColor={llmInf && llmInf.prompt_latency_ms > 1000 ? 'var(--status-high)' : 'var(--text-primary)'}
        />
        <KpiCard
          icon={<Zap size={16} />}
          iconBg="var(--accent-emerald-dim)"
          iconColor="var(--accent-emerald)"
          label="CPU / Memory"
          value={infra ? `${infra.cpu_percent.toFixed(0)}% / ${infra.memory_percent.toFixed(0)}%` : '—'}
          sub={`${infra?.active_pods || 0} pods · ${infra?.pod_restarts || 0} restarts`}
          valueColor={infra && infra.cpu_percent > 80 ? 'var(--status-high)' : 'var(--text-primary)'}
        />
      </div>

      {/* Charts Row */}
      <div className="grid-2">
        <div className="card">
          <div className="card-header">
            <span className="card-title">CPU &amp; Memory</span>
            <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>last 40 ticks</span>
          </div>
          {cpuMemData.length > 1 ? <CpuMemChart data={cpuMemData} /> : <div className="skeleton" style={{ height: 140 }} />}
        </div>
        <div className="card">
          <div className="card-header">
            <span className="card-title">Anomaly Score Timeline</span>
            <span style={{ fontSize: 11, color: 'var(--status-medium)' }}>threshold: 0.60</span>
          </div>
          {anomalyData.length > 1 ? <AnomalyScoreChart data={anomalyData} /> : <div className="skeleton" style={{ height: 140 }} />}
        </div>
      </div>

      {/* Latency + Services + Incidents */}
      <div className="grid-2">
        <div className="card">
          <div className="card-header"><span className="card-title">Service Latency (P50)</span></div>
          {latencyData.length > 1 ? <LatencyChart data={latencyData} /> : <div className="skeleton" style={{ height: 140 }} />}
        </div>

        <div className="card">
          <div className="card-header"><span className="card-title">Service Health Matrix</span></div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {(snapshot?.services || []).map(svc => {
              const anomaly = snapshot?.anomalies?.find(a => a.service === svc.service);
              return (
                <div key={svc.service} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span style={{ width: 6, height: 6, borderRadius: '50%', background: anomaly?.is_anomaly ? 'var(--status-critical)' : 'var(--status-low)', flexShrink: 0 }} />
                  <span className="mono" style={{ fontSize: 11, width: 140, color: 'var(--text-secondary)' }}>{svc.service}</span>
                  <ScoreBar score={anomaly?.anomaly_score || 0} />
                  <span style={{ fontSize: 11, color: 'var(--text-muted)', width: 42, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                    {svc.latency_p50_ms.toFixed(0)}ms
                  </span>
                </div>
              );
            })}
            {!snapshot && [1,2,3,4,5].map(i => <div key={i} className="skeleton" style={{ height: 18 }} />)}
          </div>
        </div>
      </div>

      {/* Recent Incidents + Event Stream */}
      <div className="grid-2">
        <div className="card">
          <div className="card-header"><span className="card-title">Recent Incidents</span></div>
          {active.length === 0 ? (
            <EmptyState message="All systems nominal" />
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {active.slice(0, 4).map(inc => (
                <div key={inc.id} style={{ display: 'flex', gap: 10, padding: '8px 10px', background: 'var(--bg-elevated)', borderRadius: 8, borderLeft: `3px solid ${inc.severity === 'critical' ? 'var(--status-critical)' : inc.severity === 'high' ? 'var(--status-high)' : 'var(--status-medium)'}` }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <p style={{ fontSize: 12, fontWeight: 600 }} className="truncate">{inc.title}</p>
                    <p style={{ fontSize: 11, color: 'var(--text-muted)', display: 'flex', gap: 8 }}>
                      <span className="mono">{inc.service}</span>
                      <span style={{ display: 'flex', alignItems: 'center', gap: 3 }}><Clock size={9} />{formatRelTime(inc.timestamp)}</span>
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="card">
          <div className="card-header"><span className="card-title">Event Stream</span></div>
          <div className="event-stream">
            {events.length === 0 && <EmptyState message="Waiting for events..." />}
            {events.slice(0, 12).map(e => (
              <div key={e.event_id} className="event-item">
                <span style={{ width: 6, height: 6, borderRadius: '50%', background: e.severity === 'critical' ? 'var(--status-critical)' : e.severity === 'high' ? 'var(--status-high)' : 'var(--accent-cyan)', flexShrink: 0 }} />
                <span className="mono" style={{ fontSize: 11, color: 'var(--accent-cyan)', width: 160 }}>{e.event_type}</span>
                <span style={{ fontSize: 11, color: 'var(--text-secondary)', flex: 1 }} className="truncate">{e.service}</span>
                <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>{formatRelTime(e.timestamp)}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function KpiCard({ icon, iconBg, iconColor, label, value, sub, valueColor }: {
  icon: React.ReactNode; iconBg: string; iconColor: string;
  label: string; value: string | number; sub: string; valueColor?: string;
}) {
  return (
    <div className="kpi-card">
      <div className="kpi-icon" style={{ background: iconBg, color: iconColor }}>{icon}</div>
      <div className="kpi-value" style={{ color: valueColor }}>{value}</div>
      <div className="kpi-label">{label}</div>
      <div className="kpi-sub">{sub}</div>
    </div>
  );
}
