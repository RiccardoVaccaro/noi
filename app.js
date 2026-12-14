'use strict';
/* 🩷 — app di coppia di Riccardo e Federica. Versione 2. */
var VERSIONE = '3.2';
var CHIAVE = 'noi_';                       // prefisso: sullo stesso dominio c'è anche FVI
var $ = function (s) { return document.querySelector(s); };
var stato = {dati: null, vista: 'home', sotto: '', mese: null, giornoSel: null, lista: '', filtroDesideri: '', fotoNuove: []};

/* ================= memoria locale ================= */
function leggi(k) { try { return localStorage.getItem(CHIAVE + k) || ''; } catch (e) { return ''; } }
function scrivi(k, v) { try { if (v) localStorage.setItem(CHIAVE + k, v); else localStorage.removeItem(CHIAVE + k); } catch (e) {} }
try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) {}

/* ================= chiamate al server ================= */
function api(azione, dati) {
  var corpo = Object.assign({azione: azione, token: leggi('token')}, dati || {});
  return fetch(NOI.API, {method: 'POST', body: JSON.stringify(corpo), headers: {'Content-Type': 'text/plain;charset=utf-8'}})
    .then(function (r) { return r.json(); })
    .then(function (r) {
      if (!r.ok && r.errore === 'accesso') { esci(true); throw new Error(r.messaggio); }
      if (!r.ok) throw new Error(r.messaggio || r.errore || 'Errore');
      if (r.dati) aggiornaDati(r.dati);
      return r;
    });
}
function aggiornaDati(d) { stato.dati = d; scrivi('dati', JSON.stringify(d)); disegna(); }
function ricarica(fresco) { if (leggi('token')) return api('stato', fresco ? {fresco: true} : null).catch(function (e) { if (navigator.onLine) avviso(e.message); }); }
function lista(k) { return (stato.dati && stato.dati[k]) || []; }
/** Salvataggio generico: si vede subito, poi arriva la conferma dal server. */
function salvaRecord(tabella, chiaveDati, rec, msg) {
  // Unisce ai dati che c'erano già, così un aggiornamento parziale (es. solo "fatto") non svuota gli altri campi.
  var tmp = Object.assign({}, rec.id ? lista(chiaveDati).filter(function (x) { return x.id === rec.id; })[0] : null, rec);
  if (!tmp.id) { tmp.id = 'tmp' + Date.now(); tmp.creatoDa = leggi('chi'); tmp.chi = tmp.chi || leggi('chi'); }
  stato.dati[chiaveDati] = lista(chiaveDati).filter(function (x) { return x.id !== tmp.id; }).concat([tmp]);
  disegna();
  return api('salva', {tabella: tabella, record: rec}).then(function (r) { if (msg) avviso(msg); return r; })
    .catch(function (e) { avviso(e.message); ricarica(); });
}
function eliminaRecord(tabella, chiaveDati, id) {
  stato.dati[chiaveDati] = lista(chiaveDati).filter(function (x) { return x.id !== id; });
  disegna();
  return api('elimina', {tabella: tabella, id: id}).catch(function (e) { avviso(e.message); ricarica(); });
}

/* ================= avvisi ================= */
var tAvviso;
function avviso(t) {
  var a = $('.avviso'); if (a) a.remove();
  a = document.createElement('div'); a.className = 'avviso'; a.textContent = t; document.body.appendChild(a);
  clearTimeout(tAvviso); tAvviso = setTimeout(function () { a.remove(); }, 2600);
}

/* ================= accesso ================= */
function mostra(id) {
  ['avvio', 'accesso', 'blocco'].forEach(function (x) { $('#' + x).classList.toggle('nascosto', x !== id); });
  var dentro = !id;
  $('#app').classList.toggle('nascosto', !dentro);
  $('#tab').classList.toggle('nascosto', !dentro);
}
$('#mandaCodice').onclick = function () {
  var m = $('#mail').value.trim();
  if (!/^\S+@\S+\.\S+$/.test(m)) { $('#erroreAccesso').textContent = 'Scrivi una mail valida.'; return; }
  var b = this; b.disabled = true; b.innerHTML = '<span class="carica"></span>';
  api('richiediCodice', {email: m}).then(function () {
    scrivi('mail', m);
    $('#passoMail').classList.add('nascosto'); $('#passoCodice').classList.remove('nascosto'); $('#passoCodice').style.display = 'flex';
    $('#erroreAccesso').textContent = ''; $('#codice').focus();
  }).catch(function (e) { $('#erroreAccesso').textContent = e.message; })
    .finally(function () { b.disabled = false; b.textContent = 'Mandami il codice'; });
};
$('#codice').oninput = function () { if (this.value.replace(/\D/g, '').length === 6) $('#verifica').click(); };
$('#verifica').onclick = function () {
  var b = this; b.disabled = true; b.innerHTML = '<span class="carica"></span>';
  api('verificaCodice', {email: leggi('mail'), codice: $('#codice').value.replace(/\D/g, ''), dispositivo: dispositivo()})
    .then(function (r) {
      scrivi('token', r.token); scrivi('chi', r.chi);
      $('#codice').value = '';
      entra(true);
    }).catch(function (e) { $('#erroreAccesso').textContent = e.message; })
    .finally(function () { b.disabled = false; b.textContent = 'Entra'; });
};
$('#indietro').onclick = function () {
  $('#passoCodice').classList.add('nascosto'); $('#passoCodice').style.display = ''; $('#passoMail').classList.remove('nascosto');
};
function dispositivo() { return (navigator.userAgent.match(/\(([^)]+)\)/) || ['', ''])[1].slice(0, 100); }

function esci(scaduto) {
  if (!scaduto) api('esci').catch(function () {});
  ['token', 'chi', 'dati', 'faceid', 'fcm'].forEach(function (k) { scrivi(k, ''); });
  stato.dati = null;
  $('#mail').value = leggi('mail');
  $('#passoCodice').classList.add('nascosto'); $('#passoMail').classList.remove('nascosto');
  mostra('accesso');
  if (scaduto) $('#erroreAccesso').textContent = 'Accesso scaduto, entra di nuovo.';
}

/* ================= Face ID (passkey del telefono) ================= */
function b64(buf) { return btoa(String.fromCharCode.apply(null, new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
function daB64(s) { s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; return Uint8Array.from(atob(s), function (c) { return c.charCodeAt(0); }); }
function casuale(n) { var a = new Uint8Array(n); crypto.getRandomValues(a); return a; }
function faceIdPossibile() {
  if (!window.PublicKeyCredential || !PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable) return Promise.resolve(false);
  return PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable().catch(function () { return false; });
}
function attivaFaceId() {
  var nome = nomeMio();
  return navigator.credentials.create({publicKey: {
    challenge: casuale(32),
    rp: {name: '🩷', id: location.hostname},
    user: {id: casuale(16), name: nome + ' · 🩷', displayName: nome},
    pubKeyCredParams: [{type: 'public-key', alg: -7}, {type: 'public-key', alg: -257}],
    authenticatorSelection: {authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged'},
    timeout: 60000, attestation: 'none'
  }}).then(function (c) { scrivi('faceid', b64(c.rawId)); avviso('Face ID attivato 🩷'); disegna(); });
}
function sbloccaFaceId() {
  return navigator.credentials.get({publicKey: {
    challenge: casuale(32), rpId: location.hostname, userVerification: 'required', timeout: 60000,
    allowCredentials: [{type: 'public-key', id: daB64(leggi('faceid')), transports: ['internal', 'hybrid']}]
  }});
}
var sbloccata = false, nascostaDa = 0;
function chiediSblocco() {
  $('#bloccoCiao').textContent = 'Ciao ' + nomeMio() + ' 🩷';
  $('#erroreBlocco').textContent = '';
  mostra('blocco');
  sbloccaFaceId().then(function () { sbloccata = true; mostra(null); ricarica(); }).catch(function () {});
}
$('#sblocca').onclick = function () {
  sbloccaFaceId().then(function () { sbloccata = true; mostra(null); ricarica(); })
    .catch(function () { $('#erroreBlocco').textContent = 'Non riuscito, riprova.'; });
};
document.addEventListener('visibilitychange', function () {
  if (document.hidden) { nascostaDa = Date.now(); return; }
  if (!leggi('token')) return;
  // Dopo più di 5 minuti in background si richiude.
  if (leggi('faceid') && nascostaDa && Date.now() - nascostaDa > 5 * 60000) { sbloccata = false; chiediSblocco(); return; }
  ricarica();
});

/* ================= avvio ================= */
function entra(primaVolta) {
  try { stato.dati = JSON.parse(leggi('dati') || 'null'); } catch (e) { stato.dati = null; }
  mostra(null);
  if (stato.dati) disegna();
  var r = ricarica();
  if (primaVolta) {
    $('#app').innerHTML = '<div class="pieno" style="position:static;min-height:70vh"><div class="carica" style="width:30px;height:30px;color:var(--rosa)"></div></div>';
    r && r.then(function () { faceIdPossibile().then(function (ok) { if (ok) propostaFaceId(); }); });
  }
  avviaPush();
}
function propostaFaceId() {
  apriFoglio('<h3>Proteggi l\'app con Face ID?</h3><p class="tenue">Così si apre solo col tuo volto e non dovrai più inserire codici.</p>' +
    '<button class="bottone" id="fSi" style="max-width:none">Attiva Face ID</button><button class="bottone secondario" id="fNo" style="max-width:none">Più tardi</button>');
  $('#fSi').onclick = function () { chiudiFoglio(); attivaFaceId().catch(function () { avviso('Face ID non attivato'); }); };
  $('#fNo').onclick = chiudiFoglio;
}

/* ================= notifiche push ================= */
var messaging = null, swReg = null;
var swPronto = 'serviceWorker' in navigator
  ? navigator.serviceWorker.register('sw.js').then(function (r) { swReg = r; r.update().catch(function () {}); return navigator.serviceWorker.ready; })
  : Promise.reject(new Error('no sw'));
swPronto.catch(function () {});
// Il service worker mostra sempre la notifica; se l'app è aperta aggiorno anche i dati.
if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', function (e) {
  if (e.data && e.data.tipo === 'notifica') { ricarica(); if (/🩷|💌|💬/.test((e.data.titolo || '') + (e.data.testo || ''))) cuori(); }
});
function pushSupportate() {
  try { return !!(NOI.FIREBASE && 'Notification' in window && 'PushManager' in window && firebase.messaging.isSupported()); } catch (e) { return false; }
}
function statoPush() {
  if (!pushSupportate()) return 'non-supportate';
  return Notification.permission === 'granted' ? 'attive' : Notification.permission === 'denied' ? 'negate' : 'da-attivare';
}
function avviaPush() {
  if (!pushSupportate()) return;
  if (!messaging) {
    firebase.initializeApp(NOI.FIREBASE);
    messaging = firebase.messaging();

  }
  if (statoPush() === 'attive') prendiTokenPush();
}
var erroreFcm = '';
function attivaPush() {
  return Notification.requestPermission().then(function (p) {
    if (p === 'granted') { avviaPush(); return prendiTokenPush().then(function () { avviso('Notifiche attive 🩷'); }); }
    avviso('Notifiche non consentite'); disegna();
  });
}
function prendiTokenPush(rifatto) {
  return swPronto.then(function () { return messaging.getToken({vapidKey: NOI.VAPID, serviceWorkerRegistration: swReg}); })
    .then(function (t) {
      if (!t) throw new Error('nessun token');
      erroreFcm = '';
      // Lo manda a ogni apertura: se il server l'avesse perso, si ripristina da solo.
      return api('registraFcm', {fcm: t, dispositivo: dispositivo()}).then(function (r) {
        if (!r.fcmNonValido) { scrivi('fcm', t); return; }
        // Google dice che il collegamento è scaduto: lo butto e ne creo uno nuovo (una volta sola).
        if (rifatto) throw new Error('collegamento rifiutato da Google');
        return messaging.deleteToken().catch(function () {})
          .then(function () { return swReg && swReg.pushManager.getSubscription(); })
          .then(function (sub) { return sub && sub.unsubscribe(); })
          .catch(function () {})
          .then(function () { return prendiTokenPush(true); });
      });
    }).catch(function (e) {
      console.warn(e);
      erroreFcm = String(e && (e.code || e.message) || e).slice(0, 90);
      scrivi('fcm', '');
      // Lascia traccia nel foglio per capire cosa non va.
      api('registraFcm', {errore: erroreFcm, dispositivo: dispositivo()}).catch(function () {});
    }).finally(disegna);
}

/* ================= utilità ================= */
var MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
var GS = ['lun', 'mar', 'mer', 'gio', 'ven', 'sab', 'dom'];
function d(s) { var p = String(s).split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
function ymd(x) { return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'); }
function oggiYmd() { return ymd(new Date()); }
function giorniTra(a, b) { return Math.round((d(ymd(b)) - d(ymd(a))) / 864e5); }
function dataBella(s, conAnno) {
  if (!s) return '';
  var x = d(s), g = ['domenica', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato'][x.getDay()];
  return g + ' ' + x.getDate() + ' ' + MESI[x.getMonth()] + (conAnno ? ' ' + x.getFullYear() : '');
}
function dataCorta(s) { if (!s) return ''; var x = d(s); return x.getDate() + ' ' + MESI[x.getMonth()].slice(0, 3) + ' ' + x.getFullYear(); }
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]; }); }
function nomeMio() { var c = leggi('chi'); return c === 'F' ? 'Federica' : c === 'R' ? 'Riccardo' : ''; }
function nome(chi) { return chi === 'R' ? 'Riccardo' : chi === 'F' ? 'Federica' : 'Entrambi'; }
function altro() { return leggi('chi') === 'R' ? 'F' : 'R'; }
function euro(n) { return Number(n || 0).toLocaleString('it-IT', {minimumFractionDigits: 2, maximumFractionDigits: 2}) + ' €'; }
function plur(n, s, p) { return n + ' ' + (n === 1 ? s : p); }

/** Anni, mesi e giorni da una data (come si conterebbero a mano). */
function durata(da, a) {
  var y = a.getFullYear() - da.getFullYear(), m = a.getMonth() - da.getMonth(), g = a.getDate() - da.getDate();
  if (g < 0) { m--; g += new Date(a.getFullYear(), a.getMonth(), 0).getDate(); }
  if (m < 0) { y--; m += 12; }
  return {anni: y, mesi: m, giorni: g};
}
function prossimoMesiversario(inizio) {
  var oggi = d(oggiYmd()), x = new Date(oggi.getFullYear(), oggi.getMonth(), inizio.getDate());
  if (x < oggi) x = new Date(oggi.getFullYear(), oggi.getMonth() + 1, inizio.getDate());
  var mesi = (x.getFullYear() - inizio.getFullYear()) * 12 + x.getMonth() - inizio.getMonth();
  return {data: x, mesi: mesi};
}
/** Prossima ricorrenza di una data (annuale o no): {data, giorni} oppure null se passata. */
function prossimaData(rec) {
  if (!rec.data) return null;
  var oggi = d(oggiYmd()), x = d(rec.data);
  if (rec.annuale) {
    x = new Date(oggi.getFullYear(), x.getMonth(), x.getDate());
    if (x < oggi) x = new Date(oggi.getFullYear() + 1, x.getMonth(), x.getDate());
  }
  var g = Math.round((x - oggi) / 864e5);
  return g < 0 ? null : {data: x, giorni: g};
}
function traGiorni(g) { return g === 0 ? 'oggi' : g === 1 ? 'domani' : 'tra ' + g + ' giorni'; }

/* ================= foto ================= */
var memFoto = {};
function prendiFoto(id) {
  if (memFoto[id]) return Promise.resolve(memFoto[id]);
  var chiave = new Request(location.origin + '/noi/__foto/' + id);
  var cache = window.caches ? caches.open('noi-foto') : Promise.reject();
  return cache.then(function (c) { return c.match(chiave).then(function (r) { return r ? r.text() : null; }); }).catch(function () { return null; })
    .then(function (t) {
      if (t) return t;
      return api('foto', {id: id}).then(function (r) {
        if (window.caches) caches.open('noi-foto').then(function (c) { c.put(chiave, new Response(r.foto)); }).catch(function () {});
        return r.foto;
      });
    }).then(function (u) { memFoto[id] = u; return u; });
}
function caricaImmagini() {
  document.querySelectorAll('img[data-foto]').forEach(function (img) {
    if (img.dataset.caricata) return;
    img.dataset.caricata = '1';
    prendiFoto(img.dataset.foto).then(function (u) { img.src = u; }).catch(function () { img.alt = 'foto non disponibile'; });
  });
}
/** Riduce la foto (lato lungo 1600 px, JPEG) prima di caricarla. */
function riduciFoto(file) {
  return new Promise(function (ok, ko) {
    var url = URL.createObjectURL(file), img = new Image();
    img.onload = function () {
      var s = Math.min(1, 1600 / Math.max(img.width, img.height)), c = document.createElement('canvas');
      c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url); ok(c.toDataURL('image/jpeg', 0.8));
    };
    img.onerror = function () { URL.revokeObjectURL(url); ko(new Error('Foto non leggibile')); };
    img.src = url;
  });
}
function apriFotoGrande(src) {
  var v = document.createElement('div'); v.className = 'vista-foto'; v.innerHTML = '<img src="' + src + '">';
  v.onclick = function () { v.remove(); }; document.body.appendChild(v);
}

/* ================= disegno ================= */
function disegna() {
  if (!stato.dati || $('#app').classList.contains('nascosto')) return;
  document.querySelectorAll('#tab button').forEach(function (b) { b.classList.toggle('attivo', b.dataset.v === stato.vista); });
  var f = {home: vHome, calendario: vCalendario, pensieri: vPensieri, insieme: vInsieme, io: vIo}[stato.vista] || vHome;
  var scrollY = window.scrollY, bozza = $('#bozza') ? $('#bozza').value : null;
  var focus = document.activeElement && document.activeElement.id;
  $('#app').innerHTML = '<div class="vista">' + f() + '</div>';
  if (bozza !== null && $('#bozza')) $('#bozza').value = bozza;
  collega();
  caricaImmagini();
  if (stato.vista === 'home') caricaMeteo();
  if (stato.vista === 'insieme' && stato.sotto === 'posti' && (stato.tabPosti || 'citta') === 'citta') disegnaMappa();
  window.scrollTo(0, scrollY);
  if (stato.scrollaOggi) { stato.scrollaOggi = false; var go = $('.giorno-viaggio.oggi'); if (go) go.scrollIntoView({block: 'start'}); window.scrollBy(0, -12); }
  if (focus === 'nuovaVoce' && $('#nuovaVoce')) $('#nuovaVoce').focus();
}
function vai(vista, sotto) {
  stato.vista = vista; stato.sotto = sotto || '';
  history.replaceState(null, '', '#' + vista + (sotto ? '/' + sotto : ''));
  window.scrollTo(0, 0); disegna();
}
document.querySelectorAll('#tab button').forEach(function (b) { b.onclick = function () { vai(b.dataset.v); }; });
function testa(titolo, sotto, indietro) {
  return '<header class="testa"><div class="sx">' + (indietro ? '<button class="indietro" data-azione="indietro">‹</button>' : '') +
    '<div><h2>' + titolo + '</h2>' + (sotto ? '<div class="sotto">' + sotto + '</div>' : '') + '</div></div></header>';
}

/** Eventi dell'app più quelli dei calendari personali collegati (se non nascosti). */
function tuttiEventi() { return leggi('nascondiCal') ? lista('eventi') : lista('eventi').concat(lista('esterni')); }
function eventiDel(giorno) {
  return tuttiEventi().filter(function (e) { return e.inizio <= giorno && (e.fine || e.inizio) >= giorno; })
    .sort(function (a, b) { return (a.tipo === 'insieme' ? 0 : 1) - (b.tipo === 'insieme' ? 0 : 1) || String(a.ora || '').localeCompare(String(b.ora || '')); });
}
function classeEvento(e) { return e.esterno ? 'p-' + e.chi + ' est' : e.tipo === 'insieme' ? 'p-insieme' : e.tipo === 'impegno' ? 'p-' + e.chi : 'p-altro'; }
function oraEsterno(e) { return e.ora ? e.ora + (e.oraFine && e.fine === e.inizio ? '–' + e.oraFine : '') : ''; }
function rigaEvento(e, mostraData) {
  if (e.esterno) {
    var piuGiorni = e.fine && e.fine !== e.inizio;
    return '<div class="riga" data-est="' + esc(e.id) + '"><span class="pallino ' + classeEvento(e) + '"></span><div class="cosa"><b>' +
      (e.ora ? '<span class="ora-evento">' + esc(oraEsterno(e)) + '</span> ' : '') + esc(e.titolo) + '</b><span class="tenue">📆 ' +
      (e.chi === leggi('chi') ? 'Il tuo calendario' : 'Calendario di ' + esc(nome(e.chi))) + (e.luogo ? ' · ' + esc(e.luogo) : '') +
      (piuGiorni || mostraData ? ' · ' + (piuGiorni ? 'fino al ' + dataBella(e.fine) : dataBella(e.inizio)) : '') + '</span></div></div>';
  }
  var quando = e.fine && e.fine !== e.inizio ? 'dal ' + dataBella(e.inizio) + ' al ' + dataBella(e.fine) : dataBella(e.inizio);
  var chi = e.tipo === 'insieme' ? 'Insieme 🩷' : nome(e.chi);
  var titolo = e.titolo || e.categoria || (e.tipo === 'insieme' ? 'Insieme' : 'Impegno');
  return '<div class="riga" data-ev="' + esc(e.id) + '"><span class="pallino ' + classeEvento(e) + '"></span><div class="cosa"><b>' +
    (e.ora ? '<span class="ora-evento">' + esc(e.ora) + '</span> ' : '') + esc(titolo) + '</b><span class="tenue">' + esc(chi) +
    (e.categoria && e.titolo ? ' · ' + esc(e.categoria) : '') + (mostraData ? ' · ' + quando : '') +
    (e.nota ? ' · ' + esc(e.nota) : '') + '</span></div></div>';
}

