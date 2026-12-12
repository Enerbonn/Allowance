// The pie and its labels share one animation. Rapid scroll reversals always
// interpolate from the current drawing, even midway through a transition.
(() => {
  const make = (parent, type, fill) => {
    const node = document.createElementNS('http://www.w3.org/2000/svg',type)
    if (fill) node.setAttribute('fill', 'url(#' + fill + ')')
    $(parent).appendChild(node)
    return node
  }
  const sectors = ['blue','purple','green'].map(color => {
    const edge = make('#chart-depth','path',color+'Edge')
    const top = make('#chart-slices','path',color+'Top')
    const text = make('#pie-values','text')
    return {edge, top, text}
  })
  const total = openingBalance.reduce((a,b) => a+b,0)
  const tau = Math.PI*2
  const point = (angle,k=1) => [250 + 228*k*Math.cos(angle), 180 + 169*k*Math.sin(angle)]
  const arc = (a,b) => 'M250 180 L' + point(a) + ' A228 169 0 ' + Number(b-a>Math.PI) + ' 1 ' + point(b) + ' Z'
  let shown = snapshot.slice()
  let motion
  let entered = false
  const keys = all('.pie-key span')

  function paint(parts, reveal = 1) {
    shown = parts
    let a = -Math.PI/2
    parts.forEach((value,i) => {
      const {edge,top,text} = sectors[i]
      const b = a + tau*value/total
      // Only the front half of the vertical edge faces the viewer.
      const start = Math.max(0,a), end = Math.min(Math.PI,b)
      const [x1,y1] = point(start), [x2,y2] = point(end)
      edge.setAttribute('d', end > start ?
        'M'+x1+' '+y1+' A228 169 0 0 1 '+x2+' '+y2+' v32 A228 169 0 0 0 '+x1+' '+(y1+32)+' Z' : '')
      top.setAttribute('d', value > .05 ? arc(a,b) : '')
      const [x,y] = point((a+b)/2, .66 - Math.min(.31, Math.max(0,value-35)*.006))
      text.setAttribute('x',x)
      text.setAttribute('y',y)
      text.setAttribute('opacity', Math.max(0, Math.min(1,(value - 6)/6)))
      text.textContent = Math.round(value * reveal)
      keys[i].classList.toggle('empty', value < .5)
      a = b
    })
  }
  function animate(first = false) {
    cancelAnimationFrame(motion)
    const from = shown.slice()
    const to = snapshot.slice()
    if (still || !entered) return paint(to)
    const start = performance.now()
    function tick(time) {
      const t = Math.max(0, Math.min(1, (time-start)/(first ? 900 : 650)))
      const k = 1 - (1-t)**3
      paint(from.map((v,i) => v + (to[i]-v)*k), first ? k : 1)
      if (t<1 && !still) motion = requestAnimationFrame(tick)
      else paint(to)
    }
    motion = requestAnimationFrame(tick)
  }
  paint(shown)
  journey.addEventListener('balancechange', () => animate())
  document.addEventListener('motionchange', () => { if (still) animate() })

  function enter() {
    entered = true
    if (still) return
    screenPanel.classList.add('printed')
    animate(true)
    const start = performance.now()
    const numbers = tickets.map(ticket => ticket.querySelector('b'))
    function count(time) {
      const t = still ? 1 : Math.max(0, Math.min(1,(time-start)/900))
      numbers.forEach((node,i) => {
        node.textContent = Math.round(Number(tickets[i].dataset.amount)*(1-(1-t)**3))
      })
      if (t<1) requestAnimationFrame(count)
    }
    requestAnimationFrame(count)
  }
  if ('IntersectionObserver' in window) {
    const entry = new IntersectionObserver(entries => {
      if (entries.some(item => item.isIntersecting && item.intersectionRatio >= .25)) {
        entry.disconnect()
        enter()
      }
    }, {threshold:.25})
    entry.observe($('.story-visuals'))
  } else enter()
})()
