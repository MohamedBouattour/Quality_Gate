import http from "node:http";

export const FORM_HTML = `<!doctype html><html lang="fr"><head><title>Inscription</title></head><body>
<h1>Inscription</h1>
<form id="f" novalidate>
  <label for="email">Adresse e-mail</label><input id="email" name="email" type="email" required>
  <div id="email-err" role="alert" hidden>Adresse e-mail invalide</div>
  <label for="pwd">Mot de passe</label><input id="pwd" name="pwd" type="password" required>
  <div id="pwd-err" role="alert" hidden>8 caractères minimum</div>
  <button type="submit">Créer le compte</button>
</form>
<div id="ok" role="status" hidden>Compte créé</div>
<label for="ctr">Centre</label><input id="ctr" type="text" role="combobox" aria-autocomplete="list" aria-expanded="false" placeholder="Code ou nom du centre">
<ul id="lb" role="listbox" hidden></ul><div id="picked"></div>
<script>
f.addEventListener('submit',e=>{e.preventDefault();
 const okE=/^\\S+@\\S+\\.\\S+$/.test(email.value), okP=pwd.value.length>=8;
 document.getElementById('email-err').hidden=okE; document.getElementById('pwd-err').hidden=okP;
 document.getElementById('ok').hidden=!(okE&&okP);});
const CENTRES=['CL0105 — Centre Béja','CL0320 — Centre test Nabeul','CL0400 — Centre Sfax'];
function showList(q){lb.innerHTML='';const n=CENTRES.filter(c=>c.toLowerCase().includes((q||'').toLowerCase()));
 n.forEach(c=>{const li=document.createElement('li');li.setAttribute('role','option');li.textContent=c;li.onclick=()=>{ctr.value=c;lb.hidden=true;picked.textContent='Choisi: '+c;};lb.appendChild(li);});lb.hidden=n.length===0;}
ctr.addEventListener('focus',()=>showList(ctr.value));ctr.addEventListener('input',()=>showList(ctr.value));
document.addEventListener('keydown',e=>{if(e.key==='Escape')lb.hidden=true;});
</script></body></html>`;

export function startFixture(port = 0): Promise<{ url: string; close: () => Promise<void> }> {
  const server = http.createServer((_req, res) => {
    res.setHeader("content-type", "text/html; charset=utf-8");
    res.end(FORM_HTML);
  });
  return new Promise((resolve) =>
    server.listen(port, "127.0.0.1", () => {
      const port = (server.address() as { port: number }).port;
      resolve({ url: `http://127.0.0.1:${port}/`, close: () => new Promise((r) => server.close(() => r())) });
    })
  );
}
