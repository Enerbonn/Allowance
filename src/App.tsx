import { Trash2 } from 'lucide-react';
import { useMobilePanel } from './use-mobile-panel';
import { PurchaseOutcome } from './PurchaseOutcome';
import {ConnectionNotice} from './ConnectionNotice';
import {restoreStartupSession, type StartupState} from './startup';
import { KoaAvatar } from './KoaAvatar';
import React, { useEffect, useState, useRef } from 'react';
import { ArrowUpRight, ArrowRight, ArrowDownToLine, Plus, Search, X, Check, ChevronRight, ChevronDown, ShieldCheck, Wallet, LayoutDashboard, FileText, Users, SlidersHorizontal, Activity, Settings, Command, CircleHelp, Clock3, CheckCircle2, CircleAlert, Layers3, LogOut, Pause, Play, ExternalLink, LoaderCircle, RefreshCw, ReceiptText, LockKeyhole, PanelRightClose, Menu, Link, Send, CreditCard, FolderOpen, CircleDot, MessageSquare, Upload } from 'lucide-react';
import '@fontsource-variable/manrope';
import './style.css';
import './responsive-fixes.css';
import './koaspend.css';
import { Brand } from './Brand';
import {TeamConsole,ProposalCard} from './Workspace';
import {TestnetPanel, getTestnetStatus, type TestnetStatus, type PaymentStep} from './Testnet';
import {OwnerSetup, type SetupAction} from './OwnerSetup';
import { pagePath, projectRequestsPath, readRoute, requestPath, type Page } from './routes';
import type { SpendRequest, Person, Policy, Project, Task, Supplier, Event, Check as PolicyCheck } from '../server/domain';

type RequestItem = SpendRequest & { checks: PolicyCheck[]; paymentProgress?: {canCheck:boolean;label:string;detail:string} };
type Draft = { draftId?: string; supplierName?: string; title: string; taskId: string; supplierId: string; category: string; amount: string; purpose: string; evidenceUrl: string };
type ChatMessage = { repeatOf?: string; dismissed?: boolean; id: string; role: string; text: string; model?: string; showHelp?: boolean; draftUnavailable?: boolean; draft?: Draft | null; proposals?: any[]; sources?: {id:string;title:string}[] };
type MemberRecord = Person & {weeklySpent:number; weeklyResetAt:string};
type Data = { paymentHistory?: Pick<SpendRequest,'requesterId'|'amount'|'mode'|'status'|'receipt'|'committedAt'>[]; messages: ChatMessage[]; person: MemberRecord; people: MemberRecord[]; projects: (Project & { committed: number })[]; tasks: Task[]; suppliers: Supplier[]; policy: Policy; requests: RequestItem[]; events: Event[]; categories: string[]; ai: { provider: string | null; connected: boolean; model: string | null; lastChecked: string | null; message: string }; integrations: { payments: string; wallet: boolean; velo: boolean; noir: boolean; sampleWorkspace: boolean } };
const amount = (n: number) => new Intl.NumberFormat('en-US', { maximumFractionDigits: 7 }).format(n / 1e7);
const relative = (date: string) => { const m = Math.floor((Date.now() - new Date(date).getTime()) / 60000); return m < 1 ? 'Just now' : m < 60 ? `${m}m ago` : m < 1440 ? `${Math.floor(m / 60)}h ago` : new Date(date).toLocaleDateString('en', { month: 'short', day: 'numeric' }); };
const statusLabels: Record<string, string> = { needs_review: 'Needs review', analyzing: 'Reviewing', paid: 'Paid', blocked: 'Blocked by policy', authorized: 'Payment pending', payment_failed: 'Payment failed', declined: 'Declined', cancelled: 'Cancelled' };
async function api<T = any>(path: string, init: RequestInit = {}): Promise<T> {
  const r = await fetch(`/api${path}`, { ...init, headers: { 'content-type': 'application/json', 'x-allowance-client': 'local-prototype', ...init.headers } });
  const data = await r.json(); if (!r.ok) throw new Error(data.error || 'Something went wrong. Try again.'); return data;
}
function Avatar({ person, small = false }: { person?: Person; small?: boolean }) { return <span className={`avatar ${small ? 'small' : ''} ${person?.id || ''}`}>{person?.initials || 'KS'}</span>; }
function Badge({ status, mode }: { status: string; mode?: string }) { return <span className={`badge ${status}`}>{status === 'analyzing' ? <LoaderCircle size={12} className="spin"/> : status === 'paid' ? <Check size={12}/> : status === 'blocked' ? <LockKeyhole size={11}/> : <span className="badge-dot"/>}{status==='paid'?(mode==='testnet'?'Paid on Testnet':'Paid in demo'):(statusLabels[status] || status)}</span>; }
function Modal({ title, subtitle, onClose, children, wide = false }: { title: string; subtitle?: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const active = document.activeElement as HTMLElement; ref.current?.showModal(); return () => active?.focus(); }, []);
  return <dialog ref={ref} aria-label={title} className={`modal ${wide ? 'wide' : ''}`} onCancel={onClose} onClick={e => { if (e.target === ref.current) onClose(); }}><div className="modal-head"><div><h2>{title}</h2>{subtitle && <p>{subtitle}</p>}</div><button className="icon-btn" aria-label="Close dialog" onClick={onClose}><X size={20}/></button></div>{children}</dialog>;
}

const primaryNav = [
  { name: 'Overview', icon: LayoutDashboard },
  { name: 'Requests', icon: FileText },
  { name: 'Assistant', icon: MessageSquare },
  { name: 'Projects', icon: Layers3 },
] as const;

