/**
 * OnboardingWizard — v0.1.59: OLYMPUS Guide.
 *
 * Two modes:
 *   - first run (onboarding not completed): 4 short steps — what OLYMPUS is,
 *     connect a provider in OpenCode (Go/Go Plus + pay-to-go, ChatGPT Plus,
 *     local; no Zen), pick the automatic preset (ECO/BALANCED/BURN), done;
 *   - update (completed but the current version was not seen yet): "What is
 *     new in vX" from public/patch-notes.json, shown once per version.
 *
 * Reopen any time from the status bar (Guide & what is new). 8 languages.
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Rocket, Check, Loader2, ChevronRight, ChevronLeft, X, Terminal, Zap, ShieldCheck, Smartphone, RefreshCw, Sparkles, BookOpen, Lock,
} from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';
import { t, useLanguage } from '@/lib/i18n';
import BurnConfirmDialog from './burn-confirm-dialog';
import { useCampaignLock } from '@/lib/campaign-lock';

interface OnboardingState {
  completed: boolean;
  completedAt: string | null;
  seenVersion: string | null;
  currentVersion: string;
  needsUpdate: boolean;
}

interface AuthStatus {
  configured?: boolean;
  openai?: boolean;
  go_plan?: { configured?: boolean; source?: string | null };
}

interface PatchNotes {
  current?: string;
  releases?: Array<{ version: string; date?: string; title?: string; highlights?: string[] }>;
}

const PRESETS = [
  { id: 'go-eco', key: 'wiz.autoEco' },
  { id: 'go-balanced', key: 'wiz.autoBalanced' },
  { id: 'go-ultra', key: 'wiz.autoBurn' },
] as const;

export default function OnboardingWizard({ open, onClose }: { open: boolean; onClose: () => void }) {
  const language = useLanguage();
  const [loading, setLoading] = useState(true);
  const [state, setState] = useState<OnboardingState | null>(null);
  const [auth, setAuth] = useState<AuthStatus | null>(null);
  const [notes, setNotes] = useState<PatchNotes | null>(null);
  const [mode, setMode] = useState<'onboarding' | 'updates'>('onboarding');
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [applied, setApplied] = useState<string | null>(null);
  const [burnOpen, setBurnOpen] = useState(false);
  const lock = useCampaignLock(open && step === 2);

  const loadAuth = useCallback(async () => {
    try {
      const r = await fetch('/api/olympus/auth/status', { cache: 'no-store' });
      const d = await r.json().catch(() => null);
      setAuth(d && typeof d === 'object' ? d : null);
    } catch { /* offline: keep last */ }
  }, []);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    setStep(0);
    setApplied(null);
    (async () => {
      try {
        const [onb, patch] = await Promise.all([
          fetch('/api/olympus/onboarding', { cache: 'no-store' }).then((r) => r.json()).catch(() => null),
          fetch('/patch-notes.json', { cache: 'no-store' }).then((r) => r.json()).catch(() => null),
        ]);
        if (cancelled) return;
        const nextState: OnboardingState = {
          completed: onb?.completed === true,
          completedAt: typeof onb?.completedAt === 'string' ? onb.completedAt : null,
          seenVersion: typeof onb?.seenVersion === 'string' ? onb.seenVersion : null,
          currentVersion: String(onb?.currentVersion || patch?.current || ''),
          needsUpdate: onb?.needsUpdate === true,
        };
        setState(nextState);
        setNotes(patch && typeof patch === 'object' ? patch : null);
        setMode(nextState.completed && nextState.needsUpdate ? 'updates' : 'onboarding');
      } finally {
        if (!cancelled) setLoading(false);
      }
      void loadAuth();
    })();
    return () => { cancelled = true; };
  }, [open, loadAuth]);

  const release = useMemo(() => {
    const version = state?.currentVersion || notes?.current || '';
    const list = Array.isArray(notes?.releases) ? notes!.releases! : [];
    return list.find((r) => String(r.version) === String(version)) ?? list[0] ?? null;
  }, [notes, state]);

  const persist = useCallback(async (payload: { completed?: boolean; seenVersion?: string }) => {
    try {
      await fetch('/api/olympus/onboarding', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
    } catch { /* best effort; the wizard can reopen */ }
  }, []);

  const close = useCallback(async (markSeen: boolean) => {
    if (markSeen) {
      await persist({ completed: true, seenVersion: state?.currentVersion || undefined });
    }
    onClose();
  }, [onClose, persist, state]);

  const applyPreset = useCallback(async (id: string, burnConfirmed = false) => {
    if (id === 'go-ultra' && !burnConfirmed) { setBurnOpen(true); return; }
    if (lock.locked) { toast.error(lock.reason || 'Campaign running — pause it to change presets'); return; }
    setBusy(true);
    try {
      const r = await fetch('/api/olympus/providers/gods', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ strategy: id, ...(id === 'go-ultra' ? { burnConfirm: true } : {}) }),
      });
      const d = await r.json().catch(() => null);
      if (!r.ok || !d?.ok) throw new Error(d?.error || `HTTP ${r.status}`);
      const modeId = id === 'go-eco' ? 'eco' : id === 'go-ultra' ? 'burn' : 'balanced';
      await fetch('/api/olympus/presets', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'set-active', id: modeId }) }).catch(() => null);
      setApplied(id);
      toast.success(`${t('wiz.applied', language)} · ${id}`);
      window.dispatchEvent(new CustomEvent('olympus:strategy-changed', { detail: { strategy: id } }));
    } catch (e: any) {
      toast.error(t('wiz.applyFailed', language), { description: e?.message || String(e) });
    } finally {
      setBusy(false);
    }
  }, [language, lock.locked, lock.reason]);

  const totalSteps = 4;
  const goConnected = auth?.go_plan?.configured === true;
  const gptConnected = auth?.openai === true;
  const label = (key: string) => t(key, language);
  const labelVars = (key: string, vars: Record<string, string | number>) => t(key, language, vars);

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) void close(mode === 'updates'); }}>
      <DialogContent showCloseButton={false} className="max-w-[520px] border-olympus-gold/25 bg-olympus-panel p-0 text-olympus-text" data-onboarding-wizard>
        <DialogHeader className="border-b border-olympus-gold/10 px-4 py-3">
          <DialogTitle className="flex items-center gap-2 text-[12px] font-mono font-semibold text-olympus-gold">
            <BookOpen size={13} /> {mode === 'updates' ? labelVars('wiz.updatesTitle', { version: state?.currentVersion || '' }) : label('wiz.title')}
            <button type="button" onClick={() => void close(mode === 'updates')} aria-label={label('wiz.close')} className="ml-auto rounded p-0.5 text-olympus-text-dim hover:text-olympus-red">
              <X size={13} />
            </button>
          </DialogTitle>
        </DialogHeader>

        <div className="px-4 py-4">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-8 text-[10px] font-mono text-olympus-text-dim">
              <Loader2 size={14} className="animate-spin text-olympus-gold" /> {label('settings.loading')}
            </div>
          ) : mode === 'updates' ? (
            <div className="space-y-3">
              {release ? (
                <>
                  <div className="text-[13px] font-semibold text-olympus-text">{release.title || `v${release.version}`}</div>
                  {Array.isArray(release.highlights) && release.highlights.length > 0 ? (
                    <ul className="space-y-2">
                      {release.highlights.slice(0, 8).map((line, i) => (
                        <li key={i} className="flex items-start gap-2 text-[10px] font-mono leading-relaxed text-olympus-text-dim">
                          <Check size={11} className="mt-0.5 shrink-0 text-olympus-green" /> <span>{line}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-[10px] font-mono text-olympus-text-dim">{label('wiz.updatesEmpty')}</p>
                  )}
                </>
              ) : (
                <p className="text-[10px] font-mono text-olympus-text-dim">{label('wiz.updatesEmpty')}</p>
              )}
              <div className="flex items-center justify-end gap-2 pt-2">
                <Button variant="ghost" size="sm" onClick={() => { setMode('onboarding'); setStep(0); }} className="h-7 text-[10px] font-mono text-olympus-text-dim hover:text-olympus-gold">
                  {label('wiz.guide')}
                </Button>
                <Button variant="outline" size="sm" onClick={() => void close(true)} className="h-7 border-olympus-gold/25 text-[10px] font-mono text-olympus-text-dim">
                  {label('wiz.later')}
                </Button>
                <Button size="sm" onClick={() => void close(true)} className="h-7 bg-olympus-gold text-[10px] font-mono font-semibold text-olympus-bg hover:bg-olympus-gold/90">
                  {label('wiz.gotIt')}
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-[8.5px] font-mono uppercase tracking-wide text-olympus-text-dim">
                <span>{labelVars('wiz.step', { current: step + 1, total: totalSteps })}</span>
                <span className="ml-auto flex gap-1">
                  {Array.from({ length: totalSteps }).map((_, i) => (
                    <span key={i} className={cn('h-1 w-5 rounded-full', i <= step ? 'bg-olympus-gold' : 'bg-olympus-gold/15')} />
                  ))}
                </span>
              </div>

              {step === 0 && (
                <div className="space-y-3">
                  <h3 className="text-[16px] font-semibold leading-tight text-olympus-gold">{label('wiz.welcomeTitle')}</h3>
                  <p className="text-[11px] font-mono leading-relaxed text-olympus-text-dim">{label('wiz.welcomeBody')}</p>
                  <ul className="space-y-1.5">
                    {['wiz.welcome1', 'wiz.welcome2', 'wiz.welcome3'].map((k) => (
                      <li key={k} className="flex items-start gap-2 text-[10px] font-mono leading-relaxed text-olympus-text">
                        <Check size={11} className="mt-0.5 shrink-0 text-olympus-green" /> <span>{label(k)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {step === 1 && (
                <div className="space-y-3">
                  <h3 className="flex items-center gap-2 text-[14px] font-semibold text-olympus-gold"><Terminal size={13} /> {label('wiz.connectTitle')}</h3>
                  <p className="text-[10.5px] font-mono leading-relaxed text-olympus-text-dim">{label('wiz.connectBody')}</p>
                  <div className="space-y-1.5 rounded-lg border border-olympus-gold/15 bg-olympus-bg/50 p-2.5 text-[10px] font-mono">
                    <div className="flex items-center gap-2">
                      <span className={cn('h-1.5 w-1.5 rounded-full', goConnected ? 'bg-olympus-green' : 'bg-olympus-text-dim/50')} />
                      <span className="flex-1 text-olympus-text">{label('wiz.connectGo')}</span>
                      <span className={goConnected ? 'text-olympus-green' : 'text-olympus-text-dim'}>{goConnected ? label('wiz.connected') : label('wiz.notConnected')}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className={cn('h-1.5 w-1.5 rounded-full', gptConnected ? 'bg-olympus-green' : 'bg-olympus-text-dim/50')} />
                      <span className="flex-1 text-olympus-text">{label('wiz.connectGpt')}</span>
                      <span className={gptConnected ? 'text-olympus-green' : 'text-olympus-text-dim'}>{gptConnected ? label('wiz.connected') : label('wiz.notConnected')}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="h-1.5 w-1.5 rounded-full bg-olympus-text-dim/50" />
                      <span className="flex-1 text-olympus-text">{label('wiz.connectLocal')}</span>
                    </div>
                  </div>
                  <p className="text-[9.5px] font-mono leading-relaxed text-olympus-text-dim">{label('wiz.connectHint')}</p>
                  <Button variant="outline" size="sm" onClick={() => void loadAuth()} className="h-7 border-olympus-gold/25 text-[9.5px] font-mono text-olympus-gold">
                    <RefreshCw size={10} className="mr-1" /> {label('wiz.refresh')}
                  </Button>
                </div>
              )}

              {step === 2 && (
                <div className="space-y-3">
                  <h3 className="flex items-center gap-2 text-[14px] font-semibold text-olympus-gold"><Zap size={13} /> {label('wiz.autoTitle')}</h3>
                  <p className="text-[10.5px] font-mono leading-relaxed text-olympus-text-dim">{label('wiz.autoBody')}</p>
                  <div className="grid grid-cols-1 gap-1.5">
                    {PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        disabled={busy || lock.locked}
                        data-preset-option={preset.id}
                        data-tip={lock.locked ? lock.reason || 'Campaign running — pause it to change presets' : label(preset.key)}
                        onClick={() => void applyPreset(preset.id)}
                        className={cn(
                          'flex items-center gap-2 rounded-lg border px-3 py-2 text-left text-[10px] font-mono transition-colors disabled:cursor-not-allowed disabled:opacity-55',
                          applied === preset.id
                            ? 'border-olympus-gold/70 bg-olympus-gold/10 text-olympus-gold ring-1 ring-olympus-gold/35'
                            : 'border-olympus-gold/15 bg-olympus-bg/40 text-olympus-text hover:border-olympus-gold/40 hover:bg-olympus-gold/5',
                        )}
                      >
                        {applied === preset.id ? <Check size={11} className="shrink-0" /> : <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-olympus-gold/50" />}
                        <span className="flex-1">{label(preset.key)}</span>
                        {lock.locked ? <Lock size={10} className="shrink-0 opacity-70" /> : busy && <Loader2 size={10} className="animate-spin" />}
                      </button>
                    ))}
                  </div>
                  {lock.locked && <p className="text-[9px] font-mono text-olympus-amber-soft" data-campaign-lock>Campaign running — pause the campaign to change presets.</p>}
                  <p className="text-[9px] font-mono text-olympus-text-dim">{label('wiz.optional')}</p>
                </div>
              )}

              {step === 3 && (
                <div className="space-y-3">
                  <h3 className="flex items-center gap-2 text-[14px] font-semibold text-olympus-gold"><Rocket size={13} /> {label('wiz.doneTitle')}</h3>
                  <p className="text-[10.5px] font-mono leading-relaxed text-olympus-text-dim">{label('wiz.doneBody')}</p>
                  <div className="flex items-start gap-2 rounded-lg border border-olympus-gold/15 bg-olympus-bg/40 p-2.5 text-[9.5px] font-mono leading-relaxed text-olympus-text-dim">
                    <ShieldCheck size={12} className="mt-0.5 shrink-0 text-olympus-green" /> <span>{label('wiz.donePrivacy')}</span>
                  </div>
                  <div className="flex items-start gap-2 rounded-lg border border-olympus-gold/15 bg-olympus-bg/40 p-2.5 text-[9.5px] font-mono leading-relaxed text-olympus-text-dim">
                    <Smartphone size={12} className="mt-0.5 shrink-0 text-olympus-cyan" /> <span>{label('wiz.doneMobile')}</span>
                  </div>
                </div>
              )}

              <div className="flex items-center gap-2 border-t border-olympus-gold/10 pt-3">
                {step < totalSteps - 1 && (
                  <button type="button" onClick={() => void close(true)} className="text-[9px] font-mono text-olympus-text-dim hover:text-olympus-gold">
                    {label('wiz.skip')}
                  </button>
                )}
                <span className="flex-1" />
                {step > 0 && (
                  <Button variant="outline" size="sm" onClick={() => setStep((s) => Math.max(0, s - 1))} className="h-7 border-olympus-gold/20 text-[10px] font-mono text-olympus-text-dim">
                    <ChevronLeft size={11} className="mr-1" /> {label('wiz.back')}
                  </Button>
                )}
                {step < totalSteps - 1 ? (
                  <Button size="sm" onClick={() => setStep((s) => Math.min(totalSteps - 1, s + 1))} className="h-7 bg-olympus-gold text-[10px] font-mono font-semibold text-olympus-bg hover:bg-olympus-gold/90">
                    {label('wiz.next')} <ChevronRight size={11} className="ml-1" />
                  </Button>
                ) : (
                  <Button size="sm" onClick={() => void close(true)} className="h-7 bg-olympus-gold text-[10px] font-mono font-semibold text-olympus-bg hover:bg-olympus-gold/90">
                    <Check size={11} className="mr-1" /> {label('wiz.finish')}
                  </Button>
                )}
              </div>
            </div>
          )}
        </div>
      </DialogContent>
      <BurnConfirmDialog open={burnOpen} busy={busy} onCancel={() => setBurnOpen(false)} onConfirm={() => { setBurnOpen(false); void applyPreset('go-ultra', true); }} />
    </Dialog>
  );
}
