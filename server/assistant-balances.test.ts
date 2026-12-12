import assert from 'node:assert/strict';
import test from 'node:test';
import type { AddressInfo } from 'node:net';
import { Asset, Keypair, Networks } from '@stellar/stellar-sdk';
import { NoirAgentClient } from '@noirx402/agent-sdk';
import { createApp } from './app.ts';
import { asksForBalance, balanceReply, readTestnetBalances } from './assistant-balances.ts';
import { Store } from './store.ts';
import { EVENT_CONTRACTS } from './testnet.ts';

const owner = Keypair.random().publicKey();
const other = Keypair.random().publicKey();
const native = Asset.native().contractId(Networks.TESTNET);
const selection = { owner, deviceHash: 'workspace-device' };
const reader = {
  getDeviceOwner: async () => owner,
  getEscrowBalance: async () => 50_000_000n,
  getEscrowToken: async () => native,
};
const account = (id = owner, balance = '9938.5824843') => Response.json({
  account_id: id,
  balances: [{asset_type:'credit_alphanum4',balance:'500'}, {asset_type:'native',balance}],
});

test('recognizes owner funds questions without intercepting drafts, member limits or project budgets', () => {
  for (const question of [
    'How much is our current balance on our wallet?', 'Check wallet balance',
    'What is left in Noir escrow?', 'How much can KoaSpend spend?', 'Magkano ang laman ng wallet?',
    'What is our balance?', 'How much XLM do we have?', 'Does our escrow have enough for 50 XLM?',
  ]) assert.equal(asksForBalance(question), true, question);
  for (const question of [
    'Change Jam’s weekly budget to 200 XLM', 'How much XLM did we spend?',
    'Draft a request for a 5 XLM software license', 'How many payments settled on Testnet?',
    'Set the Noir limit to 60 XLM', 'How do I connect my wallet?', 'How much XLM per week?',
    'How much budget is available?', 'What is the project balance?', 'How do I add funds to escrow?',
  ]) assert.equal(asksForBalance(question), false, question);
  assert.equal(asksForBalance('Are you sure?'), false);
  assert.equal(asksForBalance('Are you sure?', true), true);
});

test('exact amounts, mismatched accounts, missing data, network failures and timeouts stay distinct', async t => {
  const horizon = t.mock.method(globalThis, 'fetch', async () => account());
  const check = (overrides: Partial<typeof reader> = {}) => readTestnetBalances({...reader,...overrides}, selection, 100);
  assert.equal(await readTestnetBalances(reader, {...selection,owner:''}), null);
  assert.equal(horizon.mock.callCount(), 0);
  const exact = await check({getEscrowBalance:async () => 9007199254740993n});
  assert.equal(exact?.wallet, '9938.5824843');
  assert.equal(exact?.escrow, '900719925.4740993');
  assert.equal((await check({getEscrowBalance:async () => 1n}))?.escrow,'0.0000001');
  assert.equal((await check({getDeviceOwner:async () => other}))?.escrow,null);
  assert.equal((await check({getEscrowToken:async () => 'OTHER'}))?.escrow,null);
  assert.equal((await check({getEscrowBalance:async () => -1n}))?.escrow,null);
  assert.equal((await check({getEscrowBalance:async () => 0n}))?.escrow,'0');
  horizon.mock.mockImplementation(async () => account(other));
  assert.equal((await check())?.wallet,null);
  horizon.mock.mockImplementation(async () => account(owner, '0.0000000'));
  assert.equal((await check())?.wallet,'0');
  horizon.mock.mockImplementation(async () => account(owner, '5e2'));
  assert.equal((await check())?.wallet,null);
  horizon.mock.mockImplementation(async () => new Response(null,{status:503}));
  assert.match(balanceReply(await check()),/wallet could not be verified.*escrow holds 5 test XLM/);
  horizon.mock.mockImplementation(async () => account());
  const stalled = await check({getEscrowBalance:() => new Promise<bigint>(() => {})});
  assert.match(balanceReply(stalled),/wallet holds 9938\.5824843 test XLM.*escrow could not be verified/);
});