function App() {
  const [data, setData] = useState<Data | null>(null);
  const activeRole = useRef<Person['role'] | null>(null);
  const [route, setRoute] = useState(() => readRoute(window.location.pathname, window.location.search));
  const memberRouteDenied = data?.person.role === 'member' && !primaryNav.some(item => item.name === route.page);
  const { page, requestId: selected, projectId } = memberRouteDenied ? { page: 'Overview' as const } : route;
  const projectFilter = projectId ?? '';
  const [startupState, setStartupState] = useState<StartupState>('connecting');
  const [startupAttempt, setStartupAttempt] = useState(0);
  const [filter, setFilter] = useState('all'), [search, setSearch] = useState('');
  const [modal, setModal] = useState<'new' | 'identity' | 'help' | 'people' | 'projects' | 'tasks' | 'suppliers' | null>(null), [error, setError] = useState(''), [toast, setToast] = useState(''), [mobileNav, setMobileNav] = useState(false);
  const [busy, setBusy] = useState('');
  const [paymentStep, setPaymentStep] = useState<PaymentStep>();
  const [draft, setDraft] = useState<Draft | null>(null);
  async function load() {
    const role = activeRole.current;
    try {
      const next = await api<Data>('/bootstrap');
      if (role && role === activeRole.current && next.person.role === role) {
        setData(next);
        setError('');
      } else if (role === activeRole.current) {
        activeRole.current = null;
        setData(null);
      }
    } catch (e) {
      if (role !== activeRole.current) return;
      if ((e as Error).message.includes('Sign in to continue')) {
        activeRole.current = null;
        setData(null);
      } else setError((e as Error).message);
    }
  }
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    setStartupState('connecting');
    const timer = window.setTimeout(() => controller.abort(), 90000);
    void restoreStartupSession<Data>(controller.signal).then(next => {
      if (!active) return;
      if(next){activeRole.current = next.person.role;setData(next);}
      setStartupState('ready');
    }).catch(() => {if(active)setStartupState('error');}).finally(()=>window.clearTimeout(timer));
    return () => {active=false;controller.abort();window.clearTimeout(timer);};
  }, [startupAttempt]);
  useEffect(() => {
    if (data || startupState !== 'ready') return;
    const target = new URL('/', window.location.origin);
    target.searchParams.set('account', 'signin');
    const current = window.location.pathname + window.location.search;
    if (current !== '/workspace') target.searchParams.set('next', current + window.location.hash);
    window.location.replace(target.href);
  }, [data, startupState]);
  useEffect(() => {
    if (!memberRouteDenied) return;
    window.history.replaceState(null, '', pagePath('Overview'));
    setRoute({ page: 'Overview' });
  }, [memberRouteDenied]);

  useEffect(() => {
    function restoreRoute() {
      setRoute(readRoute(window.location.pathname, window.location.search));
      setMobileNav(false);
      setSearch('');
      setFilter('all');
      setModal(null);
    }
    window.addEventListener('popstate', restoreRoute);
    return () => window.removeEventListener('popstate', restoreRoute);
  }, []);
  useEffect(() => { const timer = setInterval(() => { if (data) void load(); }, data?.requests.some(r => r.status === 'analyzing') ? 2000 : 15000); return () => clearInterval(timer); }, [!!data, data?.requests.some(r => r.status === 'analyzing')]);
  const pendingPayments = JSON.stringify(data?.requests.filter(r => r.paymentProgress?.canCheck).map(r => r.id) || []);
  useEffect(() => {
    const ids: string[] = JSON.parse(pendingPayments);
    if (!ids.length) return;
    let next = 0, active = true, checking = false;
    const check = async () => {
      if (checking || document.hidden) return;
      checking = true;
      try {
        const result = await api<{updated:boolean}>(`/requests/${encodeURIComponent(ids[next++ % ids.length])}/payment-status`, { method: 'POST' });
        if (active && result.updated) await load();
      } catch { /* A temporary outage will be checked again on the next pass. */ }
      finally { checking = false; }
    };
    void check();
    const timer = setInterval(() => void check(), 15000);
    return () => { active = false; clearInterval(timer); };
  }, [pendingPayments]);
  useEffect(() => { if (toast) { const t = setTimeout(() => setToast(''), 5000); return () => clearTimeout(t); } }, [toast]);
  useEffect(() => { const handler = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key === 'k') { e.preventDefault(); document.getElementById('global-search')?.focus(); } }; window.addEventListener('keydown', handler); return () => window.removeEventListener('keydown', handler); }, []);
  async function run(label: string, action: () => Promise<unknown>, success?: string) { setBusy(label); setError(''); try { await action(); await load(); if (success) setToast(success); } catch (e) { setError((e as Error).message); } finally { setBusy(''); } }
  const owner = data?.person.role === 'owner';
  const assistantLabel = owner ? 'Workspace Assistant' : 'Purchase Assistant';
  const setupAssistant = owner && route.setupAssistant;
  const assistantTitle = setupAssistant ? 'Workspace Setup Assistant' : assistantLabel;
  const workspaceNav = [
    { name: 'Team', icon: Users },
    { name: 'Spending policy', icon: SlidersHorizontal },
    { name: 'Activity', icon: Activity },
  ] as const;
  const connectionsNav = { name: 'Connections', icon: Settings } as const;
  const project = data?.projects.find(p => p.id === projectId);
  const request = data?.requests.find(r => r.id === selected && (!projectId || (project && r.projectId === projectId)));
  const reviewCount = data?.requests.filter(r => r.status === 'needs_review').length || 0;
  const payments = [...(data?.requests ?? []), ...(data?.paymentHistory ?? [])];
  const paidTestnet = payments.reduce((sum,r)=>sum+(r.status==='paid' && r.mode==='testnet' ? r.amount : 0),0) ?? 0;
  const paidDemo = payments.reduce((sum,r)=>sum+(r.status==='paid' && r.mode==='simulated' ? r.amount : 0),0) ?? 0;
  const reservedAmount = data?.requests.reduce((sum, r) => sum + (r.status === 'authorized' ? r.amount : 0), 0) ?? 0;
  const totalBudget = data?.projects.reduce((a, p) => a + Math.min(p.budget, data.policy.projectLimit), 0) || 0;
  useMobilePanel(mobileNav,'#workspace-navigation',760,()=>setMobileNav(false));
  useMobilePanel(!!request,'.detail-pane',1040,()=>go(project ? projectRequestsPath(project.id) : pagePath('Requests'),true),true);
  const taskSetup = !data?.projects.some(p=>p.active) ? 'projects' : !data.people.some(p=>p.active && p.role==='member') ? 'people' : 'tasks';
  function go(path: string, replace = false) {
    if (window.location.pathname + window.location.search !== path) {
      if (replace) window.history.replaceState(null, '', path);
      else window.history.pushState(null, '', path);
      const next = readRoute(window.location.pathname, window.location.search);
      if (next.page !== route.page) window.scrollTo({top:0,behavior:'instant'});
      setRoute(next);
    }
    setMobileNav(false);
  }
  function navigate(name: Page) {
    go(pagePath(name));
    setSearch('');
    setFilter('all');
  }
  function showProject(id: string) {
    setSearch('');
    setFilter('all');
    go(projectRequestsPath(id));
  }
  function showRequest(id: string, project?: string) {
    go(requestPath(id, project));
  }

  function askForSetup(prompt: string) {
    sessionStorage.setItem('assistant-prefill', prompt);
    go(pagePath('Assistant') + '?mode=setup');
  }
  function openSetup(action: SetupAction) {
    if (action === 'policy') navigate('Spending policy');
    else if (action === 'team') navigate('Team');
    else if (action === 'people' || action === 'projects' || action === 'tasks' || action === 'suppliers') setModal(action==='tasks' ? taskSetup : action);
    else {
      setPaymentStep(action);
      navigate('Connections');
    }
  }



  if (!data) return <main className="workspace-opening" id="main">
    <p>{startupState === 'error' ? 'Your workspace could not be opened.' : 'Opening your workspace…'}</p>
    <ConnectionNotice state={startupState} retry={()=>setStartupAttempt(value=>value+1)}/>
  </main>;

  function renderNavItem({ name, icon: Icon }: typeof primaryNav[number] | typeof workspaceNav[number] | typeof connectionsNav) {
    return <button key={name} aria-current={page === name ? 'page' : undefined} className={page === name ? 'active' : ''} onClick={() => navigate(name)}>
      <Icon size={18} aria-hidden="true"/>
      <span>{name === 'Assistant' ? 'Ask Koa' : name}</span>
      {name === 'Requests' && reviewCount > 0 && <span className="nav-count">{reviewCount}</span>}
    </button>;
  }

  return <><a className="skip-link" href="#main">Skip to main content</a><div className={`shell ${owner ? 'owner-dashboard' : 'member-dashboard'} ${request ? 'has-detail' : ''}`}>
    {mobileNav && <button type="button" className="workspace-nav-backdrop" aria-label="Close navigation" onClick={() => setMobileNav(false)}/>}
    <aside aria-label="Workspace navigation" id="workspace-navigation" className={`sidebar ${mobileNav ? 'open' : ''}`}>
      <div className="sidebar-brand-row">
        <Brand/>
        <button className="icon-btn mobile-menu" aria-label="Close navigation" onClick={() => { setMobileNav(false); document.getElementById('workspace-menu')?.focus(); }}><X size={20}/></button>
      </div>
      <div className="nav-label">Workspace</div>
      <nav aria-label={owner ? 'Main navigation' : 'Member navigation'}>
        {primaryNav.map(renderNavItem)}
        {owner && <div className="nav-label manage-label">Manage</div>}
        {owner && workspaceNav.map(renderNavItem)}
        {owner && renderNavItem(connectionsNav)}
      </nav>
      <div className="sidebar-bottom">
        <button className="role-pocket" onClick={()=>{
          if(owner) {navigate('Requests');setFilter('needs_review');} else navigate('Overview');
        }}><span>{owner ? 'Review queue' : 'Weekly allowance'}</span><strong>{owner ? reviewCount+' pending' : data.person.weeklyBudget===undefined ? 'Project limits apply' : amount(Math.max(0,data.person.weeklyBudget-data.person.weeklySpent))+' XLM left'}</strong><ArrowRight size={15}/></button>
        <button className="bottom-link" onClick={() => {setMobileNav(false);setModal('help');}}><CircleHelp size={18}/>How it works</button>
        <button className="profile" onClick={() => setModal('identity')}>
          <Avatar person={data.person} small/>
          <span>{data.person.name}<small>{owner ? 'Business owner' : 'Team member'}</small></span>
          <ChevronDown size={14} aria-hidden="true"/>
        </button>
      </div>
    </aside>
    <div className="app-body"><header className="topbar">
      <div className="breadcrumbs">
        <button id="workspace-menu" className="icon-btn mobile-menu" aria-label="Toggle navigation" aria-expanded={mobileNav} aria-controls="workspace-navigation" onClick={() => setMobileNav(!mobileNav)}><Menu size={20}/></button>
        <span>{data.integrations.sampleWorkspace ? 'Sample workspace' : 'Workspace'}</span><ChevronRight size={13} aria-hidden="true"/>
        <strong>{page === 'Assistant' ? assistantTitle : page}</strong>
      </div>
      <div className="top-actions">
        <div className="search-box" role="search">
          <Search size={15} aria-hidden="true"/>
          <input type="text" role="searchbox" enterKeyHint="search" id="global-search" aria-label="Search requests" placeholder="Search requests" value={search} onChange={e => { if (page !== 'Requests') navigate('Requests'); setSearch(e.target.value); }}/>
          <kbd>Ctrl K</kbd>
        </div>
        <span className="local-label"><CircleDot size={12} aria-hidden="true"/>Stellar Testnet</span>
      </div>
    </header>
    {error && <div role="alert" className="error-banner floating-error"><CircleAlert size={18}/><span>{error}</span><button className="icon-btn" onClick={() => setError('')} aria-label="Dismiss error"><X size={16}/></button></div>}
    <div className="workspace-body"><main className="main-content" tabIndex={-1} id="main">
      {page === 'Overview' && <>
        <div className="page-heading overview-heading"><div><h1>{owner ? 'Spending overview' : `Hi, ${data.person.name.split(' ')[0]}.`}</h1><p>{owner ? 'Your team’s budget and purchases at a glance.' : 'Your allowance, requests and assigned work.'}</p></div>
          <button className="primary-btn" onClick={() => { setDraft(null); if(owner) navigate('Assistant'); else setModal('new'); }}>{owner ? <MessageSquare size={17}/> : <Plus size={17}/>}{owner ? 'Ask Koa' : 'New request'}</button>
        </div>
        <div className="overview-pair">
          <section className="budget-board" aria-label={owner ? 'Project budgets' : 'Your allowance'}>
            <img src="/story/assets/wallet.webp" alt="" className="budget-art"/>
            <h2>{owner ? 'Available across projects' : data.person.weeklyBudget === undefined ? 'Weekly allowance' : 'Available this week'}</h2>
            <div className="budget-figure">{owner ? amount(data.projects.reduce((sum,p) => sum + Math.max(0, Math.min(p.budget,data.policy.projectLimit)-p.committed),0)) : data.person.weeklyBudget === undefined ? 'No weekly cap' : amount(Math.max(0,data.person.weeklyBudget-data.person.weeklySpent))} {(owner || data.person.weeklyBudget !== undefined) && <small>XLM</small>}</div>
            <p>{owner ? amount(totalBudget)+' XLM allocated across '+data.projects.length+' projects' : data.person.weeklyBudget === undefined ? 'Project and purchase limits still apply.' : 'Resets Monday at midnight in Manila'}</p>
            {!owner && <small className="totals-scope">All-time purchases</small>}<dl aria-label="All-time purchase totals"><div><dt>Reserved</dt><dd>{amount(reservedAmount)} XLM</dd></div><div><dt>Paid on Testnet</dt><dd>{amount(paidTestnet)} XLM</dd></div>{paidDemo>0 && <div><dt>Paid in demo</dt><dd>{amount(paidDemo)} XLM</dd></div>}</dl>
          </section>
          <section className="work-inbox">{owner ? <ReviewQueue data={data} open={showRequest} all={() => {navigate('Requests');setFilter('needs_review');}}/> : <><div className="section-head"><h2>Assigned to you</h2><FolderOpen size={20}/></div>{data.tasks.filter(t=>t.active && t.assigneeId===data.person.id).slice(0,2).map(t=><div className="inbox-task" key={t.id}><strong>{t.title}</strong><small>{data.projects.find(p=>p.id===t.projectId)?.name}</small></div>)}{!data.tasks.some(t=>t.active && t.assigneeId===data.person.id) && <p>Ask your owner to assign a project task before your first purchase.</p>}<button className="text-btn" onClick={()=>navigate('Projects')}>See assigned work <ArrowRight size={14}/></button></>}</section>
        </div>
        {owner && <OwnerSetup data={data} open={openSetup} ask={askForSetup}/>}
        <div className="section-head"><h2>{owner ? 'Recent requests' : 'Your requests'}</h2><button className="text-btn" onClick={() => navigate('Requests')}>All requests <ArrowRight size={15}/></button></div>
        <RequestTable data={data} requests={data.requests.slice(0, 5)} selected={selected} onSelect={id => showRequest(id)}/>
        <details className="workspace-fold"><summary>{owner ? 'Payment and team details' : 'Spending details'}</summary>
          <SpendingMonitor data={data} openEscrow={() => openSetup('escrow')}/>
          {owner && data.people.some(person => person.role === 'member') && <TeamSpending data={data}/>}
        </details>
      </>}
      {page === 'Requests' && <>{projectId && !project ? <p role="status">Project unavailable.</p> : selected && !request ? <p role="status">Request unavailable.</p> : null}<div className="page-heading"><div><h1>{project ? project.name + ' requests' : 'Requests'}</h1><p>{owner ? 'Review team purchases and track payments.' : 'Track your requests from submission to payment.'}</p></div>{owner && <ManageDrafts data={data} refresh={load}/>}{!owner && <button className="primary-btn" onClick={() => { setDraft(null); setModal('new'); }}><Plus size={17}/>New request</button>}</div><div className="filter-bar"><div className="tabs" role="group" aria-label="Request status">{[['all', 'All requests'], ['needs_review', 'Needs review'], ['paid', 'Completed'], ['blocked', 'Blocked'], ['declined','Declined'], ['authorized','Payment pending']].map(([id, label]) => <button key={id} aria-pressed={filter===id} className={filter === id ? 'active' : ''} onClick={() => setFilter(id)}>{label}{id === 'needs_review' && <span>{reviewCount}</span>}</button>)}</div><select aria-label="Filter by project" value={projectFilter} onChange={e => e.target.value ? showProject(e.target.value) : navigate('Requests')}><option value="">All projects</option>{data.projects.map(p => <option value={p.id} key={p.id}>{p.name}</option>)}</select></div><RequestTable data={data} requests={data.requests.filter(r => (filter === 'all' || r.status === filter) && (!projectFilter || r.projectId === projectFilter) && `${r.title} ${r.id} ${r.purpose}`.toLowerCase().includes(search.toLowerCase()))} selected={selected} onSelect={id => showRequest(id, project?.id)}/>{!projectId && <RetainedReceipts data={data}/>}</>}
      {page === 'Assistant' && <AssistantPage data={data} title={assistantTitle} onDraft={d => { setDraft(d); setModal('new'); }} refresh={load} openSetup={openSetup} onHelp={() => setModal('help')} onRequest={id => { setSearch(''); setFilter('all'); showRequest(id); }}/> }
      {page === 'Projects' && <><div className="page-heading"><div><h1>Projects</h1><p>{owner ? 'Manage project budgets and assign work.' : 'Find your assignments and related purchases.'}</p></div>{owner && <button className="primary-btn" onClick={() => setModal('projects')}><Plus size={16}/>New project</button>}</div><div className="project-grid large">{!data.projects.length && <p className="empty-state">{owner ? 'Create your first project to allocate a budget.' : 'Your projects appear when your owner assigns work.'}</p>}{data.projects.map((p, i) => <ProjectCard key={p.id} p={p} i={i} data={data} onClick={() => showProject(p.id)} saved={async()=>{await load();setToast('Project updated.');}}/>)}</div><div className="section-head"><h2>Assigned work</h2>{owner && <button className="secondary-btn" onClick={() => setModal(taskSetup)}><Plus size={14}/>{taskSetup==='projects' ? 'Create a project first' : taskSetup==='people' ? 'Add a member first' : 'Assign task'}</button>}</div><div className="surface-list assigned-work">{!data.tasks.length && <p className="empty-state">{owner ? 'Assign a task so a member can request a purchase.' : 'Ask your owner to assign your first task.'}</p>}{data.tasks.map(t => <div className="task-row" key={t.id}><span className="task-mark"><FolderOpen size={19}/></span><span><strong>{t.title}</strong><p>{t.description}</p><small>{data.projects.find(p => p.id === t.projectId)?.name}</small></span><small className="task-assignee">{data.people.find(p => p.id === t.assigneeId)?.name}</small></div>)}</div></>}
      {page === 'Team' && <TeamConsole data={data} refresh={load} add={()=>setModal('people')} ask={text=>{sessionStorage.setItem('assistant-prefill',text);navigate('Assistant');}}/>}
      {page === 'Spending policy' && <PolicyPage data={data} busy={busy} addSupplier={() => setModal('suppliers')} approveSupplier={id => run('supplier', () => api('/suppliers/' + encodeURIComponent(id) + '/approve', { method: 'POST' }), 'Supplier approved.')} saveQuoteHosts={(id,hosts)=>run('supplier',()=>api('/suppliers/'+encodeURIComponent(id)+'/quote-websites',{method:'PUT',body:JSON.stringify({hosts})}),'Quote websites saved.')} save={p => run('policy', () => api('/policy', { method: 'PUT', body: JSON.stringify(p) }), 'Spending policy saved. New decisions use these rules.')}/>}
      {page === 'Activity' && <><div className="page-heading"><div><h1>Activity</h1><p>Requests, decisions, and payments in one timeline.</p></div>{owner && <a className="secondary-btn" href="/api/export" download><ArrowDownToLine size={15}/>Export expenses</a>}</div><ActivityList data={data} onSelect={id => { setSearch(''); setFilter('all'); showRequest(id); }}/></>}
      {page === 'Connections' && <Connections data={data} busy={busy} test={() => run('ai', () => api('/ai/test', { method: 'POST' }), 'Assistant connection verified.')}>
        {owner && <TestnetPanel data={data} focus={paymentStep} addSupplier={() => setModal('suppliers')}/>}
      </Connections>}
    </main>{request && ['Overview', 'Requests'].includes(page) && <RequestDetail refresh={load} data={data} request={request} busy={busy} close={() => go(project ? projectRequestsPath(project.id) : pagePath('Requests'), true)} action={(a, note) => run('decision', () => api(`/requests/${request.id}/${request.mode==='testnet'&&a==='approve'?'testnet':'decision'}`, { method: 'POST', body: JSON.stringify({ action: a, note }) }), a === 'approve' ? (request.mode==='testnet'?'Testnet operation updated. Check settlement status.':'Testnet payments use the authorized wallet.') : 'Request declined.')} retry={() => run('review', () => api(`/requests/${request.id}/review`, { method: 'POST' }))} cancel={() => run('cancel', () => api(`/requests/${request.id}/cancel`, { method: 'POST' }), 'Request cancelled.')}/>}</div></div>
    {toast && <div className="toast" role="status"><CheckCircle2 size={18}/>{toast}<button aria-label="Dismiss notification" onClick={() => setToast('')}><X size={15}/></button></div>}
    {modal && ['people','projects','tasks','suppliers'].includes(modal) && <SetupRecord kind={modal} data={data} close={() => setModal(null)} saved={async () => { await load(); setModal(null); setToast('Workspace updated.'); }}/>}
    {modal === 'identity' && <Modal title="Your verified session" onClose={()=>setModal(null)}><p>Signed in as <strong>{data.person.name}</strong> · {data.person.title}</p><p>Sign-in email: {data.person.email}</p><button className="secondary-btn" onClick={async()=>{try { await api('/session',{method:'DELETE'}); window.location.replace('/'); } catch (e) { setError((e as Error).message); setModal(null); }}}>Sign out</button></Modal>}
    {modal === 'new' && <NewRequest data={data} initial={draft} close={() => { setDraft(null); setModal(null); }} created={async id => { setModal(null); setSearch(''); setFilter('all'); await load(); showRequest(id); setToast('Request saved. We’re checking the details.'); }}/ >}
    {modal === 'help' && <Modal title="How spending works" onClose={()=>setModal(null)}>
      <ol className="spending-guide">
        <li><img src="/story/assets/draft.webp" alt=""/><div><h3>{owner ? 'A teammate asks' : 'Ask for what you need'}</h3><p>{owner ? 'Each purchase starts with a task, a supplier and a price.' : 'Choose an assigned task and enter the price. Koa can help draft it.'}</p></div></li>
        <li><img src="/story/assets/shield.webp" alt=""/><div><h3>Koa checks the rules</h3><p>{data.policy.paused ? 'Spending is paused in this workspace.' : data.policy.autoTestnet ? 'Eligible purchases up to '+amount(data.policy.autoLimit)+' XLM can move automatically. Others need review or get declined.' : 'Automatic payments are off. The owner reviews eligible requests. Out-of-scope purchases can be declined.'}</p></div></li>
        <li><img src="/story/assets/receipt.webp" alt=""/><div><h3>Follow the purchase</h3><p>Open the request to see the decision, payment status and receipt when it’s paid.</p></div></li>
      </ol>
      <div className="guide-footer"><button className="primary-btn" onClick={()=>{
        if(owner) {setModal(null);navigate('Spending policy');}
        else {setDraft(null);setModal('new');}
      }}>{owner ? 'View spending policy' : 'Start a request'} <ArrowRight size={16}/></button></div>
    </Modal>}
  </div></>;
}