/* ---------- Home ---------- */
var UMORI = ['😊', '🥰', '😘', '😴', '😔', '😤', '🤒', '💪', '📚', '🎖️', '✈️', '🍕', '🥶', '🤯', '🫶'];
function vHome() {
  var D = stato.dati, inizio = d(D.inizio), oggi = new Date(), oggiS = oggiYmd(), mio = leggi('chi');
  var giorni = giorniTra(inizio, oggi), du = durata(inizio, d(oggiS));
  var pm = prossimoMesiversario(inizio), traPm = giorniTra(new Date(), pm.data);
  var parti = [];
  if (du.anni) parti.push(plur(du.anni, 'anno', 'anni'));
  if (du.mesi) parti.push(plur(du.mesi, 'mese', 'mesi'));
  if (du.giorni) parti.push(plur(du.giorni, 'giorno', 'giorni'));
  var anniv = pm.mesi % 12 === 0 ? (pm.mesi / 12) + '° anniversario' : pm.mesi + '° mesiversario';

  var h = '<header class="testa"><div><div class="sotto">' + esc(dataBella(oggiS)) + '</div><h2>Ciao ' + esc(nomeMio()) + '</h2></div></header>';
  h += bannerPush();
  var fh = stato.dati.fotoHome || '';
  h += '<div class="scheda eroe' + (fh ? ' confoto' : '') + '">' + (fh ? '<img class="sfondo" data-foto="' + esc(fh) + '" alt="">' : '') +
    '<button class="cambiaFoto" data-azione="fotoHome" aria-label="Cambia foto">📷</button><div class="etichetta">Insieme da</div><div class="numero">' + giorni.toLocaleString('it-IT') +
    '</div><div class="giorni">giorni 🩷</div><div class="dettaglio">' + esc(parti.join(', ').replace(/, ([^,]*)$/, ' e $1')) +
    '<br>' + (traPm === 0 ? 'Oggi è il ' + anniv + '! 🎉' : anniv + ' ' + traGiorni(traPm)) + '</div></div>';

  h += '<div class="riga-penso"><button class="penso" data-azione="penso">🩷 Penso a te</button><button class="arrivato" data-azione="arrivato">🏠 ' + (mio === 'F' ? 'Arrivata' : 'Arrivato') + '</button></div>';
  h += cardLettere();
  h += cardNostroAnno();
  h += cardAnnoFa();
  h += '<div id="meteo">' + htmlMeteo() + '</div>';
  h += cardDomanda();

  // Umore di oggi
  var um = {}; lista('umore').forEach(function (u) { if (u.data === oggiS) um[u.chi] = u; });
  h += '<div class="scheda"><div class="etichetta">Come stiamo oggi</div><div class="umori">';
  [mio, altro()].forEach(function (c) {
    var u = um[c];
    h += '<div ' + (c === mio ? 'data-azione="umore" role="button"' : '') + '><span class="em">' + (u && u.emoji ? esc(u.emoji) : (c === mio ? '➕' : '…')) +
      '</span><small>' + (c === mio ? 'Tu' : esc(nome(c))) + (u && u.nota ? ' · ' + esc(u.nota) : '') + '</small></div>';
  });
  h += '</div></div>';

  // Prossimo incontro
  var adesso = lista('eventi').filter(function (e) { return e.tipo === 'insieme' && e.inizio <= oggiS && e.fine >= oggiS && (!e.ora || e.inizio < oggiS || orarioDi(e) <= new Date()); })[0];
  var pross = lista('eventi').filter(function (e) { return e.tipo === 'insieme' && orarioDi(e) > new Date(); })
    .sort(function (a, b) { return orarioDi(a) - orarioDi(b); })[0];
  h += '<div class="scheda centro"><div class="etichetta">Prossimo incontro</div>';
  if (adesso) {
    h += '<div class="titoloScheda">Siete insieme 🩷</div><div class="tenue">' + esc(adesso.titolo || '') + (adesso.fine !== adesso.inizio ? ' · fino a ' + dataBella(adesso.fine) : '') + '</div>';
    if (pross && pross.id !== adesso.id) h += '<div class="tenue" style="margin-top:8px">Poi: ' + esc(dataBella(pross.inizio)) + '</div>';
  } else if (pross) {
    h += '<div class="titoloScheda">' + esc(pross.titolo || 'Insieme') + '</div><div class="tenue">' + esc(dataBella(pross.inizio, true)) +
      (pross.ora ? ' alle ' + esc(pross.ora) : '') + '</div><div class="conto" id="conto" data-a="' + orarioDi(pross).getTime() + '"></div>';
  } else {
    h += '<div class="vuoto">Nessun incontro in calendario.<br><button class="link" data-azione="nuovoInsieme">+ Segna il prossimo</button></div>';
  }
  h += '</div>';

  h += cardViaggio();
  h += cardLiberi();

  // Foto del giorno e "un anno fa"
  h += fotoDelGiorno();

  // Ultimo pensiero ricevuto
  var p = lista('pensieri').filter(function (x) { return x.chi !== mio; })[0];
  h += '<div class="scheda" data-vai="pensieri"><div class="etichetta">Da ' + esc(nome(altro())) + '</div>';
  h += p ? '<div class="pensieroHome">' + esc(p.testo) + '</div><div class="tenue">' + esc(quandoPensiero(p.ts)) + (p.cuore ? ' · 🩷' : '') + '</div>'
    : '<div class="vuoto">Ancora nessun pensiero.</div>';
  h += '</div>';

  // Oggi e domani
  var dom = ymd(new Date(Date.now() + 864e5));
  var eo = eventiDel(oggiS), ed = eventiDel(dom);
  if (eo.length || ed.length) {
    h += '<div class="scheda"><div class="etichetta">In calendario</div>';
    if (eo.length) h += '<div class="tenue" style="margin:4px 0">Oggi</div>' + eo.map(function (e) { return rigaEvento(e); }).join('');
    if (ed.length) h += '<div class="tenue" style="margin:8px 0 4px">Domani</div>' + ed.map(function (e) { return rigaEvento(e); }).join('');
    h += '</div>';
  }

  // Date importanti nei prossimi 30 giorni
  var vicine = lista('date').map(function (x) { return {r: x, p: prossimaData(x)}; }).filter(function (x) { return x.p && x.p.giorni <= 30; })
    .sort(function (a, b) { return a.p.giorni - b.p.giorni; });
  if (vicine.length) {
    h += '<div class="scheda" data-vai="insieme/date"><div class="etichetta">Date in arrivo</div>' + vicine.map(function (x) {
      return '<div class="riga"><span style="font-size:20px">' + iconaData(x.r.tipo) + '</span><div class="cosa"><b>' + esc(x.r.titolo) + '</b><span class="tenue">' +
        esc(traGiorni(x.p.giorni)) + ' · ' + esc(dataBella(ymd(x.p.data))) + '</span></div></div>';
    }).join('') + '</div>';
  }

  // Le mie scadenze nei prossimi 60 giorni (o già scadute)
  var scad = lista('documenti').filter(function (x) { return x.chi === mio && x.scadenza && giorniTra(new Date(), d(x.scadenza)) <= 60; })
    .sort(function (a, b) { return a.scadenza < b.scadenza ? -1 : 1; });
  if (scad.length) {
    h += '<div class="scheda" data-vai="io"><div class="etichetta">Le tue scadenze</div>' + scad.map(function (x) {
      return '<div class="riga"><span style="font-size:20px">📄</span><div class="cosa"><b>' + esc(x.tipo) + '</b><span class="tenue">' + esc(dataCorta(x.scadenza)) + '</span></div>' + badgeScadenza(x.scadenza) + '</div>';
    }).join('') + '</div>';
  }
  return h;
}
function orarioDi(e) { var x = d(e.inizio); if (e.ora) { var p = e.ora.split(':'); x.setHours(+p[0], +p[1]); } return x; }
function fotoDelGiorno() {
  var conFoto = lista('diario').filter(function (r) { return r.foto; }).sort(function (a, b) { return a.id < b.id ? -1 : 1; });
  var oggi = oggiYmd(), md = oggi.slice(5);
  var annoFa = lista('diario').filter(function (r) { return r.data && r.data.slice(5) === md && r.data < oggi; })[0];
  var h = '';
  if (annoFa) {
    var anni = Number(oggi.slice(0, 4)) - Number(annoFa.data.slice(0, 4));
    var f1 = String(annoFa.foto || '').split(',').filter(Boolean)[0];
    h += '<div class="scheda fotoDelGiorno" data-vai="insieme/diario">' + (f1 ? '<img data-foto="' + esc(f1) + '" alt="">' : '') +
      '<div class="didascalia"><div class="etichetta">' + (anni === 1 ? 'Un anno fa oggi' : anni + ' anni fa oggi') + '</div><b>' + esc(annoFa.titolo || 'Un ricordo') + '</b></div></div>';
  } else if (conFoto.length) {
    var n = Math.floor(d(oggi) / 864e5) % conFoto.length, r = conFoto[n];
    var f = String(r.foto).split(',').filter(Boolean);
    h += '<div class="scheda fotoDelGiorno" data-vai="insieme/diario"><img data-foto="' + esc(f[Math.floor(d(oggi) / 864e5) % f.length]) + '" alt="">' +
      '<div class="didascalia"><div class="etichetta">La foto di oggi</div><b>' + esc(r.titolo || 'Noi') + '</b> <span class="tenue">· ' + esc(dataCorta(r.data)) + '</span></div></div>';
  }
  return h;
}
function aggiornaConto() {
  var c = $('#conto'); if (!c) return;
  var ms = Number(c.dataset.a) - Date.now();
  if (ms <= 0) { disegna(); return; }
  var g = Math.floor(ms / 864e5), o = Math.floor(ms / 36e5) % 24, m = Math.floor(ms / 6e4) % 60, s = Math.floor(ms / 1e3) % 60;
  c.innerHTML = [[g, 'giorni'], [o, 'ore'], [m, 'min'], [s, 'sec']].map(function (x) { return '<div><b>' + x[0] + '</b><span>' + x[1] + '</span></div>'; }).join('');
}
setInterval(aggiornaConto, 1000);
function bannerPush() {
  var s = statoPush(), P = (stato.dati && stato.dati.push) || {};
  if (s === 'da-attivare') return '<div class="banner"><span>Attiva le notifiche per sapere quando ' + esc(nome(altro())) + ' ti scrive.</span><button data-azione="push">Attiva</button></div>';
  if (s === 'attive' && (!leggi('fcm') || P[leggi('chi')] === false)) return '<div class="banner"><span>Il tuo telefono non è collegato alle notifiche.</span><button data-azione="push">Ricollega</button></div>';
  if (s === 'negate') return '<div class="banner"><span>Notifiche bloccate: riattivale da Impostazioni → Notifiche → 🩷.</span></div>';
  // Avviso se l'altra persona non riceverebbe le notifiche.
  if (P[altro()] === false) return '<div class="banner"><span>' + esc(nome(altro())) + ' non riceve le notifiche: ' + (leggi('chi') === 'R' ? 'chiedile' : 'chiedigli') + ' di aprire 🩷 dalla schermata Home.</span></div>';
  return '';
}
function scegliUmore() {
  var oggi = oggiYmd(), mio = lista('umore').filter(function (u) { return u.chi === leggi('chi') && u.data === oggi; })[0] || {};
  var scelto = mio.emoji || '';
  apriFoglio('<h3>Come stai oggi?</h3><div class="griglia-em">' + UMORI.map(function (e) {
    return '<button data-em="' + e + '" class="' + (e === scelto ? 'on' : '') + '">' + e + '</button>'; }).join('') + '</div>' +
    '<label>Due parole (facoltativo)</label><input class="campo" id="umNota" maxlength="140" placeholder="es. giornata lunga, esame andato bene…" value="' + esc(mio.nota || '') + '">' +
    '<button class="bottone" id="umSalva" style="max-width:none;margin-top:16px">Condividi con ' + esc(nome(altro())) + '</button>');
  document.querySelectorAll('.griglia-em button').forEach(function (b) {
    b.onclick = function () { scelto = b.dataset.em; document.querySelectorAll('.griglia-em button').forEach(function (x) { x.classList.toggle('on', x === b); }); };
  });
  $('#umSalva').onclick = function () {
    if (!scelto) { avviso('Scegli un\'emoji'); return; }
    var nota = $('#umNota').value.trim();
    stato.dati.umore = lista('umore').filter(function (u) { return !(u.chi === leggi('chi') && u.data === oggi); })
      .concat([{chi: leggi('chi'), data: oggi, emoji: scelto, nota: nota}]);
    chiudiFoglio(); disegna();
    api('umore', {emoji: scelto, nota: nota}).catch(function (e) { avviso(e.message); });
  };
}
function pensoATe(btn) {
  cuori();
  btn.classList.remove('via'); void btn.offsetWidth; btn.classList.add('via');
  var r = btn.getBoundingClientRect();
  for (var i = 0; i < 6; i++) (function (i) {
    var c = document.createElement('div'); c.className = 'cuoreVola'; c.textContent = ['🩷', '💗', '💕'][i % 3];
    c.style.left = (r.left + r.width / 2 - 17 + (i - 2.5) * 22) + 'px'; c.style.top = (r.top - 10) + 'px';
    c.style.animationDelay = (i * 0.08) + 's';
    document.body.appendChild(c); setTimeout(function () { c.remove(); }, 1800);
  })(i);
  if (navigator.vibrate) navigator.vibrate(30);
  api('pensoATe').then(function () { avviso(nome(altro()) + ' lo sa 🩷'); }).catch(function (e) { avviso(e.message); });
}

/* ---------- Calendario ---------- */
function vCalendario() {
  if (!stato.mese) { var o = new Date(); stato.mese = new Date(o.getFullYear(), o.getMonth(), 1); }
  if (!stato.giornoSel) stato.giornoSel = oggiYmd();
  var m = stato.mese, primo = (m.getDay() + 6) % 7, inizio = new Date(m.getFullYear(), m.getMonth(), 1 - primo);
  var h = testa('Calendario') + '<div class="scheda">';
  h += '<div class="mese"><button class="freccia" data-mese="-1">‹</button><b>' + MESI[m.getMonth()] + ' ' + m.getFullYear() +
    '</b><button class="freccia" data-mese="1">›</button></div><div class="griglia">';
  h += GS.map(function (g) { return '<div class="gs">' + g + '</div>'; }).join('');
  for (var i = 0; i < 42; i++) {
    var x = new Date(inizio.getFullYear(), inizio.getMonth(), inizio.getDate() + i), s = ymd(x);
    if (i === 35 && x.getMonth() !== m.getMonth()) break;
    var ev = eventiDel(s), ins = ev.some(function (e) { return e.tipo === 'insieme'; });
    var cl = 'giorno' + (x.getMonth() !== m.getMonth() ? ' fuori' : '') + (s === oggiYmd() ? ' oggi' : '') + (ins ? ' insieme' : '') + (s === stato.giornoSel ? ' sel' : '') +
      (!ins && giornoLibero(s) ? ' libero' : '');
    var punti = ev.filter(function (e) { return e.tipo !== 'insieme'; }).slice(0, 3).map(function (e) {
      return '<i class="' + classeEvento(e) + '"></i>'; }).join('');
    h += '<button class="' + cl + '" data-giorno="' + s + '">' + x.getDate() + '<span class="punti">' + punti + '</span></button>';
  }
  h += '</div><div class="legenda"><span><i class="pallino p-insieme"></i>Insieme</span><span><i class="pallino p-R"></i>Riccardo</span>' +
    '<span><i class="pallino p-F"></i>Federica</span><span><i class="pallino p-altro"></i>Altro</span>' +
    (lista('esterni').length || calCollegato() ? '<span><i class="pallino p-' + leggi('chi') + ' est"></i>Calendari personali</span>' : '') +
    (calCollegato() ? '<span><i class="pallino p-libero"></i>Liberi tutti e due</span>' : '') + '</div>' +
    (calCollegato() ? '<div class="centro" style="margin-top:8px"><button class="link" data-azione="mostraCal">' + (leggi('nascondiCal') ? 'Mostra' : 'Nascondi') + ' i calendari personali</button></div>' : '') + '</div>';
  var l = eventiDel(stato.giornoSel);
  h += '<div class="scheda"><div class="etichetta">' + esc(dataBella(stato.giornoSel)) + '</div>' +
    (l.length ? l.map(function (e) { return rigaEvento(e); }).join('') : (tappeDelGiorno(stato.giornoSel).length ? '' : '<div class="vuoto">Niente in programma.</div>')) +
    tappeDelGiorno(stato.giornoSel).map(function (t) {
      return '<div class="riga" data-vai="insieme/viaggio:' + esc(t.viaggio) + '"><span class="icona-tappa">' + iconaTappa(t.tipo) + '</span><div class="cosa"><b><span class="ora-evento">' +
        esc(t.ora) + '</span> ' + esc(t.titolo) + '</b><span class="tenue">Viaggio</span></div></div>';
    }).join('') + '</div>';
  var pross = lista('eventi').filter(function (e) { return e.fine >= oggiYmd(); }).sort(function (a, b) { return orarioDi(a) - orarioDi(b); }).slice(0, 10);
  if (pross.length) h += '<div class="scheda"><div class="etichetta">Prossimi</div>' + pross.map(function (e) { return rigaEvento(e, true); }).join('') + '</div>';
  h += '<button class="piu" data-azione="nuovo">+</button>';
  return h;
}

var CATEGORIE = {
  R: ['Servizio', 'LU', 'Pernotto', 'Licenza', 'Lezione', 'Esame', 'Basket', 'Viaggio'],
  F: ['Libera uscita', 'Licenza', 'Lezione', 'Esame', 'Servizio', 'Viaggio'],
  E: ['Viaggio', 'Casa', 'Cena', 'Weekend', 'Visita']
};
function moduloEvento(ev) {
  ev = ev || {tipo: 'insieme', chi: leggi('chi'), inizio: stato.giornoSel || oggiYmd()};
  var e = Object.assign({}, ev);
  function sc(campo, opzioni) {
    return '<div class="scelta" data-campo="' + campo + '">' + opzioni.map(function (o) {
      return '<button type="button" data-val="' + o[0] + '" class="' + (e[campo] === o[0] ? 'on' : '') + '">' + o[1] + '</button>'; }).join('') + '</div>';
  }
  apriFoglio('<h3>' + (ev.id ? 'Modifica' : 'Nuovo evento') + '</h3>' +
    '<label>Che cos\'è</label>' + sc('tipo', [['insieme', '🩷 Insieme'], ['impegno', '🗓 Impegno'], ['altro', '⭐ Altro']]) +
    '<div id="rigaChi"><label>Di chi</label>' + sc('chi', [['R', 'Riccardo'], ['F', 'Federica'], ['E', 'Entrambi']]) + '</div>' +
    '<label>Tipo</label><div class="chips" id="evCat"></div>' +
    '<label>Titolo</label><input class="campo" id="evTitolo" maxlength="120" placeholder="es. Weekend a Roma, aspirante di giornata, treno…" value="' + esc(e.titolo || '') + '">' +
    '<div class="due"><div><label>Dal</label><input class="campo" type="date" id="evInizio" value="' + esc(e.inizio) + '"></div>' +
    '<div><label>Al</label><input class="campo" type="date" id="evFine" value="' + esc(e.fine || e.inizio) + '"></div></div>' +
    '<label>Ora (facoltativa)</label><input class="campo" type="time" id="evOra" value="' + esc(e.ora || '') + '">' +
    '<label>Nota</label><input class="campo" id="evNota" maxlength="500" placeholder="facoltativa" value="' + esc(e.nota || '') + '">' +
    '<button class="bottone" id="evSalva" style="max-width:none;margin-top:18px">Salva</button>' +
    (ev.id ? '<button class="bottone secondario" id="evElimina" style="max-width:none">Elimina</button>' : ''));
  function aggiornaCampi() {
    $('#rigaChi').style.display = e.tipo === 'impegno' ? '' : 'none';
    var cat = CATEGORIE[e.tipo === 'impegno' ? e.chi : 'E'] || CATEGORIE.E;
    $('#evCat').innerHTML = cat.map(function (c) { return '<button type="button" data-cat="' + esc(c) + '" class="' + (e.categoria === c ? 'on' : '') + '">' + esc(c) + '</button>'; }).join('');
  }
  aggiornaCampi();
  $('#evCat').onclick = function (x) {
    var b = x.target.closest('button'); if (!b) return;
    e.categoria = e.categoria === b.dataset.cat ? '' : b.dataset.cat; aggiornaCampi();
  };
  document.querySelectorAll('.foglio .scelta').forEach(function (s) {
    s.onclick = function (x) {
      var b = x.target.closest('button'); if (!b) return;
      e[s.dataset.campo] = b.dataset.val;
      s.querySelectorAll('button').forEach(function (y) { y.classList.toggle('on', y === b); });
      aggiornaCampi();
    };
  });
  $('#evInizio').onchange = function () { if (!$('#evFine').value || $('#evFine').value < this.value) $('#evFine').value = this.value; };
  $('#evSalva').onclick = function () {
    var dati = {id: ev.id || '', tipo: e.tipo, chi: e.tipo === 'impegno' ? e.chi : 'E', titolo: $('#evTitolo').value.trim(),
      inizio: $('#evInizio').value, fine: $('#evFine').value, nota: $('#evNota').value.trim(), ora: $('#evOra').value, categoria: e.categoria || ''};
    if (!dati.inizio) { avviso('Scegli la data'); return; }
    if (dati.fine < dati.inizio) dati.fine = dati.inizio;
    var l = lista('eventi').filter(function (x) { return x.id !== dati.id; });
    l.push(Object.assign({}, dati, {id: dati.id || 'tmp' + Date.now()}));
    stato.dati.eventi = l; stato.giornoSel = dati.inizio; stato.mese = new Date(d(dati.inizio).getFullYear(), d(dati.inizio).getMonth(), 1);
    chiudiFoglio(); disegna();
    api('salvaEvento', {evento: dati}).then(function () { avviso('Salvato 🩷'); }).catch(function (x) { avviso(x.message); ricarica(); });
  };
  if (ev.id) $('#evElimina').onclick = function () {
    if (!confirm('Eliminare questo evento?')) return;
    stato.dati.eventi = lista('eventi').filter(function (x) { return x.id !== ev.id; });
    chiudiFoglio(); disegna();
    api('eliminaEvento', {id: ev.id}).catch(function (x) { avviso(x.message); ricarica(); });
  };
}

/* ---------- Pensieri ---------- */
function quandoPensiero(ts) {
  var x = new Date(ts), oggi = oggiYmd(), g = ymd(x);
  var ora = String(x.getHours()).padStart(2, '0') + ':' + String(x.getMinutes()).padStart(2, '0');
  if (g === oggi) return 'oggi alle ' + ora;
  if (g === ymd(new Date(Date.now() - 864e5))) return 'ieri alle ' + ora;
  return dataBella(g) + ' alle ' + ora;
}
var SPUNTI = ['🩷', '😘', '🥰', '🌙'];
function vPensieri() {
  var mio = leggi('chi'), oggi = oggiYmd();
  var scrittoOggi = lista('pensieri').some(function (p) { return p.chi === mio && ymd(new Date(p.ts)) === oggi; });
  var h = testa('Pensieri', scrittoOggi ? 'Hai già scritto oggi 🩷' : 'Scrivi il pensiero di oggi per ' + esc(nome(altro())));
  h += '<div class="scheda scrivi"><textarea id="bozza" maxlength="1000" placeholder="Cosa vuoi dire a ' + esc(nome(altro())) + '?"></textarea>' +
    '<div class="azioni">' + SPUNTI.map(function (s) { return '<button class="chip" data-spunto="' + s + '">' + s + '</button>'; }).join('') +
    '<button class="chip mic" data-azione="registra" aria-label="Nota vocale">🎙️</button><button class="bottone" data-azione="invia">Invia</button></div></div>';
  var l = lista('pensieri').slice(0, 80);
  h += '<div class="chat">';
  if (!l.length) h += '<div class="vuoto">Il primo pensiero lo scrivi tu? 🩷</div>';
  var ultimoGiorno = '';
  l.forEach(function (p) {
    var g = ymd(new Date(p.ts));
    if (g !== ultimoGiorno) { h += '<div class="giornata">' + (g === oggi ? 'Oggi' : esc(dataBella(g))) + '</div>'; ultimoGiorno = g; }
    var miaB = p.chi === mio, x = new Date(p.ts);
    h += '<div class="bolla ' + (miaB ? 'mia' : 'sua') + '" data-pensiero="' + esc(p.id) + '">' + (p.audio ? '<button class="voce" data-audio="' + esc(p.audio) + '"><span class="play">▶︎</span> Nota vocale' + (p.audio === 'inviando' ? '…' : '') + '</button>' : '') + esc(p.testo) +
      '<div class="ora">' + String(x.getHours()).padStart(2, '0') + ':' + String(x.getMinutes()).padStart(2, '0') +
      (miaB ? '<button class="mini" data-elimina="' + esc(p.id) + '">elimina</button>' : '<button class="mini" data-cuore="' + esc(p.id) + '">' + (p.cuore ? '🩷' : '♡') + '</button>') +
      '</div>' + (p.cuore && miaB ? '<span class="cuoricino">🩷</span>' : '') + '</div>';
  });
  h += '</div>';
  return h;
}
function inviaPensiero() {
  var t = $('#bozza').value.trim();
  if (!t) { $('#bozza').focus(); return; }
  var tmp = {id: 'tmp' + Date.now(), chi: leggi('chi'), testo: t, ts: new Date().toISOString(), cuore: ''};
  stato.dati.pensieri = [tmp].concat(lista('pensieri'));
  $('#bozza').value = '';
  disegna();
  api('inviaPensiero', {testo: t}).then(function () { avviso('Inviato a ' + nome(altro()) + ' 🩷'); })
    .catch(function (e) { avviso(e.message); stato.dati.pensieri = lista('pensieri').filter(function (p) { return p !== tmp; }); disegna(); $('#bozza').value = t; });
}

