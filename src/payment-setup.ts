import type { TestnetStatus } from './Testnet';

export function hasCurrentPermission(state: TestnetStatus | null, now = Date.now()) {
  const checks = state?.checks;
  const policy = checks?.policy;
  if (!state?.owner || !state.agent || checks?.error || checks?.deviceOwner !== state.owner ||
      !policy || policy.agent !== state.agent || policy.asset !== state.asset ||
      (policy.expiresAt && !(Date.parse(policy.expiresAt) > now))) return false;

  const settings = state.agentSettings;
  if (!settings) return true;
  const cap = settings.maxAmount === null ? 0 : Math.round(Number(settings.maxAmount) * 1e7);
  const sameExpiry = settings.expiresAt === null ? policy.expiresAt === null
    : !!policy.expiresAt && Math.abs(Date.parse(settings.expiresAt) - Date.parse(policy.expiresAt)) < 1000;
  return sameExpiry && Number(policy.maxAmount) === cap;
}

export function hasVerifiedContracts(state: TestnetStatus | null) {
  const contracts = state?.checks?.contracts;
  return contracts?.length === 3 && contracts.every(contract => contract.exists);
}

export function nextPaymentStep(state: TestnetStatus, connected: boolean) {
  const checks = state.checks;
  const walletStep = {target: 'setup-connect', title: state.owner ? 'Reconnect your owner wallet' : 'Connect your owner wallet',
    detail: 'Unlock the account you want to use and switch its network to Stellar Testnet.'};
  if (!state.owner) return walletStep;
  const complete = hasVerifiedContracts(state) && hasCurrentPermission(state) && Number(checks?.escrow) > 0
    && state.initialized && !!state.merchant && !!state.projectId && state.gasKeyStored;
  if (complete) return null;
  if (!connected) return walletStep;
  if (!state.initialized || !state.merchant) return {target: 'setup-accounts', title: 'Create your test payment accounts',
    detail: 'Fund a new owner wallet with Friendbot first. KoaSpend then creates the agent and test recipient.'};
  if (!checks || checks.error || !hasVerifiedContracts(state) || (checks.deviceOwner && checks.deviceOwner !== state.owner))
    return {target: 'setup-inspect', title: 'Check your Noir registration', detail: 'Refresh setup status to read the contracts and wallet registration on Testnet.'};
  if (!checks.deviceOwner) return {target: 'setup-register', title: 'Register your wallet with Noir', detail: 'Review the registration in your wallet and sign it.'};
  if (!hasCurrentPermission(state)) return {target: 'setup-terms',
    title: checks.policy ? 'Review your spending permission' : 'Set your spending permission',
    detail: checks.policy ? 'Review the recorded limit and end date. Remove the existing permission before approving new terms.' : 'Choose the limit and end date before approving Koa in your wallet.'};
  if (checks.escrow === undefined || !Number.isFinite(Number(checks.escrow))) return {target: 'setup-balance',
    title: 'Check your escrow balance', detail: 'Refresh the Testnet balance before adding purchase funds.'};
  if (Number(checks.escrow) <= 0) return {target: 'setup-deposit', title: 'Fund team purchases', detail: 'Choose how much test XLM to put in Noir escrow. Your wallet will show the transfer for approval.'};
  if (!state.projectId) return {target: 'setup-velo-project', title: 'Connect your Velo project', detail: 'Register a Testnet project in Velo, then save its project URL in KoaSpend.'};
  return {target: 'setup-velo-handoff', title: 'Finish Velo sponsorship', detail: 'Link the escrow, enable fee sponsorship in Velo, then return here to save your Testnet Gas key.'};
}
