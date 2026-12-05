// Script del panel BaaS Lite (se sirve como archivo estático en /js/app.js).
// - Cada <form data-api="..."> se envía como JSON a la API (método en data-method, POST por defecto).
// - Campos con data-json se envían como objeto JSON (por ejemplo, el contenido de un registro).
// - data-confirm pide confirmación; data-redirect indica adónde ir tras el éxito (por defecto, recargar).
// - Si la respuesta trae una API key nueva, se muestra una sola vez en un diálogo.
// - Sin sesión (401) se vuelve a /login.

function showApiKey(key, onClose) {
  const dialog = document.createElement('dialog');
  dialog.className = 'bg-slate-900 text-slate-100 border border-slate-700 rounded-xl p-6 max-w-lg w-full backdrop:bg-black/60';
  dialog.innerHTML = `
    <h2 class="text-lg font-bold">API key de la organización</h2>
    <p class="text-sm text-slate-400 mt-1">Cópiala ahora: por seguridad no se volverá a mostrar.</p>
    <code class="block mt-4 p-3 bg-slate-950 border border-slate-700 rounded font-mono text-sm break-all"></code>
    <div class="mt-5 flex justify-end gap-2">
      <button type="button" data-copy class="boton-sec">Copiar</button>
      <button type="button" data-close class="boton">Listo</button>
    </div>`;
  dialog.querySelector('code').textContent = key;
  dialog.querySelector('[data-copy]').addEventListener('click', async (e) => {
    await navigator.clipboard?.writeText(key);
    e.target.textContent = 'Copiada';
  });
  dialog.querySelector('[data-close]').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', onClose);
  document.body.append(dialog);
  dialog.showModal();
}

document.querySelectorAll('form[data-api]').forEach((form) => {
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = form.querySelector('[data-msg]');
    // Los botones sueltos (suspender, eliminar…) no tienen zona de mensajes: se avisa con alert
    const report = (text) => (msg ? (msg.textContent = text) : window.alert(text));
    if (msg) msg.textContent = '';
    if (form.dataset.confirm && !window.confirm(form.dataset.confirm)) return;

    const body = {};
    try {
      for (const field of form.elements) {
        if (!field.name || field.disabled) continue;
        if (field.dataset.json !== undefined) body[field.name] = field.value.trim() ? JSON.parse(field.value) : undefined;
        else if (field.type === 'number') body[field.name] = Number(field.value);
        else body[field.name] = field.value;
      }
    } catch {
      report('El contenido no es un JSON válido.');
      return;
    }

    const method = form.dataset.method || 'POST';
    const button = form.querySelector('button[type=submit], button:not([type])');
    if (button) button.disabled = true;
    const res = await fetch(form.dataset.api, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: method === 'GET' ? undefined : JSON.stringify(body)
    }).catch(() => null);
    if (button) button.disabled = false;

    if (!res) { report('No se pudo conectar con el servidor.'); return; }
    if (res.status === 401) { location.assign('/login?next=' + encodeURIComponent(location.pathname)); return; }
    const json = await res.json().catch(() => ({}));
    if (!res.ok) { report(json.message || json.error || `Error ${res.status}`); return; }

    const done = () => (form.dataset.redirect ? location.assign(form.dataset.redirect) : location.reload());
    if (json.apiKey) showApiKey(json.apiKey, done);
    else done();
  });
});

// Selector de organización del navbar: lleva a la página de la organización elegida
document.querySelectorAll('select[data-nav]').forEach((select) => {
  select.addEventListener('change', () => { if (select.value) location.assign(select.value); });
});
