/**
 * Conservative catalog status until account-bound functional evidence exists.
 * Provider registration, catalog entries and user-supplied flags are not tests.
 * This only describes selection readiness, never quota or authorization.
 */
export function modelSelectionStatus(input: { registered: boolean; functionalStatus?: unknown }): {
  selectable: false;
  reason: 'provider-not-connected' | 'not-verified';
} {
  return {
    selectable: false,
    reason: input.registered === true ? 'not-verified' : 'provider-not-connected',
  };
}
