'use client';
import { useEffect, useState } from 'react';
import { Brain, Zap, ChevronDown, CheckCircle2, Loader2 } from 'lucide-react';
import { MetricsSnapshot } from '@/lib/types';
import { HallucinationChart, TokenCostChart } from '@/components/charts';
import { Metric } from '@/components/ui';
import { api } from '@/lib/api';
import { format } from 'date-fns';

interface Props { snapshot: MetricsSnapshot | null; history: MetricsSnapshot[]; }

interface NimModel {
  id: string; label: string; description: string;
  tier: string; size: string; speed: string;
  recommended_for: string; recommended: boolean; active: boolean;
}

const SPEED_COLOR: Record<string, string> = {
  'very fast': 'var(--status-low)',
  fast: 'var(--accent-cyan)',
  medium: 'var(--status-medium)',
};

export default function LLMPanel({ snapshot, history }: Props) {
  const [fingerprints, setFingerprints] = useState<Array<{
    fingerprint: string; call_count: number;
    avg_latency_ms: number; avg_hallucination: number;
  }>>([]);
  const [models, setModels] = useState<NimModel[]>([]);
  const [llmStatus, setLlmStatus] = useState<{ provider: string; model: string; label?: string; initialized: boolean } | null>(null);
  const [switching, setSwitching] = useState<string | null>(null);
  const [switchMsg, setSwitchMsg] = useState('');

  // Fetch model catalogue + status
  useEffect(() => {
    api.getLLMModels().then(r => {
      setModels(r.models || []);
    }).catch(() => {});
    api.getLLMStatus().then(r => setLlmStatus(r)).catch(() => {});
  }, []);

  // Refresh fingerprints each tick
  useEffect(() => {
    api.getFingerprints().then(r => setFingerprints(r.fingerprints || [])).catch(() => {});
  }, [snapshot?.timestamp]);

  async function handleSwitch(modelId: string) {
    setSwitching(modelId);
    setSwitchMsg('');
    try {
      const r = await api.switchLLMModel(modelId);
      setModels(prev => prev.map(m => ({ ...m, active: m.id === modelId })));
      setLlmStatus(prev => prev ? { ...prev, model: modelId } : prev);
      setSwitchMsg(`✓ Switched to ${r.active}`);
    } catch (e: unknown) {
      const err = e as { message?: string };
      setSwitchMsg(`✗ ${err.message || 'Switch failed'}`);
    } finally {
      setSwitching(null);
    }
  }

  const llmInf = snapshot?.llm?.find(l => l.service === 'llm-inference');
  const llmEmb = snapshot?.llm?.find(l => l.service === 'embedding-service');

  const hallData = history.slice(-60).map(h => {
    const inf = h.llm?.find(l => l.service === 'llm-inference');
    return {
      t: format(new Date(h.timestamp), 'HH:mm:ss'),
      hall: inf?.hallucination_score || 0,
      relevance: inf?.retrieval_relevance || 0,
    };
  });

  const tokenData = history.slice(-60).map(h => ({
    t: format(new Date(h.timestamp), 'HH:mm:ss'),
    tokens: h.llm?.reduce((s, l) => s + l.token_input + l.token_output, 0) || 0,
    cost: h.llm?.reduce((s, l) => s + l.token_cost_usd, 0) || 0,
  }));

  const nimInitialized = llmStatus?.initialized ?? false;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div>
          <h1 style={{ fontSize: 20, fontWeight: 700 }}>LLM Observability</h1>
          <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
            Prompt performance · Token costs · Hallucination tracking
          </p>
        </div>
        <div style={{ textAlign: 'right' }}>
          <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>NIM Provider</div>
          <span className={`badge ${nimInitialized ? 'badge-low' : 'badge-medium'}`} style={{ fontSize: 11 }}>
            {nimInitialized ? `✓ ${llmStatus?.label || llmStatus?.model}` : 'Rule-based (no API key)'}
          </span>
        </div>
      </div>

      {/* ── Model Selector ── */}
      <div className="card">
        <div className="card-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Brain size={14} color="var(--accent-cyan)" />
            <span className="card-title">NVIDIA NIM — Model Selector</span>
          </div>
          {!nimInitialized && (
            <span style={{ fontSize: 11, color: 'var(--status-medium)' }}>
              Set NVIDIA_API_KEY in .env to enable
            </span>
          )}
        </div>

        {switchMsg && (
          <div style={{
            marginBottom: 12, fontSize: 12, padding: '8px 12px', borderRadius: 6,
            background: switchMsg.startsWith('✓') ? 'var(--accent-emerald-dim)' : 'var(--status-critical-dim)',
            color: switchMsg.startsWith('✓') ? 'var(--accent-emerald)' : 'var(--status-critical)',
          }}>{switchMsg}</div>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 10 }}>
          {models.length === 0 && [1,2,3,4,5].map(i => (
            <div key={i} className="skeleton" style={{ height: 100, borderRadius: 10 }} />
          ))}
          {models.map(m => (
            <button
              key={m.id}
              onClick={() => nimInitialized && handleSwitch(m.id)}
              disabled={!nimInitialized || switching !== null}
              style={{
                textAlign: 'left', padding: '14px 16px', borderRadius: 12, cursor: nimInitialized ? 'pointer' : 'default',
                border: `1px solid ${m.active ? 'var(--accent-cyan)' : m.recommended ? 'rgba(0,212,255,0.3)' : 'var(--border-default)'}`,
                background: m.active ? 'rgba(0,212,255,0.08)' : m.recommended ? 'rgba(0,212,255,0.03)' : 'var(--bg-elevated)',
                opacity: (!nimInitialized && !m.active) ? 0.5 : 1,
                transition: 'all 0.2s',
                position: 'relative',
              }}
            >
              {/* Recommended badge */}
              {m.recommended && (
                <div style={{
                  position: 'absolute', top: -1, right: -1,
                  background: 'var(--accent-cyan)', color: '#000',
                  fontSize: 9, fontWeight: 800, padding: '2px 8px',
                  borderRadius: '0 12px 0 8px', letterSpacing: '0.05em',
                }}>★ RECOMMENDED</div>
              )}

              {/* Header: label + active/loading + tier */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 6 }}>
                <div>
                  <div style={{ fontSize: 13, fontWeight: 700, color: m.active ? 'var(--accent-cyan)' : 'var(--text-primary)' }}>
                    {m.label}
                  </div>
                  <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 1 }}>{m.tier}</div>
                </div>
                <div style={{ display: 'flex', gap: 4, alignItems: 'center', flexShrink: 0, marginLeft: 8 }}>
                  {switching === m.id && <Loader2 size={12} style={{ animation: 'spin 1s linear infinite' }} />}
                  {m.active && switching !== m.id && <CheckCircle2 size={13} color="var(--accent-cyan)" />}
                </div>
              </div>

              {/* Best for */}
              <div style={{
                fontSize: 10, color: 'var(--accent-cyan)', background: 'rgba(0,212,255,0.08)',
                borderRadius: 4, padding: '2px 6px', display: 'inline-block', marginBottom: 6,
              }}>{m.recommended_for}</div>

              {/* Description */}
              <p style={{ fontSize: 11, color: 'var(--text-muted)', lineHeight: 1.4, margin: '0 0 8px' }}>{m.description}</p>

              {/* Size + speed chips */}
              <div style={{ display: 'flex', gap: 5 }}>
                <span style={{ fontSize: 10, background: 'var(--bg-overlay)', color: 'var(--text-muted)', padding: '2px 7px', borderRadius: 4 }}>
                  {m.size}
                </span>
                <span style={{ fontSize: 10, background: 'var(--bg-overlay)', color: SPEED_COLOR[m.speed] || 'var(--text-muted)', padding: '2px 7px', borderRadius: 4 }}>
                  {m.speed}
                </span>
              </div>

              {/* Model ID */}
              <p style={{ fontSize: 9, color: 'var(--text-muted)', marginTop: 6, fontFamily: 'var(--font-mono)', opacity: 0.6 }}>{m.id}</p>
            </button>
          ))}
        </div>
        </div>
      </div>

      {/* ── Service Metrics ── */}
      <div className="grid-2">
        <div className="card">
          <div className="card-header"><span className="card-title">llm-inference</span></div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
            <Metric label="Prompt Latency" value={llmInf ? `${llmInf.prompt_latency_ms.toFixed(0)}` : '—'} unit="ms"
              color={llmInf && llmInf.prompt_latency_ms > 1000 ? 'var(--status-high)' : undefined} />
            <Metric label="Hallucination" value={llmInf ? (llmInf.hallucination_score * 100).toFixed(2) : '—'} unit="%"
              color={llmInf && llmInf.hallucination_score > 0.2 ? 'var(--status-critical)' : 'var(--status-low)'} />
            <Metric label="Tokens In" value={llmInf?.token_input ?? '—'} />
            <Metric label="Tokens Out" value={llmInf?.token_output ?? '—'} />
            <Metric label="Retrieval Score" value={llmInf ? (llmInf.retrieval_relevance * 100).toFixed(1) : '—'} unit="%" />
            <Metric label="Failed" value={llmInf?.failed_completions ?? '—'}
              color={llmInf && llmInf.failed_completions > 0 ? 'var(--status-critical)' : undefined} />
          </div>
        </div>
        <div className="card">
          <div className="card-header"><span className="card-title">embedding-service</span></div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
            <Metric label="Embed Latency" value={llmEmb ? `${llmEmb.prompt_latency_ms.toFixed(0)}` : '—'} unit="ms" />
            <Metric label="Context Size" value={llmEmb?.context_size ?? '—'} unit="tok" />
            <Metric label="Tokens In" value={llmEmb?.token_input ?? '—'} />
            <Metric label="Cost/req" value={llmEmb ? `$${llmEmb.token_cost_usd.toFixed(6)}` : '—'} />
            <Metric label="Hallucination" value={llmEmb ? (llmEmb.hallucination_score * 100).toFixed(3) : '—'} unit="%" />
            <Metric label="Failed" value={llmEmb?.failed_completions ?? '—'} />
          </div>
        </div>
      </div>

      {/* ── Charts ── */}
      <div className="grid-2">
        <div className="card">
          <div className="card-header"><span className="card-title">Hallucination &amp; Retrieval Relevance</span></div>
          <div style={{ display: 'flex', gap: 12, fontSize: 11, marginBottom: 8 }}>
            <span style={{ color: 'var(--status-high)' }}>— Hallucination</span>
            <span style={{ color: 'var(--accent-emerald)' }}>— Retrieval Relevance</span>
          </div>
          {hallData.length > 1 ? <HallucinationChart data={hallData} /> : <div className="skeleton" style={{ height: 120 }} />}
        </div>
        <div className="card">
          <div className="card-header"><span className="card-title">Token Volume</span></div>
          {tokenData.length > 1 ? <TokenCostChart data={tokenData} /> : <div className="skeleton" style={{ height: 120 }} />}
        </div>
      </div>

      {/* ── Prompt Fingerprints ── */}
      <div className="card">
        <div className="card-header">
          <span className="card-title">Prompt Fingerprint Analysis</span>
          <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>Track which templates cause failures</span>
        </div>
        {fingerprints.length === 0 ? (
          <p style={{ fontSize: 12, color: 'var(--text-muted)', textAlign: 'center', padding: '20px 0' }}>
            Collecting fingerprint data...
          </p>
        ) : (
          <table className="data-table">
            <thead>
              <tr><th>Fingerprint</th><th>Calls</th><th>Avg Latency</th><th>Avg Hallucination</th><th>Risk</th></tr>
            </thead>
            <tbody>
              {fingerprints.map(fp => (
                <tr key={fp.fingerprint}>
                  <td><span className="mono" style={{ fontSize: 12, color: 'var(--accent-cyan)' }}>{fp.fingerprint}</span></td>
                  <td style={{ fontVariantNumeric: 'tabular-nums' }}>{fp.call_count}</td>
                  <td style={{ fontVariantNumeric: 'tabular-nums' }}>{fp.avg_latency_ms}ms</td>
                  <td style={{ color: fp.avg_hallucination > 0.15 ? 'var(--status-critical)' : 'var(--status-low)', fontVariantNumeric: 'tabular-nums' }}>
                    {(fp.avg_hallucination * 100).toFixed(2)}%
                  </td>
                  <td>
                    <span className={`badge badge-${fp.avg_hallucination > 0.2 ? 'critical' : fp.avg_hallucination > 0.1 ? 'medium' : 'low'}`}>
                      {fp.avg_hallucination > 0.2 ? 'high' : fp.avg_hallucination > 0.1 ? 'medium' : 'low'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
