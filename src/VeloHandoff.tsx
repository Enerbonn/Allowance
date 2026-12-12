import { useRef, useState } from 'react';
import { Copy, ExternalLink } from 'lucide-react';

export function EscrowAddress({ address, contractsUrl }: { address?: string; contractsUrl?: string }) {
  const code = useRef<HTMLElement>(null);
  const [feedback, setFeedback] = useState('');
  async function copyAddress() {
    if (!address) return;
    try {
      await navigator.clipboard.writeText(address);
      setFeedback('Escrow address copied.');
    } catch {
      if (code.current) {
        code.current.focus();
        const range = document.createRange();
        range.selectNodeContents(code.current);
        const selection = window.getSelection();
        selection?.removeAllRanges();
        selection?.addRange(range);
      }
      setFeedback('Use your device’s Copy command on the selected address.');
    }
  }
  if (!address) return <p>The escrow address is unavailable. Reload Connections before linking a contract.</p>;
  return <div className="escrow-copy">
    <code className="payment-contract-address" ref={code} tabIndex={-1}>{address}</code>
    <div className="handoff-actions">
      <button type="button" className="secondary-btn" onClick={() => void copyAddress()}><Copy size={15}/>Copy escrow address</button>
      {contractsUrl && <a className="secondary-btn" href={contractsUrl} target="_blank" rel="noreferrer">Open Velo Contracts <ExternalLink size={14}/></a>}
    </div>
    <span role="status">{feedback}</span>
  </div>;
}

export function VeloHandoff({ address, projectUrl }: { address?: string; projectUrl: string }) {
  return <section className="velo-handoff" aria-labelledby="setup-velo-handoff">
    <h4 id="setup-velo-handoff" tabIndex={-1}>Finish setup in your Velo project</h4>
    <ol>
      <li><strong>Link the Noir escrow.</strong> In Contracts, choose <b>Add contract</b>, paste this address and approve in your wallet.
        <EscrowAddress key={address} address={address} contractsUrl={projectUrl + '/contracts'}/>
      </li>
      <li><strong>When the contract shows Active, enable sponsorship.</strong> In Gas Station, open <b>Overview → Relayer funding and controls</b>. Fund the relayer with test XLM and select <b>Refresh balance</b>. Once the balance is verified, open <b>Review sponsorship settings</b> and select <b>Enable sponsorship with these settings</b>.
        <a href={projectUrl + '/gas'} target="_blank" rel="noreferrer">Open Velo Gas Station <ExternalLink size={14}/></a>
      </li>
      <li><strong>When sponsorship shows Enabled, create the key.</strong> Under <b>Generate key → API access</b>, choose <b>Gas Station · Testnet</b>. Return to the <a href="#velo-key-input">Gas Station key field</a> and select <b>Save key</b>.
        <a href={projectUrl + '/api-keys'} target="_blank" rel="noreferrer">Open Velo API Keys <ExternalLink size={14}/></a>
      </li>
    </ol>
  </section>;
}
