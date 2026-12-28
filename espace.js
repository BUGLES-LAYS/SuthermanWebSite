const $ = s => document.querySelector(s);
async function api(url, method = 'GET', body) {
  const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
  if (r.status === 401) location.href = '/';
  const d = await r.json(); if (!r.ok) throw new Error(d.error); return d;
}
async function run(fn) { try { $('#msg').textContent = 'Chargement…'; await fn(); await load(); } catch (e) { $('#msg').textContent = e.message; } }
let editing = null;
const form = $('#f'), submit = form.querySelector('button');
function edit(c) {
  editing = c?.id ?? null; form.reset();
  if (c) for (const k of ['first_name', 'last_name', 'birth_date', 'phone']) form.elements[k].value = c[k] ?? '';
  submit.textContent = c ? 'Enregistrer les modifications' : 'Créer le personnage';
}
async function load() {
  const list = await api('/api/characters');
  $('#list').replaceChildren(...list.map(c => {
    const li = document.createElement('li'), b = document.createElement('button');
    li.textContent = `${c.first_name} ${c.last_name}, né(e) le ${c.birth_date.split('-').reverse().join('/')}`;
    b.textContent = 'Supprimer';
    b.onclick = () => confirm('Supprimer ce personnage ?') && run(() => api('/api/characters/' + c.id, 'DELETE'));
    const m = document.createElement('button'), actions = document.createElement('span');
    m.textContent = 'Modifier';
    m.onclick = () => { edit(c); form.hidden = false; form.scrollIntoView(); };
    actions.append(m, ' ', b); li.append(actions); return li;
  }));
  $('#f').hidden = list.length >= 4;
  $('#msg').textContent = `${list.length} personnage(s) sur 4`;
}
form.onsubmit = e => { e.preventDefault(); run(async () => {
  await api('/api/characters' + (editing ? '/' + editing : ''), editing ? 'PUT' : 'POST', Object.fromEntries(new FormData(form)));
  edit(null);
}); };
run(async () => {});
