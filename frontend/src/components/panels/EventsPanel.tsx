'use client';
import { PlatformEvent } from '@/lib/types';
import { formatRelTime } from '@/components/ui';
import { Radio } from 'lucide-react';

const EVENT_COLORS: Record<string, string> = {
  anomaly_detected: 'var(--status-critical)',
  incident_created: 'var(--status-high)',
  latency_spike: 'var(--status-medium)',
  memory_leak: 'var(--status-high)',
  error_burst: 'var(--status-critical)',
  gpu_saturation: 'var(--status-medium)',
  metrics_update: 'var(--accent-cyan)',
  platform_event: 'var(--accent-emerald)',
};

export default function EventsPanel({ events }: { events: PlatformEvent[] }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div>
          <h1 style={{ fontSize: 20, fontWeight: 700 }}>Event Stream</h1>
          <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>Redis pub/sub · Real-time platform events</p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--accent-cyan)' }}>
          <Radio size={14} />
          <span style={{ fontSize: 11 }}>LIVE</span>
        </div>
      </div>

      {/* Architecture note */}
      <div className="card" style={{ border: '1px solid rgba(0,212,255,0.15)', background: 'var(--accent-cyan-dim)' }}>
        <div style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.7 }}>
          <strong style={{ color: 'var(--accent-cyan)' }}>Event-Driven Architecture</strong> — All platform components communicate through a Redis pub/sub event bus.
          Events flow from Metrics Collector → Anomaly Engine → Incident Store → LLM Analyzer → Agent Recommendations → Dashboard.
          This decoupled architecture makes each module independently scalable and replaceable with Kafka in production.
        </div>
      </div>

      {/* Event counts by type */}
      <div className="card">
        <div className="card-header"><span className="card-title">Event Distribution</span></div>
        {(() => {
          const counts: Record<string, number> = {};
          events.forEach(e => { counts[e.event_type] = (counts[e.event_type] || 0) + 1; });
          const total = events.length || 1;
          return (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([type, count]) => (
                <div key={type} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span style={{ width: 8, height: 8, borderRadius: '50%', background: EVENT_COLORS[type] || 'var(--text-muted)', flexShrink: 0 }} />
                  <span className="mono" style={{ fontSize: 12, color: 'var(--text-secondary)', flex: 1 }}>{type}</span>
                  <div style={{ width: 140, height: 6, background: 'var(--bg-overlay)', borderRadius: 3, overflow: 'hidden' }}>
                    <div style={{ height: '100%', width: `${(count / total) * 100}%`, background: EVENT_COLORS[type] || 'var(--accent-cyan)', borderRadius: 3 }} />
                  </div>
                  <span style={{ fontSize: 12, fontWeight: 700, width: 28, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{count}</span>
                </div>
              ))}
              {Object.keys(counts).length === 0 && (
                <p style={{ fontSize: 12, color: 'var(--text-muted)', textAlign: 'center', padding: '16px 0' }}>Waiting for events...</p>
              )}
            </div>
          );
        })()}
      </div>

      {/* Event log */}
      <div className="card">
        <div className="card-header">
          <span className="card-title">Event Log</span>
          <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>{events.length} events captured</span>
        </div>
        <div className="terminal">
          {events.length === 0 && <span className="log-info">Waiting for events on sentinel:events channel...</span>}
          {events.slice(0, 40).map((e) => (
            <div key={e.event_id} style={{ display: 'flex', gap: 10, marginBottom: 3 }}>
              <span style={{ color: 'var(--text-muted)', userSelect: 'none' }}>{formatRelTime(e.timestamp)}</span>
              <span style={{ color: EVENT_COLORS[e.event_type] || 'var(--accent-cyan)', minWidth: 160 }}>[{e.event_type}]</span>
              <span style={{ color: 'var(--accent-cyan)', minWidth: 140 }}>{e.service}</span>
              <span style={{ color: 'var(--text-secondary)' }}>
                {e.payload && Object.keys(e.payload).slice(0, 2).map(k => `${k}=${JSON.stringify(e.payload[k])}`).join(' ')}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