function ErrorMessage({ message }: { message: string }) { const ref = useRef<HTMLDivElement>(null); useEffect(() => { if (message) ref.current?.focus(); }, [message]); return <div ref={ref} tabIndex={-1} role="alert" className="error-banner">{message}</div>; }

function ReviewQueue({ data, open, all }: { data: Data; open: (id: string) => void; all: () => void }) {
  const pending = data.requests.filter(request => request.status === 'needs_review');
  if (!pending.length) return <><h2>Needs your review</h2><p className="review-clear"><CheckCircle2 size={18}/>You’re caught up.</p><button className="text-btn" onClick={all}>View review queue <ArrowRight size={14}/></button></>;
  return <section className="review-queue" aria-labelledby="review-queue-title">
    <div className="section-head">
      <h2 id="review-queue-title">Needs your review <span>{pending.length}</span></h2>
      {pending.length > 3 && <button className="text-btn" onClick={all}>View all {pending.length}<ArrowRight size={14}/></button>}
    </div>
    {pending.slice(0, 3).map(request => <button key={request.id} className="review-item" onClick={() => open(request.id)}>
      <span><strong>{request.title}</strong>
        <small>{data.people.find(person => person.id === request.requesterId)?.name || 'Team member'} · {amount(request.amount)} XLM</small>
        {request.reasons[0] && <span>{request.reasons[0]}</span>}
      </span>
      <ChevronRight size={18} aria-hidden="true"/>
    </button>)}
  </section>;
}

