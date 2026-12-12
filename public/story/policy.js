// The live example is read-only. Each run starts from the same project balance.
(() => {
  const demo = $('.demo-wrap')
  const panel = $('.demo-window')
  const examples = tickets.map(inspectTicket)
  const [available, reserved, paid] = openingBalance
  const steps = all('.demo-track li')
  const amounts = all('.demo-figures dd')
  const bars = all('.funding-bar i')
  const progress = all('.cycle-progress i')
  const events = $('#demo-events')
  const illustrations = all('.scene-art img')
  const summaries = all('.demo-summary li')
  const money = n => n + ' XLM'
  let exampleIndex = 0, visible = false, timer, counter, playback
  let routeStart = 0
  const labels = examples.map(item => item.blocked ? 'Over budget' : item.review ? 'Owner review' : 'Within limit')

  // stage, time on screen, illustration, status, event title, event detail, accent
  function sequence({name, amount, blocked, review}) {
    const frames = [
      [0, 1650, 'draft', 'Request drafted', 'Request received', name, 'blue'],
      [1, 1750, 'shield', 'Checking rules', 'Checking policy', 'Budget and evidence', 'blue']
    ]
    if (blocked) {
      return [...frames,
        [1, 2050, 'wallet', 'Over budget', 'Insufficient funds', money(amount - available) + ' short', 'red'],
        [1, 3650, 'wallet', 'Request blocked', 'Payment blocked', 'No funds moved', 'red']]
    }
    if (review) frames.push(
      [2, 2300, 'clock', 'Awaiting owner', 'Sent to the owner', 'Approval required', 'amber'])
    return [...frames,
      [2, 1750, 'shield', review ? 'Owner approved' : 'Auto-approved',
        review ? 'Owner approved' : 'Approved automatically',
        review ? 'Cleared for payment' : 'Within policy', 'green'],
      [3, 2050, 'reserve', 'Funds reserved', 'Funds reserved', money(amount) + ' set aside', 'purple'],
      [4, 3200, 'receipt', 'Payment complete', 'Merchant paid', money(amount) + ' claimed', 'green']]
  }
  const runs = examples.map(sequence)

  function updateFunds(next, instant) {
    cancelAnimationFrame(counter)
    const from = amounts.map(node => Number(node.textContent))
    bars.forEach((bar,i) => bar.style.flexGrow = next[i])
    const started = performance.now()
    function count(now) {
      const t = Math.min(1, Math.max(0,(now-started)/530))
      const mix = 1 - (1-t)**3
      // Round the transfer once so the two animated balances always offset.
      const values = from.slice()
      const source = from.findIndex((v,i) => v > next[i])
      if (source !== -1) {
        const destination = next.findIndex((v,i) => v > from[i])
        const transfer = Math.round((from[source]-next[source])*mix)
        values[source] -= transfer
        values[destination] += transfer
      }
      amounts.forEach((node,i) => node.textContent = values[i])
      if (t < 1) counter = requestAnimationFrame(count)
    }
    if (instant || from.every((v,i) => v === next[i])) {
      amounts.forEach((node,i) => node.textContent = next[i])
    } else counter = requestAnimationFrame(count)
  }

  function item(title, detail, color) {
    const li = document.createElement('li')
    li.dataset.color = color
    const main = document.createElement('b')
    const sub = document.createElement('span')
    main.textContent = title
    sub.textContent = detail
    li.append(main,sub)
    return li
  }

  function render(index, instant = false) {
    const request = examples[exampleIndex]
    const [position,, art, caption, title, detail, color] = runs[exampleIndex][index]
    const stopped = color === 'red'
    const complete = position === 4
    const held = position === 3
    const value = request.amount
    demo.dataset.color = color
    $('#demo-route-label').textContent = labels[exampleIndex]
    $('#demo-request').textContent = request.name
    $('#demo-state').textContent = caption
    illustrations.forEach(image => image.hidden = image.dataset.art !== art)
    steps.forEach((step,i) => {
      const state = i < position ? 'done' : i > position ? (stopped ? 'skip' : 'next')
        : stopped ? 'stop' : complete ? 'done' : 'current'
      step.dataset.state = state
      if (i === position) step.setAttribute('aria-current','step')
      else step.removeAttribute('aria-current')
    })
    $('.demo-track').style.setProperty('--complete',position/(steps.length-1))
    updateFunds([available - (held || complete ? value : 0),
      reserved + (held ? value : 0), paid + (complete ? value : 0)],instant)
    if (still) {
      // All three outcomes stay readable without a timed rotation.
      events.replaceChildren(...summaries.map((li,i) =>
        item(labels[i], li.lastChild.textContent, ['green','amber','red'][i])))
    } else {
      if (index === 0) events.replaceChildren(item('Budget ready', money(available) + ' available', 'blue'))
      events.prepend(item(title,detail,color))
      while (events.children.length > 3) events.lastElementChild.remove()
    }
  }

  function begin() {
    const run = runs[exampleIndex]
    const length = run.reduce((sum,frame) => sum+frame[1],0)
    playback?.cancel()
    progress.forEach((line,i) => line.classList.toggle('passed',i < exampleIndex))
    playback = progress[exampleIndex].animate?.(
      [{backgroundSize:'0% 100%'},{backgroundSize:'100% 100%'}],
      {duration:length,fill:'forwards'})
    function next(index) {
      render(index)
      timer = setTimeout(() => {
        if (index + 1 < run.length) next(index+1)
        else {
          exampleIndex = (exampleIndex + 1) % examples.length
          begin()
        }
      },run[index][1])
    }
    next(0)
  }

  // Do not leave a timer running behind the other chapters or a hidden tab.
  function restart() {
    clearTimeout(timer)
    cancelAnimationFrame(counter)
    playback?.cancel()
    exampleIndex = routeStart
    if (still) render(runs[exampleIndex].length-1,true)
    else if (visible && !document.hidden) begin()
    else render(0,true)
  }
  journey.addEventListener('requestpick',event => {
    routeStart = examples.findIndex(item => item.key === event.detail)
    restart()
  })
  document.addEventListener('visibilitychange',restart)
  document.addEventListener('motionchange',restart)
  demo.classList.add('ready')
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(([entry]) => {
      const onScreen = entry.isIntersecting && entry.intersectionRatio >= .25
      if (onScreen === visible) return
      visible = onScreen
      restart()
    }, {threshold:[0,.25]})
    observer.observe(panel)
  } else visible = true
  restart()
})()
