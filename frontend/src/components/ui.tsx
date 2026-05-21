'use client';
import { Activity, AlertTriangle, Brain, CheckCircle, ChevronRight, Cpu, Database, Shield, Zap } from 'lucide-react';
import { Severity } from '@/lib/types';

export function SeverityBadge({ severity }: { severity: Severity }) {
  return <span className={`badge badge-${severity}`}>{severity}</span>;
}

export function HealthDot({ health }: { health: string }) {
  return <span className={`health-dot ${health}`} />;
}

export function StatusIcon({ status }: { status: string }) {
  if (status === 'healthy') return <CheckCircle size={14} color="var(--status-low)" />;
  if (status === 'critical') return <AlertTriangle size={14} color="var(--status-critical)" />;
  return <Activity size={14} color="var(--status-medium)" />;
}

export function ServiceIcon({ service }: { service: string }) {
  const icons: Record<string, React.ReactNode> = {
    'llm-inference': <Brain size={14} />,
    'retrieval-pipeline': <Database size={14} />,
    'embedding-service': <Zap size={14} />,
    'api-gateway': <Shield size={14} />,
    'vector-store': <Cpu size={14} />,
  };
  return <span style={{ color: 'var(--text-muted)' }}>{icons[service] || <Activity size={14} />}</span>;
}

export function ScoreBar({ score, color }: { score: number; color?: string }) {
  const pct = Math.min(100, score * 100);
  const c = color || (pct > 75 ? 'var(--status-critical)' : pct > 50 ? 'var(--status-high)' : pct > 30 ? 'var(--status-medium)' : 'var(--status-low)');
  return (
    <div className="score-bar" style={{ flex: 1 }}>
      <div className="score-bar-fill" style={{ width: `${pct}%`, background: c }} />
    </div>
  );
}

export function NavItem({
  icon, label, active, onClick, badge,
}: {
  icon: React.ReactNode; label: string; active?: boolean; onClick: () => void; badge?: number;
}) {
  return (
    <button className={`nav-item ${active ? 'active' : ''}`} onClick={onClick}>
      {icon}
      <span style={{ flex: 1 }}>{label}</span>
      {badge != null && badge > 0 && (
        <span style={{ background: 'var(--status-critical)', color: '#fff', borderRadius: 99, padding: '1px 6px', fontSize: 10, fontWeight: 700 }}>
          {badge}
        </span>
      )}
    </button>
  );
}

export function Metric({ label, value, unit, color }: { label: string; value: string | number; unit?: string; color?: string }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
      <span style={{ fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>{label}</span>
      <span style={{ fontSize: 18, fontWeight: 700, color: color || 'var(--text-primary)', fontVariantNumeric: 'tabular-nums' }}>
        {value}{unit && <span style={{ fontSize: 12, fontWeight: 400, color: 'var(--text-secondary)', marginLeft: 2 }}>{unit}</span>}
      </span>
    </div>
  );
}

export function LoadingCard({ height = 120 }: { height?: number }) {
  return <div className="skeleton" style={{ height, borderRadius: 16 }} />;
}

export function EmptyState({ message }: { message: string }) {
  return (
    <div style={{ textAlign: 'center', padding: '40px 20px', color: 'var(--text-muted)' }}>
      <CheckCircle size={32} style={{ margin: '0 auto 12px', opacity: 0.3, display: 'block' }} />
      <p style={{ fontSize: 13 }}>{message}</p>
    </div>
  );
}

export function formatMs(ms: number) {
  if (ms >= 1000) return `${(ms / 1000).toFixed(1)}s`;
  return `${ms.toFixed(0)}ms`;
}

export function formatRelTime(ts: string) {
  const diff = Date.now() - new Date(ts).getTime();
  if (diff < 60000) return `${Math.round(diff / 1000)}s ago`;
  if (diff < 3600000) return `${Math.round(diff / 60000)}m ago`;
  return `${Math.round(diff / 3600000)}h ago`;
}