function TeamSpending({ data }: { data: Data }) {
  const paidByMember = new Map<string, number>();
  for (const request of [...data.requests, ...(data.paymentHistory ?? [])]) {
    if (request.status === 'paid' && request.mode === 'testnet') {
      paidByMember.set(request.requesterId, (paidByMember.get(request.requesterId) || 0) + request.amount);
    }
  }
  const members = data.people.filter(person => person.role === 'member');
  const top = members.filter(person => paidByMember.has(person.id))
    .sort((a, b) => paidByMember.get(b.id)! - paidByMember.get(a.id)!)[0];
  const capped = members.flatMap(person =>
    person.active && person.weeklyBudget && person.weeklyBudget > 0 && person.weeklySpent > 0
      ? [{person, ratio: person.weeklySpent / person.weeklyBudget, left: Math.max(0, person.weeklyBudget - person.weeklySpent)}]
      : []
  ).sort((a, b) => b.ratio - a.ratio)[0];
  return <section className="team-spending" aria-label="Team spending">
    <div><h3>Most paid on Testnet</h3><strong>{top?.name || 'No payments yet'}</strong>
      {top && <p>{amount(paidByMember.get(top.id)!)} XLM paid across all projects</p>}
    </div>
    <div><h3>Closest to weekly limit</h3><strong>{capped?.person.name || 'No weekly allowance in use'}</strong>
      {capped && <p>{amount(capped.left)} XLM left · {Math.round(capped.ratio * 100)}% committed</p>}
    </div>
  </section>;
}

function SpendingMonitor({data,openEscrow}:{data:Data;openEscrow:()=>void}) {
  const owner=data.person.role==='owner';
  const [chain,setChain]=useState<TestnetStatus|null>(null);
  const [unavailable,setUnavailable]=useState(false);
  useEffect(()=>{
    if(!owner)return;
    let active=true;
    void getTestnetStatus().then(value=>{if(active)setChain(value);}).catch(()=>{if(active)setUnavailable(true);});
    return ()=>{active=false;};
  },[owner,data.requests]);
  const sum=(status:SpendRequest['status'],mode:SpendRequest['mode'])=>amount([...data.requests,...(data.paymentHistory ?? [])].reduce((n,r)=>n+(r.status===status&&r.mode===mode?r.amount:0),0));
  const check=chain?.checks;
  const expiry=check?.policy?.expiresAt;
  const confirmed=check&&!check.error&&check.deviceOwner===chain?.owner;
  const weekly=data.person.weeklyBudget;
  return <section className="spending-monitor" aria-labelledby="spending-monitor-title">
    <div className="section-head"><div><h2 id="spending-monitor-title">{owner?'Spending and escrow':'Your spending limits'}</h2><p>{owner?'Track confirmed payments, pending requests, and the last checked escrow balance.':'Paid and pending purchases count toward your weekly cap.'}</p></div>{owner&&<button className="text-btn" onClick={openEscrow}>Manage escrow <ArrowRight size={15}/></button>}</div>
    <dl className="spending-monitor-grid">
      <div><dt>Paid on Testnet</dt><dd>{sum('paid','testnet')} XLM</dd><small>{sum('authorized','testnet')} XLM pending</small></div>
      {owner ? <>
        <div><dt>Noir escrow</dt><dd>{confirmed&&check.escrow!==undefined?amount(Number(check.escrow))+' XLM':unavailable?'Unavailable':chain?.owner?'Check on Testnet':chain?'No active wallet':'Loading'}</dd>{check?.checkedAt&&<small>Last checked {new Date(check.checkedAt).toLocaleString()}</small>}</div>
        <div><dt>Agent authorization</dt><dd>{confirmed&&check.policy?(expiry?Date.parse(expiry)<=Date.now()?'Expired':new Date(expiry).toLocaleDateString():'No expiry'):'Not verified'}</dd>{expiry&&<small>{new Date(expiry).toLocaleString()}</small>}</div>
      </> : <div><dt>Weekly allowance left</dt><dd>{weekly===undefined?'No weekly cap':amount(Math.max(0,weekly-data.person.weeklySpent))+' XLM'}</dd>{weekly!==undefined&&<small>Resets Monday at midnight, Manila time</small>}</div>}
    </dl>
  </section>;
}

function RequestTable({ data, requests, selected, onSelect }: { data: Data; requests: RequestItem[]; selected?: string; onSelect: (id: string) => void }) {
  return <div className="request-table"><div className="table-head"><span>Request / team member</span><span>Amount</span><span>Status</span><span/></div>{requests.length ? requests.map(r => <button key={r.id} className={`request-row ${selected === r.id ? 'selected' : ''}`} onClick={() => onSelect(r.id)}><span className="request-name"><span className={`request-icon ${r.category === 'Software' ? 'software' : ''}`}>{r.category === 'Software' ? <Command size={17}/> : r.category === 'Equipment' ? <CreditCard size={17}/> : <Layers3 size={17}/>}</span><span><strong>{r.title}</strong><small>{data.people.find(p => p.id === r.requesterId)?.name || 'Team member'}<span> / </span>{data.projects.find(p => p.id === r.projectId)?.name}</small></span></span><span className="table-amount">{amount(r.amount)}<small>XLM</small></span><Badge status={r.status} mode={r.mode}/><ChevronRight className="row-chevron" size={15}/></button>) : <div className="empty-state"><FileText size={30}/><h3>{data.requests.length ? 'No matching requests' : 'No requests yet'}</h3><p>{data.requests.length ? 'Try a different project, status or search.' : data.person.role === 'owner' ? 'Purchases appear here when a team member submits a request.' : 'Use New request to ask for something for your assigned work.'}</p></div>}</div>;
}
type BudgetProject = Data['projects'][number];

function ProjectCard({ p, i, data, onClick, saved }: {
  p: BudgetProject; i:number; data:Data; onClick:()=>void; saved:()=>Promise<void>;
}) {
  const [editing,setEditing]=useState(false);
  const tasks = data.tasks.filter(t=>t.active && t.projectId===p.id);
  const cap = Math.min(p.budget,data.policy.projectLimit);
  const canEdit = data.person.role==='owner' && p.active;
  return <>
    <article className={`project-card project-${i}`}>
      <div className="project-card-top"><span className="project-monogram">{i % 2 === 0 ? <FolderOpen size={21}/> : <Layers3 size={21}/>}</span><ArrowUpRight size={17}/></div>
      <h3>{p.name}</h3>
      <small className="project-assignments">{tasks.length} active {tasks.length===1?'assignment':'assignments'}</small>
      <p>{p.description}</p>
      <div className="project-budget"><strong>{amount(Math.max(0, cap - p.committed))} <small>XLM left</small></strong>
        <span>{amount(p.committed)} of {amount(cap)} XLM committed</span>
      </div>
      <div className="progress"><span style={{width:Math.min(100,p.committed/Math.max(1,cap)*100)+'%'}}/></div>
      <div className="project-links">
        <button className="project-route" type="button" onClick={onClick} aria-label={'View requests for '+p.name}>View requests <ArrowRight size={14}/></button>
        {canEdit && <button className="project-edit" type="button" onClick={()=>setEditing(true)}><Settings size={15}/>Edit team or budget</button>}
      </div>
    </article>
    {editing && canEdit && <EditProject project={p} tasks={tasks} data={data} close={()=>setEditing(false)} saved={saved}/>}
  </>;
}

