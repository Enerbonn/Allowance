import { fromStroops, toStroops, type NoirAgentClient } from '@noirx402/agent-sdk';
import { Asset, Networks, StrKey } from '@stellar/stellar-sdk';
import { z } from 'zod';

type Reader = Pick<NoirAgentClient, 'getDeviceOwner' | 'getEscrowBalance' | 'getEscrowToken'>;
type Selection = { owner: string; deviceHash: string };
const nativeAsset = Asset.native().contractId(Networks.TESTNET);
const accountSchema = z.object({
  account_id: z.string(),
  balances: z.array(z.object({ asset_type: z.string(), balance: z.string() })),
});

// Horizon already reports decimal XLM. Noir reports integer stroops.
async function walletBalance(owner: string, signal: AbortSignal) {
  const response = await fetch('https://horizon-testnet.stellar.org/accounts/' + owner, {
    signal, cache: 'no-store', redirect: 'error',
  });
  if (!response.ok) return null;
  const account = accountSchema.parse(await response.json());
  const native = account.balances.find(row => row.asset_type === 'native');
  if (account.account_id !== owner || !native || !/^\d+(?:\.\d{1,7})?$/.test(native.balance)) return null;
  return fromStroops(toStroops(native.balance));
}

async function escrowBalance(noir: Reader, { owner, deviceHash }: Selection) {
  if (!deviceHash) return null;
  const [registered, amount, token] = await Promise.all([
    noir.getDeviceOwner(deviceHash), noir.getEscrowBalance(deviceHash), noir.getEscrowToken(deviceHash),
  ]);
  if (registered !== owner || amount < 0n || (token !== nativeAsset && !(token === null && amount === 0n))) return null;
  return fromStroops(amount);
}

export async function readTestnetBalances(noir: Reader, selection: Selection, timeoutMs = 9000) {
  if (!StrKey.isValidEd25519PublicKey(selection.owner)) return null;
  const controller = new AbortController();
  // A slow or unavailable source must not hide a verified result from the other.
  const deadline = new Promise<null>(resolve => controller.signal.addEventListener('abort', () => resolve(null), {once:true}));
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const read = (source: Promise<string | null>) => Promise.race([source, deadline]).catch(() => null);
  try {
    const [wallet, escrow] = await Promise.all([
      read(walletBalance(selection.owner, controller.signal)), read(escrowBalance(noir, selection)),
    ]);
    return { wallet, escrow, checkedAt: new Date() };
  } finally {
    clearTimeout(timer);
  }
}

export function asksForBalance(message: string, followUp = false) {
  const question = message.toLowerCase().replace(/[’]/g, "'").replace(/\s+/g, ' ').trim();
  if (followUp && /^(?:are you sure|check again|refresh|recheck|what about now|how about now|still \d+(?:\.\d+)?(?: xlm)?)[?.! ]*$/.test(question)) return true;
  const source = /\b(?:wallets?|escrow|purchase funds|noir balance)\b/.test(question);
  if (!source && /\b(?:projects?|members?|allowance|week|weekly|budget|supplier|fees?|gas|velo|requests?|transactions?|spent|paid|settled|cap|limit|payments?)\b/.test(question)) return false;
  if (/\b(?:balances?|balanse)\b/.test(question)) return true;
  if (source) return /\b(?:how much|how many|magkano|ilan|left|remaining|available|natitira|holds?|contains?|funds available|enough)\b/.test(question)
    || /\bxlm\b/.test(question) && /\b(?:in|on|inside|sa|has|have)\b/.test(question);
  return /\b(?:how much|how many|magkano)\b.*\b(?:can (?:koa|koaspend|the agent) spend|funds|(?:xlm|test xlm) (?:do we have|is available|is left|are left|remains?|na lang))\b/.test(question);
}

export function balanceReply(result: Awaited<ReturnType<typeof readTestnetBalances>>) {
  if (!result) return 'Select the owner wallet in Connections → Owner wallet, then ask me to check again.';
  const time = result.checkedAt.toLocaleString('en-PH', { timeZone: 'Asia/Manila', dateStyle: 'medium', timeStyle: 'short' });
  const amount = (value: string | null) => value === null ? 'could not be verified' : 'holds ' + value + ' test XLM';
  return [
    'The owner wallet ' + amount(result.wallet) + '.',
    'Noir escrow ' + amount(result.escrow) + '.',
    'Only escrow funds can pay for eligible purchases. Spending limits still apply.',
    'Checked on Stellar Testnet at ' + time + ' (Manila).',
    result.wallet === null || result.escrow === null ? 'Please retry for the missing balance.' : '',
  ].filter(Boolean).join(' ');
}
