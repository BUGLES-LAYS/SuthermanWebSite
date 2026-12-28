const $ = s => document.querySelector(s);
const el = (tag, text) => Object.assign(document.createElement(tag), { textContent: text ?? '' });
if ($('#team')) fetch('/api/site/team').then(r => { if (!r.ok) throw 0; return r.json(); }).then(list => {
  if (!list.length) $('#msg').textContent = 'La présentation de l’équipe sera bientôt disponible.';
  $('#team').replaceChildren(...list.map(m => {
    const a = el('article'), img = el('img'); a.className = 'member';
    img.src = m.photo || 'icons/users.svg'; img.alt = m.photo ? `Portrait de ${m.name}` : ''; if (!m.photo) img.className = 'vide';
    a.append(img, el('h3', m.name), el('strong', m.role), el('p', m.specialties), el('p', m.bio)); return a;
  }));
}).catch(() => { $('#msg').textContent = 'Impossible de charger l’équipe.'; });
if ($('#contact')) $('#contact').onsubmit = async e => {
  e.preventDefault(); const f = e.target, button = f.querySelector('button'); button.disabled = true;
  try {
    const r = await fetch('/api/site/contact', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.fromEntries(new FormData(f))) });
    if (!r.ok) throw new Error((await r.json()).error);
    f.reset(); $('#msg').textContent = 'Votre demande est enregistrée.';
  } catch (x) { $('#msg').textContent = x.message; } finally { button.disabled = false; }
};
if (document.querySelector('[data-content]')) fetch('/api/site/content').then(r => r.ok ? r.json() : {}).then(c => {
  for (const n of document.querySelectorAll('[data-content]')) {
    const value = c[n.dataset.content];
    if (!value) continue;
    n.textContent = value; n.closest('p').hidden = false; n.closest('section').hidden = false;
  }
}).catch(() => {});
