// Personne connectée sans personnage choisi : direction le sélecteur.
fetch('/api/travail/me').then(r => r.ok ? r.json() : null).then(m => { if (m && !m.character && !location.hash) location.replace('selection.html'); }).catch(() => {});
// Apparition douce des sections au défilement.
if ('IntersectionObserver' in window) {
  const io = new IntersectionObserver(list => list.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: 0.08 });
  document.querySelectorAll('.band').forEach(s => { s.classList.add('reveal'); io.observe(s); });
}
// Expertises saisies par la direction ; sans saisie, la liste de la page reste affichée.
fetch('/api/site/content').then(r => r.ok ? r.json() : {}).then(c => {
  const lines = (c.expertises || '').split('\n').map(l => l.trim()).filter(Boolean), list = document.querySelector('#expertises .index');
  if (!lines.length || !list) return;
  list.replaceChildren(...lines.map(line => {
    const [title, ...rest] = line.split('|'), li = document.createElement('li');
    li.append(Object.assign(document.createElement('h3'), { textContent: title.trim() }), Object.assign(document.createElement('p'), { textContent: rest.join('|').trim() }));
    return li;
  }));
}).catch(() => {});
