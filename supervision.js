const $ = s => document.querySelector(s);
const el = (tag, ...kids) => { const n = document.createElement(tag); n.append(...kids); return n; };
const when = d => new Date(d).toLocaleString('fr-FR');
const row = (title, detail) => el('li', el('span', title, el('br'), el('small', detail)));
const fail = e => { $('#msg').textContent = e.message; };
async function load() {
  const r = await fetch('/api/travail/supervision');
  if (r.status === 401) location.href = '/';
  const d = await r.json(); if (!r.ok) throw new Error(d.error);
  $('#stats').replaceChildren(...d.stats.map(([label, n]) => el('a', el('strong', String(n)), el('span', label))));
  $('#news').replaceChildren(...(d.annonces.length ? d.annonces.map(a => el('article', el('strong', a.title), el('p', a.body), el('small', when(a.created_at)))) : [el('p', 'Aucune annonce.')]));
  $('#publish').hidden = !d.publish;
  $('#s-clients').hidden = !d.clients.length; $('#s-journal').hidden = !d.journal.length;
  $('#clients').replaceChildren(...d.clients.map(c => {
    const li = row(`${c.first_name} ${c.last_name}`, [c.phone || 'sans téléphone', `né(e) le ${c.birth_date.split('-').reverse().join('/')}`, ...c.legal_cases.map(x => `${x.reference} (${x.status})`)].join(', '));
    if (d.edit) {
      const b = el('button', 'Modifier le téléphone'), input = el('input');
      input.hidden = true; input.value = c.phone || ''; input.style.width = 'auto'; input.setAttribute('aria-label', 'Téléphone');
      b.onclick = () => { input.hidden = false; input.focus(); };
      input.onchange = () => fetch(`/api/travail/clients/${c.id}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ phone: input.value }) })
        .then(r => { if (!r.ok) throw new Error('Modification refusée.'); return load(); }).catch(fail);
      li.append(input, b);
    }
    return li;
  }));
  $('#journal').replaceChildren(...d.journal.map(j => row(j.action.replaceAll('_', ' '), `${j.author}, ${when(j.created_at)}`)));
}
$('#publish').onsubmit = async e => { e.preventDefault(); const f = e.target;
  const r = await fetch('/api/travail/annonces', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.fromEntries(new FormData(f))) });
  if (!r.ok) return fail(new Error((await r.json()).error));
  f.reset(); load().catch(fail); };
load().catch(fail);
