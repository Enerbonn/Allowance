import React, { useEffect, useState } from 'react';
import { Wallet, RefreshCw, ShieldCheck, ExternalLink, LoaderCircle } from 'lucide-react';
import { getNetworkDetails } from '@stellar/freighter-api';
import { nextPaymentStep } from './payment-setup';
import { EscrowAddress, VeloHandoff } from './VeloHandoff';
import { restoreWalletSession, TESTNET } from './wallet-session';

let walletKit: Promise<typeof import('@creit.tech/stellar-wallets-kit/sdk').StellarWalletsKit> | undefined;
function getWalletKit() {
  walletKit ??= Promise.all([
    import('@creit.tech/stellar-wallets-kit/sdk'),
    import('@creit.tech/stellar-wallets-kit/modules/utils'),
    import('@stellar/stellar-sdk'),
  ]).then(([{ StellarWalletsKit }, { defaultModules }, { Networks }]) => {
    StellarWalletsKit.init({ modules: defaultModules(), network: Networks.TESTNET });
    return StellarWalletsKit;
  });
  return walletKit;
}

function restoreSavedWallet(owner: string) {
  return restoreWalletSession(owner, async () => (await getWalletKit()).selectedModule);
}

export type TestnetStatus = {
  owner: string;
  wallets: {owner: string; projectId: string}[];
  projectId: string;
  asset: string;
  contracts?: {paymentEscrow:string};
  agentSettings: { label: string; maxAmount: string | null; expiresAt: string | null } | null;
  boundSuppliers: string[];
  gasStationUrl: string;
  initialized: boolean;
  deploymentChanged?: boolean;
  gasKeyStored: boolean;
  agent?: string;
  merchant?: string;
  checks: { checkedAt?: string; contracts: {name: string; exists: boolean}[]; error?: string; deviceOwner?: string; escrow?: string; policy?: {agent: string; asset: string; maxAmount: string; expiresAt: string | null} } | null;
  operations: { id: string; state: string; error?: string; transactionHash?: string; authorizationProofHash?: string; claimHash?: string; identity?: {requestId:string}; result?: {status:string;outerTransactionHash?:string|null} }[];
};
type Supplier = { id: string; name: string; approved: boolean };
const paymentOperationLabels: Record<string,string> = {
  reserved:'Preparing payment', sponsored:'Fee sponsorship reserved', velo_claimed:'Velo processing the payment',
  submission_unknown:'Waiting for Velo confirmation', submitted:'Submitted to Stellar', succeeded:'Ready for recipient claim',
  needs_reconciliation:'Payment needs a status check', claim_submitting:'Sending recipient claim',
  claim_confirmation_pending:'Waiting for recipient claim', claim_needs_review:'Recipient claim needs attention',
  claim_failed:'Recipient claim failed', authorization_failed:'Payment failed', claimed:'Paid on Testnet',
};

