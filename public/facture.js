const $ = s => document.querySelector(s);
const el = (tag, ...kids) => { const n = document.createElement(tag); n.append(...kids); return n; };
const money = c => (c / 100).toLocaleString('fr-FR', { minimumFractionDigits: 2 }) + ' $';
const day = d => d.split('-').reverse().join('/');
$('#print').onclick = () => window.print();
fetch('/api/finances').then(async r => {
  if (r.status === 401) return location.href = '/';
  const d = await r.json(); if (!r.ok) throw new Error(d.error);
  // Le serveur ne renvoie que les factures autorisées pour ce compte.
  const i = d.invoices.find(x => x.id === new URLSearchParams(location.search).get('id'));
  if (!i) throw new Error('Facture introuvable.');
  document.title = i.number;
  const row = (a, b, tag = 'td') => el('tr', el(tag, a), el(tag, b));
  const paid = i.payments.reduce((n, p) => n + p.amount_cents, 0);
  const logo = Object.assign(el('img'), { src: 'logo-noir.png', alt: 'Sutherman Lawyer' });
  $('#sheet').replaceChildren(
    el('header', logo, el('div', el('h1', 'Facture'), el('p', i.number), el('p', `Émise le ${day(i.issued_on)}`), el('p', `Échéance : ${day(i.due_on)}`), el('p', `Statut : ${i.status}`))),
    el('p', 'Facturé à : ', el('strong', `${i.characters.first_name} ${i.characters.last_name}`)), el('p', `Objet : ${i.label}`),
    el('table', row('Prestation', 'Montant', 'th'), ...(i.invoice_items.length ? i.invoice_items.map(x => row(x.label, money(x.amount_cents))) : [row('Honoraires', money(i.fees_cents))]),
      ...(i.extra_cents ? [row('Frais supplémentaires', money(i.extra_cents))] : []), row('Total', money(i.total_cents), 'th'),
      ...(paid ? [row('Déjà réglé', money(paid)), row('Reste à payer', money(i.total_cents - paid), 'th')] : [])),
    el('footer', 'Sutherman Lawyer. Merci de votre confiance.'));
  $('#sheet').hidden = false; $('#msg').textContent = '';
}).catch(e => { $('#msg').textContent = e.message; });
