const $=s=>document.querySelector(s), all=s=>Array.from(document.querySelectorAll(s))
const root=document.documentElement, journey=$('#journey'), pin=$('.pin'), scenes=all('.scene'), steps=all('.steps button')
const reduced=matchMedia('(prefers-reduced-motion: reduce)'), short=matchMedia('(max-height:670px)')
const storyBalances = [[85, 0, 15], [85, 0, 15], [65, 20, 15], [65, 0, 35]]
const balanceBars = all('.live .meter i'), balanceLabels = all('.live .legend b')
const storyRail = $('.rail i')
let still=false, frame=0, current=-1
const clamp=x=>Math.min(1,Math.max(0,x))
root.classList.add('enhanced')
function syncMotion(){
  still=reduced.matches
  root.classList.toggle('still',still)
  document.dispatchEvent(new Event('motionchange'))
  requestDraw()
}
reduced.addEventListener('change',syncMotion)
const navLinks=all('#navigation a').map(link=>({link,section:$(link.hash)}))
let activeNav
function markSection(top){
  const visible=navLinks.find(({section})=>{
    if (document.body.dataset.chapter) return section.id === document.body.dataset.chapter
    const r=section.getBoundingClientRect()
    return r.top<=top+36&&r.bottom>top+36
  })
  if(visible===activeNav)return
  activeNav=visible
  for(const entry of navLinks){
    if(entry===visible)entry.link.setAttribute('aria-current','location')
    else entry.link.removeAttribute('aria-current')
  }
}
function draw(){
  frame=0
  const top=$('header').offsetHeight, rect=journey.getBoundingClientRect()
  markSection(top)
  const p=clamp((top-rect.top)/Math.max(1,rect.height-pin.offsetHeight)), x=p*4
  const index=Math.min(3,Math.floor(x))
  if(index!==current){
    current=index
    const values=storyBalances[index]
    balanceBars.forEach((bar,i)=>bar.style.flexGrow=values[i])
    balanceLabels.forEach((label,i)=>label.textContent=values[i])
    steps.forEach((button,i)=>i===index?button.setAttribute('aria-current','step'):button.removeAttribute('aria-current'))
  }
  storyRail.style.width=(still?(index+1)*25:12.5+87.5*p)+'%'
  scenes.forEach((scene,i)=>{
    const d=x-i-.5, mix=Number(index===i)
    scene.classList.toggle('active',index===i)
    scene.style.visibility=short.matches||mix>0?'visible':'hidden'
    scene.style.opacity=short.matches?1:mix
    scene.setAttribute('aria-hidden',String(!short.matches&&i!==index))
    if (index === i && !still && !short.matches) {
      scene.style.setProperty('--travel', (-d * 16) + 'px')
      scene.style.setProperty('--turn', (-d * 7) + 'deg')
    }
  })
  $('.assembly').style.setProperty('--drift',Math.min(50,scrollY*.09)+'px')
}
function requestDraw(){if(!frame)frame=requestAnimationFrame(draw)}
addEventListener('scroll',requestDraw,{passive:true});addEventListener('resize',requestDraw);addEventListener('pageshow',requestDraw)
function jumpToStep(i) {
  const y=scrollY+journey.getBoundingClientRect().top-$('header').offsetHeight
  // A direct selection should display the chosen card immediately, even across several steps.
  scrollTo({top:y+(journey.offsetHeight-pin.offsetHeight)*(i+.5)/4,behavior:'instant'})
  draw()
}
steps.forEach((button, i) => {
  button.onclick = () => jumpToStep(i)
  button.addEventListener('keydown', event => {
    const next = { ArrowLeft: Math.max(0, i - 1), ArrowRight: Math.min(steps.length - 1, i + 1), Home: 0, End: steps.length - 1 }[event.key]
    if (next === undefined) return
    event.preventDefault()
    steps[next].focus({ preventScroll: true })
    jumpToStep(next)
  })
})
syncMotion()
for(const surface of [$('.heroArt'),...all('.tile')]){
  const target=surface.querySelector('.tilt')||surface
  surface.addEventListener('pointermove',e=>{
    if(still||e.pointerType!=='mouse'||e.target.closest('.buddy'))return
    const r=surface.getBoundingClientRect()
    target.style.setProperty('--ry',((e.clientX-r.left)/r.width-.5)*10+'deg')
    target.style.setProperty('--rx',(.5-(e.clientY-r.top)/r.height)*10+'deg')
  })
  surface.addEventListener('pointerleave',()=>{target.style.removeProperty('--rx');target.style.removeProperty('--ry')})
}
all('.tile').forEach(b=>b.onclick=()=>b.setAttribute('aria-expanded',String(b.getAttribute('aria-expanded')!=='true')))
const menu=$('.menu')
function toggleMenu(show){$('nav').classList.toggle('open',show);menu.setAttribute('aria-expanded',String(show));$('.menu use').setAttribute('href',show?'#close':'#menu')}
menu.onclick=()=>{
  const show=menu.getAttribute('aria-expanded')!=='true'
  toggleMenu(show)
  if(show)$('#navigation a').focus({preventScroll:true})
}
document.addEventListener('focusin',e=>{if(!e.target.closest('header'))toggleMenu(false)})
document.addEventListener('click',e=>{if(!menu.contains(e.target))toggleMenu(false)})
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&menu.getAttribute('aria-expanded')==='true'){toggleMenu(false);menu.focus()}})
const limit=$('#limit'), auto=$('#auto'), dialog=$('dialog'), form=$('#request'), item=$('#item'), amount=$('#amount')
function result(node,amount,draft=false){
  const eligible=auto.checked&&amount<=Number(limit.value)
  node.classList.toggle('review',!eligible)
  node.textContent=eligible?(draft?'Within limit · Project checks still apply':'Eligible for automation'):'Owner review required'
}
function policy(){
  $('output').textContent=limit.value+' test XLM'
  limit.setAttribute('aria-valuetext',limit.value+' test XLM')
  result($('.console .outcome'),20)
}
limit.oninput=auto.onchange=policy;policy()
const quick=$('#hello')
function edit(){
  form.hidden=false;$('#draft').hidden=true;$('#dialogTitle').textContent='What do you need?'
  if(dialog.open)item.focus()
}
function openRequest(){
  item.value=quick.value.trim();item.setCustomValidity('');edit();dialog.showModal()
  if(item.value)amount.focus();else item.focus()
  document.dispatchEvent(new Event('requestopened'))
}
$('#quick').onsubmit=e=>{e.preventDefault();openRequest()}
all('.ask').forEach(b=>b.onclick=openRequest)
$('.close').onclick=()=>dialog.close()
dialog.onclick=e=>{const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close()}
$('.edit').onclick=edit
item.oninput=()=>{quick.value=item.value;item.setCustomValidity(item.value.trim()?'':'Enter a resource.')}
form.onsubmit=e=>{
  e.preventDefault();form.hidden=true;$('#draft').hidden=false
  $('#dialogTitle').textContent='Your draft';$('#draftName').textContent=item.value.trim()
  $('#draftAmount').textContent=amount.value+' test XLM';result($('#draftResult'),Number(amount.value),true)
  $('.edit').focus()
  document.dispatchEvent(new Event('draftready'))
}

const flip=$('.flip')
flip.onclick=()=>{
  const back=flip.getAttribute('aria-pressed')!=='true'
  flip.setAttribute('aria-pressed',String(back))
  flip.setAttribute('aria-label',back?'Flip back. Website refresh, 100 test XLM. Design assets, 20 reserved. Research resource, 15 paid.':'Flip Website refresh budget card. 65 available, 20 reserved, 15 paid, in test XLM.')
}
