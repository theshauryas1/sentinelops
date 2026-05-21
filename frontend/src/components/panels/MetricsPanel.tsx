'use client';
import { MetricsSnapshot } from '@/lib/types';
import { CpuMemChart, LatencyChart } from '@/components/charts';
import { Metric } from '@/components/ui';
import { format } from 'date-fns';

interface Props { snapshot: MetricsSnapshot | null; history: MetricsSnapshot[]; }

export default function MetricsPanel({ snapshot, history }: Props) {
  const infra = snapshot?.infra;

  const cpuMemData = history.slice(-60).map(h => ({
    t: format(new Date(h.timestamp), 'HH:mm:ss'),
    cpu: h.infra.cpu_percent,
    mem: h.infra.memory_percent,
  }));

  const latencyData = history.slice(-60).map(h => {
    const obj: { t: string; [key: string]: string | number } = { t: format(new Date(h.timestamp), 'HH:mm:ss') };
    h.services.forEach(s => { obj[s.service.replace(/-/g, '_')] = Math.round(s.latency_p50_ms); });
    return obj;
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div>
        <h1 style={{ fontSize: 20, fontWeight: 700 }}>Infrastructure Metrics</h1>
        <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>Real-time system telemetry</p>
      </div>

      {/* Infra Summary */}
      <div className="card">
        <div className="card-header"><span className="card-title">System Resources</span></div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: 20 }}>
          <Metric label="CPU" value={infra ? `${infra.cpu_percent.toFixed(1)}` : '—'} unit="%" color={infra && infra.cpu_percent > 80 ? 'var(--status-critical)' : 'var(--text-primary)'} />
          <Metric label="Memory" value={infra ? `${infra.memory_percent.toFixed(1)}` : '—'} unit="%" color={infra && infra.memory_percent > 85 ? 'var(--status-critical)' : 'var(--text-primary)'} />
          <Metric label="Memory Used" value={infra ? `${infra.memory_used_gb.toFixed(1)}` : '—'} unit="GB" />
          <Metric label="Disk" value={infra ? `${infra.disk_percent.toFixed(1)}` : '—'} unit="%" />
          <Metric label="Net In" value={infra ? `${infra.network_in_mb.toFixed(0)}` : '—'} unit="MB/s" />
          <Metric label="Net Out" value={infra ? `${infra.network_out_mb.toFixed(0)}` : '—'} unit="MB/s" />
          <Metric label="Active Pods" value={infra?.active_pods ?? '—'} />
          <Metric label="Pod Restarts" value={infra?.pod_restarts ?? '—'} color={infra && infra.pod_restarts > 0 ? 'var(--status-high)' : undefined} />
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <span className="card-title">CPU &amp; Memory — 60 ticks</span>
          <div style={{ display: 'flex', gap: 12, fontSize: 11 }}>
            <span style={{ color: 'var(--accent-cyan)' }}>— CPU</span>
            <span style={{ color: '#7c3aed' }}>— Memory</span>
          </div>
        </div>
        {cpuMemData.length > 1 ? <CpuMemChart data={cpuMemData} /> : <div className="skeleton" style={{ height: 140 }} />}
      </div>

      <div className="card">
        <div className="card-header"><span className="card-title">Service Latency P50 — 60 ticks</span></div>
        {latencyData.length > 1 ? <LatencyChart data={latencyData} /> : <div className="skeleton" style={{ height: 140 }} />}
      </div>

      {/* Per-service table */}
      <div className="card">
        <div className="card-header"><span className="card-title">Service Details</span></div>
        <table className="data-table">
          <thead>
            <tr>
              <th>Service</th><th>P50</th><th>P95</th><th>P99</th><th>Error Rate</th><th>RPS</th><th>GPU Util</th>
            </tr>
          </thead>
          <tbody>
            {(snapshot?.services || []).map(s => (
              <tr key={s.service}>
                <td><span className="mono" style={{ fontSize: 12 }}>{s.service}</span></td>
                <td style={{ fontVariantNumeric: 'tabular-nums' }}>{s.latency_p50_ms.toFixed(0)}ms</td>
                <td style={{ fontVariantNumeric: 'tabular-nums' }}>{s.latency_p95_ms.toFixed(0)}ms</td>
                <td style={{ fontVariantNumeric: 'tabular-nums' }}>{s.latency_p99_ms.toFixed(0)}ms</td>
                <td style={{ color: s.error_rate > 0.05 ? 'var(--status-critical)' : s.error_rate > 0.02 ? 'var(--status-medium)' : 'var(--status-low)', fontVariantNumeric: 'tabular-nums' }}>
                  {(s.error_rate * 100).toFixed(2)}%
                </td>
                <td style={{ fontVariantNumeric: 'tabular-nums' }}>{s.request_volume}/m</td>
                <td style={{ color: 'var(--text-muted)' }}>
                  {s.gpu_utilization != null ? `${s.gpu_utilization.toFixed(0)}%` : '—'}
                </td>
              </tr>
            ))}
            {!snapshot && [1,2,3,4,5].map(i => (
              <tr key={i}>{[...Array(7)].map((_, j) => <td key={j}><div className="skeleton" style={{ height: 14, width: 60 }} /></td>)}</tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
