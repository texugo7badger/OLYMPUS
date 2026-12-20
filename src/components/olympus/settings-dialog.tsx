/**
 * SettingsDialog — v0.1.60: minimal settings for an automatic machine.
 *
 * Routing is automatic and intelligent (OpenCode connections + new models as
 * they appear); there are no per-god model classes, strategy presets, custom
 * strategy builder or budget/project-limit controls here anymore. Kept:
 * Mission & privacy, Appearance/language and a collapsed Advanced section.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import VersionChannelCard from './version-channel-card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useOlympus } from '@/lib/olympus-store';
import { Settings, Loader2, Check, AlertCircle, Zap, BarChart3, Lock, Plus, Palette, RefreshCw } from 'lucide-react';
import { THEME_PRESETS } from '@/lib/theme';
import { MoonModeIcon, SunModeIcon } from './theme-mode-icons';
import { generateThemePalette, randomSeed, type PaletteLabSeed } from '@/lib/theme-generator';
import { useTheme } from '@/lib/theme-store';
import { getPerformanceMode, setPerformanceMode } from '@/lib/performance-mode';
import { useLanguage, setLanguage, t, LANGUAGES } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';
import ResourceGovernorCard from './resource-governor-card';
import SystemHealthCard from './system-health-card';
import BrainHealthCard from './brain-health-card';
import HopVariantControl from './hop-variant-control';
import BrainV2Card from './brain-v2-card';
import AutonomyCard from './autonomy-card';

export default function SettingsDialog() {
  const open = useOlympus(s => s.settingsOpen);
  const setOpen = useOlympus(s => s.setSettingsOpen);
  const activeProject = useOlympus((st) => st.activeProject);
  const [ready, setReady] = useState(false);
  const [perfMode, setPerfMode] = useState(() => getPerformanceMode());
  const [theme, setTheme] = useTheme();
  const language = useLanguage();
  const [error, setError] = useState<string | null>(null);
  const [benchRecording, setBenchRecording] = useState(false);
  const [benchSessionLabel, setBenchSessionLabel] = useState('');
  const [mission, setMission] = useState<any>(null);
  const [missionBusy, setMissionBusy] = useState<string | null>(null);
  const [missionPassphrase, setMissionPassphrase] = useState('');
  const [missionResult, setMissionResult] = useState<any>(null);
  const [missionContextView, setMissionContextView] = useState<any>(null);
  const [showNewSession, setShowNewSession] = useState(false);
  const [newSessionName, setNewSessionName] = useState('');
  const [newSessionBusy, setNewSessionBusy] = useState(false);
  const [labSeed, setLabSeed] = useState<PaletteLabSeed>({ hue: 32, scheme: 'analogous', mode: 'dark' });
  const labPalette = useMemo(() => generateThemePalette(labSeed), [labSeed]);
  const [benchSaving, setBenchSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    window.dispatchEvent(new CustomEvent('olympus:close-tutorial'));
    let cancelled = false;
    setError(null);
    setReady(false);
    (async () => {
      try {
        const br = await fetch('/api/olympus/benchmarks', { cache: 'no-store' });
        if (br.ok) {
          const bd = await br.json();
          if (bd?.config && !cancelled) {
            setBenchRecording(!!bd.config.recordingEnabled);
            setBenchSessionLabel(bd.config.sessionLabel || '');
          }
        }
      } catch { /* defaults */ }
      try {
        const mr = await fetch('/api/olympus/mission', { cache: 'no-store' });
        if (mr.ok && !cancelled) setMission(await mr.json());
      } catch { /* settings still render */ }
      if (!cancelled) setReady(true);
    })();
    return () => { cancelled = true; };
  }, [open]);

  const missionAction = async (action: string, extra: Record<string, unknown> = {}) => {
    setMissionBusy(action);
    setMissionResult(null);
    try {
      const r = await fetch('/api/olympus/mission', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, ...extra }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d?.ok) throw new Error(d?.error || `HTTP ${r.status}`);
      if (action === 'save' || action === 'refresh') setMission(d);
      if (action === 'capsule' || action === 'approve-benchmark') {
        setMissionResult(d);
        toast.success(action === 'capsule' ? t('settings.capsuleCreated', language) : t('settings.benchmarkApproved', language));
      }
      if (action === 'context') setMissionContextView(d?.context ?? null);
      return d;
    } catch (e: any) {
      toast.error('Mission action failed', { description: e?.message || String(e) });
      return null;
    } finally { setMissionBusy(null); }
  };

  const startNewSession = async () => {
    setNewSessionBusy(true);
    try {
      const r = await fetch('/api/olympus/benchmarks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          newSession: true,
          sessionName: newSessionName,
          recordingEnabled: benchRecording,
        }),
      });
      const d = await r.json();
      if (d?.ok && d.config) {
        setBenchSessionLabel(d.config.sessionLabel ?? '');
        toast.success(`New benchmark session: ${d.config.sessionLabel}`, {
          description: benchRecording
            ? 'Recording is ON — costs count from this moment.'
            : 'Recording is OFF — the cost totals still restart from this moment.',
        });
        setShowNewSession(false);
        setNewSessionName('');
      } else {
        toast.error(d?.error ?? 'Could not start the session');
      }
    } catch (e: any) {
      toast.error(e?.message || 'Could not start the session');
    } finally {
      setNewSessionBusy(false);
    }
  };

  const saveBenchmark = async (recordingEnabled: boolean, sessionLabel: string) => {
    setBenchSaving(true);
    try {
      const r = await fetch('/api/olympus/benchmarks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          recordingEnabled,
          sessionLabel: sessionLabel.trim() || undefined,
        }),
      });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      toast.success(recordingEnabled ? 'Benchmark recording enabled' : 'Benchmark recording disabled', {
        description: recordingEnabled
          ? `Logging every dispatch to ~/OLYMPUS-VAULT/07_Reviews/benchmarks/${sessionLabel ? ` (session: ${sessionLabel})` : ''}`
          : 'No new benchmark entries will be written.',
      });
    } catch (e: any) {
      toast.error(`Failed to save benchmark config: ${e.message}`);
    } finally {
      setBenchSaving(false);
    }
  };


  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="bg-olympus-panel border-olympus-gold/20 text-olympus-text max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-olympus-gold">
            <Settings size={16} /> {t('settings.title', language)}
          </DialogTitle>
          <DialogDescription className="text-[10px] font-mono text-olympus-text-dim">
            {t('settings.descAuto', language)}
          </DialogDescription>
        </DialogHeader>

        {!ready ? (
          <div className="py-8 flex flex-col items-center justify-center gap-2">
            <Loader2 size={18} className="animate-spin text-olympus-gold" />
            <span className="text-[10px] font-mono text-olympus-text-dim">{t('settings.loading', language)}</span>
          </div>
        ) : (
          <div className="space-y-4 max-h-[60vh] overflow-y-auto custom-scroll pr-1">
            {/* v0.1.60 — automatic routing: no presets to manage. */}
            <section className="rounded-lg border border-olympus-green/20 bg-olympus-green/5 p-3" data-auto-routing>
              <div className="flex items-center gap-2">
                <Zap size={12} className="text-olympus-green" />
                <h3 className="text-[11px] font-semibold text-olympus-text uppercase tracking-wide">{t('settings.autoTitle', language)}</h3>
                <span className="ml-auto rounded bg-olympus-green/10 px-1.5 py-0.5 text-[8px] font-mono uppercase text-olympus-green ring-1 ring-olympus-green/20">
                  {t('surface.policy', language)}: auto
                </span>
              </div>
              <p className="mt-1 text-[9px] leading-relaxed font-mono text-olympus-text-dim">
                {t('settings.autoBody', language)}
              </p>
            </section>

            {/* v0.1.53 — Mission & privacy: simple local controls, encrypted at rest. */}
            <section className="rounded-lg border border-olympus-gold/15 bg-olympus-card/30 p-3" data-mission-settings>
              <div className="flex items-center gap-2">
                <Lock size={12} className="text-olympus-gold" />
                <h3 className="text-[11px] font-semibold text-olympus-text uppercase tracking-wide">{t('ms.title', language)}</h3>
                <span className={cn('ml-auto text-[9px] font-mono', mission?.kit?.enabled ? 'text-olympus-green' : 'text-olympus-text-dim')}>
                  {mission?.kit?.enabled ? t('ms.kitOn', language) : t('ms.kitOptIn', language)}
                </span>
              </div>
              <p className="mt-1 text-[9px] leading-relaxed font-mono text-olympus-text-dim">
                {t('ms.note', language)}
              </p>
              {mission ? (
                <div className="mt-2 space-y-2">
                  <div className="flex items-center gap-2 text-[10px] font-mono">
                    <span className="flex-1">{t('ms.autoProject', language)}</span>
                    <Switch
                      checked={mission.preferences?.autoBenchmark !== false}
                      onCheckedChange={(v) => void missionAction('save', { autoBenchmark: v, autoSession: mission.preferences?.autoSession !== false })}
                      aria-label={t('ms.autoProject', language)}
                    />
                  </div>
                  <div className="flex items-center gap-2 text-[10px] font-mono">
                    <span className="flex-1">{t('ms.autoSession', language)}</span>
                    <Switch
                      checked={mission.preferences?.autoSession !== false}
                      onCheckedChange={(v) => void missionAction('save', { autoSession: v, autoBenchmark: mission.preferences?.autoBenchmark !== false })}
                      aria-label={t('ms.autoSession', language)}
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-[9px] font-mono text-olympus-text-dim">
                    <span>{t('ms.projects', language, { count: mission.projects?.length ?? 0 })}</span>
                    <span>·</span>
                    <span>{t('ms.events', language, { count: mission.global?.events ?? 0 })}</span>
                    <span>·</span>
                    <span>{t('ms.contexts', language, { count: mission.contexts?.length ?? 0 })}</span>
                  </div>
                  {mission.contexts?.length > 0 && (
                    <div className="rounded border border-olympus-gold/10 bg-olympus-bg/40 p-2 text-[9px] font-mono text-olympus-text-dim">
                      {mission.contexts.slice(0, 5).map((c: any) => (
                        <div key={c.id} className="flex items-center gap-2">
                          <span className="min-w-0 flex-1 truncate">↳ {c.slug}{c.title ? ` · ${c.title}` : ''} · {c.createdAt?.slice(0, 10)}</span>
                          <button type="button" onClick={() => void missionAction('context', { id: c.id })} className="shrink-0 rounded border border-olympus-gold/20 px-1.5 py-0.5 text-[8px] text-olympus-gold hover:bg-olympus-gold/10">ver</button>
                        </div>
                      ))}
                      {missionContextView && (
                        <pre className="mt-1 max-h-32 overflow-auto whitespace-pre-wrap break-words rounded border border-olympus-gold/10 bg-olympus-bg p-1.5 text-[8px] leading-relaxed text-olympus-text-dim">{JSON.stringify(missionContextView.content ?? missionContextView, null, 2).slice(0, 4000)}</pre>
                      )}
                    </div>
                  )}
                  <div className="flex flex-wrap items-center gap-2">
                    <Button size="sm" variant="outline" disabled={missionBusy !== null} onClick={() => void missionAction('refresh')}
                      className="h-7 border-olympus-gold/25 bg-transparent text-[9px] font-mono text-olympus-gold">
                      {missionBusy === 'refresh' ? <Loader2 size={10} className="mr-1 animate-spin" /> : <RefreshCw size={10} className="mr-1" />} {t('ms.refresh', language)}
                    </Button>
                    <Button size="sm" variant="outline" disabled={missionBusy !== null} onClick={() => void missionAction('approve-benchmark')}
                      className="h-7 border-olympus-gold/25 bg-transparent text-[9px] font-mono text-olympus-gold">
                      <Check size={10} className="mr-1" /> {t('ms.approve', language)}
                    </Button>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Input
                      type="password" value={missionPassphrase} onChange={(e) => setMissionPassphrase(e.target.value)}
                      placeholder={t('ms.passphrasePlaceholder', language)} aria-label={t('ms.passphraseAria', language)}
                      className="h-7 bg-olympus-bg border-olympus-gold/20 text-[10px] font-mono"
                    />
                    <Button size="sm" disabled={missionPassphrase.length < 8 || missionBusy !== null}
                      onClick={async () => { const r = await missionAction('capsule', { passphrase: missionPassphrase }); if (r?.ok) setMissionPassphrase(''); }}
                      className="h-7 bg-olympus-gold/15 text-olympus-gold border border-olympus-gold/30 text-[9px] font-mono hover:bg-olympus-gold/25">
                      <Lock size={10} className="mr-1" /> {t('ms.capsule', language)}
                    </Button>
                  </div>
                  {missionResult?.path && (
                    <div className="break-all rounded border border-olympus-green/20 bg-olympus-green/5 p-2 text-[9px] font-mono text-olympus-green">
                      {missionResult.path} · digest {String(missionResult.digest || missionResult.approved?.candidate?.id || '').slice(0, 16)}
                    </div>
                  )}
                  <p className="text-[8.5px] leading-relaxed font-mono text-olympus-text-dim">
                    {t('ms.capsuleNote', language)}
                  </p>
                </div>
              ) : (
                <p className="mt-2 text-[9px] font-mono text-olympus-text-dim">{t('ms.loading', language)}</p>
              )}
            </section>

            {/* v0.0.32 — Appearance: mode, 12 presets, accent, icon, stable. */}
            <section>
              <div className="flex items-center gap-2 mb-2">
                <Palette size={12} className="text-olympus-gold" />
                <h3 className="text-[11px] font-semibold text-olympus-text uppercase tracking-wide">{t('settings.appearance', language)}</h3>
                <span className="ml-auto text-[9px] font-mono text-olympus-text-dim">{t('settings.applies', language)}</span>
              </div>

              <div className="flex items-center gap-1.5 mb-2">
                <button
                  onClick={() => setTheme({ mode: 'dark', presetId: THEME_PRESETS.find((p) => p.mode === 'dark')!.id })}
                  className={cn('flex items-center gap-1 px-2 py-1 rounded border text-[9px] font-mono uppercase', theme.mode === 'dark' ? 'border-olympus-gold/50 bg-olympus-gold/10 text-olympus-gold' : 'border-olympus-gold/15 text-olympus-text-dim hover:text-olympus-text')}
                ><MoonModeIcon active={theme.mode === 'dark'} /> {t('settings.dark', language)}</button>
                <button
                  onClick={() => setTheme({ mode: 'light', presetId: THEME_PRESETS.find((p) => p.mode === 'light')!.id })}
                  className={cn('flex items-center gap-1 px-2 py-1 rounded border text-[9px] font-mono uppercase', theme.mode === 'light' ? 'border-olympus-gold/50 bg-olympus-gold/10 text-olympus-gold' : 'border-olympus-gold/15 text-olympus-text-dim hover:text-olympus-text')}
                ><SunModeIcon active={theme.mode === 'light'} /> {t('settings.light', language)}</button>
                <span className="ml-auto text-[8px] font-mono text-olympus-text-dim">{t('settings.colorsNote', language)}</span>
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                {THEME_PRESETS.filter((p) => p.mode === theme.mode).map((preset) => {
                  const selected = theme.presetId === preset.id;
                  return (
                    <button
                      key={preset.id}
                      onClick={() => setTheme({ presetId: preset.id })}
                      className={cn('rounded border px-2 py-1.5 text-left transition-colors', selected ? 'border-olympus-gold/60 bg-olympus-gold/10' : 'border-olympus-gold/15 hover:border-olympus-gold/40')}
                      aria-pressed={selected}
                    >
                      <span className="flex items-center gap-1">
                        {[preset.colors.bg, preset.colors.card, preset.colors.gold].map((c) => (
                          <span key={c} className="w-3 h-3 rounded-sm ring-1 ring-black/30" style={{ background: c }} />
                        ))}
                      </span>
                      <span className="block text-[9px] font-mono text-olympus-text mt-1 truncate">{preset.name}</span>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center justify-end gap-2 mt-2">
                <span className="text-[9px] font-mono text-olympus-text-dim uppercase" data-tip={t('surface.decorativeOff', language)}>{t('settings.stableMode', language)}</span>
                <Switch
                  checked={theme.motion === 'stable'}
                  onCheckedChange={(v) => setTheme({ motion: v ? 'stable' : 'full' })}
                  aria-label={t('settings.stableAria', language)}
                />
              </div>

              <div className="flex items-center justify-end gap-2 mt-2">
                <span className="text-[9px] font-mono text-olympus-text-dim uppercase" data-tip={t('settings.perfTip', language)}>{t('settings.perfAria', language)}</span>
                <Switch
                  checked={perfMode}
                  onCheckedChange={(v) => { setPerfMode(v); setPerformanceMode(v); if (v) setTheme({ motion: 'stable' }); }}
                  aria-label={t('settings.perfAria', language)}
                />
              </div>

              {/* v0.0.32 — the palette lab: combinations across ALL keys. */}
              <div className="mt-2 rounded border border-olympus-gold/20 bg-olympus-bg/50 p-2">
                <div className="flex items-center gap-1.5 mb-1.5">
                  <Palette size={10} className="text-olympus-gold" />
                  <span className="text-[8px] font-mono uppercase tracking-wide text-olympus-text-dim">{t('settings.paletteLab', language)}</span>
                  <span className="text-[8px] font-mono text-olympus-text-dim">{t('settings.paletteFull', language)}</span>
                  <button
                    onClick={() => setLabSeed(randomSeed(labSeed.mode))}
                    className="ml-auto flex items-center gap-1 text-[8px] font-mono px-1.5 py-0.5 rounded border border-olympus-gold/25 text-olympus-gold hover:bg-olympus-gold/10"
                  >
                    <RefreshCw size={9} /> {t('settings.shuffle', language)}
                  </button>
                </div>
                <div className="flex items-center gap-1.5">
                  <input
                    type="range"
                    min={0}
                    max={359}
                    value={labSeed.hue}
                    onChange={(e) => setLabSeed({ ...labSeed, hue: Number(e.target.value) })}
                    className="flex-1 accent-[#D4A574]"
                    aria-label={t('settings.paletteHue', language)}
                  />
                  <select
                    value={labSeed.scheme}
                    onChange={(e) => setLabSeed({ ...labSeed, scheme: e.target.value as PaletteLabSeed['scheme'] })}
                    className="bg-olympus-bg border border-olympus-gold/20 rounded px-1 py-0.5 text-[8px] font-mono text-olympus-text outline-none"
                    aria-label={t('settings.paletteScheme', language)}
                  >
                    {['analogous', 'complementary', 'triadic', 'split', 'mono'].map((x) => <option key={x} value={x}>{x}</option>)}
                  </select>
                  <button
                    onClick={() => setLabSeed({ ...labSeed, mode: labSeed.mode === 'dark' ? 'light' : 'dark' })}
                    className="text-[8px] font-mono px-1.5 py-0.5 rounded border border-olympus-gold/25 text-olympus-text-dim hover:text-olympus-text"
                  >
                    {labSeed.mode}
                  </button>
                </div>
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {(Object.keys(labPalette) as Array<keyof typeof labPalette>).map((k) => (
                    <span
                      key={k}
                      className="w-4 h-4 rounded-sm ring-1 ring-black/30"
                      style={{ background: labPalette[k] }}
                      data-tip={`${k}: ${labPalette[k]}`}
                    />
                  ))}
                </div>
                <div className="mt-1.5 flex items-center gap-1.5">
                  <button
                    onClick={() => { setTheme({ custom: labPalette, mode: labSeed.mode }); toast.success(t('settings.paletteApplied', language)); }}
                    className="text-[8px] font-mono px-1.5 py-0.5 rounded bg-olympus-gold/15 text-olympus-gold ring-1 ring-olympus-gold/30 hover:bg-olympus-gold/25"
                  >
                    {t('settings.applyDefault', language)}
                  </button>
                  <button
                    onClick={() => setTheme({ custom: undefined })}
                    className="text-[8px] font-mono text-olympus-text-dim hover:text-olympus-text"
                  >
                    {t('settings.resetPreset', language)}
                  </button>
                  <span className="ml-auto text-[8px] font-mono text-olympus-text-dim">{theme.custom ? t('settings.active', language) : t('settings.present', language)}</span>
                </div>
              </div>

              {/* v0.0.34 — the real global language: applies instantly. */}
              <div className="mt-2 flex items-center gap-2 flex-wrap">
                <span className="text-[8px] font-mono uppercase tracking-wide text-olympus-text-dim">{t('settings.language', language)}</span>
                <select
                  value={language}
                  onChange={(e) => {
                    const next = e.target.value as typeof language;
                    setLanguage(next);
                    toast.success(`${t('settings.language', next)}: ${e.target.selectedOptions[0].text}`);
                  }}
                  className="bg-olympus-bg border border-olympus-gold/20 rounded px-1.5 py-0.5 text-[9px] font-mono text-olympus-text outline-none"
                  aria-label={t('settings.langAria', language)}
                >
                  {LANGUAGES.map((l) => <option key={l.id} value={l.id}>{l.native}</option>)}
                </select>
                <span className="text-[8px] font-mono text-olympus-text-dim">{t('settings.languageNote', language)}</span>
              </div>
            </section>

            {/* opt-in toggle for real-world
                benchmark recording. When enabled, each finished run is logged
                to ~/OLYMPUS-VAULT/07_Reviews/benchmarks/dispatches.jsonl as
                it goes idle. The Benchmarks panel shows the running totals. */}
            <details className="rounded-lg border border-olympus-gold/15 bg-olympus-card/30 p-2">
              <summary className="cursor-pointer text-[10px] font-mono text-olympus-gold">{t('settings.advancedTools', language)}</summary>
<section>
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-[11px] font-semibold text-olympus-text uppercase tracking-wide flex items-center gap-1.5">
                  <BarChart3 size={11} className="text-olympus-gold" />
                  {t('settings.benchmarkRecording', language)}
                </h3>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setShowNewSession((v) => !v)}
                    className="flex items-center gap-1 text-[9px] font-mono px-1.5 py-0.5 rounded border border-olympus-gold/30 text-olympus-gold hover:bg-olympus-gold/10"
                    data-tip={t('surface.newBench', language)}
                  >
                    <Plus size={9} /> new
                  </button>
                  <span className={cn('text-[10px] font-mono', benchRecording ? 'text-olympus-green' : 'text-olympus-text-dim')}>
                    {benchRecording ? 'RECORDING' : 'OFF'}
                  </span>
                  <Switch
                    checked={benchRecording}
                    onCheckedChange={(v) => {
                      setBenchRecording(v);
                      // Save immediately so the toggle takes effect right away.
                      saveBenchmark(v, benchSessionLabel);
                    }}
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                {showNewSession && (
                  <div className="rounded border border-olympus-gold/25 bg-olympus-gold/5 p-2 space-y-1.5">
                    <div className="text-[9px] font-mono text-olympus-text-dim leading-relaxed">
                      A new session restarts the cost totals from zero (history stays on disk).
                      Empty name → <code className="text-olympus-gold">{activeProject?.slug ?? 'session'}-YYYY-MM-DD</code>
                      {' '}with the project&apos;s description and stacks.
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Input
                        value={newSessionName}
                        onChange={(e) => setNewSessionName(e.target.value)}
                        onKeyDown={(e) => { if (e.key === 'Enter') void startNewSession(); }}
                        placeholder={`${activeProject?.slug ?? 'session'}-YYYY-MM-DD (auto)`}
                        className="bg-olympus-bg border-olympus-gold/20 text-olympus-text font-mono text-[10px] h-7"
                      />
                      <Button
                        size="sm"
                        onClick={() => void startNewSession()}
                        disabled={newSessionBusy}
                        className="h-7 text-[9px] font-mono bg-olympus-gold/15 text-olympus-gold hover:bg-olympus-gold/25 border border-olympus-gold/30"
                      >
                        {newSessionBusy ? <Loader2 size={10} className="animate-spin" /> : <Check size={10} className="mr-1" />} continue
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setShowNewSession(false)} className="h-7 text-[9px] font-mono text-olympus-text-dim">cancel</Button>
                    </div>
                  </div>
                )}
                <Label className="text-[9px] text-olympus-text-dim font-mono uppercase">
                  Session label (optional)
                </Label>
                <Input
                  value={benchSessionLabel}
                  onChange={e => setBenchSessionLabel(e.target.value)}
                  placeholder="e.g. refactor-2026-07"
                  className="bg-olympus-bg border-olympus-gold/20 text-olympus-text font-mono text-[11px] h-7"
                  onBlur={() => saveBenchmark(benchRecording, benchSessionLabel)}
                />
                <div className="text-[9px] text-olympus-text-dim font-mono leading-relaxed">
                  When enabled, each finished run (one row per session and agent:
                  model, strategy, tokens, cost, duration, outcome)
                  is logged to <code className="text-olympus-gold">~/OLYMPUS-VAULT/07_Reviews/benchmarks/dispatches.jsonl</code>.
                  Use the Benchmarks panel (Activity Bar → Benchmarks) to view running totals.
                  Off by default — only enable when you want to record real-world metrics.
                </div>
              </div>
            </section>

            <VersionChannelCard />
            <AutonomyCard />
            <SystemHealthCard />
            <HopVariantControl />
            <BrainV2Card />
            <BrainHealthCard />
            <ResourceGovernorCard />
            </details>

            {error && (
              <div className="flex items-center gap-1.5 text-[10px] font-mono text-olympus-red">
                <AlertCircle size={11} /> {error}
              </div>
            )}
          </div>
        )}

        <DialogFooter>
          <Button
            onClick={() => setOpen(false)}
            className="bg-olympus-gold/15 text-olympus-gold border border-olympus-gold/30 hover:bg-olympus-gold/25"
          >
            {t('common.close', language)}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
