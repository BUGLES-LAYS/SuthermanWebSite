const $ = s => document.querySelector(s), A = '/api/cabinet';
const el = (tag, ...kids) => { const n = document.createElement(tag); n.append(...kids); return n; };
const when = d => new Date(d).toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' });
async function api(url, body) {
  const r = await fetch(url, body && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (r.status === 401) location.href = '/';
  const d = await r.json(); if (!r.ok) throw new Error(d.error); return d;
}
const fail = e => { $('#msg').textContent = e.message; };
const query = () => $('#client').value ? '?client=' + $('#client').value : '';
async function messages() {
  const list = await api(`${A}/messages${query()}`);
  $('#thread').replaceChildren(...list.map(m => el('article', el('small', `${m.mine ? 'Vous' : 'Interlocuteur'}, ${when(m.created_at)}`), el('div', m.file_name ? Object.assign(el('a', m.file_name), { href: `${A}/messages/${m.id}/file${query()}` }) : m.body))));
}
async function load() {
  const d = await api(A), selected = $('#client').value;
  $('#list').replaceChildren(...d.appointments.map(a => {
    const li = el('li', el('span', `${when(a.starts_at)}, ${a.name} : ${a.reason} (${a.status})`));
    if (a.mine && ['Demandé', 'Confirmé'].includes(a.status)) {
      const input = el('input'), change = el('button', 'Changer la date');
      input.type = 'datetime-local'; input.hidden = true; input.style.width = 'auto'; input.setAttribute('aria-label', 'Nouvelle date');
      change.onclick = () => { input.hidden = false; input.focus(); };
      input.onchange = () => input.value && confirm('Demander cette nouvelle date ?') && api(`${A}/appointments/${a.id}`, { status: 'Demandé', starts_at: input.value }).then(load).catch(fail);
      li.append(input, change);
    }
    const actions = d.agenda ? ['Confirmé', 'Refusé', 'Annulé'] : ['Annulé'];
    for (const status of actions.filter(s => s !== a.status && !['Annulé', 'Refusé'].includes(a.status))) {
      const b = el('button', { 'Confirmé': 'Confirmer', 'Refusé': 'Refuser', 'Annulé': 'Annuler' }[status]);
      b.onclick = () => (status === 'Confirmé' || confirm('Confirmer cette action ?')) && api(`${A}/appointments/${a.id}`, { status }).then(load).catch(fail);
      li.append(b);
    }
    return li;
  }));
  $('#rdv').character_id.replaceChildren(...d.characters.map(c => new Option(c.name, c.id)));
  $('#pick').hidden = !d.inbox;
  $('#client').replaceChildren(new Option('Mes messages au cabinet', ''), ...d.clients.map(c => new Option(c.name, c.id)));
  $('#client').value = selected;
}
const submit = (form, url, done) => $(form).onsubmit = async e => {
  e.preventDefault(); const f = e.target;
  try { await api(url(), Object.fromEntries(new FormData(f))); f.reset(); await done(); $('#msg').textContent = 'Envoyé.'; } catch (x) { fail(x); }
};
submit('#rdv', () => `${A}/appointments`, load);
submit('#chat', () => `${A}/messages${query()}`, messages);
$('#client').onchange = () => messages().catch(fail);
attach($('#files'), f => `${A}/messages/files${query() || '?'}${query() ? '&' : ''}name=${encodeURIComponent(f.name)}`, messages, fail);
load().then(messages).catch(fail);
