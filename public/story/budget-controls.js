(() => {
  const limitInput = document.querySelector('#limit');
  const automation = document.querySelector('#auto');
  const reason = document.querySelector('#policy-reason');

  function explainDecision() {
    const limit = Number(limitInput.value);
    if (!automation.checked) {
      reason.textContent = 'Automation is off. The owner reviews the Design assets request before any funds can be reserved.';
    } else if (limit < 20) {
      reason.textContent = `The request exceeds the ${limit} test XLM limit by ${20 - limit}. The owner needs to review it.`;
    } else {
      reason.textContent = `The request is within the ${limit} test XLM limit. If project checks pass, Koa can reserve the funds.`;
    }
  }

  limitInput.addEventListener('input', explainDecision);
  automation.addEventListener('change', explainDecision);
  explainDecision();
})();
