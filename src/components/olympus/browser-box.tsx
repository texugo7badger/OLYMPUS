/**
 * BrowserBox — v0.1.54: embedded OLYMPUS browser box. Electron renders a
 * sandboxed <webview> through the main process (external sites allowed),
 * with AdBlock/tracker blocking applied in electron/main.ts. Browser/dev
 * falls back to an iframe where the site allows framing. Theme tokens only.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
'use client';

import { createElement, useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, ExternalLink, Globe2, Lock, RefreshCw, Search, ShieldCheck } from 'lucide-react';
import { cn } from '@/lib/utils';

export const BROWSER_PRESETS: Array<{ id: string; label: string; url: string; note: string }> = [
  { id: 'mission', label: 'Mission', url: 'https://olympus.7badger.com/mission/', note: 'Guia vivo público — sem login, sem tracking, dados anônimos e criptografia máxima' },
  { id: 'duck-ai', label: 'DuckDuckGo AI', url: 'https://duck.ai/', note: 'Pesquisa com IA, sem perfilamento' },
  { id: 'duck', label: 'DuckDuckGo', url: 'https://duckduckgo.com/', note: 'Busca privada' },
  { id: 'github', label: 'GitHub', url: 'https://github.com/', note: 'Código, PRs e releases' },
  { id: 'opencode', label: 'OpenCode', url: 'https://opencode.ai/', note: 'Docs e console do OpenCode' },
  { id: 'chatgpt', label: 'ChatGPT', url: 'https://chatgpt.com/', note: 'Sua assinatura GPT' },
  { id: 'references', label: 'Referências UI', url: 'https://ui.aceternity.com/', note: 'Inspiração de interfaces' },
];

export const TRACKER_POLICY = [
  'doubleclick.net', 'googletagmanager.com', 'google-analytics.com', 'googlesyndication.com',
  'connect.facebook.net', 'facebook.net/*/fbevents', 'hotjar.com', 'segment.io', 'mixpanel.com',
  'amplitude.com', 'scorecardresearch.com', 'taboola.com', 'outbrain.com', 'criteo.com',
  'adsystem.com', 'fingerprintjs',
];

