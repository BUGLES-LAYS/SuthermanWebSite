// Envoi d'un ou plusieurs fichiers, puis rafraîchissement de la conversation.
function attach(input, url, after, fail) {
  input.onchange = async () => {
    input.disabled = true;
    try {
      for (const file of input.files) {
        const r = await fetch(url(file), { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: file });
        if (!r.ok) throw new Error((await r.json()).error);
      }
      await after();
    } catch (e) { fail(e); } finally { input.value = ''; input.disabled = false; }
  };
}
