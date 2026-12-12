// KoaSpend globe. The 12-second WebP and GIF loop independently of page position. Canvas handles exploration and edited routes.
// Edit the single #koa-routes list in the HTML. The first row is the office.
(()=>{
  'use strict'
  const section=document.querySelector('#global')
  const canvas=section.querySelector('canvas'), panel=section.querySelector('.world-map')
  const ctx=canvas.getContext?.('2d')
  if(!ctx||!ctx.roundRect||!window.ResizeObserver||!window.koaLandRows)return // the complete HTML directory remains usable
  const rad=Math.PI/180, tau=2*Math.PI
  const clamp=(x,a,b)=>Math.max(a,Math.min(b,x))
  const wrap=x=>((x+180)%360+360)%360-180
  const unit=v=>{const n=Math.hypot(...v)||1;return v.map(x=>x/n)}
  const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
  function xyz(lon,lat){
    const a=lon*rad,b=lat*rad,c=Math.cos(b)
    return [c*Math.sin(a),Math.sin(b),c*Math.cos(a)]
  }
  const cities=Array.from(section.querySelectorAll('#koa-routes li'),li=>{
    const lat=Number(li.dataset.lat),lon=Number(li.dataset.lon)
    return {li,lat,lon,name:li.querySelector('span').textContent.trim(),country:li.querySelector('small').textContent.trim(),point:xyz(lon,lat)}
  }).filter(c=>Number.isFinite(c.lon)&&Number.isFinite(c.lat)&&Math.abs(c.lat)<=90&&Math.abs(c.lon)<=180)
  if(!cities.length)return
  const office=cities[0], status=section.querySelector('#world-status')
  const home={lon:wrap(office.lon-18),lat:clamp(office.lat+6,-80,80)}
  const reduced=matchMedia('(prefers-reduced-motion: reduce)')
  const instant=()=>reduced.matches||document.documentElement.classList.contains('still')
  let camera={...home}, selected=null, animation=null, frame=0, drag=null
  let size=0, radius=0, center=0, hits=[], east,north,front
  const land=[]
  for(const [i,n,...runs] of window.koaLandRows){
    for(let k=0;k<runs.length;k+=2)for(let j=runs[k];j<runs[k+1];j++){
      land.push(xyz(-180+(j+(i%2)*.5)*360/n,-88.75+i*1.25))
    }
  }
  const grid=[]
  for(let lon=-180;lon<180;lon+=20)grid.push(Array.from({length:91},(_,i)=>xyz(lon,-90+2*i)))
  for(let lat=-80;lat<=80;lat+=20)grid.push(Array.from({length:181},(_,i)=>xyz(-180+i*2,lat)))
  // Each route follows the shorter great-circle path. Altitude is zero at each end.
  function route(to){
    const a=office.point,b=to.point,angle=Math.acos(clamp(dot(a,b),-1,1))
    const tangent=angle>Math.PI-1e-6?xyz(office.lon+90,0):unit(b.map((v,i)=>v-a[i]*Math.cos(angle)))
    const height=Math.min(.34,.055+angle*.12)
    return Array.from({length:151},(_,j)=>{
      if(!j)return a
      if(j===150)return b
      const t=j/150, r=1+height*Math.sin(Math.PI*t)
      return a.map((v,i)=>r*(v*Math.cos(t*angle)+tangent[i]*Math.sin(t*angle)))
    })
  }
  cities.slice(1).forEach(c=>c.arc=route(c))
  // The live fallback follows the same timing as the GIF, nearest city first.
  const destinations=cities.slice(1)
  const distance=v=>Math.acos(clamp(dot(office.point,v),-1,1))
  const order=destinations.slice().sort((a,b)=>distance(a.point)-distance(b.point))
  const farthest=distance(order.at(-1)?.point||office.point)||1
  const smooth=t=>{t=clamp(t,0,1);return t*t*(3-2*t)}
  // Same eased acceleration, steady middle and deceleration as the two exports.
  function glide(t){
    t=clamp(t,0,1)
    const r=.23
    if(t>1-r)return 1-glide(1-t)
    if(t<r)return (t-r*Math.sin(Math.PI*t/r)/Math.PI)/(2*(1-r))
    return (t-r/2)/(1-r)
  }
  const gif=section.querySelector('#world-loop'),toggle=section.querySelector('#world-toggle')
  const reset=section.querySelector('#world-reset'),tips=section.querySelector('#world-tips')
  const key=cities.map(c=>[c.li.dataset.lat,c.li.dataset.lon,c.li.dataset.label||'',c.name].join('|')).join('|')
  const fingerprint=Array.from(key).reduce((h,c)=>(h*33+c.codePointAt(0))>>>0,5381)
  let fallback=String(fingerprint)!==gif.dataset.routeKey
  let manual=false,tour=null,started=0
  const playing=()=>!instant()&&!manual
  const stops=[[0,0]]
  order.forEach((c,i)=>{
    const d=distance(c.point),fraction=d/farthest
    c.arrival=1100+5850*(.55*fraction+.45*i/Math.max(1,order.length-1))
    c.departure=i===0?0:c.arrival-(780+1990*fraction)
    stops.push([c.arrival,d])
  })
  stops.push([8300,Math.PI])
  const far=order.filter(c=>distance(c.point)>Math.PI*.54)
  // Turn toward the far destinations while keeping the office near the horizon.
  const focus=unit(office.point.map((v,i)=>.64*v+far.reduce((sum,c)=>sum+c.point[i],0)/Math.max(1,far.length)))
  const away=far.length?{lon:Math.atan2(focus[0],focus[2])/rad,lat:Math.atan2(focus[1],Math.hypot(focus[0],focus[2]))/rad}:home
  const landDistance=land.map(distance)
  let wave=-1
  function updateWave(t){
    const k=stops.findIndex(s=>s[0]>t)
    if(k<1){wave=Math.PI+1;return}
    const [a,x]=stops[k-1],[b,y]=stops[k]
    wave=x+(y-x)*(t-a)/(b-a)
  }
  function routeProgress(c){
    return tour?clamp((tour.time-c.departure)/(c.arrival-c.departure),0,1):1
  }
  function syncMode(){
    const play=playing()
    tour=null
    if(!manual){camera={...home};animation=null;status.textContent=play?'Playing the globe loop.':'Globe animation off.'}
    if(play&&!fallback&&!gif.hasAttribute('src'))gif.src=gif.dataset.fast||gif.dataset.src
    gif.hidden=!play||fallback
    reset.hidden=play
    toggle.hidden=instant()
    toggle.textContent=play?'Explore globe':'Play loop'
    tips.textContent=play?'Drag the globe or select a city to explore.':'Drag or use the arrow keys to rotate.'
    started=performance.now()
    schedule()
  }
  function explore(){
    if(!manual){manual=true;syncMode()}
  }
  toggle.addEventListener('click',()=>{
    if(playing()){choose(null);canvas.focus({preventScroll:true});return}
    if(selected)selected.button.setAttribute('aria-pressed','false')
    selected=null;manual=false
    syncMode()
  })
  gif.addEventListener('load',()=>gif.classList.add('ready'))
  gif.addEventListener('error',()=>{
    if(gif.dataset.fast&&gif.getAttribute('src')===gif.dataset.fast){
      gif.src=gif.dataset.src
      return
    }
    fallback=true;syncMode()
  })
  reduced.addEventListener('change',syncMode)
  document.addEventListener('motionchange',syncMode)
  // On small screens the same HTML directory opens in a popover.
  const compact=matchMedia('(max-width:800px)')
  const cityToggle=section.querySelector('#world-cities')
  const directory=section.querySelector('.world-directory')
  const closeList=section.querySelector('#world-close')
  function closeCities(){
    if(directory.hidePopover&&directory.matches(':popover-open'))directory.hidePopover()
  }
  function layoutCities(){
    closeCities()
    const overlay=compact.matches&&typeof directory.showPopover==='function'
    cityToggle.hidden=closeList.hidden=!overlay
    directory.toggleAttribute('popover',overlay)
    section.classList.toggle('compact-list',overlay)
  }
  closeList.addEventListener('click',closeCities)
  compact.addEventListener('change',layoutCities)
  function ripple(x,y,age,color,maxRadius){
    if(age<0||age>=1050)return
    const t=age/1050
    ctx.save();ctx.globalAlpha*=.95*(1-t)*(1-t)
    ring(x,y,9+(maxRadius-9)*(1-(1-t)**2),color,2.5-t)
    ctx.restore()
  }
  function project(v){return [dot(v,east),-dot(v,north),dot(v,front)]}
  function screen(v){const [x,y,z]=project(v);return [center+x*radius,center+y*radius,z]}
  function disk(x,y,r,fill){
    ctx.fillStyle=fill;ctx.beginPath();ctx.arc(x,y,r,0,tau);ctx.fill()
  }
  function ring(x,y,r,color,width){
    ctx.strokeStyle=color;ctx.lineWidth=width;ctx.beginPath();ctx.arc(x,y,r,0,tau);ctx.stroke()
  }
  function gradient(x,y,r,stops){
    const g=ctx.createRadialGradient(x,y,0,x,y,r)
    for(const [at,c] of stops)g.addColorStop(at,c)
    return g
  }
  function trace(points,raised){
    const path=new Path2D()
    let pen=false
    for(const v of points){
      const [x,y,z]=project(v)
      // Far-side elevated lines remain visible only where they clear the silhouette.
      if(z<0&&(!raised||x*x+y*y<1)){pen=false;continue}
      const px=center+x*radius,py=center+y*radius
      if(pen)path.lineTo(px,py);else path.moveTo(px,py)
      pen=true
    }
    return path
  }
  function sphere(){
    const m=center,r=radius
    disk(m,m,r*1.23,gradient(m,m,r*1.23,[[0,'#1e69d000'],[.76,'#2978ee16'],[.812,'#4384ff59'],[.87,'#2f78ff23'],[1,'#327fff00']]))
    disk(m,m,r,gradient(m-r*.34,m-r*.5,r*1.65,[[0,'#255692'],[.35,'#143c76'],[.68,'#0b2654'],[1,'#031127']]))
    ctx.save();ctx.beginPath();ctx.arc(m,m,r,0,tau);ctx.clip()
    ctx.strokeStyle='rgba(154,202,255,.14)';ctx.lineWidth=.65
    for(const line of grid)ctx.stroke(trace(line,false))
    // Batch dots by depth for a spherical silhouette at high display densities.
    const bins=Array.from({length:10},()=>new Path2D())
    const lit=new Path2D(),frontier=new Path2D()
    for(let i=0;i<land.length;i++){
      const v=land[i]
      const z=dot(v,front);if(z<=0)continue
      const x=dot(v,east),y=-dot(v,north),px=m+x*r,py=m+y*r
      const tone=clamp(Math.floor((.25+.6*z-.27*y-.15*x)*10),0,9)
      const s=Math.max(.72,r*.0055)*(.5+.5*Math.sqrt(z))
      const behind=tour?wave-landDistance[i]:-1
      const glow=behind>=0&&behind<.21
      const layer=glow?(behind<.065?frontier:lit):bins[tone],rr=glow?s*1.34:s
      layer.moveTo(px+rr,py);layer.arc(px,py,rr,0,tau)
    }
    bins.forEach((path,i)=>{ctx.fillStyle='rgb('+(61+9*i)+','+(113+9*i)+','+(184+7*i)+')';ctx.fill(path)})
    if(tour){
      ctx.fillStyle='#61ead5';ctx.fill(lit)
      ctx.fillStyle='#ddfff5';ctx.fill(frontier)
    }
    disk(m,m,r,gradient(m,m,r,[[0,'#67b8ff00'],[.85,'#67b8ff00'],[.975,'#64acff29'],[1,'#8cdeff95']]))
    ctx.restore()
    ring(m,m,r,'#8bc8ff',1.25)
  }
  function drawArc(c){
    const progress=routeProgress(c)
    if(progress<=0)return
    let points=c.arc
    if(progress<1){
      const f=progress*(points.length-1),n=Math.floor(f),a=points[n],b=points[n+1]
      points=points.slice(0,n+1)
      points.push(a.map((v,i)=>v+(b[i]-v)*(f-n)))
    }
    const path=trace(points,true), hot=c===selected, dim=selected&&selected!==office&&!hot
    ctx.save();ctx.lineCap='round';ctx.lineJoin='round'
    ctx.globalAlpha=(dim ? .24 : 1)*(tour?1-smooth((tour.time-11000)/900):1)
    ctx.strokeStyle=hot?'#ffbb4c':'#25eadc'
    ctx.shadowColor=ctx.strokeStyle;ctx.shadowBlur=12*canvas.width/size
    ctx.lineWidth=hot?3.7:2.5;ctx.stroke(path)
    ctx.shadowBlur=0;ctx.strokeStyle=hot?'#fff3b0':'#aefff5'
    ctx.lineWidth=hot?1.8:1.15;ctx.stroke(path)
    if(progress<1){
      const tip=points.at(-1),[x,y,z]=screen(tip)
      ctx.strokeStyle='#ffe18a';ctx.lineWidth=2.7;ctx.stroke(trace(points.slice(-14),true))
      if(z>=0||Math.hypot(x-center,y-center)>radius){
        disk(x,y,23,gradient(x,y,23,[[0,'#fff4ab'],[.28,'#ffc649bb'],[1,'#ffad2200']]))
        disk(x,y,4.4,'#fffce8')
      }
    }
    ctx.restore()
  }
  function marker(p){
    const {x,y,c}=p,hub=c===office,hot=c===selected||hub
    const color=hot?'#ffce57':'#56ffe0',r=hub?7:4.1
    if(tour){
      if(hub){
        ripple(x,y,tour.time%1200,'#ffdc72',62)
        ripple(x,y,(tour.time+700)%1200,'#ffdc72',42)
      }else{
        ripple(x,y,tour.time-c.arrival,'#79ffea',54)
        ripple(x,y,tour.time-c.arrival-165,'#fff5ab',32)
      }
    }
    const halo=hub?34:17
    disk(x,y,halo,gradient(x,y,halo,[[0,hot?'#ffc546ed':'#47fceaac'],[1,hot?'#ffc54600':'#47fcea00']]))
    ring(x,y,r+4,color,hub?1.8:1)
    if(hub)ring(x,y,r+9,'#ffdb7d88',1.2)
    disk(x,y,r+1,'#0e2944');disk(x,y,r,color);disk(x,y,r*.5,'#fff')
  }
  function separation(a,b){
    return Math.max(b.x-a.x-a.w,a.x-b.x-b.w,b.y-a.y-a.h,a.y-b.y-b.h)
  }
  function labels(pins){
    // Keep a constant side and a horizontal baseline. Fade crowded names
    // smoothly instead of trying different positions on each animation frame.
    const used=[]
    const obstacles=pins.map(p=>({x:p.x-9,y:p.y-9,w:18,h:18,c:p.c}))
    for(const p of pins){
      const hub=p.c===office,hot=hub||p.c===selected
      if(!hot&&size<410&&selected)continue
      const font=clamp(size*.0325,12,19)+(hub?1:0)
      ctx.font='700 '+font+'px Arial, sans-serif'
      const w=ctx.measureText(p.c.name).width+16,h=font+13,g=hub?23:17
      const side=p.c.li.dataset.label||'top'
      const dx=side==='left'?-w-g:side==='right'?g:-w/2
      const dy=side==='bottom'?g:side==='left'||side==='right'?-h/2:-h-g
      const rect={x:clamp(p.x+dx,3,size-w-3),y:clamp(p.y+dy,3,size-h-3),w,h}
      let alpha=instant()?1:smooth(p.z/.11)
      if(tour&&!hub)alpha*=smooth((tour.time-p.c.arrival)/340)*(1-smooth((tour.time-11000)/900))
      if(!hot)for(const pin of obstacles){
        if(pin.c!==p.c)alpha*=smooth((separation(rect,pin)-2)/12)
      }
      for(const other of used)alpha*=1-other.alpha*(1-smooth((separation(rect,other)-3)/12))
      if(alpha<.01)continue
      used.push({...rect,alpha})
      ctx.save();ctx.globalAlpha=alpha
      ctx.strokeStyle=hot?'#ffe59e':'#9ffded';ctx.lineWidth=1
      ctx.beginPath();ctx.moveTo(p.x,p.y)
      ctx.lineTo(clamp(p.x,rect.x,rect.x+w),clamp(p.y,rect.y,rect.y+h));ctx.stroke()
      ctx.fillStyle=hub?'#ffda7a':'#071932f7';ctx.strokeStyle=hot?'#ffe59e':'#76a7cd'
      ctx.beginPath();ctx.roundRect(rect.x,rect.y,w,h,8);ctx.fill();ctx.stroke()
      ctx.fillStyle=hub?'#14243b':hot?'#ffdf91':'#f5faff';ctx.textBaseline='middle'
      ctx.fillText(p.c.name,rect.x+8,rect.y+h/2+.5)
      ctx.restore()
      if(alpha>.4)hits.push({...rect,c:p.c})
    }
  }
  function draw(){
    if(!size)return
    const lon=camera.lon*rad,lat=camera.lat*rad
    front=xyz(camera.lon,camera.lat)
    east=[Math.cos(lon),0,-Math.sin(lon)]
    north=[-Math.sin(lon)*Math.sin(lat),Math.cos(lat),-Math.cos(lon)*Math.sin(lat)]
    ctx.clearRect(0,0,size,size)
    sphere()
    for(const c of cities.slice(1))if(c!==selected)drawArc(c)
    if(selected&&selected!==office)drawArc(selected)
    const priority=c=>c===office?3:c===selected?2:1
    const pins=cities.filter(c=>c===office||routeProgress(c)>=1).map(c=>{const [x,y,z]=screen(c.point);return {x,y,z,c}})
      .filter(p=>p.z>=0).sort((a,b)=>priority(b.c)-priority(a.c))
    hits=[]
    for(const p of pins.slice().reverse()){
      ctx.save()
      if(tour&&p.c!==office)ctx.globalAlpha=smooth(p.z/.065)*smooth((tour.time-p.c.arrival)/130)*(1-smooth((tour.time-11000)/900))
      marker(p);ctx.restore()
    }
    for(const p of pins)hits.push({x:p.x-13,y:p.y-13,w:26,h:26,c:p.c})
    labels(pins)
  }
  function render(now){
    frame=0
    if(playing()&&fallback){
      const t=Math.max(0,now-started)%12000
      tour={time:t}
      const turn=glide((t-3390)/3350)*(1-glide((t-8050)/3120))
      camera={lon:wrap(home.lon+wrap(away.lon-home.lon)*turn),lat:home.lat+(away.lat-home.lat)*turn}
      updateWave(t)
    }
    if(animation){
      const {start,from,to}=animation
      const t=instant()?1:clamp((now-start)/620,0,1),s=t*t*(3-2*t)
      camera={lon:wrap(from.lon+wrap(to.lon-from.lon)*s),lat:from.lat+(to.lat-from.lat)*s}
      if(t===1)animation=null
    }
    draw()
    if(animation||tour)schedule()
  }
  function schedule(){if(!frame)frame=requestAnimationFrame(render)}
  function resize(){
    size=canvas.getBoundingClientRect().width
    if(!size)return
    const pixels=Math.round(size*Math.min(devicePixelRatio||1,3))
    canvas.width=canvas.height=pixels;ctx.setTransform(pixels/size,0,0,pixels/size,0,0)
    center=size/2;radius=size*.383
    schedule()
  }
  function choose(c){
    closeCities()
    explore()
    selected=c
    for(const city of cities)city.button.setAttribute('aria-pressed',String(c===city))
    let to={...home}
    if(!c){
      status.textContent='Showing all routes from '+office.name+'.'
    }else if(c!==office){
      // Look slightly across the route plane. A straight-on midpoint view
      // hides the arc's height. Both endpoints stay on the visible hemisphere.
      const a=office.point,b=c.point,mid=unit(c.arc[75])
      const normal=unit([a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]])
      const side=dot(normal,xyz(home.lon,home.lat))<0?-1:1
      const [x,y,z]=unit(mid.map((v,i)=>v+side*.65*normal[i]))
      to={lon:Math.atan2(x,z)/rad,lat:Math.atan2(y,Math.hypot(x,z))/rad}
      status.textContent=office.name+' to '+c.name+', '+c.country+'. Example route selected.'
    }else{
      to={lon:office.lon,lat:office.lat}
      status.textContent=office.name+', '+office.country+'. Main office.'
    }
    animation={from:{...camera},to,start:performance.now()}
    schedule()
  }
  for(const c of cities){
    const button=document.createElement('button')
    button.type='button';button.setAttribute('aria-pressed','false')
    button.setAttribute('aria-label',c===office?c.name+', '+c.country+', main office':'Show '+office.name+' to '+c.name+', '+c.country)
    button.append(...Array.from(c.li.childNodes));c.li.append(button);c.button=button
    button.addEventListener('click',()=>choose(c))
  }
  function rotate(lon,lat){
    explore()
    animation=null
    camera={lon:wrap(lon),lat:clamp(lat,-90,90)}
    schedule()
  }
  canvas.addEventListener('keydown',e=>{
    const step=e.shiftKey?30:10
    const delta={ArrowLeft:[step,0],ArrowRight:[-step,0],ArrowUp:[0,-step],ArrowDown:[0,step]}[e.key]
    if(e.key==='Home'){e.preventDefault();choose(null);return}
    if(!delta)return
    e.preventDefault();rotate(camera.lon+delta[0],camera.lat+delta[1])
    const visible=cities.filter(c=>dot(c.point,xyz(camera.lon,camera.lat))>=0).map(c=>c.name)
    status.textContent=visible.length?'Visible cities include '+visible.join(', ')+'.':'No route markers on this side. Press Home to reset.'
  })
  function hit(e){
    if(playing())return null
    const box=canvas.getBoundingClientRect(),x=e.clientX-box.left,y=e.clientY-box.top
    return hits.find(b=>x>=b.x&&x<=b.x+b.w&&y>=b.y&&y<=b.y+b.h)?.c
  }
  canvas.addEventListener('pointerdown',e=>{
    if(drag||e.button!==0||!e.isPrimary)return
    animation=null;canvas.setPointerCapture(e.pointerId)
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,from:{...camera},moved:false}
    canvas.classList.add('dragging')
  })
  canvas.addEventListener('pointermove',e=>{
    if(!drag){canvas.style.cursor=hit(e)?'pointer':'grab';return}
    if(e.pointerId!==drag.id)return
    const dx=e.clientX-drag.x,dy=e.clientY-drag.y
    if(Math.hypot(dx,dy)>4)drag.moved=true
    if(drag.moved)rotate(drag.from.lon-dx*72/radius,drag.from.lat+(e.pointerType==='touch'?0:dy*72/radius))
  })
  function release(e){
    if(!drag||drag.id!==e.pointerId)return
    const tap=!drag.moved&&e.type==='pointerup',c=tap&&hit(e)
    drag=null;canvas.classList.remove('dragging');canvas.style.cursor=''
    if(c)choose(c)
    else if(tap&&playing())choose(null)
  }
  for(const event of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(event,release)
  section.querySelector('#world-reset').addEventListener('click',()=>choose(null))
  panel.hidden=false
  layoutCities();syncMode()
  new ResizeObserver(resize).observe(canvas)
  window.addEventListener('resize',resize)
  resize()
})()
