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

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useOlympus } from '@/lib/olympus-store';
import { Settings, Loader2, Check, AlertCircle, Zap, BarChart3, Lock, Plus, Palette, RefreshCw, Brain, Copy, Wand2, Trash2, Sparkles } from 'lucide-react';
import { THEME_PRESETS } from '@/lib/theme';
import { MoonModeIcon, SunModeIcon } from './theme-mode-icons';
import { generateThemePalette, randomSeed, type PaletteLabSeed } from '@/lib/theme-generator';
import { useTheme } from '@/lib/theme-store';
import { getPerformanceMode, setPerformanceMode } from '@/lib/performance-mode';
import { setWebviewPowerMode, useWebviewPowerMode } from '@/lib/webview-power';
import { useLanguage, setLanguage, t, LANGUAGES } from '@/lib/i18n';
import { globalV0211Extra } from '@/lib/i18n-global-v0211';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';
import ResourceGovernorCard from './resource-governor-card';
import SystemHealthCard from './system-health-card';
import BrainHealthCard from './brain-health-card';
import BrainV2Card from './brain-v2-card';
import CompactBrainButton from './compact-brain-button';
import BurnConfirmDialog from './burn-confirm-dialog';
import StrategyBuilder from './strategy-builder';
import { useCampaignLock } from '@/lib/campaign-lock';
import { useContextControls } from '@/lib/context-controls';
import { notifyStrategyLive, subscribeStrategyLive } from '@/lib/strategy-live';

