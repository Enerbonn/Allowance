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
function render(fields: Partial<Parameters<typeof PurchaseOutcome>[0]['request']>, events: Event[] = []) {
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

test('approval, payment and receipt are independent milestones', () => {
  for (const [status, done, state] of [
    ['analyzing',1,'active'], ['needs_review',1,'active'], ['blocked',1,'attention'],
    ['cancelled',1,'cancelled'], ['declined',1,'stopped'], ['authorized',2,'active'],
    ['payment_failed',2,'stopped'], ['paid',4,'complete'],
  ] as const) {
    const html = render({status});
    assert.match(html,/role="progressbar" aria-label="Request progress"/);
    assert.ok(html.includes('aria-valuemax="4" aria-valuenow="' + done + '"'),status);
    assert.ok(html.includes('data-state="' + state + '"'),status);
    assert.equal(html.includes('>Approved<'),done >= 2);
    assert.equal(html.includes('>Paid<'),status === 'paid');
    assert.equal(html.includes('View Testnet receipt'),status === 'paid');
  }
  assert.match(render({receipt:null}), /aria-valuenow="3"/);
  assert.match(render({mode:'simulated'}), /aria-valuemax="3" aria-valuenow="3"/);
});

test('pending and stalled payments never mark the recipient paid or offer a receipt', () => {
  for (const canCheck of [true, false]) {
    const label = canCheck ? 'Waiting for Velo confirmation' : 'Recipient claim needs attention';
    const html = render({status:'authorized',paymentProgress:{label,canCheck,detail:'Allowance is checking.'}},[ownerEvent]);
    assert.match(html,/aria-valuenow="2"/);
    assert.ok(html.includes('data-state="' + (canCheck ? 'active' : 'attention') + '"'));
    assert.ok(html.includes(label));
    assert.match(html,/KoaSpend is checking/);
    assert.doesNotMatch(html,/>Paid<|stellar\.expert/);
  }
});
