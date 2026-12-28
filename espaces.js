const $ = s => document.querySelector(s), A = '/api/espaces';
const el = (tag, ...kids) => { const n = document.createElement(tag); n.append(...kids); return n; };
const fail = e => { $('#msg').textContent = e.message; };
async function api(url, method = 'GET', body) {
  const file = body instanceof Blob;
  const r = await fetch(url, { method, headers: body && { 'Content-Type': file ? 'application/octet-stream' : 'application/json' }, body: body && (file ? body : JSON.stringify(body)) });
  if (r.status === 401) location.href = '/';
  const d = await r.json(); if (!r.ok) throw new Error(d.error); return d;
}
const run = p => p.then(load).catch(fail);
const btn = (label, action) => { const b = el('button', label); b.type = 'button'; b.onclick = action; return b; };
const field = (label, input) => { input.setAttribute('aria-label', label); input.placeholder = label; return input; };
function space(s, d) {
  const card = el('article', el('h2', s.name, ...(s.closed ? [el('span', 'Fermé')] : [])));
  card.className = 'espace';
  card.append(el('h3', 'Personnes'), el('div', ...(s.members.length ? s.members.map(m => {
    const chip = el('span', m.name); chip.className = 'chip';
    if (d.gerer) { const x = btn('×', () => confirm(`Retirer ${m.name} ?`) && run(api(`${A}/${s.id}/membres/${m.id}`, 'DELETE'))); x.setAttribute('aria-label', `Retirer ${m.name}`); chip.append(x); }
    return chip;
  }) : ['Aucune personne.'])));
  if (d.gerer) {
    const select = el('select', ...d.characters.filter(c => !s.members.some(m => m.id === c.id)).map(c => new Option(`${c.first_name} ${c.last_name}`, c.id)));
    select.setAttribute('aria-label', 'Personne à ajouter');
    const rename = field('Nouveau nom', el('input')); rename.value = s.name; rename.maxLength = 80;
    const more = el('details', el('summary', 'Gérer cet espace'));
    more.append(el('div', select, btn('Ajouter la personne', () => run(api(`${A}/${s.id}/membres`, 'POST', { character_id: select.value })))),
      el('div', rename, btn('Renommer', () => run(api(`${A}/${s.id}`, 'POST', { name: rename.value }))),
        btn(s.closed ? 'Rouvrir l’espace' : 'Fermer l’espace', () => confirm(s.closed ? 'Rouvrir cet espace ?' : 'Fermer cet espace ? Ses membres ne le verront plus.') && run(api(`${A}/${s.id}`, 'POST', { closed: !s.closed })))));
    card.append(more);
  }
  card.append(el('h3', 'Factures'), ...(s.invoices.length ? s.invoices.map(f => {
    const tag = el('span', f.paid ? 'Payée' : 'Impayée'); tag.className = `tag ${f.paid ? 'ok' : 'due'}`;
    const link = Object.assign(el('a', f.name), { href: `${A}/factures/${f.id}/fichier` });
    const row = el('div', link, tag); row.className = 'facture';
    if (d.factures) row.append(btn(f.paid ? 'Marquer impayée' : 'Marquer payée', () => run(api(`${A}/factures/${f.id}`, 'POST', { paid: !f.paid }))),
      btn('Supprimer', () => confirm('Supprimer cette facture ?') && run(api(`${A}/factures/${f.id}`, 'DELETE'))));
    return row;
  }) : [el('p', 'Aucune facture.')]));
  if (d.factures) {
    const titre = field('Nom de la facture', el('input')), file = el('input');
    titre.maxLength = 80; file.type = 'file'; file.accept = '.pdf'; file.setAttribute('aria-label', 'Fichier PDF');
    card.append(el('div', titre, file, btn('Ajouter la facture', () => {
      if (!titre.value.trim() || !file.files[0]) return fail(new Error('Donnez un nom et choisissez un PDF.'));
      run(api(`${A}/${s.id}/factures?titre=${encodeURIComponent(titre.value)}&name=${encodeURIComponent(file.files[0].name)}`, 'POST', file.files[0]));
    })));
  }
  return card;
}
async function load() {
  const d = await api(A);
  $('#msg').textContent = d.spaces.length ? '' : 'Vous n’avez aucun espace pour le moment.';
  $('#spaces').replaceChildren(...d.spaces.map(s => space(s, d)));
  $('#create').hidden = !d.gerer;
}
$('#create').onsubmit = e => { e.preventDefault(); const f = e.target; run(api(A, 'POST', Object.fromEntries(new FormData(f))).then(() => f.reset())); };
load().catch(fail);
