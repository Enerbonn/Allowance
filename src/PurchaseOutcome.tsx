import { Check, ExternalLink, X, Minus, AlertCircle } from 'lucide-react';
import type { Event, SpendRequest } from '../server/domain';

type Purchase = SpendRequest & {paymentProgress?: {label: string; detail: string; canCheck: boolean}};

// Approval reserves funds. Only a settled purchase can complete the payment step.
function progress({status, mode, paymentProgress}: Purchase, hasReceipt: boolean) {
  switch (status) {
    case 'analyzing': return {done: 1, state: 'active', title: 'Koa is reviewing the request'};
    case 'needs_review': return {done: 1, state: 'active', title: 'Waiting for owner approval'};
    case 'blocked': return {done: 1, state: 'attention', title: 'Blocked by policy'};
    case 'declined': return {done: 1, state: 'stopped', title: 'Purchase declined'};
    case 'cancelled': return {done: 1, state: 'cancelled', title: 'Request cancelled'};
    case 'authorized': return {
      done: 2, state: paymentProgress?.canCheck === false ? 'attention' : 'active',
      title: paymentProgress?.label || 'Payment pending',
    };
    case 'payment_failed': return {done: 2, state: 'stopped', title: 'Payment failed'};
    case 'paid':
      if (mode === 'simulated') return {done: 3, state: 'complete', title: 'Simulated purchase'};
      return hasReceipt ? {done: 4, state: 'complete', title: 'Recipient paid on Testnet'}
        : {done: 3, state: 'attention', title: 'Claim receipt unavailable'};
  }
}

export function PurchaseOutcome({ request, events }: { request: Purchase; events: Event[] }) {
  const matching = events.filter(event => event.requestId === request.id);
  const authorization = matching.find(event => event.kind === 'chain' && (
    event.title === 'Owner authorized Testnet payment' || event.title === 'Assistant authorized Testnet payment'
  ));
  const decline = matching.find(event => event.kind === 'review' && (
    event.title === 'Request declined' || event.title === 'Assistant declined request'
  ));
  const claim = request.status === 'paid' && request.mode === 'testnet' &&
    request.receipt && /^[a-f0-9]{64}$/i.test(request.receipt) ? request.receipt : null;
  const {done, state, title} = progress(request, !!claim);
  const steps = ['Submitted', done >= 2 ? 'Approved' : 'Approval',
    request.mode === 'simulated' ? 'Demo' : done >= 3 ? 'Paid' : 'Payment'];
  if (request.mode === 'testnet') steps.push('Receipt');
  const detail = (request.status === 'authorized' || request.status === 'payment_failed')
    ? request.paymentProgress?.detail.replace(/\bAllowance\b/g, 'KoaSpend') : undefined;
  return <section className="purchase-outcome" aria-label="Purchase outcome" data-state={state}>
    <div className="purchase-track" role="progressbar" aria-label="Request progress"
      aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={done}
      aria-valuetext={steps.slice(0,done).join(', ') + '. ' + title}>
      {steps.map((label, i) => <span key={i} className={i < done ? 'done' : i === done ? 'current' : 'later'} aria-hidden="true">
        <span className="purchase-mark">{i < done ? <Check size={14} strokeWidth={3}/> :
          i === done && (state === 'attention' ? <AlertCircle size={18}/> :
            state === 'stopped' ? <X size={14} strokeWidth={3}/> :
            state === 'cancelled' ? <Minus size={14}/> : null)}</span>
        {label}
      </span>)}
    </div>
    <div role="status" aria-atomic="true">
    <strong>{title}</strong>
    {detail && <p>{detail}</p>}
    {authorization && <p>{authorization.title === 'Assistant authorized Testnet payment'
      ? 'Authorized automatically by Koa' : 'Authorized by the owner'}{authorization.title === 'Owner authorized Testnet payment' && authorization.actor ? ' · ' + authorization.actor : ''}</p>}
    {request.status === 'declined' && decline && <p>{decline.title === 'Assistant declined request'
      ? 'Declined automatically by Koa' : 'Declined by ' + decline.actor}</p>}
    </div>
    {claim && <a href={'https://stellar.expert/explorer/testnet/tx/' + claim} target="_blank" rel="noreferrer">
      View Testnet receipt <ExternalLink size={14} aria-hidden="true"/>
    </a>}
  </section>;
}
