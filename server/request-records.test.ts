import assert from 'node:assert/strict';
import test from 'node:test';
import type { AddressInfo } from 'node:net';
import { createApp } from './app.ts';
import { Store } from './store.ts';
import { duplicateWarning,repeatIntent,repeatSource,repeatDraft,matchingPurchase } from './repeat-purchase.ts';
import type { SpendRequest } from './domain.ts';

async function fixture(t: test.TestContext) {
  const store = new Store(':memory:');
  const inputs: any[] = [];
  const geminiFetch: typeof fetch = async (_,init) => {
    const payload=JSON.parse(JSON.parse(String(init?.body)).contents[0].parts[0].text);
    inputs.push(payload);
    const draft = payload.message==='Please draft another font license for the identity task.'
      ? repeatDraft(store.request('REQ-1042')!) : null;
    const reply=/VideoEdit|already paid|other license/.test(payload.message)
      ? 'You already purchased this license (REQ-1042). I cannot create a duplicate request.'
      : 'Ready.';
    return Response.json({candidates:[{content:{parts:[{text:JSON.stringify({scope:'workspace',reply,draft,proposals:[]})}]}}]});
  };
  const app=createApp(store,{geminiApiKey:'test',geminiFetch}).listen(0,'127.0.0.1');
  await new Promise<void>(r=>app.once('listening',r));
  t.after(async()=>{await new Promise<void>(r=>app.close(()=>r()));store.close();});
  const url='http://127.0.0.1:'+(app.address() as AddressInfo).port+'/api';
  const send = (person:string,method:string,path:string,body?:unknown) => fetch(url+path,{
    method,headers:{'content-type':'application/json','x-allowance-client':'local-prototype',
      cookie:'allowance_session='+(person ? store.session(person) : '')}, body:JSON.stringify(body),
  });
  const ask = async (person:string,message:string) => {
    const r=await send(person,'POST','/assistant',{message});
    assert.equal(r.status,200);return r.json();
  };
  const remove=(r:SpendRequest,person='owner')=>send(person,'DELETE','/requests/'+r.id,{confirmId:r.id,status:r.status,updatedAt:r.updatedAt});
  return {store,inputs,ask,send,remove};
}

test('only owners edit project totals, preserving payments and reservations and rejecting stale or unsafe edits',async t=>{
  const {store,send}=await fixture(t);
  const project=store.projects().find(p=>p.id==='launch')!;
  const before=store.requests(), tasks=store.tasks(), policy=store.policy();
  const edit=(budget:string,person='owner')=>send(person,'PUT','/projects/launch',{expectedBudget:project.budget,budget});
  store.db.prepare("INSERT INTO commitments VALUES('reserved-test','launch',10000000,'reserved')").run();
  assert.equal((await edit('300','')).status,401);
  assert.equal((await edit('300','maya')).status,403);
  for (const n of ['-1','0','1e3','500.0000001','28.9999999','1.00000001']) assert.equal((await edit(n)).status,400,n);
  assert.equal((await edit('200')).status,200);
  assert.equal((await edit('400')).status,409);
  const raised=await send('owner','PUT','/projects/launch',{expectedBudget:2000000000,budget:'400.0000001'});
  assert.equal(raised.status,200);
  assert.deepEqual(await raised.json(),{budget:4000000001,committed:290000000});
  const bootstrap=await (await send('maya','GET','/bootstrap')).json();
  assert.equal(bootstrap.projects.find((p:{id:string})=>p.id==='launch').budget,4000000001);
  assert.deepEqual(store.requests(),before);
  assert.deepEqual(store.tasks(),tasks);
  assert.deepEqual(store.policy(),policy);
  assert.equal(store.events().filter(e=>e.title==='Project budget updated').length,2);
});

test('project reassignment is atomic, limited to active team members and locked for open requests',async t=>{
  const {store,send}=await fixture(t);
  const change={taskId:'identity',previous:'maya',assigneeId:'leo'};
  const edit=(...assignments:typeof change[])=>send('owner','PUT','/projects/launch',{expectedBudget:5000000000,budget:'410',assignments});
  for (const invalid of [{taskId:'campaign'},{assigneeId:'owner'},{taskId:'edit'},{previous:'leo'},{assigneeId:'missing'}]) {
    assert.equal((await edit({...change,...invalid})).status,400);
  }
  assert.equal((await edit(change,{...change,taskId:'campaign'})).status,400);
  assert.equal(store.projects().find(p=>p.id==='launch')?.budget,5000000000);
  assert.equal(store.tasks().find(t=>t.id==='identity')?.assigneeId,'maya');
  assert.equal((await edit(change)).status,200);
  assert.equal(store.tasks().find(t=>t.id==='identity')?.assigneeId,'leo');
  assert.equal(store.request('REQ-1042')?.requesterId,'maya');
  assert.equal(store.committed('launch'),280000000);
  assert.ok(store.events().some(e=>e.title==='Project task reassigned'));
});

