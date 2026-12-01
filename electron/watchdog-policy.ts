/**
 * watchdog-policy.ts — v0.1.14: the pure decision behind the watchdog.
 *
 * Rule: a live Next process is NEVER replaced because its HTTP lane is busy.
 * The only spawn is a confirmed dead process + a closed port, and never while
 * an Apollo turn, a walk or memory pressure says "wait".
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
export type WatchdogAction = 'healthy' | 'busy' | 'attach' | 'spawn';

export interface WatchdogInput {
  pingOk: boolean;
  processAlive: boolean;
  portAlive: boolean;
  activeTurn: boolean;
  activeWalk: boolean;
  memoryPressure: boolean;
}

export interface WatchdogDecision {
  action: WatchdogAction;
  reason: string;
}

export function decideWatchdog(input: WatchdogInput): WatchdogDecision {
  if (input.pingOk) return { action: 'healthy', reason: 'ping-ok' };
  if (input.processAlive) {
    if (input.activeTurn) return { action: 'busy', reason: 'active-turn' };
    if (input.activeWalk) return { action: 'busy', reason: 'active-walk' };
    if (input.memoryPressure) return { action: 'busy', reason: 'memory-pressure' };
    return { action: 'busy', reason: 'process-alive' };
  }
  if (input.memoryPressure) return { action: 'busy', reason: 'memory-pressure-no-spawn' };
  if (input.portAlive) return { action: 'attach', reason: 'port-alive-process-dead' };
  return { action: 'spawn', reason: 'process-dead-port-free' };
}
