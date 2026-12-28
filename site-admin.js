const $ = s => document.querySelector(s), A = '/api/site';
async function api(url, method = 'GET', body) {
  const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
  if (r.status === 401) location.href = '/';
  const d = await r.json(); if (!r.ok) throw new Error(d.error); return d;
}
const fail = e => { $('#msg').textContent = e.message; };
const row = (text, label, action) => {
  const li = document.createElement('li'), s = document.createElement('span'), b = document.createElement('button');
  s.textContent = text; b.textContent = label; b.onclick = () => action().then(load).catch(fail); li.append(s, b); return li;
};
async function load() {
  const d = await api(A + '/admin');
  $('#requests').replaceChildren(...d.requests.map(q => row(`${q.name} (${q.contact})${q.wants_meeting ? ', demande un rendez-vous' : ''} : ${q.message}`, 'Traité', () => api(`${A}/contact/${q.id}/traite`, 'POST'))));
  $('#team').replaceChildren(...d.team.map(m => row(`${m.name}, ${m.role}`, 'Retirer', async () => confirm('Retirer cette personne du site ?') && api(`${A}/team/${m.id}`, 'DELETE'))));
  $('#msg').textContent = d.requests.length ? '' : 'Aucune demande en attente.';
}
// Recadrage 4:5 et réduction dans le navigateur avant envoi.
async function portrait(file) {
  const img = await createImageBitmap(file), c = Object.assign(document.createElement('canvas'), { width: 400, height: 500 });
  const k = Math.max(400 / img.width, 500 / img.height);
  c.getContext('2d').drawImage(img, (400 - img.width * k) / 2, (500 - img.height * k) / 2, img.width * k, img.height * k);
  return c.toDataURL('image/jpeg', 0.8);
}
$('#add').onsubmit = async e => {
  e.preventDefault(); const f = e.target;
  try {
    const { file, ...data } = Object.fromEntries(new FormData(f));
    if (file.size) data.photo = await portrait(file);
    await api(A + '/team', 'POST', data); f.reset(); await load();
  } catch (x) { fail(x); }
};
$('#content').onsubmit = e => { e.preventDefault(); api(A + '/content', 'POST', Object.fromEntries(new FormData(e.target))).then(() => { $('#msg').textContent = 'Enregistré.'; }).catch(fail); };
api(A + '/content').then(c => { for (const [k, v] of Object.entries(c)) if ($('#content').elements[k]) $('#content').elements[k].value = v;   // Première fois : on préremplit avec la liste actuellement affichée sur l'accueil.
  if (!c.expertises) return fetch('/').then(r => r.text()).then(html => {
    const items = new DOMParser().parseFromString(html, 'text/html').querySelectorAll('#expertises .index li');
    $('#content').elements.expertises.value = [...items].map(li => `${li.querySelector('h3')?.textContent.trim()} | ${li.querySelector('p')?.textContent.trim() ?? ''}`).join('\n');
  });
}).catch(fail);
load().catch(fail);