function normalizeUrl(raw: string): string {
  const value = raw.trim();
  if (!value) return '';
  if (/^https?:\/\//i.test(value)) {
    try { return new URL(value).toString(); } catch { return ''; }
  }
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+([/?#].*)?$/i.test(value)) return `https://${value}`;
  return `https://duckduckgo.com/?q=${encodeURIComponent(value)}&ia=chat`;
}
function hostOf(url: string): string {
  try { return new URL(url).host; } catch { return url; }
}

export default function BrowserBox({ compact = false, initialUrl = 'https://duck.ai/' }: { compact?: boolean; initialUrl?: string }) {
  const [url, setUrl] = useState(initialUrl);
  const [input, setInput] = useState(initialUrl);
  const [electron, setElectron] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [blockedHint, setBlockedHint] = useState(false);
  const [showPolicy, setShowPolicy] = useState(false);
  const historyRef = useRef<string[]>([initialUrl]);
  const historyIndexRef = useRef(0);

  useEffect(() => {
    setElectron(Boolean((window as any).olympus?.isElectron?.()));
  }, []);

  const pushUrl = useCallback((next: string, push = true) => {
    setUrl(next);
    setInput(next);
    if (push) {
      const hist = historyRef.current.slice(0, historyIndexRef.current + 1);
      hist.push(next);
      historyRef.current = hist.slice(-80);
      historyIndexRef.current = historyRef.current.length - 1;
    }
  }, []);

  const go = useCallback((raw: string, push = true) => {
    const next = normalizeUrl(raw);
    if (!next) return;
    const host = hostOf(next);
    setBlockedHint(TRACKER_POLICY.some((p) => host.includes(p.replace('/*/fbevents', ''))));
    pushUrl(next, push);
  }, [pushUrl]);

  const back = () => {
    if (historyIndexRef.current <= 0) return;
    historyIndexRef.current -= 1;
    const prev = historyRef.current[historyIndexRef.current];
    setUrl(prev); setInput(prev);
  };
  const forward = () => {
    if (historyIndexRef.current >= historyRef.current.length - 1) return;
    historyIndexRef.current += 1;
    const next = historyRef.current[historyIndexRef.current];
    setUrl(next); setInput(next);
  };
  const refresh = () => {
    if (electron) {
      try {
        const view = document.getElementById('olympus-browser-webview') as any;
        if (typeof view?.reload === 'function') { view.reload(); return; }
      } catch { /* remount fallback */ }
    }
    setReloadKey((k) => k + 1);
  };

  return (
    <div className={cn('flex min-h-0 w-full flex-col overflow-hidden rounded-xl border border-olympus-gold/15 bg-olympus-panel/40', compact ? 'h-[420px]' : 'h-full')} data-browser-box>
      <div className="flex shrink-0 flex-wrap items-center gap-1.5 border-b border-olympus-gold/10 bg-olympus-panel px-2 py-1.5">
        <div className="flex items-center gap-0.5">
          <button type="button" onClick={back} aria-label="Voltar" className="rounded p-1 text-olympus-text-dim hover:bg-olympus-gold/10 hover:text-olympus-gold"><ArrowLeft size={12} /></button>
          <button type="button" onClick={forward} aria-label="Avançar" className="rounded p-1 text-olympus-text-dim hover:bg-olympus-gold/10 hover:text-olympus-gold"><ArrowRight size={12} /></button>
          <button type="button" onClick={refresh} aria-label="Recarregar" className="rounded p-1 text-olympus-text-dim hover:bg-olympus-gold/10 hover:text-olympus-gold"><RefreshCw size={12} /></button>
        </div>
        <form onSubmit={(e) => { e.preventDefault(); go(input); }} className="flex min-w-[220px] flex-1 items-center gap-1.5 rounded-md border border-olympus-gold/20 bg-olympus-bg px-2 py-1">
          <Lock
            size={10}
            className={cn('shrink-0', url.startsWith('https://') ? 'text-olympus-green' : 'text-olympus-amber-soft')}
            aria-label={url.startsWith('https://') ? 'Conexão HTTPS' : 'Conexão sem criptografia HTTPS'}
          />
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            aria-label="Endereço ou busca"
            placeholder="https://… ou busque com DuckDuckGo AI"
            className="min-w-0 flex-1 bg-transparent text-[10px] font-mono text-olympus-text outline-none placeholder:text-olympus-text-dim"
            spellCheck={false}
          />
          <button type="submit" aria-label="Ir" className="rounded p-0.5 text-olympus-text-dim hover:text-olympus-gold"><Search size={11} /></button>
        </form>
        <button
          type="button"
          onClick={() => setShowPolicy((v) => !v)}
          className="flex items-center gap-1 rounded-md border border-olympus-green/25 bg-olympus-green/10 px-1.5 py-1 text-[8.5px] font-mono text-olympus-green hover:bg-olympus-green/20"
          title={electron ? 'Bloqueio de trackers conhecidos ativo no Electron' : 'Os controles do Electron não estão disponíveis neste modo'}
        >
          <ShieldCheck size={10} /> {electron ? 'AdBlock ON' : 'Embed mode'}
        </button>
        <a href={url} target="_blank" rel="noopener noreferrer" className="rounded p-1 text-olympus-text-dim hover:text-olympus-gold" aria-label="Abrir no navegador externo">
          <ExternalLink size={11} />
        </a>
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-1 border-b border-olympus-gold/10 px-2 py-1">
        {BROWSER_PRESETS.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => go(p.url)}
            title={p.note}
            className={cn('rounded px-1.5 py-0.5 text-[8.5px] font-mono transition-colors', hostOf(url) === hostOf(p.url) ? 'bg-olympus-gold/15 text-olympus-gold' : 'text-olympus-text-dim hover:bg-olympus-gold/5 hover:text-olympus-gold')}
          >
            {p.label}
          </button>
        ))}
        <span className="ml-auto flex items-center gap-1 text-[8px] font-mono text-olympus-text-dim">
          <Globe2 size={9} /> {hostOf(url) || 'novo separador'}
          {blockedHint && <span className="text-olympus-amber-soft">· domínio sensível a trackers</span>}
        </span>
      </div>
      {showPolicy && (
        <div className="shrink-0 border-b border-olympus-gold/10 bg-olympus-bg/60 px-2 py-1.5 text-[8px] font-mono leading-relaxed text-olympus-text-dim">
          {electron ? (
            <>
              <b className="text-olympus-green">Controles no Electron:</b> perfil persistente separado, sem Node/preload, permissões web negadas, pop-ups enviados ao navegador externo e bloqueio de hosts conhecidos ({TRACKER_POLICY.join(' · ')}).<br />
              <b className="text-olympus-text">Limites:</b> isso não é isolamento do sistema operacional para agentes; os controles se aplicam à página do navegador. Sites ainda recebem suas conexões e os dados que você enviar. O OLYMPUS não encaminha o conteúdo à Mission. HTTP não criptografa a conexão.
            </>
          ) : (
            <>
              <b className="text-olympus-amber-soft">Modo de incorporação:</b> navegador externo e tracker-blocking não estão disponíveis aqui; um iframe sandbox tenta carregar sites que permitem incorporação.<br />
              <b className="text-olympus-text">Privacidade:</b> páginas continuam recebendo conexões e dados que você enviar. HTTP não criptografa a conexão.
            </>
          )}
        </div>
      )}
      <div className="relative min-h-0 flex-1 bg-olympus-bg">
        {electron ? (
          createElement('webview', {
            id: 'olympus-browser-webview',
            key: 'olympus-browser-webview',
            src: url,
            title: 'OLYMPUS browser',
            className: 'h-full w-full',
            style: { border: 'none' },
            partition: 'persist:olympus-browserbox-v1',
            webpreferences: 'contextIsolation=yes,sandbox=yes,nodeIntegration=no',
          })
        ) : (
          <iframe
            key={`${url}:${reloadKey}`}
            src={url}
            title="OLYMPUS browser"
            className="h-full w-full border-0 bg-white"
            sandbox="allow-scripts allow-forms"
            referrerPolicy="no-referrer"
          />
        )}
      </div>
    </div>
  );
}
