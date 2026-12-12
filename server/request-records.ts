import {randomUUID} from 'node:crypto';
import type { Express, RequestHandler } from 'express';
import type { Person, SpendRequest } from './domain.ts';
import type { Store } from './store.ts';
import { settled } from './testnet.ts';

type DraftChat = {
  id: string; personId: string; role: string; createdAt: string; text: string;
  draft?: { title: string; amount: string; taskId: string } | null;
  dismissed?: boolean;
};

function atomic(store: Store, change: () => void) {
  store.db.exec('BEGIN IMMEDIATE');
  try {
    change();
    store.db.exec('COMMIT');
  } catch (error) {
    store.db.exec('ROLLBACK');
    throw error;
  }
}

function clearContext(store: Store, member: string) {
  // Keep unrelated conversations visible to their authors, outside future model inputs.
  for (const id of new Set([member,'owner'])) {
    store.setSetting('chat-generation:' + id, randomUUID());
  }
}

function removeRequest(store: Store, request: SpendRequest, actor: string) {
  const {id, requesterId, projectId, amount, status, receipt, committedAt, mode} = request;
  const commitment = store.db.prepare('SELECT state, amount, project_id FROM commitments WHERE request_id=?')
    .get(id) as {state:string;amount:number;project_id:string}|undefined;
  const op = store.get<Parameters<typeof settled>[0]>('chain-operations',id);
  if (status === 'analyzing' || status === 'authorized' || (op && !settled(op))) {
    throw new Error('Wait for review or payment confirmation before deleting this request.');
  }
  if (status === 'paid') {
    if (!committedAt || !receipt || commitment?.state !== 'paid' || commitment.amount !== amount ||
        commitment.project_id !== projectId || (op && (op.state !== 'claimed' || op.claimHash !== receipt))) {
      throw new Error('Reconcile this payment before deleting its request.');
    }
    // Retain only accounting facts. Existing commitments still count against the project.
    store.put('payment-accounting',id,{requesterId,projectId,amount,status,receipt,committedAt,mode});
  } else if (commitment || receipt || (op && op.state !== 'authorization_failed')) {
    throw new Error('Payment activity is still linked to this request. Reconcile it first.');
  }
  store.retireSubmission(request.idempotencyKey);
  store.db.prepare("DELETE FROM records WHERE kind='chat' AND id=? AND json_extract(data,'$.personId')=? AND json_extract(data,'$.role')='assistant'")
    .run(request.idempotencyKey,requesterId);
  store.db.prepare("DELETE FROM events WHERE json_extract(data,'$.requestId')=?").run(id);
  store.db.prepare('DELETE FROM requests WHERE id=?').run(id);
  clearContext(store,requesterId);
  store.event('Request deleted',status === 'paid' ? 'Payment totals and receipt retained.' : 'Unpaid request removed.',actor,null,'review');
}

export function installRecordControls(app: Express, store: Store, auth: RequestHandler, owner: RequestHandler) {
  app.delete('/api/requests/:id',auth,owner,(req,res) => {
    const r = store.request(String(req.params.id));
    if (!r) return res.status(404).json({error:'Request not found.'});
    if (req.body?.confirmId !== r.id || req.body?.status !== r.status || req.body?.updatedAt !== r.updatedAt) {
      return res.status(409).json({error:'Refresh the request and confirm its current status.'});
    }
    atomic(store, () => removeRequest(store,r,res.locals.person.name));
    res.json({ok:true});
  });

  const submitted = (id:string) => !!store.db.prepare('SELECT 1 FROM requests WHERE idempotency=?').get(id);
  app.get('/api/purchase-drafts',auth,owner,(_req,res) => {
    // Never expose private conversations or the member's full prompt to an owner.
    const rows = store.db.prepare("SELECT c.data FROM records c WHERE c.kind='chat' AND json_extract(c.data,'$.role')='assistant' AND json_type(c.data,'$.draft')='object' AND NOT EXISTS (SELECT 1 FROM requests r WHERE r.idempotency=c.id) ORDER BY c.rowid DESC").all() as {data:string}[];
    res.json(rows.map(row => {
      const {id,personId,createdAt,draft} = JSON.parse(row.data) as DraftChat;
      return {id, personId, createdAt, title:draft!.title, amount:draft!.amount};
    }));
  });
  app.delete('/api/purchase-drafts/:id',auth,owner,(req,res) => {
    const entry = store.get<DraftChat>('chat',String(req.params.id));
    if (entry?.role !== 'assistant' || !entry.draft) return res.status(404).json({error:'Draft not found.'});
    if (req.body?.confirmId !== entry.id || submitted(entry.id)) {
      return res.status(409).json({error:'Refresh the list. A submitted purchase must be managed in Requests.'});
    }
    atomic(store, () => {
      store.retireSubmission(entry.id);
      store.db.prepare("DELETE FROM records WHERE kind='chat' AND id=?").run(entry.id);
      clearContext(store,entry.personId);
      store.event('Draft deleted','An unsubmitted purchase draft was removed.',res.locals.person.name,null,'review');
    });
    res.json({ok:true});
  });
  app.put('/api/assistant/:id/dismiss',auth,(req,res) => {
    const person = res.locals.person as Person;
    const entry = store.get<DraftChat>('chat',String(req.params.id));
    if (entry?.role !== 'assistant' || entry.personId !== person.id || person.role !== 'member') {
      return res.status(404).json({error:'Draft not found.'});
    }
    if (typeof req.body?.dismissed !== 'boolean' || submitted(entry.id)) {
      return res.status(409).json({error:'Only an unsubmitted draft can be dismissed.'});
    }
    store.put('chat',entry.id,{...entry,dismissed:req.body.dismissed});
    res.json({ok:true});
  });
}
