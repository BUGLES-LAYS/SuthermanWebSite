document.querySelector('#out').onclick = async () => { await fetch('/auth/logout', { method: 'POST' }); location.href = '/'; };
// Menu rangé par catégories ; le serveur vérifie toujours les droits.
{
  const nav = document.querySelector('aside nav'), here = location.pathname.split('/').pop();
  const groups = [
    ['Mon espace', [['tableau', 'Tableau de bord'], ['espace', 'Mes personnages'], ['notifications', 'Notifications']]],
    ['Mes affaires', [['espaces', 'Espaces clients'], ['tarifs', 'Tarifs'], ['dossiers', 'Dossiers', 'client'], ['cabinet', 'Rendez-vous et messages'], ['finances', 'Comptabilité', 'staff'], ['confidentiel', 'Correspondance confidentielle', 'client']]],
    ['Travail du cabinet', [['agenda', 'Agenda', 'staff'], ['taches', 'Tâches', 'staff'], ['messagerie', 'Messagerie interne', 'staff'], ['supervision', 'Annonces et supervision', 'staff']]],
    ['Administration', [['direction', 'Direction', 'direction'], ['site-admin', 'Site public', 'site']]]];
  nav.replaceChildren(...groups.map(([title, links]) => {
    const box = document.createElement('div'); box.append(Object.assign(document.createElement('h2'), { textContent: title }));
    for (const [page, label, need] of links) {
      const a = Object.assign(document.createElement('a'), { href: `${page}.html`, textContent: label });
      if (need) { a.dataset.need = need; a.hidden = true; }
      if (here === `${page}.html`) a.setAttribute('aria-current', 'page');
      box.append(a);
    }
    box.hidden = links.every(l => l[2]); return box;
  }));
  fetch('/api/travail/me').then(r => r.ok ? r.json() : null).then(m => {
    if (!m) return;
    if (!m.character) return location.replace('selection.html');
    for (const a of nav.querySelectorAll('[data-need]')) if (m[a.dataset.need]) { a.hidden = false; a.parentElement.hidden = false; }
    nav.before(Object.assign(document.createElement('a'), { href: 'selection.html', className: 'who', textContent: m.character ? `${m.character} · changer` : 'Choisir un personnage' }));
  }).catch(() => {});
  fetch('/api/notifications').then(r => r.ok ? r.json() : null).then(d => { if (d?.unread) nav.querySelector('a[href="notifications.html"]').textContent = `Notifications (${d.unread})`; }).catch(() => {});
}
document.head.append(Object.assign(document.createElement('script'), { src: 'recherche.js' }));
// Sur téléphone, le menu se replie derrière un bouton.
{
  const aside = document.querySelector('aside');
  const b = Object.assign(document.createElement('button'), { type: 'button', className: 'burger', textContent: 'Menu' });
  b.setAttribute('aria-expanded', 'false');
  b.onclick = () => b.setAttribute('aria-expanded', String(aside.classList.toggle('open')));
  aside.querySelector('.brand').after(b);
}
document.querySelector('.content')?.insertAdjacentHTML('beforeend', `<p class="mini">© ${new Date().getFullYear()} Sutherman Lawyer · <a href="mentions-legales.html">Mentions légales</a> · <a href="confidentialite.html">Confidentialité</a></p>`);
