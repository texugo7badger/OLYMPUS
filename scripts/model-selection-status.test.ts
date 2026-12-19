import assert from 'node:assert/strict';
import { modelSelectionStatus } from '../src/lib/model-selection-status';

assert.deepEqual(modelSelectionStatus({ registered: false }), {
  selectable: false,
  reason: 'provider-not-connected',
});
assert.deepEqual(modelSelectionStatus({ registered: true }), {
  selectable: false,
  reason: 'not-verified',
});
assert.deepEqual(modelSelectionStatus({ registered: true, functionalStatus: 'verified' }), {
  selectable: false,
  reason: 'not-verified',
}, 'a client-supplied status is not verified evidence');
console.log('model selection status: 3 assertions passed');
