import {test} from 'node:test';
import assert from 'node:assert/strict';
import {restoreStartupSession} from '../src/startup';
test('startup wakes backend once, recognizes signed-out readiness and restores sessions',async()=>{
 let calls=0;const result=await restoreStartupSession(new AbortController().signal,(async(url,init)=>{calls++;assert.equal(url,'/api/bootstrap');assert.equal(init?.cache,'no-store');return new Response('',{status:401});}) as typeof fetch);assert.equal(result,null);assert.equal(calls,1);
 const data={person:{role:'owner'}};assert.deepEqual(await restoreStartupSession(new AbortController().signal,(async()=>Response.json(data)) as typeof fetch),data);
 await assert.rejects(restoreStartupSession(new AbortController().signal,(async()=>new Response('',{status:502})) as typeof fetch));
 const controller=new AbortController();const pending=restoreStartupSession(controller.signal,((url,init)=>new Promise((resolve,reject)=>init?.signal?.addEventListener('abort',()=>reject(new Error('aborted')),{once:true}))) as typeof fetch);controller.abort();await assert.rejects(pending,/aborted/);
});
