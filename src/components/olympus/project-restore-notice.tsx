'use client';

/**
 * project-restore-notice.tsx — v0.1.14: a restart is not a clean boot.
 *
 * The banner names the project restored from disk and gives the user the
 * explicit clean path. It is deliberately small and dismissible; it must not
 * block the Parthenon or the terminal.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { RotateCcw, X } from 'lucide-react';
import { useOlympus } from '@/lib/olympus-store';
import { t, useLanguage } from '@/lib/i18n';

export default function ProjectRestoreNotice() {
  const language = useLanguage();
  const notice = useOlympus((s) => s.restoreNotice);
  const dismiss = useOlympus((s) => s.dismissRestoreNotice);
  const setActive = useOlympus((s) => s.setActiveProject);
  if (!notice) return null;
  return (
    <div className="pointer-events-none absolute left-1/2 top-8 z-[90] hidden -translate-x-1/2 md:block">
      <div className="pointer-events-auto flex items-center gap-2 rounded-full border border-olympus-gold/30 bg-olympus-panel/95 px-3 py-1.5 text-[10px] font-mono text-olympus-text shadow-lg backdrop-blur-sm">
        <RotateCcw size={11} className="text-olympus-gold" />
        <span>{notice}</span>
        <button
          type="button"
          onClick={() => { setActive(null); dismiss(); }}
          className="rounded-full border border-olympus-gold/25 px-2 py-0.5 text-[9px] text-olympus-gold hover:bg-olympus-gold/10"
        >
          {t('restore.clean', language)}
        </button>
        <button type="button" onClick={dismiss} aria-label={t('restore.dismiss', language)} className="text-olympus-text-dim hover:text-olympus-text">
          <X size={11} />
        </button>
      </div>
    </div>
  );
}
