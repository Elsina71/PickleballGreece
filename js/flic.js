// Pulsanti Flic per lo scoresheet: un pulsante per squadra (stesso file in Pickleball Tribe, Quattro Mori e Beach+ Arena).
//   1 tocco   = la squadra vince lo scambio (punto o cambio palla)
//   2 tocchi  = annulla l'ultima azione
//   pressione lunga = azzera la partita (si conferma con un'altra pressione lunga)
//
// Come arrivano le pressioni: i Flic sono abbinati all'app Flic di un telefono (il «ponte»); a ogni gesto l'app Flic
// chiama via internet un indirizzo che scrive nel database. Lo scoresheet ascolta quell'indirizzo e segna il punto.
// Niente collegamento come tastiera: il telefono resta libero.
//
// CANALI DEL CIRCOLO: il circolo ha un codice segreto e fisso (nel database, lo vedono solo admin e refertisti; creato una volta, non cambia).
// Ogni coppia di pulsanti si imposta una volta nell'app Flic con gli indirizzi di un canale (1–4);
// ogni scoresheet sceglie quale canale ascoltare. Così si possono aprire più scoresheet insieme, anche sullo stesso
// telefono o computer, ognuno con la sua coppia di pulsanti, e cambiare apparecchio senza toccare l'app Flic.
// Un canale ascoltato da un altro scoresheet aperto risulta «in uso» (avviso prima di sceglierlo).
// CANALE PRIVATO: il Canale 4 è del solo account del titolare (deciso nelle regole del database, non qui):
// chi entra con un altro account non lo vede e il database non gli permette di ascoltarlo.
//
// Ponte sul PC (Beach+ Arena, PC del tabellone LED): i Flic abbinati al PC con il programma Flic per Windows/Linux
// e ponte_flic.py (cartella flic-ponte) mandano ogni gesto su ws://localhost:8765 allo scoresheet aperto sullo stesso PC.
// Si ricollega da solo all'apertura se era collegato.
// Simulatore: due pulsanti sullo schermo per provare tutto senza i Flic veri.
(function () {
  const TAP_MS = 450;   // simulatore: un nuovo tocco entro 0,45 secondi fa parte della stessa serie
  const HOLD_MS = 1000; // simulatore: tenuto premuto almeno 1 secondo = pressione lunga
  const CANALI = 4;    // canali del circolo: una coppia di pulsanti per canale (si possono aumentare senza toccare i primi)
  const PRIVATO = 4;   // il canale privato del titolare
  const USO_MS = 45000;      // ogni quanto lo scoresheet ricorda che sta usando il canale
  const USO_VECCHIO = 120000; // oltre questo tempo senza segnali il canale si considera libero

  // ---------- conteggio dei tocchi del simulatore (giù/su -> click, double, hold) ----------
  function Detector(emit, clock, tap) {
    const tapMs = () => (typeof tap === 'function' ? tap() : tap) || TAP_MS;
    const C = clock || { set: (f, ms) => setTimeout(f, ms), clear: id => clearTimeout(id) };
    const st = {};
    const s = b => (st[b] = st[b] || { down: false, n: 0, t: null, h: null, held: false });
    const finish = (b, x) => { x.t = null; const n = x.n; x.n = 0; if (n) emit(b, n >= 3 ? 'triple' : n === 2 ? 'double' : 'click'); };
    return {
      down(b) {
        const x = s(b);
        if (x.down) return;
        x.down = true; x.n++; x.held = false;
        if (x.t != null) { C.clear(x.t); x.t = null; }
        x.h = C.set(() => { x.h = null; x.held = true; x.n = 0; emit(b, 'hold'); }, HOLD_MS);
      },
      up(b) {
        const x = s(b);
        if (!x.down) return;
        x.down = false;
        if (x.h != null) { C.clear(x.h); x.h = null; }
        if (x.held) { x.held = false; return; }
        x.t = C.set(() => finish(b, x), tapMs());
      },
      reset() { Object.values(st).forEach(x => { if (x.t != null) C.clear(x.t); if (x.h != null) C.clear(x.h); }); Object.keys(st).forEach(k => delete st[k]); }
    };
  }
  const canaleCode = (club, n) => `${club}-c${n}`;
  const GESTI = { click: 'c', double: 'd', hold: 'h' };

  if (typeof window === 'undefined' || typeof document === 'undefined') {
    if (typeof module !== 'undefined') module.exports = { Detector, TAP_MS, HOLD_MS, DOUBLE_MS: TAP_MS, CANALI, canaleCode };
    return;
  }

  // ---------- impostazioni ----------
  // su questo dispositivo: inversione dei pulsanti e simulatore; il canale invece vale per questa scheda del browser
  // (così due scoresheet aperti in due schede ascoltano due canali diversi); l'ultimo scelto fa da proposta.
  const LS = 'pcm-flic2', SS = 'pcm-flic-canale';
  let cfg = { swap: false, sim: false, ultimo: 0, ws: 'ws://localhost:8765', bridge: ['', ''], ponte: false };
  try {
    const nuovo = localStorage.getItem(LS);
    if (nuovo) cfg = Object.assign(cfg, JSON.parse(nuovo));
    else {
      // impostazioni della versione precedente (ponte sul PC e inversione): si conservano
      const vecchio = ['bv-flic', 'pbm-flic', 'pcm-flic'].map(k => localStorage.getItem(k)).find(Boolean);
      if (vecchio) { const o = JSON.parse(vecchio); ['ws', 'bridge', 'ponte', 'swap'].forEach(k => { if (o[k] != null) cfg[k] = o[k]; }); }
    }
  } catch (e) { /* ignora */ }
  if (!Array.isArray(cfg.bridge)) cfg.bridge = ['', ''];
  const save = () => { try { localStorage.setItem(LS, JSON.stringify(cfg)); } catch (e) { /* ignora */ } };
  let canale = 0;
  try { canale = Number(sessionStorage.getItem(SS)) || 0; } catch (e) { canale = 0; }
  if (!(canale >= 1 && canale <= CANALI)) canale = 0;
  const sid = Array.from(crypto.getRandomValues(new Uint8Array(8)), x => x.toString(16).padStart(2, '0')).join('');

  const cloud = () => window.Cloud || window.RefCloud || null;
  let handler = null, nome = '';
  const listeners = new Set();
  const changed = () => listeners.forEach(f => { try { f(); } catch (e) { /* ignora */ } });
  const teamOf = b => (cfg.swap ? 1 - b : b);
  function fire(b, g) { if (handler) handler(teamOf(b), g); }
  const det = Detector(fire, null, TAP_MS);

  // ---------- codice del circolo (dal database) ----------
  // stato: 'attesa' | 'ok' | 'manca' (non ancora creato) | 'vietato' (questo utente non può usare i Flic) | 'offline'
  let club = '', clubState = 'attesa', clubUnsub = null;
  function watchClub() {
    const C = cloud();
    if (clubUnsub || !C || !C.watchFlicClub) return;
    // la funzione del database può rispondere subito (senza accesso) e restituire null: allora si riproverà
    clubUnsub = C.watchFlicClub((code, why) => {
      const st = code ? 'ok' : (why || 'manca');
      // senza permesso (non ancora entrato, o utente senza ruolo): si riprova alla prossima apertura dello scoresheet
      if (!code && why === 'vietato' && clubUnsub) { const u = clubUnsub; clubUnsub = null; try { u(); } catch (e) { /* ignora */ } }
      if (st === clubState && (code || '') === club) return;   // niente di nuovo: non si ridisegna
      club = code || '';
      clubState = st;
      restart(); changed();
    }) || null;
  }

  // ---------- canale privato (solo l'account del titolare) ----------
  // si chiede al database se questo account può leggere flicClub/privato: sì = è il titolare
  let privOk = false, privFor = null;
  const mioUid = () => { const C = cloud(); return (C && C.myUid && C.myUid()) || ''; };
  const visibile = n => Number(n) !== PRIVATO || privOk;
  function watchPriv() {
    const C = cloud(), u = mioUid();
    if (!C || !C.flicPrivatoOk || privFor === u) return;
    privFor = u;
    const done = ok => {
      if (privFor !== u) return;
      const was = privOk;
      privOk = !!ok;
      // non è il titolare: questo scoresheet smette di ascoltare il canale privato
      if (!privOk && canale === PRIVATO) { if (listening) usoStop(); canale = 0; try { sessionStorage.setItem(SS, '0'); } catch (e) { /* ignora */ } restart(); }
      if (was !== privOk) changed();
    };
    if (!u) { done(false); return; }
    C.flicPrivatoOk().then(done, () => { privFor = null; });
  }

  // ---------- ascolto del canale ----------
  let netUnsub = null, listening = '', last = null;
  function restart() {
    const C = cloud();
    const want = handler && club && canale && C && C.watchFlic ? canaleCode(club, canale) : '';
    if (want === listening) return;   // già a posto (lo scoresheet chiama spesso: niente ridisegni inutili)
    if (netUnsub) { netUnsub(); netUnsub = null; }
    const was = listening;
    listening = want;
    // scoresheet chiuso (o senza canale): smette di segnalare il canale «in uso» e lo libera subito
    if (!want) { if (was && was !== 'x') usoStop(); else { clearInterval(usoTimer); usoTimer = null; } }
    if (want) {
      netUnsub = C.watchFlic(want, g => {
        const b = Number(g[0]), gest = { c: 'click', d: 'double', h: 'hold' }[g[1]];
        if ((b !== 0 && b !== 1) || !gest) return;
        last = { b, g: gest, at: Date.now() };
        fire(b, gest);
        changed();
      });
      usoPing();
    }
    changed();
  }

  // ---------- canali in uso (per l'avviso) ----------
  let uso = {}, usoKey = '{}', usoUnsub = null, usoTimer = null;
  function watchUso() {
    const C = cloud();
    if (usoUnsub || !C || !C.watchFlicUso) return;
    usoUnsub = C.watchFlicUso(map => {
      const k = JSON.stringify(map || {});
      if (k === usoKey) return;
      usoKey = k; uso = map || {}; changed();
    }) || null;
  }
  function usoPing() {
    const C = cloud();
    clearInterval(usoTimer);
    if (!listening || !C || !C.flicUsoPing) return;
    // a schermo spento (o app in secondo piano) non si scrive nulla: meno chiamate al database
    const n = canale, go = () => { if (!document.hidden) C.flicUsoPing(n, sid, nome).catch(() => {}); };
    go();
    usoTimer = setInterval(go, USO_MS);
  }
  function usoStop() {
    clearInterval(usoTimer); usoTimer = null;
    const C = cloud();
    if (C && C.flicUsoStop && canale) C.flicUsoStop(canale, sid).catch(() => {});
  }
  window.addEventListener('pagehide', () => { if (listening) usoStop(); });
  // si riaccende lo schermo: il segnale riparte subito
  document.addEventListener('visibilitychange', () => { if (!document.hidden && listening && usoTimer) usoPing(); });
  // l'elenco dei canali in uso si ascolta solo con lo scoresheet aperto
  function unwatchUso() { if (usoUnsub) { try { usoUnsub(); } catch (e) { /* ignora */ } usoUnsub = null; usoKey = '{}'; uso = {}; } }
  // canale n occupato da un altro scoresheet aperto (non questo)? -> { nome, at } oppure null
  function occupato(n) {
    const u = uso['c' + n];
    if (!u || u.sid === sid || Date.now() - (Number(u.at) || 0) > USO_VECCHIO) return null;
    return u;
  }

  // ---------- ponte sul PC (programma Flic + ponte_flic.py) ----------
  let ws = null, wsState = 'off', wsRetry = null, learning = null;   // learning = { team, cb }: abbina un pulsante dal ponte
  function connect() {
    disconnect(true);
    cfg.ponte = true; save();
    wsState = 'connessione';
    changed();
    try { ws = new WebSocket(cfg.ws); } catch (e) { wsState = 'errore'; changed(); return; }
    ws.onopen = () => { wsState = 'collegato'; changed(); };
    ws.onclose = () => {
      ws = null;
      if (cfg.ponte) { wsState = 'riconnessione'; wsRetry = setTimeout(connect, 3000); } else wsState = 'off';
      changed();
    };
    ws.onerror = () => { /* segue onclose */ };
    ws.onmessage = ev => {
      let m;
      try { m = JSON.parse(ev.data); } catch (e) { return; }
      if (!m || !m.bd) return;
      if (learning) {
        if (m.e === 'up') return;   // si abbina alla pressione
        const { team, cb } = learning;
        learning = null;
        cfg.bridge = cfg.bridge.map(x => (x === m.bd ? '' : x));
        cfg.bridge[team] = m.bd;
        save(); changed();
        if (cb) cb(m.bd);
        return;
      }
      const b = cfg.bridge.indexOf(m.bd);
      if (b < 0) return;
      if (m.e === 'down') det.down(b);
      else if (m.e === 'up') det.up(b);
      else if (['click', 'double', 'hold'].includes(m.g)) fire(b, m.g);
    };
  }
  function disconnect(keep) {
    clearTimeout(wsRetry);
    if (!keep) { cfg.ponte = false; save(); learning = null; }
    if (ws) { const w = ws; ws = null; w.onclose = null; try { w.close(); } catch (e) { /* ignora */ } }
    wsState = 'off';
    changed();
  }
  if (cfg.ponte) setTimeout(connect, 500);

  // ---------- simulatore sullo schermo ----------
  document.addEventListener('pointerdown', e => {
    const el = e.target.closest && e.target.closest('[data-flic-sim]');
    if (!el) return;
    e.preventDefault();
    try { el.setPointerCapture(e.pointerId); } catch (err) { /* ignora */ }
    el.classList.add('down');
    det.down(Number(el.dataset.flicSim));
  });
  const simUp = e => {
    const el = e.target.closest && e.target.closest('[data-flic-sim]');
    if (!el) return;
    el.classList.remove('down');
    det.up(Number(el.dataset.flicSim));
  };
  document.addEventListener('pointerup', simUp);
  document.addEventListener('pointercancel', simUp);
  document.addEventListener('contextmenu', e => { if (e.target.closest && e.target.closest('[data-flic-sim]')) e.preventDefault(); });

  window.addEventListener('cloud-ready', () => { if (handler) { watchClub(); watchPriv(); watchUso(); restart(); } });

  window.Flic = {
    Detector, TAP_MS, HOLD_MS, CANALI,
    get cfg() { return cfg; },
    // lo scoresheet indica chi riceve i gesti (null = nessuno: scoresheet chiuso). who = nome da mostrare agli altri
    setHandler(fn, who) {
      handler = fn; if (!fn) det.reset();
      if (who != null) nome = String(who).slice(0, 60);
      if (fn) { watchClub(); watchPriv(); watchUso(); } else unwatchUso();
      restart();
    },
    get canale() { return canale; },
    get proposta() { return cfg.ultimo && visibile(cfg.ultimo) ? cfg.ultimo : 0; },
    setCanale(n) {
      n = Number(n) || 0;
      if (!(n >= 1 && n <= CANALI) || !visibile(n)) n = 0;
      if (listening) usoStop();
      canale = n;
      try { sessionStorage.setItem(SS, String(n)); } catch (e) { /* ignora */ }
      if (n) { cfg.ultimo = n; save(); }
      listening = listening ? 'x' : '';   // forza il ricollegamento
      restart();
    },
    occupato,
    visibile,
    // canale privato: { n, mio } (mio = chi usa l'app è il titolare e lo vede)
    get privato() { return { n: PRIVATO, mio: privOk }; },
    get club() { return clubState; },
    get live() { return !!netUnsub; },
    get last() { return last; },
    // indirizzo da mettere nell'app Flic (Internet Request, POST, senza testo) per il canale n, pulsante b (0/1), gesto g
    link(n, b, g) {
      const C = cloud(), p = (C && C.projectId) || '';
      return `https://firestore.googleapis.com/v1/projects/${p}/databases/(default)/documents/flic/${canaleCode(club, n)}/${b}${GESTI[g]}`;
    },
    // solo admin, una volta sola: crea il codice del circolo. Poi resta fisso (il database non ne accetta la modifica),
    // così gli indirizzi dei canali impostati nell'app Flic non cambiano mai.
    newClubCode() {
      const C = cloud();
      const code = Array.from(crypto.getRandomValues(new Uint8Array(20)), x => 'abcdefghijkmnpqrstuvwxyz23456789'[x % 32]).join('');
      return C && C.setFlicClub ? C.setFlicClub(code) : Promise.reject(new Error('offline'));
    },
    // ponte sul PC
    get wsState() { return wsState; },
    get learning() { return learning; },
    connect(url) { if (url) { cfg.ws = url; save(); } connect(); },
    disconnect() { disconnect(false); },
    learnBridge(team, cb) { learning = { team, cb }; changed(); },
    cancelLearn() { learning = null; changed(); },
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    set(k, v) { cfg[k] = v; save(); changed(); }
  };
})();
