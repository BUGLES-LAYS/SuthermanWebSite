const $ = s => document.querySelector(s), A = '/api/confidentiel';
let current = null;
const el = (tag, ...kids) => { const n = document.createElement(tag); n.append(...kids); return n; };
const link = (href, label) => Object.assign(el('a', label), { href, rel: 'noopener noreferrer', target: '_blank' });
async function api(url, opt = {}) {
  const r = await fetch(url, opt); if (r.status === 401) location.href = '/';
  const d = await r.json(); if (!r.ok) throw new Error(d.error); return d;
}
const send = (url, data) => api(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
async function list() {
  const { direction, conversations } = await api(A);
  $('#list').replaceChildren(...conversations.map(c => {
    const b = el('button', 'Ouvrir'); b.onclick = () => open(c.id);
    return el('li', el('span', `${c.unread ? '● Non lu. ' : ''}${c.subject}${direction ? ` (${c.type} : ${c.from})` : ''}, ${new Date(c.date).toLocaleString('fr-FR')}${c.status === 'open' ? '' : c.status === 'treated' ? ', traité' : ', archivé'}`), b);
  }));
}
async function open(id) {
  current = id; $('#sub').hidden = !!id; $('#tools').hidden = true; $('#thread').replaceChildren();
  if (!id) return;
  const d = await api(`${A}/${id}`);
  $('#tools').hidden = !d.direction;
  $('#thread').replaceChildren(...d.messages.map(m => {
    const body = m.body.split(/(https?:\/\/\S+)/).map((p, i) => i % 2 ? link(p, p) : p);
    return el('article', el('small', `${m.mine ? 'Vous' : 'Interlocuteur'}, ${new Date(m.created_at).toLocaleString('fr-FR')}`), el('p', ...body),
      ...m.confidential_attachments.map(f => el('div', link(`${A}/${id}/files/${f.id}`, f.name))));
  }));
  await list();
}
const fail = e => { $('#msg').textContent = e.message; };
$('#f').onsubmit = async e => {
  e.preventDefault(); const f = e.target, button = f.querySelector('button'); button.disabled = true; $('#msg').textContent = 'Envoi…';
  try {
    const data = { subject: f.subject.value, body: f.body.value }, files = [...f.files.files];
    let cid = current, mid;
    if (cid) mid = (await send(`${A}/${cid}/messages`, data)).id;
    else { cid = (await send(A, data)).id; mid = (await api(`${A}/${cid}`)).messages[0].id; }
    f.reset(); const errors = [];
    for (const file of files) await api(`${A}/${cid}/messages/${mid}/files?name=${encodeURIComponent(file.name)}`, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: file }).catch(x => errors.push(x.message));
    await open(cid); await list(); $('#msg').textContent = errors.join(' ') || 'Message envoyé.';
  } catch (x) { fail(x); } finally { button.disabled = false; }
};
$('#new').onclick = () => open(null).catch(fail);
for (const b of document.querySelectorAll('[data-s]')) b.onclick = () => send(`${A}/${current}/status`, { status: b.dataset.s }).then(list).then(() => { $('#msg').textContent = 'Statut mis à jour.'; }).catch(fail);
list().catch(fail);
