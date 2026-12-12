// Each original phrase stays in the HTML. Copies are decorative and inert.
(() => {
  'use strict'
  const root = document.querySelector('.koa-marquee')
  if (!root || !window.matchMedia || !window.ResizeObserver) return
  const viewport = root.querySelector('.mq-window')
  const track = root.querySelector('.mq-track')
  const source = track.querySelector('.mq-set')
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  const speed = Number(root.dataset.speed)
  if (!track.animate || !(speed > 0) || !Number.isFinite(speed)) return

  let animation = null, failed = false
  let previousWidth = 0, previousCount = 0
  function clearCopies() {
    track.querySelectorAll('[data-copy]').forEach(copy => copy.remove())
  }
  function stop() {
    const old = animation
    animation = null
    old?.cancel()
    clearCopies()
    root.classList.remove('is-moving')
    previousWidth = previousCount = 0
  }
  function fallback() {
    failed = true
    stop()
  }
  function layout() {
    if (failed || reduced.matches || document.documentElement.classList.contains('still')) {
      stop()
      return
    }
    try {
      root.classList.add('is-moving')
      // Measure one exact repeat, including its trailing separator and both gaps.
      if (getComputedStyle(track).display !== 'flex') return fallback()
      const width = source.getBoundingClientRect().width
      const windowWidth = viewport.getBoundingClientRect().width
      if (!(width > 0 && windowWidth > 0)) return stop()
      const count = Math.ceil(windowWidth / width) + 1
      if (animation && width === previousWidth && count === previousCount) return
      // Start the first phrase just inside the fade so its neighbors are visible.
      const inset = windowWidth * .065
      const initial = (width - inset % width) % width
      const offset = animation ? ((animation.currentTime || 0) * speed / 1000) % previousWidth : initial
      clearCopies()
      for (let i = 0; i < count; i++) {
        const copy = source.cloneNode(true)
        copy.removeAttribute('id')
        copy.setAttribute('data-copy', '')
        copy.setAttribute('aria-hidden', 'true')
        copy.setAttribute('inert', '')
        track.append(copy)
      }
      const old = animation
      const next = track.animate([
        { transform: 'translate3d(0,0,0)' },
        { transform: 'translate3d(-' + width + 'px,0,0)' }
      ], { duration: width / speed * 1000, iterations: Infinity, easing: 'linear' })
      animation = next
      old?.cancel()
      next.currentTime = (previousWidth ? offset / previousWidth * width : offset) / speed * 1000
      previousWidth = width
      previousCount = count
      // An interrupted or unsupported animation must leave a readable static row.
      const interrupted = () => { if (animation === next) fallback() }
      next.oncancel = interrupted
      next.onfinish = interrupted
      next.ready.catch(interrupted)
    } catch {
      fallback()
    }
  }
  const observer = new ResizeObserver(layout)
  observer.observe(viewport)
  observer.observe(source)
  reduced.addEventListener('change', layout)
  document.addEventListener('motionchange', layout)
  layout()
})()