function EditProject({project,tasks,data,close,saved}:{
  project:BudgetProject; tasks:Task[]; data:Data; close:()=>void; saved:()=>Promise<void>;
}) {
  const [initial]=useState(project.budget);
  const [budget,setBudget]=useState(String(initial/1e7));
  const [changes,setChanges]=useState<Record<string,{previous:string;assigneeId:string}>>({});
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const members=data.people.filter(person=>person.active && person.role==='member');
  const open=new Set(data.requests.filter(r=>['analyzing','needs_review','blocked','authorized'].includes(r.status)).map(r=>r.taskId));
  const total=Math.round(Number(budget)*1e7);
  const limit=data.policy.projectLimit;
  const assignments=Object.entries(changes).filter(([,v])=>v.previous!==v.assigneeId)
    .map(([taskId,values])=>({taskId,...values}));
  const invalid=project.budget!==initial ? 'The budget changed. Reopen this project for the latest total.'
    : !/^\d{1,6}(\.\d{1,7})?$/.test(budget) || total<=0 ? 'Enter a positive XLM amount with up to seven decimal places.'
    : total!==initial && total<project.committed ? 'The budget must cover '+amount(project.committed)+' XLM already paid or reserved.'
    : total!==initial && total>limit ? 'Above the '+amount(limit)+' XLM project maximum. Update Spending policy first.'
    : assignments.some(a=>open.has(a.taskId)) ? 'Resolve open requests before reassigning work.' : '';
  async function submit(e:React.FormEvent) {
    e.preventDefault();
    if (busy || invalid || (total===initial && !assignments.length)) return;
    setBusy(true);setError('');
    try {
      await api('/projects/'+encodeURIComponent(project.id),{method:'PUT',body:JSON.stringify({expectedBudget:initial,budget,assignments})});
      await saved();close();
    } catch(e) {setError((e as Error).message);setBusy(false);}
  }
  return <Modal title="Edit team or budget" subtitle={project.name} onClose={()=>{if(!busy)close();}}>
    <form className="request-form project-editor" onSubmit={submit}>
      <label>Project budget (XLM)
        <input inputMode="decimal" required value={budget} onChange={e=>{setBudget(e.target.value);setError('');}} aria-describedby="project-budget-help"/>
        <small id="project-budget-help">Enter the new total. The project limit is {amount(limit)} XLM.</small>
      </label>
      <div className="budget-preview" aria-live="polite">
        <span>Paid or reserved<strong>{amount(project.committed)} XLM</strong></span>
        <span>Available after saving<strong>{invalid ? '—' : amount(Math.max(0,Math.min(total,limit)-project.committed))+' XLM'}</strong></span>
      </div>
      {invalid && <p className="form-error" role="alert">{invalid}</p>}
      {tasks.length>0 && <details className="form-disclosure project-assignments-edit">
        <summary>Team assignments ({tasks.length})</summary>
        {tasks.map(t=><label key={t.id}>{t.title}
          <select disabled={busy||open.has(t.id)} value={changes[t.id]?.assigneeId??t.assigneeId}
            onChange={e=>{setChanges({...changes,[t.id]:{previous:changes[t.id]?.previous??t.assigneeId,assigneeId:e.target.value}});setError('');}}>
            {!members.some(m=>m.id===t.assigneeId) && <option value={t.assigneeId} disabled>Inactive member</option>}
            {members.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
          {open.has(t.id) && <small>Resolve open requests before reassigning this task.</small>}
        </label>)}
      </details>}
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="modal-footer">
        <button type="button" className="secondary-btn" disabled={busy} onClick={close}>Cancel</button>
        <button className="primary-btn" disabled={busy||!!invalid||(total===initial&&!assignments.length)}>{busy?'Saving…':'Save changes'}</button>
      </div>
    </form>
  </Modal>;
}

function RequestDetail({ data, request: r, busy, close, action, retry, cancel, refresh }: { refresh: () => Promise<void>; data: Data; request: RequestItem; busy: string; close: () => void; action: (a: string, note: string) => Promise<void>; retry: () => Promise<void>; cancel: () => Promise<void> }) {
  const [note, setNote] = useState(''); const [tab, setTab] = useState('Details');
  useEffect(() => { setNote(''); setTab('Details'); }, [r.id]);
  const requester = data.people.find(p => p.id === r.requesterId); const failed = r.checks.filter(c => !c.pass);
  return <aside className="detail-pane" aria-label={`Details for ${r.title}`}><div className="detail-header"><span>Request details</span><button className="icon-btn" onClick={close} aria-label="Close request details"><PanelRightClose size={19}/></button></div><div className="detail-scroll"><div className="purchase-slip"><div className="detail-id">{r.id}<span>{relative(r.createdAt)}</span></div><h2>{r.title}</h2><Badge status={r.status} mode={r.mode}/><div className="detail-amount">{amount(r.amount)} <span>XLM</span><small>{r.mode==='testnet'?'Stellar Testnet purchase':'Simulated purchase amount'}</small></div></div>

    <div className="requester-line"><Avatar person={requester} small/><span><strong>{requester?.name}</strong><small>{requester?.title}</small></span></div><div className="detail-tabs" role="group" aria-label="Request information">{['Details', 'Policy checks', 'Timeline'].map(t => <button aria-pressed={tab===t} className={tab === t ? 'active' : ''} key={t} onClick={() => setTab(t)}>{t}</button>)}</div>
    {tab === 'Details' && <><dl className="detail-facts"><div><dt>Project</dt><dd>{data.projects.find(p => p.id === r.projectId)?.name}</dd></div><div><dt>Task</dt><dd>{data.tasks.find(t => t.id === r.taskId)?.title}</dd></div><div><dt>Supplier</dt><dd>{data.suppliers.find(s => s.id === r.supplierId)?.name || r.supplierName || 'Not provided'}</dd></div><div><dt>Category</dt><dd>{r.category}</dd></div><div><dt>Policy</dt><dd>Version {r.policyVersion}</dd></div></dl><section className="detail-section"><h3>Why it’s needed</h3><p>{r.purpose}</p></section><section className="detail-section"><h3>Supporting reference</h3>{r.evidenceId && <a className="evidence-link" href={'/api/evidence/'+r.evidenceId} download><FileText size={15}/><span>Download attached evidence<small>Available for the owner to review.</small></span><ArrowDownToLine size={14}/></a>}{r.evidenceUrl ? <a className="evidence-link" href={r.evidenceUrl} target="_blank" rel="noreferrer"><Link size={15}/><span>{new URL(r.evidenceUrl).hostname}<small>Supplied link · not independently verified</small></span><ExternalLink size={13}/></a> : <p>No quote link supplied.</p>}</section>{(r.ai || r.status === 'analyzing') && <section className={`ai-note ${r.ai ? 'reviewed' : ''}`}><div><KoaAvatar size={17}/><strong>{r.status === 'analyzing' ? 'Looking into the details…' : 'Koa’s assessment'}</strong></div><p>{r.ai?.summary || 'Checking the task, purchase purpose, and approved policy.'}</p>{r.ai?.reasoning?.length ? <ul>{r.ai.reasoning.map((s, i) => <li key={i}>{s}</li>)}</ul> : null}{r.ai?.model && <small>{r.ai.model} · {r.ai.provider}</small>}</section>}{r.status==='needs_review' && r.reasons.length>0 && <section className="detail-section"><h3>Why review is needed</h3><ul>{r.reasons.map(reason=><li key={reason}>{reason}</li>)}</ul></section>}{r.ai?.missingInformation.length ? <section className="detail-section"><h3>Information needed</h3><ul>{r.ai.missingInformation.map(s => <li key={s}>{s}</li>)}</ul></section> : null}{r.comment && r.comment !== r.ai?.summary && <section className="detail-section"><h3>Decision note</h3><p>{r.comment}</p></section>}{r.receipt && <details className="receipt-reference"><summary>Receipt reference</summary><code>{r.receipt}</code></details>}</>}
    {tab === 'Policy checks' && <div className="checks-list"><p className="muted">Current rules are checked again before every payment. Evidence presence does not prove authenticity.</p>{r.checks.map(c => <div key={c.label} className={c.pass ? 'check-pass' : 'check-fail'}>{c.pass ? <CheckCircle2 size={17}/> : <CircleAlert size={17}/>}<span><strong>{c.label}</strong><p>{c.detail}</p></span></div>)}</div>}
    {tab === 'Timeline' && <div className="mini-timeline">{data.events.filter(e => e.requestId === r.id).map(e => <div key={e.id}><span className="timeline-dot"/><strong>{e.title}</strong><p>{e.detail}</p><small>{e.actor} · {new Date(e.createdAt).toLocaleString()}</small></div>)}</div>}
    {tab === 'Details' && data.person.role === 'owner' && !['authorized','analyzing'].includes(r.status) &&
      <DeleteRecord key={r.id + r.status + r.updatedAt} record={r} onDeleted={async () => {close(); await refresh();}}/>}
    </div>
    <div className="detail-actions">
      <PurchaseOutcome key={r.id} request={r} events={data.events}/>
      {r.status === 'authorized' && data.person.role === 'owner' &&
        <button className="secondary-btn check-payment" disabled={!!busy} onClick={() => void action('approve', '')}>
          <RefreshCw size={15} className={busy === 'decision' ? 'spin' : ''}/>Check payment status
        </button>}
      {r.status === 'analyzing' && <button className="text-btn" disabled={!!busy} onClick={() => void cancel()}>Cancel request</button>}
      {(r.status === 'needs_review' || r.status === 'blocked') && (data.person.role === 'owner' ? <>
        {r.mode !== 'testnet' && <p>This sample request can be reviewed. Payment authorization requires a Testnet request.</p>}
        <label htmlFor="decision-note">Your decision note</label>
        <textarea id="decision-note" value={note} onChange={e => setNote(e.target.value)} placeholder="Explain the decision for the team…" maxLength={1500}/>
        {failed.length > 0 && <p className="inline-warning"><LockKeyhole size={13}/>Resolve {failed.length} policy check{failed.length > 1 ? 's' : ''} before approving.</p>}
        <div className="decision-buttons">
          <button className="secondary-btn" disabled={!!busy || !note.trim()} onClick={() => void action('decline', note)}>Decline</button>
          <button className="primary-btn" disabled={r.mode !== 'testnet' || !!busy || !note.trim() || failed.length > 0} onClick={() => void action('approve', note)}>
            {busy === 'decision' ? <LoaderCircle size={15} className="spin"/> : <Check size={16}/>}Authorize Testnet payment
          </button>
        </div>
        <button className="text-btn retry" disabled={!!busy} onClick={() => void retry()}><RefreshCw size={13}/>Request assessment</button>
      </> : <>
        <button className="secondary-btn" disabled={!!busy} onClick={() => void retry()}><RefreshCw size={14}/>Retry assessment</button>
        <button className="text-btn" disabled={!!busy} onClick={() => void cancel()}>Cancel request</button>
      </>)}
    </div>
  </aside>;
}

function NewRequest({ data, initial, close, created }: { data: Data; initial?: Draft | null; close: () => void; created: (id: string) => Promise<void> }) {
  const [form, setForm] = useState({ title: '', taskId: data.tasks.find(t => t.assigneeId === data.person.id && t.active)?.id || '', supplierId: '', supplierName: '', category: 'Creative assets', amount: '', purpose: '', evidenceUrl: '', mode:'testnet', ...initial });
  const [attachment, setAttachment] = useState<File | null>(null);
  const [error, setError] = useState(''), [busy, setBusy] = useState(false); const key = useRef(initial?.draftId || crypto.randomUUID());
  const field = (key: keyof typeof form, value: string) => setForm(f => ({ ...f, [key]: value }));
  async function submit(e: React.FormEvent) { e.preventDefault(); setBusy(true); setError(''); try { let evidenceId: string | undefined; if (attachment) { const fileData = await new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result).split(',')[1]); reader.onerror = reject; reader.readAsDataURL(attachment); }); const evidence = await api('/evidence', { method: 'POST', body: JSON.stringify({ name: attachment.name, mime: attachment.type, data: fileData }) }); evidenceId = evidence.id; } const result = await api('/requests', { method: 'POST', body: JSON.stringify({ ...form, evidenceId, idempotencyKey: key.current }) }); await created(result.request.id); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } }
  if (!data.tasks.some(t => t.assigneeId === data.person.id && t.active)) return <Modal title="You need an assigned task" onClose={close}><p>Ask your workspace owner to assign you a project task. You can request a purchase as soon as it appears in Projects.</p><button className="secondary-btn" onClick={close}>Got it</button></Modal>;
  return <Modal title={initial ? "Review purchase request" : "What do you need for the work?"} subtitle={initial ? "Check the details before you submit. You can edit any field." : "A little context helps the right purchase move forward."} onClose={close} wide><form onSubmit={submit} className="request-form"><label>Request title<input required minLength={5} maxLength={120} value={form.title} onChange={e => field('title', e.target.value)} placeholder="e.g. Commercial font license" autoFocus={window.matchMedia('(min-width:761px)').matches}/></label><label>Assigned task<select required value={form.taskId} onChange={e => field('taskId', e.target.value)}>{data.tasks.filter(t => t.assigneeId === data.person.id && t.active).map(t => <option key={t.id} value={t.id}>{t.title}</option>)}</select></label><div className="form-pair"><label>Supplier<select value={form.supplierId} onChange={e => field('supplierId', e.target.value)}><option value="">Other or no supplier yet</option>{data.suppliers.map(s => <option value={s.id} key={s.id}>{s.name}{!s.approved ? ' (unverified)' : ''}</option>)}</select></label><label>Category<select value={form.category} onChange={e => field('category', e.target.value)}>{data.categories.map(c => <option key={c}>{c}</option>)}</select></label></div>{!form.supplierId && <label>Supplier name (optional)<input maxLength={120} value={form.supplierName} onChange={e => field('supplierName', e.target.value)} placeholder="e.g. Adobe Stock"/></label>}<label>Purchase amount<div className="input-unit"><input required inputMode="decimal" value={form.amount} onChange={e => field('amount', e.target.value)} placeholder="0.00"/><span>XLM</span></div><small>Automatic review limit: {amount(data.policy.autoLimit)} XLM. Per request: {amount(data.policy.perRequest)} XLM.</small></label><label>How does it support your task?<textarea required minLength={15} maxLength={3000} rows={3} value={form.purpose} onChange={e => field('purpose', e.target.value)} placeholder="Describe the resource, why you need it, and what it helps deliver."/></label><p><strong>Payment network</strong> · Stellar Testnet</p><label>Quote or purchase link (optional)<input type="url" value={form.evidenceUrl} onChange={e => field('evidenceUrl', e.target.value)} placeholder="https://supplier.example/quote"/><small>{data.policy.requireEvidence ? "You can submit without a link. Your workspace requires a link or attachment before payment." : "Add a link if you have one. KoaSpend does not inspect the linked page."}</small></label><label>Or attach a quote or screenshot<input type="file" accept="image/png,image/jpeg,application/pdf" onChange={e => { const file = e.target.files?.[0] || null; if (file && file.size > 1000000) { setError('Use a file under 1 MB.'); e.target.value = ''; setAttachment(null); } else { setAttachment(file); setError(''); } }}/><small>PNG, JPEG, or PDF under 1 MB. The owner can open the attachment when reviewing your request.</small></label><div className="notice compact"><ShieldCheck size={16}/><p>This request uses your verified member identity and assigned task. Payments use test XLM.</p></div>{error && <ErrorMessage message={error}/>}<div className="modal-footer"><button type="button" className="secondary-btn" onClick={close}>Cancel</button><button className="primary-btn" disabled={busy || !form.taskId}>{busy ? <LoaderCircle size={16} className="spin"/> : <Send size={16}/>}{busy ? "Submitting…" : "Submit request"}</button></div></form></Modal>;
}