/* ---------- Insieme (liste, spese, diario, desideri, date) ---------- */
function vInsieme() {
  var s = stato.sotto;
  if (s === 'liste') return vListe();
  if (s === 'spese') return vSpese();
  if (s === 'diario') return vDiario();
  if (s === 'desideri') return vDesideri();
  if (s === 'date') return vDate();
  if (s === 'lettere') return vLettere();
  if (s === 'domande') return vDomande();
  if (s === 'viaggi') return vViaggi();
  if (s === 'posti') return vPosti();
  if (s === 'salvadanaio') return vSalvadanaio();
  if (s === 'anno') return vAnno();
  if (s === 'quiz') return vQuiz();
  if (s.indexOf('viaggio:') === 0) return vViaggio(trova('viaggi', s.slice(8)));
  var aperte = lista('liste').filter(function (x) { return !x.fatto; }).length;
  var bil = bilancio();
  var dateVicine = lista('date').map(prossimaData).filter(function (p) { return p && p.giorni <= 30; }).length;
  var tessere = [
    ['liste', '📝', 'Liste', aperte ? plur(aperte, 'cosa da fare', 'cose da fare') : 'Tutto fatto'],
    ['spese', '💶', 'Spese', bil.testoBreve],
    ['diario', '📖', 'Diario', plur(lista('diario').length, 'ricordo', 'ricordi')],
    ['desideri', '✨', 'Desideri', plur(lista('desideri').filter(function (x) { return !x.fatto; }).length, 'idea', 'idee')],
    ['viaggi', '✈️', 'Viaggi', (function () { var v = viaggioAttivo(); if (!v) return plur(lista('viaggi').length, 'viaggio', 'viaggi'); var f = fase(v); return v.titolo + (f.quando === 'durante' ? ' · in corso' : ' ' + traGiorni(f.giorni)); })()],
    ['posti', '📍', 'I nostri posti', (function () { var p = lista('posti').filter(function (x) { return x.stato !== 'provare'; }); var c = p.filter(function (x) { return x.tipo === 'citta'; }).length; return plur(c, 'città', 'città') + ' · ' + plur(p.length - c, 'locale', 'locali'); })()],
    ['salvadanaio', '🐷', 'Salvadanaio', (function () { var t = 0; lista('obiettivi').forEach(function (o) { if (!o.chiuso) t += versatoPer(o.id).tot; }); return lista('obiettivi').length ? euro(t) + ' da parte' : 'Risparmiate insieme'; })()],
    ['anno', '🎁', 'Il nostro anno', 'Il ' + new Date().getFullYear() + ' in numeri'],
    ['date', '🎂', 'Date importanti', dateVicine ? plur(dateVicine, 'in arrivo', 'in arrivo') : plur(lista('date').length, 'data', 'date')],
    ['lettere', '💌', 'Lettere', (function () { var n = lettereDaLeggere().length; return n ? plur(n, 'da leggere', 'da leggere') : plur(lista('lettere').length, 'lettera', 'lettere'); })()],
    ['domande', '💬', 'Domande', plur(((stato.dati.domande || {}).storico || []).length, 'risposta insieme', 'risposte insieme')]
  ];
  return testa('Insieme', 'Le vostre cose condivise') + '<div class="tessere">' + tessere.map(function (t) {
    return '<button class="tessera" data-vai="insieme/' + t[0] + '"><i>' + t[1] + '</i><b>' + t[2] + '</b><span>' + esc(t[3]) + '</span></button>';
  }).join('') + '</div>';
}

/* Liste */
function nomiListe() {
  var n = [];
  lista('liste').forEach(function (x) { if (n.indexOf(x.lista) < 0) n.push(x.lista); });
  ['Spesa', 'Da fare'].forEach(function (x) { if (n.indexOf(x) < 0) n.push(x); });
  return n;
}
function vListe() {
  var nomi = nomiListe();
  if (!stato.lista || nomi.indexOf(stato.lista) < 0 && stato.lista !== '__nuova') stato.lista = nomi[0];
  var voci = lista('liste').filter(function (x) { return x.lista === stato.lista; })
    .sort(function (a, b) { return (a.fatto ? 1 : 0) - (b.fatto ? 1 : 0) || (Number(a.ordine) || 0) - (Number(b.ordine) || 0) || String(a.aggiornato).localeCompare(String(b.aggiornato)); });
  var fatte = voci.filter(function (x) { return x.fatto; }).length;
  var h = testa('Liste', '', true);
  h += '<div class="chips">' + nomi.map(function (n) { return '<button data-lista="' + esc(n) + '" class="' + (n === stato.lista ? 'on' : '') + '">' + esc(n) + '</button>'; }).join('') +
    '<button data-azione="nuovaLista">+ Nuova lista</button></div>';
  h += '<div class="scheda"><div class="aggiungi"><input class="campo" id="nuovaVoce" maxlength="200" placeholder="Aggiungi a ' + esc(stato.lista) + '…" enterkeyhint="done">' +
    '<button data-azione="aggiungiVoce">+</button></div></div>';
  h += '<div class="scheda">' + (voci.length ? voci.map(function (v) {
    return '<div class="voceLista' + (v.fatto ? ' fatta' : '') + '"><button class="spunta' + (v.fatto ? ' on' : '') + '" data-spunta="' + esc(v.id) + '">' + (v.fatto ? '✓' : '') + '</button>' +
      '<div class="cosa">' + esc(v.testo) + (v.creatoDa ? ' <span class="chi">· ' + esc(nome(v.creatoDa)) + '</span>' : '') + '</div>' +
      '<button class="x" data-elimina-voce="' + esc(v.id) + '">×</button></div>';
  }).join('') : '<div class="vuoto">Lista vuota.</div>') + '</div>';
  if (fatte) h += '<div class="centro"><button class="mini-bottone" data-azione="svuota">Togli le ' + fatte + ' completate</button></div>';
  return h;
}
function aggiungiVoce() {
  var t = $('#nuovaVoce').value.trim(); if (!t) return;
  $('#nuovaVoce').value = '';
  var max = lista('liste').filter(function (x) { return x.lista === stato.lista; }).reduce(function (m, x) { return Math.max(m, Number(x.ordine) || 0); }, 0);
  salvaRecord('Liste', 'liste', {lista: stato.lista, testo: t, fatto: false, ordine: max + 1});
  setTimeout(function () { if ($('#nuovaVoce')) $('#nuovaVoce').focus(); }, 50);
}

/* Spese */
var CAT_SPESE = ['🏠 Casa', '🔑 Affitto', '🛒 Spesa', '🚆 Viaggi', '🍝 Cene', '🎁 Regali', '💡 Bollette', '✨ Altro'];
function bilancio() {
  // positivo = Federica deve a Riccardo
  var b = 0;
  lista('spese').forEach(function (s) {
    var imp = Number(s.importo) || 0, quota = s.perChi === 'E' ? imp / 2 : (s.perChi !== s.pagatoDa ? imp : 0);
    b += s.pagatoDa === 'R' ? quota : -quota;
  });
  b = Math.round(b * 100) / 100;
  var testo = Math.abs(b) < 0.01 ? 'Siete in pari' : (b > 0 ? 'Federica deve ' + euro(b) + ' a Riccardo' : 'Riccardo deve ' + euro(-b) + ' a Federica');
  return {saldo: b, testo: testo, testoBreve: Math.abs(b) < 0.01 ? 'In pari' : euro(Math.abs(b)) + ' da saldare'};
}
function vSpese() {
  var bil = bilancio(), mese = oggiYmd().slice(0, 7);
  var delMese = lista('spese').filter(function (s) { return String(s.data).slice(0, 7) === mese && s.categoria !== '🤝 Rimborso'; })
    .reduce(function (t, s) { return t + (Number(s.importo) || 0); }, 0);
  var h = testa('Spese', '', true);
  h += '<div class="scheda saldo"><div class="etichetta">Saldo</div><b>' + esc(bil.testo) + '</b><div class="tenue">Questo mese avete speso ' + euro(delMese) + '</div>' +
    (Math.abs(bil.saldo) >= 0.01 ? '<button class="mini-bottone" style="margin-top:12px" data-azione="salda">Segna come saldato</button>' : '') + '</div>';
  h += riepilogoCategorie(mese);
  h += '<div class="scheda"><div class="etichetta">Ogni mese</div>' + (lista('ricorrenti').length ? lista('ricorrenti').map(function (r) {
    return '<div class="riga" data-ricorrente="' + esc(r.id) + '"><span style="font-size:20px">🔁</span><div class="cosa"><b>' + esc(r.descrizione) + '</b><span class="tenue">il ' +
      esc(r.giorno || 1) + ' di ogni mese · pagata da ' + esc(nome(r.pagatoDa)) + (r.attiva ? '' : ' · in pausa') + '</span></div><span class="importo">' + euro(r.importo) + '</span></div>';
  }).join('') : '<div class="vuoto">Per esempio l\'affitto: la aggiungo da sola alle spese ogni mese.</div>') +
    '<button class="bottone secondario" data-azione="nuovaRicorrente" style="max-width:none">+ Spesa che si ripete</button></div>';
  var ord = lista('spese').slice().sort(function (a, b) { return a.data < b.data ? 1 : a.data > b.data ? -1 : String(b.aggiornato).localeCompare(String(a.aggiornato)); });
  var gruppo = '';
  h += '<div class="scheda">';
  if (!ord.length) h += '<div class="vuoto">Nessuna spesa. Tocca + per aggiungerne una.</div>';
  ord.slice(0, 150).forEach(function (s) {
    var g = String(s.data).slice(0, 7);
    if (g !== gruppo) { gruppo = g; var x = d(g + '-01'); h += '<div class="tenue" style="margin:10px 0 2px;font-weight:700;text-transform:capitalize">' + MESI[x.getMonth()] + ' ' + x.getFullYear() + '</div>'; }
    var per = s.perChi === 'E' ? 'divisa a metà' : 'per ' + nome(s.perChi);
    h += '<div class="riga" data-spesa="' + esc(s.id) + '"><span style="font-size:20px">' + esc(String(s.categoria || '✨').split(' ')[0]) + '</span><div class="cosa"><b>' + esc(s.descrizione || 'Spesa') +
      '</b><span class="tenue">' + esc(dataCorta(s.data)) + ' · pagata da ' + esc(nome(s.pagatoDa)) + ' · ' + esc(per) + '</span></div><span class="importo">' + euro(s.importo) + '</span></div>';
  });
  h += '</div><button class="piu" data-azione="nuovaSpesa">+</button>';
  return h;
}
function moduloSpesa(s) {
  s = s || {data: oggiYmd(), pagatoDa: leggi('chi'), perChi: 'E', categoria: ''};
  var e = Object.assign({}, s);
  apriFoglio('<h3>' + (s.id ? 'Modifica spesa' : 'Nuova spesa') + '</h3>' +
    '<label>Descrizione</label><input class="campo" id="spDesc" maxlength="120" placeholder="es. spesa Conad, treno Napoli–L\'Aquila" value="' + esc(e.descrizione || '') + '">' +
    '<div class="due"><div><label>Importo (€)</label><input class="campo" id="spImp" inputmode="decimal" placeholder="0,00" value="' + (e.importo ? String(e.importo).replace('.', ',') : '') + '"></div>' +
    '<div><label>Data</label><input class="campo" type="date" id="spData" value="' + esc(e.data) + '"></div></div>' +
    '<label>Pagata da</label><div class="scelta" data-campo="pagatoDa"><button data-val="R">Riccardo</button><button data-val="F">Federica</button></div>' +
    '<label>Per chi</label><div class="scelta" data-campo="perChi"><button data-val="E">A metà</button><button data-val="R">Riccardo</button><button data-val="F">Federica</button></div>' +
    '<label>Categoria</label><div class="chips" id="spCat">' + CAT_SPESE.map(function (c) { return '<button data-cat="' + esc(c) + '">' + esc(c) + '</button>'; }).join('') + '</div>' +
    '<button class="bottone" id="spSalva" style="max-width:none;margin-top:14px">Salva</button>' +
    (s.id ? '<button class="bottone secondario" id="spElimina" style="max-width:none">Elimina</button>' : ''));
  function evidenzia() {
    document.querySelectorAll('.foglio .scelta').forEach(function (sc) { sc.querySelectorAll('button').forEach(function (b) { b.classList.toggle('on', e[sc.dataset.campo] === b.dataset.val); }); });
    document.querySelectorAll('#spCat button').forEach(function (b) { b.classList.toggle('on', e.categoria === b.dataset.cat); });
  }
  evidenzia();
  document.querySelectorAll('.foglio .scelta').forEach(function (sc) { sc.onclick = function (x) { var b = x.target.closest('button'); if (b) { e[sc.dataset.campo] = b.dataset.val; evidenzia(); } }; });
  $('#spCat').onclick = function (x) { var b = x.target.closest('button'); if (b) { e.categoria = b.dataset.cat; evidenzia(); } };
  $('#spSalva').onclick = function () {
    var imp = Number($('#spImp').value.replace(/\./g, '').replace(',', '.'));
    if (!imp || imp <= 0) { avviso('Scrivi l\'importo'); return; }
    var rec = {descrizione: $('#spDesc').value.trim(), importo: imp, data: $('#spData').value || oggiYmd(), pagatoDa: e.pagatoDa, perChi: e.perChi, categoria: e.categoria || '✨ Altro'};
    if (s.id) rec.id = s.id;
    chiudiFoglio(); salvaRecord('Spese', 'spese', rec, 'Spesa salvata');
  };
  if (s.id) $('#spElimina').onclick = function () { if (confirm('Eliminare questa spesa?')) { chiudiFoglio(); eliminaRecord('Spese', 'spese', s.id); } };
}
function salda() {
  var b = bilancio(); if (Math.abs(b.saldo) < 0.01) return;
  var debitore = b.saldo > 0 ? 'F' : 'R', creditore = debitore === 'F' ? 'R' : 'F';
  if (!confirm(nome(debitore) + ' ha dato ' + euro(Math.abs(b.saldo)) + ' a ' + nome(creditore) + '?')) return;
  salvaRecord('Spese', 'spese', {descrizione: 'Rimborso', importo: Math.abs(b.saldo), data: oggiYmd(), pagatoDa: debitore, perChi: creditore, categoria: '🤝 Rimborso'}, 'Saldato 🩷');
}

/* Diario */
function vDiario() {
  var h = testa('Diario', 'I vostri ricordi', true);
  var l = lista('diario').slice().sort(function (a, b) { return a.data < b.data ? 1 : -1; });
  if (!l.length) h += '<div class="scheda vuoto">Nessun ricordo ancora. Tocca + per aggiungere il primo, anche con le foto.</div>';
  l.forEach(function (r) {
    var f = String(r.foto || '').split(',').filter(Boolean);
    h += '<div class="scheda ricordo" data-ricordo="' + esc(r.id) + '"><div class="etichetta">' + esc(dataBella(r.data, true)) + '</div>' +
      '<div class="titoloScheda">' + esc(r.titolo || 'Un ricordo') + '</div>' +
      (r.testo ? '<div class="testoRicordo">' + esc(r.testo) + '</div>' : '') +
      (f.length ? '<div class="miniature' + (f.length === 1 ? ' una' : '') + '">' + f.map(function (id) { return '<img data-foto="' + esc(id) + '" data-grande="1" alt="">'; }).join('') + '</div>' : '') +
      '<div class="tenue" style="margin-top:8px">di ' + esc(nome(r.creatoDa)) + '</div></div>';
  });
  return h + '<button class="piu" data-azione="nuovoRicordo">+</button>';
}
function moduloRicordo(r) {
  r = r || {data: oggiYmd()};
  stato.fotoNuove = String(r.foto || '').split(',').filter(Boolean).map(function (id) { return {id: id}; });
  apriFoglio('<h3>' + (r.id ? 'Modifica ricordo' : 'Nuovo ricordo') + '</h3>' +
    '<label>Titolo</label><input class="campo" id="riTitolo" maxlength="120" placeholder="es. Prima cena a L\'Aquila" value="' + esc(r.titolo || '') + '">' +
    '<label>Data</label><input class="campo" type="date" id="riData" value="' + esc(r.data) + '">' +
    '<label>Dove</label><select class="campo" id="riPosto"><option value="">—</option>' + lista('posti').filter(function (p) { return p.tipo === 'citta' && p.stato !== 'provare'; })
      .sort(function (a, b) { return String(a.nome).localeCompare(String(b.nome)); }).map(function (p) { return '<option value="' + esc(p.id) + '"' + (r.posto === p.id ? ' selected' : '') + '>' + esc(p.nome) + '</option>'; }).join('') + '</select>' +
    '<label>Racconto</label><textarea class="campo" id="riTesto" rows="5" maxlength="4000" placeholder="Cosa è successo, cosa vuoi ricordare…" style="resize:vertical">' + esc(r.testo || '') + '</textarea>' +
    '<label>Foto</label><button class="bottone secondario" id="riScegli" style="max-width:none;margin-top:0">📷 Aggiungi foto</button>' +
    '<input type="file" id="riFile" accept="image/*" multiple style="display:none"><div class="anteprimaFoto" id="riAnteprima"></div>' +
    '<button class="bottone" id="riSalva" style="max-width:none;margin-top:16px">Salva</button>' +
    (r.id ? '<button class="bottone secondario" id="riElimina" style="max-width:none">Elimina</button>' : ''));
  function anteprima() {
    $('#riAnteprima').innerHTML = stato.fotoNuove.map(function (f, i) {
      return '<div style="position:relative"><img ' + (f.dataUrl ? 'src="' + f.dataUrl + '"' : 'data-foto="' + esc(f.id) + '"') + '><button class="x" data-tolgo="' + i + '" style="position:absolute;top:-6px;right:-6px;background:var(--carta);border-radius:99px;width:24px;height:24px;font-size:16px">×</button></div>';
    }).join('');
    caricaImmagini();
  }
  anteprima();
  $('#riAnteprima').onclick = function (x) { var b = x.target.closest('[data-tolgo]'); if (b) { stato.fotoNuove.splice(Number(b.dataset.tolgo), 1); anteprima(); } };
  $('#riScegli').onclick = function () { $('#riFile').click(); };
  $('#riFile').onchange = function () {
    var files = Array.prototype.slice.call(this.files || [], 0, 9);
    Promise.all(files.map(riduciFoto)).then(function (urls) { urls.forEach(function (u) { stato.fotoNuove.push({dataUrl: u}); }); anteprima(); })
      .catch(function (e) { avviso(e.message); });
    this.value = '';
  };
  $('#riSalva').onclick = function () {
    var b = this; b.disabled = true; b.innerHTML = '<span class="carica"></span> Salvo…';
    var caricamenti = stato.fotoNuove.map(function (f) {
      return f.id ? Promise.resolve(f.id) : api('caricaFoto', {dataUrl: f.dataUrl}).then(function (x) { memFoto[x.id] = f.dataUrl; return x.id; });
    });
    Promise.all(caricamenti).then(function (ids) {
      var rec = {titolo: $('#riTitolo').value.trim(), data: $('#riData').value || oggiYmd(), testo: $('#riTesto').value.trim(), foto: ids.join(','), posto: $('#riPosto').value};
      if (r.id) rec.id = r.id;
      chiudiFoglio(); return salvaRecord('Diario', 'diario', rec, 'Ricordo salvato 🩷');
    }).catch(function (e) { avviso(e.message); b.disabled = false; b.textContent = 'Salva'; });
  };
  if (r.id) $('#riElimina').onclick = function () { if (confirm('Eliminare questo ricordo e le sue foto?')) { chiudiFoglio(); eliminaRecord('Diario', 'diario', r.id); } };
}

