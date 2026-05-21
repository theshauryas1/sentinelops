'use client';
import { useState } from 'react';
import { RefreshCw, Zap } from 'lucide-react';
import { Incident } from '@/lib/types';
import { IncidentList, IncidentDetail } from '@/components/incidents';
import { api } from '@/lib/api';

const SERVICES = ['llm-inference', 'retrieval-pipeline', 'embedding-service', 'api-gateway', 'vector-store'];
const ANOMALY_TYPES = ['latency_spike', 'memory_leak', 'error_burst', 'gpu_saturation'];

export default function IncidentsPanel({ incidents, setIncidents }: {
  incidents: Incident[];
  setIncidents: React.Dispatch<React.SetStateAction<Incident[]>>;
}) {
  const [selected, setSelected] = useState<Incident | null>(null);
  const [filter, setFilter] = useState<'all' | 'active' | 'resolved'>('all');
  const [injecting, setInjecting] = useState(false);
  const [injectSvc, setInjectSvc] = useState(SERVICES[0]);
  const [injectType, setInjectType] = useState(ANOMALY_TYPES[0]);
  const [injectMsg, setInjectMsg] = useState('');

  const filtered = incidents.filter(i => {
    if (filter === 'active') return i.status === 'active' || i.status === 'investigating';
    if (filter === 'resolved') return i.status === 'resolved';
    return true;
  });

  async function handleResolve(id: string) {
    await api.resolveIncident(id);
    setIncidents(prev => prev.map(i => i.id === id ? { ...i, status: 'resolved' } : i));
  }

  async function handleInject() {
    setInjecting(true);
    setInjectMsg('');
    try {
      const r = await api.injectAnomaly(injectSvc, injectType);
      setInjectMsg(r.message || 'Anomaly injected!');
    } catch {
      setInjectMsg('Failed to inject anomaly.');
    } finally {
      setInjecting(false);
    }
  }

  const activeCount = incidents.filter(i => i.status === 'active' || i.status === 'investigating').length;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {selected && (
        <IncidentDetail
          incident={selected}
          onClose={() => setSelected(null)}
          onResolve={handleResolve}
        />
      )}

      {/* Controls */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <h1 style={{ fontSize: 20, fontWeight: 700 }}>Incidents</h1>
          <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
            {activeCount} active · {incidents.length} total
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          {(['all', 'active', 'resolved'] as const).map(f => (
            <button key={f} className={`btn btn-sm ${filter === f ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setFilter(f)}>
              {f}
            </button>
          ))}
        </div>
      </div>

      <div className="grid-2">
        {/* Incident List */}
        <div className="card" style={{ gridColumn: '1 / -1' }}>
          <IncidentList incidents={filtered} onSelect={setSelected} />
        </div>

        {/* Anomaly Injector */}
        <div className="card">
          <div className="card-header">
            <span className="card-title">🧪 Demo: Inject Anomaly</span>
          </div>
          <p style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 14 }}>
            Trigger a synthetic anomaly to see the full detection → analysis → remediation pipeline.
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div>
              <label style={{ fontSize: 11, color: 'var(--text-secondary)', display: 'block', marginBottom: 4 }}>Service</label>
              <select
                value={injectSvc}
                onChange={e => setInjectSvc(e.target.value)}
                style={{ width: '100%', background: 'var(--bg-elevated)', border: '1px solid var(--border-default)', borderRadius: 6, padding: '7px 10px', color: 'var(--text-primary)', fontSize: 13, fontFamily: 'var(--font-mono)' }}
              >
                {SERVICES.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            <div>
              <label style={{ fontSize: 11, color: 'var(--text-secondary)', display: 'block', marginBottom: 4 }}>Anomaly Type</label>
              <select
                value={injectType}
                onChange={e => setInjectType(e.target.value)}
                style={{ width: '100%', background: 'var(--bg-elevated)', border: '1px solid var(--border-default)', borderRadius: 6, padding: '7px 10px', color: 'var(--text-primary)', fontSize: 13, fontFamily: 'var(--font-mono)' }}
              >
                {ANOMALY_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
            <button className="btn btn-danger" onClick={handleInject} disabled={injecting} style={{ width: '100%', justifyContent: 'center' }}>
              <Zap size={13} />{injecting ? 'Injecting...' : 'Inject Anomaly'}
            </button>
            {injectMsg && (
              <p style={{ fontSize: 12, color: 'var(--accent-emerald)', background: 'var(--accent-emerald-dim)', padding: '8px 12px', borderRadius: 6 }}>
                {injectMsg}
              </p>
            )}
          </div>
        </div>

        {/* Stats */}
        <div className="card">
          <div className="card-header"><span className="card-title">Incident Stats</span></div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {(['critical', 'high', 'medium', 'low'] as const).map(sev => {
              const count = incidents.filter(i => i.severity === sev).length;
              return (
                <div key={sev} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span style={{ width: 60, fontSize: 11, textTransform: 'capitalize', color: 'var(--text-secondary)' }}>{sev}</span>
                  <div style={{ flex: 1, height: 6, background: 'var(--bg-overlay)', borderRadius: 3, overflow: 'hidden' }}>
                    <div style={{
                      height: '100%', borderRadius: 3,
                      width: incidents.length ? `${(count / incidents.length) * 100}%` : '0%',
                      background: sev === 'critical' ? 'var(--status-critical)' : sev === 'high' ? 'var(--status-high)' : sev === 'medium' ? 'var(--status-medium)' : 'var(--status-low)',
                      transition: 'width 0.5s ease',
                    }} />
                  </div>
                  <span style={{ fontSize: 13, fontWeight: 700, width: 24, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{count}</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
