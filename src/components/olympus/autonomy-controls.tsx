/**
 * autonomy-controls.tsx — v0.1.70: unattended toggle in the Terminal.
 *
 * Project scope follows the active project; Global scope is the Apollo Global
 * lane (all projects). Settings no longer carries the autonomy switch.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
'use client';

import { useEffect, useState } from 'react';
import { Moon } from 'lucide-react';
import { Switch } from '@/components/ui/switch';
import { setUnattendedEnabled, unattendedEnabled, UNATTENDED_EVENT } from '@/lib/autonomy';
import { cn } from '@/lib/utils';

export default function AutonomyControls({ projectSlug, compact = true }: { projectSlug?: string | null; compact?: boolean }) {
  const [projectOn, setProjectOn] = useState(false);
  const [globalOn, setGlobalOn] = useState(false);
  useEffect(() => {
    const sync = () => {
      setProjectOn(projectSlug ? unattendedEnabled({ project: projectSlug }) : false);
      setGlobalOn(unattendedEnabled());
    };
    sync();
    window.addEventListener(UNATTENDED_EVENT, sync);
    return () => window.removeEventListener(UNATTENDED_EVENT, sync);
  }, [projectSlug]);
  if (compact) {
    return (
      <div className="flex items-center gap-1.5" data-autonomy-controls>
        {projectSlug && (
          <span className={cn('flex items-center gap-1 rounded border px-1.5 py-0.5 text-[8px] font-mono', projectOn ? 'border-olympus-purple/40 bg-olympus-purple/10 text-olympus-purple' : 'border-olympus-gold/10 text-olympus-text-dim')} data-tip="Unattended for this project: auto-approve gates and resume bounded parks">
            <Moon size={9} /> project
            <Switch checked={projectOn} onCheckedChange={(v) => { setProjectOn(v); setUnattendedEnabled(v, { project: projectSlug }); }} aria-label="Unattended for this project" />
          </span>
        )}
        <span className={cn('flex items-center gap-1 rounded border px-1.5 py-0.5 text-[8px] font-mono', globalOn ? 'border-olympus-purple/40 bg-olympus-purple/10 text-olympus-purple' : 'border-olympus-gold/10 text-olympus-text-dim')} data-tip="Apollo Global unattended: applies to every project">
          <Moon size={9} /> global
          <Switch checked={globalOn} onCheckedChange={(v) => { setGlobalOn(v); setUnattendedEnabled(v); }} aria-label="Apollo Global unattended" />
        </span>
      </div>
    );
  }
  return (
    <section data-autonomy-controls className="rounded-lg border border-olympus-purple/20 bg-olympus-purple/5 p-3">
      <div className="flex items-center gap-2 text-[11px] font-semibold text-olympus-purple"><Moon size={12} /> Autonomy · unattended</div>
      <div className="mt-2 flex flex-wrap items-center gap-3 text-[9px] font-mono text-olympus-text-dim">
        {projectSlug && (
          <label className="flex items-center gap-1.5">Project <Switch checked={projectOn} onCheckedChange={(v) => { setProjectOn(v); setUnattendedEnabled(v, { project: projectSlug }); }} aria-label="Unattended for this project" /></label>
        )}
        <label className="flex items-center gap-1.5">Global (Apollo) <Switch checked={globalOn} onCheckedChange={(v) => { setGlobalOn(v); setUnattendedEnabled(v); }} aria-label="Apollo Global unattended" /></label>
      </div>
    </section>
  );
}