/* Desideri */
var TIPI_DESIDERI = [['posto', '🗺️ Posti'], ['ristorante', '🍽️ Ristoranti'], ['film', '🎬 Film e serie'], ['regalo', '🎁 Regali'], ['altro', '✨ Altro']];
function vDesideri() {
  var f = stato.filtroDesideri;
  var l = lista('desideri').filter(function (x) { return !f || x.tipo === f; })
    .sort(function (a, b) { return (a.fatto ? 1 : 0) - (b.fatto ? 1 : 0) || String(b.aggiornato).localeCompare(String(a.aggiornato)); });
  var h = testa('Desideri', 'Cose da fare insieme', true);
  h += '<div class="chips"><button data-filtro="" class="' + (!f ? 'on' : '') + '">Tutti</button>' + TIPI_DESIDERI.map(function (t) {
    return '<button data-filtro="' + t[0] + '" class="' + (f === t[0] ? 'on' : '') + '">' + t[1] + '</button>'; }).join('') + '</div>';
  if (l.filter(function (x) { return !x.fatto; }).length > 1) h += '<button class="bottone secondario" data-azione="estrai" style="max-width:none;margin:0 0 14px">🎲 Non sappiamo decidere: estrai a caso</button>';
  h += '<div class="scheda">' + (l.length ? l.map(function (x) {
    var tipo = (TIPI_DESIDERI.filter(function (t) { return t[0] === x.tipo; })[0] || ['', '✨'])[1].split(' ')[0];
    return '<div class="voceLista' + (x.fatto ? ' fatta' : '') + '"><button class="spunta' + (x.fatto ? ' on' : '') + '" data-spunta-des="' + esc(x.id) + '">' + (x.fatto ? '✓' : '') + '</button>' +
      '<div class="cosa" data-desiderio="' + esc(x.id) + '">' + tipo + ' ' + esc(x.testo) + (x.segreto ? ' 🤫' : '') +
      (x.nota ? '<div class="chi">' + esc(x.nota) + '</div>' : '') + '<div class="chi">di ' + esc(nome(x.creatoDa)) + (x.link ? ' · <a href="' + esc(x.link) + '" target="_blank" rel="noopener">link</a>' : '') + '</div></div></div>';
  }).join('') : '<div class="vuoto">Nessuna idea ancora.</div>') + '</div>';
  return h + '<button class="piu" data-azione="nuovoDesiderio">+</button>';
}
function moduloDesiderio(x) {
  x = x || {tipo: stato.filtroDesideri || 'posto', segreto: false};
  var e = Object.assign({}, x);
  apriFoglio('<h3>' + (x.id ? 'Modifica' : 'Nuova idea') + '</h3>' +
    '<label>Tipo</label><div class="chips" id="deTipo">' + TIPI_DESIDERI.map(function (t) { return '<button data-tipo="' + t[0] + '">' + t[1] + '</button>'; }).join('') + '</div>' +
    '<label>Cosa</label><input class="campo" id="deTesto" maxlength="200" placeholder="es. Weekend a Firenze, cena da…" value="' + esc(e.testo || '') + '">' +
    '<label>Nota</label><input class="campo" id="deNota" maxlength="500" placeholder="facoltativa" value="' + esc(e.nota || '') + '">' +
    '<label>Link</label><input class="campo" id="deLink" maxlength="500" inputmode="url" placeholder="https://…" value="' + esc(e.link || '') + '">' +
    '<label class="interruttore">Nascosto a ' + esc(nome(altro())) + ' (sorpresa) <input type="checkbox" id="deSegreto"' + (e.segreto ? ' checked' : '') + '></label>' +
    '<button class="bottone" id="deSalva" style="max-width:none;margin-top:16px">Salva</button>' +
    (x.id ? '<button class="bottone secondario" id="deElimina" style="max-width:none">Elimina</button>' : ''));
  function ev() { document.querySelectorAll('#deTipo button').forEach(function (b) { b.classList.toggle('on', b.dataset.tipo === e.tipo); }); }
  ev(); $('#deTipo').onclick = function (y) { var b = y.target.closest('button'); if (b) { e.tipo = b.dataset.tipo; ev(); } };
  $('#deSalva').onclick = function () {
    var t = $('#deTesto').value.trim(); if (!t) { avviso('Scrivi cosa'); return; }
    var link = $('#deLink').value.trim(); if (link && !/^https?:\/\//.test(link)) link = 'https://' + link;
    var rec = {tipo: e.tipo, testo: t, nota: $('#deNota').value.trim(), link: link, segreto: $('#deSegreto').checked, fatto: !!x.fatto};
    if (x.id) rec.id = x.id;
    chiudiFoglio(); salvaRecord('Desideri', 'desideri', rec, 'Salvato ✨');
  };
  if (x.id) $('#deElimina').onclick = function () { if (confirm('Eliminare?')) { chiudiFoglio(); eliminaRecord('Desideri', 'desideri', x.id); } };
}

/* Date importanti */
var TIPI_DATE = [['compleanno', '🎂 Compleanno'], ['anniversario', '💍 Anniversario'], ['scuola', '🎖️ Accademia / Scuola'], ['scadenza', '⏰ Scadenza'], ['altro', '⭐ Altro']];
function iconaData(t) { return (TIPI_DATE.filter(function (x) { return x[0] === t; })[0] || ['', '⭐'])[1].split(' ')[0]; }
function vDate() {
  var l = lista('date').map(function (x) { return {r: x, p: prossimaData(x)}; })
    .sort(function (a, b) { return (a.p ? a.p.giorni : 1e6) - (b.p ? b.p.giorni : 1e6); });
  var h = testa('Date importanti', 'Promemoria 7 giorni prima, il giorno prima e il giorno stesso', true);
  h += '<div class="scheda">' + (l.length ? l.map(function (x) {
    var anni = x.r.annuale && x.p ? x.p.data.getFullYear() - Number(x.r.data.slice(0, 4)) : 0;
    return '<div class="riga" data-data="' + esc(x.r.id) + '"><span style="font-size:22px">' + iconaData(x.r.tipo) + '</span><div class="cosa"><b>' + esc(x.r.titolo) +
      (anni > 0 ? ' <span class="tenue">· ' + (x.r.tipo === 'compleanno' ? anni + ' anni' : anni + '°') + '</span>' : '') + '</b><span class="tenue">' +
      (x.p ? esc(dataBella(ymd(x.p.data))) + ' · ' + esc(traGiorni(x.p.giorni)) : 'passata (' + esc(dataCorta(x.r.data)) + ')') + (x.r.annuale ? ' · ogni anno' : '') + '</span></div></div>';
  }).join('') : '<div class="vuoto">Nessuna data.</div>') + '</div>';
  return h + '<button class="piu" data-azione="nuovaData">+</button>';
}
function moduloData(x) {
  x = x || {tipo: 'compleanno', annuale: true, chi: 'E', data: ''};
  var e = Object.assign({}, x);
  apriFoglio('<h3>' + (x.id ? 'Modifica data' : 'Nuova data') + '</h3>' +
    '<label>Tipo</label><div class="chips" id="daTipo">' + TIPI_DATE.map(function (t) { return '<button data-tipo="' + t[0] + '">' + t[1] + '</button>'; }).join('') + '</div>' +
    '<label>Titolo</label><input class="campo" id="daTitolo" maxlength="120" placeholder="es. Compleanno di Federica, ingresso al 98° corso" value="' + esc(e.titolo || '') + '">' +
    '<label>Data</label><input class="campo" type="date" id="daData" value="' + esc(e.data) + '">' +
    '<label class="interruttore">Si ripete ogni anno <input type="checkbox" id="daAnnuale"' + (e.annuale ? ' checked' : '') + '></label>' +
    '<button class="bottone" id="daSalva" style="max-width:none;margin-top:16px">Salva</button>' +
    (x.id ? '<button class="bottone secondario" id="daElimina" style="max-width:none">Elimina</button>' : ''));
  function ev() { document.querySelectorAll('#daTipo button').forEach(function (b) { b.classList.toggle('on', b.dataset.tipo === e.tipo); }); }
  ev(); $('#daTipo').onclick = function (y) {
    var b = y.target.closest('button'); if (!b) return; e.tipo = b.dataset.tipo; ev();
    $('#daAnnuale').checked = e.tipo === 'compleanno' || e.tipo === 'anniversario';
  };
  $('#daSalva').onclick = function () {
    var t = $('#daTitolo').value.trim(), dt = $('#daData').value;
    if (!t || !dt) { avviso('Servono titolo e data'); return; }
    var rec = {tipo: e.tipo, titolo: t, data: dt, annuale: $('#daAnnuale').checked, chi: e.chi || 'E'};
    if (x.id) rec.id = x.id;
    chiudiFoglio(); salvaRecord('Date', 'date', rec, 'Data salvata 🎂');
  };
  if (x.id) $('#daElimina').onclick = function () { if (confirm('Eliminare questa data?')) { chiudiFoglio(); eliminaRecord('Date', 'date', x.id); } };
}

/* ---------- Io: dati personali e impostazioni ---------- */
var DOC_COMUNI = ['Carta d\'identità', 'Patente', 'Passaporto', 'Tessera sanitaria', 'Assicurazione auto', 'Revisione auto', 'Bollo auto', 'Certificato medico'];
var DOC_PER = {R: ['Tesserino militare (Aeronautica)', 'Idoneità al volo / visita medica'], F: ['Tessera di riconoscimento GdF', 'Visita medica']};
function badgeScadenza(s) {
  if (!s) return '';
  var g = giorniTra(new Date(), d(s));
  if (g < 0) return '<span class="stato-doc scaduto">scaduto</span>';
  if (g <= 60) return '<span class="stato-doc presto">' + (g === 0 ? 'oggi' : g + ' gg') + '</span>';
  return '<span class="stato-doc ok">valido</span>';
}
/* ================= novità 3.0 ================= */

/* ---------- cuori animati ---------- */
function cuori() {
  if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  var box = document.createElement('div'); box.className = 'cuori';
  for (var i = 0; i < 16; i++) {
    var c = document.createElement('span');
    c.textContent = ['🩷', '💗', '💕', '❤️'][i % 4];
    c.style.left = (5 + Math.random() * 90) + '%';
    c.style.animationDelay = (Math.random() * 0.6) + 's';
    c.style.fontSize = (18 + Math.random() * 18) + 'px';
    c.style.setProperty('--x', (Math.random() * 80 - 40) + 'px');
    box.appendChild(c);
  }
  document.body.appendChild(box);
  setTimeout(function () { box.remove(); }, 3200);
}

/* ---------- foto della Home ---------- */
function sceltaFotoHome() {
  var foto = [];
  lista('diario').forEach(function (r) { String(r.foto || '').split(',').filter(Boolean).forEach(function (f) { foto.push(f); }); });
  apriFoglio('<h3>📷 Foto della Home</h3><p class="tenue" style="font-size:14px">Scegli una foto vostra: la vedete tutti e due in cima alla Home.</p>' +
    '<label class="bottone" style="max-width:none;display:block;text-align:center">Scegli dal telefono<input type="file" accept="image/*" id="fhFile" hidden></label>' +
    (foto.length ? '<label>Oppure dal Diario</label><div class="griglia-foto">' + foto.slice(0, 30).map(function (f) {
      return '<img data-foto="' + esc(f) + '" data-scegli-foto="' + esc(f) + '" alt="">'; }).join('') + '</div>' : '') +
    (stato.dati.fotoHome ? '<button class="bottone secondario" id="fhTogli" style="max-width:none;margin-top:14px">Torna allo sfondo rosa</button>' : ''));
  caricaImmagini();
  function usa(id) { chiudiFoglio(); stato.dati.fotoHome = id; disegna(); api('impostazione', {chiave: 'fotoHome', valore: id}).then(function () { avviso('Foto della Home cambiata 🩷'); }).catch(function (x) { avviso(x.message); }); }
  document.querySelectorAll('[data-scegli-foto]').forEach(function (img) { img.onclick = function () { usa(img.dataset.scegliFoto); }; });
  $('#fhFile').onchange = function () {
    var f = this.files[0]; if (!f) return;
    avviso('Carico la foto…');
    riduciFoto(f).then(function (u) { return api('caricaFoto', {dataUrl: u}).then(function (x) { memFoto[x.id] = u; return x.id; }); }).then(usa).catch(function (x) { avviso(x.message); });
  };
  if ($('#fhTogli')) $('#fhTogli').onclick = function () { usa(''); };
}

/* ---------- meteo (Open-Meteo, senza chiavi) ---------- */
var CITTA = {R: {nome: 'Caserta', lat: 41.07, lon: 14.33}, F: {nome: 'L\'Aquila', lat: 42.35, lon: 13.40}};
function iconaMeteo(c) {
  return c === 0 ? '☀️' : c <= 2 ? '🌤️' : c === 3 ? '☁️' : c <= 48 ? '🌫️' : c <= 57 ? '🌦️' : c <= 67 ? '🌧️' : c <= 77 ? '❄️' : c <= 82 ? '🌧️' : c <= 86 ? '🌨️' : '⛈️';
}
function htmlMeteo() {
  var m = null; try { m = JSON.parse(leggi('meteo') || 'null'); } catch (e) {}
  if (!m || !m.R) return '';
  return '<div class="scheda meteo">' + ['R', 'F'].map(function (c) {
    var x = m[c];
    return '<div><span class="em">' + iconaMeteo(x.code) + '</span><b>' + Math.round(x.t) + '°</b><small>' + esc(CITTA[c].nome) + '<br>' + Math.round(x.min) + '° / ' + Math.round(x.max) + '°</small></div>';
  }).join('<i></i>') + '</div>';
}
var meteoInCorso = false;
function caricaMeteo() {
  var m = null; try { m = JSON.parse(leggi('meteo') || 'null'); } catch (e) {}
  if (meteoInCorso || (m && Date.now() - m.quando < 30 * 6e4)) return;
  meteoInCorso = true;
  fetch('https://api.open-meteo.com/v1/forecast?latitude=' + CITTA.R.lat + ',' + CITTA.F.lat + '&longitude=' + CITTA.R.lon + ',' + CITTA.F.lon +
    '&current=temperature_2m,weather_code&daily=temperature_2m_max,temperature_2m_min&timezone=Europe%2FRome&forecast_days=1')
    .then(function (r) { return r.json(); }).then(function (a) {
      var o = {quando: Date.now()};
      ['R', 'F'].forEach(function (c, i) { var x = a[i]; o[c] = {t: x.current.temperature_2m, code: x.current.weather_code, min: x.daily.temperature_2m_min[0], max: x.daily.temperature_2m_max[0]}; });
      scrivi('meteo', JSON.stringify(o));
      var box = $('#meteo'); if (box) box.innerHTML = htmlMeteo();
    }).catch(function () {}).finally(function () { meteoInCorso = false; });
}

/* ---------- giorni liberi in comune ---------- */
function impegnato(e) { return e.tipo !== 'insieme' && (e.esterno ? !/^(compleanno|festa|ferie)/i.test(e.titolo || '') : e.tipo === 'impegno'); }
function giornoLibero(g) {
  if (!calCollegato() || g < oggiYmd()) return false;
  var lim = ymd(new Date(Date.now() + 180 * 864e5)); if (g > lim) return false;
  return !lista('eventi').concat(lista('esterni')).some(function (e) { return e.inizio <= g && (e.fine || e.inizio) >= g && impegnato(e); });
}
function prossimiLiberi(n) {
  var l = [], x = new Date();
  for (var i = 0; i < 90 && l.length < n; i++) { var g = ymd(new Date(x.getFullYear(), x.getMonth(), x.getDate() + i)); if (giornoLibero(g)) l.push(g); }
  return l;
}
function cardLiberi() {
  if (!calCollegato()) return '';
  var c = (stato.dati && stato.dati.calendari) || {};
  var l = prossimiLiberi(4);
  var h = '<div class="scheda" data-vai="calendario"><div class="etichetta">Liberi tutti e due</div>';
  if (!(c.R && c.R.collegato && c.F && c.F.collegato)) h += '<div class="tenue" style="font-size:13px;margin-bottom:6px">Conta solo i calendari collegati: ' + esc(nome(c.R && c.R.collegato ? 'F' : 'R')) + ' non ha ancora collegato il suo.</div>';
  h += l.length ? '<div class="liberi">' + l.map(function (g) { var x = d(g); return '<span><b>' + x.getDate() + '</b>' + GS[(x.getDay() + 6) % 7] + ' ' + MESI[x.getMonth()].slice(0, 3) + '</span>'; }).join('') + '</div>'
    : '<div class="vuoto">Nessun giorno libero per tutti e due nei prossimi 3 mesi.</div>';
  return h + '</div>';
}

/* ---------- domanda del giorno ---------- */
function cardDomanda() {
  var D = (stato.dati.domande || {}).oggi; if (!D) return '';
  var h = '<div class="scheda domanda"><div class="etichetta">💬 Domanda del giorno</div><div class="testoDomanda">' + esc(D.domanda) + '</div>';
  if (!D.mia) {
    h += '<textarea class="campo" id="risposta" rows="2" maxlength="1000" placeholder="La tua risposta…"></textarea>' +
      '<button class="mini-bottone" data-azione="rispondi" style="margin-top:8px">Rispondi</button>' +
      '<div class="tenue" style="font-size:13px;margin-top:6px">' + (D.suaFatta ? esc(nome(altro())) + ' ha già risposto: rispondi per leggerla.' : 'Vedrai la risposta di ' + esc(nome(altro())) + ' dopo aver risposto.') + '</div>';
  } else {
    h += '<div class="risposte"><div><small>Tu</small>' + esc(D.mia) + '</div><div><small>' + esc(nome(altro())) + '</small>' +
      (D.sua ? esc(D.sua) : '<span class="tenue">Non ha ancora risposto…</span>') + '</div></div>';
  }
  return h + '</div>';
}
function rispondiDomanda() {
  var t = $('#risposta') ? $('#risposta').value.trim() : '';
  if (!t) { avviso('Scrivi la tua risposta'); return; }
  stato.dati.domande.oggi.mia = t; disegna();
  api('risposta', {testo: t}).then(function () { avviso('Risposta inviata 💬'); }).catch(function (x) { avviso(x.message); ricarica(); });
}
function vDomande() {
  var D = stato.dati.domande || {}, h = testa('Domande', 'Una al giorno, per conoscersi ancora', true);
  h += cardDomanda();
  var st = D.storico || [];
  h += '<button class="bottone secondario" data-azione="quizNuovo" style="max-width:none;margin:0 0 6px">🎯 Quanto mi conosci? Gioca</button>';
  h += '<div class="sezione-titolo">Le vostre risposte</div>';
  h += st.length ? st.map(function (x) {
    return '<div class="scheda domanda"><div class="tenue" style="font-size:13px">' + esc(dataBella(x.data, true)) + '</div><div class="testoDomanda">' + esc(x.domanda) + '</div>' +
      '<div class="risposte"><div><small>Riccardo</small>' + esc(x.R) + '</div><div><small>Federica</small>' + esc(x.F) + '</div></div></div>';
  }).join('') : '<div class="vuoto">Qui troverete le domande a cui avete risposto tutti e due.</div>';
  return h;
}

/* ---------- lettere a tempo ---------- */
function letteLette() { try { return JSON.parse(leggi('lette') || '[]'); } catch (e) { return []; } }
function lettereDaLeggere() { var l = letteLette(); return lista('lettere').filter(function (x) { return x.per === leggi('chi') && !x.chiusa && l.indexOf(x.id) < 0; }); }
function cardLettere() {
  var nuove = lettereDaLeggere(), chiuse = lista('lettere').filter(function (x) { return x.per === leggi('chi') && x.chiusa; })
    .sort(function (a, b) { return a.apri < b.apri ? -1 : 1; });
  if (nuove.length) return '<div class="scheda lettera-nuova" data-lettera="' + esc(nuove[0].id) + '"><span>💌</span><div><b>Hai una lettera da ' + esc(nome(nuove[0].da)) + '</b>' +
    '<div class="tenue">' + esc(nuove[0].titolo || 'Toccala per aprirla') + '</div></div></div>';
  if (chiuse.length) { var g = giorniTra(new Date(), d(chiuse[0].apri));
    return '<div class="scheda lettera-chiusa" data-vai="insieme/lettere"><span>🔒</span><div><b>Una lettera di ' + esc(nome(chiuse[0].da)) + '</b><div class="tenue">si apre ' + esc(traGiorni(g)) + '</div></div></div>'; }
  return '';
}
function vLettere() {
  var mio = leggi('chi'), lette = letteLette();
  var ricevute = lista('lettere').filter(function (x) { return x.per === mio; }), inviate = lista('lettere').filter(function (x) { return x.da === mio; });
  var h = testa('Lettere', 'Da aprire in un giorno speciale', true);
  h += '<div class="sezione-titolo">Per te</div><div class="scheda">' + (ricevute.length ? ricevute.map(function (x) {
    var g = giorniTra(new Date(), d(x.apri));
    return '<div class="riga" ' + (x.chiusa ? '' : 'data-lettera="' + esc(x.id) + '"') + '><span style="font-size:24px">' + (x.chiusa ? '🔒' : lette.indexOf(x.id) < 0 ? '💌' : '✉️') + '</span><div class="cosa"><b>' +
      esc(x.titolo || 'Lettera di ' + nome(x.da)) + '</b><span class="tenue">' + (x.chiusa ? 'si apre ' + esc(traGiorni(g)) + ' · ' + esc(dataBella(x.apri)) : 'da ' + esc(nome(x.da)) + ' · ' + esc(dataCorta(x.apri))) + '</span></div></div>';
  }).join('') : '<div class="vuoto">Nessuna lettera per ora.</div>') + '</div>';
  h += '<div class="sezione-titolo">Scritte da te</div><div class="scheda">' + (inviate.length ? inviate.map(function (x) {
    return '<div class="riga" data-lettera="' + esc(x.id) + '"><span style="font-size:24px">📮</span><div class="cosa"><b>' + esc(x.titolo || 'Lettera per ' + nome(x.per)) + '</b><span class="tenue">' +
      (x.apri > oggiYmd() ? esc(nome(x.per)) + ' potrà aprirla ' + esc(traGiorni(giorniTra(new Date(), d(x.apri)))) : 'già aperta da ' + esc(dataCorta(x.apri))) + '</span></div></div>';
  }).join('') : '<div class="vuoto">Scrivi una lettera a ' + esc(nome(altro())) + ': la potrà aprire solo dal giorno che scegli, per esempio il primo giorno di corso o il vostro anniversario.</div>') + '</div>';
  return h + '<button class="piu" data-azione="nuovaLettera">+</button>';
}
function apriLettera(x) {
  if (!x) return;
  if (x.chiusa) { avviso('Potrai aprirla ' + traGiorni(giorniTra(new Date(), d(x.apri)))); return; }
  var mia = x.da === leggi('chi');
  if (!mia) { var l = letteLette(); if (l.indexOf(x.id) < 0) { l.push(x.id); scrivi('lette', JSON.stringify(l)); cuori(); } }
  apriFoglio('<div class="carta-lettera"><div class="tenue" style="font-size:13px">' + (mia ? 'Per ' + esc(nome(x.per)) + ' · si apre il ' : 'Da ' + esc(nome(x.da)) + ' · ') + esc(dataBella(x.apri, true)) + '</div>' +
    (x.titolo ? '<h3>' + esc(x.titolo) + '</h3>' : '') + '<div class="testo-lettera">' + esc(x.testo || '').replace(/\n/g, '<br>') + '</div></div>' +
    (mia ? '<button class="bottone secondario" id="letElimina" style="max-width:none;margin-top:14px">Elimina la lettera</button>' : ''));
  if ($('#letElimina')) $('#letElimina').onclick = function () {
    if (!confirm('Eliminare questa lettera?')) return;
    chiudiFoglio(); stato.dati.lettere = lista('lettere').filter(function (y) { return y.id !== x.id; }); disegna();
    api('eliminaLettera', {id: x.id}).catch(function (e) { avviso(e.message); ricarica(); });
  };
  disegna();
}
function moduloLettera() {
  var dom = ymd(new Date(Date.now() + 864e5));
  apriFoglio('<h3>💌 Lettera per ' + esc(nome(altro())) + '</h3>' +
    '<label>Si potrà aprire dal</label><input class="campo" type="date" id="letApri" value="' + dom + '" min="' + oggiYmd() + '">' +
    '<label>Titolo (facoltativo)</label><input class="campo" id="letTitolo" maxlength="120" placeholder="es. Per il tuo primo giorno di corso">' +
    '<label>La lettera</label><textarea class="campo" id="letTesto" rows="9" maxlength="10000" placeholder="Scrivi quello che vuoi…"></textarea>' +
    '<p class="tenue" style="font-size:13px">' + esc(nome(altro())) + ' saprà che c\'è una lettera, ma potrà leggerla solo da quel giorno.</p>' +
    '<button class="bottone" id="letInvia" style="max-width:none">Spedisci</button>');
  $('#letInvia').onclick = function () {
    var l = {apri: $('#letApri').value, titolo: $('#letTitolo').value.trim(), testo: $('#letTesto').value.trim()};
    if (!l.testo) { avviso('La lettera è vuota'); return; }
    if (!l.apri) { avviso('Scegli la data'); return; }
    this.disabled = true; this.textContent = 'Spedisco…';
    api('lettera', {lettera: l}).then(function () { chiudiFoglio(); avviso('Lettera spedita 💌'); cuori(); })
      .catch(function (x) { avviso(x.message); $('#letInvia').disabled = false; $('#letInvia').textContent = 'Spedisci'; });
  };
}

/* ---------- spese ricorrenti e riepilogo ---------- */
function riepilogoCategorie(mese) {
  var per = {}, tot = 0;
  lista('spese').forEach(function (s) {
    if (String(s.data).slice(0, 7) !== mese || s.categoria === '🤝 Rimborso') return;
    var c = s.categoria || '✨ Altro'; per[c] = (per[c] || 0) + (Number(s.importo) || 0); tot += Number(s.importo) || 0;
  });
  var k = Object.keys(per).sort(function (a, b) { return per[b] - per[a]; });
  if (!k.length) return '';
  return '<div class="scheda"><div class="etichetta">Questo mese per categoria</div>' + k.map(function (c) {
    return '<div class="barra-cat"><span>' + esc(c) + '</span><b>' + euro(per[c]) + '</b><i style="width:' + Math.max(4, Math.round(per[c] / tot * 100)) + '%"></i></div>';
  }).join('') + '</div>';
}
function moduloRicorrente(r) {
  r = r || {pagatoDa: leggi('chi'), perChi: 'E', giorno: 1, attiva: true, categoria: '🔑 Affitto'};
  var x = Object.assign({}, r);
  function sc(campo, opz) { return '<div class="scelta" data-campo="' + campo + '">' + opz.map(function (o) { return '<button type="button" data-val="' + o[0] + '" class="' + (x[campo] === o[0] ? 'on' : '') + '">' + o[1] + '</button>'; }).join('') + '</div>'; }
  apriFoglio('<h3>🔁 Spesa che si ripete</h3>' +
    '<label>Cosa</label><input class="campo" id="rcDesc" maxlength="120" value="' + esc(x.descrizione || '') + '" placeholder="es. Affitto L\'Aquila">' +
    '<div class="due"><div><label>Importo (€)</label><input class="campo" id="rcImp" inputmode="decimal" value="' + esc(x.importo || '') + '"></div>' +
    '<div><label>Giorno del mese</label><input class="campo" id="rcGiorno" type="number" min="1" max="28" value="' + esc(x.giorno || 1) + '"></div></div>' +
    '<label>Pagata da</label>' + sc('pagatoDa', [['R', 'Riccardo'], ['F', 'Federica']]) +
    '<label>Per chi</label>' + sc('perChi', [['E', 'Tutti e due'], ['R', 'Riccardo'], ['F', 'Federica']]) +
    '<label>Categoria</label><div class="chips" id="rcCat">' + CAT_SPESE.map(function (c) { return '<button data-cat="' + esc(c) + '" class="' + (x.categoria === c ? 'on' : '') + '">' + esc(c) + '</button>'; }).join('') + '</div>' +
    (x.id ? '<label>Stato</label>' + sc('attiva', [[true, 'Attiva'], [false, 'In pausa']]) : '') +
    '<p class="tenue" style="font-size:13px">La aggiungo alle spese la mattina del giorno scelto, ogni mese.</p>' +
    '<button class="bottone" id="rcSalva" style="max-width:none">Salva</button>' + (x.id ? '<button class="bottone secondario" id="rcElimina" style="max-width:none;margin-top:10px">Elimina</button>' : ''));
  document.querySelectorAll('.foglio .scelta').forEach(function (g) {
    g.onclick = function (ev) { var b = ev.target.closest('button'); if (!b) return; var v = b.dataset.val; x[g.dataset.campo] = v === 'true' ? true : v === 'false' ? false : v;
      g.querySelectorAll('button').forEach(function (y) { y.classList.toggle('on', y === b); }); };
  });
  $('#rcCat').onclick = function (ev) { var b = ev.target.closest('button'); if (!b) return; x.categoria = b.dataset.cat; this.querySelectorAll('button').forEach(function (y) { y.classList.toggle('on', y === b); }); };
  $('#rcSalva').onclick = function () {
    var rec = {descrizione: $('#rcDesc').value.trim(), importo: $('#rcImp').value, giorno: Math.min(28, Math.max(1, Number($('#rcGiorno').value) || 1)),
      pagatoDa: x.pagatoDa, perChi: x.perChi, categoria: x.categoria, attiva: x.attiva !== false};
    if (!rec.descrizione || !Number(String(rec.importo).replace(',', '.'))) { avviso('Scrivi cosa e quanto'); return; }
    if (x.id) rec.id = x.id;
    chiudiFoglio(); salvaRecord('Ricorrenti', 'ricorrenti', rec, 'Salvata 🔁');
  };
  if ($('#rcElimina')) $('#rcElimina').onclick = function () { if (confirm('Eliminare questa spesa ricorrente?')) { chiudiFoglio(); eliminaRecord('Ricorrenti', 'ricorrenti', x.id); } };
}

/* ---------- desideri: estrai a caso ---------- */
function estraiDesiderio() {
  var f = stato.filtroDesideri;
  var l = lista('desideri').filter(function (x) { return !x.fatto && (!f || x.tipo === f); });
  if (!l.length) return;
  var x = l[Math.floor(Math.random() * l.length)];
  var tipo = (TIPI_DESIDERI.filter(function (t) { return t[0] === x.tipo; })[0] || ['', '✨'])[1];
  apriFoglio('<div class="centro"><div style="font-size:56px;margin:6px 0">🎲</div><div class="tenue">' + esc(tipo) + '</div><h3 style="margin:8px 0">' + esc(x.testo) + '</h3>' +
    (x.nota ? '<p class="tenue">' + esc(x.nota) + '</p>' : '') + (x.link ? '<p><a href="' + esc(x.link) + '" target="_blank" rel="noopener">Apri il link</a></p>' : '') +
    '<button class="bottone" id="estAncora" style="max-width:none">Estrai di nuovo</button></div>');
  $('#estAncora').onclick = function () { chiudiFoglio(); estraiDesiderio(); };
}

/* ---------- I nostri posti (città e locali) ---------- */
var CAT_POSTI = [['Pizza', '🍕'], ['Sushi', '🍣'], ['Fast food', '🍔'], ['Ristoranti', '🍝'], ['Poke', '🥗'], ['Dolci', '🍰'], ['Bar e caffè', '☕'], ['Altro', '🍴']];
function iconaCat(c) { return (CAT_POSTI.filter(function (x) { return x[0] === c; })[0] || ['', '🍴'])[1]; }
function cuoriVoto(v) { v = Math.round(Number(v) || 0); return v ? '<span class="voto">' + '❤️'.repeat(v) + '</span>' : ''; }
function vPosti() {
  var tab = stato.tabPosti || 'citta';
  var tutti = lista('posti');
  var citta = tutti.filter(function (x) { return x.tipo === 'citta' && x.stato !== 'provare'; });
  var locali = tutti.filter(function (x) { return x.tipo !== 'citta' && x.stato !== 'provare'; });
  var provare = tutti.filter(function (x) { return x.stato === 'provare'; });
  var h = testa('I nostri posti', 'Dove siamo stati e dove abbiamo mangiato', true);
  h += '<div class="scheda conta-posti"><div><b>' + citta.length + '</b>' + (citta.length === 1 ? 'città' : 'città') + '</div><i></i><div><b>' + locali.length + '</b>' + (locali.length === 1 ? 'locale' : 'locali') +
    '</div><i></i><div><b>' + provare.length + '</b>da provare</div></div>';
  h += '<div class="chips">' + [['citta', '🗺️ Città'], ['locali', '🍽️ Locali'], ['provare', '📌 Da provare']].map(function (t) {
    return '<button data-tab-posti="' + t[0] + '" class="' + (tab === t[0] ? 'on' : '') + '">' + t[1] + '</button>'; }).join('') + '</div>';
  if (tab === 'citta') {
    h += '<div class="scheda mappa-scheda"><div id="mappaPosti"></div></div>';
    citta.sort(function (a, b) { return String(b.data || '').localeCompare(String(a.data || '')) || String(a.nome).localeCompare(String(b.nome)); });
    h += '<div class="scheda">' + (citta.length ? citta.map(rigaPosto).join('') : '<div class="vuoto">Nessuna città ancora.</div>') + '</div>';
  } else if (tab === 'locali') {
    var f = stato.catPosti || '';
    var cats = CAT_POSTI.filter(function (c) { return locali.some(function (x) { return x.categoria === c[0]; }); });
    if (locali.length > 1) h += '<button class="bottone secondario" data-azione="doveMangiamo" style="max-width:none;margin:0 0 14px">🎲 Dove mangiamo stasera?</button>';
    h += '<div class="chips"><button data-cat-posti="" class="' + (!f ? 'on' : '') + '">Tutti</button>' + cats.map(function (c) {
      return '<button data-cat-posti="' + esc(c[0]) + '" class="' + (f === c[0] ? 'on' : '') + '">' + c[1] + ' ' + esc(c[0]) + '</button>'; }).join('') + '</div>';
    var gruppi = (f ? cats.filter(function (c) { return c[0] === f; }) : cats);
    var altri = locali.filter(function (x) { return !CAT_POSTI.some(function (c) { return c[0] === x.categoria; }); });
    if (!f && altri.length) gruppi = gruppi.concat([['__', '🍴']]);
    h += gruppi.length ? gruppi.map(function (c) {
      var l = c[0] === '__' ? altri : locali.filter(function (x) { return x.categoria === c[0]; });
      l.sort(function (a, b) { return (Number(b.voto) || 0) - (Number(a.voto) || 0) || String(a.nome).localeCompare(String(b.nome)); });
      return '<div class="sezione-titolo">' + c[1] + ' ' + esc(c[0] === '__' ? 'Altro' : c[0]) + ' · ' + l.length + '</div><div class="scheda">' + l.map(rigaPosto).join('') + '</div>';
    }).join('') : '<div class="scheda"><div class="vuoto">Nessun locale ancora.</div></div>';
  } else {
    h += '<div class="scheda">' + (provare.length ? provare.map(function (x) {
      return rigaPosto(x).replace('</div></div>', '</div><a class="mini-bottone" href="' + esc(linkMappe(x)) + '" target="_blank" rel="noopener" aria-label="Apri in Mappe">🗺️</a><button class="mini-bottone" data-ci-siamo="' + esc(x.id) + '">Ci siamo stati ✓</button></div>');
    }).join('') : '<div class="vuoto">Aggiungete i posti che volete provare con il +.</div>') + '</div>';
  }
  return h + '<button class="piu" data-azione="nuovoPosto">+</button>';
}
function rigaPosto(x) {
  var ic = x.tipo === 'citta' ? '📍' : iconaCat(x.categoria);
  var sotto = [x.tipo !== 'citta' && x.citta ? esc(x.citta) : '', x.data ? esc(meseAnno(x.data)) : '', x.nota ? esc(x.nota) : ''].filter(Boolean).join(' · ');
  return '<div class="riga" data-posto="' + esc(x.id) + '"><span style="font-size:22px">' + ic + '</span><div class="cosa"><b>' + esc(x.nome) + ' ' + cuoriVoto(x.voto) + '</b>' +
    (sotto ? '<span class="tenue">' + sotto + '</span>' : '') + '</div></div>';
}
function meseAnno(s) { var x = d(s); return MESI[x.getMonth()].slice(0, 3) + ' ' + x.getFullYear(); }
function moduloPosto(x) {
  var tab = stato.tabPosti || 'citta';
  x = x || {tipo: tab === 'citta' ? 'citta' : 'locale', stato: tab === 'provare' ? 'provare' : 'stati', categoria: stato.catPosti || '', citta: ''};
  var e = Object.assign({}, x);
  apriFoglio('<h3>' + (x.id ? 'Modifica' : 'Nuovo posto') + '</h3>' +
    '<div class="chips" id="poTipo"><button data-v="citta">🗺️ Città</button><button data-v="locale">🍽️ Locale</button></div>' +
    '<label>Nome</label><input class="campo" id="poNome" maxlength="120" placeholder="" value="' + esc(e.nome || '') + '">' +
    '<div id="poSoloLocale"><label>Che tipo di locale</label><div class="chips" id="poCat">' + CAT_POSTI.map(function (c) { return '<button data-v="' + esc(c[0]) + '">' + c[1] + ' ' + esc(c[0]) + '</button>'; }).join('') + '</div>' +
    '<label>Città</label><input class="campo" id="poCitta" maxlength="80" placeholder="es. Caserta" value="' + esc(e.citta || '') + '" list="poCitte">' +
    '<datalist id="poCitte">' + lista('posti').filter(function (p) { return p.tipo === 'citta'; }).map(function (p) { return '<option value="' + esc(p.nome) + '">'; }).join('') + '</datalist></div>' +
    '<label>Stato</label><div class="chips" id="poStato"><button data-v="stati">✓ Ci siamo stati</button><button data-v="provare">📌 Da provare</button></div>' +
    '<div id="poSoloStati"><label>Quando (facoltativo)</label><input class="campo" type="date" id="poData" value="' + esc(e.data || '') + '">' +
    '<label>Quanto ci è piaciuto</label><div class="cuori-voto" id="poVoto">' + [1, 2, 3, 4, 5].map(function (n) { return '<button data-v="' + n + '">❤️</button>'; }).join('') + '</div></div>' +
    '<label>Nota</label><input class="campo" id="poNota" maxlength="500" placeholder="es. la pizza col friariello, da tornarci" value="' + esc(e.nota || '') + '">' +
    (x.id ? '<a class="link-mappe" href="' + esc(linkMappe(x)) + '" target="_blank" rel="noopener">🗺️ Apri in Mappe</a>' : '') +
    '<button class="bottone" id="poSalva" style="max-width:none;margin-top:16px">Salva</button>' +
    (x.id ? '<button class="bottone secondario" id="poElimina" style="max-width:none">Elimina</button>' : ''));
  function ev() {
    document.querySelectorAll('#poTipo button').forEach(function (b) { b.classList.toggle('on', b.dataset.v === (e.tipo === 'citta' ? 'citta' : 'locale')); });
    document.querySelectorAll('#poCat button').forEach(function (b) { b.classList.toggle('on', b.dataset.v === e.categoria); });
    document.querySelectorAll('#poStato button').forEach(function (b) { b.classList.toggle('on', b.dataset.v === (e.stato === 'provare' ? 'provare' : 'stati')); });
    document.querySelectorAll('#poVoto button').forEach(function (b) { b.classList.toggle('on', Number(b.dataset.v) <= (Number(e.voto) || 0)); });
    $('#poSoloLocale').hidden = e.tipo === 'citta';
    $('#poSoloStati').hidden = e.stato === 'provare';
    $('#poNome').placeholder = e.tipo === 'citta' ? 'es. Firenze' : 'es. Pepe in Grani';
  }
  ev();
  function scelta(id, k) { $(id).onclick = function (y) { var b = y.target.closest('button'); if (!b) return; e[k] = k === 'voto' ? (Number(b.dataset.v) === Number(e.voto) ? 0 : Number(b.dataset.v)) : b.dataset.v; ev(); }; }
  scelta('#poTipo', 'tipo'); scelta('#poCat', 'categoria'); scelta('#poStato', 'stato'); scelta('#poVoto', 'voto');
  $('#poSalva').onclick = function () {
    var n = $('#poNome').value.trim(); if (!n) { avviso('Scrivi il nome'); return; }
    var rec = {tipo: e.tipo === 'citta' ? 'citta' : 'locale', nome: n, nota: $('#poNota').value.trim(), stato: e.stato === 'provare' ? 'provare' : 'stati',
      categoria: e.tipo === 'citta' ? '' : (e.categoria || 'Altro'), citta: e.tipo === 'citta' ? '' : $('#poCitta').value.trim(),
      data: e.stato === 'provare' ? '' : $('#poData').value, voto: e.stato === 'provare' ? 0 : (Number(e.voto) || 0)};
    if (x.id) rec.id = x.id;
    chiudiFoglio();
    var serveCoord = rec.tipo === 'citta' && (!x.id || x.nome !== n || !x.lat);
    (serveCoord ? cercaCoord(n) : Promise.resolve(null)).then(function (c) {
      if (c) { rec.lat = c.lat; rec.lon = c.lon; }
      salvaRecord('Posti', 'posti', rec, rec.stato === 'provare' ? 'Aggiunto ai posti da provare 📌' : 'Salvato 📍');
    });
  };
  if (x.id) $('#poElimina').onclick = function () { if (confirm('Eliminare ' + x.nome + '?')) { chiudiFoglio(); eliminaRecord('Posti', 'posti', x.id); } };
}
function cercaCoord(nome) {
  return fetch('https://geocoding-api.open-meteo.com/v1/search?count=1&language=it&name=' + encodeURIComponent(nome))
    .then(function (r) { return r.json(); }).then(function (j) { var g = j.results && j.results[0]; return g ? {lat: Math.round(g.latitude * 100) / 100, lon: Math.round(g.longitude * 100) / 100} : null; })
    .catch(function () { return null; });
}
function doveMangiamo() {
  var f = stato.catPosti || '';
  var l = lista('posti').filter(function (x) { return x.tipo !== 'citta' && x.stato !== 'provare' && (!f || x.categoria === f); });
  if (!l.length) return;
  // I locali con voto più alto escono più spesso.
  var pesi = l.map(function (x) { return 1 + (Number(x.voto) || 2); }), tot = pesi.reduce(function (a, b) { return a + b; }, 0), r = Math.random() * tot, i = 0;
  while (r > pesi[i]) { r -= pesi[i]; i++; }
  var x = l[i];
  apriFoglio('<div class="centro"><div style="font-size:56px;margin:6px 0">' + iconaCat(x.categoria) + '</div><div class="tenue">' + esc(x.categoria || '') + (x.citta ? ' · ' + esc(x.citta) : '') + '</div>' +
    '<h3 style="margin:8px 0">' + esc(x.nome) + '</h3>' + cuoriVoto(x.voto) + (x.nota ? '<p class="tenue">' + esc(x.nota) + '</p>' : '') +
    '<a class="link-mappe" href="' + esc(linkMappe(x)) + '" target="_blank" rel="noopener">🗺️ Apri in Mappe</a>' +
    '<button class="bottone" id="dmAncora" style="max-width:none;margin-top:12px">Estrai di nuovo</button></div>');
  $('#dmAncora').onclick = function () { chiudiFoglio(); doveMangiamo(); };
}
var mappaPosti = null, leafletPronto = null;
function caricaLeaflet() {
  if (window.L) return Promise.resolve();
  if (leafletPronto) return leafletPronto;
  var css = document.createElement('link'); css.rel = 'stylesheet'; css.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css'; document.head.appendChild(css);
  leafletPronto = new Promise(function (ok, ko) {
    var s = document.createElement('script'); s.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js'; s.onload = ok; s.onerror = function () { leafletPronto = null; ko(); }; document.head.appendChild(s);
  });
  return leafletPronto;
}
function disegnaMappa() {
  var box = $('#mappaPosti'); if (!box) return;
  var punti = lista('posti').filter(function (x) { return x.tipo === 'citta' && x.stato !== 'provare' && x.lat && x.lon; });
  caricaLeaflet().then(function () {
    if (!document.body.contains(box)) return;
    if (mappaPosti) { mappaPosti.remove(); mappaPosti = null; }
    var scuro = window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches;
    mappaPosti = L.map(box, {zoomControl: false, attributionControl: true});
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',
      {maxZoom: 18, className: scuro ? 'tiles-scure' : '', attribution: '© OpenStreetMap'}).addTo(mappaPosti);
    var b = [];
    punti.forEach(function (p) {
      var ll = [Number(p.lat), Number(p.lon)]; b.push(ll);
      L.marker(ll, {icon: L.divIcon({className: 'pin-posto', html: '🩷', iconSize: [26, 26], iconAnchor: [13, 13]})})
        .addTo(mappaPosti).bindPopup('<b>' + esc(p.nome) + '</b>' + (p.data ? '<br>' + esc(meseAnno(p.data)) : '') + (function () { var n = lista('diario').filter(function (r) { return r.posto === p.id; }).length; return '<br><button class="link" style="margin:4px 0 0;padding:0" data-citta="' + esc(p.id) + '">' + (n ? plur(n, 'ricordo', 'ricordi') + ' e foto' : 'Apri') + ' ›</button>'; })());
    });
    if (b.length > 1) mappaPosti.fitBounds(b, {padding: [24, 24], maxZoom: 9});
    else mappaPosti.setView(b[0] || [41.9, 12.5], b.length ? 8 : 5);
  }).catch(function () { box.innerHTML = '<div class="vuoto" style="padding:40px 0">La mappa non si è caricata. Riprova con la connessione.</div>'; });
}

