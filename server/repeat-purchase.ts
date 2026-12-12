import { units, type SpendRequest, type Supplier, type Task } from './domain.ts';

// Only a validated draft can trigger a duplicate warning. A reference in chat
// (including a receipt lookup) is not a request to buy something again.
type Draft = Pick<SpendRequest,'taskId'|'supplierId'|'supplierName'|'title'|'purpose'|'category'> & {amount:string};
const clean = (s:string) => s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();

export function matchingPurchase(draft: Draft, requests: SpendRequest[], tasks: Task[], member: string) {
  const task = tasks.find(t => t.id === draft.taskId && t.active && t.assigneeId === member);
  if (!task || !clean(draft.purpose) || !clean(draft.title)) return;
  const amount = units(draft.amount);
  return requests.find(r => r.requesterId === member && r.status === 'paid' &&
    r.taskId === task.id && r.projectId === task.projectId && r.amount === amount &&
    r.category === draft.category && r.supplierId === draft.supplierId &&
    (r.supplierId || clean(r.supplierName || '') === clean(draft.supplierName || '')) &&
    clean(r.title) === clean(draft.title) && clean(r.purpose) === clean(draft.purpose));
}

export function wantsPurchaseDraft(text: string) {
  return /^(?:koa[,!]?\s+)?(?:(?:can|could|would) you\s+)?(?:please\s+)?(?:draft\b|(?:create|make|prepare|start)\b.{0,36}\b(?:request|draft)\b|(?:i (?:need|want) to )?request (?:a|an|another|\d)\b)/i.test(text.trim());
}

// Preserve explicit facts in a self-contained request, even if the model
// mistakenly answers with an earlier purchase. Ambiguous inputs stay with Koa.
export function explicitPurchase(text:string, tasks:Task[], suppliers:Supplier[], member:string) {
  if (!wantsPurchaseDraft(text) || /https?:\/\/|\bREQ-/i.test(text)) return;
  const active = tasks.filter(t => t.active && t.assigneeId === member);
  if (active.length !== 1 || text.match(/\b\d+(?:\.\d+)?\s*XLM\b/gi)?.length !== 1) return;
  const fields = text.match(/\b(?:request for|draft|request)\s+(?:(?:a|an|another)\s+)?(\d+(?:\.\d+)?)\s*XLM\s+([^.!?]{5,120})[.!?]\s+((?:I |We |For |To ).{14,})$/i);
  if (!fields) return;
  const [,amount,title,purpose] = fields;
  const matches = suppliers.filter(s => clean(title).startsWith(clean(s.name) + ' '));
  if (matches.length !== 1) return;
  const supplier = matches[0];
  return {title:title.trim(), purpose, amount, supplierId:supplier.id, category:supplier.category, taskId:active[0].id, evidenceUrl:''};
}

export function duplicateWarning(text: string) {
  return /\b(?:duplicate|already (?:been )?(?:paid|purchased|bought|ordered|requested|completed|submitted|processed)|previously (?:paid|purchased|bought)|purchased (?:this|that) before)\b/i.test(text);
}

export function repeatSource(text: string, requests: SpendRequest[], tasks: Task[], member: string) {
  const ids = new Set(text.toUpperCase().match(/\bREQ-[A-Z0-9]+\b/g));
  if (ids.size !== 1) return;
  return requests.find(r => ids.has(r.id) && r.requesterId === member && r.status === 'paid' &&
    tasks.some(t => t.id === r.taskId && t.assigneeId === member && t.active && t.projectId === r.projectId));
}

export function repeatDraft(request: SpendRequest) {
  // Only copy editable purchase fields. Never reuse proof, receipt, approval or submission keys.
  const {title,taskId,supplierId,supplierName,category,purpose} = request;
  return {title,taskId,supplierId,supplierName,category,purpose,
    amount:(request.amount/1e7).toFixed(7).replace(/0+$/,'').replace(/\.$/,''),evidenceUrl:''};
}

export function repeatIntent(message: string) {
  const text = message.toLowerCase().replace(/[,.!?]+/g,' ').replace(/\s+/g,' ').trim();
  return /^(?:koa )?(?:please )?(?:i need to request (?:it|this) again so )?(?:just )?(?:continue and )?(?:create (?:me )?a draft|draft(?: (?:it|this|that|the same item|req-[a-z0-9]+))?(?: again| anyway)?|request (?:it|this|that|req-[a-z0-9]+) again)(?: please)?$/.test(text);
}
