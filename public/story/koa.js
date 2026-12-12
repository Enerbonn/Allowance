// Both portraits use the same face rig. Only the visible one runs.
(()=>{
  const hero=$('.mascot'), popup=$('.peek'), buddies=[hero,popup]
  let timer=0, visible=true
  let active=null, idleStart=0, talkUntil=0, talkStart=0, tapStart=-Infinity, happyUntil=0
  let aim=null, aimUntil=0, lastInput=0
  for(const [i,b] of buddies.entries()){
    // Keep the eye whites clipped to the original sockets. Move both irises together.
    b.insertAdjacentHTML('beforeend',`<svg class="gaze" viewBox="0 0 1448 1086" aria-hidden="true">
      <defs>
        <clipPath id="sockets${i}"><path d="M542 667C521 601 560 540 616 539C676 536 716 594 710 649C679 689 617 699 558 697Z M856 512C860 456 899 422 952 443C997 459 1020 500 1022 542C982 588 934 608 886 593C867 573 857 545 856 512Z"/></clipPath>
        <clipPath id="irises${i}"><ellipse cx="635" cy="618" rx="70" ry="70"/><ellipse cx="924" cy="522" rx="67" ry="69"/></clipPath>
        <radialGradient id="white${i}"><stop stop-color="#fffcfa"/><stop offset="1" stop-color="#ebe6eb"/></radialGradient>
      </defs>
      <g clip-path="url(#sockets${i})"><rect width="1448" height="1086" fill="url(#white${i})"/>
        <g class="pupils"><image href="/story/assets/koa-3d.webp" width="1448" height="1086" clip-path="url(#irises${i})"/></g>
      </g></svg>
      <span aria-hidden="true" class="expression eyeL"></span><span aria-hidden="true" class="expression eyeR"></span>
      <span aria-hidden="true" class="expression lips smile"></span><span aria-hidden="true" class="expression lips round"></span>
      <span aria-hidden="true" class="joy">♥</span>`)
    b.addEventListener('click',()=>{
      const now=performance.now()
      if(now-tapStart<820)return
      tapStart=now
      tick()
    })
  }
  function talk(ms){
    const now=performance.now()
    if(now>=talkUntil)talkStart=now
    talkUntil=now+ms
    tick()
  }
  function typed(){
    lastInput=performance.now()
    talk(740)
  }
  for(const field of [quick,item,amount]){
    field.addEventListener('input',typed)
    field.addEventListener('compositionend',typed)
  }
  function reset(){
    talkUntil=happyUntil=lastInput=aimUntil=0;tapStart=-Infinity
    idleStart=performance.now();tick()
  }
  document.addEventListener('requestopened',()=>{reset();talk(730)})
  document.addEventListener('draftready',()=>{
    lastInput=0;happyUntil=performance.now()+1350
    talk(1220)
  })
  $('.edit').addEventListener('click',reset)
  dialog.addEventListener('close',reset)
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
  // The timing continues during rapid keystrokes, so the first mouth shape never gets stuck.
  const syllables=['smile','open','round','open','smile','round','open','open','smile','open','round']
  function tick(){
    clearTimeout(timer);timer=0
    const now=performance.now(), next=document.hidden?null:dialog.open?popup:visible?hero:null
    if(active!==next){
      if(active)pose(active,'open','open',null,false)
      active=next;idleStart=now
    }
    if(!active)return
    const tap=now-tapStart, celebrating=now<happyUntil, touched=tap<780
    if(still){
      pose(active,touched?'wink':'open','open',null,touched||celebrating)
      if(touched||celebrating)timer=setTimeout(tick,Math.max(20,Math.min(touched?780-tap:Infinity,celebrating?happyUntil-now:Infinity)+2))
      return
    }
    const phase=(now-idleStart)%14800, typing=lastInput>0&&now-lastInput<1150
    const blink=[1900,5500,5730,9360,13250].some(t=>phase>=t&&phase<t+145)
    let eyes=blink?'shut':'open', mouth='open', look=null
    if(phase>3200&&phase<4460)look=[-12,5]
    if(phase>10300&&phase<11500)look=[12,-5]
    if(phase>6600&&phase<8250)mouth='smile'
    if(phase>12000&&phase<12800)mouth=syllables[Math.floor((phase-12000)/120)]
    if(aimUntil>now)look=aim
    if(typing)look=active===popup||matchMedia('(max-width:800px)').matches?[0,9]:[-14,6]
    if(now<talkUntil)mouth=syllables[Math.floor((now-talkStart)/115)%syllables.length]
    if(celebrating){look=null;if(happyUntil-now>1030)eyes='shut'}
    if(touched){look=null;eyes=tap<430?'wink':'open';if(!typing)mouth='open'}
    pose(active,eyes,mouth,look,touched||celebrating)
    const moving=touched||celebrating||typing||now<talkUntil||aimUntil>now
    const cues=[1900,2045,3200,4460,5500,5645,5730,5875,6600,8250,9360,9505,10300,11500,12000,12800,13250,13395,14800]
    const delay=moving||(phase>=12000&&phase<12800)?48:Math.max(16,cues.find(t=>t>phase)-phase)
    timer=setTimeout(tick,delay)
  }
  reset()
})()