/* ================= novità 3.2 ================= */

/* ---------- apri in Mappe ---------- */
function linkMappe(x) {
  var q = String(x.nome) + (x.tipo !== 'citta' && x.citta ? ', ' + x.citta : '');
  return 'https://maps.apple.com/?q=' + encodeURIComponent(q);
}

/* ---------- scheda di una città: ricordi, foto e locali ---------- */
function schedaCitta(c) {
  if (!c) return;
  var ricordi = lista('diario').filter(function (r) { return r.posto === c.id; }).sort(function (a, b) { return a.data < b.data ? 1 : -1; });
  var foto = [];
  ricordi.forEach(function (r) { String(r.foto || '').split(',').filter(Boolean).forEach(function (f) { foto.push(f); }); });
  var nomeL = String(c.nome).toLowerCase();
  var locali = lista('posti').filter(function (p) { return p.tipo !== 'citta' && String(p.citta || '').toLowerCase() === nomeL; });
  apriFoglio('<h3>📍 ' + esc(c.nome) + ' ' + cuoriVoto(c.voto) + '</h3>' +
    '<p class="tenue" style="margin-top:0">' + (c.data ? 'Ci siete stati a ' + esc(meseAnno(c.data)) : 'Ci siete stati') + (c.nota ? ' · ' + esc(c.nota) : '') + '</p>' +
    (foto.length ? '<div class="griglia-foto">' + foto.slice(0, 24).map(function (f) { return '<img data-foto="' + esc(f) + '" data-apri-foto="' + esc(f) + '" alt="">'; }).join('') + '</div>' : '') +
    (ricordi.length ? '<label>Ricordi</label>' + ricordi.map(function (r) { return '<div class="riga" data-vai-ricordo="' + esc(r.id) + '"><span style="font-size:20px">📖</span><div class="cosa"><b>' + esc(r.titolo || 'Un ricordo') + '</b><span class="tenue">' + esc(dataBella(r.data, true)) + '</span></div></div>'; }).join('')
      : '<p class="tenue" style="font-size:14px">Nessun ricordo collegato. Nel Diario, quando aggiungete un ricordo, scegliete "' + esc(c.nome) + '" in "Dove" e le foto compariranno qui.</p>') +
    (locali.length ? '<label>Dove avete mangiato</label>' + locali.map(function (p) { return '<div class="riga"><span style="font-size:20px">' + iconaCat(p.categoria) + '</span><div class="cosa"><b>' + esc(p.nome) + ' ' + cuoriVoto(p.voto) + '</b></div></div>'; }).join('') : '') +
    '<div class="due-bottoni"><a class="bottone secondario" href="' + esc(linkMappe(c)) + '" target="_blank" rel="noopener">🗺️ Apri in Mappe</a><button class="bottone secondario" id="ciModifica">✏️ Modifica</button></div>');
  caricaImmagini();
  $('#ciModifica').onclick = function () { chiudiFoglio(); moduloPosto(c); };
  document.querySelectorAll('[data-apri-foto]').forEach(function (i) { i.onclick = function () { if (i.src) apriFotoGrande(i.src); }; });
  document.querySelectorAll('[data-vai-ricordo]').forEach(function (r) { r.onclick = function () { chiudiFoglio(); vai('insieme', 'diario'); moduloRicordo(trova('diario', r.dataset.vaiRicordo)); }; });
}

/* ---------- sono arrivato/a ---------- */
function sonoArrivato() {
  var mio = leggi('chi'), parola = mio === 'F' ? 'arrivata' : 'arrivato';
  var posti = ['a casa', 'a Caserta', 'a L\'Aquila', mio === 'F' ? 'a scuola' : 'in Accademia', 'in stazione', 'al lavoro'];
  apriFoglio('<h3>🏠 Sono ' + parola + '</h3><p class="tenue" style="margin-top:0">' + esc(nome(altro())) + ' riceve subito una notifica.</p>' +
    '<div class="arrivi">' + posti.map(function (p) { return '<button data-dove="' + esc(p.replace(/^(a|in|al) /, '')) + '" data-frase="' + esc(p) + '">' + esc(p.charAt(0).toUpperCase() + p.slice(1)) + '</button>'; }).join('') + '</div>' +
    '<label>Oppure scrivi dove</label><input class="campo" id="arDove" maxlength="60" placeholder="es. dai miei">' +
    '<button class="bottone" id="arInvia" style="max-width:none;margin-top:14px">Avvisa ' + esc(nome(altro())) + '</button>');
  function invia(dove) {
    chiudiFoglio(); cuori();
    api('arrivato', {dove: dove}).then(function () { avviso(nome(altro()) + ' sa che sei ' + parola + ' 🩷'); }).catch(function (e) { avviso(e.message); });
  }
  document.querySelectorAll('.arrivi button').forEach(function (b) { b.onclick = function () { invia(b.dataset.dove); }; });
  $('#arInvia').onclick = function () { invia($('#arDove').value.trim()); };
}