function PolicyPage({ data, busy, save, addSupplier, approveSupplier, saveQuoteHosts }: { data: Data; busy: string; addSupplier: () => void; approveSupplier: (id: string) => Promise<void>; saveQuoteHosts:(id:string,hosts:string[])=>Promise<void>; save: (p: unknown) => Promise<void> }) {
  const p = data.policy; const [form, setForm] = useState({ ...p, perRequest: String(p.perRequest / 1e7), autoLimit: String(p.autoLimit / 1e7), projectLimit: String(p.projectLimit / 1e7) });
  const [quoteEdits,setQuoteEdits]=useState<Record<string,string>>({});
  const owner = data.person.role === 'owner'; useEffect(() => { setForm({ ...p, perRequest: String(p.perRequest / 1e7), autoLimit: String(p.autoLimit / 1e7), projectLimit: String(p.projectLimit / 1e7) }); }, [p.version]);
  return <><div className="page-heading"><div><h1>Spending policy</h1><p>{owner && p.version === 1 ? 'Review the suggested limits and team agreement. Keep them or make changes before saving.' : 'Set limits, review purchasing rules and approve suppliers.'}</p></div><span className={'version-chip policy-state'+(p.paused?' paused':'')}><span/>{p.paused?'Spending paused':'Policy active'} · v{p.version}</span></div><form onSubmit={e => { e.preventDefault(); void save(form); }} className="policy-form"><section className="policy-section"><div><h2>Spending boundaries</h2><p>These limits apply to every purchase.</p></div><div className="policy-fields"><div className="form-three">{[['autoLimit', 'Automatic purchase limit'], ['perRequest', 'Maximum per request'], ['projectLimit', 'Maximum per project']].map(([key, label]) => <label key={key}>{label}<div className="input-unit"><input disabled={!owner} required inputMode="decimal" value={form[key as 'autoLimit']} onChange={e => setForm({ ...form, [key]: e.target.value })}/><span>XLM</span></div></label>)}</div><label className="switch-row"><span><strong>Allow automatic Testnet payments</strong><small>Eligible requests under the automatic limit can use the authorized Testnet agent. Complete wallet, escrow and Velo setup first.</small></span><input type="checkbox" disabled={!owner} checked={form.autoTestnet ?? false} onChange={e => setForm({ ...form, autoTestnet: e.target.checked })}/></label><label className="switch-row"><span><strong>Pause all new spending</strong><small>Existing records remain visible. New payments cannot proceed.</small></span><input type="checkbox" disabled={!owner} checked={form.paused} onChange={e => setForm({ ...form, paused: e.target.checked })}/></label></div></section><details className="workspace-fold policy-fold"><summary>Categories and supporting evidence</summary><div className="policy-fields"><div className="category-options">{data.categories.map(c => <label key={c}><input disabled={!owner} type="checkbox" checked={form.allowedCategories.includes(c)} onChange={e => setForm({ ...form, allowedCategories: e.target.checked ? [...form.allowedCategories, c] : form.allowedCategories.filter(v => v !== c) })}/>{c}</label>)}</div><label className="switch-row"><span><strong>Require a supporting reference</strong><small>Requests can be submitted without a reference. Payment requires a link or an attachment when this setting is on.</small></span><input disabled={!owner} type="checkbox" checked={form.requireEvidence} onChange={e => setForm({ ...form, requireEvidence: e.target.checked })}/></label></div></details><details className="workspace-fold policy-fold"><summary>Team purchasing agreement</summary><label className="policy-fields">Purchasing instructions<textarea disabled={!owner} rows={6} maxLength={4000} value={form.description} onChange={e => setForm({ ...form, description: e.target.value })}/><small>Instructions cannot grant permissions beyond the enforced limits above.</small></label></details><details className="workspace-fold policy-fold"><summary>Supplier directory · {data.suppliers.length}</summary>
    <div className="policy-fields">
      {data.suppliers.map(supplier => <div className="supplier-row" key={supplier.id}>
        <span><strong>{supplier.name}</strong><small>{supplier.domain}</small></span>
        <span className={'badge ' + (supplier.approved ? 'paid' : 'blocked')}>{supplier.approved ? 'Approved' : 'Awaiting approval'}</span>
        {owner && !supplier.approved && <button type="button" className="secondary-btn" disabled={!!busy} onClick={() => void approveSupplier(supplier.id)}>Approve for test purchases</button>}
      </div>)}
      {owner && data.suppliers.filter(s=>s.approved).map(supplier=><details key={supplier.id}>
        <summary>Quote websites for {supplier.name}</summary>
        <label>Additional approved websites<input maxLength={1270} onKeyDown={e=>{if(e.key==='Enter' && !e.nativeEvent.isComposing){e.preventDefault();if(!busy)void saveQuoteHosts(supplier.id,e.currentTarget.value.split(',').map(v=>v.trim()).filter(Boolean));}}} value={quoteEdits[supplier.id] ?? (supplier.quoteHosts || []).join(', ')} onChange={e=>setQuoteEdits({...quoteEdits,[supplier.id]:e.target.value})} placeholder="checkout.example.com"/></label>
        <small>Separate up to five hostnames with commas. Add only websites you trust for this supplier’s quotes.</small>
        <button type="button" className="secondary-btn" disabled={!!busy} onClick={()=>void saveQuoteHosts(supplier.id,(quoteEdits[supplier.id] ?? (supplier.quoteHosts || []).join(',')).split(',').map(v=>v.trim()).filter(Boolean))}>Save quote websites</button>
      </details>)}
      {owner && <button type="button" className="secondary-btn" onClick={addSupplier}><Plus size={14}/>Add supplier</button>}
    </div>
  </details>
  {owner && <div className="policy-save"><span><LockKeyhole size={14}/>Only the owner can change this policy.</span><button disabled={!!busy} className="primary-btn">{busy === 'policy' && <LoaderCircle size={16} className="spin"/>}{p.version === 1 ? 'Save and confirm policy' : 'Save policy'}</button></div>}</form></>;
}

