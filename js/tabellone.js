// Tabellone a tutto schermo dello scoresheet (stesso file in Pickleball Tribe, Quattro Mori e Beach+ Arena).
// Segue la chiamata: punti di chi serve · punti di chi riceve · numero del battitore (es. 5-3-2).
// Il terzo riquadro (giallo) è chi serve: numero, nome e lato. Sfondo scuro, numeri enormi, colori delle squadre.
// Sul telefono che segna i punti: i pulsanti Flic continuano a funzionare anche con il tabellone aperto.
//
// modello = {
//   teams: [squadra 1, squadra 2] -> { name, color (colore CSS), score, sets },
//   serve: { team: 0 | 1 | null (nessuno: game finito), num (numero del battitore o null), name (chi serve),
//            side (lato: si mostra solo l'iniziale, grande: D/S, R/L, Δ/Α), sideLabel (parola intera, per i lettori di schermo) },
//   setsMax (pallini dei game/set da vincere; 0 = niente; null = numero dei set vinti), info ('Game 1 · ai 11'),
//   labels: { serve: 'SERVE', recv: 'RICEVE', sets: 'SET' },
//   banner: { kind: 'warn' | 'ok' | 'info', text (o html già pronto e sicuro) } | null,
//   exit: { attr: 'data-action="ref-big"', label }, hint, label,
//   clock: tempo che resta nelle gare a tempo ('12:34'; lo scoresheet lo aggiorna ogni secondo nell'elemento [data-tempo-left]), clockLow
// }
(function () {
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const CSS = `
.show{position:fixed;inset:0;z-index:9999;display:flex;flex-direction:column;background:#06080b;color:#f4f6f8;
  height:100vh;height:100dvh;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);
  font-variant-numeric:tabular-nums;-webkit-user-select:none;user-select:none;overflow:hidden;-webkit-tap-highlight-color:transparent}
.show *{box-sizing:border-box;margin:0}
.show-top{position:relative;display:flex;align-items:center;justify-content:center;min-height:9vh;padding:.6vh 10vw;line-height:1.1}
.show-info{font-size:min(3.6vh,2.6vw);font-weight:700;color:#9aa6b2;letter-spacing:.04em;text-align:center}
.show-clock{margin-left:.8em;font-size:min(6vh,4vw);font-weight:900;color:#fff;font-variant-numeric:tabular-nums;white-space:nowrap}
.show-clock.low{color:#ff5a5a}
.show-exit{position:absolute;right:1.6vw;top:50%;transform:translateY(-50%);width:44px;height:44px;border-radius:50%;border:0;
  background:rgba(255,255,255,.1);color:#fff;font-size:21px;line-height:44px;text-align:center;cursor:pointer;padding:0}
.show-court{flex:1;min-height:0;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);grid-template-rows:minmax(0,1fr);gap:1.4vw;padding:0 1.6vw 1.6vw}
.show-court.has-srv{grid-template-columns:minmax(0,1fr) minmax(0,1fr) minmax(0,.78fr)}
.show-cell{position:relative;min-height:0;overflow:hidden;display:flex;flex-direction:column;align-items:center;
  border-radius:2.2vmin;background:#10151c;border-top:1.6vmin solid var(--c,#1e5bd8);padding:1.4vh 1.4vw 1.8vh}
.show-head{display:flex;flex-direction:column;align-items:center;justify-content:flex-start;min-height:min(34vh,22vw);max-width:100%}
.show-tag{font-size:min(2.6vh,1.6vw);font-weight:800;letter-spacing:.16em;color:#9aa6b2}
.show-cell.srv-team .show-tag{color:#ffd400}
.show-name{max-width:100%;display:flex;align-items:center;justify-content:center;gap:.35em;margin-top:.4vh;
  font-size:min(5vh,2.8vw);font-weight:800;line-height:1.1;text-align:center}
.show-name span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.show-sets{display:flex;gap:1.1vmin;margin-top:1vh;min-height:2.4vmin;align-items:center}
.show-dot{width:2.4vmin;height:2.4vmin;border-radius:50%;border:.4vmin solid rgba(255,255,255,.45)}
.show-dot.on{background:#fff;border-color:#fff}
.show-setnum{font-size:min(3.6vh,2.2vw);font-weight:800}
.show-num{flex:1;min-height:0;display:flex;align-items:center;justify-content:center;font-weight:900;line-height:.8;
  font-size:min(52vh,27vw);letter-spacing:-.05em;color:#fff}
.show-ball{display:inline-block;width:.7em;height:.7em;border-radius:50%;background:#ffd400;flex:none}
.show-cell.srv{background:#ffd400;color:#0b0d10;border-top-color:#ffd400}
.show-cell.srv .show-tag{color:#0b0d10}
.show-cell.srv .show-num{color:#0b0d10}
.show-cell.srv .show-name{font-size:min(5.4vh,2.6vw)}
.show-side{margin-top:1vh;display:flex;align-items:center;justify-content:center;width:1.25em;height:1.25em;font-size:min(16vh,9vw);font-weight:900;line-height:1;border-radius:.22em;background:#0b0d10;color:#ffd400}
.show-cell.srv .show-ball{background:#0b0d10}
.show-srv-txt{display:flex;flex-direction:column;align-items:center;gap:.4vh;max-width:100%}
.show-banner{position:absolute;left:50%;bottom:calc(env(safe-area-inset-bottom) + 3vh);transform:translateX(-50%);max-width:92vw;
  padding:1.4vh 3.4vw;border-radius:999px;font-size:min(5vh,3.6vw);font-weight:900;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;
  background:#ffd400;color:#111;box-shadow:0 1vh 4vh rgba(0,0,0,.6)}
.show-banner.ok{background:#22c55e;color:#04140a}.show-banner.info{background:#e5e7eb;color:#111}
.show-hint{text-align:center;font-size:12px;color:#9aa6b2;padding:0 4vw .6vh}
@media (orientation:portrait){
  .show-info{font-size:min(2.4vh,4.2vw)}
  .show-clock{font-size:min(4vh,7vw)}
  .show-court,.show-court.has-srv{grid-template-columns:minmax(0,1fr) minmax(0,1fr);grid-template-rows:minmax(0,1.25fr) minmax(0,1fr);gap:1.2vh 2.4vw;padding:0 2.4vw 1.6vh}
  .show-court:not(.has-srv){grid-template-rows:minmax(0,1fr)}
  .show-cell{padding:1.2vh 2vw 1.4vh}
  .show-head{min-height:0}
  /* in verticale: «SERVE · nome» in alto, sotto numero del battitore e lato affiancati, alla stessa altezza */
  .show-cell.srv{grid-column:1 / -1;display:grid;grid-template-columns:auto auto;grid-template-rows:auto auto minmax(0,1fr);
    grid-template-areas:"tag tag" "name name" "num side";justify-content:center;align-items:center;column-gap:6vw}
  .show-cell.srv .show-srv-txt{display:contents}
  .show-cell.srv .show-tag{grid-area:tag;justify-self:center}
  .show-cell.srv .show-name{grid-area:name;justify-self:center;margin-top:.2vh}
  .show-cell.srv .show-num{grid-area:num}
  .show-cell.srv .show-side{grid-area:side;margin:0}
  .show-tag{font-size:min(1.8vh,3.2vw)}
  .show-name{font-size:min(2.8vh,4.8vw)}
  .show-cell.srv .show-name{font-size:min(3.6vh,6vw)}
  .show-side{font-size:min(13vh,22vw)}
  .show-num{font-size:min(30vh,40vw)}
  .show-cell.srv .show-num{flex:none;font-size:min(22vh,36vw)}
  .show-setnum{font-size:min(2.4vh,4vw)}
  .show-banner{font-size:min(3.4vh,6vw)}
}`;
  function style() {
    if (document.getElementById('show-css')) return;
    const s = document.createElement('style');
    s.id = 'show-css'; s.textContent = CSS;
    document.head.appendChild(s);
  }

  function sets(t, M) {
    if (M.setsMax === 0) return '';
    if (M.setsMax) return `<div class="show-sets">${Array.from({ length: M.setsMax }, (_, k) => `<span class="show-dot ${k < (t.sets || 0) ? 'on' : ''}"></span>`).join('')}</div>`;
    return `<div class="show-sets"><span class="show-setnum">${esc((M.labels && M.labels.sets) || 'SET')} ${esc(t.sets || 0)}</span></div>`;
  }
  // riquadro di una squadra: etichetta (serve / riceve), nome, game vinti e punteggio
  function cell(t, M, role) {
    const L = M.labels || {};
    return `<section class="show-cell ${role === 'srv' ? 'srv-team' : ''}" style="--c:${esc(t.color || '#1e5bd8')}">
      <div class="show-head">${role ? `<span class="show-tag">${esc(role === 'srv' ? L.serve || 'SERVE' : L.recv || 'RICEVE')}</span>` : ''}
        <div class="show-name">${role === 'srv' ? '<span class="show-ball"></span>' : ''}<span>${esc(t.name)}</span></div>
        ${sets(t, M)}</div>
      <div class="show-num">${esc(t.score)}</div>
    </section>`;
  }
  // terzo riquadro, giallo: chi serve (numero del battitore, nome, lato)
  function server(S, M) {
    const L = M.labels || {};
    return `<section class="show-cell srv">
      <div class="show-head show-srv-txt"><span class="show-tag">${esc(L.serve || 'SERVE')}</span>
        <div class="show-name"><span>${esc(S.name || '')}</span></div>
        ${S.side ? `<span class="show-side" title="${esc(S.sideLabel || S.side)}" aria-label="${esc(S.sideLabel || S.side)}">${esc(String(S.side).trim().charAt(0).toUpperCase())}</span>` : ''}</div>
      <div class="show-num">${S.num ? esc(S.num) : '<span class="show-ball"></span>'}</div>
    </section>`;
  }

  function html(M) {
    style();
    const S = M.serve || {}, srv = S.team === 0 || S.team === 1;
    const cells = srv ? cell(M.teams[S.team], M, 'srv') + cell(M.teams[1 - S.team], M, 'rcv') + server(S, M) : M.teams.map(t => cell(t, M, '')).join('');
    return `<div class="show" role="region" aria-label="${esc(M.label || 'Tabellone')}">
      <header class="show-top">
        ${M.info ? `<span class="show-info">${esc(M.info)}</span>` : ''}
        ${M.clock ? `<span class="show-clock ${M.clockLow ? 'low' : ''}">⏱ <b data-tempo-left>${esc(M.clock)}</b></span>` : ''}
        <button type="button" class="show-exit" ${M.exit && M.exit.attr ? M.exit.attr : ''} aria-label="${esc((M.exit && M.exit.label) || 'Esci')}" title="${esc((M.exit && M.exit.label) || 'Esci')}">✕</button>
      </header>
      ${M.hint ? `<p class="show-hint">${esc(M.hint)}</p>` : ''}
      <div class="show-court ${srv ? 'has-srv' : ''}">${cells}</div>
      ${M.banner && (M.banner.text || M.banner.html) ? `<div class="show-banner ${esc(M.banner.kind || '')}">${M.banner.html || esc(M.banner.text)}</div>` : ''}
    </div>`;
  }

  // ---------- schermo intero (anche iPad, con il prefisso webkit) ----------
  const fsEl = () => document.fullscreenElement || document.webkitFullscreenElement || null;
  function full(on) {
    const el = document.documentElement;
    try {
      if (on && !fsEl()) {
        const req = el.requestFullscreen || el.webkitRequestFullscreen;
        if (req) { const p = req.call(el); if (p && p.catch) p.catch(() => {}); }
      } else if (!on && fsEl()) {
        const ex = document.exitFullscreen || document.webkitExitFullscreen;
        if (ex) { const p = ex.call(document); if (p && p.catch) p.catch(() => {}); }
      }
    } catch (e) { /* schermo intero non disponibile */ }
  }
  // l'utente esce dallo schermo intero (gesto o tasto): lo scoresheet chiude il tabellone
  function onExit(fn) {
    const h = () => { if (!fsEl()) fn(); };
    document.addEventListener('fullscreenchange', h);
    document.addEventListener('webkitfullscreenchange', h);
  }
  // iPhone dal browser: lo schermo intero vero si ha solo aprendo l'app dalla schermata Home
  function needsHome() {
    const el = document.documentElement;
    const standalone = window.navigator.standalone === true || (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
    return !standalone && !el.requestFullscreen && !el.webkitRequestFullscreen;
  }

  window.Tabellone = { html, full, onExit, needsHome };
})();
