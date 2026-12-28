/* ==========================================================================
   lobby.js: lobby, sala de espera e condução da partida

   Host: guarda a lista de jogadores e o estado completo do jogo, valida cada
   jogada e envia para cada pessoa somente a visão dela (game.view).
   Convidado: envia a intenção de jogada e desenha a visão que recebeu.
   ========================================================================== */
(function () {
  'use strict';
  const { games, esc } = MDA;
  const ORDER = ['poker', 'pife', 'cacheta', 'domino', 'fubica', 'dama'];
  const MAX = 4;
  const OFFLINE_GRACE = 20000; // tempo para voltar antes da jogada automática
  const $ = id => document.getElementById(id);

  const store = {
    get(area, k) { try { return area.getItem(k); } catch (e) { return null; } },
    set(area, k, v) { try { area.setItem(k, v); } catch (e) { /* modo privado */ } }
  };

  let myName = store.get(localStorage, 'mda-nome') || '';
  let picked = store.get(localStorage, 'mda-jogo');
  if (!ORDER.includes(picked)) picked = 'poker';
  let me = null;        // meu id público na sala
  let room = null;      // último retrato da sala (igual para todos)
  let current = null;   // última visão da partida
  let H = null;         // dados que só existem no host
  let busy = false;     // evita toque duplo enquanto o host responde
  let busyTimer = null;

  const isHost = () => !!H;

  /* ====================== Mini mesas do lobby ====================== */
  const chip = (x, y, c) => `<circle cx="${x}" cy="${y}" r="5" fill="${c}" stroke="#fff" stroke-width="1.6" stroke-dasharray="3 2.2"/>`;
  const mini = (x, y, rot, color, s) => `<g transform="translate(${x} ${y}) rotate(${rot})"><rect x="-8" y="-11.5" width="16" height="23" rx="2.6" fill="#fffdf7"/><use href="#s-${s}" x="-5.5" y="-5.5" width="11" height="11" style="color:${color}"/></g>`;
  const RED = '#d3202f', INK = '#1c1420';
  const dot = (x, y, c) => `<circle cx="${x}" cy="${y}" r="1.7" fill="${c}"/>`;
  const THUMB = {
    poker: `<ellipse cx="80" cy="52" rx="72" ry="42" fill="#5a2a1b"/><ellipse cx="80" cy="50" rx="65" ry="36" fill="#14734f"/><ellipse cx="80" cy="50" rx="54" ry="27" fill="none" stroke="#0e5a3d" stroke-width="2"/>` +
      mini(56, 48, 0, RED, 'H') + mini(74, 48, 0, INK, 'S') + mini(92, 48, 0, RED, 'D') + mini(110, 48, 0, INK, 'C') + chip(34, 50, '#d3202f') + chip(40, 58, '#1f5fd0') + chip(126, 60, '#e0a526'),
    pife: `<rect x="8" y="10" width="144" height="82" rx="36" fill="#dcae74"/><rect x="15" y="16" width="130" height="70" rx="30" fill="#8a1c64"/>` +
      mini(56, 56, -18, INK, 'S') + mini(68, 51, -9, INK, 'C') + mini(80, 49, 0, RED, 'D') + mini(92, 51, 9, RED, 'H') + mini(104, 56, 18, INK, 'S'),
    cacheta: `<rect x="8" y="10" width="144" height="82" rx="36" fill="#c98f4e"/><rect x="15" y="16" width="130" height="70" rx="30" fill="#4a2a8c"/>` +
      mini(64, 50, 90, RED, 'D') + `<rect x="66" y="37" width="18" height="26" rx="3" fill="#b3243c" stroke="#fffdf7" stroke-width="2"/>` + mini(104, 50, 6, INK, 'C') +
      [0, 1, 2].map(i => `<use href="#s-H" x="${28}" y="${32 + i * 13}" width="10" height="10" style="color:#ff6d7f"/>`).join(''),
    domino: `<rect x="10" y="8" width="140" height="86" rx="14" fill="#0b3f8f"/><rect x="16" y="14" width="128" height="74" rx="9" fill="#1567c9"/>` +
      [[34, 44, 0], [62, 44, 0], [84, 37, 1], [106, 44, 0]].map(([x, y, v]) => v
        ? `<rect x="${x - 7}" y="${y - 7}" width="14" height="28" rx="3" fill="#fffdf7"/><path d="M${x - 5} ${y + 7}h10" stroke="#b9b2a4"/>`
        : `<rect x="${x - 14}" y="${y}" width="28" height="14" rx="3" fill="#fffdf7"/><path d="M${x} ${y + 2}v10" stroke="#b9b2a4"/>`).join('') +
      dot(27, 51, '#d63aa0') + dot(38, 48, '#1f5fd0') + dot(44, 54, '#1f5fd0') + dot(53, 48, '#1f5fd0') + dot(58, 54, '#1f5fd0') + dot(66, 48, '#17924f') + dot(72, 54, '#17924f') + dot(72, 48, '#17924f') + dot(66, 54, '#17924f') + dot(69, 51, '#17924f') +
      dot(81, 34, '#17924f') + dot(87, 40, '#17924f') + dot(81, 40, '#17924f') + dot(87, 34, '#17924f') + dot(81, 48, '#17924f') + dot(87, 54, '#17924f') + dot(87, 48, '#17924f') + dot(81, 54, '#17924f') + dot(98, 51, '#17924f') + dot(113, 51, '#d63aa0'),
    fubica: `<rect x="34" y="5" width="92" height="92" rx="10" fill="#e8a765"/><rect x="39" y="10" width="82" height="82" rx="4" fill="#fffdf7"/>` +
      `<rect x="39" y="10" width="30" height="30" rx="4" fill="#2388e8"/><rect x="91" y="10" width="30" height="30" rx="4" fill="#f5b921"/><rect x="39" y="62" width="30" height="30" rx="4" fill="#e23d32"/><rect x="91" y="62" width="30" height="30" rx="4" fill="#22a052"/>` +
      `<path d="M69 40h22L80 51Z" fill="#2388e8"/><path d="M91 40v22L80 51Z" fill="#f5b921"/><path d="M91 62H69l11-11Z" fill="#22a052"/><path d="M69 62V40l11 11Z" fill="#e23d32"/>` +
      `<path d="M76.5 14h7v26h-7z" fill="#2388e8"/><path d="M91 47.500h26v7H91z" fill="#f5b921"/><path d="M76.500 62h7v26h-7z" fill="#22a052"/><path d="M43 47.500h26v7H43z" fill="#e23d32"/>` +
      [[54, 25, '#0f5fae'], [106, 25, '#b98200'], [54, 77, '#a3241c'], [106, 77, '#126d35']].map(([x, y, c]) => `<circle cx="${x}" cy="${y}" r="6" fill="#fffdf7" stroke="${c}" stroke-width="3"/>`).join(''),
    dama: `<rect x="34" y="5" width="92" height="92" rx="8" fill="#5b2d17"/>` +
      Array.from({ length: 36 }, (_, i) => { const r = Math.floor(i / 6), c = i % 6; return `<rect x="${41 + c * 13}" y="${12 + r * 13}" width="13" height="13" fill="${(r + c) % 2 ? '#8a4b2a' : '#f0d3a2'}"/>`; }).join('') +
      [[1, 0], [3, 0], [5, 0], [0, 1], [2, 1]].map(([c, r]) => `<circle cx="${47.5 + c * 13}" cy="${18.5 + r * 13}" r="4.800" fill="#2b1a22"/>`).join('') +
      [[0, 5], [2, 5], [4, 5], [3, 4], [2, 3]].map(([c, r]) => `<circle cx="${47.500 + c * 13}" cy="${18.500 + r * 13}" r="4.800" fill="#fff6e3" stroke="#c9a877"/>`).join('')
  };
  const thumb = id => `<svg class="thumb" viewBox="0 0 160 102" aria-hidden="true">${THUMB[id]}</svg>`;

  /* ====================== Navegação ====================== */
  function show(screen) {
    for (const s of ['home', 'room', 'game']) $(s).hidden = s !== screen;
    document.body.dataset.screen = screen;
    const inGame = screen === 'game';
    document.body.dataset.game = inGame && current ? current.game : '';
    $('gameTitle').textContent = inGame && current ? games[current.game].name : '';
    $('btnRules').hidden = !inGame;
    $('btnBack').hidden = !(inGame && isHost());
    $('btnLeave').hidden = screen === 'home';
    if (!inGame) document.title = 'Mesa dos Amigos';
  }

  function toast(text, kind) {
    const el = document.createElement('div');
    el.className = 'toast ' + (kind || '');
    el.textContent = text;
    $('toasts').append(el);
    while ($('toasts').children.length > 3) $('toasts').firstChild.remove();
    setTimeout(() => el.remove(), 3400);
  }

  function dialog(title, html, buttons) {
    $('msgTitle').textContent = title;
    $('msgBody').innerHTML = html;
    const box = $('msgButtons');
    box.innerHTML = '';
    buttons.forEach(([label, fn, cls]) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'btn ' + (cls || 'line'); b.textContent = label;
      b.onclick = () => { $('dlgMsg').close(); if (fn) fn(); };
      box.append(b);
    });
    if (!$('dlgMsg').open) $('dlgMsg').showModal();
  }

  function goHome() {
    H = null; room = null; current = null; me = null; busy = false;
    $('over').hidden = true;
    $('stage').innerHTML = '';
    $('reconnect').hidden = true;
    history.replaceState(null, '', './');
    show('home');
  }

  function leaveRoom() {
    if (isHost()) clearTimeout(H.timer);
    else Net.sendToHost({ t: 'leave' });
    Net.leave();
    goHome();
  }

  /* ====================== Lobby ====================== */
  function drawTables() {
    $('tables').innerHTML = ORDER.map(id => {
      const g = games[id];
      return `<button type="button" role="radio" class="pick" data-id="${id}" aria-checked="${id === picked}">` +
        `${thumb(id)}<strong>${g.name}</strong><span>${g.tagline}</span></button>`;
    }).join('');
    $('btnCreate').textContent = 'Criar sala de ' + games[picked].name;
  }
  $('tables').addEventListener('click', e => {
    const b = e.target.closest('.pick');
    if (!b) return;
    picked = b.dataset.id;
    store.set(localStorage, 'mda-jogo', picked);
    drawTables();
    $('tables').querySelector(`[data-id="${picked}"]`).focus();
  });

  function readName(input) {
    const n = input.value.replace(/\s+/g, ' ').trim().slice(0, 14);
    if (!n) { input.focus(); input.reportValidity(); return false; }
    myName = n;
    store.set(localStorage, 'mda-nome', n);
    $('inName').value = $('inInviteName').value = n;
    return true;
  }
  function showError(el, msg) { el.textContent = msg || ''; el.hidden = !msg; }
  function lock(form, on) { form.querySelectorAll('button,input').forEach(x => { x.disabled = on; }); }

  $('formName').addEventListener('submit', async e => {
    e.preventDefault();
    if (!readName($('inName'))) return;
    showError($('homeError'));
    lock($('formName'), true);
    try {
      const { code } = await Net.createRoom();
      H = { players: [], game: picked, opts: {}, bench: [], match: null, timer: null };
      const mine = addPlayer(myName, 'host', null);
      me = mine.pid;
      history.replaceState(null, '', './?sala=' + code);
      pushRoom();
    } catch (err) {
      if (err.kind !== 'cancelled') showError($('homeError'), err.message + ' Tente criar a sala de novo.');
    } finally { lock($('formName'), false); }
  });

  $('formJoin').addEventListener('submit', e => {
    e.preventDefault();
    showError($('homeError'));
    const code = Net.normalizeCode($('inCode').value);
    if (!code) return showError($('homeError'), 'O código tem este formato: mesa-4821.');
    if (!readName($('inName'))) return;
    join(code, $('formJoin'), $('homeError'));
  });

  async function join(code, form, errorBox) {
    showError(errorBox);
    lock(form, true);
    try {
      await Net.joinRoom(code);
      history.replaceState(null, '', './?sala=' + code);
    } catch (err) {
      if (err.kind === 'cancelled') return;
      const tip = err.kind === 'blocked'
        ? ' Tente trocar entre Wi-Fi e 4G/5G, ou peça para outra pessoa criar a sala.' : '';
      showError(errorBox, err.message + tip);
    } finally { lock(form, false); }
  }

  /* Convite por link */
  function openInvite(code) {
    $('inviteCode').textContent = code;
    $('inInviteName').value = myName;
    $('inCode').value = code;
    $('dlgInvite').showModal();
  }
  $('formInvite').addEventListener('submit', e => {
    e.preventDefault();
    if (readName($('inInviteName'))) join($('inviteCode').textContent, $('formInvite'), $('inviteError'));
  });
  $('btnInviteCancel').onclick = () => { $('dlgInvite').close(); history.replaceState(null, '', './'); };

  /* ====================== Host: jogadores ====================== */
  const token = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), b => b.toString(16).padStart(2, '0')).join('');

  function addPlayer(name, conn, tok) {
    let n = String(name || '').replace(/\s+/g, ' ').trim().slice(0, 14) || 'Jogador';
    const base = n;
    for (let i = 2; H.players.some(p => p.name === n); i++) n = base.slice(0, 12) + ' ' + i;
    const used = H.players.map(p => p.color);
    const p = {
      pid: token().slice(0, 6), name: n, conn, token: tok, online: true,
      color: [0, 1, 2, 3].find(c => !used.includes(c)) || 0
    };
    H.players.push(p);
    return p;
  }
  const byConn = conn => H.players.find(p => p.conn === conn);

  function hello(conn, msg) {
    const tok = typeof msg.token === 'string' ? msg.token.slice(0, 64) : null;
    const alt = typeof msg.alt === 'string' ? msg.alt.slice(0, 64) : null;
    let p = byConn(conn);
    if (!p) {
      // Mesma aba voltando (token) ou aba reaberta (alt, só se a cadeira estiver vaga)
      p = H.players.find(x => x.token && x.token === tok) ||
          H.players.find(x => x.token && x.token === alt && !x.online);
      if (p) {
        const old = p.conn;
        p.conn = conn; p.online = true;
        if (old && old !== conn) Net.dropPeer(old);
        notifyAll(p.name + ' voltou para a mesa', 'good');
      } else {
        if (H.players.length >= MAX && !H.match) {
          const gone = H.players.find(x => !x.online);
          if (gone) removePlayer(gone);
        }
        if (H.players.length >= MAX) {
          Net.sendToPeer(conn, { t: 'reject', reason: 'A mesa já está cheia: o máximo é de 4 jogadores.' });
          return Net.dropPeer(conn);
        }
        p = addPlayer(msg.name, conn, token());
        notifyAll(p.name + ' entrou na sala', 'good', p);
      }
    }
    Net.sendToPeer(conn, { t: 'welcome', pid: p.pid, token: p.token });
    pushRoom();
    if (H.match) pushViews();
  }

  function removePlayer(p) {
    H.players = H.players.filter(x => x !== p);
    H.bench = H.bench.filter(x => x !== p.pid);
  }

  function dropped(conn, left) {
    const p = byConn(conn);
    if (!p) return;
    p.conn = null; p.online = false;
    if (left) p.token = null;
    const playing = H.match && H.match.seats.includes(p.pid);
    if (left && !playing) removePlayer(p);
    notifyAll(p.name + (left ? ' saiu da sala' : ' caiu. A cadeira fica guardada para quando voltar'), 'bad');
    pushRoom();
    if (H.match) pushViews();
  }

  function notifyAll(text, kind, except) {
    H.players.forEach(p => {
      if (p === except || !p.online) return;
      if (p.conn === 'host') toast(text, kind);
      else Net.sendToPeer(p.conn, { t: 'toast', text, kind });
    });
  }

  function pushRoom() {
    const snap = {
      code: Net.code, game: H.game, opts: optsFor(H.game), bench: H.bench,
      playing: H.match ? H.match.seats : null,
      players: H.players.map(p => ({ pid: p.pid, name: p.name, color: p.color, online: p.online, host: p.conn === 'host' }))
    };
    Net.broadcast({ t: 'room', room: snap });
    gotRoom(snap);
  }

  /* ====================== Host: partida ====================== */
  function optsFor(id) {
    const out = {};
    (games[id].options || []).forEach(o => {
      const v = H.opts[id] && H.opts[id][o.id];
      out[o.id] = o.values.some(([x]) => x === v) ? v : o.values[0][0];
    });
    return out;
  }
  // Quem joga: presentes primeiro, banco só completa se faltar gente.
  function whoPlays(players, bench, max) {
    const on = players.filter(p => p.online);
    return on.filter(p => !bench.includes(p.pid)).concat(on.filter(p => bench.includes(p.pid))).slice(0, max);
  }
  const lineup = () => whoPlays(H.players, H.bench, games[H.game].max);

  function startMatch() {
    const g = games[H.game];
    const list = lineup();
    if (list.length < g.min) return toast('Precisa de pelo menos ' + g.min + ' jogadores na mesa', 'bad');
    H.match = { game: H.game, seats: list.map(p => p.pid), state: g.create(list.map(p => p.name), optsFor(H.game)) };
    pushRoom();
    pushViews();
  }

  function endMatch() {
    clearTimeout(H.timer);
    H.match = null;
    H.players.filter(p => !p.online && !p.token && p.conn !== 'host').forEach(removePlayer);
    Net.broadcast({ t: 'end' });
    current = null;
    pushRoom();
  }

  function pushViews() {
    const { game, state, seats } = H.match;
    const g = games[game];
    const table = seats.map(pid => {
      const p = H.players.find(x => x.pid === pid);
      return p ? { name: p.name, color: p.color, online: p.online } : { name: 'Saiu', color: 0, online: false };
    });
    const over = g.over(state);
    H.players.forEach(p => {
      if (!p.online) return;
      const seat = seats.indexOf(p.pid);
      const msg = { t: 'view', game, me: seat, seats: table, over, waiting: g.waiting(state), view: g.view(state, seat) };
      if (p.conn === 'host') gotView(msg); else Net.sendToPeer(p.conn, msg);
    });
    armTimer();
  }

  // Avanços automáticos do jogo e jogadas de quem está desconectado.
  function armTimer() {
    clearTimeout(H.timer);
    const m = H.match;
    const g = games[m.game];
    if (g.over(m.state)) return;
    const auto = g.timer(m.state);
    if (auto) { H.timer = setTimeout(() => apply(-1, auto.act), auto.ms); return; }
    const seat = g.waiting(m.state).find(s => {
      const p = H.players.find(x => x.pid === m.seats[s]);
      return !p || !p.online;
    });
    if (seat === undefined) return;
    const p = H.players.find(x => x.pid === m.seats[seat]);
    const ms = p && p.token ? OFFLINE_GRACE : 1500; // quem saiu de vez não segura a mesa
    H.timer = setTimeout(() => apply(seat, g.auto(m.state, seat)), ms);
  }

  // Toda jogada passa por aqui. Trabalha em cópia: jogada inválida não suja o estado.
  function apply(seat, act) {
    const m = H && H.match;
    if (!m) return 'A partida já terminou';
    const copy = JSON.parse(JSON.stringify(m.state));
    let err;
    try { err = games[m.game].act(copy, seat, act); }
    catch (e) { console.error(e); err = 'Jogada inválida'; }
    if (err) return err;
    m.state = copy;
    pushViews();
    return null;
  }

  function playerAct(p, act) {
    if (!H.match || !act || typeof act !== 'object') return;
    const seat = H.match.seats.indexOf(p.pid);
    if (seat < 0) return;
    const err = apply(seat, act);
    if (!err) return;
    if (p.conn === 'host') gotError(err); else Net.sendToPeer(p.conn, { t: 'err', text: err });
  }

  /* ====================== Mensagens ====================== */
  Net.on('message', (from, msg) => {
    if (from !== 'host') { // sou o host
      if (!H) return;
      if (msg.t === 'hello') return hello(from, msg);
      const p = byConn(from);
      if (!p) return;
      if (msg.t === 'act') playerAct(p, msg.act);
      if (msg.t === 'leave') { dropped(from, true); Net.dropPeer(from); }
      return;
    }
    switch (msg.t) {
      case 'welcome':
        me = msg.pid;
        store.set(sessionStorage, 'mda-token-' + Net.code, msg.token);
        store.set(localStorage, 'mda-token-' + Net.code, msg.token);
        if ($('dlgInvite').open) $('dlgInvite').close();
        break;
      case 'room': gotRoom(msg.room); break;
      case 'view': gotView(msg); break;
      case 'end': current = null; busy = false; $('over').hidden = true; break;
      case 'err': gotError(msg.text); break;
      case 'toast': toast(msg.text, msg.kind); break;
      case 'reject':
      case 'kicked':
        Net.leave();
        if ($('dlgInvite').open) $('dlgInvite').close();
        goHome();
        dialog(msg.t === 'kicked' ? 'Você saiu da mesa' : 'Não deu para entrar', `<p>${esc(msg.reason)}</p>`, [['Voltar ao lobby', null, 'gold']]);
        break;
    }
  });
  Net.on('open', () => Net.sendToHost({
    t: 'hello', name: myName,
    token: store.get(sessionStorage, 'mda-token-' + Net.code),
    alt: store.get(localStorage, 'mda-token-' + Net.code)
  }));
  Net.on('peerleave', id => { if (H) dropped(id, false); });
  Net.on('hostlost', () => {
    goHome();
    dialog('O host desconectou e a sala foi encerrada', '<p>Volte ao lobby para criar uma nova sala ou entrar em outra.</p>', [['Voltar ao lobby', null, 'gold']]);
  });
  Net.on('status', s => {
    const el = $('status');
    el.dataset.state = s.state;
    el.lastElementChild.textContent = s.text;
    $('reconnect').hidden = !(s.state === 'connecting' && room && !isHost());
  });

  /* ====================== Sala de espera ====================== */
  function gotRoom(r) {
    room = r;
    if (current && r.playing) return;
    if (!r.playing) { current = null; $('over').hidden = true; }
    drawRoom();
    show('room');
  }

  function drawRoom() {
    const g = games[room.game];
    const host = isHost();
    const link = Net.inviteLink(room.code);
    const active = whoPlays(room.players, room.bench, g.max).map(p => p.pid);
    const crowded = room.players.filter(p => p.online).length > g.max;
    const chairs = Array.from({ length: MAX }, (_, i) => {
      const p = room.players[i];
      if (!p) return `<li class="chair empty chair-${i}"><span class="avatar">+</span><b>Cadeira livre</b></li>`;
      const role = !p.online ? 'Caiu, pode voltar' : p.host ? 'Host' : p.pid === me ? 'Você' : 'Na mesa';
      const note = p.online && crowded && !active.includes(p.pid) ? 'Assistindo' : role;
      const kick = host && !p.host ? `<button type="button" class="kick" data-kick="${p.pid}" title="Remover da sala" aria-label="Remover ${esc(p.name)}">✕</button>` : '';
      const swap = host && crowded && p.online ? `<button type="button" class="mini-btn" data-swap="${p.pid}">${active.includes(p.pid) ? 'Pôr para assistir' : 'Pôr para jogar'}</button>` : '';
      return `<li class="chair chair-${i} ${p.online ? '' : 'off'}"><span class="avatar c${p.color} ${p.online ? '' : 'off'}">${esc(p.name[0].toUpperCase())}</span><b>${esc(p.name)}</b><small>${note}</small>${swap}${kick}</li>`;
    }).join('');
    const options = (g.options || []).map(o => `<fieldset class="opt" ${host ? '' : 'disabled'}><legend>${o.label}</legend><div class="seg">` +
      o.values.map(([v, label]) => `<button type="button" data-opt="${o.id}" data-val="${v}" aria-pressed="${room.opts[o.id] === v}">${label}</button>`).join('') +
      `</div>${o.hint ? `<p>${o.hint}</p>` : ''}</fieldset>`).join('');
    const enough = active.length >= g.min;
    const count = g.min === g.max ? `${g.max} jogadores` : `${g.min} a ${g.max} jogadores`;

    $('room').innerHTML =
      `<div class="room-table" data-g="${room.game}">
        <ul class="chairs">${chairs}</ul>
        <div class="felt">${thumb(room.game)}
          <div class="invite"><span>Código da sala</span><strong>${esc(room.code)}</strong>
            <div class="row"><button type="button" class="btn gold" data-copy>Copiar link</button>
            <a class="btn wpp" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent('Bora jogar ' + g.name + '? Entra na mesa: ' + link)}">Enviar no WhatsApp</a></div>
          </div>
        </div>
      </div>
      <div class="room-side">
        ${host ? `<div class="switcher" role="radiogroup" aria-label="Jogo">${ORDER.map(id => `<button type="button" role="radio" data-game="${id}" aria-checked="${id === room.game}">${games[id].name}</button>`).join('')}</div>` : ''}
        <h2>${g.name}</h2>
        <p class="lead">${g.about} <span class="count">${count}.</span></p>
        ${options}
        ${room.playing ? '<p class="waiting">Tem uma partida em andamento. Você entra na próxima.</p>'
          : host ? `<button type="button" class="btn gold big" data-start ${enough ? '' : 'disabled'}>${enough ? 'Começar partida' : 'Esperando mais jogadores'}</button>`
            : '<p class="waiting">Esperando o host começar a partida.</p>'}
        <button type="button" class="btn plain" data-rules>Ver regras</button>
      </div>`;
  }

  $('room').addEventListener('click', async e => {
    const b = e.target.closest('button');
    if (!b) return;
    const d = b.dataset;
    if ('copy' in d) {
      const link = Net.inviteLink(room.code);
      try { await navigator.clipboard.writeText(link); toast('Link copiado', 'good'); }
      catch (err) { dialog('Copie o link da sala', `<input readonly value="${esc(link)}" onfocus="this.select()">`, [['Fechar']]); }
    }
    if ('rules' in d) openRules(room.game);
    if (!isHost()) return;
    if (d.game) { H.game = picked = d.game; H.bench = []; store.set(localStorage, 'mda-jogo', picked); pushRoom(); }
    if (d.opt) { (H.opts[H.game] = H.opts[H.game] || {})[d.opt] = d.val; pushRoom(); }
    if (d.kick) {
      const p = H.players.find(x => x.pid === d.kick);
      if (p) {
        const conn = p.conn;
        removePlayer(p);
        if (conn) { Net.sendToPeer(conn, { t: 'kicked', reason: 'O host liberou a sua cadeira.' }); Net.dropPeer(conn); }
        pushRoom();
      }
    }
    if (d.swap) {
      const on = lineup().map(p => p.pid);
      const spare = H.players.find(p => p.online && !on.includes(p.pid));
      const next = on.includes(d.swap)
        ? on.map(x => (x === d.swap && spare ? spare.pid : x))
        : on.slice(0, -1).concat(d.swap);
      H.bench = H.players.map(p => p.pid).filter(x => !next.includes(x));
      pushRoom();
    }
    if ('start' in d) startMatch();
  });

  function openRules(id) { dialog(games[id].name, games[id].rules, [['Entendi', null, 'gold']]); }
  $('btnRules').onclick = () => current && openRules(current.game);
  $('btnBack').onclick = () => dialog('Encerrar esta partida?', '<p>Todos voltam para a sala e o placar atual é perdido.</p>', [['Continuar jogando'], ['Encerrar partida', endMatch, 'danger']]);
  $('btnLeave').onclick = () => isHost()
    ? dialog('Fechar a sala?', '<p>Você é o host. Se sair, a sala acaba para todo mundo.</p>', [['Ficar'], ['Fechar sala', leaveRoom, 'danger']])
    : dialog('Sair da sala?', '<p>Se a partida estiver rolando, suas jogadas passam a ser automáticas.</p>', [['Ficar'], ['Sair da sala', leaveRoom, 'danger']]);
  $('brand').onclick = () => { if (!$('home').hidden) window.scrollTo(0, 0); else $('btnLeave').click(); };

  /* ====================== Partida na tela ====================== */
  function gotError(text) { busy = false; toast(text, 'bad'); }

  function gotView(msg) {
    const fresh = !current || current.game !== msg.game;
    busy = false;
    current = msg;
    if (fresh) { $('stage').innerHTML = ''; $('stage').onclick = $('stage').onkeydown = null; $('stage').className = 'g-' + msg.game; }
    if ($('game').hidden) show('game');
    games[msg.game].render($('stage'), msg.view, {
      me: msg.me, seats: msg.seats, waiting: msg.waiting, fresh, toast, isHost: isHost(),
      send(act) {
        if (msg.me < 0 || busy) return;
        busy = true;
        clearTimeout(busyTimer);
        busyTimer = setTimeout(() => { busy = false; }, 1500);
        if (isHost()) playerAct(H.players.find(p => p.conn === 'host'), act);
        else if (!Net.sendToHost({ t: 'act', act })) { busy = false; toast('Sem conexão com o host agora', 'bad'); }
      }
    });
    const mine = msg.me >= 0 && msg.waiting.includes(msg.me) && !msg.over;
    document.title = (mine ? 'Sua vez! ' : '') + games[msg.game].name + ' | Mesa dos Amigos';
    drawOver(msg);
  }

  function drawOver(msg) {
    const box = $('over');
    box.hidden = !msg.over;
    if (!msg.over) return;
    const w = msg.over.winners;
    const names = w.map(s => msg.seats[s].name);
    const title = !w.length ? 'Empate' : w.includes(msg.me) ? 'Você venceu!' : names.join(' e ') + (names.length > 1 ? ' venceram' : ' venceu');
    box.innerHTML = `<div><strong>${esc(title)}</strong><p>${esc(msg.over.text)}</p>` +
      (isHost() ? '<button type="button" class="btn gold" data-again>Jogar de novo</button><button type="button" class="btn line" data-room>Voltar à sala</button>'
        : '<p class="waiting">Esperando o host escolher a próxima partida.</p>') + '</div>';
  }
  $('over').addEventListener('click', e => {
    if (!isHost()) return;
    if (e.target.closest('[data-again]')) { endMatch(); startMatch(); }
    if (e.target.closest('[data-room]')) endMatch();
  });

  window.addEventListener('beforeunload', e => {
    if (isHost() && H.players.some(p => p.conn !== 'host' && p.online)) e.preventDefault();
  });

  /* ====================== Início ====================== */
  $('inName').value = myName;
  drawTables();
  show('home');
  const invited = Net.normalizeCode(new URLSearchParams(location.search).get('sala'));
  if (invited) openInvite(invited);
})();
