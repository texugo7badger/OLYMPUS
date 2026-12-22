/**
 * free-lanes-optin.tsx — v0.1.72: explicit, default-off free endpoints panel.
 *
 * Shows each free lane with the exact model id, measured tokens/s (when a
 * probe recorded it), quota and the training warning (unknown counts as YES).
 * Nothing routes through a free lane until the user grants consent; revoke and
 * kill are one click away.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
'use client';

import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Gauge, ShieldOff, Zap } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { notifyStrategyLive, subscribeStrategyLive } from '@/lib/strategy-live';

type FreeLane = {
  id: string; provider: string; lane: string; model: string; tier: string; roles: string[];
  training: string; trainingWarning: string | null; usable: boolean; status: string; reason: string;
  tokensPerSec: number | null; provenance: string | null; expiresAt: string | null;
  quota: { day?: number; unit?: string } | null;
};

export default function FreeLanesOptIn() {
  const [lanes, setLanes] = useState<FreeLane[]>([]);
  const [canary, setCanary] = useState<{ enabled: boolean; killSwitch: boolean; consent?: any } | null>(null);
  const [freeStatus, setFreeStatus] = useState<{ active: boolean; reason: string; freeMode?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [lr, cr, sr] = await Promise.all([
        fetch('/api/olympus/free-lanes', { cache: 'no-store' }),
        fetch('/api/olympus/free-lanes/canary', { cache: 'no-store' }),
        fetch('/api/olympus/strategy-controls', { cache: 'no-store' }),
      ]);
      if (lr.ok) { const d = await lr.json(); if (d?.ok) setLanes(d.lanes ?? []); }
      if (cr.ok) { const d = await cr.json(); if (d?.ok) setCanary(d); }
      if (sr.ok) { const d = await sr.json(); if (d?.ok && d.free) setFreeStatus(d.free); }
    } catch { /* offline: keep last */ }
  }, []);
  useEffect(() => {
    void load();
    return subscribeStrategyLive(() => { void load(); });
  }, [load]);

  const act = async (action: 'grant' | 'revoke' | 'kill') => {
    setBusy(true);
    try {
      const r = await fetch('/api/olympus/free-lanes/canary', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, confirm: true }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d?.ok) throw new Error(d?.error || `HTTP ${r.status}`);
      toast.success(action === 'grant' ? 'Free lanes enabled (opt-in)' : action === 'revoke' ? 'Free lanes revoked' : 'Free lanes killed');
      notifyStrategyLive({ free: action === 'grant', revision: Date.now() });
      await load();
    } catch (e: any) { toast.error(e?.message || 'Action failed'); }
    finally { setBusy(false); }
  };

  const enabled = Boolean(canary?.enabled);
  const kill = Boolean(canary?.killSwitch);
  const active = Boolean(freeStatus?.active ?? enabled);
  return (
    <section className="mb-3 rounded-lg border border-olympus-gold/15 bg-olympus-card p-3" data-free-lanes-optin>
      <div className="flex flex-wrap items-center gap-2">
        <Zap size={12} className="text-olympus-cyan" />
        <span className="text-[10px] font-mono uppercase tracking-wide text-olympus-text-dim">Free endpoints (opt-in)</span>
        <span className={cn('rounded px-1.5 py-0.5 text-[8px] font-mono uppercase', active ? 'bg-olympus-green/15 text-olympus-green' : 'bg-olympus-gold/10 text-olympus-gold')} data-free-lanes-state={active ? 'on' : 'off'} data-free-routing-active={active ? 'true' : 'false'}>
          {active ? 'enabled' : 'off by default'}
        </span>
        <div className="ml-auto flex items-center gap-1">
          {!enabled && !kill && (
            <button type="button" disabled={busy} onClick={() => void act('grant')} className="rounded border border-olympus-green/30 px-2 py-0.5 text-[9px] font-mono text-olympus-green hover:bg-olympus-green/10 disabled:opacity-40">Enable opt-in</button>
          )}
          {enabled && (
            <button type="button" disabled={busy} onClick={() => void act('revoke')} className="rounded border border-olympus-gold/30 px-2 py-0.5 text-[9px] font-mono text-olympus-gold hover:bg-olympus-gold/10 disabled:opacity-40">Revoke</button>
          )}
          {(enabled || kill) && (
            <button type="button" disabled={busy} onClick={() => void act('kill')} className="flex items-center gap-1 rounded border border-olympus-red/30 px-2 py-0.5 text-[9px] font-mono text-olympus-red hover:bg-olympus-red/10 disabled:opacity-40"><ShieldOff size={9} /> Kill switch</button>
          )}
        </div>
      </div>
      <p className="mt-1.5 text-[9px] font-mono leading-relaxed text-olympus-text-dim">
        Free endpoints are opt-in. When active, eligibility requires freshness, canary passed/shadow, provider availability, known quota and training policy; free lanes are limited to write/QA/eco work, secrets are never sent, and unknown training policy is treated as <span className="text-olympus-amber-soft">training YES</span>. ECO uses free first; MODERATE/BURN only minimal tasks. Free never plans, judges or reviews. Paid calls stay 0 unless you enable a paid lane yourself. <span data-free-reason>{freeStatus?.reason || ''}</span>
      </p>
      <div className="mt-2 grid gap-1.5 lg:grid-cols-2">
        {lanes.map((l) => (
          <div key={l.id} className="rounded-md border border-olympus-gold/10 bg-olympus-bg/30 px-2 py-1.5 text-[8.5px] font-mono" data-free-lane={l.id}>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-olympus-text">{l.model}</span>
              <span className="rounded bg-olympus-gold/10 px-1 text-[7.5px] uppercase text-olympus-gold">tier {l.tier}</span>
              <span className="text-olympus-text-dim">{l.provider}</span>
              <span className="ml-auto tabular-nums text-olympus-cyan">{l.tokensPerSec != null ? `${l.tokensPerSec} tok/s` : 'tok/s not measured'}</span>
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-olympus-text-dim">
              <span>exact lane: <span className="text-olympus-text">{l.lane}</span></span>
              <span>· roles: {l.roles.join('/') || '—'}</span>
              {l.usable ? <CheckCircle2 size={9} className="text-olympus-green" /> : <AlertTriangle size={9} className="text-olympus-amber-soft" />}
            </div>
            {l.trainingWarning && (
              <div className="mt-0.5 flex items-start gap-1 text-olympus-amber-soft"><AlertTriangle size={9} className="mt-0.5 shrink-0" /><span>{l.trainingWarning}</span></div>
            )}
            <div className="mt-0.5 text-[8px] text-olympus-text-dim">training: {l.training} · {l.reason} · quota {l.quota?.day ?? '—'} {l.quota?.unit ?? ''}/day</div>
          </div>
        ))}
        {lanes.length === 0 && <p className="text-[9px] font-mono text-olympus-text-dim">No free lanes in the local seed.</p>}
      </div>
    </section>
  );
}
