// Champ de recherche au-dessus de chaque liste : filtre les lignes affichées (nom, référence, statut…).
{
  const plain = s => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  for (const list of document.querySelectorAll('main ul[id]')) {
    if (list.id === 'summary') continue;
    const input = Object.assign(document.createElement('input'), { type: 'search', placeholder: 'Rechercher…', className: 'search', hidden: true });
    input.setAttribute('aria-label', 'Rechercher dans la liste');
    const none = Object.assign(document.createElement('p'), { textContent: 'Aucun résultat.', hidden: true });
    list.before(input); list.after(none);
    const apply = () => {
      const q = plain(input.value.trim()), rows = [...list.children];
      for (const row of rows) row.hidden = !plain(row.textContent).includes(q);
      input.hidden = rows.length < 2 && !q;
      none.hidden = !q || rows.some(row => !row.hidden);
    };
    input.oninput = apply;
    new MutationObserver(apply).observe(list, { childList: true });
    apply();
  }
}
// Filtre par statut ou priorité, proposé seulement avec les valeurs présentes dans la liste.
{
  const words = ['En cours d’examen', "En cours d'examen", 'En attente de documents', 'En traitement', 'Audience programmée', 'Nouveau', 'Terminé', 'Archivé', 'Brouillon', 'En attente', 'En retard', 'Payée', 'Annulée', 'Demandé', 'Confirmé', 'Refusé', 'Annulé', 'urgente', 'haute'];
  for (const list of document.querySelectorAll('main ul#list, main ul#cases')) {
    const select = Object.assign(document.createElement('select'), { className: 'search', hidden: true });
    select.setAttribute('aria-label', 'Filtrer par statut');
    list.before(select);
    const apply = () => { for (const row of list.children) row.classList.toggle('filtre', !!select.value && !row.textContent.includes(select.value)); };
    const fill = () => {
      const found = words.filter(w => [...list.children].some(r => r.textContent.includes(w))), kept = select.value;
      select.replaceChildren(new Option('Tous les statuts', ''), ...found.map(w => new Option(w, w)));
      select.value = found.includes(kept) ? kept : ''; select.hidden = found.length < 2; apply();
    };
    select.onchange = apply;
    new MutationObserver(fill).observe(list, { childList: true });
    fill();
  }
}
