/**
 * media-capabilities.ts — v0.1.24: the honest Media & Growth matrix.
 *
 * The point of this module is to stop the collective hallucination: it names
 * what is REAL today (image generation/editing, the free lane, the BYOK
 * ladder), what is ALPHA (PhotoCraft/PdfCraft), what is PARTIAL (video,
 * audio, Word, 3D) and what is NOT YET (CAD). It also probes the actual
 * hardware (NVIDIA/AMD/Intel, VRAM, RAM, ComfyUI) and recommends the local
 * model tier that hardware can carry — or the free/BYOK lane when it cannot.
 *
 * Read-only: no generation, no spend, no installs.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import { CRAFT_APPS, ARTCRAFT_STUDIO } from './craft-apps';
import { readImageProviderKeys, availableImageModels, type ImageModelOption } from './image-providers';

export type MediaStatus = 'real' | 'alpha' | 'partial' | 'not-yet' | 'pilot';

export interface MediaModality {
  id: string;
  label: string;
  status: MediaStatus;
  how: string;
  limit: string;
}

export const MEDIA_MODALITIES: MediaModality[] = [
  {
    id: 'image', label: 'Image generation & editing', status: 'real',
    how: 'Atelier: free Pollinations FLUX by default; BYOK fal (SDXL Turbo, FLUX schnell, Nano Banana edit) and Google Nano Banana when keys exist; local ComfyUI when detected.',
    limit: 'The free lane is rate-limited (~1 img/15s); BYOK is opt-in and priced per image; the edit lane needs a BYOK key.',
  },
  {
    id: 'photo', label: 'Photo editing', status: 'alpha',
    how: 'PhotoCraft (early alpha) embedded in Craft Apps; LightCraft (photo library/raw) is in development.',
    limit: 'Not a full Adobe/Lightroom; the raw workflow is not complete.',
  },
  {
    id: 'pdf', label: 'PDF', status: 'alpha',
    how: 'PdfCraft (early alpha) for merge/split/convert; the local CLI/ffmpeg lanes handle simple cases.',
    limit: 'No OCR/signing pipeline is claimed; verify the output before shipping.',
  },
  {
    id: 'word', label: 'Word / documents', status: 'partial',
    how: 'WordCraft is in development; the docx skill can produce/edit documents through agents.',
    limit: 'WordCraft is not a finished word processor; complex layout may need the skill/manual pass.',
  },
  {
    id: 'video', label: 'Video', status: 'partial',
    how: 'FilmCraft is in development; ffmpeg and Remotion skills cut, caption and render.',
    limit: 'No NLE timeline; the render pipeline is real, the editor is not finished.',
  },
  {
    id: 'audio', label: 'Audio & voice', status: 'partial',
    how: 'SoundCraft is in development; voice/TTS lanes exist in the studio.',
    limit: 'Music production is not claimed.',
  },
  {
    id: 'cad', label: 'CAD & drafting', status: 'not-yet',
    how: 'CADCraft is in development.',
    limit: 'Not production CAD yet — do not promise drawings to a client.',
  },
  {
    id: '3d', label: '3D assets', status: 'partial',
    how: 'Forge3D views GLB/GLTF; the Media Vault stores model files.',
    limit: 'Image-to-3D is not a closed, guaranteed lane.',
  },
  {
    id: 'games', label: 'Games', status: 'pilot',
    how: 'The media pack generates sprites/icons/textures; asset-inject wires them into the project; Godot can consume them.',
    limit: 'A pilot, not a full game pipeline: gameplay code, balance and a store build still need agent work.',
  },
  {
    id: 'marketing', label: 'Marketing', status: 'pilot',
    how: 'Generate ad images/copy, plan the campaign with Apollo and keep the assets in the vault.',
    limit: 'No autonomous ad spend, no platform automation, no guaranteed originality.',
  },
];

export interface MediaGuardrail { id: string; text: string }
export const MEDIA_GUARDRAILS: MediaGuardrail[] = [
  { id: 'no-spend', text: 'No autonomous ad spend: OLYMPUS never buys impressions or boosts a post.' },
  { id: 'byok-optin', text: 'Paid generation is opt-in: the free lane is the default; BYOK keys are the user\'s explicit choice.' },
  { id: 'alpha-label', text: 'PhotoCraft/PdfCraft are labelled Early alpha; the in-development apps are labelled as such, never as complete.' },
  { id: 'license', text: 'Check the upstream license before shipping an asset; generated images are not a guarantee of originality or rights.' },
  { id: 'no-fake-pipeline', text: 'CAD, full video editing and a complete game pipeline are not claimed; the matrix says what is real.' },
];

export interface HardwareProbe {
  platform: string;
  arch: string;
  cpu: string;
  cores: number;
  ramGb: number;
  gpu: string | null;
  vramGb: number | null;
  comfyui: boolean;
  comfyuiUrl: string;
  localModel: string;
  recommendedLane: 'local' | 'free' | 'byok';
  reason: string;
}

function nvidia(): { name: string; vramGb: number } | null {
  try {
    const out = execFileSync('nvidia-smi', ['--query-gpu=name,memory.total', '--format=csv,noheader,nounits'], {
      encoding: 'utf-8', timeout: 2_500, stdio: ['ignore', 'pipe', 'ignore'],
    }).trim().split('\n')[0];
    const [name, mb] = out.split(',').map((s) => s.trim());
    const vram = Number(mb);
    if (!name) return null;
    return { name, vramGb: Number.isFinite(vram) ? Math.round((vram / 1024) * 10) / 10 : 0 };
  } catch { return null; }
}

function lspciGpu(): string | null {
  try {
    const out = execFileSync('lspci', [], { encoding: 'utf-8', timeout: 1_500, stdio: ['ignore', 'pipe', 'ignore'] });
    const line = out.split('\n').find((l) => /vga|3d controller|display controller/i.test(l));
    return line ? line.replace(/^\S+\s+\S+\s+/, '').trim() : null;
  } catch { return null; }
}

/**
 * AMD GPUs expose VRAM in sysfs, not through nvidia-smi. Read the first
 * amdgpu card that reports mem_info_vram_total; an absent file (Intel,
 * NVIDIA, macOS, Windows) is honestly unknown, never guessed.
 */
