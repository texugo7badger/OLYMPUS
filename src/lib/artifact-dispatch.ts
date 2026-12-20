/**
 * artifact-dispatch.ts — v0.1.80: artifact dispatch + routed previews +
 * Blender/Godot/Playwright MCP canary (pure).
 *
 * Every hop artifact is classified and routed to a preview lane:
 *   - web/build artifacts open in the embedded Live Preview (same-origin or
 *     routed preview URL, isolated);
 *   - 3D assets route to the Blender MCP canary;
 *   - game prototypes route to the Godot MCP canary;
 *   - browser tests / E2E traces route to the Playwright MCP canary;
 *   - images/docs route to the inline viewer.
 *
 * The three heavy MCPs are CANARY: off by default, opt-in consent is required
 * and the kill switch (env OLYMPUS_MCP_CANARY=0 / OLYMPUS_MCP_CANARY_KILL=1)
 * disables them immediately. No artifact is ever executed by this module.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */

export const ARTIFACT_DISPATCH_SCHEMA = 'olympus.artifact-dispatch/1';

export type ArtifactKind = 'web' | 'image' | 'doc' | 'model3d' | 'game' | 'e2e';
export type PreviewLane = 'live-preview' | 'inline-viewer' | 'blender' | 'godot' | 'playwright';

export interface ArtifactInput {
  path: string;
  kind?: string;
  mime?: string;
  projectSlug?: string;
}

export interface RoutedArtifact {
  path: string;
  kind: ArtifactKind;
  lane: PreviewLane;
  mcp: 'blender' | 'godot' | 'playwright' | null;
  canary: boolean;
  preview: { mode: 'iframe' | 'inline' | 'external-tool'; isolated: boolean; route: string };
}

export interface CanaryConsent {
  blender?: boolean;
  godot?: boolean;
  playwright?: boolean;
}

const CANARY_MCPS = ['blender', 'godot', 'playwright'] as const;
export type CanaryMcp = (typeof CANARY_MCPS)[number];

export function canaryKillSwitch(env: Record<string, string | undefined> = process.env): boolean {
  if (env.OLYMPUS_MCP_CANARY === '0' || env.OLYMPUS_MCP_CANARY_KILL === '1') return true;
  return false;
}

/** A canary MCP runs only when consented AND not killed. Default: off. */
export function canaryMcpEnabled(mcp: CanaryMcp, consent: CanaryConsent | null | undefined, env: Record<string, string | undefined> = process.env): boolean {
  if (!CANARY_MCPS.includes(mcp)) return false;
  if (canaryKillSwitch(env)) return false;
  return Boolean(consent && consent[mcp] === true);
}

export function classifyArtifact(input: ArtifactInput): ArtifactKind {
  const p = String(input?.path || '').toLowerCase();
  const kind = String(input?.kind || '').toLowerCase();
  const mime = String(input?.mime || '').toLowerCase();
  if (kind === 'model3d' || kind === '3d' || /\.(glb|gltf|blend|obj|fbx|usd|usdz)$/.test(p) || mime.startsWith('model/')) return 'model3d';
  if (kind === 'game' || /\.(godot|tscn|tres|pck|gd)$/.test(p) || /project\.godot$/.test(p)) return 'game';
  if (kind === 'e2e' || kind === 'test' || /(playwright|trace\.zip|e2e|report\.html)$/.test(p) || /\.(spec|e2e)\.(ts|js|mjs)$/.test(p)) return 'e2e';
  if (kind === 'image' || mime.startsWith('image/') || /\.(png|jpe?g|gif|webp|svg|avif)$/.test(p)) return 'image';
  if (kind === 'doc' || mime.startsWith('text/') || /\.(md|txt|pdf|json|ya?ml|csv)$/.test(p)) return 'doc';
  return 'web';
}

export function routeArtifact(input: ArtifactInput): RoutedArtifact {
  const p = String(input?.path || '').trim();
  if (!p) throw new Error('artifact path is required');
  const kind = classifyArtifact(input);
  const base = { path: p, kind };
  if (kind === 'model3d') {
    return { ...base, lane: 'blender', mcp: 'blender', canary: true, preview: { mode: 'external-tool', isolated: true, route: `/api/olympus/artifacts/preview?lane=blender&path=${encodeURIComponent(p)}` } };
  }
  if (kind === 'game') {
    return { ...base, lane: 'godot', mcp: 'godot', canary: true, preview: { mode: 'external-tool', isolated: true, route: `/api/olympus/artifacts/preview?lane=godot&path=${encodeURIComponent(p)}` } };
  }
  if (kind === 'e2e') {
    return { ...base, lane: 'playwright', mcp: 'playwright', canary: true, preview: { mode: 'inline', isolated: true, route: `/api/olympus/artifacts/preview?lane=playwright&path=${encodeURIComponent(p)}` } };
  }
  if (kind === 'image' || kind === 'doc') {
    return { ...base, lane: 'inline-viewer', mcp: null, canary: false, preview: { mode: 'inline', isolated: true, route: `/api/olympus/artifacts/preview?lane=inline&path=${encodeURIComponent(p)}` } };
  }
  return { ...base, lane: 'live-preview', mcp: null, canary: false, preview: { mode: 'iframe', isolated: true, route: `/api/olympus/artifacts/preview?lane=live-preview&project=${encodeURIComponent(input?.projectSlug || '')}&path=${encodeURIComponent(p)}` } };
}

export interface DispatchDecision {
  ok: boolean;
  artifact?: RoutedArtifact;
  reason?: string;
}

/**
 * Decide whether an artifact can be dispatched now. Canary lanes are refused
 * unless explicit consent exists and the kill switch is off.
 */
export function dispatchArtifact(input: ArtifactInput, consent: CanaryConsent | null | undefined, env: Record<string, string | undefined> = process.env): DispatchDecision {
  let artifact: RoutedArtifact;
  try { artifact = routeArtifact(input); } catch (e: any) { return { ok: false, reason: e?.message || 'invalid artifact' }; }
  if (artifact.mcp) {
    if (canaryKillSwitch(env)) return { ok: false, artifact, reason: `${artifact.mcp} MCP canary is disabled by the kill switch` };
    if (!canaryMcpEnabled(artifact.mcp, consent, env)) {
      return { ok: false, artifact, reason: `${artifact.mcp} MCP canary is opt-in and off by default — grant consent in Settings first` };
    }
  }
  return { ok: true, artifact };
}

export function artifactDispatchConfig() {
  return {
    schema: ARTIFACT_DISPATCH_SCHEMA,
    lanes: ['live-preview', 'inline-viewer', 'blender', 'godot', 'playwright'],
    canaryMcps: [...CANARY_MCPS],
    canaryDefaultOff: true,
    killSwitchEnv: ['OLYMPUS_MCP_CANARY=0', 'OLYMPUS_MCP_CANARY_KILL=1'],
    routedPreviews: { isolated: true, mode: 'same-origin proxy with explicit lane + path validation' },
  };
}