/* ---------- note vocali ---------- */
var registrazione = null;
function registraVoce() {
  if (!navigator.mediaDevices || !window.MediaRecorder) { avviso('Questo telefono non permette di registrare dall\'app'); return; }
  navigator.mediaDevices.getUserMedia({audio: true}).then(function (flusso) {
    var tipo = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'].filter(function (t) { return MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(t); })[0];
    var rec = tipo ? new MediaRecorder(flusso, {mimeType: tipo}) : new MediaRecorder(flusso);
    var pezzi = [], inizio = Date.now(), annullata = false, timer;
    registrazione = rec;
    apriFoglio('<div class="centro"><div class="mic-on">🎙️</div><div class="tempo-voce" id="voTempo">0:00</div><p class="tenue">Sto registrando per ' + esc(nome(altro())) + ' (massimo 2 minuti)</p>' +
      '<button class="bottone" id="voInvia" style="max-width:none">Invia</button><button class="bottone secondario" id="voAnnulla" style="max-width:none">Annulla</button></div>');
    $('.velo').onclick = null;
    function fine() { clearInterval(timer); flusso.getTracks().forEach(function (t) { t.stop(); }); registrazione = null; }
    rec.ondataavailable = function (e) { if (e.data && e.data.size) pezzi.push(e.data); };
    rec.onstop = function () {
      fine();
      if (annullata) return;
      var blob = new Blob(pezzi, {type: rec.mimeType || tipo || 'audio/mp4'});
      if (blob.size < 1500) { avviso('Registrazione troppo corta'); return; }
      inviaVoce(blob);
    };
    timer = setInterval(function () {
      var s = Math.floor((Date.now() - inizio) / 1000); var el = $('#voTempo'); if (el) el.textContent = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
      if (s >= 120 && rec.state === 'recording') { chiudiFoglio(); rec.stop(); }
    }, 250);
    rec.start();
    $('#voInvia').onclick = function () { chiudiFoglio(); if (rec.state === 'recording') rec.stop(); };
    $('#voAnnulla').onclick = function () { annullata = true; chiudiFoglio(); if (rec.state === 'recording') rec.stop(); else fine(); };
  }).catch(function () { avviso('Serve il permesso del microfono: Impostazioni → Safari → Microfono'); });
}
function inviaVoce(blob) {
  var tmp = {id: 'tmp' + Date.now(), chi: leggi('chi'), testo: '', ts: new Date().toISOString(), cuore: '', audio: 'inviando'};
  stato.dati.pensieri = [tmp].concat(lista('pensieri')); disegna();
  var fr = new FileReader();
  fr.onload = function () {
    var url = fr.result;
    api('caricaAudio', {dataUrl: url}).then(function (x) { memFoto[x.id] = url; tmp.audio = x.id; return api('inviaPensiero', {audio: x.id}); })
      .then(function () { avviso('Nota vocale inviata a ' + nome(altro()) + ' 🩷'); })
      .catch(function (e) { avviso(e.message); stato.dati.pensieri = lista('pensieri').filter(function (p) { return p !== tmp; }); disegna(); });
  };
  fr.readAsDataURL(blob);
}
var audioInCorso = null;
function suonaVoce(btn) {
  var id = btn.dataset.audio;
  if (!id || id === 'inviando') return;
  if (audioInCorso) { var era = audioInCorso.id; audioInCorso.a.pause(); audioInCorso.btn.classList.remove('suona'); audioInCorso = null; if (era === id) return; }
  btn.classList.add('carica-voce');
  prendiFoto(id).then(function (u) {
    var p = u.split(','), m = /data:([^;]+)/.exec(p[0]), bin = atob(p[1]), arr = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    var a = new Audio(URL.createObjectURL(new Blob([arr], {type: m ? m[1] : 'audio/mp4'})));
    btn.classList.remove('carica-voce'); btn.classList.add('suona');
    audioInCorso = {id: id, a: a, btn: btn};
    a.onended = function () { btn.classList.remove('suona'); audioInCorso = null; };
    return a.play();
  }).catch(function () { btn.classList.remove('carica-voce', 'suona'); audioInCorso = null; avviso('Non riesco a riprodurre la nota vocale'); });
}

/* ---------- salvadanaio ---------- */
function versatoPer(id) {
  var t = {tot: 0, R: 0, F: 0};
  lista('versamenti').forEach(function (v) { if (v.obiettivoId === id) { var n = Number(v.importo) || 0; t.tot += n; t[v.creatoDa === 'F' ? 'F' : 'R'] += n; } });
  return t;
}
function vSalvadanaio() {
  var h = testa('Salvadanaio', 'Risparmiare insieme per le cose belle', true);
  var ob = lista('obiettivi').slice().sort(function (a, b) { return (a.chiuso ? 1 : 0) - (b.chiuso ? 1 : 0) || String(a.scadenza || '9').localeCompare(String(b.scadenza || '9')); });
  var tot = 0; ob.forEach(function (o) { if (!o.chiuso) tot += versatoPer(o.id).tot; });
  if (ob.length) h += '<div class="scheda centro"><div class="etichetta">Messi da parte</div><div class="numero-grande">' + euro(tot) + '</div></div>';
  h += ob.length ? ob.map(function (o) {
    var v = versatoPer(o.id), meta = Number(o.obiettivo) || 0, perc = meta ? Math.min(100, Math.round(v.tot / meta * 100)) : 0;
    var sotto = '';
    if (meta && v.tot >= meta) sotto = 'Obiettivo raggiunto! 🎉';
    else if (meta && o.scadenza) {
      var gg = giorniTra(new Date(), d(o.scadenza)), mesi = Math.max(1, Math.ceil(gg / 30.4));
      sotto = gg >= 0 ? 'Mancano ' + euro(meta - v.tot) + ' · circa ' + euro((meta - v.tot) / mesi) + ' al mese fino al ' + dataBella(o.scadenza, true) : 'Scaduto il ' + dataBella(o.scadenza, true);
    } else if (meta) sotto = 'Mancano ' + euro(meta - v.tot);
    return '<div class="scheda salvadanaio' + (o.chiuso ? ' chiuso' : '') + '" data-obiettivo="' + esc(o.id) + '"><div class="sd-testa"><span class="sd-em">' + esc(o.emoji || '🐷') + '</span><div class="cosa"><b>' + esc(o.titolo) + '</b>' +
      '<span class="tenue">' + euro(v.tot) + (meta ? ' di ' + euro(meta) : '') + '</span></div>' + (meta ? '<b class="sd-perc">' + perc + '%</b>' : '') + '</div>' +
      (meta ? '<div class="sd-barra"><i style="width:' + perc + '%"></i></div>' : '') +
      '<div class="sd-piede"><span class="tenue">' + esc(sotto) + '</span></div>' +
      '<div class="sd-chi"><span><i class="pallino p-R"></i>Riccardo ' + euro(v.R) + '</span><span><i class="pallino p-F"></i>Federica ' + euro(v.F) + '</span></div>' +
      (o.chiuso ? '' : '<button class="mini-bottone" data-versa="' + esc(o.id) + '">+ Metti da parte</button>') + '</div>';
  }).join('') : '<div class="scheda vuoto">Create il primo obiettivo con il +: la casa a L\'Aquila, il prossimo viaggio, un regalo…</div>';
  return h + '<button class="piu" data-azione="nuovoObiettivo">+</button>';
}
function moduloObiettivo(o) {
  o = o || {emoji: '🐷'};
  var emo = ['🐷', '🏠', '✈️', '🎁', '💍', '🚗', '🎄', '🏖️'], e = o.emoji || '🐷';
  apriFoglio('<h3>' + (o.id ? 'Modifica obiettivo' : 'Nuovo obiettivo') + '</h3>' +
    '<div class="chips" id="obEm">' + emo.map(function (x) { return '<button data-v="' + x + '">' + x + '</button>'; }).join('') + '</div>' +
    '<label>Per cosa</label><input class="campo" id="obTitolo" maxlength="80" placeholder="es. Casa a L\'Aquila" value="' + esc(o.titolo || '') + '">' +
    '<label>Quanto vi serve (€)</label><input class="campo" id="obMeta" inputmode="decimal" placeholder="es. 1200" value="' + esc(o.obiettivo || '') + '">' +
    '<label>Entro quando (facoltativo)</label><input class="campo" type="date" id="obData" value="' + esc(o.scadenza || '') + '">' +
    (o.id ? '<label class="interruttore">Obiettivo completato <input type="checkbox" id="obChiuso"' + (o.chiuso ? ' checked' : '') + '></label>' : '') +
    '<button class="bottone" id="obSalva" style="max-width:none;margin-top:16px">Salva</button>' +
    (o.id ? '<button class="bottone secondario" id="obElimina" style="max-width:none">Elimina</button>' : ''));
  function ev() { document.querySelectorAll('#obEm button').forEach(function (b) { b.classList.toggle('on', b.dataset.v === e); }); }
  ev(); $('#obEm').onclick = function (y) { var b = y.target.closest('button'); if (b) { e = b.dataset.v; ev(); } };
  $('#obSalva').onclick = function () {
    var t = $('#obTitolo').value.trim(); if (!t) { avviso('Scrivi per cosa risparmiate'); return; }
    var rec = {titolo: t, emoji: e, obiettivo: Number(String($('#obMeta').value).replace(',', '.')) || 0, scadenza: $('#obData').value, chiuso: o.id ? $('#obChiuso').checked : false};
    if (o.id) rec.id = o.id;
    chiudiFoglio(); salvaRecord('Obiettivi', 'obiettivi', rec, 'Salvato 🐷');
  };
  if (o.id) $('#obElimina').onclick = function () { if (confirm('Eliminare l\'obiettivo e tutti i suoi movimenti?')) { chiudiFoglio(); stato.dati.versamenti = lista('versamenti').filter(function (v) { return v.obiettivoId !== o.id; }); eliminaRecord('Obiettivi', 'obiettivi', o.id); } };
}
function moduloVersamento(o) {
  var segno = 1;
  apriFoglio('<h3>' + esc(o.emoji || '🐷') + ' ' + esc(o.titolo) + '</h3>' +
    '<div class="chips" id="veSegno"><button data-v="1" class="on">➕ Metto da parte</button><button data-v="-1">➖ Prendo</button></div>' +
    '<label>Quanto (€)</label><input class="campo" id="veImporto" inputmode="decimal" placeholder="es. 50">' +
    '<label>Nota (facoltativa)</label><input class="campo" id="veNota" maxlength="200" placeholder="es. stipendio di dicembre">' +
    '<button class="bottone" id="veSalva" style="max-width:none;margin-top:16px">Salva</button>' +
    '<button class="bottone secondario" id="veStorico" style="max-width:none">Movimenti e modifica</button>');
  $('#veSegno').onclick = function (y) { var b = y.target.closest('button'); if (!b) return; segno = Number(b.dataset.v); document.querySelectorAll('#veSegno button').forEach(function (x) { x.classList.toggle('on', x === b); }); };
  $('#veSalva').onclick = function () {
    var n = Number(String($('#veImporto').value).replace(',', '.')); if (!(n > 0)) { avviso('Scrivi quanto'); return; }
    chiudiFoglio(); if (segno > 0) cuori();
    salvaRecord('Versamenti', 'versamenti', {obiettivoId: o.id, importo: segno * n, data: oggiYmd(), nota: $('#veNota').value.trim()}, segno > 0 ? 'Messi da parte ' + euro(n) + ' 🐷' : 'Segnato');
  };
  $('#veStorico').onclick = function () { schedaObiettivo(o); };
  setTimeout(function () { var i = $('#veImporto'); if (i) i.focus(); }, 50);
}
function schedaObiettivo(o) {
  var l = lista('versamenti').filter(function (v) { return v.obiettivoId === o.id; }).sort(function (a, b) { return a.data < b.data ? 1 : -1; });
  apriFoglio('<h3>' + esc(o.emoji || '🐷') + ' ' + esc(o.titolo) + '</h3>' +
    (l.length ? l.map(function (v) {
      return '<div class="riga"><i class="pallino p-' + (v.creatoDa === 'F' ? 'F' : 'R') + '"></i><div class="cosa"><b>' + (Number(v.importo) < 0 ? '−' : '+') + euro(Math.abs(v.importo)) + '</b><span class="tenue">' +
        esc(nome(v.creatoDa)) + ' · ' + esc(dataBella(v.data, true)) + (v.nota ? ' · ' + esc(v.nota) : '') + '</span></div>' +
        (v.creatoDa === leggi('chi') ? '<button class="mini-bottone" data-togli-versamento="' + esc(v.id) + '">Elimina</button>' : '') + '</div>';
    }).join('') : '<div class="vuoto">Nessun movimento ancora.</div>') +
    '<button class="bottone secondario" id="sdModifica" style="max-width:none;margin-top:14px">✏️ Modifica obiettivo</button>');
  $('#sdModifica').onclick = function () { moduloObiettivo(o); };
  document.querySelectorAll('[data-togli-versamento]').forEach(function (b) { b.onclick = function () { if (confirm('Eliminare questo movimento?')) { chiudiFoglio(); eliminaRecord('Versamenti', 'versamenti', b.dataset.togliVersamento); } }; });
}

/* ---------- un anno fa oggi ---------- */
function cardAnnoFa() {
  var oggi = new Date(), md = oggiYmd().slice(5), anno = oggi.getFullYear(), trovati = [];
  lista('diario').forEach(function (r) { if (r.data && r.data.slice(5) === md && Number(r.data.slice(0, 4)) < anno) trovati.push({anni: anno - Number(r.data.slice(0, 4)), titolo: r.titolo || 'Un ricordo', testo: r.testo, foto: String(r.foto || '').split(',').filter(Boolean)[0], vai: 'insieme/diario', peso: 3}); });
  lista('posti').forEach(function (p) { if (p.data && p.data.slice(5) === md && Number(p.data.slice(0, 4)) < anno) trovati.push({anni: anno - Number(p.data.slice(0, 4)), titolo: (p.tipo === 'citta' ? 'Eravate a ' : 'Avete mangiato da ') + p.nome, vai: 'insieme/posti', peso: 2}); });
  lista('eventi').forEach(function (e) {
    if (e.tipo !== 'insieme' || !e.inizio) return;
    for (var a = Number(e.inizio.slice(0, 4)); a < anno; a++) { var g = a + '-' + md; if (g >= e.inizio && g <= (e.fine || e.inizio)) trovati.push({anni: anno - a, titolo: 'Eravate insieme: ' + (e.titolo || ''), vai: 'calendario', peso: 1}); }
  });
  lista('pensieri').forEach(function (p) { var g = ymd(new Date(p.ts)); if (g.slice(5) === md && Number(g.slice(0, 4)) < anno && p.testo) trovati.push({anni: anno - Number(g.slice(0, 4)), titolo: nome(p.chi) + ' scriveva: “' + p.testo.slice(0, 120) + '”', vai: 'pensieri', peso: 0}); });
  if (!trovati.length) return '';
  trovati.sort(function (a, b) { return b.peso - a.peso || a.anni - b.anni; });
  var x = trovati[0];
  return '<div class="scheda anno-fa" data-vai="' + x.vai + '">' + (x.foto ? '<img data-foto="' + esc(x.foto) + '" alt="">' : '') +
    '<div><div class="etichetta">' + (x.anni === 1 ? 'Un anno fa oggi' : x.anni + ' anni fa oggi') + '</div><b>' + esc(x.titolo) + '</b>' +
    (x.testo ? '<div class="tenue">' + esc(String(x.testo).slice(0, 90)) + '</div>' : '') + (trovati.length > 1 ? '<div class="tenue" style="font-size:12px">e altri ' + (trovati.length - 1) + ' ricordi di questo giorno</div>' : '') + '</div></div>';
}

/* ---------- il nostro anno ---------- */
function anniConDati() {
  var a = {}, ora = new Date().getFullYear();
  a[ora] = 1;
  lista('diario').concat(lista('posti')).forEach(function (x) { if (x.data) a[x.data.slice(0, 4)] = 1; });
  return Object.keys(a).map(Number).filter(function (x) { return x >= 2023 && x <= ora; }).sort(function (x, y) { return y - x; });
}
function vAnno() {
  var anni = anniConDati(), A = stato.annoScelto || anni[0], S = String(A);
  var inAnno = function (s) { return s && String(s).slice(0, 4) === S; };
  var citta = lista('posti').filter(function (p) { return p.tipo === 'citta' && p.stato !== 'provare' && inAnno(p.data); });
  var locali = lista('posti').filter(function (p) { return p.tipo !== 'citta' && p.stato !== 'provare' && inAnno(p.data); });
  var ricordi = lista('diario').filter(function (r) { return inAnno(r.data); });
  var foto = []; ricordi.forEach(function (r) { String(r.foto || '').split(',').filter(Boolean).forEach(function (f) { foto.push(f); }); });
  var giorniInsieme = {};
  lista('eventi').forEach(function (e) {
    if (e.tipo !== 'insieme' || !e.inizio) return;
    for (var x = d(e.inizio), f = d(e.fine || e.inizio); x <= f; x = new Date(x.getFullYear(), x.getMonth(), x.getDate() + 1)) if (x.getFullYear() === A) giorniInsieme[ymd(x)] = 1;
  });
  var viaggi = lista('viaggi').filter(function (v) { return inAnno(v.inizio); });
  var pens = lista('pensieri').filter(function (p) { return inAnno(ymd(new Date(p.ts))); });
  var cuoriN = pens.filter(function (p) { return p.cuore; }).length;
  var spese = 0; lista('spese').forEach(function (s) { if (inAnno(s.data) && s.perChi === 'E') spese += Number(s.importo) || 0; });
  var risp = ((stato.dati.domande || {}).storico || []).filter(function (x) { return inAnno(x.data); }).length;
  var lettere = lista('lettere').filter(function (l) { return inAnno(l.creato); }).length;
  var risparmio = 0; lista('versamenti').forEach(function (v) { if (inAnno(v.data)) risparmio += Number(v.importo) || 0; });
  var catTop = {}; locali.forEach(function (p) { catTop[p.categoria] = (catTop[p.categoria] || 0) + 1; });
  var top = Object.keys(catTop).sort(function (a, b) { return catTop[b] - catTop[a]; })[0];
  var inizio = d(stato.dati.inizio), fineA = A < new Date().getFullYear() ? new Date(A, 11, 31) : new Date();
  var totGiorni = giorniTra(inizio, fineA);
  var c = [];
  c.push(['🩷', totGiorni.toLocaleString('it-IT'), 'giorni insieme ' + (A < new Date().getFullYear() ? 'a fine ' + A : 'fino a oggi')]);
  if (Object.keys(giorniInsieme).length) c.push(['📅', Object.keys(giorniInsieme).length, 'giorni passati vicini nel ' + A]);
  if (citta.length) c.push(['🗺️', citta.length, (citta.length === 1 ? 'città' : 'città') + ' visitate: ' + citta.map(function (x) { return x.nome; }).join(', ')]);
  if (viaggi.length) c.push(['✈️', viaggi.length, (viaggi.length === 1 ? 'viaggio: ' : 'viaggi: ') + viaggi.map(function (v) { return v.titolo; }).join(', ')]);
  if (locali.length) c.push(['🍽️', locali.length, 'locali segnati' + (top ? ', soprattutto ' + top.toLowerCase() : '')]);
  if (ricordi.length) c.push(['📖', ricordi.length, (ricordi.length === 1 ? 'ricordo' : 'ricordi') + ' nel diario, con ' + plur(foto.length, 'foto', 'foto')]);
  if (pens.length) c.push(['💬', pens.length >= 200 ? '200+' : pens.length, 'pensieri scambiati e ' + plur(cuoriN, 'cuore', 'cuori')]);
  if (risp) c.push(['❓', risp, 'domande del giorno a cui avete risposto tutti e due']);
  if (lettere) c.push(['💌', lettere, lettere === 1 ? 'lettera scritta' : 'lettere scritte']);
  if (spese) c.push(['💶', euro(spese), 'spesi insieme']);
  if (risparmio > 0) c.push(['🐷', euro(risparmio), 'messi da parte nel salvadanaio']);
  var h = testa('Il nostro ' + A, 'Il vostro anno in un colpo d\'occhio', true);
  if (anni.length > 1) h += '<div class="chips">' + anni.map(function (a) { return '<button data-anno="' + a + '" class="' + (a === A ? 'on' : '') + '">' + a + '</button>'; }).join('') + '</div>';
  h += '<div class="storia">' + c.map(function (x, i) { return '<div class="pagina p' + (i % 5) + '"><span class="em">' + x[0] + '</span><b>' + esc(String(x[1])) + '</b><span>' + esc(x[2]) + '</span></div>'; }).join('') + '</div>';
  if (foto.length) h += '<div class="sezione-titolo">Le foto del ' + A + '</div><div class="scheda"><div class="griglia-foto">' + foto.slice(0, 18).map(function (f) { return '<img data-foto="' + esc(f) + '" data-grande="1" alt="">'; }).join('') + '</div></div>';
  if (c.length < 4) h += '<div class="scheda vuoto">Più cose segnate nell\'app (posti con la data, ricordi, viaggi), più questo riepilogo si riempie.</div>';
  return h;
}
function cardNostroAnno() {
  var o = new Date(), m = o.getMonth(), g = o.getDate();
  if (!((m === 11 && g >= 15) || (m === 0 && g <= 15))) return '';
  var A = m === 11 ? o.getFullYear() : o.getFullYear() - 1;
  return '<button class="scheda nostro-anno" data-vai-anno="' + A + '"><span>🎁</span><div><b>Il nostro ' + A + '</b><div>Guardate insieme il vostro anno</div></div></button>';
}

/* ---------- quiz: quanto mi conosci ---------- */
function vQuiz() {
  var st = ((stato.dati.domande || {}).storico || []), lui = altro(), mio = leggi('chi');
  var h = testa('Quanto mi conosci?', 'Indovina cosa ha risposto ' + esc(nome(lui)), true);
  var buone = st.filter(function (x) { return x[lui] && x[lui].trim(); });
  if (buone.length < 3) return h + '<div class="scheda vuoto">Servono almeno 3 domande del giorno a cui avete risposto tutti e due. Ne avete ' + buone.length + ': rispondete anche nei prossimi giorni 🩷</div>';
  var Q = stato.quiz;
  if (!Q || Q.fine === undefined) {
    var giro = buone.slice().sort(function () { return Math.random() - .5; }).slice(0, Math.min(5, buone.length));
    Q = stato.quiz = {giro: giro, i: 0, punti: 0, fine: false, scelta: null};
  }
  if (Q.fine) {
    var rec = Number(leggi('quizRecord') || 0);
    if (Q.punti > rec) scrivi('quizRecord', Q.punti);
    var frase = Q.punti === Q.giro.length ? 'Perfetto! Conosci ' + nome(lui) + ' a memoria 🩷' : Q.punti >= Q.giro.length / 2 ? 'Niente male! 💕' : 'C\'è ancora da scoprire 😄';
    return h + '<div class="scheda centro"><div style="font-size:56px">' + (Q.punti === Q.giro.length ? '🏆' : '🎯') + '</div><div class="numero-grande">' + Q.punti + ' / ' + Q.giro.length + '</div><p>' + esc(frase) + '</p>' +
      '<p class="tenue">Il tuo record: ' + Math.max(rec, Q.punti) + '</p><button class="bottone" data-azione="quizAncora" style="max-width:none">Gioca ancora</button></div>';
  }
  var x = Q.giro[Q.i];
  if (!Q.opzioni) {
    var altre = buone.filter(function (y) { return y !== x && y[lui] !== x[lui]; }).map(function (y) { return y[lui]; }).sort(function () { return Math.random() - .5; }).slice(0, 2);
    Q.opzioni = [x[lui]].concat(altre).sort(function () { return Math.random() - .5; });
  }
  h += '<div class="scheda domanda"><div class="tenue" style="font-size:13px">Domanda ' + (Q.i + 1) + ' di ' + Q.giro.length + ' · ' + Q.punti + ' punti</div><div class="testoDomanda">' + esc(x.domanda) + '</div>' +
    '<div class="tenue" style="margin-bottom:8px">Cosa ha risposto ' + esc(nome(lui)) + '?</div><div class="opzioni-quiz">' +
    Q.opzioni.map(function (o, i) {
      var cl = Q.scelta === null ? '' : (o === x[lui] ? ' giusta' : (i === Q.scelta ? ' sbagliata' : ''));
      return '<button data-quiz="' + i + '" class="' + cl + '"' + (Q.scelta !== null ? ' disabled' : '') + '>' + esc(o) + '</button>';
    }).join('') + '</div>' +
    (Q.scelta !== null ? '<div class="tenue" style="margin-top:10px">Tu avevi risposto: ' + esc(x[mio] || '') + '</div><button class="bottone" data-azione="quizAvanti" style="max-width:none;margin-top:12px">' + (Q.i + 1 < Q.giro.length ? 'Avanti' : 'Vedi il risultato') + '</button>' : '') + '</div>';
  return h;
}

/* ---------- tira giù per aggiornare ---------- */
(function () {
  var y0 = null, tirato = 0, ind = null;
  document.addEventListener('touchstart', function (e) {
    if (window.scrollY > 0 || document.querySelector('.foglio') || e.touches.length !== 1) { y0 = null; return; }
    y0 = e.touches[0].clientY; tirato = 0;
  }, {passive: true});
  document.addEventListener('touchmove', function (e) {
    if (y0 === null) return;
    tirato = e.touches[0].clientY - y0;
    if (tirato <= 0) return;
    if (!ind) { ind = document.createElement('div'); ind.className = 'tira'; ind.textContent = '🩷'; document.body.appendChild(ind); }
    var p = Math.min(1, tirato / 90);
    ind.style.transform = 'translate(-50%,' + (p * 60) + 'px) rotate(' + (p * 270) + 'deg)';
    ind.style.opacity = p;
  }, {passive: true});
  document.addEventListener('touchend', function () {
    if (y0 === null) return;
    y0 = null;
    if (!ind) return;
    var i = ind; ind = null;
    if (tirato > 90 && leggi('token')) {
      i.classList.add('gira');
      var fine = function () { i.remove(); };
      var r = ricarica(true); if (r && r.then) r.then(fine, fine); else fine();
    } else i.remove();
  });
})();

