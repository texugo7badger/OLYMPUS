/**
 * mobile-qr-scan.tsx — v0.2.4: camera QR pairing for the mobile companion.
 *
 * Progressive enhancement over the browser Shape Detection API: when the
 * device exposes BarcodeDetector + getUserMedia (Android WebView/Chrome),
 * the camera previews the desktop pairing QR and returns the raw link. When
 * the browser cannot scan, the sheet says so honestly and the user can paste
 * the link/token instead. Nothing is uploaded; the stream stops on close.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
'use client';

import { useEffect, useRef, useState } from 'react';
import { Loader2, ScanLine, X } from 'lucide-react';
import { t, type Language } from '@/lib/i18n';

export default function MobileQrScan({
  open, onClose, onResult, language,
}: {
  open: boolean;
  onClose: () => void;
  onResult: (value: string) => void;
  language: Language;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const resultRef = useRef(onResult);
  const closeRef = useRef(onClose);
  const [state, setState] = useState<'init' | 'scanning' | 'unsupported' | 'denied'>('init');
  useEffect(() => { resultRef.current = onResult; }, [onResult]);
  useEffect(() => { closeRef.current = onClose; }, [onClose]);

  useEffect(() => {
    if (!open) return;
    let stream: MediaStream | null = null;
    let raf = 0;
    let alive = true;
    const stop = () => {
      try { cancelAnimationFrame(raf); } catch { /* gone */ }
      try { stream?.getTracks().forEach((track) => track.stop()); } catch { /* gone */ }
      stream = null;
    };
    const start = async () => {
      setState('init');
      const Detector = (window as unknown as { BarcodeDetector?: new (opts: { formats: string[] }) => { detect: (src: CanvasImageSource) => Promise<Array<{ rawValue?: string }>> } }).BarcodeDetector;
      if (!Detector || !navigator.mediaDevices?.getUserMedia) { if (alive) setState('unsupported'); return; }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
        if (!alive) { stop(); return; }
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          try { await video.play(); } catch { /* user gesture may still start it */ }
        }
        const detector = new Detector({ formats: ['qr_code'] });
        if (alive) setState('scanning');
        const tick = async () => {
          if (!alive) return;
          try {
            const el = videoRef.current;
            if (el && el.readyState >= 2) {
              const codes = await detector.detect(el);
              const raw = codes?.find((c) => c.rawValue)?.rawValue;
              if (raw) {
                alive = false;
                stop();
                resultRef.current(String(raw));
                return;
              }
            }
          } catch { /* keep scanning */ }
          if (alive) raf = requestAnimationFrame(() => { void tick(); });
        };
        void tick();
      } catch {
        if (alive) setState('denied');
      }
    };
    void start();
    return () => { alive = false; stop(); };
  }, [open]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[500] flex flex-col bg-black/95 text-olympus-text" role="dialog" aria-modal="true" aria-label={t('m.scanQr', language)}>
      <header className="flex items-center gap-2 px-4 pt-[calc(env(safe-area-inset-top)+12px)] pb-2">
        <ScanLine size={16} className="text-olympus-gold" />
        <span className="text-[11px] font-mono uppercase tracking-[0.2em] text-olympus-gold">{t('m.scanQr', language)}</span>
        <button type="button" onClick={() => closeRef.current()} aria-label={t('m.scanCancel', language)} className="ml-auto flex h-10 w-10 items-center justify-center rounded-full border border-white/15 text-white/70">
          <X size={16} />
        </button>
      </header>
      <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden p-5">
        <video ref={videoRef} playsInline muted className="h-full max-h-[62dvh] w-full max-w-sm rounded-3xl border border-white/10 bg-black object-cover" />
        {state === 'scanning' && (
          <>
            <div className="pointer-events-none absolute h-52 w-52 rounded-[28px] border-2 border-olympus-gold/80 shadow-[0_0_0_999px_rgba(0,0,0,0.38)]" />
            <div className="pointer-events-none absolute h-0.5 w-44 animate-pulse bg-olympus-gold/80" />
          </>
        )}
        {state === 'init' && (
          <div className="absolute flex flex-col items-center gap-2 text-[10px] font-mono text-white/70">
            <Loader2 size={18} className="animate-spin text-olympus-gold" />
            {t('m.scanHint', language)}
          </div>
        )}
        {(state === 'unsupported' || state === 'denied') && (
          <div className="absolute inset-x-6 mx-auto max-w-xs rounded-2xl border border-olympus-gold/20 bg-olympus-panel p-4 text-center">
            <p className="text-[11px] leading-relaxed text-olympus-text-dim">
              {state === 'unsupported' ? t('m.scanUnsupported', language) : t('m.scanCameraError', language)}
            </p>
          </div>
        )}
      </div>
      <p className="px-6 pb-[calc(env(safe-area-inset-bottom)+18px)] text-center text-[10px] font-mono leading-relaxed text-white/55">
        {t('m.scanHint', language)}
      </p>
    </div>
  );
}
