const conversation = document.querySelector('#conversation');
const composer = document.querySelector('#composer');
const promptInput = document.querySelector('#prompt');
const sendButton = document.querySelector('#send');
const traceList = document.querySelector('#trace-list');
const stepsMetric = document.querySelector('#metric-steps');
const callsMetric = document.querySelector('#metric-calls');

function addMessage(kind, text) {
  const article = document.createElement('article');
  article.className = `message ${kind}-message`;
  article.innerHTML = `<div class="avatar">${kind === 'assistant' ? 'A' : 'Y'}</div><div class="message-body"><p class="message-label">${kind === 'assistant' ? 'Agent Core' : 'You'}</p><p></p></div>`;
  article.querySelector('.message-body p:last-child').textContent = text;
  conversation.append(article);
  conversation.scrollTop = conversation.scrollHeight;
  return article;
}

function renderTrace(trace) {
  traceList.replaceChildren();
  if (!trace.length) {
    traceList.innerHTML = '<div class="empty-trace">No tool was needed for this response.</div>';
    return;
  }
  for (const event of trace) {
    const block = document.createElement('div');
    block.className = `trace-event ${event.status === 'error' ? 'error' : ''}`;
    const detail = event.status === 'error' ? event.error : JSON.stringify(event.input);
    block.innerHTML = `<p>STEP ${event.step} · ${event.status.toUpperCase()}</p><strong>${event.name}</strong><code></code>`;
    block.querySelector('code').textContent = detail;
    traceList.append(block);
  }
}

async function submit(message) {
  const text = message.trim();
  if (!text) return;
  addMessage('user', text);
  promptInput.value = '';
  sendButton.disabled = true;
  sendButton.textContent = '...';
  const pending = addMessage('assistant', 'Planning a response...');
  try {
    const response = await fetch('/api/run', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message: text }) });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Request failed');
    pending.querySelector('.message-body p:last-child').textContent = data.answer;
    stepsMetric.textContent = data.steps;
    callsMetric.textContent = data.trace.length;
    renderTrace(data.trace);
  } catch (error) {
    pending.querySelector('.message-body p:last-child').textContent = `Run failed: ${error.message}`;
    renderTrace([{ step: 0, name: 'runtime', status: 'error', error: error.message }]);
  } finally {
    sendButton.disabled = false;
    sendButton.textContent = '→';
    promptInput.focus();
  }
}

composer.addEventListener('submit', (event) => { event.preventDefault(); submit(promptInput.value); });
document.querySelectorAll('.example').forEach((button) => button.addEventListener('click', () => submit(button.dataset.prompt)));
promptInput.addEventListener('input', () => { promptInput.style.height = 'auto'; promptInput.style.height = `${Math.min(promptInput.scrollHeight, 120)}px`; });
