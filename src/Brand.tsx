import { useEffect, useId, useRef, useState } from 'react';
import { Pause, Play, ShieldCheck, Users } from 'lucide-react';

export function Brand() {
  return <a className="brand koaspend-brand" href="/" aria-label="KoaSpend, return to story">
    <strong>KoaSpend</strong>
  </a>;
}

const portrait = '/story/assets/koa-3d.webp';
const eyelids = '/story/assets/lids.webp';

function KoaPortrait({ paused }: { paused: boolean }) {
  const face = useRef<HTMLButtonElement>(null);
  const winkTimer = useRef<number | undefined>(undefined);
  const [winking, setWinking] = useState(false);
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, '');

  useEffect(() => () => window.clearTimeout(winkTimer.current), []);
  useEffect(() => {
    const button = face.current;
    if (!button || paused) return;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let frame = 0;
    let restTimer: number | undefined;
    function rest() {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(restTimer);
      button?.removeAttribute('data-looking');
    }
    function look(e: PointerEvent) {
      if (e.pointerType !== 'mouse' || reduceMotion.matches || !button) return;
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => {
        const r = button.getBoundingClientRect();
        const x = Math.max(-14, Math.min(14, ((e.clientX-r.left)/r.width-.53)*27));
        const y = Math.max(-9, Math.min(9, ((e.clientY-r.top)/r.height-.51)*22));
        button.style.setProperty('--look-x', x+'px');
        button.style.setProperty('--look-y', y+'px');
        button.dataset.looking = 'true';
        window.clearTimeout(restTimer);
        restTimer = window.setTimeout(rest, 1050);
      });
    }
    window.addEventListener('pointermove', look, {passive:true});
    window.addEventListener('blur', rest);
    reduceMotion.addEventListener('change', rest);
    return () => {
      rest();
      window.removeEventListener('pointermove', look);
      window.removeEventListener('blur', rest);
      reduceMotion.removeEventListener('change', rest);
    };
  }, [paused]);

  function wink() {
    window.clearTimeout(winkTimer.current);
    setWinking(true);
    winkTimer.current = window.setTimeout(() => setWinking(false), 430);
  }

  return <button ref={face} type="button" className="koa-portrait" title="Tap Koa for a wink" aria-label="Tap Koa for a wink" data-winking={winking} onClick={wink}>
    <img src={portrait} className="koa-face" alt="" draggable={false}/>
    <svg className="koa-gaze" viewBox="0 0 1448 1086" aria-hidden="true">
      <defs>
        <clipPath id={id+'-sockets'}><path d="M542 667C521 601 560 540 616 539C676 536 716 594 710 649C679 689 617 699 558 697Z M856 512C860 456 899 422 952 443C997 459 1020 500 1022 542C982 588 934 608 886 593C867 573 857 545 856 512Z"/></clipPath>
        <clipPath id={id+'-irises'}><ellipse cx="635" cy="618" rx="70" ry="70"/><ellipse cx="924" cy="522" rx="67" ry="69"/></clipPath>
        <radialGradient id={id+'-white'}><stop stopColor="#fffcfa"/><stop offset="1" stopColor="#ebe6eb"/></radialGradient>
      </defs>
      <g clipPath={'url(#'+id+'-sockets)'}><rect width="1448" height="1086" fill={'url(#'+id+'-white)'}/>
        <g className="koa-pupils"><image href={portrait} width="1448" height="1086" clipPath={'url(#'+id+'-irises)'}/></g>
      </g>
    </svg>
    <img src={eyelids} className="koa-lid left" alt="" draggable={false}/>
    <img src={eyelids} className="koa-lid right" alt="" draggable={false}/>
  </button>;
}

export function AuthBrandingPanel({role}:{role:'owner'|'member'}) {
  const owner=role==='owner';
  const RoleIcon=owner ? ShieldCheck : Users;
  const [still,setStill]=useState(false);
  return <aside className="welcome-art studio-art" data-still={still}>
    <div className="art-top"><Brand/><button className="scene-motion" type="button" onClick={()=>setStill(!still)} aria-label={still ? 'Play illustration motion' : 'Pause illustration motion'}>{still ? <Play size={16}/> : <Pause size={16}/>}</button></div>
    <div className="studio-scene">
      <div className="scene-orbit" aria-hidden="true"/><div className="scene-orbit second"/>
      <img className="scene-coin" src="/story/assets/coin.webp" alt=""/>
      <img className="scene-receipt" src="/story/assets/receipt.webp" alt=""/>
      <div className="koa-perch">
        <KoaPortrait paused={still}/>
        <div className="workspace-pass" aria-label="Workspace access preview">
        <span className="pass-icon"><RoleIcon size={24}/></span>
        <div key={role}><small>Workspace access</small><strong>{owner ? 'Owner' : 'Team member'}</strong><span>{owner ? 'Manage budgets and review requests' : 'Request purchases for assigned work'}</span></div>
        </div>
      </div>
    </div>
    <div className="studio-caption"><h1>A workspace for<br/>your team’s spending.</h1></div>
  </aside>;
}
