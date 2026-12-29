const $ = s => document.querySelector(s), A = '/api/travail/chats';
const el = (tag, ...kids) => { const n = document.createElement(tag); n.append(...kids); return n; };
let current = null;
async function api(url, body) {
  const r = await fetch(url, body && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (r.status === 401) location.href = '/';
  const d = await r.json(); if (!r.ok) throw new Error(d.error); return d;
}
const fail = e => { $('#msg').textContent = e.message; };
async function show(chat) {
  current = chat.id;
  const list = await api(`${A}/${chat.id}`);
  $('#thread').hidden = false; $('#title').textContent = chat.title;
  // textContent uniquement : aucun contenu saisi n'est interprété comme du HTML.
  $('#messages').replaceChildren(...list.map(m => el('article', el('small', `${m.mine ? 'Vous' : m.author}, ${new Date(m.created_at).toLocaleString('fr-FR')}`), el('p', m.file_name ? Object.assign(el('a', m.file_name), { href: `${A}/${chat.id}/files/${m.id}` }) : m.body))));
}
async function load() {
  const d = await api(A);
  $('#msg').textContent = d.chats.length ? '' : 'Aucune conversation pour le moment.';
  $('#chats').replaceChildren(...d.chats.map(c => { const b = el('button', 'Ouvrir'); b.onclick = () => show(c).catch(fail); return el('li', el('span', c.title), b); }));
  $('#people').replaceChildren(...d.people.map(p => { const box = el('input'); box.type = 'checkbox'; box.name = 'members'; box.value = p.id; const l = el('label', box, p.name); l.className = 'check'; return l; }));
}
$('#new').onsubmit = e => { e.preventDefault(); const f = e.target, data = new FormData(f), title = data.get('title');
  api(A, { title, members: data.getAll('members') }).then(c => { f.reset(); return load().then(() => show({ id: c.id, title })); }).catch(fail); };
$('#reply').onsubmit = e => { e.preventDefault(); const f = e.target, b = f.querySelector('button'); b.disabled = true;
  api(`${A}/${current}`, Object.fromEntries(new FormData(f))).then(() => { f.reset(); return show({ id: current, title: $('#title').textContent }); }).catch(fail).finally(() => { b.disabled = false; }); };
setInterval(() => { if (current && !document.hidden) show({ id: current, title: $('#title').textContent }).catch(fail); }, 15000);
attach($('#files'), f => `${A}/${current}/files?name=${encodeURIComponent(f.name)}`, () => show({ id: current, title: $('#title').textContent }), fail);
load().catch(fail);