function ActivityList({ data, onSelect }: { data: Data; onSelect: (id: string) => void }) {
  const [query, setQuery] = useState('');
  const text = query.trim().toLowerCase();
  const records = !text ? data.events : data.events.filter(event => {
    const request = event.requestId && data.requests.find(item => item.id === event.requestId);
    const requester = request && data.people.find(person => person.id === request.requesterId);
    return [event.title, event.detail, event.actor, event.requestId, request && request.title, requester && requester.name]
      .filter(Boolean).join(' ').toLowerCase().includes(text);
  });
  const dayLabel=(date:string)=>new Date(date).toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'});
  return <><label className="activity-search">Search activity<input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Member, purchase or request ID"/></label>
    <p role="status" className="activity-count">{records.length} {records.length === 1 ? 'event' : 'events'}{text ? ' matched' : ' recorded'}</p>
    {records.length > 0 ? <div className="activity-list">{records.map((e,i) => <React.Fragment key={e.id}>{(i===0 || dayLabel(e.createdAt)!==dayLabel(records[i-1].createdAt)) && <h2 className="activity-date">{dayLabel(e.createdAt)}</h2>}<div className="activity-row"><span className={`activity-symbol ${e.kind}`}>{(e.kind === 'payment' || e.kind === 'chain') ? <ReceiptText size={18}/> : e.kind === 'policy' ? <ShieldCheck size={18}/> : <Activity size={18}/>}</span><div><strong>{e.title}</strong><p>{e.detail}</p><small>{e.actor}{e.requestId && <> · <button className="inline-link" onClick={() => onSelect(e.requestId!)}>{data.requests.find(r=>r.id===e.requestId)?.title || e.requestId}</button></>}</small></div><time dateTime={e.createdAt} title={new Date(e.createdAt).toLocaleString()}>{relative(e.createdAt)}</time></div></React.Fragment>)}</div> : <p>{text ? 'No matching activity.' : 'Workspace activity will appear here.'}</p>}
  </>;
}
function Connections({ data, busy, test, children }: { data: Data; busy: string; children: React.ReactNode; test: () => Promise<void> }) { return <><div className="page-heading"><div><h1>Connections</h1><p>Check the assistant connection and set up Testnet payments.</p></div><a className="text-btn" href="#workspace-services">Workspace services</a></div>{children}<div id="workspace-services" tabIndex={-1} className="connection-hero"><ShieldCheck size={30}/><div><h2>Workspace services</h2><p>Connect an assistant provider for request reviews and conversations.</p></div></div><div className="connections-list"><section><span className="connection-icon"><KoaAvatar size={24}/></span><div className="grow"><h3>{data.ai.provider || 'Assistant provider'}</h3><p>Your workspace administrator configures Gemini. Use this check to verify a reply.</p><div className={`connection-status ${data.ai.connected ? 'connected' : ''}`}><span/>{data.ai.connected ? `Verified response${data.ai.model ? ' · ' + data.ai.model : ''}` : 'Not verified'}</div><small>{data.ai.message}</small>{data.ai.lastChecked && <small>Last checked: {new Date(data.ai.lastChecked).toLocaleString()}</small>}</div><button className="secondary-btn" disabled={!!busy} onClick={() => void test()}>{busy === 'ai' ? <LoaderCircle className="spin" size={15}/> : <RefreshCw size={15}/>}Test connection</button></section></div></>; }

type DraftSummary = {id:string; personId:string; title:string; amount:string; createdAt:string};

function DeleteRecord({ record, onDeleted }: { record: RequestItem | DraftSummary; onDeleted:()=>Promise<void> }) {
  const [confirm,setConfirm] = useState(false);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const request = 'status' in record ? record : null;
  const label = request ? 'request' : 'draft';
  const close = () => { if (!busy) {setConfirm(false);setError('');} };
  async function remove() {
    setBusy(true);
    setError('');
    try {
      await api('/' + (request ? 'requests' : 'purchase-drafts') + '/' + encodeURIComponent(record.id), {
        method:'DELETE', body: JSON.stringify({confirmId:record.id, status:request?.status, updatedAt:request?.updatedAt}),
      });
      setConfirm(false);
      await onDeleted();
    } catch (e) { setError((e as Error).message); }
    finally {setBusy(false);}
  }
  return <>
    <button type="button" className="text-btn remove-record" onClick={()=>setConfirm(true)}>
      <Trash2 size={15}/>Delete {label}
    </button>
    {confirm && <Modal title={'Delete this ' + label + '?'} onClose={close}>
      <div className="deletion-copy">
        <strong>{record.title}</strong>
        <p>{typeof record.amount==='number' ? amount(record.amount) : record.amount} XLM{request && ' · ' + request.id}</p>
        <p>This permanently removes the {label} from KoaSpend and clears the related chat context for Koa.</p>
        {request?.status==='paid' && <p>The payment stays on record. The receipt and spending totals remain. This won’t refund the purchase.</p>}
        {error && <p role="alert" className="form-error">{error}</p>}
      </div>
      <div className="modal-footer">
        <button type="button" className="secondary-btn" disabled={busy} onClick={close}>Cancel</button>
        <button type="button" className="primary-btn confirm-removal" disabled={busy} onClick={()=>void remove()}>
          {busy ? 'Deleting…' : 'Delete permanently'}
        </button>
      </div>
    </Modal>}
  </>;
}

function ManageDrafts({ data, refresh }: {data:Data; refresh:()=>Promise<void>}) {
  const [open,setOpen] = useState(false);
  const [list,setList] = useState<DraftSummary[]|null>(null);
  const [error,setError] = useState('');
  useEffect(()=>{
    if (!open) return;
    let active=true;
    setList(null);setError('');
    void api<DraftSummary[]>('/purchase-drafts').then(result=>{if(active)setList(result);})
      .catch(e=>{if(active)setError(e.message);});
    return ()=>{active=false;};
  },[open]);
  return <>
    <button type="button" className="secondary-btn" onClick={()=>setOpen(true)}><FileText size={16}/>Manage drafts</button>
    {open && <Modal title="Unsubmitted drafts" onClose={()=>setOpen(false)}>
      {error ? <p role="alert">{error}</p> : !list ? <p role="status">Loading drafts…</p> :
        !list.length ? <p role="status">No unsubmitted drafts.</p> :
        list.map(d=><div className="draft-summary" key={d.id}>
          <div><strong>{d.title}</strong><small>{data.people.find(p=>p.id===d.personId)?.name} · {d.amount} XLM · {new Date(d.createdAt).toLocaleString()}</small></div>
          <DeleteRecord record={d} onDeleted={async()=>{setList(rows=>rows?.filter(row=>row.id!==d.id)??null);await refresh();}}/>
        </div>)}
    </Modal>}
  </>;
}

function DraftActions({ entry, data, onDraft, onRequest, refresh }: {
  entry:ChatMessage; data:Data; onDraft:(draft:Draft|null)=>void; onRequest:(id:string)=>void; refresh:()=>Promise<void>;
}) {
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  if (data.person.role !== 'member' || entry.role !== 'assistant') return null;
  const submitted=data.requests.find(r=>r.idempotencyKey===entry.id);
  if (submitted) return <button className="text-btn" onClick={()=>onRequest(submitted.id)}>View submitted request <ArrowRight size={14}/></button>;
  if (!entry.draft && !entry.draftUnavailable) return null;
  const draft = entry.draft;
  const prior = draft && entry.repeatOf && data.requests.some(r =>
    r.id === entry.repeatOf && r.requesterId === data.person.id && r.status === 'paid' && r.taskId === draft.taskId &&
    data.tasks.some(task => task.id === r.taskId && task.projectId === r.projectId && task.active && task.assigneeId === data.person.id));
  async function dismiss() {
    setBusy(true);setError('');
    try {
      await api('/assistant/'+entry.id+'/dismiss',{method:'PUT',body:JSON.stringify({dismissed:!entry.dismissed})});
      await refresh();
    } catch (e) {setError((e as Error).message);}
    finally {setBusy(false);}
  }

  const actions = <div className="draft-actions">
    {!entry.dismissed && <button type="button" className={entry.draft ? 'primary-btn' : 'secondary-btn'}
      onClick={()=>onDraft(draft ? {...draft,draftId:entry.id} : null)}>
      {prior ? 'Draft anyway' : draft ? 'Preview request' : 'Open request form'} <ArrowRight size={14}/>
    </button>}
    <button type="button" className="text-btn" disabled={busy} onClick={()=>void dismiss()}>
      {entry.dismissed ? 'Undo dismiss' : 'Dismiss'}
    </button>
    {error && <p className="form-error" role="alert">{error}</p>}
  </div>;
  if (entry.dismissed || !draft) return actions;
  return <div className="draft-card">
    <span><FileText size={17}/>Purchase request draft</span><h3>{draft.title}</h3>
    <p>{draft.amount} XLM · {data.suppliers.find(s=>s.id===draft.supplierId)?.name || draft.supplierName || 'Supplier not provided'}</p>
    <p>{data.tasks.find(t=>t.id===draft.taskId)?.title}</p>
    {actions}
    <small>Nothing is approved or paid until you submit and the checks pass.</small>
  </div>;
}

function RetainedReceipts({data}:{data:Data}) {
  const rows=data.paymentHistory?.filter(row=>row.mode==='testnet' && row.status==='paid' && row.receipt && /^[a-f0-9]{64}$/i.test(row.receipt));
  if (!rows?.length) return null;
  return <details className="retained-receipts"><summary>Receipts for deleted requests ({rows.length})</summary>
    {rows.map(row=><div key={row.receipt}>
      <span>{amount(row.amount)} XLM · {row.committedAt && new Date(row.committedAt).toLocaleString()}</span>
      <a href={'https://stellar.expert/explorer/testnet/tx/'+row.receipt} target="_blank" rel="noreferrer">View Testnet receipt <ExternalLink size={14}/></a>
    </div>)}
  </details>;
}

