import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { PurchaseOutcome } from '../src/PurchaseOutcome';
import type { Event, SpendRequest } from './domain';

const receipt = 'a'.repeat(64);
const request: SpendRequest = {
  id: 'purchase', title: 'Film caption license', projectId: 'film', taskId: 'caption',
  requesterId: 'editor', supplierId: 'studio', category: 'Software', amount: 50_000_000,
  purpose: 'Caption the opening film', evidenceUrl: '', policyVersion: 2, status: 'paid',
  reasons: [], ai: null, mode: 'testnet', receipt, createdAt: '', updatedAt: '',
  idempotencyKey: 'test-purchase', comment: '',
};
const ownerEvent: Event = {id: 'event', requestId: request.id, title: 'Owner authorized Testnet payment',
  actor: 'Studio owner', kind: 'chain', detail: '', createdAt: ''};
function render(fields: Partial<SpendRequest>, events: Event[] = []) {
  return renderToStaticMarkup(createElement(PurchaseOutcome, {request: {...request, ...fields}, events}));
}

test('links the confirmed recipient claim and attributes the recorded authorization', () => {
  const paid = render({}, [ownerEvent]);
  assert.ok(paid.includes('https://stellar.expert/explorer/testnet/tx/' + receipt));
  assert.match(paid,/View Testnet receipt/);
  assert.match(paid, /Authorized by the owner · Studio owner/);
  assert.match(render({}, [{...ownerEvent, title: 'Assistant authorized Testnet payment'}]), /Authorized automatically by Koa/);
  assert.doesNotMatch(render({}, [{...ownerEvent, requestId: 'other'}]), /Authorized by/);
});

test('sample, pending, failed and missing-receipt records never link a confirmed claim', () => {
  for (const fields of [{mode: 'simulated'}, {status: 'authorized'}, {status: 'payment_failed'},
    {receipt: null}, {receipt: 'legacy-reference'}] satisfies Partial<SpendRequest>[]) {
    assert.doesNotMatch(render(fields), /Recipient paid on Testnet|stellar\.expert/);
  }
  assert.match(render({mode: 'simulated'}), /Simulated purchase/);
  assert.match(render({receipt: null}), /Claim receipt unavailable/);
});
