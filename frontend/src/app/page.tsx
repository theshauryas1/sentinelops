'use client';
import { useState, useCallback, useRef } from 'react';
import { Activity, AlertTriangle, Brain, Cpu, Database, LayoutDashboard, Zap, Shield, Radio, Settings } from 'lucide-react';
import { DashboardState, Incident, MetricsSnapshot, PlatformEvent, WSMessage } from '@/lib/types';
import { useWebSocket } from '@/hooks/useWebSocket';
import { HealthDot, NavItem } from '@/components/ui';
import OverviewPanel from '@/components/panels/OverviewPanel';
import IncidentsPanel from '@/components/panels/IncidentsPanel';
import MetricsPanel from '@/components/panels/MetricsPanel';
import LLMPanel from '@/components/panels/LLMPanel';
import EventsPanel from '@/components/panels/EventsPanel';
import AnomalyPanel from '@/components/panels/AnomalyPanel';

type View = 'overview' | 'incidents' | 'metrics' | 'llm' | 'anomaly' | 'events';

export default function DashboardPage() {
  const [view, setView] = useState<View>('overview');
  const [dashboard, setDashboard] = useState<DashboardState | null>(null);
  const [snapshot, setSnapshot] = useState<MetricsSnapshot | null>(null);
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [events, setEvents] = useState<PlatformEvent[]>([]);
  const [connected, setConnected] = useState(false);
  const snapshotHistory = useRef<MetricsSnapshot[]>([]);

  const onMessage = useCallback((msg: WSMessage) => {
    setConnected(true);
    if (msg.type === 'metrics_update') {
      const data = msg.data as MetricsSnapshot;
      setSnapshot(data);
      snapshotHistory.current = [...snapshotHistory.current.slice(-119), data];
      // derive dashboard from metrics
      setDashboard(prev => {
        const avg = data.anomalies?.reduce((s, a) => s + a.anomaly_score, 0) / Math.max(data.anomalies?.length || 1, 1);
        const health = avg > 0.75 ? 'critical' : avg > 0.5 ? 'degraded' : 'healthy';
        return prev ? { ...prev, avg_anomaly_score: avg, system_health: health } : null;
      });
    }
    if (msg.type === 'incident_created') {
      const inc = msg.data as Incident;
      setIncidents(prev => {
        const exists = prev.find(i => i.id === inc.id);
        if (exists) return prev.map(i => i.id === inc.id ? inc : i);
        return [inc, ...prev].slice(0, 100);
      });
      setDashboard(prev => prev ? { ...prev, active_incidents: (prev.active_incidents || 0) + 1, total_incidents_today: (prev.total_incidents_today || 0) + 1 } : null);
    }
    if (msg.type === 'platform_event') {
      const d = msg.data as { events: PlatformEvent[] };
      if (d.events) setEvents(prev => [...d.events, ...prev].slice(0, 50));
    }
  }, []);

  useWebSocket(onMessage);

  const activeIncidents = incidents.filter(i => i.status === 'active' || i.status === 'investigating');

  const navItems: { id: View; icon: React.ReactNode; label: string; badge?: number }[] = [
    { id: 'overview', icon: <LayoutDashboard size={15} />, label: 'Overview' },
    { id: 'incidents', icon: <AlertTriangle size={15} />, label: 'Incidents', badge: activeIncidents.length },
    { id: 'metrics', icon: <Activity size={15} />, label: 'Infrastructure' },
    { id: 'llm', icon: <Brain size={15} />, label: 'LLM Ops' },
    { id: 'anomaly', icon: <Cpu size={15} />, label: 'Anomaly Engine' },
    { id: 'events', icon: <Radio size={15} />, label: 'Event Stream' },
  ];

  const health = dashboard?.system_health || (snapshot ? (snapshot.anomaly_state?.active ? 'degraded' : 'healthy') : 'healthy');

  return (
    <div className="app-layout">
      {/* Header */}
      <header className="header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div style={{ width: 28, height: 28, background: 'linear-gradient(135deg, #00d4ff, #7c3aed)', borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Shield size={14} color="#000" />
          </div>
          <div>
            <span style={{ fontWeight: 700, fontSize: 14, letterSpacing: '-0.02em' }}>SENTINEL OPS</span>
            <span style={{ fontSize: 10, color: 'var(--text-muted)', marginLeft: 8 }}>Agentic MLOps Platform</span>
          </div>
        </div>
        <div style={{ flex: 1 }} />
        <div style={{ display: 'flex', alignItems: 'center', gap: 16, fontSize: 12 }}>
          {snapshot?.anomaly_state?.active && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--status-critical)', background: 'var(--status-critical-dim)', padding: '4px 10px', borderRadius: 6, border: '1px solid rgba(239,68,68,0.3)', fontSize: 11, fontWeight: 600 }}>
              <span style={{ width: 6, height: 6, borderRadius: '50%', background: 'currentColor', animation: 'pulse-red 1s infinite' }} />
              ANOMALY: {snapshot.anomaly_state.service}
            </div>
          )}
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <HealthDot health={health} />
            <span style={{ color: 'var(--text-secondary)', textTransform: 'capitalize' }}>{health}</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: connected ? 'var(--accent-emerald)' : 'var(--status-medium)' }}>
            <Zap size={12} />
            <span style={{ fontSize: 11 }}>{connected ? 'LIVE' : 'CONNECTING'}</span>
          </div>
        </div>
      </header>

      {/* Sidebar */}
      <aside className="sidebar">
        <div style={{ padding: '8px 12px', marginBottom: 8 }}>
          <span style={{ fontSize: 10, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--text-muted)' }}>Navigation</span>
        </div>
        {navItems.map(item => (
          <NavItem key={item.id} icon={item.icon} label={item.label} active={view === item.id} onClick={() => setView(item.id)} badge={item.badge} />
        ))}
        <div className="divider" style={{ margin: '12px 0' }} />
        <div style={{ padding: '8px 12px' }}>
          <div style={{ fontSize: 10, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--text-muted)', marginBottom: 8 }}>Services</div>
          {(snapshot?.services || []).map(svc => (
            <div key={svc.service} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '5px 0', fontSize: 11 }}>
              <span style={{ width: 6, height: 6, borderRadius: '50%', background: svc.error_rate > 0.05 ? 'var(--status-critical)' : 'var(--status-low)', flexShrink: 0 }} />
              <span className="mono truncate" style={{ flex: 1, color: 'var(--text-secondary)', fontSize: 11 }}>{svc.service}</span>
              <span style={{ color: 'var(--text-muted)', fontVariantNumeric: 'tabular-nums' }}>{svc.latency_p50_ms?.toFixed(0)}ms</span>
            </div>
          ))}
        </div>
      </aside>

      {/* Main */}
      <main className="main-content">
        {view === 'overview' && <OverviewPanel snapshot={snapshot} incidents={incidents} events={events} history={snapshotHistory.current} />}
        {view === 'incidents' && <IncidentsPanel incidents={incidents} setIncidents={setIncidents} />}
        {view === 'metrics' && <MetricsPanel snapshot={snapshot} history={snapshotHistory.current} />}
        {view === 'llm' && <LLMPanel snapshot={snapshot} history={snapshotHistory.current} />}
        {view === 'anomaly' && <AnomalyPanel snapshot={snapshot} history={snapshotHistory.current} />}
        {view === 'events' && <EventsPanel events={events} />}
      </main>
    </div>
  );
}