/* ---------- calendari personali ---------- */
function calInfo(chi) { return ((stato.dati && stato.dati.calendari) || {})[chi || leggi('chi')] || {}; }
function calCollegato() { var c = (stato.dati && stato.dati.calendari) || {}; return !!((c.R && c.R.collegato) || (c.F && c.F.collegato)); }
function quandoAgg(iso) {
  if (!iso) return '';
  var m = Math.round((Date.now() - new Date(iso)) / 6e4);
  return m < 2 ? 'aggiornato adesso' : m < 60 ? 'aggiornato ' + m + ' min fa' : 'aggiornato alle ' + new Date(iso).toLocaleTimeString('it-IT', {hour: '2-digit', minute: '2-digit'});
}
function sezioneCalendario() {
  var c = calInfo(), a = calInfo(altro()), h = '<div class="sezione-titolo">Il mio calendario</div><div class="scheda">';
  if (c.collegato) {
    var n = lista('esterni').filter(function (e) { return e.chi === leggi('chi'); }).length;
    h += '<div class="voce"><div class="cosa">📆 Collegato<small>' + plur(n, 'impegno', 'impegni') + ' nei prossimi mesi · ' + esc(quandoAgg(c.aggiornato)) +
      '<br>' + esc(nome(altro())) + ' vede ' + (c.vis === 'occupato' ? 'solo "Occupato"' : 'titoli e luoghi') + '</small></div><button data-azione="aggiornaCal">Aggiorna</button></div>';
    if (c.errore) h += '<div class="tenue" style="font-size:13px;padding:0 0 10px">⚠️ Ultimo aggiornamento non riuscito: ' + esc(String(c.errore).slice(25)) + '</div>';
    h += '<button class="bottone secondario" data-azione="collegaCal" style="max-width:none">Impostazioni calendario</button>';
  } else {
    h += '<div class="vuoto">Collega il calendario del telefono (Google o iCloud): i tuoi impegni compaiono nel Calendario di 🩷, ' +
      'anche per ' + esc(nome(altro())) + '. Si aggiorna da solo ogni 15 minuti.</div><button class="bottone" data-azione="collegaCal" style="max-width:none">Collega il mio calendario</button>';
  }
  h += '</div>';
  if (!a.collegato && c.collegato) h += '<div class="tenue centro" style="font-size:13px;margin:-6px 0 14px">' + esc(nome(altro())) + ' non ha ancora collegato il suo calendario.</div>';
  return h;
}
function moduloCalendario() {
  var c = calInfo(), vis = c.vis || 'tutto';
  apriFoglio('<h3>📆 Il mio calendario</h3>' +
    '<p class="tenue" style="font-size:14px">Incolla il link segreto del tuo calendario. Lo vede solo l\'app, non viene mostrato a nessuno.</p>' +
    '<details class="aiuto"><summary>Google Calendar: dove trovo il link?</summary><ol>' +
    '<li>Apri <a href="https://calendar.google.com/calendar/r/settings" target="_blank">calendar.google.com</a> (da iPhone: Safari → aA → <i>Richiedi sito desktop</i>).</li>' +
    '<li>Impostazioni → a sinistra clicca il tuo calendario.</li><li>In fondo, <b>Indirizzo segreto in formato iCal</b>: copialo e incollalo qui.</li></ol></details>' +
    '<details class="aiuto"><summary>Calendario dell\'iPhone (iCloud): dove trovo il link?</summary><ol>' +
    '<li>Apri l\'app Calendario → <b>Calendari</b> in basso.</li><li>Tocca la ⓘ accanto al calendario che usi.</li>' +
    '<li>Attiva <b>Calendario pubblico</b>, poi <b>Condividi link…</b> → <b>Copia</b> e incollalo qui.</li></ol></details>' +
    '<label>Link del calendario</label><input class="campo" id="calUrl" inputmode="url" autocapitalize="off" autocorrect="off" placeholder="https://… oppure webcal://…">' +
    (c.collegato ? '<div class="tenue" style="font-size:13px;margin-top:6px">Già collegato: lascia vuoto per tenere quello attuale.</div>' : '') +
    '<label>Cosa vede ' + esc(nome(altro())) + '</label><div class="scelta" id="calVis">' +
    '<button type="button" data-val="tutto" class="' + (vis === 'tutto' ? 'on' : '') + '">Titoli e luoghi</button>' +
    '<button type="button" data-val="occupato" class="' + (vis === 'occupato' ? 'on' : '') + '">Solo "Occupato"</button></div>' +
    '<button class="bottone" id="calSalva" style="max-width:none;margin-top:18px">' + (c.collegato ? 'Salva' : 'Collega') + '</button>' +
    (c.collegato ? '<button class="bottone secondario" id="calTogli" style="max-width:none;margin-top:10px">Scollega il calendario</button>' : ''));
  $('#calVis').onclick = function (ev) {
    var b = ev.target.closest('button'); if (!b) return;
    vis = b.dataset.val; this.querySelectorAll('button').forEach(function (x) { x.classList.toggle('on', x === b); });
  };
  $('#calSalva').onclick = function () {
    var url = $('#calUrl').value.trim(), btn = this;
    if (!url && !c.collegato) { avviso('Incolla prima il link'); return; }
    btn.disabled = true; btn.textContent = url ? 'Controllo il link…' : 'Salvo…';
    var richiesta = url ? api('collegaCalendario', {url: url, vis: vis}) : api('collegaCalendario', {url: '__tieni__', vis: vis});
    richiesta.then(function () { chiudiFoglio(); avviso(url ? 'Calendario collegato 📆' : 'Salvato'); })
      .catch(function (x) { btn.disabled = false; btn.textContent = 'Riprova'; avviso(x.message); });
  };
  if ($('#calTogli')) $('#calTogli').onclick = function () {
    if (!confirm('Scollegare il calendario? I tuoi impegni spariranno da 🩷.')) return;
    api('collegaCalendario', {url: ''}).then(function () { chiudiFoglio(); avviso('Calendario scollegato'); }).catch(function (x) { avviso(x.message); });
  };
}
function schedaEsterno(e) {
  var piuGiorni = e.fine && e.fine !== e.inizio;
  apriFoglio('<h3>' + esc(e.titolo) + '</h3><p class="tenue">📆 ' + (e.chi === leggi('chi') ? 'Dal tuo calendario' : 'Dal calendario di ' + esc(nome(e.chi))) + '</p>' +
    '<label>Quando</label><div>' + esc(piuGiorni ? 'dal ' + dataBella(e.inizio) + (e.ora ? ' alle ' + e.ora : '') + ' al ' + dataBella(e.fine) + (e.oraFine ? ' alle ' + e.oraFine : '')
      : dataBella(e.inizio, true) + (e.ora ? ', ' + oraEsterno(e) : ', tutto il giorno')) + '</div>' +
    (e.luogo ? '<label>Dove</label><div><a href="https://maps.apple.com/?q=' + encodeURIComponent(e.luogo) + '" target="_blank">' + esc(e.luogo) + '</a></div>' : '') +
    '<p class="tenue" style="font-size:13px;margin-top:16px">Per modificarlo usa il calendario del telefono: qui si aggiorna da solo.</p>' +
    (e.chi === leggi('chi') ? '<button class="bottone secondario" id="estCopia" style="max-width:none;margin-top:8px">Segnalo anche come impegno condiviso</button>' : ''));
  if ($('#estCopia')) $('#estCopia').onclick = function () {
    chiudiFoglio();
    moduloEvento({tipo: 'impegno', chi: e.chi, inizio: e.inizio, fine: e.fine, ora: e.ora, titolo: e.titolo, nota: e.luogo || ''});
  };
}

function vIo() {
  var mio = leggi('chi'), s = statoPush(), fid = !!leggi('faceid');
  var col = mio === 'R' ? 'var(--ric)' : 'var(--fed)';
  var miei = lista('documenti').filter(function (x) { return x.chi === mio; }).sort(function (a, b) { return String(a.scadenza || '9999').localeCompare(String(b.scadenza || '9999')); });
  var suoi = lista('documenti').filter(function (x) { return x.chi !== mio; });
  var h = testa('Io');
  h += '<div class="scheda centro"><div class="avatar" style="background:' + col + '">' + esc(nomeMio().charAt(0)) + '</div>' +
    '<div class="titoloScheda">' + esc(nomeMio()) + '</div><div class="tenue">con ' + esc(nome(altro())) + ' dal ' + esc(dataBella(stato.dati.inizio, true)) + ' 🩷</div></div>';
  h += '<div class="sezione-titolo">I miei documenti e scadenze</div><div class="scheda">';
  h += miei.length ? miei.map(function (x) {
    return '<div class="riga" data-doc="' + esc(x.id) + '"><span style="font-size:20px">📄</span><div class="cosa"><b>' + esc(x.tipo) + '</b><span class="tenue">' +
      (x.scadenza ? 'scade il ' + esc(dataCorta(x.scadenza)) : 'senza scadenza') + (x.condiviso ? ' · visibile a ' + esc(nome(altro())) : '') + '</span></div>' + badgeScadenza(x.scadenza) + '</div>';
  }).join('') : '<div class="vuoto">Aggiungi i tuoi documenti: ti avviso 60, 30 e 7 giorni prima della scadenza.</div>';
  h += '<button class="bottone secondario" data-azione="nuovoDoc" style="max-width:none">+ Aggiungi documento</button></div>';
  if (suoi.length) {
    h += '<div class="sezione-titolo">Condivisi da ' + esc(nome(altro())) + '</div><div class="scheda">' + suoi.map(function (x) {
      return '<div class="riga" data-doc-suo="' + esc(x.id) + '"><span style="font-size:20px">📄</span><div class="cosa"><b>' + esc(x.tipo) + '</b><span class="tenue">' +
        (x.scadenza ? 'scade il ' + esc(dataCorta(x.scadenza)) : 'senza scadenza') + '</span></div>' + badgeScadenza(x.scadenza) + '</div>';
    }).join('') + '</div>';
  }
  h += sezioneCalendario();
  h += '<div class="sezione-titolo">Impostazioni</div><div class="scheda">';
  h += '<div class="voce"><div class="cosa">Notifiche<small>' + ({'attive': 'Attive su questo telefono', 'negate': 'Bloccate: riattivale da Impostazioni → Notifiche → 🩷',
    'da-attivare': 'Non ancora attive', 'non-supportate': 'Apri l\'app dall\'icona sulla schermata Home per riceverle'}[s]) + '</small></div>' +
    (s === 'da-attivare' || (s === 'attive' && !leggi('fcm')) ? '<button data-azione="push">' + (s === 'attive' ? 'Ricollega' : 'Attiva') + '</button>' : s === 'attive' ? '<button data-azione="prova">Prova</button>' : '') + '</div>';
  if (s === 'attive' && !leggi('fcm')) h += '<div class="tenue" style="padding:0 0 10px;font-size:13px">Permesso dato ma telefono non collegato' + (erroreFcm ? ': ' + esc(erroreFcm) : '') + '</div>';
  h += '<div class="voce"><div class="cosa">Face ID<small>' + (fid ? 'L\'app si apre col tuo volto' : 'Non attivo') + '</small></div>' +
    '<button data-azione="' + (fid ? 'togliFaceId' : 'faceId') + '">' + (fid ? 'Disattiva' : 'Attiva') + '</button></div>';
  h += '<div class="voce"><div class="cosa">Aggiorna<small>Scarica gli ultimi dati</small></div><button data-azione="aggiorna">Aggiorna</button></div>';
  h += '<div class="voce"><div class="cosa">Esci<small>Al prossimo accesso servirà un nuovo codice</small></div><button data-azione="esci">Esci</button></div>';
  h += '</div><div class="centro tenue" style="padding:10px 0 20px">🩷 versione ' + VERSIONE + '</div>';
  return h;
}
function moduloDoc(x, solaLettura) {
  x = x || {tipo: '', condiviso: false};
  var suggeriti = DOC_COMUNI.concat(DOC_PER[leggi('chi')] || []);
  if (solaLettura) {
    apriFoglio('<h3>' + esc(x.tipo) + '</h3><p class="tenue">Documento di ' + esc(nome(x.chi)) + '</p>' +
      (x.numero ? '<label>Numero</label><div>' + esc(x.numero) + '</div>' : '') +
      (x.rilascio ? '<label>Rilasciato il</label><div>' + esc(dataCorta(x.rilascio)) + '</div>' : '') +
      (x.scadenza ? '<label>Scadenza</label><div>' + esc(dataCorta(x.scadenza)) + ' ' + badgeScadenza(x.scadenza) + '</div>' : '') +
      (x.note ? '<label>Note</label><div>' + esc(x.note) + '</div>' : '') +
      '<button class="bottone secondario" id="docChiudi" style="max-width:none;margin-top:18px">Chiudi</button>');
    $('#docChiudi').onclick = chiudiFoglio; return;
  }
  apriFoglio('<h3>' + (x.id ? 'Modifica documento' : 'Nuovo documento') + '</h3>' +
    (x.id ? '' : '<div class="chips" id="docSugg">' + suggeriti.map(function (t) { return '<button data-tipo="' + esc(t) + '">' + esc(t) + '</button>'; }).join('') + '</div>') +
    '<label>Documento</label><input class="campo" id="docTipo" maxlength="60" placeholder="es. Carta d\'identità" value="' + esc(x.tipo) + '">' +
    '<label>Numero (facoltativo)</label><input class="campo" id="docNum" maxlength="60" autocomplete="off" value="' + esc(x.numero || '') + '">' +
    '<div class="due"><div><label>Rilascio</label><input class="campo" type="date" id="docRil" value="' + esc(x.rilascio || '') + '"></div>' +
    '<div><label>Scadenza</label><input class="campo" type="date" id="docScad" value="' + esc(x.scadenza || '') + '"></div></div>' +
    '<label>Note</label><input class="campo" id="docNote" maxlength="500" placeholder="es. rinnovo in Comune, prenotare online" value="' + esc(x.note || '') + '">' +
    '<label class="interruttore">Visibile anche a ' + esc(nome(altro())) + ' <input type="checkbox" id="docCond"' + (x.condiviso ? ' checked' : '') + '></label>' +
    '<button class="bottone" id="docSalva" style="max-width:none;margin-top:16px">Salva</button>' +
    (x.id ? '<button class="bottone secondario" id="docElimina" style="max-width:none">Elimina</button>' : ''));
  if ($('#docSugg')) $('#docSugg').onclick = function (y) {
    var b = y.target.closest('button'); if (!b) return; $('#docTipo').value = b.dataset.tipo;
    document.querySelectorAll('#docSugg button').forEach(function (z) { z.classList.toggle('on', z === b); });
  };
  $('#docSalva').onclick = function () {
    var t = $('#docTipo').value.trim(); if (!t) { avviso('Scrivi il nome del documento'); return; }
    var rec = {tipo: t, numero: $('#docNum').value.trim(), rilascio: $('#docRil').value, scadenza: $('#docScad').value, note: $('#docNote').value.trim(), condiviso: $('#docCond').checked};
    if (x.id) rec.id = x.id;
    chiudiFoglio(); salvaRecord('Documenti', 'documenti', rec, 'Documento salvato');
  };
  if (x.id) $('#docElimina').onclick = function () { if (confirm('Eliminare questo documento?')) { chiudiFoglio(); eliminaRecord('Documenti', 'documenti', x.id); } };
}

/* ================= interazioni ================= */
function trova(k, id) { return lista(k).filter(function (x) { return x.id === id; })[0]; }
function collega() {
  var app = $('#app');
  app.onclick = function (e) {
    var t = e.target, el;
    if ((el = t.closest('[data-azione]'))) {
      var az = el.dataset.azione;
      if (az === 'indietro') { if (stato.sotto.indexOf('viaggio:') === 0 && lista('viaggi').length > 1) { stato.listaViaggi = true; vai('insieme', 'viaggi'); } else { stato.listaViaggi = false; stato.giornoViaggio = ''; vai(stato.vista); } }
      if (az === 'nuovo') moduloEvento();
      if (az === 'nuovoInsieme') moduloEvento({tipo: 'insieme', chi: 'E', inizio: ymd(new Date(Date.now() + 864e5))});
      if (az === 'push') attivaPush();
      if (az === 'prova') api('provaNotifica').then(function () { avviso('Notifica inviata'); }).catch(function (x) { avviso(x.message); });
      if (az === 'faceId') attivaFaceId().catch(function () { avviso('Face ID non attivato'); });
      if (az === 'togliFaceId') { scrivi('faceid', ''); avviso('Face ID disattivato'); disegna(); }
      if (az === 'aggiorna') ricarica(true).then(function () { avviso('Aggiornato'); });
      if (az === 'fotoHome') sceltaFotoHome();
      if (az === 'rispondi') rispondiDomanda();
      if (az === 'nuovaLettera') moduloLettera();
      if (az === 'nuovaRicorrente') moduloRicorrente();
      if (az === 'estrai') estraiDesiderio();
      if (az === 'mostraCal') { scrivi('nascondiCal', leggi('nascondiCal') ? '' : '1'); disegna(); }
      if (az === 'collegaCal') moduloCalendario();
      if (az === 'aggiornaCal') { avviso('Aggiorno il calendario…'); api('aggiornaCalendario').then(function () { avviso('Calendario aggiornato'); }).catch(function (x) { avviso(x.message); }); }
      if (az === 'esci' && confirm('Vuoi uscire?')) esci();
      if (az === 'invia') inviaPensiero();
      if (az === 'penso') pensoATe(el);
      if (az === 'umore') scegliUmore();
      if (az === 'aggiungiVoce') aggiungiVoce();
      if (az === 'nuovaLista') {
        var n = (prompt('Nome della nuova lista') || '').trim().slice(0, 40);
        if (n) { stato.lista = n; disegna(); setTimeout(function () { if ($('#nuovaVoce')) $('#nuovaVoce').focus(); }, 50); }
      }
      if (az === 'svuota' && confirm('Togliere le voci completate?')) {
        stato.dati.liste = lista('liste').filter(function (x) { return !(x.lista === stato.lista && x.fatto); }); disegna();
        api('svuotaFatti', {lista: stato.lista}).catch(function (x) { avviso(x.message); ricarica(); });
      }
      if (az === 'nuovaSpesa') moduloSpesa();
      if (az === 'salda') salda();
      if (az === 'nuovoRicordo') moduloRicordo();
      if (az === 'nuovoDesiderio') moduloDesiderio();
      if (az === 'nuovoPosto') moduloPosto();
      if (az === 'nuovoObiettivo') moduloObiettivo();
      if (az === 'arrivato') sonoArrivato();
      if (az === 'registra') registraVoce();
      if (az === 'quizNuovo') { stato.quiz = null; vai('insieme', 'quiz'); }
      if (az === 'quizAncora') { stato.quiz = null; disegna(); }
      if (az === 'quizAvanti') { var Qz = stato.quiz; Qz.i++; Qz.scelta = null; Qz.opzioni = null; if (Qz.i >= Qz.giro.length) Qz.fine = true; disegna(); window.scrollTo(0, 0); }
      if (az === 'doveMangiamo') doveMangiamo();
      if (az === 'nuovaData') moduloData();
      if (az === 'nuovoDoc') moduloDoc();
      if (az === 'nuovoViaggio') moduloViaggio();
      if (az === 'modificaViaggio') moduloViaggio(trova('viaggi', stato.viaggioId));
      if (az === 'nuovaTappa') moduloTappa();
      if (az === 'tuttiViaggi') { stato.listaViaggi = true; vai('insieme', 'viaggi'); }
      return;
    }
    if ((el = t.closest('[data-mese]'))) { stato.mese = new Date(stato.mese.getFullYear(), stato.mese.getMonth() + Number(el.dataset.mese), 1); disegna(); return; }
    if ((el = t.closest('[data-giorno]'))) {
      if (stato.giornoSel === el.dataset.giorno && !eventiDel(el.dataset.giorno).length) { moduloEvento(); return; }
      stato.giornoSel = el.dataset.giorno; var x = d(el.dataset.giorno);
      stato.mese = new Date(x.getFullYear(), x.getMonth(), 1); disegna(); return;
    }
    if ((el = t.closest('[data-ev]'))) { var e2 = trova('eventi', el.dataset.ev); if (e2) moduloEvento(e2); return; }
    if ((el = t.closest('[data-lettera]'))) { apriLettera(trova('lettere', el.dataset.lettera)); return; }
    if ((el = t.closest('[data-ricorrente]'))) { moduloRicorrente(trova('ricorrenti', el.dataset.ricorrente)); return; }
    if ((el = t.closest('[data-est]'))) { var e3 = trova('esterni', el.dataset.est); if (e3) schedaEsterno(e3); return; }
    if ((el = t.closest('[data-spunto]'))) { var bz = $('#bozza'); bz.value += el.dataset.spunto; bz.focus(); return; }
    if ((el = t.closest('[data-cuore]'))) {
      var p = trova('pensieri', el.dataset.cuore);
      if (p) { p.cuore = p.cuore ? '' : '🩷'; disegna(); api('cuorePensiero', {id: p.id}).catch(function (x) { avviso(x.message); }); }
      return;
    }
    if ((el = t.closest('[data-elimina]'))) {
      if (confirm('Eliminare questo pensiero?')) {
        stato.dati.pensieri = lista('pensieri').filter(function (x) { return x.id !== el.dataset.elimina; }); disegna();
        api('eliminaPensiero', {id: el.dataset.elimina}).catch(function (x) { avviso(x.message); });
      }
      return;
    }
    if ((el = t.closest('[data-lista]'))) { stato.lista = el.dataset.lista; disegna(); return; }
    if ((el = t.closest('[data-spunta]'))) { var v = trova('liste', el.dataset.spunta); if (v) salvaRecord('Liste', 'liste', {id: v.id, fatto: !v.fatto, lista: v.lista, testo: v.testo}); return; }
    if ((el = t.closest('[data-elimina-voce]'))) { eliminaRecord('Liste', 'liste', el.dataset.eliminaVoce); return; }
    if ((el = t.closest('[data-spesa]'))) { moduloSpesa(trova('spese', el.dataset.spesa)); return; }
    if ((el = t.closest('img[data-grande]'))) { if (el.src) apriFotoGrande(el.src); return; }
    if ((el = t.closest('[data-ricordo]'))) { moduloRicordo(trova('diario', el.dataset.ricordo)); return; }
    if ((el = t.closest('[data-tab-posti]'))) { stato.tabPosti = el.dataset.tabPosti; disegna(); return; }
    if ((el = t.closest('[data-cat-posti]'))) { stato.catPosti = el.dataset.catPosti; disegna(); return; }
    if ((el = t.closest('[data-ci-siamo]'))) { var po = trova('posti', el.dataset.ciSiamo); if (po) { var oggiP = new Date(); salvaRecord('Posti', 'posti', {id: po.id, stato: 'stati', data: oggiP.getFullYear() + '-' + String(oggiP.getMonth() + 1).padStart(2, '0') + '-' + String(oggiP.getDate()).padStart(2, '0')}, 'Spostato tra i posti visitati 📍'); } return; }
    if ((el = t.closest('[data-audio]'))) { suonaVoce(el); return; }
    if ((el = t.closest('[data-versa]'))) { moduloVersamento(trova('obiettivi', el.dataset.versa)); return; }
    if ((el = t.closest('[data-obiettivo]'))) { schedaObiettivo(trova('obiettivi', el.dataset.obiettivo)); return; }
    if ((el = t.closest('[data-anno]'))) { stato.annoScelto = Number(el.dataset.anno); disegna(); return; }
    if ((el = t.closest('[data-vai-anno]'))) { stato.annoScelto = Number(el.dataset.vaiAnno); vai('insieme', 'anno'); return; }
    if ((el = t.closest('[data-quiz]'))) { var Qq = stato.quiz; if (Qq && Qq.scelta === null) { Qq.scelta = Number(el.dataset.quiz); var xq = Qq.giro[Qq.i]; if (Qq.opzioni[Qq.scelta] === xq[altro()]) { Qq.punti++; cuori(); } disegna(); } return; }
    if ((el = t.closest('[data-citta]'))) { schedaCitta(trova('posti', el.dataset.citta)); return; }
    if (t.closest('a[href]')) return;
    if ((el = t.closest('[data-posto]'))) { var pp = trova('posti', el.dataset.posto); if (pp && pp.tipo === 'citta' && pp.stato !== 'provare') schedaCitta(pp); else moduloPosto(pp); return; }
    if ((el = t.closest('[data-filtro]'))) { stato.filtroDesideri = el.dataset.filtro; disegna(); return; }
    if ((el = t.closest('[data-spunta-des]'))) { var de = trova('desideri', el.dataset.spuntaDes); if (de) salvaRecord('Desideri', 'desideri', {id: de.id, fatto: !de.fatto}); return; }
    if (t.closest('a')) return;
    if ((el = t.closest('[data-desiderio]'))) { moduloDesiderio(trova('desideri', el.dataset.desiderio)); return; }
    if ((el = t.closest('[data-data]'))) { moduloData(trova('date', el.dataset.data)); return; }
    if ((el = t.closest('[data-doc]'))) { moduloDoc(trova('documenti', el.dataset.doc)); return; }
    if ((el = t.closest('[data-doc-suo]'))) { moduloDoc(trova('documenti', el.dataset.docSuo), true); return; }
    if ((el = t.closest('[data-scheda-viaggio]'))) { stato.schedaViaggio = el.dataset.schedaViaggio; disegna(); return; }
    if ((el = t.closest('[data-giorno-viaggio]'))) { var gv = el.dataset.giornoViaggio; stato.giornoViaggio = stato.giornoViaggio === gv ? 'nessuno' : gv; disegna(); return; }
    if ((el = t.closest('[data-spunta-tappa]'))) { var tp = trova('tappe', el.dataset.spuntaTappa); if (tp) salvaRecord('Tappe', 'tappe', {id: tp.id, fatto: !tp.fatto}, tp.fatto ? '' : 'Segnato come prenotato ✓'); return; }
    if ((el = t.closest('[data-viaggio]'))) { stato.listaViaggi = false; vai('insieme', 'viaggio:' + el.dataset.viaggio); return; }
    if ((el = t.closest('[data-tappa]'))) { moduloTappa(trova('tappe', el.dataset.tappa)); return; }
    if ((el = t.closest('[data-vai]'))) { var p2 = el.dataset.vai.split('/'); if (p2[1] && p2[1].indexOf('viaggio:') === 0) stato.listaViaggi = false; vai(p2[0], p2[1]); }
  };
  // Doppio tocco su un pensiero dell'altro = cuore.
  app.ondblclick = function (e) {
    var b = e.target.closest('.bolla.sua'); if (!b) return;
    var btn = b.querySelector('[data-cuore]'); if (btn) btn.click();
  };
  var nv = $('#nuovaVoce');
  if (nv) nv.onkeydown = function (e) { if (e.key === 'Enter') { e.preventDefault(); aggiungiVoce(); } };
  aggiornaConto();
}