export default function SettingsDialog() {
  const open = useOlympus(s => s.settingsOpen);
  const setOpen = useOlympus(s => s.setSettingsOpen);
  const activeProject = useOlympus((st) => st.activeProject);
  const [ready, setReady] = useState(false);
  const [perfMode, setPerfMode] = useState(() => getPerformanceMode());
  const webviewPower = useWebviewPowerMode();
  const [theme, setTheme] = useTheme();
  const language = useLanguage();
  const gx = globalV0211Extra(language);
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
  const [passBusy, setPassBusy] = useState(false);
  const [presetsDoc, setPresetsDoc] = useState<any>(null);
  const [presetName, setPresetName] = useState('');
  const [presetBasedOn, setPresetBasedOn] = useState<'eco' | 'balanced' | 'burn' | 'custom'>('balanced');
  const [presetModels, setPresetModels] = useState<Record<string, string>>({});
  const [presetBusy, setPresetBusy] = useState(false);
  const [presetOpen, setPresetOpen] = useState(false);
  const [activeStrategy, setActiveStrategy] = useState<string | null>(null);
  const [strategyBusy, setStrategyBusy] = useState<string | null>(null);
  const [weekly, setWeekly] = useState<any>(null);
  const [freeStatus, setFreeStatus] = useState<any>(null);
  const [freeBusy, setFreeBusy] = useState(false);
  const [burnOpen, setBurnOpen] = useState(false);
  const [builderOpen, setBuilderOpen] = useState(false);
  const lock = useCampaignLock(open);
  const [contextControls, updateContextControls] = useContextControls();

  const refreshStrategyState = useCallback(async () => {
    try {
      const sr = await fetch('/api/olympus/strategy', { cache: 'no-store' });
      if (sr.ok) {
        const sd = await sr.json();
        if (sd?.strategy) setActiveStrategy(String(sd.strategy));
        if (sd?.weekly) setWeekly(sd.weekly);
        if (sd?.free) setFreeStatus(sd.free);
      }
    } catch { /* keep last */ }
  }, []);

  useEffect(() => {
    if (!open) return;
    return subscribeStrategyLive(() => { void refreshStrategyState(); });
  }, [open, refreshStrategyState]);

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
      try {
        const pr = await fetch('/api/olympus/presets', { cache: 'no-store' });
        if (pr.ok && !cancelled) {
          const pd = await pr.json();
          setPresetsDoc(pd);
          if (pd?.weekly) setWeekly(pd.weekly);
          if (pd?.free) setFreeStatus(pd.free);
        }
      } catch { /* defaults */ }
      try {
        const sr = await fetch('/api/olympus/strategy', { cache: 'no-store' });
        if (sr.ok && !cancelled) {
          const sd = await sr.json();
          if (sd?.strategy) setActiveStrategy(String(sd.strategy));
          if (sd?.weekly) setWeekly(sd.weekly);
          if (sd?.free) setFreeStatus(sd.free);
        }
      } catch { /* optional */ }
      try {
        const ps = await fetch('/api/olympus/mission/passphrase', { cache: 'no-store' });
        if (ps.ok && !cancelled) {
          const pd = await ps.json();
          if (pd?.passphrase) setMissionPassphrase(pd.passphrase);
        }
      } catch { /* optional */ }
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


  // v0.2.11 — Automatic resets strategy + persisted preset id to 'auto'.
  const applyAutomatic = async () => {
    if (lock.locked) { toast.error(lock.reason || 'Execution is active — pause it to change presets'); return; }
    setStrategyBusy('balanced');
    try {
      const r = await fetch('/api/olympus/strategy', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'moderate' }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d?.ok) throw new Error(d?.error || ('HTTP ' + r.status));
      setActiveStrategy(d.strategy || 'go-balanced');
      if (d.weekly) setWeekly(d.weekly);
      if (d.free) setFreeStatus(d.free);
      const pr = await fetch('/api/olympus/presets', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'set-active', id: 'auto' }) });
      const pd = await pr.json().catch(() => ({}));
      if (pr.ok && pd?.ok) setPresetsDoc(pd);
      toast.success('Automatic routing active (MODERATE)');
      notifyStrategyLive({ strategy: d.strategy || 'go-balanced', revision: d.revision });
    } catch (e: any) { toast.error(e?.message || 'Could not reset routing'); }
    finally { setStrategyBusy(null); }
  };
  const applyMode = async (mode: 'eco' | 'balanced' | 'burn', burnConfirmed = false) => {
    if (mode === 'burn' && !burnConfirmed) { setBurnOpen(true); return; }
    if (lock.locked) { toast.error(lock.reason || 'Execution is active — pause it to change presets'); return; }
    const strategy = mode === 'eco' ? 'go-eco' : mode === 'balanced' ? 'go-balanced' : 'go-ultra';
    const modeName = mode === 'eco' ? 'eco' : mode === 'balanced' ? 'moderate' : 'burn';
    setStrategyBusy(mode);
    try {
      const r = await fetch('/api/olympus/strategy', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: modeName, ...(mode === 'burn' ? { burnConfirm: true } : {}) }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d?.ok) throw new Error(d?.error || ('HTTP ' + r.status));
      setActiveStrategy(d.strategy || strategy);
      if (d.weekly) setWeekly(d.weekly);
      if (d.free) setFreeStatus(d.free);
      // v0.2.4 — clicking a mode persists the selection in the presets doc so it survives reloads.
      const pr = await fetch('/api/olympus/presets', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'set-active', id: mode }) });
      const pd = await pr.json().catch(() => ({}));
      if (pr.ok && pd?.ok) setPresetsDoc(pd);
      toast.success('Routing mode active: ' + (mode === 'balanced' ? 'MODERATE' : mode.toUpperCase()));
      notifyStrategyLive({ strategy: d.strategy || strategy, revision: d.revision });
    } catch (e: any) { toast.error(e?.message || 'Could not change the routing mode'); }
    finally { setStrategyBusy(null); }
  };
  const toggleFree = async (enabled: boolean) => {
    if (lock.locked) { toast.error(lock.reason || 'Execution is active — pause it to change Free routing'); return; }
    setFreeBusy(true);
    try {
      const r = await fetch('/api/olympus/strategy-controls', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'set-free', enabled }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d?.ok) throw new Error(d?.error || ('HTTP ' + r.status));
      setFreeStatus(d.free);
      toast.success(enabled ? 'Free routing ON (eligible free endpoints only)' : 'Free routing OFF');
      notifyStrategyLive({ free: Boolean(d.free?.active), revision: Date.now() });
    } catch (e: any) { toast.error(e?.message || 'Could not change Free routing'); }
    finally { setFreeBusy(false); }
  };

  const presetsAction = async (body: Record<string, unknown>) => {
    setPresetBusy(true);
    try {
      const r = await fetch('/api/olympus/presets', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d?.ok) throw new Error(d?.error || 'HTTP ' + r.status);
      setPresetsDoc(d);
      if (d?.weekly) setWeekly(d.weekly);
      if (d?.free) setFreeStatus(d.free);
      notifyStrategyLive({ revision: Date.now(), free: d?.free?.active });
      return d;
    } catch (e: any) {
      toast.error(e?.message || 'Preset action failed');
      return null;
    } finally { setPresetBusy(false); }
  };
  const savePreset = async () => {
    const id = presetName.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
    if (!id) { toast.error('Preset name is required'); return; }
    const models = Object.fromEntries(Object.entries(presetModels).map(([k, v]) => [k, v.trim()]).filter(([, v]) => v));
    const d = await presetsAction({ action: 'save', preset: { id, name: presetName.trim(), basedOn: presetBasedOn, models } });
    if (d) { setPresetName(''); setPresetModels({}); setPresetOpen(false); toast.success('Preset saved'); }
  };
  const passphraseAction = async (action: 'regenerate' | 'set') => {
    setPassBusy(true);
    try {
      const r = await fetch('/api/olympus/mission/passphrase', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(action === 'set' ? { action, passphrase: missionPassphrase } : { action }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d?.ok) throw new Error(d?.error || 'HTTP ' + r.status);
      setMissionPassphrase(d.passphrase);
      toast.success(action === 'regenerate' ? 'New passphrase generated' : 'Passphrase saved');
    } catch (e: any) { toast.error(e?.message || 'Passphrase action failed'); }
    finally { setPassBusy(false); }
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
          <div className="space-y-5 max-h-[62vh] overflow-y-auto custom-scroll pr-2">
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
                      className={cn('rounded border px-2 py-1.5 text-left transition-colors', selected ? 'border-olympus-gold/80 bg-olympus-gold/10 ring-1 ring-olympus-gold/40' : 'border-olympus-gold/15 hover:border-olympus-gold/40')}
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

              {/* v0.2.5 — intelligent browser / live-preview power: dynamic (on-screen only) or all live. */}
              <div className="mt-3 rounded border border-olympus-gold/15 bg-olympus-bg/40 p-2" data-webview-power-setting>
                <div className="flex items-center gap-1.5 mb-1.5">
                  <Zap size={10} className="text-olympus-gold" />
                  <span className="text-[9px] font-mono uppercase tracking-wide text-olympus-text-dim" data-tip={t('settings.webviewPowerTip', language)}>{t('settings.webviewPower', language)}</span>
                  <span className="ml-auto text-[8px] font-mono text-olympus-gold">{webviewPower === 'all-live' ? t('settings.webviewAllLive', language) : t('settings.webviewDynamic', language)}</span>
                </div>
                <div className="grid grid-cols-2 gap-1.5" role="group" aria-label={t('settings.webviewPower', language)}>
                  {(['dynamic', 'all-live'] as const).map((mode) => {
                    const selected = webviewPower === mode;
                    return (
                      <button
                        key={mode}
                        type="button"
                        data-webview-power-mode={mode}
                        aria-pressed={selected}
                        onClick={() => setWebviewPowerMode(mode)}
                        className={cn(
                          'rounded border px-2 py-1.5 text-[9px] font-mono transition-colors',
                          selected ? 'border-olympus-gold/60 bg-olympus-gold/10 text-olympus-gold ring-1 ring-olympus-gold/30' : 'border-olympus-gold/15 text-olympus-text-dim hover:border-olympus-gold/35 hover:text-olympus-text',
                        )}
                      >
                        {mode === 'all-live' ? t('settings.webviewAllLive', language) : t('settings.webviewDynamic', language)}
                      </button>
                    );
                  })}
                </div>
                <p className="mt-1.5 text-[8px] font-mono leading-relaxed text-olympus-text-dim">{t('settings.webviewPowerTip', language)}</p>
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

            {/* v0.2.1 — routing presets: concise boxes, click to activate (ECO / MODERATE / BURN), locked while a campaign runs. */}
            <section className="rounded-lg border border-olympus-gold/15 bg-olympus-card/30 p-3 space-y-2" data-presets-section>
              <div className="flex items-center gap-2">
                <Zap size={12} className="text-olympus-gold" />
                <h3 className="text-[11px] font-semibold text-olympus-text uppercase tracking-wide">Routing presets</h3>
                <span className={cn('ml-auto rounded px-1.5 py-0.5 text-[8px] font-mono uppercase ring-1', lock.locked ? 'bg-olympus-amber-soft/10 text-olympus-amber-soft ring-olympus-amber-soft/25' : presetsDoc?.activePresetId === 'auto' || !presetsDoc?.activePresetId ? 'bg-olympus-green/10 text-olympus-green ring-olympus-green/20' : 'bg-olympus-gold/10 text-olympus-gold ring-olympus-gold/25')}>
                  {lock.locked ? 'LOCKED · campaign running' : presetsDoc?.activePresetId === 'auto' || !presetsDoc?.activePresetId ? 'AUTO (default)' : ['eco', 'balanced', 'burn'].includes(String(presetsDoc?.activePresetId)) ? String(presetsDoc.activePresetId).toUpperCase() : 'USER PRESET'}
                </span>
              </div>
              <div className="rounded-md border border-olympus-gold/10 bg-olympus-bg/40 px-2.5 py-2 text-[9px] leading-relaxed font-mono text-olympus-text-dim" data-presets-summary data-weekly-week={weekly?.week || ''}>
                Automatic routing picks the best connected lane. Weekly presets{weekly?.week ? ` (${weekly.week})` : ''}: ECO = Sol 6.2 + eligible free endpoints; MODERATE = Astra 6.3 / Sol 6.2 depending on limits; BURN = Astra 6.3. Astra always needs explicit permission with a spend estimate; no PAYG. Changes are only allowed while terminal/execution is paused.
              </div>
              <div className="grid gap-1.5 sm:grid-cols-3">
                {([
                  { id: 'eco' as const, label: 'ECO', desc: weekly?.presets?.eco?.summary || 'Sol 6.2 + best eligible free endpoints when Free is on · no PAYG', model: weekly?.presets?.eco?.primaryModel },
                  { id: 'balanced' as const, label: 'MODERATE', desc: weekly?.presets?.moderate?.summary || 'Astra 6.3 / Sol 6.2 depending on limits · free for minimal tasks · no PAYG', model: weekly?.presets?.moderate?.primaryModel },
                  { id: 'burn' as const, label: 'BURN', desc: weekly?.presets?.burn?.summary || 'Astra 6.3 strongest subscription · explicit session · no PAYG', model: weekly?.presets?.burn?.primaryModel },
                ]).map((mode) => {
                  const selected = presetsDoc?.activePresetId === mode.id;
                  return (
                    <button
                      key={mode.id}
                      type="button"
                      disabled={lock.locked || strategyBusy !== null}
                      onClick={() => void applyMode(mode.id)}
                      data-preset-mode={mode.id}
                      data-selected={selected ? 'true' : 'false'}
                      aria-pressed={selected}
                      data-tip={lock.locked ? lock.reason || 'Execution active — pause it to change presets' : 'Click to activate ' + mode.label}
                      className={cn(
                        'relative rounded-lg border p-2.5 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-60',
                        selected
                          ? 'border-olympus-gold/70 bg-olympus-gold/10 text-olympus-gold ring-1 ring-olympus-gold/35'
                          : 'border-olympus-gold/10 bg-olympus-bg/40 text-olympus-text hover:border-olympus-gold/35 hover:bg-olympus-gold/5',
                      )}
                    >
                      <span className="flex items-center gap-1.5">
                        <span className={cn('text-[10px] font-mono font-semibold uppercase tracking-wide', selected ? 'text-olympus-gold' : 'text-olympus-text')}>{mode.label}</span>
                        {selected && <Check size={11} className="text-olympus-gold" />}
                        <span className="ml-auto flex items-center gap-1 text-[8px] font-mono text-olympus-text-dim">
                          {lock.locked ? <Lock size={9} /> : strategyBusy === mode.id ? <Loader2 size={9} className="animate-spin" /> : null}
                        </span>
                      </span>
                      <span className="mt-1 block text-[8.5px] font-mono leading-snug text-olympus-text-dim">{mode.desc}</span>
                      {mode.model && <span className="mt-0.5 block text-[7.5px] font-mono text-olympus-cyan">{mode.model}</span>}
                    </button>
                  );
                })}
              </div>
              <div className="flex flex-wrap items-center gap-2 rounded-md border border-olympus-gold/10 bg-olympus-bg/40 px-2.5 py-2" data-free-toggle-row>
                <span className="text-[9px] font-mono uppercase tracking-wide text-olympus-text-dim">Free endpoints</span>
                <Switch
                  checked={Boolean(freeStatus?.active)}
                  disabled={lock.locked || freeBusy}
                  onCheckedChange={(v) => void toggleFree(v)}
                  data-free-toggle
                />
                <span className="text-[9px] font-mono text-olympus-text" data-free-state={freeStatus?.active ? 'on' : 'off'}>{freeStatus?.active ? 'ACTIVE' : 'OFF'}</span>
                <span className="text-[8px] font-mono text-olympus-text-dim">
                  {freeStatus?.active
                    ? 'ECO: free first · MODERATE: minimal tasks · BURN: minimal only. Free never plans/judges/reviews; unknown training = YES; no PAYG.'
                    : `Off (${freeStatus?.reason || 'free-toggle-off'}). Enabling grants canary consent; no PAYG.`}
                </span>
              </div>
              <div className="space-y-1">
                <button type="button" disabled={lock.locked} onClick={() => { void applyAutomatic(); }}
                  data-preset-mode="auto"
                  className={cn('w-full flex items-center gap-2 rounded-lg border px-2 py-1.5 text-[9px] font-mono text-left disabled:opacity-50', (presetsDoc?.activePresetId || 'auto') === 'auto' ? 'border-olympus-gold/60 bg-olympus-gold/10 text-olympus-gold ring-1 ring-olympus-gold/30' : 'border-olympus-gold/10 text-olympus-text-dim hover:text-olympus-text')}>
                  <span className={cn('h-1.5 w-1.5 rounded-full', (presetsDoc?.activePresetId || 'auto') === 'auto' ? 'bg-olympus-gold' : 'bg-olympus-text-dim')} /> Automatic (recommended)
                  {(presetsDoc?.activePresetId || 'auto') === 'auto' && <Check size={10} className="ml-auto" />}
                </button>
                {(presetsDoc?.presets || []).map((p: any) => (
                  <div key={p.id} className="flex items-center gap-1">
                    <button type="button" disabled={lock.locked} onClick={() => void presetsAction({ action: 'set-active', id: p.id })}
                      className={cn('flex-1 flex items-center gap-2 rounded-lg border px-2 py-1.5 text-[9px] font-mono text-left disabled:opacity-50', presetsDoc.activePresetId === p.id ? 'border-olympus-gold/60 bg-olympus-gold/10 text-olympus-gold ring-1 ring-olympus-gold/30' : 'border-olympus-gold/10 text-olympus-text-dim hover:text-olympus-text')}>
                      <span className={cn('h-1.5 w-1.5 rounded-full', presetsDoc.activePresetId === p.id ? 'bg-olympus-gold' : 'bg-olympus-text-dim')} /> {p.name} <span className="text-[8px] opacity-70">({p.basedOn})</span>
                      {presetsDoc.activePresetId === p.id && <Check size={10} className="ml-auto" />}
                    </button>
                    <button type="button" disabled={lock.locked} aria-label={'Delete preset ' + p.name} onClick={() => void presetsAction({ action: 'delete', id: p.id })}
                      className="rounded border border-olympus-gold/10 p-1 text-olympus-text-dim hover:text-olympus-red disabled:opacity-40"><Trash2 size={9} /></button>
                  </div>
                ))}
              </div>
              <button type="button" onClick={() => setPresetOpen((v) => !v)} className="flex items-center gap-1 text-[9px] font-mono text-olympus-gold hover:underline">
                <Plus size={9} /> {presetOpen ? 'close user preset form' : 'new user preset (models per god, opt-in)'}
              </button>
              {presetOpen && (
                <div className="rounded border border-olympus-gold/15 bg-olympus-bg/40 p-2 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Input value={presetName} onChange={(e) => setPresetName(e.target.value)} placeholder="Preset name" className="h-7 flex-1 min-w-[120px] bg-olympus-bg border-olympus-gold/20 text-[10px] font-mono" />
                    <select value={presetBasedOn} onChange={(e) => setPresetBasedOn(e.target.value as any)} className="h-7 rounded bg-olympus-bg border border-olympus-gold/20 px-1 text-[9px] font-mono text-olympus-text">
                      {['eco', 'balanced', 'burn', 'custom'].map((m) => <option key={m} value={m}>{m}</option>)}
                    </select>
                  </div>
                  <div className="grid grid-cols-2 gap-1">
                    {['apollo', 'atlas', 'artemis', 'athena', 'dionysus', 'hephaestus', 'hermes', 'persephone', 'prometheus', 'callimachus'].map((god) => (
                      <label key={god} className="flex items-center gap-1 text-[8px] font-mono text-olympus-text-dim">
                        <span className="w-16 truncate">{god}</span>
                        <Input value={presetModels[god] || ''} onChange={(e) => setPresetModels((m) => ({ ...m, [god]: e.target.value }))} placeholder="provider/model (optional)" className="h-6 flex-1 bg-olympus-bg border-olympus-gold/15 text-[8px] font-mono" />
                      </label>
                    ))}
                  </div>
                  <button type="button" disabled={presetBusy} onClick={() => void savePreset()} className="rounded bg-olympus-gold/15 px-2 py-1 text-[9px] font-mono text-olympus-gold ring-1 ring-olympus-gold/30 hover:bg-olympus-gold/25 disabled:opacity-40">Save preset</button>
                </div>
              )}
            </section>

            {/* v0.2.4 — Builds box restored: opens the interactive Strategy Builder (models · free · providers search). */}
            <section className="rounded-lg border border-olympus-gold/15 bg-olympus-card/30 p-3 space-y-2" data-builds-box>
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-semibold text-olympus-text uppercase tracking-wide flex items-center gap-1.5"><Sparkles size={12} className="text-olympus-gold" /> Builds</span>
                <span className="ml-auto rounded bg-olympus-gold/10 px-1.5 py-0.5 text-[8px] font-mono uppercase text-olympus-gold ring-1 ring-olympus-gold/20">models · free · providers</span>
              </div>
              <p className="text-[9px] leading-relaxed font-mono text-olympus-text-dim">
                Open the build box to search every registered model, filter free-only / tool-calling / 32k+ context, and compose a custom per-god build with optional monthly caps.
              </p>
              <button type="button" onClick={() => setBuilderOpen(true)} data-open-builds-box
                className="flex items-center gap-1.5 rounded-lg border border-olympus-gold/35 bg-olympus-gold/10 px-2.5 py-1.5 text-[10px] font-mono text-olympus-gold hover:bg-olympus-gold/20">
                <Sparkles size={11} /> Open build box
              </button>
            </section>

            {/* v0.1.68 — one coherent Brain section: measured brain + health + Compact Brain. */}
            <section className="rounded-lg border border-olympus-purple/20 bg-olympus-card/30 p-3 space-y-3" data-brain-section>
              <div className="flex items-center gap-2">
                <Brain size={12} className="text-olympus-purple" />
                <h3 className="text-[11px] font-semibold text-olympus-text uppercase tracking-wide">Brain</h3>
                <span className="ml-auto text-[8px] font-mono text-olympus-text-dim">memory · retrieval · compaction</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <CompactBrainButton />
                <span className="text-[8.5px] font-mono text-olympus-text-dim">Compact Brain merges duplicates, fixes links and archives noise — with a 5-minute undo window.</span>
              </div>
              <BrainV2Card />
              <BrainHealthCard />
            </section>

            {/* opt-in toggle for real-world
                benchmark recording. When enabled, each finished run is logged
                to ~/OLYMPUS-VAULT/07_Reviews/benchmarks/dispatches.jsonl as
                it goes idle. The Benchmarks panel shows the running totals. */}
            <details className="rounded-lg border border-olympus-gold/15 bg-olympus-card/30 p-3" data-advanced-tools>
              <summary className="cursor-pointer px-0.5 py-0.5 text-[10px] font-mono font-semibold text-olympus-gold">{t('settings.advancedTools', language)}</summary>
<div className="mt-4 space-y-4">
<section className="rounded-lg border border-olympus-gold/10 bg-olympus-bg/25 p-3">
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

            <SystemHealthCard />
            <ResourceGovernorCard />
            </div>
            </details>

            {/* v0.2.11 — Context windows & limits on/off. Display-only: spend
                guards and quota gates stay active even when panels are hidden. */}
            <section className="rounded-lg border border-olympus-gold/15 bg-olympus-card/30 p-3 space-y-2" data-context-limits-settings>
              <div className="flex items-center gap-2">
                <BarChart3 size={12} className="text-olympus-gold" />
                <h3 className="text-[11px] font-semibold text-olympus-text uppercase tracking-wide">
                  {gx.contextTitle}
                </h3>
                <span className="ml-auto text-[8px] font-mono text-olympus-text-dim">
                  {gx.contextOnOff}
                </span>
              </div>
              <p className="text-[9px] leading-relaxed font-mono text-olympus-text-dim">
                {gx.contextIntro}
              </p>
              <div className="space-y-1.5">
                <label className="flex items-center gap-2 rounded border border-olympus-gold/10 bg-olympus-bg/40 px-2 py-1.5 text-[10px] font-mono" data-context-control="indicator">
                  <span className="min-w-0 flex-1">
                    <span className="block text-olympus-text">{gx.contextIndicator}</span>
                    <span className="block text-[8px] text-olympus-text-dim">{gx.contextIndicatorDesc}</span>
                  </span>
                  <Switch checked={contextControls.indicator} onCheckedChange={(v) => updateContextControls({ indicator: v })} aria-label={gx.contextIndicator} />
                </label>
                <label className="flex items-center gap-2 rounded border border-olympus-gold/10 bg-olympus-bg/40 px-2 py-1.5 text-[10px] font-mono" data-context-control="autoHandoff">
                  <span className="min-w-0 flex-1">
                    <span className="block text-olympus-text">{gx.contextAutoHandoff}</span>
                    <span className="block text-[8px] text-olympus-text-dim">{gx.contextAutoHandoffDesc}</span>
                  </span>
                  <Switch checked={contextControls.autoHandoff} onCheckedChange={(v) => updateContextControls({ autoHandoff: v })} aria-label={gx.contextAutoHandoff} />
                </label>
                <label className="flex items-center gap-2 rounded border border-olympus-gold/10 bg-olympus-bg/40 px-2 py-1.5 text-[10px] font-mono" data-context-control="limits">
                  <span className="min-w-0 flex-1">
                    <span className="block text-olympus-text">{gx.contextLimits}</span>
                    <span className="block text-[8px] text-olympus-text-dim">{gx.contextLimitsDesc}</span>
                  </span>
                  <Switch checked={contextControls.limits} onCheckedChange={(v) => updateContextControls({ limits: v })} aria-label={gx.contextLimits} />
                </label>
              </div>
              <p className="text-[8px] font-mono text-olympus-text-dim">
                {gx.contextFootnote}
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
                  <div className="rounded-md border border-olympus-gold/15 bg-olympus-bg/40 p-2 space-y-1.5" data-mission-passphrase>
                    <div className="flex items-center gap-1.5">
                      <Input
                        type="password" value={missionPassphrase} onChange={(e) => setMissionPassphrase(e.target.value)}
                        placeholder={t('ms.passphrasePlaceholder', language)} aria-label={t('ms.passphraseAria', language)}
                        className="h-7 bg-olympus-bg border-olympus-gold/20 text-[10px] font-mono"
                      />
                      <button type="button" aria-label="Copy passphrase" onClick={() => { void navigator.clipboard?.writeText(missionPassphrase); toast.success('Passphrase copied'); }}
                        className="h-7 px-1.5 rounded border border-olympus-gold/20 text-olympus-text-dim hover:text-olympus-gold"><Copy size={10} /></button>
                      <button type="button" aria-label="Save passphrase" disabled={passBusy || missionPassphrase.length < 8} onClick={() => void passphraseAction('set')}
                        className="h-7 px-1.5 rounded border border-olympus-gold/20 text-olympus-gold disabled:opacity-40"><Check size={10} /></button>
                      <button type="button" aria-label="Generate a new passphrase" disabled={passBusy} onClick={() => void passphraseAction('regenerate')}
                        className="h-7 px-1.5 rounded border border-olympus-gold/20 text-olympus-text-dim hover:text-olympus-gold"><Wand2 size={10} /></button>
                    </div>
                    <p className="text-[8px] font-mono text-olympus-text-dim">Saved locally (0600) and reused automatically for capsule encryption. Change it or generate a new one any time; never sent over the network.</p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Button size="sm" disabled={missionPassphrase.length < 8 || missionBusy !== null}
                      onClick={async () => { await missionAction('capsule', { passphrase: missionPassphrase }); }}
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
      <BurnConfirmDialog open={burnOpen} busy={strategyBusy === 'burn'} onCancel={() => setBurnOpen(false)} onConfirm={() => { setBurnOpen(false); void applyMode('burn', true); }} />
      <StrategyBuilder open={builderOpen} onClose={() => setBuilderOpen(false)} onApplied={(strategy) => { setActiveStrategy(strategy); toast.success('Build applied: ' + strategy); try { window.dispatchEvent(new CustomEvent('olympus:strategy-changed', { detail: { strategy } })); } catch { /* non-DOM */ } }} />
    </Dialog>
  );
}
