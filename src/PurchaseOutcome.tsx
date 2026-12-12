import { ExternalLink } from 'lucide-react';
import type { Event, SpendRequest } from '../server/domain';

type Purchase = SpendRequest & {paymentProgress?: {label: string}};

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
  let outcome = request.paymentProgress?.label;
  if (request.status === 'paid') {
    outcome = request.mode === 'simulated' ? 'Simulated purchase' : claim ? 'Recipient paid on Testnet' : 'Claim receipt unavailable';
  } else if (request.status === 'declined') {
    outcome = 'Purchase declined';
  }
  if (!outcome && !authorization) return null;
  return <section className="purchase-outcome" aria-label="Purchase outcome">
    {outcome && <strong>{outcome}</strong>}
    {authorization && <p>{authorization.title === 'Assistant authorized Testnet payment'
      ? 'Authorized automatically by Koa' : 'Authorized by the owner'}{authorization.title === 'Owner authorized Testnet payment' && authorization.actor ? ' · ' + authorization.actor : ''}</p>}
    {request.status === 'declined' && decline && <p>{decline.title === 'Assistant declined request'
      ? 'Declined automatically by Koa' : 'Declined by ' + decline.actor}</p>}
    {claim && <a href={'https://stellar.expert/explorer/testnet/tx/' + claim} target="_blank" rel="noreferrer">
      View Testnet receipt <ExternalLink size={14} aria-hidden="true"/>
    </a>}
  </section>;
}