function AssistantPage({ data, title, onDraft, refresh, openSetup, onHelp, onRequest }: { data: Data; title: string; onDraft: (draft: Draft | null) => void; refresh: () => Promise<void>; openSetup: (action: SetupAction) => void; onHelp: () => void; onRequest:(id:string)=>void }) {
  const [message, setMessage] = useState(()=>sessionStorage.getItem('assistant-prefill')||''), [waiting, setWaiting] = useState(false), [error, setError] = useState('');
  const composer = useRef<HTMLTextAreaElement>(null);
  const history = useRef<HTMLDivElement>(null);
  const [outgoing,setOutgoing] = useState('');
  const owner = data.person.role === 'owner';
  const prompts = owner ? ['Which requests need my review?', 'How much budget is available?', 'Help me update a spending rule.'] : ['What can I buy for my task?', 'Help me draft a purchase request.', 'What is my allowance?'];
  const names = Object.fromEntries([...data.people, ...data.projects].map(record => [record.id, record.name]));
  useEffect(()=>{sessionStorage.removeItem('assistant-prefill');},[]);
  useEffect(() => {
    if (history.current) history.current.scrollTop = history.current.scrollHeight;
  }, [data.messages.length, waiting, outgoing]);
  async function send(e: React.FormEvent) {
    e.preventDefault();
    const text = message.trim();
    if (text.length < 3 || waiting) return;
    setMessage(''); setOutgoing(text); setWaiting(true); setError('');
    try { await api('/assistant', {method:'POST',body:JSON.stringify({message:text})}); }
    catch (e) { setError((e as Error).message); setMessage(text); }
    finally { await refresh(); setWaiting(false); setOutgoing(''); composer.current?.focus(); }
  }
  return <><div className="page-heading"><div><h1>{title}</h1><p>{data.person.role==='owner'?'Build profiles, shape spending rules and ask for an update.':'Get help preparing a request for your assigned work.'}</p></div></div><div className="assistant-workspace">
    {owner && <details className="assistant-payment-shortcuts"><summary>Payment setup</summary>
      <div className="assistant-setup-links">
        <button className="text-btn" onClick={() => openSetup('wallet')}>Connect wallet</button>
        <button className="text-btn" onClick={() => openSetup('escrow')}>Fund escrow</button>
        <button className="text-btn" onClick={() => openSetup('velo')}>Link Velo</button>
      </div>
    </details>}
    <div className="chat-messages" ref={history}>{!data.messages.length && !outgoing && <div className="chat-intro">
    <img className="assistant-portrait" src="/story/assets/koa-3d.webp" alt=""/>
    <h2>{owner ? 'What would you like to check?' : 'What do you need for work?'}</h2>
    <p>{owner ? 'Ask about a purchase, a budget or a team rule.' : 'Koa can help turn your idea into a request.'}</p>
    <div className="prompt-options">{prompts.map(p=><button key={p} onClick={()=>{setMessage(p);composer.current?.focus();}}>{p}<ArrowUpRight size={14}/></button>)}</div>
  </div>}{data.messages.map(m => <div key={m.id} className={`chat-message ${m.role}`}><span className="chat-avatar">{m.role === 'assistant' ? <KoaAvatar size={17}/> : data.person.initials}</span><div><strong>{m.role === 'assistant' ? 'Koa' : data.person.name}</strong><p>{m.dismissed ? 'Dismissed' : m.role === 'assistant' ? m.text.replace(/\bAllowance\b/g, 'KoaSpend') : m.text}</p>{m.showHelp && <button type="button" className="text-btn" onClick={onHelp}>How it works <ArrowRight size={14}/></button>}{!m.dismissed && !!m.sources?.some(s=>data.requests.some(r=>r.id===s.id)) && <details className="chat-sources"><summary>Requests checked</summary><ul>{m.sources.filter(s=>data.requests.some(r=>r.id===s.id)).map(s=><li key={s.id}><button className="text-btn" onClick={()=>onRequest(s.id)}>{s.title}</button></li>)}</ul></details>}{m.proposals?.map(p=><ProposalCard key={p.id} proposal={p} refresh={refresh} names={names} openAgent={() => openSetup('agent')}/>)}
      <DraftActions entry={m} data={data} refresh={refresh} onDraft={onDraft} onRequest={onRequest}/>
    </div></div>)}{waiting && outgoing && data.messages.at(-1)?.text !== outgoing && <div className="chat-message user"><span className="chat-avatar">{data.person.initials}</span><div><strong>{data.person.name}</strong><p>{outgoing}</p></div></div>}{waiting && <div role="status" className="chat-message assistant"><span className="chat-avatar"><LoaderCircle size={17} className="spin"/></span><p>Koa is checking your workspace…</p></div>}</div><form className="chat-composer" onSubmit={send}><label className="sr-only" htmlFor="assistant-message">Message Koa</label><textarea ref={composer} id="assistant-message" rows={2} maxLength={3000} value={message} onChange={e => setMessage(e.target.value)} placeholder={owner ? "Ask Koa about your workspace…" : "Describe what you need…"} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); if (!waiting) void send(e); } }}/><button className="primary-btn" disabled={waiting || message.trim().length < 3} aria-label="Send message">{waiting ? <LoaderCircle size={17} className="spin"/> : <ArrowRight size={18}/>}</button></form><div className="chat-disclosure"><ShieldCheck size={12}/>{owner ? 'You review proposed changes before they apply.' : 'You review a draft before submitting it.'}</div></div>{error && <ErrorMessage message={error}/>}</>;
}

function SetupRecord({ kind, data, close, saved }: { kind: string; data: Data; close: () => void; saved: () => Promise<void> }) {
  const [form, setForm] = useState<Record<string, string | boolean>>({ name: '', title: '', email: '', description: '', goal: '', spendingGuidance: '', budget: '', weeklyBudget:'', domain: '', category: 'Services', approved: false, projectId: data.projects.find(p=>p.active)?.id || '', assigneeId: data.people.find(p => p.role === 'member' && p.active)?.id || '' });
  const [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const set = (key: string, value: string | boolean) => setForm(f => ({ ...f, [key]: value }));
  const [allowedCategories, setAllowedCategories] = useState<string[]>([]);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    const { name, title, email, description, goal, spendingGuidance, budget, weeklyBudget, projectId, assigneeId, domain, category, approved } = form;
    const payloads = {
      people: { name, title, email, description, goal, spendingGuidance, budget: budget || null, weeklyBudget: weeklyBudget || null, allowedCategories: allowedCategories.length ? allowedCategories : undefined },
      projects: { name, description, budget },
      tasks: { title, description, projectId, assigneeId },
      suppliers: { name, domain, category, approved },
    };
    try { await api(`/setup/${kind}`, { method: 'POST', body: JSON.stringify(payloads[kind as keyof typeof payloads]) }); await saved(); }
    catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }
  const titles: Record<string,string> = { people: 'Add a team member', projects: 'Give the work an allowance', tasks: 'Assign a piece of work', suppliers: 'Add a supplier record' };
  return <Modal title={titles[kind]} subtitle={kind === 'people' ? 'Issue a private code from Team when you’re ready.' : undefined} onClose={close}><form onSubmit={submit} className="request-form">{kind !== 'tasks' && <label>{kind === 'people' ? 'Full name' : 'Name'}<input required minLength={2} maxLength={100} value={String(form.name)} onChange={e => set('name', e.target.value)}/></label>}{kind === 'people' && <><label>Sign-in email<input type="email" required maxLength={254} value={String(form.email || '')} onChange={e => set('email', e.target.value)}/><small>Use the email this person gave you.</small></label><label>Role or specialty<input required minLength={2} maxLength={100} value={String(form.title)} onChange={e => set('title', e.target.value)} placeholder="e.g. Researcher, editor, event coordinator"/></label>
    <label>Responsibilities<textarea rows={3} maxLength={3000} value={String(form.description)} onChange={e => set('description', e.target.value)} placeholder="What should they do?"/></label>
    <details className="form-disclosure"><summary>Goals and spending guidance</summary><label>Goal<textarea rows={2} maxLength={1000} value={String(form.goal)} onChange={e => set('goal', e.target.value)} placeholder="What outcome should they deliver?"/></label>
    <label>Spending guidance<textarea rows={2} maxLength={1000} value={String(form.spendingGuidance)} onChange={e => set('spendingGuidance', e.target.value)} placeholder="What expenses are relevant to the work?"/></label>
    </details><details className="form-disclosure"><summary>Allowance and categories</summary><label>Member allowance (XLM)<input inputMode="decimal" value={String(form.budget)} onChange={e => set('budget', e.target.value)}/><small>All-time limit across projects. Leave blank to use other limits.</small></label>
    <label>Weekly cap (XLM)<input inputMode="decimal" value={String(form.weeklyBudget)} onChange={e => set('weeklyBudget',e.target.value)}/><small>Optional. Resets Mondays in Manila.</small></label>
    <fieldset><legend>Allowed expense categories</legend><div className="category-options">{data.categories.map(category => <label key={category}><input type="checkbox" checked={allowedCategories.includes(category)} onChange={e => setAllowedCategories(e.target.checked ? [...allowedCategories, category] : allowedCategories.filter(value => value !== category))}/>{category}</label>)}</div><small>Leave all unchecked to use the workspace categories.</small></fieldset></details></>}{kind === 'tasks' && <><label>Task title<input required minLength={3} maxLength={120} value={String(form.title)} onChange={e => set('title', e.target.value)}/></label><label>Project<select required value={String(form.projectId)} onChange={e => set('projectId', e.target.value)}>{data.projects.filter(p=>p.active).map(p => <option value={p.id} key={p.id}>{p.name}</option>)}</select></label><label>Assigned team member<select required value={String(form.assigneeId)} onChange={e => set('assigneeId', e.target.value)}>{data.people.filter(p => p.role === 'member' && p.active).map(p => <option value={p.id} key={p.id}>{p.name}</option>)}</select></label></>}{['projects','tasks'].includes(kind) && <label>Work description<textarea required minLength={kind === 'tasks' ? 10 : 5} maxLength={600} rows={3} value={String(form.description)} onChange={e => set('description', e.target.value)}/></label>}{kind === 'projects' && <label>Project allowance<div className="input-unit"><input required inputMode="decimal" value={String(form.budget)} onChange={e => set('budget', e.target.value)}/><span>XLM</span></div><small>The spending policy’s project ceiling also applies.</small></label>}{kind === 'suppliers' && <><label>Website domain<input required value={String(form.domain)} onChange={e => set('domain', e.target.value)} placeholder="supplier.example"/><small>Domain only. No URL is fetched and no wallet is connected.</small></label><label>Category<select value={String(form.category)} onChange={e => set('category', e.target.value)}>{data.categories.map(c => <option key={c}>{c}</option>)}</select></label><label className="switch-row"><span><strong>Approve this demo supplier</strong><small>In a real system, verify the business and payment destination before approval.</small></span><input type="checkbox" checked={!!form.approved} onChange={e => set('approved', e.target.checked)}/></label></>}{error && <ErrorMessage message={error}/>}<div className="modal-footer"><button type="button" className="secondary-btn" onClick={close}>Cancel</button><button className="primary-btn" disabled={busy}>{busy && <LoaderCircle className="spin" size={15}/>}Save record</button></div></form></Modal>;
}

export default App;
