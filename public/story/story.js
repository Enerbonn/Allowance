const $ = selector => document.querySelector(selector)
const all = selector => Array.from(document.querySelectorAll(selector))
const root = document.documentElement
const journey = $('#journey')
const stepsPanel = $('.journey-steps')
const screenPanel = $('.journey-screen')
const stages = all('.flow button')
const tickets = all('.request-slip')
let selected = tickets[0]
const rail = $('.track')
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
const navLinks = all('#navigation a').map(link => ({link,section:$(link.hash)}))
const openingBalance = [85, 0, 15]
// How it works and the automatic demo use the same project policy.
const autoLimit = 25
function inspectTicket(ticket) {
  const amount = Number(ticket.dataset.amount)
  const blocked = amount > openingBalance[0]
  const review = !blocked && amount > autoLimit
  return {name:ticket.querySelector('.slip-label span').textContent,
    key:ticket.dataset.case, amount, blocked, review}
}
let snapshot = openingBalance
let still = false
let frame = 0
let current = -1
let activeNav
let alignedSection = null
let pinned = false

// Run the headline once per visit, even when a navbar link skips straight to it.
if ('IntersectionObserver' in window) {
  for (const scene of all('[data-reveal]')) {
    const title = scene.querySelector('h1, h2')
    const entry = new IntersectionObserver(records => {
      for (const record of records) {
        if (record.target === scene && record.intersectionRatio < .01) scene.classList.remove('arriving')
        if (record.target === title && record.intersectionRatio >= .15) scene.classList.add('arriving')
      }
    }, {threshold: [.01, .15]})
    entry.observe(scene)
    entry.observe(title)
    scene.classList.add('watching')
  }
}

const lastStage = stages.length - 1
// The four stops and the decision record belong to the same navigation section.
const outcome = $('.journey-outcome')
const scale = $('.decision-scale')
const units = amount => amount + ' XLM'
let recordKey
function updateRecord(request) {
  const {amount, name, blocked, review, key} = request
  if (recordKey === key) return
  recordKey = key
  const [available] = openingBalance
  const total = openingBalance.reduce((sum,n) => sum+n,0)
  const payment = blocked ? 0 : amount
  const position = value => Math.min(100, value / total * 100) + '%'
  outcome.dataset.route = blocked ? 'block' : review ? 'review' : 'auto'
  $('#decision-who').textContent = review ? 'The owner' : 'Koa'
  $('#decision-what').textContent = blocked ? 'blocked it.' : 'approved it.'
  $('#decision-copy').textContent = blocked
    ? 'The video cost ' + units(amount) + ', but only ' + units(available) + ' was available. Koa blocked the request before any funds moved.'
    : review
      ? 'The license was ' + units(amount-autoLimit) + ' over the team’s limit. Koa waited for the owner’s approval before reserving the funds.'
      : 'The team lets Koa approve up to ' + units(autoLimit) + '. At ' + units(amount) + ', the design assets qualified for automatic approval.'
  scale.style.setProperty('--request',position(amount))
  scale.style.setProperty('--limit',position(autoLimit))
  scale.style.setProperty('--available',position(available))
  scale.setAttribute('aria-label',name + ', ' + units(amount) + '. Automatic approval up to ' + units(autoLimit) + '. Available before this request, ' + units(available) + '.')
  $('.scale-mark.limit b').textContent = units(autoLimit)
  $('.scale-mark.funds b').textContent = units(available)
  $('#scale-amount').textContent = units(amount)
  $('#record-name').textContent = name
  $('#record-amount').textContent = units(amount)
  $('#record-rule').textContent = blocked ? 'Reason' : 'Approved by'
  $('#record-by').textContent = blocked ? 'Over budget' : review ? 'Project owner' : 'Koa'
  $('#record-before').textContent = units(available)
  $('#record-paid').textContent = units(payment)
  $('#record-left').textContent = units(available-payment)
  $('.record-stamp span').textContent = blocked ? 'Blocked' : 'Paid'
  $('.record-stamp path').setAttribute('d',blocked ? 'm6 6 12 12M6 18 18 6' : 'm5 12 5 5 9-10')
}

if ('IntersectionObserver' in window) {
  const revealRecord = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) outcome.classList.remove('in-view')
      else if (entry.intersectionRatio >= .24) outcome.classList.add('in-view')
    }
  },{threshold:[0,.24]})
  revealRecord.observe(outcome)
}

