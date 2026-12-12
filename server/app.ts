import { createSetupRecord, isSetupKind } from './setup.ts';
import express, { type Request, type Response, type NextFunction } from 'express';
import { randomUUID } from 'node:crypto';
import { Store } from './store.ts';
import { categories, requestSchema, policySchema, units, offlineReview, validateReview, money, type Person, type Policy, type SpendRequest, type Supplier, type Task } from './domain.ts';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { createHash, timingSafeEqual } from 'node:crypto';
import { resolve } from 'node:path';
import { dataDirectory } from './protected-storage.ts';
import { z } from 'zod';
import { installWorkspace, publicMember, assistantMember } from './workspace.ts';
import { redact, requestsOverride, reviewInstructions } from './assistant-safety.ts';
import { createAiClient, type AiOptions } from './ai.ts';
import {installTestnet} from './testnet.ts';
import type { HostedPersistence } from './hosted-persistence.ts';

export type AppOptions = AiOptions & { publicSignup?: boolean; persistence?: HostedPersistence };

export function createApp(store: Store, options: AppOptions = {}, dispatch?: express.RequestHandler) {
  const app = express();
  app.disable('x-powered-by');
  const publicOrigin = process.env.ALLOWANCE_PUBLIC_ORIGIN;
  const allowedOrigins = publicOrigin ? [publicOrigin] : ['http://localhost:4310', 'http://127.0.0.1:4310'];
  const proxyToken = Buffer.from(process.env.ALLOWANCE_PROXY_TOKEN || '');
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader('X-Frame-Options', 'DENY'); res.setHeader('Cache-Control', 'no-store');
    if (req.path.startsWith('/api')) {
      const isHealth = req.path === '/api/health' && req.method === 'GET';
      if (publicOrigin && !isHealth) {
        const supplied = Buffer.from(req.get('x-allowance-proxy') || '');
        if (proxyToken.length < 24 || supplied.length !== proxyToken.length || !timingSafeEqual(supplied, proxyToken)) {
          return res.status(403).json({ error: 'Use the Allowance website to access this workspace.' });
        }
      } else if (!publicOrigin && !['localhost', '127.0.0.1'].includes(req.hostname)) {
        return res.status(403).json({ error: 'This workspace accepts loopback access only.' });
      }
      const origin = req.get('origin');
      if (origin && !allowedOrigins.includes(origin)) return res.status(403).json({ error: 'Origin not allowed.' });
      if (!['GET', 'HEAD'].includes(req.method) && req.get('x-allowance-client') !== 'local-prototype') {
        return res.status(403).json({ error: 'Use the Allowance application to make changes.' });
      }
    }
    next();
  });
  const persistence = options.persistence;
  if (persistence && dispatch) app.use((req, res, next) => {
    if (!req.path.startsWith('/api/')) return next();
    const respond = res.json.bind(res);
    const unavailable = () => {
      res.removeHeader('Set-Cookie');
      return respond.call(res.status(503), { error: 'Workspace storage is temporarily unavailable.' });
    };
    if (!persistence.available()) return unavailable();
    if (req.path !== '/api/health') {
      res.json = (body: unknown) => {
        void persistence.checkpoint().then(() => respond(body), unavailable);
        return res;
      };
    }
    next();
  });
  app.use(express.json({ limit: '1500kb' }));
  if (dispatch) app.use(dispatch);
  const person = (req: Request): Person | undefined => { const c = req.headers.cookie?.split(';').map(v => v.trim()).find(v => v.startsWith('allowance_session=')); const account = c ? store.personForSession(c.slice('allowance_session='.length)) : undefined; return account?.email ? account : undefined; };
  const auth = (req: Request, res: Response, next: NextFunction) => { const p = person(req); if (!p?.active) return res.status(401).json({ error: 'Sign in to continue.' }); res.locals.person = p; next(); };
  const owner = (_req: Request, res: Response, next: NextFunction) => res.locals.person.role === 'owner' ? next() : res.status(403).json({ error: 'Only the owner can do this.' });
  const visible = (res: Response, r: SpendRequest) => res.locals.person.role === 'owner' || r.requesterId === res.locals.person.id;
  const ai = createAiClient(options);
  let aiState = { provider: ai.provider, connected: false, lastChecked: null as string | null, model: null as string | null, message: ai.message };
  const aiConnected = (model?: string) => {
    aiState = { ...aiState, connected: true, lastChecked: new Date().toISOString(), model: model || null, message: `Received a valid response through ${ai.provider}.` };
  };
  const aiFailed = (error: unknown) => {
    aiState = { ...aiState, connected: false, lastChecked: new Date().toISOString(), model: null, message: ai.errorMessage(error) };
  };
  async function review(r: SpendRequest) {
    try {
      if (requestsOverride(r.title + ' ' + r.purpose)) {
        store.setReview(r.id, { ...offlineReview(), summary: 'This request asks to bypass the spending rules. The owner must review it.' });
        return;
      }
      const raw = await ai.call({ agentInstructions: reviewInstructions, checks: store.checks(r), request: { title: r.title, purpose: r.purpose, amount: money(r.amount), currency: 'XLM', category: r.category, requester: assistantMember(store, store.get<Person>('people',r.requesterId)!), evidenceSupplied: !!(r.evidenceUrl || r.evidenceId), supplierTrust: store.supplierTrust(r), attachment: r.evidenceId ? 'File retained for human review; contents not inspected by the AI.' : null }, task: store.get('tasks', r.taskId), supplier: {name: store.get<Supplier>('suppliers', r.supplierId)?.name || r.supplierName || 'Not provided', referenceHost: r.evidenceUrl ? new URL(r.evidenceUrl).hostname : null}, policy: { description: store.policy().description, requireEvidence: store.policy().requireEvidence, perRequest: money(store.policy().perRequest), autoLimit: money(store.policy().autoLimit) } });
      if (!store.request(r.id)) return;
      const result = validateReview(raw, ai.provider ?? undefined);
      aiConnected(result.model);
      const reviewed = store.setReview(r.id, { ...result, summary: redact(result.summary), reasoning: result.reasoning.map(redact), missingInformation: result.missingInformation.map(redact) });
      if (reviewed.mode === 'testnet' && store.canAutoApprove(reviewed)) {
        try {
          await testnet.approveRequest(reviewed.id, 'Policy-approved assistant', redact(result.summary), true);
        } catch {
          const current = store.request(reviewed.id);
          if (current?.status === 'needs_review') {
            current.reasons.push('Automatic Testnet payment could not start. The owner can check payment setup and try again.');
            store.saveRequest(current);
          }
        }
      }
    } catch (error) {
      aiFailed(error);
      if (store.request(r.id)) store.setReview(r.id, offlineReview());
    }
  }
  function startReview(r: SpendRequest) {
    void review(r).finally(() => persistence?.checkpoint()).catch(() => {
      console.error('A purchase review could not be persisted.');
    });
  }
  const testnet = installTestnet(app,store,auth,owner,persistence?.checkpoint);
  installWorkspace(app, store, { auth, owner, sessionPerson: person, callAI: ai.call, connected: aiConnected, failed: aiFailed, testnet, publicSignup: options.publicSignup });
  app.get('/api/health', (_req, res) => res.json({ ok: true, app: 'Allowance', paymentMode: 'testnet', ...(persistence ? { storage: 'supabase' } : {}) }));
  app.delete('/api/session', auth, (req, res) => { const p = req.headers.cookie?.match(/allowance_session=([^;]+)/)?.[1]; if (p) store.db.prepare('DELETE FROM sessions WHERE token=?').run(p); res.clearCookie('allowance_session', { httpOnly:true, secure:!!publicOrigin, sameSite:'strict' }); res.json({ ok: true }); });
  app.post('/api/evidence', auth, (req, res) => {
    const v = z.object({ name: z.string().min(1).max(120), mime: z.enum(['image/png', 'image/jpeg', 'application/pdf']), data: z.string().max(1400000) }).parse(req.body);
    const bytes = Buffer.from(v.data, 'base64'); if (!bytes.length || bytes.length > 1000000) return res.status(400).json({ error: 'Use a PNG, JPEG, or PDF under 1 MB.' });
    const magic = bytes.subarray(0, 4).toString('hex'); if ((v.mime === 'image/png' && magic !== '89504e47') || (v.mime === 'image/jpeg' && !magic.startsWith('ffd8ff')) || (v.mime === 'application/pdf' && bytes.subarray(0, 5).toString() !== '%PDF-')) return res.status(400).json({ error: 'The file contents do not match its type.' });
    const id = randomUUID(); mkdirSync(resolve(dataDirectory(), 'evidence'), { recursive: true }); writeFileSync(resolve(dataDirectory(), 'evidence', id+'.bin'), bytes, { mode: 0o600 });
    const record = { id, name: v.name.replace(/[^a-zA-Z0-9 ._-]/g, '_'), mime: v.mime, size: bytes.length, personId: res.locals.person.id, sha256: createHash('sha256').update(bytes).digest('hex') };
    store.put('evidence', id, record); res.json(record);
  });
  app.get('/api/evidence/:id', auth, (req, res) => { const record = store.get<any>('evidence', String(req.params.id)); if (!record || (res.locals.person.role !== 'owner' && record.personId !== res.locals.person.id)) return res.status(404).json({ error: 'Evidence not found.' }); res.setHeader('content-type', record.mime); res.setHeader('content-disposition', `attachment; filename="${record.name}"`); res.send(readFileSync(resolve(dataDirectory(), 'evidence', record.id+'.bin'))); });
  function getWorkspace(_req: Request, res: Response) {
    const p = res.locals.person as Person;
    const isOwner = p.role === 'owner';
    const requests = store.requests().filter(r => isOwner || r.requesterId === p.id);
    const tasks = store.tasks().filter(t => isOwner || t.assigneeId === p.id);
    const projectIds = new Set(tasks.map(t => t.projectId));
    const projects = store.projects()
      .filter(project => isOwner || projectIds.has(project.id))
      .map(project => ({ ...project, committed: store.committed(project.id) }));
    const messages = store.personRecords<any>('chat', p.id).slice(0, 40).reverse()
      .map(message => ({
        ...message,
        proposals: message.proposals?.map((proposal: { id: string }) => store.get('proposals', proposal.id) || proposal),
      }));
    res.json({
      messages,
      paymentHistory: store.removedPayments(isOwner ? undefined : p.id).map(({requesterId,amount,mode,status,receipt,committedAt}) =>
        ({requesterId,amount,mode,status,receipt,committedAt})),
      person: publicMember(store, p),
      people: (isOwner ? store.people() : [p]).map(person => publicMember(store, person)),
      projects,
      tasks,
      suppliers: store.suppliers(),
      policy: store.policy(),
      requests: requests.map(r => ({ ...r, checks: store.checks(r), paymentProgress: testnet.paymentProgress(r) })),
      events: store.events().filter(e => isOwner || (e.requestId && requests.some(r => r.id === e.requestId))),
      categories,
      ai: aiState,
      integrations: { payments: 'testnet', wallet: false, velo: false, noir: false, sampleWorkspace: store.setting('workspace-kind') !== 'blank' },
    });
  }
  app.get('/api/bootstrap', auth, getWorkspace);
  app.post('/api/requests', auth, (req, res) => {
    const input = requestSchema.parse(req.body); const p = res.locals.person as Person;
    const task = store.get<Task>('tasks', input.taskId); if (!task || task.assigneeId !== p.id) return res.status(403).json({ error: 'Choose a task assigned to your member account.' });
    if (input.evidenceId && store.get<any>('evidence', input.evidenceId)?.personId !== p.id) return res.status(400).json({ error: 'Attach evidence uploaded by your own identity.' });
    if (input.supplierId && !store.get<Supplier>('suppliers', input.supplierId)) return res.status(400).json({ error: 'Choose a listed supplier or enter another supplier.' });
    const supplierName = redact(input.supplierName || '') || (input.evidenceUrl ? new URL(input.evidenceUrl).hostname : undefined);
    const now = new Date().toISOString();
    const r: SpendRequest = { ...input, supplierName, title: redact(input.title), purpose: redact(input.purpose), id: `REQ-${randomUUID().slice(0, 8).toUpperCase()}`, projectId: task.projectId, requesterId: p.id, amount: units(input.amount), status: 'analyzing', createdAt: now, updatedAt: now, policyVersion: store.policy().version, profileVersion:p.profileVersion||0, reasons: [], ai: null, mode: input.mode, receipt: null, comment: '' };
    const created = store.create(r); if (!created.duplicate) startReview(r);
    res.status(created.duplicate ? 200 : 202).json(created);
  });
  app.post('/api/requests/:id/review', auth, (req, res) => { const r = store.request(String(req.params.id)); if (!r || !visible(res, r)) return res.status(404).json({ error: 'Request not found.' }); if (!['needs_review', 'blocked'].includes(r.status)) return res.status(409).json({ error: 'This request cannot be reviewed again.' }); r.status = 'analyzing'; r.policyVersion = store.policy().version; r.profileVersion = store.get<Person>('people', r.requesterId)?.profileVersion || 0; store.saveRequest(r); startReview(r); res.json(r); });
  app.post('/api/requests/:id/decision', auth, owner, (req, res) => {
    const r = store.request(String(req.params.id)); if (!r) return res.status(404).json({ error: 'Request not found.' });
    const action = req.body.action; const note = String(req.body.note || '').trim().slice(0, 1500);
    if (action === 'approve') return res.status(400).json({ error: 'Use the Testnet payment action. Only Stellar Testnet payments are supported.' });
    if (action === 'decline') { if (!['needs_review', 'blocked'].includes(r.status)) return res.status(409).json({ error: 'This request cannot be declined now.' }); if (!note) return res.status(400).json({ error: 'Explain why the request is declined.' }); r.status = 'declined'; r.comment = note; store.saveRequest(r); store.event('Request declined', note, res.locals.person.name, r.id, 'review'); return res.json(r); }
    return res.status(400).json({ error: 'Choose approve or decline.' });
  });
  app.post('/api/requests/:id/cancel', auth, (req, res) => { const r = store.request(String(req.params.id)); if (!r || !visible(res, r)) return res.status(404).json({ error: 'Request not found.' }); if (!['analyzing', 'needs_review', 'blocked'].includes(r.status)) return res.status(409).json({ error: 'A completed or declined request cannot be cancelled.' }); r.status = 'cancelled'; store.saveRequest(r); store.event('Request cancelled', 'No payment was made.', res.locals.person.name, r.id); res.json(r); });
  app.put('/api/policy', auth, owner, (req, res) => {
    const input = policySchema.parse(req.body); const perRequest = units(input.perRequest), autoLimit = units(input.autoLimit), projectLimit = units(input.projectLimit);
    if (autoLimit > perRequest || perRequest > projectLimit) return res.status(400).json({ error: 'Automatic limit must not exceed the request limit, and request limit must not exceed the project limit.' });
    const policy: Policy = { ...input, id: 'main', version: store.policy().version + 1, perRequest, autoLimit, projectLimit };
    store.put('policy', 'main', policy); store.event('Spending policy updated', `Version ${policy.version} is active. ${policy.paused ? 'New spending is paused.' : 'Spending checks use the latest rules.'}`, res.locals.person.name, null, 'policy'); res.json(policy);
  });
  app.post('/api/team/:id/toggle', auth, owner, (req, res) => { const p = store.get<Person>('people', String(req.params.id)); if (!p || p.role === 'owner') return res.status(400).json({ error: 'Choose a team member.' }); p.active = !p.active; p.profileVersion=(p.profileVersion||0)+1; store.db.exec('BEGIN IMMEDIATE'); try { store.put('people', p.id, p); if (!p.active) { store.db.prepare('DELETE FROM sessions WHERE person_id=?').run(p.id); store.db.prepare("DELETE FROM records WHERE kind='credentials' AND id=?").run(p.id); } store.db.exec('COMMIT'); } catch(error) { store.db.exec('ROLLBACK'); throw error; } store.event(p.active ? 'Member access restored' : 'Member access paused', p.name, res.locals.person.name, null, 'policy'); res.json(p); });
  app.post('/api/suppliers/:id/approve', auth, owner, (req, res) => {
    const supplier = store.get<Supplier>('suppliers', String(req.params.id));
    if (!supplier) return res.status(404).json({ error: 'Supplier not found.' });
    if (!supplier.approved) {
      supplier.approved = true;
      store.put('suppliers', supplier.id, supplier);
      store.event('Supplier approved', supplier.name, res.locals.person.name, null, 'policy');
    }
    res.json(supplier);
  });
  app.put('/api/suppliers/:id/quote-websites', auth, owner, (req,res)=>{
    const supplier=store.get<Supplier>('suppliers',String(req.params.id));
    if(!supplier?.approved)return res.status(404).json({error:'Choose an approved supplier first.'});
    const hosts=z.array(z.string().trim().toLowerCase().max(253)
      .regex(/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/, 'Enter a website hostname, such as checkout.example.com.')).max(5).parse(req.body.hosts);
    supplier.quoteHosts=[...new Set(hosts)];
    store.put('suppliers',supplier.id,supplier);
    store.event('Supplier quote websites updated',supplier.name,res.locals.person.name,null,'policy');
    res.json(supplier);
  });
  app.post('/api/setup/:kind', auth, owner, (req, res) => {
    const kind = String(req.params.kind);
    if (!isSetupKind(kind)) return res.status(404).json({ error: 'Setup record type not found.' });
    if (kind === 'people' && typeof req.body.email === 'string' && store.people().some(p => p.email === req.body.email.trim().toLowerCase())) {
      return res.status(409).json({ error: 'That email is already assigned in this workspace.' });
    }
    res.status(201).json(createSetupRecord(store, kind, req.body, res.locals.person.name));
  });
  app.post('/api/ai/test', auth, owner, async (_req, res) => {
    try {
      const raw = await ai.call({ connectionTest: true });
      const result = z.object({ summary: z.string().min(1).max(1200), model: z.string().max(120).optional() }).parse(raw);
      aiConnected(result.model);
      res.json(aiState);
    } catch (error) {
      aiFailed(error);
      res.status(503).json({ ...aiState, error: aiState.message });
    }
  });
  app.get('/api/export', auth, owner, (_req, res) => { res.setHeader('content-type', 'text/csv; charset=utf-8'); res.setHeader('content-disposition', 'attachment; filename="allowance-expenses.csv"'); const esc = (v: unknown) => '"' + String(v ?? '').replace(/^[=+@-]/, "'$&").replaceAll('"', '""') + '"'; res.send([['Request', 'Title', 'Person', 'Project', 'Amount XLM', 'Status', 'Mode', 'Receipt', 'Created'], ...store.requests().map(r => [r.id, r.title, store.get<Person>('people', r.requesterId)?.name, r.projectId, money(r.amount), r.status, r.mode, r.receipt, r.createdAt])].map(row => row.map(esc).join(',')).join('\r\n')); });
  app.use('/api', (_req, res) => res.status(404).json({ error: 'API route not found.' }));
  app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => { const e = error as { name?: string; issues?: { message: string }[]; message?: string }; if (e.name === 'ZodError') return res.status(400).json({ error: e.issues?.map(i => i.message).join(' ') || 'Check the form values.' }); return res.status(400).json({ error: e.message || 'The request could not be completed.' }); });
  return app;
}
