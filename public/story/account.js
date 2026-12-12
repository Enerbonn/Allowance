(() => {
  const modal = document.querySelector('#account')
  const find = selector => modal.querySelector(selector)
  const form = find('#accountForm')
  const title = find('#accountTitle')
  const roles = find('#roleList')
  const fields = find('#accountFields')
  const back = find('#chooseRole')
  const email = find('#accountEmail')
  const name = find('#accountName')
  const password = find('#accountPassword')
  const reveal = find('#showPassword')
  const token = find('#setupToken')
  const submit = form.querySelector('button[type=submit]')
  const feedback = find('#accountFeedback')
  const resume = find('#continueSession')
  const retry = find('#retryAccount')
  const migrate = find('#migrateEmail')
  let role = null
  let mode = 'signin'
  let access = null
  let checking = null
  let sending = false
  let destination = '/workspace'

  function message(text, error = false) {
    feedback.hidden = !text
    feedback.textContent = text
    feedback.classList.toggle('account-error', error)
  }

  function mask() {
    const label = role === 'member' || mode === 'email' ? 'access code' : 'password'
    reveal.setAttribute('aria-label', (password.type === 'password' ? 'Show ' : 'Hide ') + label)
    reveal.setAttribute('aria-pressed', String(password.type === 'text'))
  }

  function render() {
    const owner = role === 'owner'
    const signup = owner && mode === 'signup'
    const older = owner && mode === 'email'
    const tokenRequired = signup && Boolean(access?.signupTokenRequired ?? access?.setupTokenRequired)
    roles.hidden = Boolean(role)
    fields.hidden = back.hidden = !role
    title.textContent = !role ? 'Choose a role' : signup ? 'Create your owner account' : older ? 'Add your sign-in email' : owner ? 'Sign in as business owner' : 'Sign in as team member'
    find('.account-modes').hidden = !owner
    find('#loginMode').setAttribute('aria-pressed', String(!signup))
    find('#signupMode').setAttribute('aria-pressed', String(signup))
    name.required = signup
    name.disabled = find('#nameRow').hidden = !signup
    token.required = tokenRequired
    token.disabled = find('#tokenRow').hidden = !tokenRequired
    find('#credentialLabel').textContent = older || !owner ? 'Access code' : 'Password'
    password.autocomplete = signup ? 'new-password' : 'current-password'
    password.minLength = signup || older ? 8 : 1
    password.placeholder = signup ? 'At least 8 characters' : ''
    mask()
    find('#accountHelp').textContent = signup ? 'Enter your name and email, then choose a password.'
      : older ? 'Enter your email and your current owner access code.'
      : owner ? 'Enter your email and password.' : 'Use the email and access code your owner gave you.'
    migrate.hidden = !(owner && mode === 'signin' && access?.ownerNeedsEmail)
    resume.hidden = !access?.sessionRole || (role && (role !== access.sessionRole || mode !== 'signin'))
    if (!resume.hidden) resume.textContent = 'Continue as ' + (access.sessionRole === 'owner' ? 'business owner' : 'team member')
    for (const control of modal.querySelectorAll('button')) control.disabled = sending
    submit.disabled = sending || !access
    form.setAttribute('aria-busy', String(sending))
    submit.querySelector('span').textContent = sending ? (signup ? 'Creating account…' : 'Signing in…')
      : signup ? 'Create account' : older ? 'Save email and sign in' : 'Sign in'
  }

  function select(nextRole, nextMode = 'signin') {
    if (role !== nextRole) form.reset()
    role = nextRole
    mode = nextMode
    name.setCustomValidity('')
    token.value = password.value = ''
    password.type = 'password'
    if (access) message('')
    render()
    modal.scrollTop = 0
    title.focus()
  }

  const headers = { 'x-allowance-client': 'local-prototype' }

  async function checkAccess() {
    checking?.abort()
    const controller = new AbortController()
    checking = controller
    const timer = setTimeout(() => controller.abort(), 90000)
    access = null
    retry.hidden = true
    message('Checking workspace access…')
    render()
    try {
      const response = await fetch('/api/auth/status', { headers, cache: 'no-store', signal: controller.signal })
      if (!response.ok) throw new Error()
      const status = await response.json()
      if (checking !== controller) return
      access = status
      message('')
    } catch {
      if (checking !== controller) return
      message('Couldn’t connect to your workspace. Your entries are still here.', true)
      retry.hidden = false
    } finally {
      clearTimeout(timer)
      if (checking === controller) { checking = null; render() }
    }
  }

  function open(initialMode = 'signin') {
    modal.showModal()
    select(initialMode === 'signup' ? 'owner' : null, initialMode)
    void checkAccess()
  }

  document.querySelectorAll('button[aria-controls="account"]').forEach(button => {
    button.addEventListener('click', () => open())
  })
  roles.querySelectorAll('[data-role]').forEach(button => {
    button.onclick = () => select(button.dataset.role)
  })
  back.onclick = () => select(null)
  find('#loginMode').onclick = () => { if (mode !== 'signin') select('owner') }
  find('#signupMode').onclick = () => { if (mode !== 'signup') select('owner', 'signup') }
  migrate.onclick = () => select('owner', 'email')
  resume.onclick = () => location.assign(destination)
  retry.onclick = checkAccess
  reveal.onclick = () => {
    password.type = password.type === 'password' ? 'text' : 'password'
    mask()
  }
  name.oninput = () => name.setCustomValidity(name.value.trim().length >= 2 ? '' : 'Enter at least two characters for your name.')

  form.onsubmit = async event => {
    event.preventDefault()
    if (!role || !access || sending) return
    const signup = role === 'owner' && mode === 'signup'
    const older = role === 'owner' && mode === 'email'
    const payload = { email: email.value.trim(), code: password.value }
    if (signup) {
      payload.name = name.value.trim()
      if (token.required) payload.setupToken = token.value
    } else if (!older) payload.role = role
    sending = true
    message('')
    render()
    try {
      const url = signup ? '/api/auth/signup' : older ? '/api/auth/owner-email' : '/api/session'
      const response = await fetch(url, {
        method: 'POST', headers: { ...headers, 'content-type': 'application/json' },
        body: JSON.stringify(payload), signal: AbortSignal.timeout(90000)
      })
      const data = await response.json().catch(() => null)
      if (!response.ok || data?.person?.role !== role) {
        throw new Error(data?.error || 'Couldn’t open your workspace. Please try again.')
      }
      form.reset()
      location.assign(destination)
    } catch (error) {
      message(error instanceof TypeError || error.name === 'TimeoutError'
        ? 'Connection interrupted. Check your connection and try signing in again.' : error.message, true)
      sending = false
      render()
    }
  }

  find('#closeAccount').onclick = () => modal.close()
  modal.addEventListener('cancel', event => { if (sending) event.preventDefault() })
  modal.addEventListener('close', () => {
    const pending = checking
    checking = null
    pending?.abort()
    access = null
    destination = '/workspace'
    if (entry.searchParams.has('account')) {
      for (const key of ['account', 'mode', 'next']) entry.searchParams.delete(key)
      history.replaceState(history.state, '', entry.pathname + entry.search + entry.hash)
    }
    form.reset()
    if (!document.activeElement || document.activeElement === document.body) {
      document.querySelector('.actions .sign-in')?.focus({preventScroll: true})
    }
  })
  modal.onclick = event => {
    if (event.target !== modal || sending) return
    const box = modal.getBoundingClientRect()
    if (event.clientX < box.left || event.clientX > box.right ||
        event.clientY < box.top || event.clientY > box.bottom) modal.close()
  }
  window.addEventListener('pageshow', event => {
    if (event.persisted) { sending = false; if (modal.open) modal.close() }
  })

  const entry = new URL(location.href)
  if (/^\/login\/?$/.test(entry.pathname) || entry.searchParams.has('account')) {
    const initialMode = entry.searchParams.get('account') === 'signup' || entry.searchParams.get('mode') === 'signup' ? 'signup' : 'signin'
    let target
    try { target = new URL(entry.searchParams.get('next') || '/workspace', location.origin) } catch { /* Use overview for an invalid link. */ }
    if (target?.origin === location.origin && /^\/(workspace|requests|projects|assistant|team|activity|spending-policy|saved-notes|connections)(\/|$)/.test(target.pathname)) {
      destination = target.pathname + target.search + target.hash
    }
    entry.pathname = '/'
    entry.searchParams.set('account', initialMode)
    entry.searchParams.delete('mode')
    history.replaceState(history.state, '', entry.pathname + entry.search + entry.hash)
    open(initialMode)
  }
})()