// Compare independent requests against the same 100 XLM project.
function updateRequest() {
  const [available, reserved, paid] = openingBalance
  const request = inspectTicket(selected)
  const {name, amount, blocked, review} = request
  updateRecord(request)
  const held = !blocked && current === 2 ? amount : 0
  const claimed = !blocked && current === 3 ? amount : 0
  snapshot = [available - held - claimed, reserved + held, paid + claimed]
  const captions = [
    [name + ' · ' + units(amount), 'Koa drafts the request. Your budget stays untouched.'],
    blocked ? [units(amount - available) + ' over budget', 'Koa blocks the request before any funds move.'] :
      review ? ['Owner review required', 'The request exceeds the ' + units(autoLimit) + ' auto-approval limit.'] :
        ['Approved automatically', 'Koa can approve requests up to ' + units(autoLimit) + '.'],
    blocked ? ['No funds reserved', 'All ' + units(available) + ' stay available for other requests.'] :
      [units(held) + ' reserved', review ? 'The owner approved it. Koa holds the funds for the merchant.' :
        'Koa holds the funds so your team can’t spend them twice.'],
    blocked ? ['No payment made', 'The merchant receives nothing. Your balance stays the same.'] :
      [units(claimed) + ' paid', 'The merchant claims the funds. Koa records the payment.']
  ]
  const [headline, explanation] = captions[current]
  $('#story-note').textContent = headline
  $('#story-explanation').textContent = explanation
  const detail = $('#story-details')
  detail.classList.remove('updated')
  if (!still) {
    void detail.offsetWidth
    detail.classList.add('updated')
  }
  const summary = snapshot[0] + ' available, ' + snapshot[1] + ' reserved, ' + snapshot[2] + ' paid.'
  $('#pie-description').textContent = summary
  $('#story-totals').textContent = summary
  journey.classList.toggle('blocked', blocked && current > 0)
  journey.dispatchEvent(new CustomEvent('balancechange', {detail:snapshot}))
}

function showStage(index) {
  if (current === index) return
  current = index
  stages.forEach((stage, i) => {
    if (i === index) stage.setAttribute('aria-current', 'step')
    else stage.removeAttribute('aria-current')
  })
  journey.style.setProperty('--focus', (index * 25 + 12.5) + '%')
  rail.style.setProperty('--progress', index / lastStage)
  updateRequest()
}

for (const ticket of tickets) {
  ticket.setAttribute('aria-label', ticket.textContent.replace(/\s+/g, ' ').trim())
  ticket.onclick = () => {
    selected.setAttribute('aria-pressed','false')
    selected = ticket
    selected.setAttribute('aria-pressed','true')
    // Reset both the illustration and its physical scroll stop, even on a re-selection.
    wheelDistance = 0
    lockedAt = null
    if (current === 0) updateRequest()
    selectStage(0)
    journey.dispatchEvent(new CustomEvent('requestpick', {detail:ticket.dataset.case}))
  }
}

function markSection() {
  const line = Math.ceil($('.floating .bar').getBoundingClientRect().bottom)
  const visible = navLinks.find(({section}) => {
    const bounds = section.getBoundingClientRect()
    return bounds.top <= line && bounds.bottom > line
  })
  // Remember exact chapter landings only. Leave partially scrolled pages alone.
  const section = visible?.section
  const top = section?.getBoundingClientRect().top
  const onStage = section === journey && pinned && insideStory(stepsPanel.getBoundingClientRect())
  alignedSection = onStage || Math.abs(top) <= 1 ? section : null
  if (visible === activeNav) return
  activeNav = visible
  for (const entry of navLinks) {
    if (entry === visible) entry.link.setAttribute('aria-current','location')
    else entry.link.removeAttribute('aria-current')
  }
}

function draw() {
  frame = 0
  markSection()
  if (pinned) {
    const bounds = stepsPanel.getBoundingClientRect()
    const distance = Math.max(1, bounds.height - screenPanel.offsetHeight)
    const progress = Math.max(0, Math.min(1, -bounds.top / distance))
    showStage(Math.round(progress * lastStage))
  }
  $('.assembly').style.setProperty('--drift', Math.min(50,scrollY * .09) + 'px')
}

function requestDraw() {
  if (!frame) frame = requestAnimationFrame(draw)
}
function measureStory() {
  // Let short screens and zoomed layouts flow naturally when the artwork cannot fit.
  pinned = !still && screenPanel.offsetHeight <= innerHeight + 1
  journey.classList.toggle('pinned', pinned)
  requestDraw()
}
function syncMotion() {
  still = reduced.matches
  root.classList.toggle('still',still)
  document.dispatchEvent(new Event('motionchange'))
  measureStory()
}
// Each stage has an exact position in the sticky section. Native scrolling, the
// scrollbar, stage buttons and keyboard navigation all use the same positions.
function selectStage(index) {
  if (pinned) {
    const bounds = stepsPanel.getBoundingClientRect()
    const start = scrollY + bounds.top
    const step = (bounds.height - screenPanel.offsetHeight) / lastStage
    window.scrollTo({top: start + step * index, behavior: 'instant'})
  }
  showStage(index)
}
stages.forEach((button, index) => {
  button.onclick = () => selectStage(index)
  button.addEventListener('keydown', event => {
    if (event.altKey || event.ctrlKey || event.metaKey) return
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
    event.preventDefault()
    const next = Math.max(0, Math.min(lastStage, index + (event.key === 'ArrowRight' ? 1 : -1)))
    selectStage(next)
    stages[next].focus({preventScroll:true})
  })
})

function insideStory(bounds) {
  return bounds.top <= 1 && bounds.bottom >= screenPanel.offsetHeight - 1
}

