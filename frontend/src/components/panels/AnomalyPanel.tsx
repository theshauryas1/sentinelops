'use client';
import { MetricsSnapshot } from '@/lib/types';
import { AnomalyScoreChart } from '@/components/charts';
import { ScoreBar } from '@/components/ui';
import { format } from 'date-fns';

interface Props { snapshot: MetricsSnapshot | null; history: MetricsSnapshot[]; }

const FEATURE_LABELS: Record<string, string> = {
  cpu_percent: 'CPU %',
  memory_percent: 'Memory %',
  avg_latency_ms: 'Avg Latency',
  error_rate_pct: 'Error Rate',
  request_volume: 'Request Volume',
  hallucination_score_pct: 'Hallucination',
  llm_latency_ms: 'LLM Latency',
  token_volume: 'Token Volume',
  pod_restarts: 'Pod Restarts',
};

export default function AnomalyPanel({ snapshot, history }: Props) {
  const anomalies = snapshot?.anomalies || [];
  const modelTrained = history.length >= 30;

  const perSvcHistory: Record<string, Array<{ t: string; score: number; threshold: number }>> = {};
  history.slice(-60).forEach(h => {
    h.anomalies?.forEach(a => {
      if (!perSvcHistory[a.service]) perSvcHistory[a.service] = [];
      perSvcHistory[a.service].push({
        t: format(new Date(h.timestamp), 'HH:mm:ss'),
        score: a.anomaly_score,
        threshold: 0.6,
      });
    });
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div>
          <h1 style={{ fontSize: 20, fontWeight: 700 }}>Anomaly Detection Engine</h1>
          <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>Isolation Forest · Real-time scoring</p>
        </div>
        <div style={{ textAlign: 'right' }}>
          <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Model Status</div>
          <span className={`badge ${modelTrained ? 'badge-low' : 'badge-medium'}`}>
            {modelTrained ? `Trained (${history.length} samples)` : `Collecting (${history.length}/30)`}
          </span>
        </div>
      </div>

      {/* Model Info */}
      <div className="card">
        <div className="card-header"><span className="card-title">Algorithm Details</span></div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 16, fontSize: 13 }}>
          {[
            ['Algorithm', 'Isolation Forest'],
            ['Estimators', '100 trees'],
            ['Contamination', '5%'],
            ['Window Size', '100 samples'],
            ['Retrain Every', '50 samples'],
            ['Features', '9 dimensions'],
            ['Threshold', '0.60 anomaly score'],
            ['Severity Bands', 'Low/Med/High/Crit'],
          ].map(([k, v]) => (
            <div key={k}>
              <div style={{ fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 2 }}>{k}</div>
              <div style={{ fontWeight: 600, fontFamily: 'var(--font-mono)', color: 'var(--accent-cyan)' }}>{v}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Per-service scores */}
      <div className="card">
        <div className="card-header"><span className="card-title">Current Anomaly Scores</span></div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {anomalies.length === 0 && <p style={{ fontSize: 12, color: 'var(--text-muted)', textAlign: 'center', padding: '16px 0' }}>Waiting for data...</p>}
          {anomalies.map(a => (
            <div key={a.service}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
                <span style={{ width: 8, height: 8, borderRadius: '50%', background: a.is_anomaly ? 'var(--status-critical)' : 'var(--status-low)', flexShrink: 0 }} />
                <span className="mono" style={{ fontSize: 12, flex: 1 }}>{a.service}</span>
                <span className={`badge badge-${a.severity}`}>{a.severity}</span>
                <span style={{ fontSize: 12, fontWeight: 700, fontVariantNumeric: 'tabular-nums', color: a.is_anomaly ? 'var(--status-critical)' : 'var(--text-primary)' }}>
                  {a.anomaly_score.toFixed(4)}
                </span>
              </div>
              <ScoreBar score={a.anomaly_score} />
              {a.affected_features?.length > 0 && (
                <div style={{ display: 'flex', gap: 4, marginTop: 6, flexWrap: 'wrap' }}>
                  {a.affected_features.map(f => (
                    <span key={f} style={{ fontSize: 10, background: 'var(--status-high-dim)', color: 'var(--status-high)', padding: '1px 6px', borderRadius: 4 }}>
                      {f.replace(/_/g, ' ')}
                    </span>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Feature Contributions */}
      {anomalies.find(a => a.is_anomaly) && (
        <div className="card">
          <div className="card-header">
            <span className="card-title">Feature Contributions — {anomalies.find(a => a.is_anomaly)?.service}</span>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {Object.entries(anomalies.find(a => a.is_anomaly)?.feature_contributions || {}).sort((a, b) => b[1] - a[1]).map(([feat, contrib]) => (
              <div key={feat} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span style={{ fontSize: 11, color: 'var(--text-secondary)', width: 130 }}>{FEATURE_LABELS[feat] || feat}</span>
                <div style={{ flex: 1, height: 6, background: 'var(--bg-overlay)', borderRadius: 3, overflow: 'hidden' }}>
                  <div style={{ height: '100%', width: `${contrib * 100}%`, background: 'var(--accent-cyan)', borderRadius: 3, transition: 'width 0.5s' }} />
                </div>
                <span style={{ fontSize: 11, fontVariantNumeric: 'tabular-nums', width: 40, textAlign: 'right', color: 'var(--text-muted)' }}>
                  {(contrib * 100).toFixed(1)}%
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Score charts per service */}
      <div className="grid-2">
        {Object.entries(perSvcHistory).slice(0, 4).map(([svc, data]) => (
          <div key={svc} className="card">
            <div className="card-header">
              <span className="card-title mono" style={{ fontSize: 11 }}>{svc}</span>
            </div>
            {data.length > 1 ? <AnomalyScoreChart data={data} /> : <div className="skeleton" style={{ height: 120 }} />}
          </div>
        ))}
      </div>
    </div>
  );
}
