const $ = s => document.querySelector(s);
const el = (tag, ...kids) => { const n = document.createElement(tag); n.append(...kids); return n; };
const key = d => d.toLocaleDateString('sv-SE');
const shift = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
let events = [], day = new Date();
function draw() {
  const view = $('#view').value, y = day.getFullYear(), m = day.getMonth();
  let start = day, count = 1;
  if (view !== 'day') {
    const first = view === 'month' ? new Date(y, m, 1) : day;
    start = shift(first, -((first.getDay() + 6) % 7));
    count = view === 'week' ? 7 : Math.ceil(((new Date(y, m, 1).getDay() + 6) % 7 + new Date(y, m + 1, 0).getDate()) / 7) * 7;
  }
  $('#period').textContent = view === 'month' ? day.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })
    : view === 'week' ? `Semaine du ${start.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}` : day.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
  $('#grid').className = view;
  $('#grid').replaceChildren(...Array.from({ length: count }, (_, i) => {
    const d = shift(start, i), cell = el('div', el('strong', view === 'month' ? String(d.getDate()) : d.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric' })));
    cell.className = 'cell' + (view === 'month' && d.getMonth() !== m ? ' out' : '') + (key(d) === key(new Date()) ? ' now' : '');
    for (const e of events.filter(e => e.date.startsWith(key(d))))
    {
      const a = Object.assign(el('a', `${e.date.length > 10 ? e.date.slice(11) + ' ' : ''}${e.type} : ${e.label}`), { href: e.href });
      if (e.id) a.onclick = x => { x.preventDefault(); edit(e); };
      cell.append(a);
    }
    return cell;
  }));
}
function move(n) {
  const v = $('#view').value;
  day = v === 'month' ? new Date(day.getFullYear(), day.getMonth() + n, 1) : shift(day, v === 'week' ? 7 * n : n);
  draw();
}
$('#prev').onclick = () => move(-1); $('#next').onclick = () => move(1);
$('#today').onclick = () => { day = new Date(); draw(); }; $('#view').onchange = draw;
const load = () => fetch('/api/travail/agenda').then(async r => {
  if (r.status === 401) location.href = '/';
  const d = await r.json(); if (!r.ok) throw new Error(d.error); events = d; draw();
}).catch(e => { $('#msg').textContent = e.message; });
load();
let editing = null;
const form = $('#meeting'), remove = Object.assign(el('button', 'Supprimer la réunion'), { type: 'button', hidden: true });
form.append(remove);
function edit(e) {
  editing = e?.id ?? null; form.reset(); remove.hidden = !e;
  if (e) { form.elements.title.value = e.label; form.elements.starts_at.value = e.date; form.scrollIntoView({ behavior: 'smooth' }); }
  form.querySelector('h2').textContent = e ? 'Modifier la réunion' : 'Nouvelle réunion interne';
  form.querySelector('.btn').textContent = e ? 'Enregistrer' : 'Ajouter à l’agenda';
}
async function send(body) {
  const r = await fetch('/api/travail/reunions' + (editing ? `/${editing}` : ''), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!r.ok) { $('#msg').textContent = (await r.json()).error; return; }
  if (body.starts_at) day = new Date(body.starts_at);
  edit(null); await load(); $('#msg').textContent = 'Agenda mis à jour.';
}
form.onsubmit = e => { e.preventDefault(); send(Object.fromEntries(new FormData(form))); };
remove.onclick = () => confirm('Supprimer cette réunion ?') && send({ remove: true });
