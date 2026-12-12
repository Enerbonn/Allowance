(() => {
  const modal = document.querySelector('#account')
  const find = selector => modal.querySelector(selector)
  const title = find('#accountTitle')
  const roles = find('#roleList')
  const switchMode = find('#switchAccountMode')
  const fields = find('#accountFields')
  const result = find('#accountResult')
  const form = find('#accountForm')
  const name = find('#accountName')
  const password = find('#accountPassword')
  const reveal = find('#showPassword')
  let creating = false

  const isOwner = () => roles.querySelector(':checked').value === 'owner'

  function setPasswordVisible(visible) {
    password.type = visible ? 'text' : 'password'
    reveal.setAttribute('aria-label', visible ? 'Hide password' : 'Show password')
  }

  function clearPassword() {
    setPasswordVisible(false)
    password.value = ''
    password.setCustomValidity('')
  }

  function renderRole() {
    const owner = isOwner()
    title.textContent = creating
      ? (owner ? 'Create your workspace' : 'Join your team')
      : 'Welcome!'
    switchMode.textContent = creating
      ? 'Back to sign in'
      : (owner ? 'Create an owner account' : 'Create a team member account')
  }

  function showFields(register) {
    creating = register
    clearPassword()
    result.hidden = true
    fields.hidden = false
    renderRole()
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
    clearPassword()
    name.setCustomValidity('')
  }

  document.querySelectorAll('button[aria-controls="account"]').forEach(button => {
    button.addEventListener('click', () => {
      roles.querySelector('[value="owner"]').checked = true
      showFields(false)
      modal.showModal()
    })
  })

  roles.onchange = () => {
    setPasswordVisible(false)
    renderRole()
  }
  switchMode.onclick = () => {
    showFields(!creating)
    title.focus()
  }
  reveal.onclick = () => setPasswordVisible(password.type === 'password')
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
    fields.hidden = true
    result.hidden = false
    title.textContent = creating ? 'Sign-up preview' : 'Sign-in preview'
    const role = isOwner() ? 'Owner' : 'Team member'
    find('#accountMessage').textContent = role + (creating
      ? ' details passed the form checks. This demo doesn’t create an account.'
      : ' details passed the form checks. This demo doesn’t sign you in.')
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
