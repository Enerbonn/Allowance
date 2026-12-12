import assert from 'node:assert/strict';
import test from 'node:test';
import { nextPaymentStep } from '../src/payment-setup';
import type { TestnetStatus } from '../src/Testnet';

const checks = {
  contracts: ['deviceRegistry', 'agentRegistry', 'paymentEscrow'].map(name => ({name, exists: true})),
  deviceOwner: 'owner', escrow: '50000000',
  policy: {agent: 'agent', asset: 'asset', maxAmount: '600000000', expiresAt: null},
};
const saved: TestnetStatus = {
  owner: 'owner', agent: 'agent', merchant: 'recipient', asset: 'asset', initialized: true, checks,
  wallets: [], projectId: 'studio', gasKeyStored: true, agentSettings: {label: 'Film crew', maxAmount: '60', expiresAt: null},
  gasStationUrl: '', boundSuppliers: [], operations: [],
};
function target(fields: Partial<TestnetStatus>, connected = true) {
  return nextPaymentStep({...saved, ...fields}, connected)?.target;
}

test('resumes at the first unfinished action and leaves a configured wallet alone', () => {
  assert.equal(target({}, false), undefined);
  assert.equal(target({owner: ''}, false), 'setup-connect');
  assert.equal(target({projectId: ''}, false), 'setup-connect');
  assert.equal(target({initialized: false}), 'setup-accounts');
  assert.equal(target({merchant: undefined}), 'setup-accounts');
  assert.equal(target({checks: null}), 'setup-inspect');
  assert.equal(target({checks: {...checks, deviceOwner: undefined, policy: undefined}}), 'setup-register');
  assert.equal(target({checks: {...checks, policy: undefined}}), 'setup-terms');
  assert.equal(target({checks: {...checks, escrow: undefined}}), 'setup-balance');
  assert.equal(target({checks: {...checks, escrow: '0'}}), 'setup-deposit');
  assert.equal(target({projectId: '', gasKeyStored: false}), 'setup-velo-project');
  assert.equal(target({gasKeyStored: false}), 'setup-velo-handoff');
});

test('failed reads, mismatched authority and expired permissions never mark setup complete', () => {
  assert.equal(target({checks: {...checks, error: 'unavailable'}}), 'setup-inspect');
  assert.equal(target({checks: {...checks, contracts: []}}), 'setup-inspect');
  assert.equal(target({checks: {...checks, deviceOwner: 'other'}}), 'setup-inspect');
  for (const policy of [{...checks.policy, expiresAt: '2020-01-01T00:00:00Z'}, {...checks.policy, agent: 'other'},
    {...checks.policy, asset: 'other'}, {...checks.policy, maxAmount: '50000000'}]) {
    assert.equal(target({checks: {...checks, policy}}), 'setup-terms');
  }
});