test('repeat drafts require a paid request, the same member and an active assigned task',async t=>{
  const {store,inputs,ask,send}=await fixture(t);
  const before=store.requests();
  const warning=await ask('maya','Please draft another font license for the identity task.');
  assert.equal(warning.repeatOf,'REQ-1042');
  assert.ok(duplicateWarning(warning.text));
  assert.doesNotMatch(warning.text,/cannot create/);
  for (const msg of ['Just continue and create me a draft','i need to request it again so just draft it','Draft it anyway','draft REQ-1042 again']) {
    assert.ok(repeatIntent(msg),msg);
  }
  assert.equal(repeatIntent("don't draft it again"),false);
  const draft=await ask('maya','i need to request it again so just draft it');
  assert.equal(inputs.length,1);
  assert.equal(draft.draft.title,store.request('REQ-1042')!.title);
  assert.equal(draft.draft.amount,'28');
  assert.equal(draft.draft.evidenceUrl,'');
  assert.equal(draft.draft.receipt,undefined);
  assert.deepEqual(store.requests(),before);
  assert.deepEqual(store.list('chain-operations'),[]);
  assert.equal(repeatSource('REQ-1042',before,store.tasks(),'leo'),undefined);
  assert.equal(repeatSource('REQ-1044',before,store.tasks(),'maya'),undefined);
  assert.equal(repeatSource('REQ-1042 REQ-1044',before,store.tasks(),'maya'),undefined);
  assert.equal(repeatSource('REQ-1042',before,store.tasks().map(task=>({...task,active:false})),'maya'),undefined);
  assert.equal((await ask('leo','Draft REQ-1042 again')).draft,null);
  const path='/assistant/'+draft.id+'/dismiss';
  assert.equal((await send('leo','PUT',path,{dismissed:true})).status,404);
  for (const dismissed of [true,false]) {
    assert.equal((await send('maya','PUT',path,{dismissed})).status,200);
    assert.equal(store.get<any>('chat',draft.id).dismissed,dismissed);
  }
});

test('a prior payment for the same supplier and amount cannot override a new item or purpose',async t=>{
  const {store,inputs,ask}=await fixture(t);
  store.put('suppliers','video',{id:'video',name:'VideoEdit',category:'Software',domain:'video.example',approved:true});
  const purpose='I need to match the interview footage before exporting the final Sine Silong opening-night film.';
  const original={...store.request('REQ-1042')!,requesterId:'leo',projectId:'motion',taskId:'edit',
    title:'VideoEdit color grading license',supplierId:'video',category:'Software',amount:500000000,
    purpose:'I need a license to grade the teaser trailer for the studio.'};
  store.saveRequest(original);
  const prompt='Koa, prepare a request for a 50 XLM VideoEdit color grading license. '+purpose;
  const fresh=await ask('leo',prompt);
  assert.equal(fresh.draft.purpose,purpose);
  assert.equal(fresh.draft.title,original.title);
  assert.equal(fresh.draft.amount,'50');
  assert.equal(fresh.repeatOf,undefined);
  assert.match(fresh.text,/Preview/);
  assert.deepEqual(inputs.at(-1).requests,[]);
  assert.deepEqual(inputs.at(-1).history,[]);
  assert.deepEqual(inputs.at(-1).activity,[]);
  const another=await ask('leo',prompt.replace('color grading','subtitle export'));
  assert.equal(another.draft.title,'VideoEdit subtitle export license');
  assert.equal(another.repeatOf,undefined);
  const same=await ask('leo',prompt.replace(purpose,original.purpose));
  assert.equal(same.repeatOf,original.id);
  assert.equal(same.draft.purpose,original.purpose);
  const lookup=await ask('leo','Was the VideoEdit license already paid?');
  assert.equal(lookup.repeatOf,undefined);
  assert.equal(lookup.draft,null);
  assert.equal(lookup.draftUnavailable,false);
  assert.equal((await ask('leo','Draft it anyway')).draft,null);
  const rejected=await ask('leo','Draft a request for the other license');
  assert.equal(rejected.repeatOf,undefined);
  assert.equal(rejected.draftUnavailable,true);
  assert.doesNotMatch(rejected.text,/already purchased/);
  assert.equal(store.requests().length,4);
});

test('duplicate checks use the current draft and active assignment, never the reply text',async t=>{
  const {store}=await fixture(t);
  const prior=store.request('REQ-1042')!;
  const draft=repeatDraft(prior);
  const check=(fields:Partial<typeof draft>)=>matchingPurchase({...draft,...fields},[prior],store.tasks(),'maya');
  assert.equal(check({amount:'28.00',title:'COMMERCIAL font License!'})?.id,prior.id);
  for (const fields of [{amount:'27'},{taskId:'campaign'},{supplierId:'another'},
    {title:'Brand guidelines license'},{purpose:'Produce print assets for a different release.'}]) {
    assert.equal(check(fields),undefined);
  }
  assert.equal(matchingPurchase(draft,[prior],store.tasks(),'leo'),undefined);
  assert.equal(matchingPurchase(draft,[{...prior,status:'declined'}],store.tasks(),'maya'),undefined);
});

