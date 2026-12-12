// Koa stays silent and reacts to the pointer, taps and keyboard activation.
(()=>{
  const hero=$('.mascot')
  let timer=0, visible=true
  let active=null, idleStart=0, tapStart=-Infinity
  let aim=null, aimUntil=0
  // Keep the eye whites clipped to the original sockets. Move both irises together.
  hero.insertAdjacentHTML('beforeend',`<svg class="gaze" viewBox="0 0 1448 1086" aria-hidden="true">
    <defs>
      <clipPath id="sockets"><path d="M542 667C521 601 560 540 616 539C676 536 716 594 710 649C679 689 617 699 558 697Z M856 512C860 456 899 422 952 443C997 459 1020 500 1022 542C982 588 934 608 886 593C867 573 857 545 856 512Z"/></clipPath>
      <clipPath id="irises"><ellipse cx="635" cy="618" rx="70" ry="70"/><ellipse cx="924" cy="522" rx="67" ry="69"/></clipPath>
      <radialGradient id="white"><stop stop-color="#fffcfa"/><stop offset="1" stop-color="#ebe6eb"/></radialGradient>
    </defs>
    <g clip-path="url(#sockets)"><rect width="1448" height="1086" fill="url(#white)"/>
      <g class="pupils"><image href="/story/assets/koa-3d.webp" width="1448" height="1086" clip-path="url(#irises)"/></g>
    </g></svg>
    <span aria-hidden="true" class="expression eyeL"></span><span aria-hidden="true" class="expression eyeR"></span>
    <span aria-hidden="true" class="expression lips smile"></span><span aria-hidden="true" class="expression lips round"></span>
    <span aria-hidden="true" class="joy">♥</span>`)
  hero.addEventListener('click',()=>{
    const now=performance.now()
    if(now-tapStart<820)return
    tapStart=now
    tick()
  })
  function reset(){
    aimUntil=0;tapStart=-Infinity
    idleStart=performance.now();tick()
  }
  document.addEventListener('visibilitychange',reset)
  document.addEventListener('motionchange',reset)
  addEventListener('pageshow',reset)
  new IntersectionObserver(entries=>{
    visible=entries[0].isIntersecting
    tick()
  }).observe(hero)
  document.addEventListener('pointermove',e=>{
    if(still||e.pointerType!=='mouse'||!active)return
    const r=active.getBoundingClientRect()
    aim=[Math.max(-14,Math.min(14,(e.clientX-r.left-r.width*.53)/r.width*27)),Math.max(-9,Math.min(9,(e.clientY-r.top-r.height*.51)/r.height*22))]
    aimUntil=performance.now()+1050
    tick()
  },{passive:true})
  function pose(b,eyes,mouth,look,heart){
    if(b.dataset.eyes!==eyes)b.dataset.eyes=eyes
    if(b.dataset.mouth!==mouth)b.dataset.mouth=mouth
    b.classList.toggle('cheer',heart)
    b.classList.toggle('looking',!!look)
    if(look){
      b.style.setProperty('--lookX',look[0]+'px')
      b.style.setProperty('--lookY',look[1]+'px')
    }
  }
  const syllables=['smile','open','round','open','smile','round','open','open','smile','open','round']
  function tick(){
    clearTimeout(timer);timer=0
    const now=performance.now(), next=!document.hidden&&visible?hero:null
    if(active!==next){
      if(active)pose(active,'open','open',null,false)
      active=next;idleStart=now
    }
    if(!active)return
    const tap=now-tapStart, touched=tap<780
    if(still){
      pose(active,touched?'wink':'open','open',null,touched)
      if(touched)timer=setTimeout(tick,782-tap)
      return
    }
    const phase=(now-idleStart)%14800
    const blink=[1900,5500,5730,9360,13250].some(t=>phase>=t&&phase<t+145)
    let eyes=blink?'shut':'open', mouth='open', look=null
    if(phase>3200&&phase<4460)look=[-12,5]
    if(phase>10300&&phase<11500)look=[12,-5]
    if(phase>6600&&phase<8250)mouth='smile'
    if(phase>12000&&phase<12800)mouth=syllables[Math.floor((phase-12000)/120)]
    if(aimUntil>now)look=aim
    if(touched){look=null;eyes=tap<430?'wink':'open';mouth='open'}
    pose(active,eyes,mouth,look,touched)
    const moving=touched||aimUntil>now
    const cues=[1900,2045,3200,4460,5500,5645,5730,5875,6600,8250,9360,9505,10300,11500,12000,12800,13250,13395,14800]
    const delay=moving||(phase>=12000&&phase<12800)?48:Math.max(16,cues.find(t=>t>phase)-phase)
    timer=setTimeout(tick,delay)
  }
  reset()
})()