// Collect a trackpad flick into a single move. Keep the next gesture free to
// leave at either edge, and never take over zoom, horizontal swipes or dialogs.
let wheelTime = 0, wheelDirection = 0, wheelDistance = 0, lockedAt = null
function stepWheel(event) {
  if (!pinned || !event.cancelable || event.defaultPrevented || event.ctrlKey || event.metaKey || event.shiftKey ||
      !event.deltaY || Math.abs(event.deltaX) > Math.abs(event.deltaY) ||
      event.target.closest('dialog,nav.open,input,textarea,select')) return
  const direction = Math.sign(event.deltaY)
  const now = performance.now()
  if (direction !== wheelDirection || now - wheelTime > 160 || (lockedAt !== null && now - lockedAt > 620)) {
    wheelDistance = 0
    lockedAt = null
  }
  wheelTime = now
  wheelDirection = direction
  const bounds = stepsPanel.getBoundingClientRect()
  const delta = Math.abs(event.deltaY) * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? innerHeight : 1)
  let next
  if (insideStory(bounds)) {
    if (lockedAt !== null) {
      event.preventDefault()
      return
    }
    next = current + direction
    if (next < 0 || next > lastStage) return
    wheelDistance += delta
    if (wheelDistance < 14) {
      event.preventDefault()
      return
    }
  } else if (direction > 0 && bounds.top > 1 && bounds.top <= delta) {
    next = 0
  } else if (direction < 0 && bounds.bottom < innerHeight - 1 && innerHeight - bounds.bottom <= delta) {
    next = lastStage
  } else return
  event.preventDefault()
  lockedAt = now
  selectStage(next)
}
window.addEventListener('wheel', stepWheel, {passive: false})

document.addEventListener('keydown', event => {
  if (!pinned || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey ||
      event.target.closest('dialog, input, textarea, select, [contenteditable], nav.open, canvas')) return
  const space = event.key === ' ' && !event.target.closest('button, a')
  const direction = space ? (event.shiftKey ? -1 : 1) :
    ({ArrowDown:1, PageDown:1, ArrowUp:-1, PageUp:-1})[event.key]
  if (!direction || !insideStory(stepsPanel.getBoundingClientRect())) return
  const next = current + direction
  if (next < 0 || next > lastStage) return
  event.preventDefault()
  if (!event.repeat) {
    selectStage(next)
    if (stages.includes(event.target)) stages[next].focus({preventScroll:true})
  }
})

showStage(0)
syncMotion()
reduced.addEventListener('change',syncMotion)
addEventListener('scroll', requestDraw, {passive:true})
addEventListener('resize', () => {
  measureStory()
  // Changing orientation can add or remove all three sticky intervals.
  if (!alignedSection || document.querySelector('dialog[open]')) return
  if (alignedSection === journey && pinned) selectStage(current)
  else alignedSection.scrollIntoView({block:'start', behavior:'instant'})
})
addEventListener('pageshow', measureStory)
if (window.ResizeObserver) new ResizeObserver(measureStory).observe(screenPanel)
{
  const surface = $('.heroArt')
  const target=surface.querySelector('.tilt')||surface
  surface.addEventListener('pointermove',e=>{
    if(still||e.pointerType!=='mouse'||e.target.closest('.buddy'))return
    const r=surface.getBoundingClientRect()
    target.style.setProperty('--ry',((e.clientX-r.left)/r.width-.5)*10+'deg')
    target.style.setProperty('--rx',(.5-(e.clientY-r.top)/r.height)*10+'deg')
  })
  surface.addEventListener('pointerleave',()=>{target.style.removeProperty('--rx');target.style.removeProperty('--ry')})
}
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

// Keep anchor history and keyboard focus in sync without jumping ahead of the scroll.
function openChapter(destination, focusTarget = destination, block = 'start') {
  const hash = '#' + destination.id
  if (location.hash !== hash) history.pushState(null, '', hash)
  if (destination === journey && !pinned) showStage(0)
  const title = focusTarget.querySelector('h1, h2, h3')
  if (title) {
    title.tabIndex = -1
    title.focus({preventScroll:true})
  }
  destination.scrollIntoView({block, behavior:still ? 'instant' : 'smooth'})
}

for (const link of all('a[href^="#"]')) {
  const destination = document.getElementById(link.hash.slice(1))
  if (!destination) continue
  link.addEventListener('click', event => {
    if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return
    event.preventDefault()
    openChapter(destination)
  })
}

const flip=$('.flip')
flip.onclick=()=>{
  const back=flip.getAttribute('aria-pressed')!=='true'
  flip.setAttribute('aria-pressed',String(back))
  flip.setAttribute('aria-label',back?'Flip back. KoaSpend project budget, 100 XLM. Design assets, 20 reserved. Research resource, 15 paid.':'Flip KoaSpend budget card. 65 available, 20 reserved, 15 paid, in XLM.')
}


// Old public links still open the merged chapter.
function redirectChapter() {
  if (!['#budget','#scenarios'].includes(location.hash)) return
  history.replaceState(null, '', '#journey')
  journey.scrollIntoView({block:'start',behavior:'instant'})
}
addEventListener('hashchange', redirectChapter)
redirectChapter()