test('owner deletes only unsubmitted drafts and removes prior context without exposing private chat',async t=>{
  const {store,ask,send,inputs}=await fixture(t);
  const draft=await ask('maya','Draft REQ-1042 again');
  const path='/purchase-drafts/'+draft.id;
  const confirm={confirmId:draft.id};
  assert.equal((await send('maya','GET','/purchase-drafts')).status,403);
  const list=await (await send('owner','GET','/purchase-drafts')).json();
  assert.equal(list.length,1);
  assert.equal(list[0].title,draft.draft.title);
  assert.equal(list[0].text,undefined);
  assert.equal(list[0].purpose,undefined);
  assert.equal((await send('leo','DELETE',path,confirm)).status,403);
  assert.equal((await send('owner','DELETE',path,{})).status,409);
  assert.equal((await send('owner','DELETE',path,confirm)).status,200);
  assert.equal(store.get('chat',draft.id),undefined);
  assert.throws(()=>store.create({...store.request('REQ-1042')!,id:'new',idempotencyKey:draft.id}),/deleted/);
  await ask('maya','What is my task?');
  assert.deepEqual(inputs.at(-1).history,[]);
  assert.equal(store.requests().length,4);
});

test('deleting a paid request removes details from storage and AI while keeping spend, proof, counts and replay protection',async t=>{
  const {store,remove,send,ask,inputs}=await fixture(t);
  const r=store.request('REQ-1042')!;
  r.mode='testnet';r.receipt='a'.repeat(64);store.saveRequest(r);
  const totals=()=>[store.committed(r.projectId),store.weeklySpent('maya'),store.memberSpent('maya')];
  const before=totals();
  assert.ok(before.every(n=>n===r.amount));
  const claimed = {state:'claimed',result:{status:'claimed'},authorizationProofHash:'b'.repeat(64),claimHash:r.receipt};
  store.put('chain-operations',r.id,{...claimed,claimHash:'c'.repeat(64)});
  assert.equal((await remove(r)).status,400);
  assert.deepEqual(totals(),before);
  store.put('chain-operations',r.id,claimed);
  await ask('owner','What is the status of REQ-1042?');
  await ask('maya','What is the status of REQ-1042?');
  assert.equal((await remove(r,'')).status,401);
  assert.equal((await remove(r,'maya')).status,403);
  assert.equal((await remove({...r,updatedAt:'stale'})).status,409);
  assert.equal((await remove(r)).status,200);
  assert.equal((await remove(r)).status,404);
  assert.equal(store.request(r.id),undefined);
  assert.equal(store.events().some(e=>e.requestId===r.id),false);
  assert.deepEqual(totals(),before);
  assert.equal(store.weeklySpent('maya','',new Date(Date.now()+8*86400_000)),0);
  assert.throws(()=>store.create(r),/deleted/);
  for(const id of ['owner','maya','leo']){
    const data=await (await send(id,'GET','/bootstrap')).json();
    assert.equal(data.paymentHistory.length,id==='leo'?0:1);
    if (id==='leo') continue;
    assert.equal(data.paymentHistory[0].receipt,r.receipt);
    assert.equal(data.paymentHistory[0].title,undefined);
    assert.match((await ask(id,'How many payments settled on Testnet?')).text,/1 confirmed/);
    await ask(id,'Which expenses remain?');
    const input=inputs.at(-1);
    assert.doesNotMatch(JSON.stringify(input),/REQ-1042|Commercial font license/);
    assert.equal(input.spendingTotals.testnet.paidXlm,'28');
    assert.equal(input.ledgerCoverage.confirmedTestnetPayments,1);
  }
});

test('unsettled or inconsistent purchases cannot be deleted, closed unpaid records can',async t=>{
  const {store,remove}=await fixture(t);
  const r=store.request('REQ-1044')!;
  for(const status of ['analyzing','authorized','paid'] as const){
    r.status=status;store.saveRequest(r);
    assert.equal((await remove(r)).status,400);
    assert.ok(store.request(r.id));
  }
  r.status='needs_review';store.saveRequest(r);
  store.put('chain-operations',r.id,{state:'submission_unknown'});
  assert.equal((await remove(r)).status,400);
  for(const status of ['needs_review','blocked','declined','cancelled','payment_failed'] as const){
    const item={...r,status,id:'new-'+status,idempotencyKey:'separate-key-for-'+status};
    store.create(item);
    if(status==='payment_failed')store.put('chain-operations',item.id,{state:'authorization_failed'});
    assert.equal((await remove(item)).status,200);
    assert.equal(store.request(item.id),undefined);
  }
  assert.ok(store.request(r.id));
});