export function readAmdVramGb(drmRoot = '/sys/class/drm'): number | null {
  try {
    for (const card of fs.readdirSync(drmRoot)) {
      if (!/^card\d+$/.test(card)) continue;
      const p = `${drmRoot}/${card}/device/mem_info_vram_total`;
      if (!fs.existsSync(p)) continue;
      const bytes = Number(fs.readFileSync(p, 'utf-8').trim());
      if (Number.isFinite(bytes) && bytes > 0) return Math.round((bytes / 1024 ** 3) * 10) / 10;
    }
  } catch { /* non-Linux or no amdgpu */ }
  return null;
}

async function comfyProbe(url: string): Promise<boolean> {
  try {
    const r = await fetch(`${url}/system_stats`, { signal: AbortSignal.timeout(1_500) });
    return r.ok;
  } catch { return false; }
}

export function recommendMediaLane(vramGb: number | null, comfy: boolean, hasByok: boolean): { lane: 'local' | 'free' | 'byok'; model: string; reason: string } {
  if (comfy && vramGb != null && vramGb >= 24) {
    return { lane: 'local', model: 'FLUX dev / SD3.5 Large at 1024–1536 · LoRA · video experiments', reason: `${vramGb} GB VRAM and a live ComfyUI — the local lane is the strongest and costs $0 per image.` };
  }
  if (comfy && vramGb != null && vramGb >= 12) {
    return { lane: 'local', model: 'FLUX dev / SD3.5 Large at 1024 · LoRA', reason: `${vramGb} GB VRAM and a live ComfyUI — local generation is viable at 1024.` };
  }
  if (comfy && vramGb != null && vramGb >= 8) {
    return { lane: 'local', model: 'SDXL / FLUX quantized at 1024', reason: `${vramGb} GB VRAM — SDXL/quantized FLUX fits; keep the resolution at 1024.` };
  }
  if (comfy) {
    return { lane: 'local', model: 'SDXL at 768–1024 (or cloud)', reason: 'ComfyUI is live but the VRAM is low/unknown — keep it small, or use the free lane.' };
  }
  if (hasByok) {
    return { lane: 'byok', model: 'Nano Banana edit / FLUX schnell', reason: 'No local ComfyUI detected; the BYOK ladder is configured and available.' };
  }
  return { lane: 'free', model: 'Pollinations FLUX (free)', reason: 'No local ComfyUI and no BYOK keys: the free lane is the honest default.' };
}

export async function probeMedia(): Promise<{
  hardware: HardwareProbe;
  lanes: ImageModelOption[];
  modalities: MediaModality[];
  craft: Array<{ id: string; name: string; category: string; status: string; license: string; repo: string }>;
  studio: typeof ARTCRAFT_STUDIO;
  guardrails: MediaGuardrail[];
  generatedAt: string;
}> {
  const keys = readImageProviderKeys();
  const lanes = availableImageModels(keys);
  const nv = nvidia();
  const gpu = nv?.name ?? lspciGpu();
  const vramGb = nv?.vramGb ?? readAmdVramGb() ?? null;
  const comfy = await comfyProbe('http://127.0.0.1:8188');
  const rec = recommendMediaLane(vramGb, comfy, Boolean(keys.fal || keys.google));
  const hardware: HardwareProbe = {
    platform: os.platform(),
    arch: os.arch(),
    cpu: os.cpus()[0]?.model ?? 'unknown',
    cores: os.cpus().length,
    ramGb: Math.round((os.totalmem() / 1024 ** 3) * 10) / 10,
    gpu,
    vramGb,
    comfyui: comfy,
    comfyuiUrl: 'http://127.0.0.1:8188',
    localModel: rec.model,
    recommendedLane: rec.lane,
    reason: rec.reason,
  };
  return {
    hardware,
    lanes,
    modalities: MEDIA_MODALITIES,
    craft: CRAFT_APPS.map((a) => ({ id: a.id, name: a.name, category: a.category, status: a.status, license: a.license, repo: a.repo })),
    studio: ARTCRAFT_STUDIO,
    guardrails: MEDIA_GUARDRAILS,
    generatedAt: new Date().toISOString(),
  };
}
