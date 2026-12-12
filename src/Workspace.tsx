import type {StartupState} from './startup';
import { KoaAvatar } from './KoaAvatar';
import React,{useEffect,useState,useRef} from 'react';
import {Eye,EyeOff,KeyRound,Plus,ShieldCheck,Save,X,Copy,Trash2,LogIn,Users,LoaderCircle,ArrowLeft,ChevronRight} from 'lucide-react';
import './workspace.css';
const fmt=(v:number)=>new Intl.NumberFormat('en',{maximumFractionDigits:7}).format(v/1e7);
async function api(path:string,init:RequestInit={}){const r=await fetch('/api'+path,{...init,headers:{'content-type':'application/json','x-allowance-client':'local-prototype'}});const v=await r.json();if(!r.ok)throw new Error(v.error||'Please try again.');return v;}

function WorkspaceDialog({label,close,children}:{label:string;close:()=>void;children:React.ReactNode}) {const ref=useRef<HTMLDialogElement>(null);useEffect(()=>{const active=document.activeElement as HTMLElement;ref.current?.showModal();return()=>active?.focus();},[]);return <dialog ref={ref} className="workspace-dialog" aria-label={label} onCancel={close}>{children}</dialog>;}

type AccessRole = 'owner' | 'member';

export function SignIn({ ready, connection, role, setRole }: { role: AccessRole; setRole: (role:AccessRole)=>void; ready: (role: AccessRole) => Promise<void>; connection:StartupState }) {
  const [mode, setMode] = useState<'signin' | 'signup' | 'email'>('signin');
  const [status, setStatus] = useState<{ setupRequired: boolean; ownerNeedsEmail: boolean; sessionRole?: AccessRole } | null>(null);
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [showCode, setShowCode] = useState(false);
  const credentialLabel = role === 'owner' ? 'Password' : 'Access code';
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const setup = role === 'owner' && mode === 'signup';
  const migrate = role === 'owner' && mode === 'email';

  function choose(nextRole: AccessRole) {
    if (role === nextRole) return;
    setRole(nextRole);setMode('signin');setError('');setCode('');setEmail('');setShowCode(false);
  }
  const [accessAttempt,setAccessAttempt]=useState(0);
  const [accessLoading,setAccessLoading]=useState(false);
  useEffect(()=>{
    if(!role || connection!=='ready')return;
    let active=true;const controller=new AbortController();
    const timer=window.setTimeout(()=>controller.abort(),15000);
    setAccessLoading(true);setStatus(null);setError('');
    void fetch('/api/auth/status',{headers:{'x-allowance-client':'local-prototype'},signal:controller.signal,cache:'no-store'})
      .then(async response=>{if(!response.ok)throw Error('Could not check workspace access.');return response.json();})
      .then(access=>{if(active)setStatus(access);})
      .catch(()=>{if(active)setError('Workspace access could not be checked. Retry the connection. Your entries are still here.');})
      .finally(()=>{clearTimeout(timer);if(active)setAccessLoading(false);});
    return()=>{active=false;controller.abort();clearTimeout(timer);};
  },[role,connection,accessAttempt]);
  async function enter(resume = false) {
    if (!role || connection!=='ready' || !status || accessLoading) return;
    setBusy(true);
    setError('');
    try {
      if (!resume) {
        const payload = setup ? { name, email, code } : migrate ? { email, code } : { email, code, role };
        await api(setup ? '/auth/signup' : migrate ? '/auth/owner-email' : '/session', { method: 'POST', body: JSON.stringify(payload) });
      }
      await ready(role);
      setCode('');
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }

  return <form className="signin-panel" onSubmit={e => { e.preventDefault(); void enter(); }}>
    <h2>{setup ? 'Create your workspace' : migrate ? 'Set your sign-in email' : 'Welcome!'}</h2>
    <div className="access-roles" role="group" aria-label="Sign in as">
      <button type="button" aria-pressed={role === 'owner'} disabled={busy} onClick={() => choose('owner')}><ShieldCheck size={17}/>Owner</button>
      <button type="button" aria-pressed={role === 'member'} disabled={busy} onClick={() => choose('member')}><Users size={17}/>Team member</button>
    </div>
    {import.meta.env.MODE === 'workspace-preview' && <p className="local-signin-tip">This preview uses sample accounts. <a href="/preview">Choose a sample account <span aria-hidden="true">→</span></a></p>}
    <div className="auth-form-card">
      
      {<>
        {!setup && !migrate && status?.sessionRole === role && <button className="secondary-btn" type="button" disabled={busy} onClick={() => void enter(true)}>Continue existing session</button>}
        <p>{setup ? 'Enter your name and email, then choose a password.' : migrate ? 'Enter your current owner code once to add your email.' : role === 'owner' ? 'Enter your email and password.' : 'Use the email and private access code your owner gave you.'}</p>
        {role === 'owner' && mode === 'signin' && status?.ownerNeedsEmail && <button className="text-btn" type="button" disabled={busy} onClick={() => { setMode('email'); setError(''); }}>Add an email to an older owner account</button>}
        {setup && <label>Your name<input autoComplete="name" required minLength={2} maxLength={80} value={name} onChange={e => setName(e.target.value)}/></label>}
        <label>Email<input type="email" autoComplete="username" required maxLength={254} value={email} onChange={e => setEmail(e.target.value)}/></label>
        <label htmlFor="signin-credential">{credentialLabel}</label>
        <div className="signin-credential">
          <input id="signin-credential" type={showCode ? 'text' : 'password'} autoComplete={setup ? 'new-password' : 'current-password'} required minLength={setup || migrate ? 8 : 1} maxLength={128} value={code} onChange={e => setCode(e.target.value)} placeholder={setup ? 'At least 8 characters' : undefined}/>
          <button type="button" aria-label={showCode ? 'Hide ' + credentialLabel.toLowerCase() : 'Show ' + credentialLabel.toLowerCase()} aria-pressed={showCode} onClick={() => setShowCode(value => !value)}>
            {showCode ? <EyeOff size={18} aria-hidden="true"/> : <Eye size={18} aria-hidden="true"/>}
          </button>
        </div>
        <button disabled={busy || connection!=='ready' || !status || accessLoading} className="primary-btn">{busy ? <LoaderCircle className="spin" size={16}/> : <LogIn size={16}/>} {connection==='connecting' ? 'Connecting…' : connection==='error' ? 'Waiting for connection' : accessLoading ? 'Checking access…' : setup ? 'Create account' : migrate ? 'Save email and sign in' : 'Sign in'}</button>
      </>}
      {role === 'owner' && <button className="auth-switch" type="button" disabled={busy} onClick={() => {setMode('signin' === mode ? 'signup' : 'signin');setCode('');setShowCode(false);setError('');}}>{setup || migrate ? 'Back to sign in' : 'Create an owner account'}</button>}
      {error && <p role="alert" className="form-error">{error}{!status && connection==='ready' && <button type="button" className="text-btn" onClick={()=>setAccessAttempt(v=>v+1)}>Retry access check</button>}</p>}
    </div>
  </form>;
}

export function TeamConsole({data,refresh,add,ask}:{data:any;refresh:()=>Promise<void>;add:()=>void;ask:(text:string)=>void}){
 const owner=data.person.role==='owner';const [editing,setEditing]=useState<any>(null),[secret,setSecret]=useState<{email:string;code:string}|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[query,setQuery]=useState('');
 const members=data.people.filter((p:any)=>`${p.name} ${p.title} ${p.email || ''}`.toLowerCase().includes(query.toLowerCase()));
 async function reset(p:any){setBusy(true);setError('');try{setSecret(await api(`/team/${p.id}/code`,{method:'POST'}));await refresh();}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 async function save(e:React.FormEvent){e.preventDefault();setBusy(true);setError('');try{await api(`/team/${editing.id}/profile`,{method:'PUT',body:JSON.stringify({name:editing.name,title:editing.title,email:editing.email,description:editing.description,goal:editing.goal,spendingGuidance:editing.spendingGuidance,budget:editing.budget||null,weeklyBudget:editing.weeklyBudget||null,allowedCategories:editing.allowedCategories})});setEditing(null);await refresh();}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 return <><div className="page-heading"><div><h1>{owner?'Team':'Your work profile'}</h1><p>{owner?'Manage access and allowances for your crew.':'The assistant checks these responsibilities and limits against your requests.'}</p></div>{owner&&<button className="primary-btn" onClick={add}><Plus size={16}/>Add member</button>}</div>
 {owner&&<div className="team-assist-banner"><KoaAvatar size={24}/><div><h2>Draft a profile with Koa</h2><p>Review suggested responsibilities before saving.</p></div><button className="secondary-btn" onClick={()=>ask('Help me build clear responsibility profiles and spending limits for my team. Ask me about the business facts you need before proposing changes.')}>Draft a profile</button></div>}
 <div className="team-toolbar"><label>Find a person<input placeholder="Name, role or email" value={query} onChange={e=>setQuery(e.target.value)}/></label><span>{members.length} people · XLM allowances</span></div>
 <div className="team-table-wrap" tabIndex={0} role="region" aria-label="Scrollable team directory"><table className="team-table"><caption className="sr-only">Team profiles, member access and spending allowances</caption><thead><tr><th>Name and email</th><th>Role & responsibilities</th><th>Spending limits</th><th>Access</th>{owner&&<th>Manage</th>}</tr></thead><tbody>{members.map((p:any)=><tr key={p.id}><td><div className="team-name"><span className="team-initials" aria-hidden="true">{p.initials}</span><strong>{p.name}</strong></div><small>{p.email || 'Email needed'}</small><span className="badge neutral">{p.role==='owner'?'Owner':'Team member'}</span></td><td><strong>{p.title}</strong><details className="profile-facts"><summary>Work profile</summary><p>{p.description||(p.role==='owner'?'Sets team responsibilities, purchasing rules and budgets; reviews exceptions.':'Add a description so requests can be checked against their actual work.')}</p>{p.goal&&<small>Goal · {p.goal}</small>}{p.spendingGuidance&&<small>Spending · {p.spendingGuidance}</small>}<small>{data.tasks.filter((t:any)=>t.assigneeId===p.id).length} assigned tasks</small></details></td><td>{p.role==='owner'?<span>Workspace oversight</span>:<><strong>{p.budget===undefined?'Uses project limits':fmt(p.budget)+' XLM'}</strong><small>{fmt(p.spent||0)} spent{p.budget!==undefined?' · '+fmt(Math.max(0,p.budget-(p.spent||0)))+' left':''}</small><small>All-time allowance across projects.</small><strong>{p.weeklyBudget===undefined?'No weekly cap':fmt(p.weeklyBudget)+' XLM per week'}</strong>{p.weeklyBudget!==undefined&&<small>{fmt(Math.max(0,p.weeklyBudget-p.weeklySpent))} XLM left this week</small>}</>}</td><td><span className={'badge '+(p.active?'paid':'blocked')}>{p.active?'Active':'Paused'}</span><small>{p.codeSet?'Private code set':'Code not issued'}</small></td>{owner&&<td>{p.role!=='owner'&&<details className="member-tools"><summary aria-label={'Manage '+p.name}>Manage</summary><div className="team-actions"><button className="secondary-btn" onClick={()=>setEditing({...p,budget:p.budget===undefined?'':String(p.budget/1e7),weeklyBudget:p.weeklyBudget===undefined?'':String(p.weeklyBudget/1e7),description:p.description||'',email:p.email||'',goal:p.goal||'',spendingGuidance:p.spendingGuidance||'',allowedCategories:p.allowedCategories||data.categories})}>Edit profile</button><button disabled={busy||!p.email||!p.active} className="text-btn" onClick={()=>{if(!p.codeSet || window.confirm('Replace the code for '+p.name+' and end their current sessions?'))void reset(p);}}><KeyRound size={13}/>{p.codeSet?'Reset code':'Issue code'}</button><button className="text-btn" onClick={()=>ask(`Help improve ${p.name}'s responsibilities and purchasing guidance. Use the saved profile, ask for missing facts, and propose changes for me to review.`)}><KoaAvatar size={13}/>Draft responsibilities</button><button className="text-btn" disabled={busy} onClick={async()=>{if(p.active && !window.confirm('Remove workspace access for '+p.name+'? Their current sessions will end.'))return;setError('');setBusy(true);try{await api(`/team/${p.id}/toggle`,{method:'POST'});await refresh();}catch(e){setError((e as Error).message);}finally{setBusy(false);}}}>{p.active?'Remove access':'Restore access'}</button><small>{p.active?'Removing access revokes the code and ends sessions. Past requests stay.':'Issue a new code after restoring access.'}</small></div></details>}</td>}</tr>)}</tbody></table>{!members.length&&<div className="empty-state"><Users/><p>No people match your search.</p></div>}</div>
 {error&&<p role="alert" className="form-error">{error}</p>}
 {secret&&<WorkspaceDialog label="New member access code" close={()=>setSecret(null)}><section className="access-card"><button className="icon-btn close-access" aria-label="Close access code" onClick={()=>setSecret(null)}><X/></button><KeyRound size={28}/><h2>Share this privately</h2><p>This code is shown once. A reset ends earlier sessions and replaces the previous code.</p><label>Sign-in email<input readOnly value={secret.email}/></label><label>Private code<input readOnly value={secret.code}/></label><button className="secondary-btn" onClick={()=>void navigator.clipboard.writeText(['Email: '+secret.email, 'Private code: '+secret.code].filter(Boolean).join('\n'))}><Copy size={15}/>Copy sign-in details</button><button className="primary-btn" onClick={()=>setSecret(null)}>I’ve saved the details</button></section></WorkspaceDialog>}
 {editing&&<WorkspaceDialog label="Edit team profile" close={()=>setEditing(null)}><form className="access-card profile-editor" onSubmit={save}><div className="profile-editor-head"><h2>Edit work profile</h2><button type="button" className="icon-btn" aria-label="Close edit profile" onClick={()=>setEditing(null)}><X size={18}/></button></div><p>These details help the assistant match requests to the member’s work.</p>{[['name','Name'],['title','Role']].map(([k,label])=><label key={k}>{label}<input required value={editing[k]} onChange={e=>setEditing({...editing,[k]:e.target.value})}/></label>)}<label>Sign-in email<input type="email" autoComplete="off" required maxLength={254} value={editing.email} onChange={e=>setEditing({...editing,email:e.target.value})}/><small>Changing this email ends their sessions and requires a new code.</small></label><label>Responsibilities & purchasing guidance<textarea rows={5} maxLength={3000} value={editing.description} onChange={e=>setEditing({...editing,description:e.target.value})}/></label><details className="form-disclosure"><summary>Goals and spending guidance</summary><label>Goal<textarea rows={2} maxLength={1000} value={editing.goal} onChange={e=>setEditing({...editing,goal:e.target.value})}/></label><label>Spending guidance<textarea rows={2} maxLength={1000} value={editing.spendingGuidance} onChange={e=>setEditing({...editing,spendingGuidance:e.target.value})}/></label></details><details className="form-disclosure"><summary>Allowance and categories</summary><label>Total spending allowance (XLM)<input inputMode="decimal" placeholder="Leave blank to use project limits" value={editing.budget} onChange={e=>setEditing({...editing,budget:e.target.value})}/><small>All-time total across projects. A new limit cannot undo earlier payments.</small></label><label>Weekly cap (XLM)<input inputMode="decimal" placeholder="No weekly cap" value={editing.weeklyBudget} onChange={e=>setEditing({...editing,weeklyBudget:e.target.value})}/><small>Resets Monday at midnight Manila time. Enter 0 to block spending.</small></label><fieldset><legend>Permitted purchase categories</legend><div className="category-options">{data.categories.map((c:string)=><label key={c}><input type="checkbox" checked={editing.allowedCategories.includes(c)} onChange={e=>setEditing({...editing,allowedCategories:e.target.checked?[...editing.allowedCategories,c]:editing.allowedCategories.filter((x:string)=>x!==c)})}/>{c}</label>)}</div></fieldset></details>{error&&<p role="alert" className="form-error">{error}</p>}<div className="modal-footer"><button type="button" className="secondary-btn" onClick={()=>setEditing(null)}>Cancel</button><button disabled={busy} className="primary-btn"><Save size={15}/>Save profile</button></div></form></WorkspaceDialog>}
 </>;
}

export function AgentMemory({owner,ask}:{owner:boolean;ask:(text:string)=>void}){
 const [notes,setNotes]=useState<any[]>([]),[error,setError]=useState('');const load=()=>api('/memory').then(setNotes).catch(e=>setError(e.message));useEffect(()=>{void load();},[]);
 return <><div className="page-heading"><div><h1>Saved notes</h1><p>Reviewed notes, remembered conversations and clear boundaries.</p></div><button className="primary-btn" onClick={()=>ask('I want to save a useful memory note for future conversations. Ask me what should be remembered, then propose a note for review.')}><Plus size={16}/>Add with assistant</button></div><div className="memory-explainer"><ShieldCheck/><p>Your conversations are private to your sign-in. Notes saved for the workspace are shared business context. A note cannot change someone’s role, budget or access.</p></div><div className="surface-list">{notes.map(n=><div className="memory-note" key={n.id}><div><span className="badge neutral">{n.personId==='workspace'?'Shared workspace':'Private note'}</span><p>{n.text}</p><small>{new Date(n.createdAt).toLocaleString()}</small></div>{(n.personId!=='workspace'||owner)&&<button className="icon-btn" aria-label="Remove memory note" onClick={async()=>{await api(`/memory/${n.id}`,{method:'DELETE'});await load();}}><Trash2 size={17}/></button>}</div>)}{!notes.length&&<div className="empty-state"><KoaAvatar/><h3>No reviewed notes yet</h3><p>Ask the assistant to remember a business preference, then review its suggestion.</p></div>}</div>{error&&<p role="alert">{error}</p>}</>;
}

const proposalTitles: Record<string, string> = {
  profile: 'Profile suggestion', policy: 'Spending rules', memory: 'Note suggestion',
  member: 'New team member', project: 'New project', task: 'New assignment',
  supplier: 'Supplier record', agent: 'Agent authorization terms',
};
const proposalLabels: Record<string, string> = {
  description: 'Description', goal: 'Goal', spendingGuidance: 'Spending guidance',
  budget: 'All-time allowance (XLM)', weeklyBudget: 'Weekly cap (XLM)', title: 'Title', perRequest: 'Per request (XLM)',
  autoLimit: 'Automatic limit (XLM)', projectLimit: 'Project ceiling (XLM)',
  allowedCategories: 'Permitted categories', text: 'Note', name: 'Name',
  label: 'Agent name', maxAmount: 'Contract cap per transaction (XLM)',
  expiresAt: 'Authorization expiry', projectId: 'Project', assigneeId: 'Team member',
  category: 'Category', requireEvidence: 'Require a quote or attachment', domain: 'Website domain', approved: 'Approved',
};

export function ProposalCard({ proposal, refresh, names, openAgent }: {
  proposal: { id: string; type: string; targetId?: string; state?: string; summary: string; fields: Record<string, unknown> };
  refresh: () => Promise<void>;
  names: Record<string, string>;
  openAgent: () => void;
}) {
  const [applied, setApplied] = useState(proposal.state === 'applied');
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const createsMember = proposal.type === 'member';
  const agent = proposal.type === 'agent';
  function display(key: string, value: unknown) {
    if (value === null) return key === 'expiresAt' ? 'No expiry' : key === 'maxAmount' ? 'No contract cap' : key === 'weeklyBudget' ? 'No weekly cap' : 'Use other spending limits';
    if (key === 'expiresAt' && typeof value === 'string') return new Date(value).toLocaleString();
    if ((key === 'projectId' || key === 'assigneeId') && typeof value === 'string') return names[value] || 'Unavailable';
    if (Array.isArray(value)) return value.join(', ');
    if (typeof value === 'boolean') return value ? 'Yes' : 'No';
    return String(value);
  }
  async function apply(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api(`/proposals/${proposal.id}/apply`, { method: 'POST', body: JSON.stringify(createsMember ? { email } : {}) });
      setApplied(true);
      await refresh();
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }
  return <form className="proposal-card" onSubmit={apply}>
    <strong>{proposalTitles[proposal.type] || 'Setup suggestion'}</strong>
    {proposal.type==='profile'&&proposal.targetId&&names[proposal.targetId]&&<small>Member: {names[proposal.targetId]}</small>}
    <p>{proposal.summary}</p>
    <dl>{Object.entries(proposal.fields).map(([key, value]) => <React.Fragment key={key}><dt>{proposalLabels[key] || key}</dt><dd>{display(key, value)}</dd></React.Fragment>)}</dl>
    {createsMember && !applied && <label>Sign-in email<input type="email" required value={email} onChange={e => setEmail(e.target.value)} autoComplete="off"/><small>Enter the email this member gave you.</small></label>}
    <small>{agent ? 'Review and save the terms, then sign the authorization in Connections.' : 'Review the details before applying.'}</small>
    <button disabled={busy || applied} className="primary-btn">{applied ? 'Applied' : 'Apply reviewed suggestion'}</button>
    {agent && applied && <button type="button" className="text-btn" onClick={openAgent}>Open agent authorization</button>}
    {error && <p role="alert">{error}</p>}
  </form>;
}
