import {useEffect, useRef, useState} from 'react';
import {CheckCircle2, LoaderCircle, CircleAlert} from 'lucide-react';
import type {StartupState} from './startup';

// Fast connections remain silent; only a visible wait needs a completion notice.
export function ConnectionNotice({state, retry}:{state:StartupState; retry:()=>void}) {
  const [visible, setVisible] = useState(false);
  const reportedWait = useRef(false);
  useEffect(()=>{
    let timer:ReturnType<typeof setTimeout> | undefined;
    if(state==='connecting') {
      setVisible(false);
      timer=setTimeout(()=>{reportedWait.current=true;setVisible(true);},1500);
    } else if(state==='error') {
      reportedWait.current=true;
      setVisible(true);
    } else if(reportedWait.current) {
      setVisible(true);
      timer=setTimeout(()=>{setVisible(false);reportedWait.current=false;},4000);
    } else setVisible(false);
    return()=>clearTimeout(timer);
  },[state]);
  return <div className="connection-notice-region" role="status" aria-live="polite" aria-atomic="true">
    {visible&&<div className={'connection-notice connection-notice--'+state}>
      {state==='connecting'?<LoaderCircle size={18} className="spin" aria-hidden="true"/>:state==='error'?<CircleAlert size={18} aria-hidden="true"/>:<CheckCircle2 size={18} aria-hidden="true"/>}
      <div><strong>{state==='connecting'?'Connecting to workspace…':state==='error'?'Connection interrupted':'Workspace ready'}</strong>
      {state!=='ready'&&<p>{state==='connecting'?'The demo server is waking up. You can fill in your details.':'Your entries are still here. Try connecting again.'}</p>}</div>
      {state==='error'&&<button type="button" onClick={retry}>Retry connection</button>}
    </div>}
  </div>;
}
