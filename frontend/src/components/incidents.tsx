'use client';
import { useState } from 'react';
import { AlertTriangle, Brain, CheckCircle, Clock, X } from 'lucide-react';
import { Incident, RemediationAction } from '@/lib/types';
import { SeverityBadge, ScoreBar, formatRelTime, EmptyState } from './ui';
import { api } from '@/lib/api';

export function IncidentList({ incidents, onSelect }: { incidents: Incident[]; onSelect: (i: Incident) => void }) {
  if (!incidents.length) return <EmptyState message="No active incidents — system nominal" />;
  return (
    <div>
      {incidents.map(inc => (
        <div key={inc.id} className={`incident-row ${inc.severity}`} onClick={() => onSelect(inc)}>
          <div style={{ paddingTop: 2 }}>
            <AlertTriangle size={16} color={
              inc.severity === 'critical' ? 'var(--status-critical)' :
              inc.severity === 'high' ? 'var(--status-high)' :
              inc.severity === 'medium' ? 'var(--status-medium)' : 'var(--status-low)'
            } />
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
              <span style={{ fontWeight: 600, fontSize: 13, flex: 1 }} className="truncate">{inc.title}</span>
              <SeverityBadge severity={inc.severity} />
              <span className={`badge badge-${inc.status}`}>{inc.status}</span>
            </div>
            <div style={{ fontSize: 11, color: 'var(--text-secondary)', display: 'flex', gap: 12 }}>
              <span className="mono">{inc.service}</span>
              <span>Score: {inc.anomaly_score.toFixed(3)}</span>
              <span style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
                <Clock size={10} />{formatRelTime(inc.timestamp)}
              </span>
            </div>
            <div style={{ marginTop: 8, display: 'flex', alignItems: 'center', gap: 8 }}>
              <ScoreBar score={inc.anomaly_score} />
              <span style={{ fontSize: 10, color: 'var(--text-muted)', width: 32, textAlign: 'right' }}>
                {(inc.anomaly_score * 100).toFixed(0)}%
              </span>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

export function IncidentDetail({ incident, onClose, onResolve }: {
  incident: Incident; onClose: () => void; onResolve: (id: string) => void;
}) {
  const [analyzing, setAnalyzing] = useState(false);
  const [analysis, setAnalysis] = useState<{ analysis: string; actions: RemediationAction[]; similar_incidents: unknown[] } | null>(null);

  async function triggerAnalysis() {
    setAnalyzing(true);
    try {
      const result = await api.analyzeIncident(incident.id);
      setAnalysis(result);
    } catch (e) {
      console.error(e);
    } finally {
      setAnalyzing(false);
    }
  }

  const actions = analysis?.actions || (incident.actions || []);
  const rootCause = analysis?.analysis || incident.llm_analysis || incident.root_cause;
  const similar = analysis?.similar_incidents || incident.similar_incidents || [];

  return (
    <div style={{
      position: 'fixed', inset: 0, zIndex: 100,
      background: 'rgba(8,11,18,0.85)', backdropFilter: 'blur(8px)',
      display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24,
    }}>
      <div style={{
        width: '100%', maxWidth: 720, maxHeight: '90vh',
        background: 'var(--bg-surface)', border: '1px solid var(--border-strong)',
        borderRadius: 20, overflow: 'hidden', display: 'flex', flexDirection: 'column',
      }} className="animate-in">
        {/* Header */}
        <div style={{ padding: '20px 24px', borderBottom: '1px solid var(--border-default)', display: 'flex', gap: 12, alignItems: 'flex-start' }}>
          <div style={{ flex: 1 }}>
            <div style={{ display: 'flex', gap: 8, marginBottom: 6 }}>
              <SeverityBadge severity={incident.severity} />
              <span className={`badge badge-${incident.status}`}>{incident.status}</span>
              <span className="badge" style={{ background: 'var(--accent-cyan-dim)', color: 'var(--accent-cyan)', border: '1px solid rgba(0,212,255,0.2)' }}>
                score: {incident.anomaly_score.toFixed(3)}
              </span>
            </div>
            <h2 style={{ fontSize: 16, fontWeight: 700, marginBottom: 4 }}>{incident.title}</h2>
            <p style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
              <span className="mono">{incident.service}</span> · {formatRelTime(incident.timestamp)}
            </p>
          </div>
          <button className="btn btn-ghost btn-sm" onClick={onClose}><X size={14} /></button>
        </div>

        {/* Body */}
        <div style={{ flex: 1, overflow: 'y', padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: 20, overflowY: 'auto' }}>
          {/* Description */}
          <div>
            <div className="card-title" style={{ marginBottom: 8 }}>Description</div>
            <p style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.6 }}>{incident.description}</p>
          </div>

          {/* Affected features */}
          {incident.tags?.length > 0 && (
            <div>
              <div className="card-title" style={{ marginBottom: 8 }}>Affected Features</div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {incident.tags.map(tag => (
                  <span key={tag} className="badge badge-medium">{tag.replace(/_/g, ' ')}</span>
                ))}
              </div>
            </div>
          )}

          {/* Root Cause Analysis */}
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <div className="card-title">Root Cause Analysis</div>
              <button className="btn btn-ghost btn-sm" onClick={triggerAnalysis} disabled={analyzing}>
                <Brain size={12} />{analyzing ? 'Analyzing...' : 'Re-analyze'}
              </button>
            </div>
            {rootCause ? (
              <div style={{ background: 'var(--bg-elevated)', border: '1px solid var(--border-default)', borderRadius: 10, padding: 14, fontSize: 13, lineHeight: 1.7, color: 'var(--text-secondary)' }}>
                {rootCause}
              </div>
            ) : (
              <button className="btn btn-primary" onClick={triggerAnalysis} disabled={analyzing} style={{ width: '100%', justifyContent: 'center' }}>
                <Brain size={14} />{analyzing ? 'Running LLM Analysis...' : 'Run LLM Root Cause Analysis'}
              </button>
            )}
          </div>

          {/* Similar Incidents */}
          {similar.length > 0 && (
            <div>
              <div className="card-title" style={{ marginBottom: 8 }}>Similar Past Incidents (RAG Memory)</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {(similar as Array<{ title?: string; similarity?: number; resolution?: string; timestamp?: string }>).slice(0, 3).map((s, i) => (
                  <div key={i} style={{ background: 'var(--bg-elevated)', border: '1px solid var(--border-subtle)', borderRadius: 8, padding: 10 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                      <span style={{ fontSize: 12, fontWeight: 600 }}>{s.title}</span>
                      <span style={{ fontSize: 11, color: 'var(--accent-cyan)' }}>{((s.similarity || 0) * 100).toFixed(0)}% match</span>
                    </div>
                    {s.resolution && <p style={{ fontSize: 11, color: 'var(--text-muted)' }}>{s.resolution.slice(0, 120)}...</p>}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Remediation Actions */}
          {actions.length > 0 && (
            <div>
              <div className="card-title" style={{ marginBottom: 8 }}>Agent Remediation Recommendations</div>
              {actions.map((a, i) => (
                <div key={a.id || i} className={`action-card risk-${a.risk_level}`}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                    <span style={{ fontSize: 13, fontWeight: 600 }}>{a.action}</span>
                    <span className={`badge badge-${a.risk_level === 'low' ? 'low' : a.risk_level === 'medium' ? 'medium' : 'critical'}`}>
                      {a.risk_level} risk
                    </span>
                  </div>
                  <p style={{ fontSize: 12, color: 'var(--text-secondary)', marginBottom: 6 }}>{a.description}</p>
                  <p style={{ fontSize: 11, color: 'var(--accent-emerald)' }}>→ {a.estimated_impact}</p>
                  {a.command && (
                    <div className="code-block" style={{ marginTop: 8 }}>{a.command}</div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div style={{ padding: '16px 24px', borderTop: '1px solid var(--border-default)', display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <button className="btn btn-ghost" onClick={onClose}>Close</button>
          {incident.status !== 'resolved' && (
            <button className="btn btn-primary" onClick={() => { onResolve(incident.id); onClose(); }}>
              <CheckCircle size={14} />Mark Resolved
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
