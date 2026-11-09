export type StartupState = 'connecting' | 'ready' | 'error';
// One initial request both wakes the backend and restores a verified session.
export async function restoreStartupSession<T>(signal:AbortSignal, upstream:typeof fetch=fetch):Promise<T|null>{
 const response=await upstream('/api/bootstrap',{headers:{'x-allowance-client':'local-prototype'},signal,cache:'no-store'});
 if(response.status===401)return null;
 if(!response.ok)throw new Error('Workspace connection failed.');
 return response.json() as Promise<T>;
}