async function api(path: string, body?: unknown) {
  const response = await fetch('/api' + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'content-type': 'application/json', 'x-allowance-client': 'local-prototype' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const value = await response.json();
  if (!response.ok) throw new Error(value.error || 'Testnet operation failed.');
  return value;
}

export async function getTestnetStatus(): Promise<TestnetStatus> {
  return api('/testnet');
}
export type PaymentStep = 'wallet' | 'agent' | 'escrow' | 'velo';

function toLocalInput(date: Date) {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

function projectIdFrom(input: string) {
  const value = input.trim();
  if (!value.includes('/')) return value;
  const url = new URL(value);
  const id = url.pathname.match(/^\/projects\/([a-zA-Z0-9_-]+)(?:\/|$)/)?.[1];
  if (url.protocol !== 'https:' || !['www.velo-build.dev', 'velo-build.dev'].includes(url.hostname) || !id) {
    throw new Error('Paste a Velo project page URL or project ID.');
  }
  return id;
}

function revealStep(target: HTMLElement | null) {
  for (let parent = target; parent; parent = parent.parentElement) {
    if (parent instanceof HTMLDetailsElement) parent.open = true;
  }
}

export function TestnetPanel({ data, focus, addSupplier }: { data: { suppliers: Supplier[]; policy: { perRequest: number }; requests: {id:string;status:string;paymentProgress?:{label:string}}[] }; focus?: PaymentStep; addSupplier: () => void }) {
  const [state, setState] = useState<TestnetStatus | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [wallet, setWallet] = useState('');
  const [deposit, setDeposit] = useState('');
  const [withdrawal, setWithdrawal] = useState('');
  const [supplier, setSupplier] = useState('');
  const [message, setMessage] = useState('');
  const [actionStep, setActionStep] = useState<PaymentStep>('wallet');
  const [projectInput, setProjectInput] = useState('');
  const [gasKey, setGasKey] = useState('');
  const [agentLabel, setAgentLabel] = useState('Allowance purchasing agent');
  const [cap, setCap] = useState(String(data.policy.perRequest / 1e7));
  const [capEnabled, setCapEnabled] = useState(true);
  const [expiry, setExpiry] = useState(() => toLocalInput(new Date(Date.now() + 48 * 3600_000)));
  const [expiryEnabled, setExpiryEnabled] = useState(true);
  function loadAgentTerms(value: TestnetStatus) {
    const saved = value.agentSettings;
    const verified = value.checks?.policy;
    setAgentLabel(saved?.label || 'Allowance purchasing agent');
    setCapEnabled(saved ? saved.maxAmount !== null : !verified || Number(verified.maxAmount) > 0);
    setCap(saved?.maxAmount ?? (verified && Number(verified.maxAmount) > 0 ? String(Number(verified.maxAmount) / 1e7) : String(data.policy.perRequest / 1e7)));
    setExpiryEnabled(saved ? saved.expiresAt !== null : !verified || verified.expiresAt !== null);
    const date = saved?.expiresAt ?? verified?.expiresAt;
    setExpiry(toLocalInput(date ? new Date(date) : new Date(Date.now() + 48 * 3600_000)));
  }
  const approved = data.suppliers.filter(s => s.approved);
  const supplierId = approved.some(s => s.id === supplier) ? supplier : approved[0]?.id || '';
  const paymentVersion=JSON.stringify(data.requests.filter(r=>r.status==='paid'||r.paymentProgress).map(r=>[r.id,r.status,r.paymentProgress?.label]));

  useEffect(() => {
    let active = true;
    void getTestnetStatus().then(async value => {
      if (!active) return;
      const restored = await restoreSavedWallet(value.owner);
      if (!active) return;
      setWallet(restored);
      setState(value);
      setProjectInput(value.projectId);
      loadAgentTerms(value);
    }).catch(e => { if (active) setError(e.message); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!state || busy) return;
    let active=true;
    void getTestnetStatus().then(value=>{if(active)setState(value);}).catch(()=>{});
    return ()=>{active=false;};
  }, [paymentVersion]);

  useEffect(() => {
    if (!focus || !state) return;
    const target = focus === 'wallet' ? document.getElementById('setup-connect') : null;
    const step = document.querySelector<HTMLElement>('#testnet-step-'+focus+' > details');
    revealStep(step);
    const destination = target || step?.querySelector('summary');
    destination?.focus({preventScroll:true});
    destination?.scrollIntoView({block:'start'});
  }, [focus, Boolean(state)]);

  async function run(label: string, operation: () => Promise<{hash?: string} | void>, step: PaymentStep = 'wallet', success = 'Done.') {
    revealStep(document.querySelector<HTMLElement>('#testnet-step-'+step+' > details'));
    setActionStep(step);
    setBusy(label);
    setError('');
    setMessage('');
    try {
      const result = await operation();
      setState(await getTestnetStatus());
      if (result?.hash) setMessage(success + ' Testnet transaction: ' + result.hash);
      else if (step !== 'wallet') setMessage(success);
    } catch (e) {
      setError(e && typeof e === 'object' && 'message' in e ? String(e.message) : 'The wallet operation did not complete.');
    } finally {
      setBusy('');
    }
  }

  async function checkTestnet(provider: string) {
    if (provider !== 'varial') return;
    const network = await getNetworkDetails();
    if (network.networkPassphrase !== TESTNET) throw new Error('Switch your wallet to Stellar Testnet.');
  }

  async function connect(reconnectOnly = false) {
    const kit = await getWalletKit();
    const saved = state?.owner;
    const restored = reconnectOnly && saved ? await restoreSavedWallet(saved) : '';
    const address = restored || (await kit.authModal()).address;
    if (reconnectOnly && address !== saved) {
      throw new Error('Choose the saved account ending in ' + saved?.slice(-6) + ' in your wallet. To switch accounts, use step 1.');
    }
    await checkTestnet(kit.selectedModule.productId);
    if (address === saved) {
      // Restoring signing access must not switch workspaces, clear amounts or submit a transfer.
      const current = await getTestnetStatus();
      if (current.owner !== address) throw new Error('The selected wallet changed. Refresh Connections and try again.');
      setWallet(address);
      setMessage('Owner wallet reconnected on Stellar Testnet.');
      return;
    }
    const selected: TestnetStatus = await api('/testnet/wallet', { address });
    setWallet(address);
    setProjectInput(selected.projectId);
    loadAgentTerms(selected);
    setGasKey('');
    setDeposit('');setWithdrawal('');
    setMessage('Testnet wallet connected. You can switch accounts from your wallet extension.');
  }

  async function sign(kind: string) {
    if (!state || wallet !== state.owner) throw new Error('Connect the active owner wallet first.');
    const kit = await getWalletKit();
    const current = await kit.fetchAddress();
    if (current.address !== wallet) {
      setWallet('');
      throw new Error('Your wallet account changed. Reconnect the saved owner wallet.');
    }
    try { await checkTestnet(kit.selectedModule.productId); }
    catch (error) { setWallet(''); throw error; }
    if (kind === 'registerAgent') {
      await api('/testnet/agent-settings', { address: wallet, settings: {
        label: agentLabel,
        maxAmount: capEnabled ? cap : null,
        expiresAt: expiryEnabled ? new Date(expiry).toISOString() : null,
      }});
    }
    const pending = await api('/testnet/prepare', { kind, amount: kind === 'defundEscrow' ? withdrawal : deposit });
    if (pending.owner !== wallet || pending.networkPassphrase !== TESTNET || pending.kind !== kind) {
      setWallet('');
      throw new Error('The wallet or transaction changed. Refresh Connections before trying again.');
    }
    setBusy('waiting for your approval in the wallet extension');
    const signed = await kit.signTransaction(pending.unsignedXdr, { networkPassphrase: pending.networkPassphrase, address: pending.owner });
    if (!signed.signedTxXdr) throw new Error('The wallet did not sign.');
    setBusy('confirming your update on Stellar Testnet');
    return api('/testnet/submit-setup', { id: pending.id, signedXdr: signed.signedTxXdr });
  }

  if (!state) return error ? <p role="alert" className="form-error">{error}</p> : <p role="status">Loading Testnet setup…</p>;
  const connected = !!wallet && wallet === state.owner;
  const checks = state.checks;
  const deviceRegistered = !!state.owner && checks?.deviceOwner === state.owner;
  const spendingPermission = checks?.policy;
  const permissionExpired = !!spendingPermission?.expiresAt && Date.parse(spendingPermission.expiresAt) <= Date.now();
  const canApproveSpending = !busy && connected && state.initialized && deviceRegistered && !spendingPermission;
  const balance = checks?.escrow === undefined || checks.error ? null : Number(checks.escrow) / 1e7;
  const supplierLinked = state.boundSuppliers.includes(supplierId);
  const veloProjectUrl = state.projectId ? `https://www.velo-build.dev/projects/${encodeURIComponent(state.projectId)}` : '';
  const nextStep = nextPaymentStep(state, connected);
  const showHandoff = !!veloProjectUrl && !state.gasKeyStored;
  const walletHint = state.owner ? 'Reconnect the saved wallet in step 1 to make changes.' : 'Connect your owner wallet in step 1 to get started.';
  function continueSetup() {
    if (!nextStep || busy) return;
    if (nextStep.target === 'setup-connect') {
      void run('wallet connection', connect);
      return;
    }
    const target = document.getElementById(nextStep.target);
    revealStep(target);
    target?.focus({preventScroll: true});
    target?.scrollIntoView({block: 'center'});
  }
  function feedback(step: PaymentStep) {
    if (actionStep !== step) return null;
    return <div className="payment-feedback">
      <div role="status">{!busy && message && <p className="notice">{message}</p>}</div>
      {!busy && message && nextStep && <button type="button" className="text-btn" onClick={continueSetup}>{nextStep.title} →</button>}
      {error && <p role="alert" className="form-error">{error}</p>}
    </div>;
  }
  return <section className="testnet-panel">
    <div className="section-head">
      <div><h2>Set up test payments</h2><p>Use Stellar Testnet to try team spending with test XLM.</p></div>
      <span className="badge neutral">Testnet</span>
    </div>
    <div className="setup-next-action">
      <div><p>{nextStep ? 'Next setup step' : 'Setup saved'}</p>
        <h3>{nextStep?.title || 'Test payment settings are in place'}</h3>
        <p>{nextStep?.detail || 'Noir has a recorded spending permission and escrow balance. Velo checks sponsorship when a payment is sent.'}</p>
      </div>
      {nextStep && <button id={nextStep.target === 'setup-connect' ? 'setup-connect' : undefined} type="button" className="primary-btn" disabled={!!busy} onClick={continueSetup}>
        {nextStep.target === 'setup-connect' ? 'Connect wallet' : 'Continue setup'}
      </button>}
    </div>
    {state.deploymentChanged && <div className="notice" role="status"><ShieldCheck size={18}/><p><strong>Noir payment setup has changed.</strong> Your wallet and past receipts are saved. Refresh the setup, register your wallet, authorize Koa and add test funds on the updated contracts. Previous escrow funds stay on the earlier contracts and are not moved automatically. In Velo Gas Station, allow the new escrow address shown in step 4. Finish pending earlier payments before starting another.</p></div>}
    <ol className="testnet-steps">
      <li id="testnet-step-wallet">
        <details className="connection-step"><summary>Owner wallet <small>{connected ? 'Connected' : state.owner ? 'Saved · reconnect to sign' : 'Choose a wallet'}</small></summary>
        <p>Unlock your wallet extension, switch its network to <strong>Stellar Testnet</strong>, then connect the account that will own the team’s funds. Use this same account in Velo.</p>
        {nextStep?.target !== 'setup-connect' && <button id="setup-connect" className="secondary-btn" disabled={!!busy} onClick={() => void run('wallet connection', connect)}><Wallet size={15}/>{state.owner ? 'Connect or add wallet' : 'Connect owner wallet'}</button>}
        {state.wallets.length > 0 && <label>Saved wallet<select value={state.owner} disabled={!!busy} onChange={e => {const address=e.target.value;if(!address)return;void run('wallet switch',async()=>{
          const next:TestnetStatus=await api('/testnet/wallet',{address});setWallet('');setProjectInput(next.projectId);setGasKey('');setDeposit('');setWithdrawal('');loadAgentTerms(next);
          setWallet(await restoreSavedWallet(next.owner));
        });}}><option value="" disabled>Choose a saved wallet</option>{state.wallets.map(w => <option key={w.owner} value={w.owner}>{w.owner.slice(0,8)}…{w.owner.slice(-6)}{w.projectId ? ' · Velo linked' : ''}</option>)}</select></label>}
        {state.owner && <button className="text-btn" disabled={!!busy} onClick={() => void run('wallet disconnect',async()=>{
          await api('/testnet/disconnect',{});setWallet('');setProjectInput('');setGasKey('');setDeposit('');setWithdrawal('');if(walletKit)await walletKit.then(kit=>kit.disconnect()).catch(()=>{});
          setMessage('Wallet disconnected. Saved settings and past payments are still available.');
        })}>Disconnect active wallet</button>}
        {state.owner && <small>{connected ? 'Connected' : 'Saved wallet'} · {state.owner}</small>}
        {state.owner && !connected && <p>To enable wallet actions, unlock the saved account on Stellar Testnet, then choose <strong>{nextStep?.target === 'setup-connect' ? 'Connect wallet' : 'Connect or add wallet'}</strong>. Your saved setup is still here.</p>}
        {connected && <a className="text-btn" href={'https://friendbot.stellar.org/?addr=' + encodeURIComponent(wallet)} target="_blank" rel="noreferrer">Fund a new wallet with Friendbot <ExternalLink size={14}/></a>}
        {feedback('wallet')}
        </details>
      </li>
      <li id="testnet-step-agent">
        <details className="connection-step"><summary>Noir spending permission <small>{permissionExpired ? 'Expired' : spendingPermission ? 'Recorded' : 'Set permission'}</small></summary>
        <p>Set the most Koa can spend on one purchase and when that permission expires. Your wallet signs each change on Stellar Testnet.</p>
        <details className="payment-details setup-help"><summary>How to connect Noir</summary>
          <ol className="payment-guide">
            <li><strong>Fund your owner wallet.</strong> If this is a new Testnet account, use <b>Fund a new wallet with Friendbot</b> in step 1. Wait for funding to finish.</li>
            <li><strong>Create the payment accounts here.</strong> Select <b>Create test payment accounts</b>. When you see <b>Test accounts created</b>, Koa has an agent and a demo recipient.</li>
            <li><strong>Register the wallet.</strong> Select <b>Register wallet with Noir</b> and approve the registration in your wallet extension. Wait for <b>Ready to authorize</b>.</li>
            <li><strong>Authorize the agent.</strong> Set the per-payment limit and end date you want. Select <b>Review and approve spending</b> and sign in your extension. Once you see <b>Permission recorded</b>, add your purchase funds in step 3.</li>
          </ol>
          <p>If a wallet action is disabled, reconnect the same account in step 1. After signing, use <b>Refresh setup status</b> to check the result.</p>
        </details>
        <p className="payment-step-status"><strong>{checks?.error ? 'Status unavailable' : permissionExpired ? 'Permission expired' : spendingPermission ? 'Permission recorded' : deviceRegistered ? 'Ready to authorize' : state.initialized ? 'Test accounts created' : 'Setup needed'}</strong>
          {' · '}{checks?.error ? 'Refresh the payment setup to try again.' : spendingPermission ? `${spendingPermission.maxAmount === '0' ? 'No separate limit per payment' : `${Number(spendingPermission.maxAmount) / 1e7} XLM per payment`} · ${spendingPermission.expiresAt ? `${permissionExpired ? 'Expired' : 'Ends'} ${new Date(spendingPermission.expiresAt).toLocaleString()}` : 'No end date'}` : deviceRegistered ? 'Set a limit and approve it in your wallet.' : state.initialized ? 'Register your wallet and check its status.' : 'Create the accounts used to send and receive test payments.'}
        </p>
        {!connected && <p>{walletHint}</p>}
        <div className="testnet-actions">
          <button id="setup-accounts" className="secondary-btn" disabled={!!busy || !connected} onClick={() => void run('preparing test payment accounts', () => api('/testnet/initialize', {}), 'agent', 'Test payment accounts are ready.')}>{state.initialized ? 'Check and fund test accounts' : 'Create test payment accounts'}</button>
          <button id="setup-inspect" className="secondary-btn" disabled={!!busy} onClick={() => void run('checking Noir on Stellar Testnet', () => api('/testnet/inspect', {}), 'agent', 'Setup status refreshed.') }><RefreshCw size={15}/>Refresh setup status</button>
        </div>
        {(state.agent || checks) && <details className="payment-details">
          <summary>Technical details</summary>
          {state.agent && <small>Agent: {state.agent}<br/>Test payment recipient: {state.merchant}</small>}
          {checks && <><ul>{checks.contracts.map(c => <li key={c.name}>{c.name}: {c.exists ? 'Present on Testnet' : 'Unverified'}</li>)}</ul>
          <small>{checks.error || `Registered wallet: ${checks.deviceOwner || 'Pending registration'}`}</small></>}
        </details>}
        <div className="testnet-actions">
          <button id="setup-register" className="secondary-btn" disabled={!!busy || !connected || !state.initialized || deviceRegistered} onClick={() => void run('preparing wallet registration', () => sign('registerDevice'), 'agent', 'Wallet registration confirmed.')}>{deviceRegistered ? 'Wallet registered with Noir' : 'Register wallet with Noir'}</button>
        </div>
        <form className="agent-terms" onSubmit={e => { e.preventDefault(); if (canApproveSpending) void run('preparing spending permission', () => sign('registerAgent'), 'agent', 'Spending permission confirmed.'); }}>
          <label>Payment agent name<input id="setup-terms" required minLength={2} maxLength={80} value={agentLabel} onChange={e => setAgentLabel(e.target.value)}/></label>
          <label className="agent-option"><input type="checkbox" checked={capEnabled} onChange={e => setCapEnabled(e.target.checked)}/>Limit each payment</label>
          {capEnabled && <label>Maximum per payment (test XLM)<input required inputMode="decimal" pattern="[0-9]+(\.[0-9]{1,7})?" value={cap} onChange={e => setCap(e.target.value)}/></label>}
          <p>Team and project spending limits also apply.</p>
          <label className="agent-option"><input type="checkbox" checked={expiryEnabled} onChange={e => setExpiryEnabled(e.target.checked)}/>Set an end date for spending permission</label>
          {expiryEnabled && <label>Permission ends (your local time)<input type="datetime-local" required value={expiry} onChange={e => setExpiry(e.target.value)}/></label>}
          {spendingPermission ? <>
            <p>To update the limit or end date, first remove the current permission, then approve the new settings. Spending pauses between those two approvals.</p>
            <button type="button" className="secondary-btn" disabled={!!busy || !connected} onClick={() => void run('preparing to remove spending permission', () => sign('revokeAgent'), 'agent', 'Previous permission removed. Review and approve the new settings when ready.')}>Remove current permission</button>
          </> : <button className="secondary-btn" disabled={!canApproveSpending}>Review and approve spending</button>}
        </form>
        {feedback('agent')}
        </details>
      </li>
      <li id="testnet-step-escrow">
        <details className="connection-step"><summary>Purchase funds <small>{balance===null ? 'Check balance' : 'View balance'}</small></summary>
        <p>Move test XLM between your owner wallet and Noir escrow. You approve each transfer in your wallet.</p>
        <details className="payment-details"><summary>How to add or return test funds</summary>
          <ol className="payment-guide">
            <li>Unlock the saved account in this browser on Stellar Testnet. Select <strong>Reconnect wallet</strong> if prompted. For a new wallet, use the Friendbot link in step 1.</li>
            <li>Enter how much to set aside, select <strong>Review and add funds</strong>, and confirm in your wallet. Use <strong>Refresh balance</strong> to check what’s available.</li>
            <li>To take unused test XLM back, enter an amount under <strong>Amount to return</strong>, select <strong>Review and return funds</strong>, and confirm.</li>
          </ol>
        </details>
        <p className="payment-step-status"><strong>{balance === null ? 'Balance unavailable' : balance > 0 ? 'Test funds available' : 'No test funds added'}</strong>
          {' · '}{balance === null ? (deviceRegistered ? 'Refresh the balance to check your funds.' : 'Complete wallet registration in step 2.') : `Last checked balance: ${balance} test XLM`}
        </p>
        {!connected && <div className="setup-next-action">
          <div><strong>{state.owner ? 'Unlock your wallet to add or return funds' : 'Connect your owner wallet first'}</strong>
            <p>{state.owner ? 'Select the account ending in ' + state.owner.slice(-6) + ' on Stellar Testnet in this browser.' : 'Choose a wallet on Stellar Testnet to start setup.'}</p>
          </div>
          <button type="button" className="primary-btn" disabled={!!busy} onClick={() => void run('wallet connection', () => connect(!!state.owner), 'escrow', 'Owner wallet connected on Stellar Testnet.')}>
            <Wallet size={16}/>{busy === 'wallet connection' ? 'Connecting…' : state.owner ? 'Reconnect wallet' : 'Connect wallet'}
          </button>
        </div>}
        {connected && !deviceRegistered && <p role="status">{!checks || checks.error
          ? 'Refresh the balance to check your Noir registration.'
          : 'Complete Noir registration in step 2 before adding or returning funds.'}</p>}
        <button id="setup-balance" className="text-btn" disabled={!!busy || !state.owner} onClick={() => void run('checking funds on Stellar Testnet', () => api('/testnet/inspect', {}), 'escrow', 'Balance check finished.') }><RefreshCw size={14}/>Refresh balance</button>
        <div className="testnet-actions">
          <label>Amount to add (test XLM)<input id="setup-deposit" inputMode="decimal" value={deposit} onChange={e => setDeposit(e.target.value)}/></label>
          <button className="secondary-btn" disabled={!!busy || !connected || !deposit.trim() || !deviceRegistered} onClick={() => void run('preparing your deposit', async () => {const result=await sign('fundEscrow');setDeposit('');return result;}, 'escrow', 'Funds added.')}>Review and add funds</button>
        </div><div className="testnet-actions">
          <label>Amount to return (test XLM)<input inputMode="decimal" value={withdrawal} onChange={e => setWithdrawal(e.target.value)}/></label>
          <button className="secondary-btn" disabled={!!busy || !connected || !withdrawal.trim() || !deviceRegistered} onClick={() => void run('preparing your withdrawal', async () => {const result=await sign('defundEscrow');setWithdrawal('');return result;}, 'escrow', 'Funds returned to your wallet.')}>Review and return funds</button>
        </div>
        {feedback('escrow')}
        </details>
      </li>
      <li id="testnet-step-velo">
        <details className="connection-step"><summary>Velo payment fees <small>{state.gasKeyStored ? 'Settings saved' : state.projectId ? 'Project saved' : 'Link a project'}</small></summary>
        <p>Velo Gas Station covers the Stellar network fees for eligible test payments. Link your Velo Testnet project and save its Gas Station key.</p>
        <p className="payment-step-status"><strong>{state.gasKeyStored ? 'Velo settings saved' : state.projectId ? 'Project saved' : 'Project needed'}</strong>
          {' · '}{state.gasKeyStored ? 'Velo checks the fee setup when a payment is sent.' : state.projectId ? 'Add the Gas Station key from your Velo project.' : 'Open Velo and paste the URL of your registered Testnet project.'}
        </p>
        {!connected && <p>{walletHint}</p>}
        {showHandoff && <VeloHandoff address={state.contracts?.paymentEscrow} projectUrl={veloProjectUrl}/>}
        <details className="payment-details setup-help"><summary>How to connect Velo Gas Station</summary>
          <ol className="payment-guide">
            <li id="setup-velo-project" tabIndex={-1}><strong>Register your project in Velo.</strong> Open the <a href="https://www.velo-build.dev/dashboard" target="_blank" rel="noreferrer">Velo dashboard</a> with the owner wallet from step 1. Check for <b>Stellar Testnet</b>. In the project switcher choose <b>Create project</b>, save the draft, then select <b>Register Project On-Chain</b> and approve in your wallet. An existing <b>Registered</b> project is ready for the next step.</li>
            <li><strong>Save the project in KoaSpend.</strong> In Velo, open <b>Verify → Contracts</b>. Copy that page’s URL, paste it in <a href="#velo-project-input">Velo project URL or ID</a>, and select <b>Save project</b>.</li>
            <li><strong>Link the Noir escrow.</strong> In {veloProjectUrl ? <a href={veloProjectUrl + '/contracts'} target="_blank" rel="noreferrer">Verify → Contracts</a> : <b>Verify → Contracts</b>}, paste your KoaSpend escrow contract ID, select <b>Add contract</b> and approve in your wallet. Wait for the contract to show <b>Active</b>.
              {showHandoff ? <a href="#setup-velo-handoff">Go to the escrow address and Velo links</a> :
                <EscrowAddress key={state.contracts?.paymentEscrow} address={state.contracts?.paymentEscrow} contractsUrl={veloProjectUrl ? veloProjectUrl + '/contracts' : undefined}/>}
            </li>
            <li><strong>Fund the fee wallet in Velo.</strong> Open {veloProjectUrl ? <a href={veloProjectUrl + '/gas'} target="_blank" rel="noreferrer">Pay → Gas Station</a> : <b>Pay → Gas Station</b>}. Under <b>Overview → Relayer funding and controls</b>, fund the displayed relayer with test XLM. Select <b>Refresh balance</b> and check for a verified positive balance. This wallet pays network fees. The escrow in step 3 pays for purchases.</li>
            <li><strong>Activate sponsorship from Overview.</strong> Under <b>Review sponsorship settings</b>, check the limits and linked escrow. Select <b>Enable sponsorship with these settings</b>. Once the policy summary shows <b>Enabled</b>, use <b>Settings → Save policy</b> to change the daily fee cap or hourly quota.</li>
            <li><strong>Save a Gas key in KoaSpend.</strong> In {veloProjectUrl ? <a href={veloProjectUrl + '/api-keys'} target="_blank" rel="noreferrer">Build → API Keys</a> : <b>Build → API Keys</b>}, choose <b>Generate key</b>, enter a label and select <b>Gas Station · Testnet</b> under <b>API access</b>. Generate the key, paste it in {state.projectId ? <a href="#velo-key-input">Testnet Gas Station key</a> : <b>Testnet Gas Station key</b>}, then select <b>Save key</b>.</li>
          </ol>
          <p><b>First policy save failed?</b> Check that the contract is Active and the relayer balance is verified, then finish activation under Overview. Return here when Velo shows Enabled.</p>
        </details>
        <form className="testnet-actions" onSubmit={e => {
          e.preventDefault();
          void run('Velo project link', async () => {
            const projectId = projectIdFrom(projectInput);
            const selected: TestnetStatus = await api('/testnet/wallet', { address: wallet, projectId });
            setProjectInput(selected.projectId);
            setGasKey('');
          }, 'velo', 'Velo project saved for this wallet.');
        }}>
          <label>Velo project URL or ID<input id="velo-project-input" value={projectInput} onChange={e => setProjectInput(e.target.value)} required maxLength={400} placeholder="Paste the Velo project page URL"/></label>
          <button className="secondary-btn" disabled={!!busy || !connected || !projectInput.trim()}>Save project</button>
          <a className="secondary-btn" href={state.gasStationUrl || 'https://www.velo-build.dev/dashboard'} target="_blank" rel="noreferrer">{state.projectId ? 'Open Gas Station' : 'Open Velo dashboard'} <ExternalLink size={14}/></a>
        </form>
        {state.projectId && <form className="testnet-actions" onSubmit={e => {
          e.preventDefault();
          void run('Gas key setup', async () => {
            await api('/testnet/gas-key', { address: wallet, projectId: state.projectId, key: gasKey });
            setGasKey('');
          }, 'velo', 'Gas Station key saved for this project.');
        }}>
          <label>Testnet Gas Station key<input id="velo-key-input" type="password" autoComplete="off" value={gasKey} onChange={e => setGasKey(e.target.value)} maxLength={80} required placeholder={state.gasKeyStored ? 'Protected key saved' : 'Paste the key from Velo'}/></label>
          <button className="secondary-btn" disabled={!!busy || !connected || !gasKey.trim()}>Save key</button>
        </form>}
        <h4 className="payment-subheading">Optional setup for a test purchase</h4>
        <p>A supplier is a shop or service your team can request to buy from, such as a print shop or a design tool. All Testnet payments go to the workspace demo recipient. The actual business receives no payment.</p>
        <p className="payment-step-status"><strong>{supplierLinked ? 'Demo recipient linked' : 'Demo recipient for purchase testing'}</strong>
          {' · '}{supplierLinked ? 'This supplier is linked in your setup records.' : state.initialized ? 'The workspace demo recipient is ready. Linking a supplier is optional.' : 'Create the demo recipient in step 2.'}
        </p>
        <div className="testnet-actions">
          {approved.length > 0 && <label>Approved shop or service<select value={supplierId} disabled={!!busy} onChange={e => setSupplier(e.target.value)}>
            {approved.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select></label>}
          {approved.length ? <button className="secondary-btn" disabled={!!busy || !state.initialized || !supplierId || supplierLinked} onClick={() => void run('linking the demo recipient', () => api('/testnet/bind-supplier', { supplierId }), 'velo', 'Demo recipient linked.')}>{supplierLinked ? 'Demo recipient linked' : 'Link demo recipient'}</button>
            : <button className="secondary-btn" disabled={!!busy} onClick={addSupplier}>Add a supplier</button>}
        </div>
        {feedback('velo')}
        </details>
      </li>
    </ol>
    <div role="status">{busy && <div className="toast"><LoaderCircle size={16} className="spin" aria-hidden="true"/><span>In progress: {busy}…</span></div>}</div>
    {state.operations.length > 0 && <div className="surface-list">{state.operations.map(op => <div className="memory-note" key={op.id}><div>
      <strong>{op.id}: {paymentOperationLabels[op.state==='claimed'&&op.result?.status==='claimed'&&!op.authorizationProofHash?'velo_claimed':op.state] || 'Check payment status'}</strong>
      {op.error && <p>{op.error}</p>}
      <small className="payment-contract-address">{op.identity && <>Velo tracking ID: {op.identity.requestId}<br/></>}
        Authorization hash: {op.authorizationProofHash || op.result?.outerTransactionHash || op.transactionHash || 'Not available'}<br/>
        Recipient claim hash: {op.claimHash || 'Not available'}</small>
    </div></div>)}</div>}
  </section>;
}
