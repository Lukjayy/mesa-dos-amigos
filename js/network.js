/* ==========================================================================
   network.js: transporte da sala (PeerJS / WebRTC)

   Os jogos e o lobby só conhecem estas funções:
     Net.createRoom()            -> Promise<{ code, link }>
     Net.joinRoom(code)          -> Promise<void>
     Net.sendToHost(msg)         convidado -> host
     Net.sendToPeer(peerId, msg) host -> um convidado
     Net.broadcast(msg)          host -> todos os convidados
     Net.dropPeer(peerId)        host encerra a conexão de um convidado
     Net.leave()                 sai da sala e limpa tudo
     Net.on(evento, fn)

   Eventos:
     status    ({ state, text, detail })   state: idle | connecting | host | guest | failed
     open      ()                          convidado: canal com o host aberto (inclui reconexão)
     message   (from, msg)                 from = peerId do convidado, ou 'host'
     peerleave (peerId)                    host: um convidado caiu ou saiu
     hostlost  ()                          convidado: o host encerrou ou não voltou

   Para trocar o transporte (WebSocket, Firebase etc.), basta reescrever este
   arquivo mantendo as mesmas funções e eventos.
   ========================================================================== */
(function () {
  'use strict';

  // Versão fixa e com hash de integridade: se o arquivo do CDN mudar, o navegador recusa.
  const PEERJS_URLS = [
    'https://unpkg.com/peerjs@1.5.5/dist/peerjs.min.js',
    'https://cdn.jsdelivr.net/npm/peerjs@1.5.5/dist/peerjs.min.js'
  ];
  const PEERJS_HASH = 'sha384-x0YgkOr/3UOZP2CRDxGW9e0Q+2Qjyr3uJrm4xU32Y7ZCNAo7Cc7bjhrZMi/dwczu';

  // null = servidores STUN/TURN públicos que já vêm no PeerJS.
  // Se 4G/5G bloquear conexões com frequência, coloque aqui um TURN próprio, por exemplo:
  // [{ urls: 'stun:stun.l.google.com:19302' },
  //  { urls: 'turn:SEU-SERVIDOR:3478', username: 'usuario', credential: 'senha' }]
  const ICE_SERVERS = null;

  const ID_PREFIX = 'mesa-dos-amigos-v1-';
  const OPEN_TIMEOUT = 15000;     // tempo máximo para abrir cada conexão
  const PING_EVERY = 4000;
  const SILENCE_LIMIT = 15000;    // sem notícia por esse tempo = caiu
  const RECONNECT_WINDOW = 25000; // quanto tempo o convidado tenta achar o host de novo

  const TEXT = {
    idle: 'Fora da sala',
    connecting: 'Conectando...',
    host: 'Conectado (Host)',
    guest: 'Conectado à sala',
    failed: 'Falha na conexão P2P'
  };

  const listeners = {};
  const guests = new Map();  // host: peerId -> { conn, seen }
  let peer = null;
  let hostConn = null;       // convidado: canal com o host
  let hostSeen = 0;
  let role = null;           // 'host' | 'guest' | null
  let code = null;
  let session = 0;           // muda a cada criar/entrar/sair; invalida callbacks antigos
  let heartbeat = null;
  let lastBeat = 0;
  let reconnecting = false;
  let status = { state: 'idle', text: TEXT.idle, detail: '' };

  function on(name, fn) { (listeners[name] = listeners[name] || []).push(fn); }
  function emit(name, ...args) { (listeners[name] || []).forEach(fn => fn(...args)); }
  function setStatus(state, detail) {
    status = { state, text: TEXT[state], detail: detail || '' };
    emit('status', status);
  }
  const wait = ms => new Promise(r => setTimeout(r, ms));
  function fail(kind, message) { const e = new Error(message); e.kind = kind; return e; }

  /* ---------- PeerJS ---------- */
  function loadScript(url) {
    return new Promise((ok, no) => {
      const s = document.createElement('script');
      s.src = url; s.integrity = PEERJS_HASH; s.crossOrigin = 'anonymous';
      s.onload = ok;
      s.onerror = () => { s.remove(); no(new Error(url)); };
      document.head.appendChild(s);
    });
  }
  async function ensurePeerJS() {
    for (const url of PEERJS_URLS) {
      if (window.Peer) return;
      try { await loadScript(url); } catch (e) { /* tenta o próximo CDN */ }
    }
    if (!window.Peer) throw fail('network', 'Não foi possível carregar o PeerJS. Confira sua internet.');
  }

  function openPeer(id) {
    return new Promise((ok, no) => {
      const options = { debug: 0 };
      if (ICE_SERVERS) options.config = { iceServers: ICE_SERVERS };
      const p = id ? new window.Peer(id, options) : new window.Peer(options);
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        p.destroy();
        no(fail('network', 'O servidor de conexão demorou para responder.'));
      }, OPEN_TIMEOUT);
      p.once('open', () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        ok(p);
      });
      p.on('error', err => {
        if (settled) return; // depois de aberto, quem trata é o host ou o convidado
        settled = true;
        clearTimeout(timer);
        p.destroy();
        if (err.type === 'unavailable-id') no(fail('taken', 'Código já em uso.'));
        else if (err.type === 'browser-incompatible') no(fail('browser', 'Este navegador não suporta WebRTC.'));
        else no(fail('network', 'Sem acesso ao servidor de conexão.'));
      });
    });
  }

  function rawSend(conn, msg) {
    if (!conn || !conn.open) return false;
    try { conn.send(JSON.stringify(msg)); return true; } catch (e) { return false; }
  }
  function parse(data) {
    if (typeof data !== 'string' || data.length > 200000) return null;
    try {
      const m = JSON.parse(data);
      return m && typeof m === 'object' ? m : null;
    } catch (e) { return null; }
  }

  /* ---------- Host ---------- */
  function newCode() {
    const n = crypto.getRandomValues(new Uint32Array(1))[0] % 9000 + 1000;
    return 'mesa-' + n;
  }

  async function createRoom() {
    leave();
    const mine = ++session;
    setStatus('connecting');
    try {
      await ensurePeerJS();
      let p = null, c = null;
      for (let i = 0; i < 6 && !p; i++) {
        c = newCode();
        try { p = await openPeer(ID_PREFIX + c); }
        catch (e) { if (e.kind !== 'taken') throw e; }
      }
      if (!p) throw fail('network', 'Não foi possível reservar um código de sala.');
      if (mine !== session) { p.destroy(); throw fail('cancelled', 'Cancelado.'); }
      peer = p; role = 'host'; code = c;
      peer.on('connection', acceptGuest);
      peer.on('error', () => {});
      // Perder o servidor de sinalização não derruba quem já está na mesa,
      // mas impede novas entradas. Por isso o host sempre volta a se registrar.
      peer.on('disconnected', () => setTimeout(reviveSignal, 1500));
      startHeartbeat();
      setStatus('host');
      return { code, link: inviteLink(code) };
    } catch (e) {
      if (mine === session) setStatus('failed', e.message);
      throw e;
    }
  }

  function reviveSignal() {
    if (role !== 'host' || !peer || peer.destroyed || !peer.disconnected) return;
    try { peer.reconnect(); } catch (e) { /* o batimento tenta de novo */ }
  }

  function acceptGuest(conn) {
    conn.on('open', () => guests.set(conn.peer, { conn, seen: Date.now() }));
    conn.on('data', data => {
      const g = guests.get(conn.peer);
      if (!g || g.conn !== conn) return;
      g.seen = Date.now();
      const msg = parse(data);
      if (!msg || msg.$ === 'pong') return;
      if (msg.$ === 'bye') return forgetGuest(conn.peer);
      emit('message', conn.peer, msg);
    });
    conn.on('close', () => forgetGuest(conn.peer, conn));
    conn.on('error', () => forgetGuest(conn.peer, conn));
  }

  function forgetGuest(id, conn) {
    const g = guests.get(id);
    if (!g || (conn && g.conn !== conn)) return;
    guests.delete(id);
    try { g.conn.close(); } catch (e) { /* já fechada */ }
    emit('peerleave', id);
  }

  /* ---------- Convidado ---------- */
  function connectOnce(c) {
    return new Promise((ok, no) => {
      let done = false, p = null;
      const finish = (err, conn) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        if (err) { if (p) p.destroy(); no(err); } else ok({ p, conn });
      };
      const timer = setTimeout(() => finish(fail('blocked',
        'A sala existe, mas a rede bloqueou a conexão direta.')), OPEN_TIMEOUT);
      openPeer().then(opened => {
        if (done) return opened.destroy();
        p = opened;
        p.on('error', err => finish(err.type === 'peer-unavailable'
          ? fail('notfound', 'Sala não encontrada. Confira o código com quem criou a mesa.')
          : fail('network', 'A conexão falhou no meio do caminho.')));
        const conn = p.connect(ID_PREFIX + c, { reliable: true });
        conn.on('open', () => finish(null, conn));
        conn.on('error', () => finish(fail('blocked', 'A rede bloqueou a conexão direta.')));
      }).catch(finish);
    });
  }

  function useHostConn(p, conn) {
    peer = p; hostConn = conn; hostSeen = Date.now();
    conn.on('data', data => {
      if (hostConn !== conn) return;
      hostSeen = Date.now();
      const msg = parse(data);
      if (!msg) return;
      if (msg.$ === 'ping') return rawSend(conn, { $: 'pong' });
      if (msg.$ === 'bye') return hostGone();
      emit('message', 'host', msg);
    });
    const lost = () => { if (hostConn === conn) reconnect(); };
    conn.on('close', lost);
    conn.on('error', lost);
  }

  async function joinRoom(rawCode) {
    leave();
    const mine = ++session;
    const c = normalizeCode(rawCode);
    setStatus('connecting');
    try {
      if (!c) throw fail('notfound', 'Código inválido. Ele tem este formato: mesa-4821.');
      await ensurePeerJS();
      const { p, conn } = await connectOnce(c);
      if (mine !== session) { p.destroy(); throw fail('cancelled', 'Cancelado.'); }
      role = 'guest'; code = c;
      useHostConn(p, conn);
      startHeartbeat();
      setStatus('guest');
      emit('open');
    } catch (e) {
      if (mine === session) setStatus('failed', e.message);
      throw e;
    }
  }

  async function reconnect() {
    if (reconnecting || role !== 'guest') return;
    reconnecting = true;
    const mine = session;
    const deadline = Date.now() + RECONNECT_WINDOW;
    hostConn = null;
    if (peer) peer.destroy();
    peer = null;
    setStatus('connecting', 'A conexão caiu. Tentando voltar para a mesa.');
    let missing = 0;
    while (Date.now() < deadline && mine === session) {
      try {
        const { p, conn } = await connectOnce(code);
        if (mine !== session) { p.destroy(); return; }
        reconnecting = false;
        useHostConn(p, conn);
        setStatus('guest');
        emit('open');
        return;
      } catch (e) {
        // O servidor confirmou várias vezes que o host não existe mais.
        if (e.kind === 'notfound' && ++missing >= 4) break;
        await wait(1500);
      }
    }
    if (mine === session) hostGone();
  }

  function hostGone() {
    leave();
    emit('hostlost');
  }

  /* ---------- Batimento ---------- */
  function startHeartbeat() {
    clearInterval(heartbeat);
    lastBeat = Date.now();
    heartbeat = setInterval(beat, PING_EVERY);
  }
  function beat() {
    const now = Date.now();
    // O celular congela a página em segundo plano. Ao voltar, dá uma nova
    // chance a todos em vez de considerar que a mesa inteira caiu.
    const wasFrozen = now - lastBeat > PING_EVERY * 2.5;
    lastBeat = now;
    if (role === 'host') {
      reviveSignal();
      guests.forEach((g, id) => {
        if (wasFrozen) g.seen = now;
        if (now - g.seen > SILENCE_LIMIT) forgetGuest(id);
        else rawSend(g.conn, { $: 'ping' });
      });
    } else if (role === 'guest' && hostConn) {
      if (wasFrozen) hostSeen = now;
      if (now - hostSeen > SILENCE_LIMIT) reconnect();
    }
  }

  /* ---------- API ---------- */
  function sendToHost(msg) { return rawSend(hostConn, msg); }
  function sendToPeer(id, msg) { const g = guests.get(id); return g ? rawSend(g.conn, msg) : false; }
  function broadcast(msg) { guests.forEach(g => rawSend(g.conn, msg)); }
  function dropPeer(id) { setTimeout(() => forgetGuest(id), 300); }

  function sayBye() {
    if (role === 'host') broadcast({ $: 'bye' });
    else if (role === 'guest') rawSend(hostConn, { $: 'bye' });
  }

  function leave() {
    sayBye();
    session++;
    clearInterval(heartbeat);
    const old = peer;
    peer = null; hostConn = null; role = null; code = null; reconnecting = false;
    guests.clear();
    if (old) setTimeout(() => old.destroy(), 250); // dá tempo do "bye" sair
    if (status.state !== 'idle') setStatus('idle');
  }

  function normalizeCode(raw) {
    const digits = String(raw || '').match(/\d{4}/);
    return digits ? 'mesa-' + digits[0] : null;
  }
  function inviteLink(c) {
    const u = new URL('./', location.href);
    u.search = '?sala=' + encodeURIComponent(c);
    return u.href;
  }

  window.addEventListener('pagehide', sayBye);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && role) beat();
  });

  window.Net = {
    createRoom, joinRoom, sendToHost, sendToPeer, broadcast, dropPeer, leave, on,
    normalizeCode, inviteLink,
    get role() { return role; },
    get code() { return code; },
    get status() { return status; }
  };
})();
