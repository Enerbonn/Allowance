(() => {
  const modal = document.querySelector('#account')
  const find = selector => modal.querySelector(selector)
  const title = find('#accountTitle')
  const roles = find('#roleList')
  const back = find('#chooseRole')
  const fields = find('#accountFields')
  const result = find('#accountResult')
  const form = find('#accountForm')
  const name = find('#accountName')
  const password = find('#accountPassword')
  const reveal = find('#showPassword')
  const login = find('#loginMode')
  const signup = find('#signupMode')
  let role = 'owner'
  let creating = false

  function maskPassword() {
    password.type = 'password'
    password.value = ''
    password.setCustomValidity('')
    reveal.setAttribute('aria-label', 'Show password')
  }

  function showFields(register) {
    creating = register
    maskPassword()
    roles.hidden = result.hidden = true
    fields.hidden = back.hidden = false
    const roleName = role === 'owner' ? 'business owner' : 'team member'
    title.textContent = creating
      ? 'Create your ' + (role === 'owner' ? 'owner' : 'team member') + ' account'
      : 'Sign in as ' + roleName
    login.setAttribute('aria-pressed', String(!creating))
    signup.setAttribute('aria-pressed', String(creating))
    name.disabled = find('#nameRow').hidden = !creating
    name.required = creating
    password.minLength = creating ? 8 : 1
    password.placeholder = creating ? 'At least 8 characters' : ''
    find('#accountHelp').textContent = creating
      ? 'Enter your name and email, then choose a password.'
      : 'Enter your email and password.'
    find('button[type=submit] span').textContent = creating ? 'Create account' : 'Sign in'
    modal.scrollTop = 0
  }

  function clearForm() {
    form.reset()
    maskPassword()
    name.setCustomValidity('')
  }

  document.querySelectorAll('button[aria-controls="account"]').forEach(button => {
    button.addEventListener('click', () => {
      role = 'owner'
      showFields(false)
      modal.showModal()
      title.focus()
    })
  })
  login.onclick = () => { if (creating) showFields(false) }
  signup.onclick = () => { if (!creating) showFields(true) }
  back.onclick = () => {
    clearForm()
    fields.hidden = back.hidden = true
    roles.hidden = false
    title.textContent = 'Choose a role'
    roles.querySelector('button').focus()
  }
  roles.querySelectorAll('button').forEach(button => {
    button.onclick = () => {
      role = button.dataset.role
      showFields(creating)
      title.focus()
    }
  })
  reveal.onclick = () => {
    const visible = password.type === 'text'
    password.type = visible ? 'password' : 'text'
    reveal.setAttribute('aria-label', visible ? 'Show password' : 'Hide password')
  }
  name.oninput = () => name.setCustomValidity(name.value.trim() ? '' : 'Enter your name.')
  password.oninput = () => password.setCustomValidity('')
  form.onsubmit = event => {
    event.preventDefault()
    if (creating && password.value.length < 8) {
      password.setCustomValidity('Use at least 8 characters.')
      password.reportValidity()
      return
    }
    clearForm()
    fields.hidden = back.hidden = true
    result.hidden = false
    title.textContent = creating ? 'Sign-up preview' : 'Sign-in preview'
    find('#accountMessage').textContent = creating
      ? 'Your details passed the form checks. This demo doesn’t create an account.'
      : 'Your details passed the form checks. This demo doesn’t sign you in.'
    title.focus()
    modal.scrollTop = 0
  }
  find('#closeAccount').onclick = find('#accountResult button').onclick = () => modal.close()
  modal.addEventListener('close', clearForm)
  modal.onclick = event => {
    if (event.target !== modal) return
    const box = modal.getBoundingClientRect()
    if (event.clientX < box.left || event.clientX > box.right ||
        event.clientY < box.top || event.clientY > box.bottom) modal.close()
  }
})()
