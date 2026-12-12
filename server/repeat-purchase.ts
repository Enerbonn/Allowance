import type { SpendRequest, Task } from './domain.ts';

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