test('assistant checks current owner balances without Gemini or cached funds and never shares them with a member', async t => {
  const store = new Store(':memory:');
  const http = globalThis.fetch;
  const horizon = t.mock.method(globalThis, 'fetch', async (url: string) => {
    assert.equal(url, 'https://horizon-testnet.stellar.org/accounts/' + owner);
    return account();
  });
  const sdk = NoirAgentClient.prototype;
  t.mock.method(sdk, 'getDeviceOwner', async (hash:string) => hash === selection.deviceHash ? owner : null);
  t.mock.method(sdk, 'getEscrowToken', reader.getEscrowToken);
  const escrow = t.mock.method(sdk, 'getEscrowBalance', reader.getEscrowBalance);
  let modelCalls = 0;
  const geminiFetch: typeof fetch = async (_, init) => {
    modelCalls++;
    const sent = JSON.parse(String(init?.body)).contents[0].parts[0].text;
    assert.equal(JSON.parse(sent).setup.contractStatus.escrow,undefined);
    assert.doesNotMatch(sent,/9938\.5824843|workspace-device/);
    const reply = {scope:'workspace',reply:'The payment escrow balance currently holds 500 XLM.',proposals:[]};
    return Response.json({candidates:[{content:{parts:[{text:JSON.stringify(reply)}]}}]});
  };
  const app = createApp(store, {geminiApiKey:'local-test',geminiFetch}).listen(0,'127.0.0.1');
  await new Promise<void>(resolve => app.once('listening',resolve));
  try {
    const url = 'http://127.0.0.1:' + (app.address() as AddressInfo).port + '/api/assistant';
    const ask = async (message:string, id='owner') => {
      const response = await http(url, { method:'POST', body:JSON.stringify({message}),
        headers:{'content-type':'application/json','x-allowance-client':'local-prototype',cookie:'allowance_session='+store.session(id)} });
      assert.equal(response.status,200);
      return response.json();
    };
    store.put('testnet','selection',{owner:'',projectId:''});
    assert.match((await ask('Wallet balance?')).text,/Select the owner wallet/);
    store.put('testnet','selection',{owner,projectId:'fixture'});
    store.put('testnet-wallet',owner,{...selection,contracts:EVENT_CONTRACTS});
    store.put('testnet-checks',owner,{escrow:'5000000000',deviceOwner:owner,
      contracts:Object.entries(EVENT_CONTRACTS).map(([name,address])=>({name,address,exists:true}))});
    const denied = await ask('Check the owner wallet balance','maya');
    assert.match(denied.text,/Only the owner/);
    assert.equal(horizon.mock.callCount(),0);
    assert.equal(escrow.mock.callCount(),0);
    const answer = await ask('How much is our current balance on our wallet?');
    assert.match(answer.text,/wallet holds 9938\.5824843 test XLM.*escrow holds 5 test XLM/);
    assert.deepEqual(answer.proposals,[]);
    assert.equal(answer.draft,null);
    escrow.mock.mockImplementation(async () => 1_050_000_000n);
    assert.match((await ask('Are you sure?')).text,/escrow holds 105 test XLM/);
    assert.equal(modelCalls,0);
    const corrected = await ask('What does the contract report?');
    assert.match(corrected.text,/escrow holds 105 test XLM/);
    assert.equal(modelCalls,1);
    escrow.mock.mockImplementation(async () => { throw new Error('RPC unavailable'); });
    const failed = await ask('Escrow balance?');
    assert.match(failed.text,/escrow could not be verified/);
    assert.doesNotMatch(failed.text,/500 XLM|105 test XLM|RPC unavailable/);
    escrow.mock.mockImplementation(async () => {
      store.put('testnet','selection',{owner:other,projectId:''});
      return 50_000_000n;
    });
    assert.doesNotMatch((await ask('Check wallet balance')).text,/9938|5 test XLM/);
    assert.equal(store.list('chain-operations').length,0);
  } finally {
    await new Promise<void>(resolve => app.close(() => resolve()));
    store.close();
  }
});
