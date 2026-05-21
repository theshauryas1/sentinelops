import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Sentinel Ops — Agentic MLOps Platform',
  description: 'Autonomous AI Infrastructure Reliability Platform with anomaly detection, LLM observability, and agentic remediation',
  keywords: ['MLOps', 'LLMOps', 'SRE', 'observability', 'anomaly detection', 'AI infrastructure'],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
