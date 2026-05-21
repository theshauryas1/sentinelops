'use client';
import {
  Area, AreaChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
  CartesianGrid, LineChart, Line, BarChart, Bar,
} from 'recharts';

const tooltipStyle = {
  background: '#111827',
  border: '1px solid rgba(255,255,255,0.1)',
  borderRadius: 8,
  color: '#f1f5f9',
  fontSize: 12,
};

/* eslint-disable @typescript-eslint/no-explicit-any */
const fmtPct = (v: any) => [`${Number(v).toFixed(1)}%`];
const fmtMs = (v: any) => [`${Number(v).toFixed(0)}ms`];
const fmtScore = (v: any) => [Number(v).toFixed(3)];
/* eslint-enable @typescript-eslint/no-explicit-any */

export function CpuMemChart({ data }: { data: Array<{ t: string; cpu: number; mem: number }> }) {
  return (
    <ResponsiveContainer width="100%" height={140}>
      <AreaChart data={data} margin={{ top: 4, right: 4, bottom: 0, left: -20 }}>
        <defs>
          <linearGradient id="cpu-grad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#00d4ff" stopOpacity={0.3} />
            <stop offset="100%" stopColor="#00d4ff" stopOpacity={0} />
          </linearGradient>
          <linearGradient id="mem-grad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#7c3aed" stopOpacity={0.3} />
            <stop offset="100%" stopColor="#7c3aed" stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.04)" />
        <XAxis dataKey="t" tick={{ fontSize: 10, fill: '#4b5563' }} tickLine={false} axisLine={false} interval="preserveStartEnd" />
        <YAxis tick={{ fontSize: 10, fill: '#4b5563' }} tickLine={false} axisLine={false} domain={[0, 100]} />
        <Tooltip contentStyle={tooltipStyle} formatter={fmtPct} />
        <Area type="monotone" dataKey="cpu" name="CPU" stroke="#00d4ff" strokeWidth={1.5} fill="url(#cpu-grad)" dot={false} />
        <Area type="monotone" dataKey="mem" name="Memory" stroke="#7c3aed" strokeWidth={1.5} fill="url(#mem-grad)" dot={false} />
      </AreaChart>
    </ResponsiveContainer>
  );
}

export function LatencyChart({ data }: { data: Array<{ t: string; [key: string]: number | string }> }) {
  const services = Object.keys(data[0] || {}).filter(k => k !== 't');
  const colors = ['#00d4ff', '#10b981', '#f97316', '#7c3aed', '#ef4444'];
  return (
    <ResponsiveContainer width="100%" height={140}>
      <LineChart data={data} margin={{ top: 4, right: 4, bottom: 0, left: -20 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.04)" />
        <XAxis dataKey="t" tick={{ fontSize: 10, fill: '#4b5563' }} tickLine={false} axisLine={false} interval="preserveStartEnd" />
        <YAxis tick={{ fontSize: 10, fill: '#4b5563' }} tickLine={false} axisLine={false} />
        <Tooltip contentStyle={tooltipStyle} formatter={fmtMs} />
        {services.map((s, i) => (
          <Line key={s} type="monotone" dataKey={s} stroke={colors[i % colors.length]} strokeWidth={1.5} dot={false} />
        ))}
      </LineChart>
    </ResponsiveContainer>
  );
}

export function AnomalyScoreChart({ data }: { data: Array<{ t: string; score: number; threshold: number }> }) {
  return (
    <ResponsiveContainer width="100%" height={120}>
      <AreaChart data={data} margin={{ top: 4, right: 4, bottom: 0, left: -20 }}>
        <defs>
          <linearGradient id="score-grad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#ef4444" stopOpacity={0.4} />
            <stop offset="100%" stopColor="#ef4444" stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.04)" />
        <XAxis dataKey="t" tick={{ fontSize: 10, fill: '#4b5563' }} tickLine={false} axisLine={false} interval="preserveStartEnd" />
        <YAxis tick={{ fontSize: 10, fill: '#4b5563' }} tickLine={false} axisLine={false} domain={[0, 1]} />
        <Tooltip contentStyle={tooltipStyle} formatter={fmtScore} />
        <Area type="monotone" dataKey="score" name="Anomaly Score" stroke="#ef4444" strokeWidth={1.5} fill="url(#score-grad)" dot={false} />
        <Line type="monotone" dataKey="threshold" name="Threshold" stroke="#eab308" strokeWidth={1} strokeDasharray="4 4" dot={false} />
      </AreaChart>
    </ResponsiveContainer>
  );
}

export function TokenCostChart({ data }: { data: Array<{ t: string; tokens: number; cost: number }> }) {
  return (
    <ResponsiveContainer width="100%" height={120}>
      <BarChart data={data} margin={{ top: 4, right: 4, bottom: 0, left: -20 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.04)" />
        <XAxis dataKey="t" tick={{ fontSize: 10, fill: '#4b5563' }} tickLine={false} axisLine={false} interval="preserveStartEnd" />
        <YAxis tick={{ fontSize: 10, fill: '#4b5563' }} tickLine={false} axisLine={false} />
        <Tooltip contentStyle={tooltipStyle} />
        <Bar dataKey="tokens" name="Tokens" fill="rgba(0,212,255,0.4)" radius={[2, 2, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function HallucinationChart({ data }: { data: Array<{ t: string; hall: number; relevance: number }> }) {
  return (
    <ResponsiveContainer width="100%" height={120}>
      <AreaChart data={data} margin={{ top: 4, right: 4, bottom: 0, left: -20 }}>
        <defs>
          <linearGradient id="hall-grad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#f97316" stopOpacity={0.4} />
            <stop offset="100%" stopColor="#f97316" stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.04)" />
        <XAxis dataKey="t" tick={{ fontSize: 10, fill: '#4b5563' }} tickLine={false} axisLine={false} interval="preserveStartEnd" />
        <YAxis tick={{ fontSize: 10, fill: '#4b5563' }} tickLine={false} axisLine={false} domain={[0, 1]} />
        <Tooltip contentStyle={tooltipStyle} formatter={fmtScore} />
        <Area type="monotone" dataKey="hall" name="Hallucination" stroke="#f97316" strokeWidth={1.5} fill="url(#hall-grad)" dot={false} />
        <Line type="monotone" dataKey="relevance" name="Retrieval Relevance" stroke="#10b981" strokeWidth={1.5} dot={false} />
      </AreaChart>
    </ResponsiveContainer>
  );
}
