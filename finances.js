const $ = s => document.querySelector(s), A = '/api/finances';
const money = c => (c / 100).toLocaleString('fr-FR', { minimumFractionDigits: 2 }) + ' $';
const day = d => d.split('-').reverse().join('/');
const el = (tag, ...kids) => { const n = document.createElement(tag); n.append(...kids); return n; };
const options = (s, list) => s.replaceChildren(...list.map(([v, t]) => new Option(t, v)));
async function api(url, body) {
  const r = await fetch(url, body && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (r.status === 401) location.href = '/';
  const d = await r.json(); if (!r.ok) throw new Error(d.error); return d;
}
const fail = e => { $('#msg').textContent = e.message; };
const action = (label, id, status) => {
  const b = el('button', label);
  b.onclick = () => confirm(`${label} cette facture ?`) && api(`${A}/invoices/${id}/status`, { status }).then(load).catch(fail);
  return b;
};
async function load() {
  const d = await api(A), today = new Date().toLocaleDateString('sv-SE');
  $('#msg').textContent = d.invoices.length ? '' : 'Aucune facture pour le moment.';
  $('#list').replaceChildren(...d.invoices.map(i => {
    const late = i.status === 'En attente' && i.due_on < today;
    const info = el('span', `${i.number}, ${i.characters.first_name} ${i.characters.last_name} : ${i.label}`, el('br'),
      el('small', `${money(i.total_cents)} (frais : ${money(i.extra_cents)}), émise le ${day(i.issued_on)}, échéance ${day(i.due_on)}, ${late ? 'En retard' : i.status}`));
    for (const x of i.invoice_items) info.append(el('br'), el('small', `• ${x.label} : ${money(x.amount_cents)}`));
    for (const p of i.payments) info.append(el('br'), el('small', `Payé ${money(p.amount_cents)} le ${day(p.paid_on)} (${p.method}${p.reference ? `, ${p.reference}` : ''})`));
    info.append(el('br'), Object.assign(el('a', 'Voir et imprimer'), { href: `facture.html?id=${i.id}` }));
    return el('li', info, el('span', ...(d.manage && i.status === 'Brouillon' ? [action('Émettre', i.id, 'En attente'), ' '] : []),
      ...(d.manage && ['Brouillon', 'En attente'].includes(i.status) ? [action('Annuler', i.id, 'Annulée')] : [])));
  }));
  $('#admin').hidden = !d.manage;
  if (!d.manage) return;
  const s = d.summary, row = (a, b) => el('li', el('span', a), el('strong', b));
  $('#summary').replaceChildren(row('Solde', money(s.income - s.spent)), row('Encaissé', money(s.income)), row('Dépenses', money(s.spent)), row('Impayés', money(s.unpaid)),
    ...s.months.map(m => row(m.month.split('-').reverse().join('/'), `+ ${money(m.income)} / - ${money(m.spent)}`)));
  // Graphique : encaissements et dépenses par mois, du plus ancien au plus récent.
  const top = Math.max(1, ...s.months.flatMap(m => [m.income, m.spent]));
  const bar = (value, cls) => { const b = el('i'); b.className = cls; b.style.height = `${Math.round(value / top * 100)}%`; b.title = money(value); return b; };
  $('#chart').replaceChildren(...(s.months.length ? [el('h2', 'Évolution mensuelle'), el('p', 'Bleu : encaissements. Or : dépenses.'),
    Object.assign(el('div', ...[...s.months].reverse().map(m => el('figure', el('div', bar(m.income, 'in'), bar(m.spent, 'out')), el('figcaption', m.month.split('-').reverse().join('/'))))), { className: 'bars' })] : []));
  const f = $('#invoices'), cases = () => options(f.elements.case_id, [['', 'Aucun'], ...d.cases.filter(c => c.character_id === f.elements.character_id.value).map(c => [c.id, c.reference])]);
  options(f.elements.character_id, d.characters.map(c => [c.id, `${c.first_name} ${c.last_name}`]));
  f.elements.character_id.onchange = cases; cases();
  options($('#payments').elements.invoice_id, d.invoices.filter(i => i.status === 'En attente').map(i => [i.id, `${i.number} (${money(i.total_cents)})`]));
  $('#spent').replaceChildren(...d.expenses.map(x => {
    const li = row(`${day(x.spent_on)}, ${x.category} : ${x.label}`, money(x.amount_cents));
    if (x.file_name) li.firstChild.append(' ', Object.assign(el('a', '(justificatif)'), { href: `${A}/expenses/${x.id}/file` }));
    return li;
  }));
}
for (const form of document.querySelectorAll('form')) form.onsubmit = async e => {
  e.preventDefault(); const button = form.querySelector('button'); button.disabled = true;
  try {
    const { receipt, ...data } = Object.fromEntries(new FormData(form));
    const done = await api(`${A}/${form.id}`, data);
    if (receipt?.size) {
      const r = await fetch(`${A}/expenses/${done.id}/file?name=${encodeURIComponent(receipt.name)}`, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: receipt });
      if (!r.ok) { form.reset(); await load(); throw new Error('Dépense enregistrée, mais justificatif refusé.'); }
    }
    form.reset(); await load(); $('#msg').textContent = 'Enregistré.'; }
  catch (x) { fail(x); } finally { button.disabled = false; }
};
load().catch(fail);