/* ---------- Viaggi ---------- */
var TIPI_TAPPA = [['attivita', '📍 Visita'], ['pasto', '🍽️ Mangiare'], ['trasporto', '🚇 Spostamento'], ['volo', '✈️ Volo'], ['hotel', '🏨 Hotel'],
  ['biglietto', '🎟️ Biglietto'], ['promemoria', '⏰ Promemoria'], ['giorno', '📅 Titolo del giorno']];
function iconaTappa(t) { return (TIPI_TAPPA.filter(function (x) { return x[0] === t; })[0] || ['', '📍'])[1].split(' ')[0]; }
function tappeDi(v) {
  return lista('tappe').filter(function (t) { return t.viaggio === v.id; }).sort(function (a, b) {
    return String(a.data).localeCompare(String(b.data)) || (a.tipo === 'giorno' ? -1 : b.tipo === 'giorno' ? 1 : 0) ||
      String(a.ora || '99').localeCompare(String(b.ora || '99')) || (Number(a.ordine) || 0) - (Number(b.ordine) || 0);
  });
}
function giorniViaggio(v) { var l = [], x = d(v.inizio); while (ymd(x) <= v.fine) { l.push(ymd(x)); x = new Date(x.getFullYear(), x.getMonth(), x.getDate() + 1); } return l; }
/** Dove siamo rispetto al viaggio: prima, durante (giorno n) o dopo. */
function fase(v) {
  var o = oggiYmd();
  if (o < v.inizio) return {quando: 'prima', giorni: giorniTra(new Date(), d(v.inizio))};
  if (o > v.fine) return {quando: 'dopo'};
  return {quando: 'durante', n: giorniTra(d(v.inizio), new Date()) + 1, tot: giorniViaggio(v).length};
}
function daPrenotare(v) { return tappeDi(v).filter(function (t) { return t.stato === 'da-prenotare' && !t.fatto; }); }
function viaggioAttivo() {
  var o = oggiYmd();
  return lista('viaggi').filter(function (v) { return v.fine >= o; }).sort(function (a, b) { return a.inizio < b.inizio ? -1 : 1; })[0];
}
function vViaggi() {
  var l = lista('viaggi').slice().sort(function (a, b) { return a.inizio < b.inizio ? 1 : -1; });
  if (l.length === 1 && !stato.listaViaggi) return vViaggio(l[0]);
  var h = testa('Viaggi', 'I vostri viaggi insieme', true);
  if (!l.length) h += '<div class="scheda vuoto">Nessun viaggio ancora. Tocca + per crearne uno.</div>';
  l.forEach(function (v) {
    var f = fase(v);
    h += '<div class="scheda viaggio-card" data-viaggio="' + esc(v.id) + '"><div class="riga"><span style="font-size:30px">' + esc(v.emoji || '✈️') + '</span><div class="cosa"><b>' +
      esc(v.titolo) + '</b><span class="tenue">' + esc(dataCorta(v.inizio)) + ' – ' + esc(dataCorta(v.fine)) + '</span></div><span class="stato-doc ' +
      (f.quando === 'dopo' ? 'ok">fatto' : f.quando === 'durante' ? 'presto">in corso' : 'presto">' + esc(traGiorni(f.giorni))) + '</span></div></div>';
  });
  return h + '<button class="piu" data-azione="nuovoViaggio">+</button>';
}
function vViaggio(v) {
  if (!v) return vViaggi();
  stato.viaggioId = v.id;
  var f = fase(v), tutte = tappeDi(v), scheda = stato.schedaViaggio || 'programma', dp = daPrenotare(v);
  var h = testa(esc(v.titolo), esc(dataCorta(v.inizio)) + ' – ' + esc(dataCorta(v.fine)), true);
  h += '<div class="scheda eroe viaggio-eroe"><div class="etichetta">' + esc(v.luogo || v.titolo) + '</div><div style="font-size:44px;line-height:1.1">' + esc(v.emoji || '✈️') + '</div>' +
    '<div class="giorni">' + (f.quando === 'prima' ? (f.giorni === 1 ? 'Si parte domani!' : 'Si parte ' + esc(traGiorni(f.giorni))) :
      f.quando === 'durante' ? 'Giorno ' + f.n + ' di ' + f.tot : 'Viaggio concluso 🩷') + '</div>' +
    '<div class="dettaglio">' + plur(giorniViaggio(v).length - 1, 'notte', 'notti') + (dp.length ? ' · ' + plur(dp.length, 'cosa da prenotare', 'cose da prenotare') : ' · tutto prenotato ✓') + '</div>' +
    (f.quando === 'prima' ? '<div class="conto" id="conto" data-a="' + d(v.inizio).getTime() + '"></div>' : '') + '</div>';
  var schede = [['programma', '🗓️ Programma'], ['prenotazioni', '🎟️ Prenotazioni'], ['dafare', '✅ Da prenotare' + (dp.length ? ' (' + dp.length + ')' : '')], ['info', 'ℹ️ Info']];
  h += '<div class="chips">' + schede.map(function (s) { return '<button data-scheda-viaggio="' + s[0] + '" class="' + (s[0] === scheda ? 'on' : '') + '">' + s[1] + '</button>'; }).join('') + '</div>';
  if (scheda === 'programma') {
    if (f.quando === 'durante' && !stato.giornoViaggio && stato.scrollatoViaggio !== v.id) { stato.scrollatoViaggio = v.id; stato.scrollaOggi = true; }
    var aperto = stato.giornoViaggio || (f.quando === 'durante' ? oggiYmd() : v.inizio);
    giorniViaggio(v).forEach(function (g) {
      var delGiorno = tutte.filter(function (t) { return t.data === g; }), tit = delGiorno.filter(function (t) { return t.tipo === 'giorno'; })[0];
      var voci = delGiorno.filter(function (t) { return t.tipo !== 'giorno'; }), open = g === aperto, oggi = g === oggiYmd();
      h += '<div class="scheda giorno-viaggio' + (oggi ? ' oggi' : '') + '"><button class="testa-giorno" data-giorno-viaggio="' + g + '"><div><div class="etichetta">' +
        esc(dataBella(g)) + (oggi ? ' · oggi' : '') + '</div><div class="titoloScheda">' + esc(tit ? tit.titolo : 'Giorno libero') + '</div></div><span class="freccina">' + (open ? '▾' : '▸') + '</span></button>';
      if (open) {
        if (tit && tit.dettagli) h += '<div class="intro-giorno" data-tappa="' + esc(tit.id) + '">' + testoRicco(tit.dettagli) + '</div>';
        h += voci.length ? voci.map(function (t) { return rigaTappa(t); }).join('') : '<div class="vuoto">Niente in programma: tocca + per aggiungere.</div>';
      } else if (voci.length) h += '<div class="tenue">' + plur(voci.length, 'tappa', 'tappe') + '</div>';
      h += '</div>';
    });
  } else if (scheda === 'prenotazioni') {
    var pren = tutte.filter(function (t) { return t.stato === 'prenotato' || (t.stato === 'da-prenotare' && t.fatto); });
    h += '<div class="scheda">' + (pren.length ? pren.map(function (t) { return rigaTappa(t, true); }).join('') : '<div class="vuoto">Nessuna prenotazione.</div>') + '</div>';
    h += '<div class="tenue centro" style="padding:0 10px 10px">Tieni premuto su un codice per copiarlo.</div>';
  } else if (scheda === 'dafare') {
    var tutteDp = tutte.filter(function (t) { return t.stato === 'da-prenotare'; });
    h += '<div class="scheda">' + (tutteDp.length ? tutteDp.map(function (t) {
      return '<div class="voceLista' + (t.fatto ? ' fatta' : '') + '"><button class="spunta' + (t.fatto ? ' on' : '') + '" data-spunta-tappa="' + esc(t.id) + '">' + (t.fatto ? '✓' : '') + '</button>' +
        '<div class="cosa" data-tappa="' + esc(t.id) + '"><b>' + esc(t.titolo) + '</b><div class="chi">' + esc(dataBella(t.data)) + (t.ora ? ' alle ' + esc(t.ora) : '') + '</div>' +
        (t.dettagli ? '<div class="tenue">' + testoRicco(t.dettagli) + '</div>' : '') + '</div></div>';
    }).join('') : '<div class="vuoto">Niente da prenotare.</div>') + '</div>';
  } else {
    h += '<div class="scheda testo-info">' + (v.note ? testoRicco(v.note) : '<div class="vuoto">Nessuna nota.</div>') + '</div>' +
      '<div class="centro"><button class="mini-bottone" data-azione="modificaViaggio">Modifica viaggio e note</button></div>';
  }
  if (lista('viaggi').length > 1) h += '<div class="centro" style="margin-top:8px"><button class="link" data-azione="tuttiViaggi">Tutti i viaggi</button></div>';
  return h + '<button class="piu" data-azione="nuovaTappa">+</button>';
}
function rigaTappa(t, conData) {
  var badge = t.stato === 'prenotato' || (t.stato === 'da-prenotare' && t.fatto) ? '<span class="stato-doc ok">prenotato</span>' :
    t.stato === 'da-prenotare' ? '<span class="stato-doc presto">da prenotare</span>' : '';
  return '<div class="riga tappa" data-tappa="' + esc(t.id) + '"><span class="icona-tappa">' + iconaTappa(t.tipo) + '</span><div class="cosa"><b class="a-capo">' +
    (t.ora ? '<span class="ora-evento">' + esc(t.ora) + '</span> ' : '') + esc(t.titolo) + '</b>' +
    (conData ? '<span class="tenue">' + esc(dataBella(t.data)) + '</span>' : '') +
    (t.dettagli ? '<div class="tenue dettagli-tappa">' + testoRicco(t.dettagli) + '</div>' : '') + '</div>' + badge + '</div>';
}
/** Testo con a capo, "## titolo" e "- punto", link cliccabili. */
function testoRicco(s) {
  var out = '', inLista = false;
  String(s || '').split('\n').forEach(function (r) {
    var l = r.trim();
    if (/^- /.test(l)) { if (!inLista) { out += '<ul>'; inLista = true; } out += '<li>' + linkifica(esc(l.slice(2))) + '</li>'; return; }
    if (inLista) { out += '</ul>'; inLista = false; }
    if (/^## /.test(l)) out += '<h4>' + esc(l.slice(3)) + '</h4>';
    else if (l) out += '<p>' + linkifica(esc(l)) + '</p>';
  });
  return out + (inLista ? '</ul>' : '');
}
function linkifica(s) { return s.replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noopener">link ↗</a>'); }
function moduloTappa(t) {
  var v = trova('viaggi', stato.viaggioId); if (!v) return;
  t = t || {data: (stato.giornoViaggio && stato.giornoViaggio !== 'nessuno' ? stato.giornoViaggio : '') || (fase(v).quando === 'durante' ? oggiYmd() : v.inizio), tipo: 'attivita', stato: ''};
  var e = Object.assign({}, t);
  apriFoglio('<h3>' + (t.id ? 'Modifica' : 'Aggiungi al programma') + '</h3>' +
    '<label>Tipo</label><div class="chips" id="taTipo">' + TIPI_TAPPA.map(function (x) { return '<button data-tipo="' + x[0] + '">' + x[1] + '</button>'; }).join('') + '</div>' +
    '<label>Cosa</label><input class="campo" id="taTitolo" maxlength="200" value="' + esc(e.titolo || '') + '" placeholder="es. Louvre, cena da Chartier">' +
    '<div class="due"><div><label>Giorno</label><input class="campo" type="date" id="taData" min="' + esc(v.inizio) + '" max="' + esc(v.fine) + '" value="' + esc(e.data) + '"></div>' +
    '<div><label>Ora</label><input class="campo" type="time" id="taOra" value="' + esc(e.ora || '') + '"></div></div>' +
    '<label>Dettagli</label><textarea class="campo" id="taDettagli" rows="4" maxlength="3000" style="resize:vertical" placeholder="Indirizzo, codici, consigli…">' + esc(e.dettagli || '') + '</textarea>' +
    '<label>Prenotazione</label><div class="chips" id="taStato"><button data-stato="">Non serve</button><button data-stato="da-prenotare">Da prenotare</button><button data-stato="prenotato">Prenotato</button></div>' +
    '<button class="bottone" id="taSalva" style="max-width:none;margin-top:16px">Salva</button>' +
    (t.id ? '<button class="bottone secondario" id="taElimina" style="max-width:none">Elimina</button>' : ''));
  function ev() {
    document.querySelectorAll('#taTipo button').forEach(function (b) { b.classList.toggle('on', b.dataset.tipo === e.tipo); });
    document.querySelectorAll('#taStato button').forEach(function (b) { b.classList.toggle('on', b.dataset.stato === (e.stato || '')); });
  }
  ev();
  $('#taTipo').onclick = function (y) { var b = y.target.closest('button'); if (b) { e.tipo = b.dataset.tipo; ev(); } };
  $('#taStato').onclick = function (y) { var b = y.target.closest('button'); if (b) { e.stato = b.dataset.stato; ev(); } };
  $('#taSalva').onclick = function () {
    var tit = $('#taTitolo').value.trim(), dt = $('#taData').value;
    if (!tit || !dt) { avviso('Servono cosa e giorno'); return; }
    var rec = {viaggio: v.id, tipo: e.tipo, titolo: tit, data: dt, ora: $('#taOra').value, dettagli: $('#taDettagli').value.trim(), stato: e.stato || '',
      fatto: e.stato === 'prenotato' ? false : !!t.fatto};
    if (t.id) rec.id = t.id;
    stato.giornoViaggio = dt;
    chiudiFoglio(); salvaRecord('Tappe', 'tappe', rec, 'Salvato ✈️');
  };
  if (t.id) $('#taElimina').onclick = function () { if (confirm('Eliminare dal programma?')) { chiudiFoglio(); eliminaRecord('Tappe', 'tappe', t.id); } };
}
function moduloViaggio(v) {
  v = v || {emoji: '✈️', inizio: '', fine: ''};
  apriFoglio('<h3>' + (v.id ? 'Modifica viaggio' : 'Nuovo viaggio') + '</h3>' +
    '<div class="due"><div style="flex:0 0 70px"><label>Icona</label><input class="campo" id="viEmoji" maxlength="4" value="' + esc(v.emoji || '✈️') + '" style="text-align:center"></div>' +
    '<div><label>Titolo</label><input class="campo" id="viTitolo" maxlength="120" value="' + esc(v.titolo || '') + '" placeholder="es. Parigi"></div></div>' +
    '<label>Dove</label><input class="campo" id="viLuogo" maxlength="120" value="' + esc(v.luogo || '') + '" placeholder="es. Parigi, Francia">' +
    '<div class="due"><div><label>Partenza</label><input class="campo" type="date" id="viInizio" value="' + esc(v.inizio) + '"></div>' +
    '<div><label>Ritorno</label><input class="campo" type="date" id="viFine" value="' + esc(v.fine) + '"></div></div>' +
    '<label>Note e info utili</label><textarea class="campo" id="viNote" rows="8" maxlength="20000" style="resize:vertical" placeholder="Trasporti, consigli, numeri utili… (## per un titolo, - per un elenco)">' + esc(v.note || '') + '</textarea>' +
    (v.id ? '' : '<label class="interruttore">Segna i giorni in calendario come insieme <input type="checkbox" id="viCal" checked></label>') +
    '<button class="bottone" id="viSalva" style="max-width:none;margin-top:16px">Salva</button>' +
    (v.id ? '<button class="bottone secondario" id="viElimina" style="max-width:none">Elimina viaggio</button>' : ''));
  $('#viSalva').onclick = function () {
    var rec = {titolo: $('#viTitolo').value.trim(), luogo: $('#viLuogo').value.trim(), inizio: $('#viInizio').value, fine: $('#viFine').value,
      emoji: $('#viEmoji').value.trim() || '✈️', note: $('#viNote').value};
    if (!rec.titolo || !rec.inizio || !rec.fine || rec.fine < rec.inizio) { avviso('Servono titolo e date valide'); return; }
    if (v.id) rec.id = v.id;
    var cal = !v.id && $('#viCal') && $('#viCal').checked;
    chiudiFoglio();
    salvaRecord('Viaggi', 'viaggi', rec, 'Viaggio salvato ✈️').then(function (r) {
      if (r && r.id && !v.id) { stato.viaggioId = r.id; vai('insieme', 'viaggio:' + r.id); }
      if (cal) api('salvaEvento', {evento: {tipo: 'insieme', chi: 'E', inizio: rec.inizio, fine: rec.fine, titolo: rec.emoji + ' ' + rec.titolo, categoria: 'Viaggio'}});
    });
  };
  if (v.id) $('#viElimina').onclick = function () {
    if (confirm('Eliminare il viaggio e tutto il suo programma?')) { chiudiFoglio(); eliminaRecord('Viaggi', 'viaggi', v.id); vai('insieme', 'viaggi'); }
  };
}
/** Card della Home: il viaggio in corso (con il programma di oggi) o il prossimo. */
function cardViaggio() {
  var v = viaggioAttivo(); if (!v) return '';
  var f = fase(v);
  if (f.quando === 'prima' && f.giorni > 60) return '';
  var h = '<div class="scheda" data-vai="insieme/viaggio:' + esc(v.id) + '"><div class="etichetta">' + esc(v.emoji || '✈️') + ' ' + esc(v.titolo) + '</div>';
  if (f.quando === 'prima') {
    var dp = daPrenotare(v);
    h += '<div class="titoloScheda">' + (f.giorni === 1 ? 'Si parte domani!' : 'Si parte ' + esc(traGiorni(f.giorni))) + '</div><div class="tenue">' + esc(dataBella(v.inizio)) +
      (dp.length ? ' · ' + plur(dp.length, 'cosa da prenotare', 'cose da prenotare') : ' · tutto prenotato ✓') + '</div>';
    var primo = tappeDi(v).filter(function (t) { return t.tipo === 'volo'; })[0];
    if (f.giorni <= 2 && primo) h += '<div class="tenue" style="margin-top:6px">' + iconaTappa(primo.tipo) + ' ' + esc(primo.titolo) + (primo.ora ? ' alle ' + esc(primo.ora) : '') + '</div>';
  } else {
    var oggi = tappeDi(v).filter(function (t) { return t.data === oggiYmd(); }), tit = oggi.filter(function (t) { return t.tipo === 'giorno'; })[0];
    h += '<div class="titoloScheda">Giorno ' + f.n + ' di ' + f.tot + (tit ? ' · ' + esc(tit.titolo) : '') + '</div>';
    var ora = new Date(), hh = String(ora.getHours()).padStart(2, '0') + ':' + String(ora.getMinutes()).padStart(2, '0');
    var prossime = oggi.filter(function (t) { return t.tipo !== 'giorno' && (!t.ora || t.ora >= hh); }).slice(0, 4);
    h += prossime.length ? prossime.map(function (t) {
      return '<div class="riga"><span class="icona-tappa">' + iconaTappa(t.tipo) + '</span><div class="cosa"><b>' + (t.ora ? '<span class="ora-evento">' + esc(t.ora) + '</span> ' : '') + esc(t.titolo) + '</b></div></div>';
    }).join('') : '<div class="tenue">Programma di oggi finito. Buona serata 🩷</div>';
  }
  return h + '</div>';
}
/** Le tappe dei viaggi di un giorno, per il calendario. */
function tappeDelGiorno(g) {
  return lista('tappe').filter(function (t) { return t.data === g && t.tipo !== 'giorno' && t.ora; })
    .sort(function (a, b) { return String(a.ora).localeCompare(String(b.ora)); });
}

/* ---------- foglio dal basso ---------- */
function apriFoglio(html) {
  chiudiFoglio();
  var v = document.createElement('div'); v.className = 'velo'; v.onclick = chiudiFoglio;
  var f = document.createElement('div'); f.className = 'foglio'; f.innerHTML = '<div class="maniglia"></div>' + html;
  document.body.appendChild(v); document.body.appendChild(f);
}
function chiudiFoglio() { document.querySelectorAll('.velo, .foglio').forEach(function (x) { x.remove(); }); }

/* ================= partenza ================= */
function leggiHash() {
  var h = location.hash.slice(1).split('/');
  if (h[0] === 'noi') h[0] = 'io';
  if (['home', 'calendario', 'pensieri', 'insieme', 'io'].indexOf(h[0]) >= 0) { stato.vista = h[0]; stato.sotto = h[1] || ''; }
}
window.addEventListener('hashchange', function () { leggiHash(); disegna(); });
(function () {
  leggiHash();
  window.addEventListener('online', ricarica);
  setInterval(function () { if (!document.hidden && sbloccata) ricarica(); }, 60000);
  if (!leggi('token')) { $('#mail').value = leggi('mail'); mostra('accesso'); return; }
  if (leggi('faceid')) { entra(false); sbloccata = false; chiediSblocco(); return; }
  sbloccata = true;
  entra(false);
})();
