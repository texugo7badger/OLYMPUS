/**
 * global-console.tsx — v0.2.2: Apollo Global — the single global lane.
 *
 * Pinned in the status bar (always visible, not removable). Global is not a
 * per-project toggle: Apollo Global receives the intent, opens the target
 * project(s), queues one prompt per project and orchestrates the workspace.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Workflow, Loader2, Send, Trash2, X, Check, FolderOpen, Mic, Volume2, VolumeX, Flame, Shield, Zap, Boxes } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { useOlympus } from '@/lib/olympus-store';
import { setUnattendedEnabled, unattendedEnabled, UNATTENDED_EVENT } from '@/lib/autonomy';
import { notifyStrategyLive, subscribeStrategyLive } from '@/lib/strategy-live';
import { Switch } from '@/components/ui/switch';
import AnimatedMark from './animated-mark';
import BurnConfirmDialog from './burn-confirm-dialog';
import ModelPulse from './model-pulse';
import GlobalParthenon from './global-parthenon';
import ModelBuildDialog from './model-build-dialog';
import OlympusDevPanel from './olympus-dev-panel';
import { useLanguage } from '@/lib/i18n';
import { globalV0211Strings } from '@/lib/i18n-global-v0211';
import { speakAs, setVoiceEnabled, unlockVoice, voiceEnabled } from '@/lib/voice';

type GlobalMode = 'eco' | 'moderate' | 'burn';
const MODE_OPTIONS: Array<{ id: GlobalMode; label: string; icon: typeof Zap }> = [
  { id: 'eco', label: 'ECO', icon: Zap },
  { id: 'moderate', label: 'MODERATE', icon: Shield },
  { id: 'burn', label: 'BURN', icon: Flame },
];

interface GlobalProject { slug: string; name: string; path?: string; stacks?: string[]; brief?: { status?: string; completed?: number; total?: number; parked?: string | null } | null }
interface GlobalMessage { role: 'user' | 'apollo'; text: string; ts?: string; targets?: string[]; queued?: string[]; status?: string; id?: string; legacy?: boolean }

function quotaBlockHint(text: string): string | null {
  if (!/quota-exhausted|Model routing parked/i.test(text)) return null;
  if (/usage-window-monthly-exhausted|monthly quota exhausted/i.test(text)) {
    return 'OpenCode Go monthly quota exhausted. Auto-routing tries ChatGPT, Free/DeepSeek and owner-approved Workers PAYG; BURN is never automatic.';
  }
  return 'Turn blocked by the quota gate. Auto-routing tried the verified alternatives and owner-approved fallbacks.';
}

export function GlobalPinnedButton() {
  const surface = useOlympus((s) => s.surface);
  const setSurface = useOlympus((s) => s.setSurface);
  const open = surface === 'global';
  const setOpen = (v: boolean) => setSurface(v ? 'global' : 'apollo');
  const [unattended, setUnattended] = useState(false);
  useEffect(() => {
    const sync = () => setUnattended(unattendedEnabled());
    sync();
    window.addEventListener(UNATTENDED_EVENT, sync);
    return () => window.removeEventListener(UNATTENDED_EVENT, sync);
  }, []);
  return (
    <button
      type="button"
      data-global-pinned
      data-global-open={open ? 'true' : 'false'}
      data-unattended={unattended ? 'true' : 'false'}
      onClick={() => setOpen(!open)}
      aria-pressed={open}
      aria-label="Apollo Global — orchestrate across projects"
      data-tip="Apollo Global — pinned global lane: opens projects and orchestrates across them"
      className={cn(
        'flex h-5 shrink-0 items-center gap-1 rounded-md border px-1.5 text-[9px] font-mono transition-colors',
        open
          ? 'border-olympus-gold/60 bg-olympus-gold/15 text-olympus-gold'
          : 'border-olympus-gold/25 text-olympus-gold/85 hover:border-olympus-gold/50 hover:bg-olympus-gold/10',
      )}
    >
      <Workflow size={11} />
      <span>Global</span>
      {unattended && <span className="h-1.5 w-1.5 rounded-full bg-olympus-purple animate-pulse" aria-hidden />}
    </button>
  );
}

export default function GlobalConsole({ embedded = false }: { embedded?: boolean } = {}) {
  const surface = useOlympus((s) => s.surface);
  const setSurface = useOlympus((s) => s.setSurface);
  const open = embedded || surface === 'global';
  const language = useLanguage();
  const pt = language === 'pt-BR';
  const gt = globalV0211Strings(language);
  const setOpen = useCallback((v: boolean) => { if (!embedded) setSurface(v ? 'global' : 'apollo'); }, [embedded, setSurface]);
  const setActiveProjectBySlug = useOlympus((s) => s.setActiveProjectBySlug);
  const [projects, setProjects] = useState<GlobalProject[]>([]);
  const [activeSlug, setActiveSlug] = useState<string | null>(null);
  const [messages, setMessages] = useState<GlobalMessage[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [unattended, setUnattended] = useState(false);
  const [voiceOn, setVoiceOn] = useState(false);
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [mode, setMode] = useState<GlobalMode>('eco');
  const [modeGate, setModeGate] = useState<{ allowed: boolean; reason?: string | null } | null>(null);
  const [buildOpen, setBuildOpen] = useState(false);
  const [modeBusy, setModeBusy] = useState<GlobalMode | null>(null);
  const [burnOpen, setBurnOpen] = useState(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const lastSpokenRef = useRef('');
  const listRef = useRef<HTMLDivElement | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  const request = useRef(0);
  const running = messages.some(m => m.status === 'queued' || m.status === 'running');
  const liveProjects = projects.filter(p => p.brief?.status === 'running');
  const queuedTurns = messages.filter(m => m.status === 'queued').length;

  const load = useCallback(async () => {
    const current = ++request.current;
    setLoading(true);
    try {
      const r = await fetch('/api/olympus/global/state', { cache: 'no-store', signal: AbortSignal.timeout(8000) });
      const d = await r.json().catch(() => null);
      if (current !== request.current) return;
      if (d?.ok) {
        setProjects(Array.isArray(d.projects) ? d.projects : []);
        setActiveSlug(d.activeSlug ?? null);
        setMessages(Array.isArray(d.messages) ? d.messages : []);
      }
    } catch { /* offline */ }
    finally { if (current === request.current) setLoading(false); }
  }, []);

  const loadMode = useCallback(async () => {
    try {
      const r = await fetch('/api/olympus/strategy', { cache: 'no-store', signal: AbortSignal.timeout(8000) });
      const d = await r.json().catch(() => null);
      if (d?.ok) {
        const next: GlobalMode = d.mode === 'burn' ? 'burn' : d.mode === 'moderate' || d.mode === 'balanced' ? 'moderate' : 'eco';
        setMode(next);
        setModeGate(d.gate ? { allowed: Boolean(d.gate.allowed), reason: d.gate.reason ?? null } : null);
      }
    } catch { /* keep the current mode */ }
  }, []);

  const applyMode = useCallback(async (target: GlobalMode, burnConfirmed = false) => {
    if (target === 'burn' && !burnConfirmed) { setBurnOpen(true); return; }
    if (modeGate && !modeGate.allowed) {
      toast.error(modeGate.reason || 'Execution is active — pause it to change ECO/MODERATE/BURN');
      return;
    }
    setModeBusy(target);
    try {
      const r = await fetch('/api/olympus/strategy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: target, ...(target === 'burn' ? { burnConfirm: true } : {}) }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d?.ok) throw new Error(d?.error || `HTTP ${r.status}`);
      const presetId = target === 'moderate' ? 'balanced' : target;
      await fetch('/api/olympus/presets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'set-active', id: presetId }),
      }).catch(() => null);
      setMode(target);
      notifyStrategyLive({ strategy: d.strategy, revision: d.revision });
      toast.success(`${pt ? 'Modo de roteamento' : 'Routing mode'}: ${target === 'moderate' ? 'MODERATE' : target.toUpperCase()}`);
      void loadMode();
    } catch (e: any) {
      toast.error(e?.message || 'Could not change routing mode');
    } finally { setModeBusy(null); }
  }, [modeGate, loadMode, pt]);

  useEffect(() => {
    setVoiceOn(voiceEnabled());
  }, []);

  useEffect(() => {
    if (!open) return;
    void loadMode();
    const iv = setInterval(() => { if (!document.hidden) void loadMode(); }, 15_000);
    const unsubscribe = subscribeStrategyLive(() => { void loadMode(); });
    return () => { clearInterval(iv); unsubscribe(); };
  }, [open, loadMode]);

  // v0.2.10 — Apollo Global speaks new answers/blockers; the transcript stays
  // the source of truth and speech is best-effort.
  useEffect(() => {
    if (!open || !voiceOn) return;
    const last = [...messages].reverse().find(m => m.role === 'apollo' && m.status && ['answered', 'attention', 'blocked'].includes(m.status));
    if (!last?.text) return;
    const key = `${last.id || last.ts}:${last.status}:${last.text.slice(0, 80)}`;
    if (key === lastSpokenRef.current) return;
    lastSpokenRef.current = key;
    const spoken = last.text.replace(/^[a-z0-9][a-z0-9-]{0,63} · /i, '');
    void speakAs(spoken, 'apollo', language);
  }, [open, voiceOn, messages, language]);

  useEffect(() => {
    if (!open) return;
    setUnattended(unattendedEnabled());
    void load();
    const sync = () => setUnattended(unattendedEnabled());
    window.addEventListener(UNATTENDED_EVENT, sync);
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener(UNATTENDED_EVENT, sync); window.removeEventListener('keydown', onKey); };
  }, [open, load, setOpen]);

  useEffect(() => {
    if (!open || loading || busy) return;
    const visible = () => { if (!document.hidden) void load(); };
    const timer = setTimeout(visible, running ? 1600 : 15000);
    document.addEventListener('visibilitychange', visible);
    return () => { clearTimeout(timer); document.removeEventListener('visibilitychange', visible); };
  }, [open, loading, busy, running, load, messages]);

  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [messages.length, open]);

  const toggleProject = (slug: string) => {
    setSelected((prev) => prev.includes(slug) ? prev.filter((s) => s !== slug) : [...prev, slug]);
  };

  const openProject = async (slug: string) => {
    try {
      const r = await fetch('/api/olympus/global/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'open-project', slug }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d?.ok) throw new Error(d?.error || `HTTP ${r.status}`);
      await setActiveProjectBySlug(slug);
      setActiveSlug(slug);
      toast.success(`Opened ${slug}`);
    } catch (e: any) { toast.error(e?.message || 'Could not open project'); }
  };

  const send = async (override?: string) => {
    const prompt = (override ?? text).trim();
    if (!prompt || busy) return;
    if (selected.length > 1 && !window.confirm(`${pt ? 'Enviar o texto completo a' : 'Send the full text to'} ${selected.join(', ')}?`)) return;
    setBusy(true);
    try {
      const r = await fetch('/api/olympus/global/chat', {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-olympus-language': language },
        signal: AbortSignal.timeout(15000),
        body: JSON.stringify({ action: 'prompt', text: prompt, projects: selected, unattended }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d?.ok) throw new Error(d?.error || `HTTP ${r.status}`);
      setText(prev => prev.trim() === prompt ? '' : prev);
      setMessages(Array.isArray(d.messages) ? d.messages : []);
      if (d.opened) {
        setActiveSlug(d.opened);
        await setActiveProjectBySlug(d.opened);
      }
      if (Array.isArray(d.queued) && d.queued.length > 0) toast.success(`Apollo Global queued ${d.queued.length} project(s)`);
      void load();
    } catch (e: any) { toast.error(e?.message || 'Apollo Global could not route the prompt'); }
    finally { setBusy(false); }
  };

  const toggleMic = async () => {
    unlockVoice();
    if (recording) {
      try { recorderRef.current?.stop(); } catch { /* already stopped */ }
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' : '';
      const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      recorderRef.current = rec;
      chunksRef.current = [];
      rec.ondataavailable = (e) => { if (e.data.size) chunksRef.current.push(e.data); };
      rec.onstop = async () => {
        setRecording(false);
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: rec.mimeType || 'audio/webm' });
        if (!blob.size) return;
        setTranscribing(true);
        try {
          const fd = new FormData();
          fd.append('audio', blob, 'mic.webm');
          fd.append('language', language);
          const r = await fetch('/api/olympus/voice/listen', { method: 'POST', body: fd });
          const d = await r.json().catch(() => ({}));
          if (d?.ok && d.text) {
            if (voiceOn) void send(String(d.text));
            else setText(String(d.text));
          } else toast.error(d?.error || gt.noSpeech);
        } catch { toast.error(gt.micUnavailable); }
        finally { setTranscribing(false); }
      };
      rec.start();
      setRecording(true);
    } catch { toast.error(gt.micDenied); }
  };

  const cancel = async (id: string) => {
    try {
      const r = await fetch('/api/olympus/global/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'cancel', id }) });
      if (!r.ok) toast.error((await r.json()).error);
    } catch { toast.error('Could not cancel'); }
    void load();
  };

  const clear = async () => {
    try {
      const r = await fetch('/api/olympus/global/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'clear' }) });
      if (!r.ok) { toast.error((await r.json()).error); return; }
      ++request.current;
      setLoading(false);
      setMessages([]);
    } catch { /* ignore */ }
  };

  const renderMessage = (m: GlobalMessage, i: number) => (
    <div key={`${m.id || m.ts || 'm'}-${i}`} className={cn('flex', m.role === 'user' ? 'justify-end' : 'justify-start')}>
      <div className={cn('max-w-[82%] rounded-lg border px-2.5 py-1.5 text-[10px] font-mono leading-relaxed whitespace-pre-wrap', m.role === 'user' ? 'border-olympus-gold/20 bg-olympus-gold/10 text-olympus-text' : 'border-olympus-cyan/15 bg-olympus-cyan/5 text-olympus-text')}>
        <div className="mb-0.5 flex items-center gap-1.5 text-[8px] text-olympus-text-dim">
          {m.role === 'apollo' && <Workflow size={9} className="text-olympus-gold" aria-hidden />}
          {m.role === 'apollo' && !m.status && <span>Apollo</span>}
          {m.role === 'user' && <span>{gt.youLabel}</span>}
          {m.status && <span className={cn('font-semibold', m.status === 'blocked' || m.status === 'attention' ? 'text-olympus-gold' : 'text-olympus-cyan')} data-turn-status={m.status}>{m.status}</span>}
        </div>
        {m.status === 'blocked' && quotaBlockHint(m.text) && (
          <div className="mb-1 text-[9px] text-olympus-gold" data-quota-hint>{quotaBlockHint(m.text)}</div>
        )}
        {m.status === 'queued' && m.id && <button type="button" className="mb-1 text-olympus-gold" onClick={() => void cancel(m.id!)}>{pt ? 'Cancelar' : 'Cancel'}</button>}
        <div className="[overflow-wrap:anywhere]">
          {m.role === 'user' && m.text.length > 1800 ? <details><summary>{m.text.slice(0, 150)}… ({m.text.length})</summary>{m.text}</details> : m.text}
        </div>
        {m.role === 'user' && <button type="button" className="mt-1.5 text-olympus-gold disabled:opacity-40" disabled={busy || !!text} onClick={() => { setSelected([]); setText(m.text); }}>{pt ? 'Reutilizar como rascunho' : 'Reuse as draft'}</button>}
        {m.role === 'apollo' && !m.status && !m.id && (
          <div className="mt-1 text-[8px] text-olympus-text-dim" data-turn-legacy>history · old queue removed</div>
        )}
        {Array.isArray(m.queued) && m.queued.length > 0 && m.status && (
          <div className="mt-1 flex flex-wrap gap-1">
            {m.queued.map((s) => <span key={s} className="rounded bg-olympus-gold/10 px-1.5 py-0.5 text-[8px] text-olympus-gold">queued · {s}</span>)}
          </div>
        )}
      </div>
    </div>
  );

  if (!open) return null;
  const body = (
    <>
        <header className="flex shrink-0 flex-wrap items-center gap-2 border-b border-olympus-gold/15 bg-olympus-card/30 px-3 py-2" data-tip="One global lane · opens projects and orchestrates across them">
          <div className="flex items-center gap-2">
            <AnimatedMark size={20} />
            <div className="flex items-center gap-1.5 text-[11px] font-mono font-semibold text-olympus-gold"><Workflow size={12} /> Apollo Global</div>
          </div>
          <div
            className="flex items-center gap-0.5 rounded-lg border border-olympus-gold/15 bg-olympus-bg/60 p-0.5"
            data-global-mode
            data-global-mode-current={mode}
            data-tip={modeGate && !modeGate.allowed ? modeGate.reason ?? undefined : undefined}
          >
            {MODE_OPTIONS.map(({ id, label, icon: Icon }) => {
              const active = mode === id;
              const busy = modeBusy === id;
              const locked = Boolean(modeGate && !modeGate.allowed);
              return (
                <button
                  key={id}
                  type="button"
                  data-global-mode-option={id}
                  aria-pressed={active}
                  disabled={modeBusy !== null || locked}
                  onClick={() => { if (id === 'burn') setBurnOpen(true); else void applyMode(id); }}
                  data-tip={locked ? (modeGate?.reason ?? 'Execution active') : label}
                  className={cn(
                    'flex h-6 items-center gap-1 rounded-md px-1.5 text-[8px] font-mono transition-colors disabled:cursor-not-allowed disabled:opacity-50',
                    active ? 'bg-olympus-gold/15 text-olympus-gold ring-1 ring-olympus-gold/30' : 'text-olympus-text-dim hover:text-olympus-text',
                  )}
                >
                  {busy ? <Loader2 size={9} className="animate-spin" /> : <Icon size={9} />}
                  {label}
                </button>
              );
            })}
          </div>
          <div className="ml-auto flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setBuildOpen(true)}
              data-model-build-button
              data-tip={pt ? 'Ver build de modelos desta sessão' : 'Open this session model build'}
              aria-label={pt ? 'Ver build de modelos' : 'Open model build'}
              className="flex h-6 items-center gap-1 rounded-md border border-olympus-gold/25 px-1.5 text-[8px] font-mono text-olympus-gold transition-colors hover:bg-olympus-gold/10"
            >
              <Boxes size={10} /> build
            </button>
            <button
              type="button"
              onClick={() => { const next = !voiceOn; setVoiceOn(next); setVoiceEnabled(next); unlockVoice(); }}
              aria-pressed={voiceOn}
              aria-label={voiceOn ? 'Apollo Global voice on' : 'Apollo Global voice off'}
              data-global-voice
              data-tip={voiceOn ? 'Apollo Global voice on' : 'Apollo Global voice off'}
              className={cn('flex h-6 items-center gap-1 rounded-md border px-1.5 text-[8px] font-mono transition-colors', voiceOn ? 'border-olympus-cyan/40 bg-olympus-cyan/10 text-olympus-cyan' : 'border-olympus-gold/20 text-olympus-text-dim hover:text-olympus-gold')}
            >
              {voiceOn ? <Volume2 size={10} /> : <VolumeX size={10} />}
              {pt ? 'voz' : 'voice'}
            </button>
            <label className="flex h-6 items-center gap-1.5 rounded-md border border-olympus-purple/25 bg-olympus-purple/5 px-1.5 text-[8px] font-mono text-olympus-purple" data-tip="Global unattended: applies across all projects (no per-project global)">
              unattended
              <Switch checked={unattended} onCheckedChange={(v) => { setUnattended(v); setUnattendedEnabled(v); }} aria-label="Global unattended" />
            </label>
            <button type="button" onClick={clear} aria-label="Clear global conversation" data-tip="Clear global conversation" className="rounded p-1 text-olympus-text-dim hover:text-olympus-red"><Trash2 size={12} /></button>
            {!embedded && <button type="button" onClick={() => setOpen(false)} aria-label="Close Apollo Global" className="rounded p-1 text-olympus-text-dim hover:text-olympus-gold"><X size={14} /></button>}
          </div>
        </header>

        <div className="flex min-h-0 flex-1 overflow-hidden" data-global-layout>
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
            <ModelPulse project={activeSlug} />

            <OlympusDevPanel active={open} />

        <div className="shrink-0 border-b border-olympus-gold/10 px-3 py-1.5">
          <div className="flex flex-wrap items-center gap-1.5 text-[8px] font-mono text-olympus-text-dim" data-global-execution>
            <span>Projects · {projects.length}</span>
            {liveProjects.length > 0 && (
              <span className="rounded bg-olympus-cyan/10 px-1.5 py-0.5 text-olympus-cyan ring-1 ring-olympus-cyan/25">
                {liveProjects.length} running · {liveProjects.map((p) => p.slug).join(', ')}
              </span>
            )}
            {queuedTurns > 0 && <span className="text-olympus-gold">{queuedTurns} {pt ? 'na fila' : 'queued'}</span>}
            {selected.length > 1 && <span className="truncate text-olympus-gold">{selected.map((s, i) => `${i + 1}. ${s}`).join(' → ')}</span>}
            {selected.length > 0 && (
              <button type="button" onClick={() => setSelected([])} className="text-olympus-gold hover:underline">
                {pt ? 'limpar' : 'clear'} ({selected.length})
              </button>
            )}
            <button type="button" onClick={() => void load()} className="ml-auto rounded px-1 py-0.5 hover:text-olympus-gold" aria-label="Refresh projects">refresh</button>
          </div>
          {loading && projects.length === 0 && <div className="mt-1 text-[9px] font-mono text-olympus-text-dim">reading projects…</div>}
          {!loading && projects.length === 0 && <div className="mt-1 text-[9px] font-mono text-olympus-text-dim">No projects yet — create or import a project, then ask Apollo Global to orchestrate.</div>}
          <div className="mt-1 flex flex-wrap gap-1" data-global-projects>
            {projects.map((p) => {
              const on = selected.includes(p.slug);
              const isActive = p.slug === activeSlug;
              const order = selected.indexOf(p.slug);
              const status = p.brief?.status;
              const dot = status === 'running' ? 'bg-olympus-cyan' : status === 'parked' ? 'bg-olympus-gold' : status === 'done' ? 'bg-olympus-green' : 'bg-olympus-text-dim/40';
              return (
                <div key={p.slug} className={cn('flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[8px] font-mono transition-colors', on ? 'border-olympus-gold/60 bg-olympus-gold/10 text-olympus-gold' : isActive ? 'border-olympus-cyan/40 bg-olympus-cyan/5 text-olympus-cyan' : 'border-olympus-gold/15 text-olympus-text-dim')}>
                  <button type="button" onClick={() => toggleProject(p.slug)} data-global-project={p.slug} aria-pressed={on} className="flex items-center gap-1.5">
                    <span className={cn('flex h-3 w-3 items-center justify-center rounded border', on ? 'border-olympus-gold bg-olympus-gold/20' : 'border-olympus-gold/25')}>{on && <Check size={8} />}</span>
                    {on && selected.length > 1 && <span className="text-[7px] opacity-80">{order + 1}</span>}
                    <span className={cn('h-1.5 w-1.5 rounded-full', dot)} data-tip={status || 'idle'} aria-hidden />
                    <span className="max-w-[110px] truncate">{p.name || p.slug}</span>
                    {p.brief && p.brief.total ? <span className="text-[7px] opacity-60">{p.brief.completed}/{p.brief.total}</span> : null}
                  </button>
                  <button type="button" onClick={() => void openProject(p.slug)} aria-label={`Open ${p.slug}`} data-tip={isActive ? 'Active project' : `Open ${p.slug} as the active project`} className="rounded p-0.5 hover:text-olympus-gold"><FolderOpen size={10} /></button>
                </div>
              );
            })}
          </div>
        </div>

        <div ref={listRef} className="min-h-0 flex-1 space-y-1.5 overflow-y-auto px-3 py-2 custom-scroll">
          {messages.length === 0 && (
            <div className="mx-auto max-w-md py-6 text-center text-[10px] font-mono leading-relaxed text-olympus-text-dim">
              Send one intent. Apollo Global decides which project(s) to open, queues the work across them and reports back here.
              Try: “fix the failing tests in <span className="text-olympus-gold">project-a</span> and update docs in <span className="text-olympus-gold">project-b</span>”.
            </div>
          )}
          {messages.length > 3 && (
            <details className="rounded-lg border border-olympus-gold/10 bg-olympus-bg/40 px-2.5 py-1.5 text-[9px] font-mono text-olympus-text-dim">
              <summary className="cursor-pointer select-none hover:text-olympus-gold">
                {`${gt.historyLabel} · ${messages.length - 3}`}
              </summary>
              <div className="mt-1.5 space-y-1.5">{messages.slice(0, -3).map(renderMessage)}</div>
            </details>
          )}
          {messages.slice(-3).map((m, i) => renderMessage(m, i))}
        </div>

        <footer className="shrink-0 border-t border-olympus-gold/15 bg-olympus-card/30 px-3 py-2">
          <div className="flex items-end gap-1.5">
            <textarea
              ref={composerRef}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void send(); } }}
              rows={1}
              placeholder="Tell Apollo Global what to orchestrate across projects…"
              aria-label="Message Apollo Global"
              className="min-h-[38px] flex-1 resize-none rounded-lg border border-olympus-gold/20 bg-olympus-bg px-2.5 py-1.5 text-[10px] font-mono text-olympus-text outline-none placeholder:text-olympus-text-dim focus:border-olympus-gold/50"
            />
            <button type="button" onClick={() => void toggleMic()} disabled={transcribing} aria-label={recording ? gt.stopRecording : gt.speakGlobal} data-tip={recording ? gt.stopTip : gt.voiceTip} data-global-mic
              className={cn('flex h-9 w-9 items-center justify-center rounded-lg ring-1 transition-colors', recording ? 'bg-olympus-red/15 text-olympus-red ring-olympus-red/40' : 'bg-olympus-cyan/10 text-olympus-cyan ring-olympus-cyan/25 hover:bg-olympus-cyan/20 disabled:opacity-40')}>
              {transcribing ? <Loader2 size={13} className="animate-spin" /> : <Mic size={13} />}
            </button>
            <button type="button" onClick={() => void send()} disabled={busy || !text.trim()} data-global-send
              className="flex h-9 items-center gap-1.5 rounded-lg bg-olympus-gold/15 px-2.5 text-[9px] font-mono text-olympus-gold ring-1 ring-olympus-gold/35 hover:bg-olympus-gold/25 disabled:opacity-40">
              {busy ? <Loader2 size={12} className="animate-spin" /> : <Send size={12} />} send
            </button>
          </div>
          <p className="mt-1 truncate text-[9px] font-mono text-olympus-text-dim">{selected.join(', ') || activeSlug || '—'}</p>
        </footer>
          </div>
          <GlobalParthenon
            rail
            projects={projects}
            activeSlug={activeSlug}
            selected={selected}
            queuedTurns={queuedTurns}
            active={open}
            onChat={() => { composerRef.current?.focus(); composerRef.current?.scrollIntoView({ block: 'nearest' }); }}
            onOpenProject={(slug) => void openProject(slug)}
            onChanged={() => void load()}
          />
        </div>
        <BurnConfirmDialog
          open={burnOpen}
          busy={modeBusy === 'burn'}
          onCancel={() => setBurnOpen(false)}
          onConfirm={() => { setBurnOpen(false); void applyMode('burn', true); }}
        />
        <ModelBuildDialog open={buildOpen} onClose={() => setBuildOpen(false)} project={activeSlug} onChanged={() => void loadMode()} />
    </>
  );
  if (embedded) {
    return (
      <div className="flex h-full min-h-0 w-full flex-col overflow-hidden bg-olympus-bg text-olympus-text" data-global-console data-global-fullscreen>
        {body}
      </div>
    );
  }
  return (
    <div className="fixed inset-0 z-[440] flex items-center justify-center bg-black/65 p-3" role="dialog" aria-modal="true" aria-label="Apollo Global" data-global-console onMouseDown={() => setOpen(false)}>
      <div className="flex h-[min(86vh,760px)] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-olympus-gold/30 bg-olympus-panel text-olympus-text shadow-2xl" onMouseDown={(e) => e.stopPropagation()}>
        {body}
      </div>
    </div>
  );
}
