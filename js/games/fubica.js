/* fubica.js: Fubica / Parcheesi com 68 casas, dois dados, barreiras e captura */
(function () {
  'use strict';
  const { avatar, esc, rand } = MDA;

  /* ====================== Tabuleiro ======================
     Cores na ordem do percurso: 0 verde, 1 amarelo, 2 azul, 3 vermelho.
     Posição do peão: -1 casa; 0 a 63 pista; 64 a 70 reta final; 71 chegada. */
  const START = [5, 22, 39, 56];
  const SAFE = new Set([5, 12, 17, 22, 29, 34, 39, 46, 51, 56, 63, 68]);
  const LAST = 63, HOME = 71;
  const COLOR = ['Verde', 'Amarelo', 'Azul', 'Vermelho'];
  const track = (c, pos) => (START[c] + pos - 1) % 68 + 1;

  /* ====================== Regras (host) ====================== */
  function create(names, opts) {
    const pawns = Number(opts.pawns) || 4;
    const colors = names.length === 2 ? [0, 2] : names.map((_, i) => i);
    return {
      names, p: colors.map(c => ({ c, pawns: Array(pawns).fill(-1) })),
      turn: rand(names.length), phase: 'roll', dice: null, moves: [], doubles: 0, msg: 'Role os dados. Um 5 tira o peão da casa', n: 0
    };
  }
  // Peões na casa n da pista: [{ k, i }]
  function at(s, n) {
    const out = [];
    s.p.forEach((p, k) => p.pawns.forEach((pos, i) => { if (pos >= 0 && pos <= LAST && track(p.c, pos) === n) out.push({ k, i }); }));
    return out;
  }
  const wall = (s, n) => { const a = at(s, n); return a.length > 1 && a[0].k === a[1].k; };

  // Destino do peão i andando v casas (v = 'exit' sai da casa), ou null.
  function target(s, k, i, v) {
    const p = s.p[k], pos = p.pawns[i];
    if (v === 'exit') {
      if (pos !== -1) return null;
      return at(s, START[p.c]).filter(x => x.k === k).length < 2 && !wall(s, START[p.c]) ? 0 : null;
    }
    if (pos < 0 || pos === HOME) return null;
    const to = pos + v;
    if (to > HOME) return null;
    for (let q = pos + 1; q <= Math.min(to, LAST); q++) if (wall(s, track(p.c, q))) return null;
    if (to <= LAST) { if (at(s, track(p.c, to)).length > 1) return null; }
    else if (to < HOME && p.pawns.filter(x => x === to).length > 1) return null;
    return to;
  }
  // Todas as jogadas possíveis agora: { i, use: [índices dos dados], to, v }
  function options(s) {
    if (s.phase !== 'move') return [];
    const out = [], k = s.turn, seen = new Set();
    s.p[k].pawns.forEach((pos, i) => {
      s.moves.forEach((v, m) => {
        const how = pos === -1 ? (v === 5 ? 'exit' : null) : v;
        const key = i + ':' + v;
        if (how === null || seen.has(key)) return;
        const to = target(s, k, i, how);
        if (to !== null) { seen.add(key); out.push({ i, use: [m], to, v }); }
      });
      if (pos === -1 && s.moves.length === 2 && s.moves[0] + s.moves[1] === 5 && target(s, k, i, 'exit') !== null) out.push({ i, use: [0, 1], to: 0, v: 5 });
    });
    return out;
  }
  function pass(s) {
    if (s.doubles && s.doubles < 3) { s.phase = 'roll'; s.msg = s.names[s.turn] + ' tirou dados iguais e joga de novo'; }
    else { s.doubles = 0; s.turn = (s.turn + 1) % s.p.length; s.phase = 'roll'; }
    s.moves = [];
  }

  function act(s, seat, a) {
    if (s.over) return 'A partida acabou';
    if (seat === -1) {
      if (a.t !== 'skip' || s.phase !== 'move' || options(s).length) return 'Fora de hora';
      pass(s);
      return null;
    }
    if (s.turn !== seat) return 'Ainda não é a sua vez';
    const name = s.names[seat], p = s.p[seat];
    if (a.t === 'roll') {
      if (s.phase !== 'roll') return 'Mova um peão primeiro';
      s.dice = [rand(6) + 1, rand(6) + 1];
      s.n++;
      s.msg = name + ' tirou ' + s.dice.join(' e ');
      s.phase = 'move';
      if (s.dice[0] === s.dice[1]) {
        if (++s.doubles === 3) { s.moves = []; s.msg = name + ' tirou dados iguais 3 vezes e perdeu a vez'; return null; }
      } else s.doubles = 0;
      s.moves = s.dice.slice();
      return null;
    }
    if (a.t !== 'move' || s.phase !== 'move') return 'Role os dados primeiro';
    const o = options(s).find(x => x.i === a.i && x.v === a.v && x.use.length === (a.both ? 2 : 1));
    if (!o) return 'Esse peão não pode andar isso';
    s.moves = s.moves.filter((_, m) => !o.use.includes(m));
    s.msg = name + (o.to === 0 ? ' tirou um peão da casa' : ' andou ' + o.v);
    if (o.to <= LAST) {
      const n = track(p.c, o.to);
      const foe = at(s, n).filter(x => x.k !== seat);
      // Na casa segura não há captura, exceto na sua própria saída quando ela está cheia.
      const hit = !SAFE.has(n) ? foe[0] : o.to === 0 && at(s, n).length > 1 ? foe[0] : null;
      if (hit) {
        s.p[hit.k].pawns[hit.i] = -1;
        s.moves.push(20);
        s.msg = name + ' capturou um peão de ' + s.names[hit.k] + ' e ganhou 20 casas';
      }
    }
    p.pawns[o.i] = o.to;
    if (o.to === HOME) {
      if (p.pawns.every(x => x === HOME)) {
        s.over = { winners: [seat], text: 'Levou todos os peões até o centro.' };
        s.moves = []; s.phase = 'end';
        return null;
      }
      s.moves.push(10);
      s.msg = name + ' chegou ao centro e ganhou 10 casas';
    }
    if (!s.moves.length) { const m = s.msg; pass(s); if (!s.doubles) s.msg = m; }
    return null;
  }

  function view(s, seat) {
    return {
      p: s.p, turn: s.turn, phase: s.phase, dice: s.dice, moves: s.moves, msg: s.msg, n: s.n,
      opts: seat === s.turn ? options(s) : [], stuck: s.phase === 'move' && !options(s).length
    };
  }

  /* ====================== Geometria (22 x 22 unidades) ====================== */
  function cell(n) { // [x, y, largura, altura]
    if (n <= 8) return [12, 22 - n, 2, 1];
    if (n <= 16) return [14 + n - 9, 12, 1, 2];
    if (n === 17) return [21, 10, 1, 2];
    if (n <= 25) return [21 - (n - 18), 8, 1, 2];
    if (n <= 33) return [12, 7 - (n - 26), 2, 1];
    if (n === 34) return [10, 0, 2, 1];
    if (n <= 42) return [8, n - 35, 2, 1];
    if (n <= 50) return [7 - (n - 43), 8, 1, 2];
    if (n === 51) return [0, 10, 1, 2];
    if (n <= 59) return [n - 52, 12, 1, 2];
    if (n <= 67) return [8, 14 + n - 60, 2, 1];
    return [10, 21, 2, 1];
  }
  const lane = (c, k) => [[10, 20 - k, 2, 1], [20 - k, 10, 1, 2], [10, 1 + k, 2, 1], [1 + k, 10, 1, 2]][c];
  const YARD = [[14, 14], [14, 0], [0, 0], [0, 14]];
  const GOAL = [[11, 13], [13, 11], [11, 9], [9, 11]];

  function spot(s, k, i) { // centro do peão
    const p = s.p[k], pos = p.pawns[i], n = p.pawns.length;
    if (pos === -1) { const [x, y] = YARD[p.c]; return [x + (i % 2 ? 5.4 : 2.6), y + (n === 2 ? 4 : i < 2 ? 2.6 : 5.4)]; }
    if (pos === HOME) { const [x, y] = GOAL[p.c]; const d = (i - (n - 1) / 2) * 0.95; return p.c % 2 ? [x, y + d] : [x + d, y]; }
    const [x, y, w, h] = pos <= LAST ? cell(track(p.c, pos)) : lane(p.c, pos - LAST - 1);
    const here = [];
    s.p.forEach((q, a) => q.pawns.forEach((z, b) => {
      if (z >= 0 && z < HOME && (pos <= LAST ? z <= LAST && track(q.c, z) === track(p.c, pos) : a === k && z === pos)) here.push(a * 10 + b);
    }));
    const d = here.length > 1 ? (here.indexOf(k * 10 + i) ? 0.5 : -0.5) : 0;
    return w > h ? [x + 1 + d, y + 0.5] : [x + 0.5, y + 1 + d];
  }

  const star = (x, y) => `<path class="star" transform="translate(${x} ${y}) scale(.4)" d="M0-1 .29-.4.95-.31.48.15.59.81 0 .5-.59.81-.48.15-.95-.31-.29-.4Z"/>`;
  function boardSvg() {
    let g = '<rect class="wood" x="-.8" y="-.8" width="23.600" height="23.600" rx="1.2"/><rect class="paper" width="22" height="22" rx=".3"/>';
    YARD.forEach(([x, y], c) => { g += `<rect class="yard y${c}" x="${x + 0.12}" y="${y + 0.12}" width="7.760" height="7.760" rx=".5"/><rect class="yard-in" x="${x + 1.1}" y="${y + 1.1}" width="5.800" height="5.800" rx="1.2"/>`; });
    for (let n = 1; n <= 68; n++) {
      const [x, y, w, h] = cell(n);
      const c = START.indexOf(n);
      g += `<rect class="cell ${c >= 0 ? 'y' + c : SAFE.has(n) ? 'safe' : ''}" x="${x}" y="${y}" width="${w}" height="${h}"/>`;
      if (SAFE.has(n)) g += star(x + w / 2, y + h / 2);
      else g += `<text class="num" x="${x + w / 2}" y="${y + h / 2 + 0.17}">${n}</text>`;
    }
    for (let c = 0; c < 4; c++) for (let k = 0; k < 7; k++) { const [x, y, w, h] = lane(c, k); g += `<rect class="cell y${c}" x="${x}" y="${y}" width="${w}" height="${h}"/>`; }
    g += '<path class="y0 tri" d="M8 14h6l-3-3Z"/><path class="y1 tri" d="M14 8v6l-3-3Z"/><path class="y2 tri" d="M8 8h6l-3 3Z"/><path class="y3 tri" d="M8 8v6l3-3Z"/>';
    return g;
  }

  /* ====================== Tela ====================== */
  const FACE = { 1: [4], 2: [2, 6], 3: [2, 4, 6], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
  const die = (n, cls) => `<span class="die ${cls || ''}" aria-label="Dado ${n || 'parado'}">${Array.from({ length: 9 }, (_, i) => `<i class="${n && FACE[n].includes(i) ? 'on' : ''}"></i>`).join('')}</span>`;
  let ui = {};

  function render(root, v, ctx) {
    if (!root.querySelector('.fb')) {
      ui = { pick: null, n: v.n };
      root.innerHTML = `<div class="fb"><div class="corners top"></div><div class="fb-board"><svg viewBox="-.8 -.8 23.600 23.600">${boardSvg()}<g class="pawns">` +
        v.p.map((p, k) => p.pawns.map((_, i) => `<g class="pawn" data-k="${k}" data-i="${i}"><circle class="hit" r="1.15"/><circle class="halo" r=".78"/><circle class="base y${p.c}" r=".56"/><circle class="gem" r=".3"/></g>`).join('')).join('') +
        '</g></svg></div><div class="corners bottom"></div><div class="fb-bar"></div></div>';
    }
    const myTurn = v.turn === ctx.me && v.phase !== 'end';
    if (!myTurn || v.phase !== 'move') ui.pick = null;
    const rolled = ui.n !== v.n;
    ui.n = v.n;

    root.querySelectorAll('.pawn').forEach(el => {
      const k = Number(el.dataset.k), i = Number(el.dataset.i);
      const [x, y] = spot(v, k, i);
      const can = myTurn && k === ctx.me && v.opts.some(o => o.i === i);
      el.style.transform = `translate(${x}px, ${y}px)`;
      el.classList.toggle('can', can);
      el.classList.toggle('pick', can && ui.pick === i);
      if (can) { el.setAttribute('tabindex', '0'); el.setAttribute('role', 'button'); el.setAttribute('aria-label', 'Mover peão ' + (i + 1)); }
      else el.removeAttribute('tabindex');
      if (can) el.parentNode.append(el); // peões que podem andar ficam por cima
    });

    const corner = c => {
      const k = v.p.findIndex(p => p.c === c);
      if (k < 0) return '<div class="corner"></div>';
      const done = v.p[k].pawns.filter(x => x === HOME).length;
      return `<div class="corner k${c} ${v.turn === k && v.phase !== 'end' ? 'turn' : ''}"><span class="avatar y${c} ${ctx.seats[k].online ? '' : 'off'}">${esc(ctx.seats[k].name[0].toUpperCase())}</span><div><b>${esc(ctx.seats[k].name)}${k === ctx.me ? ' (você)' : ''}</b><small>${done} de ${v.p[k].pawns.length} no centro</small></div></div>`;
    };
    root.querySelector('.corners.top').innerHTML = corner(2) + corner(1);
    root.querySelector('.corners.bottom').innerHTML = corner(3) + corner(0);

    const send = o => { ui.pick = null; ctx.send({ t: 'move', i: o.i, v: o.v, both: o.use.length === 2 }); };
    let right = '';
    if (myTurn && v.phase === 'roll') right = '<button type="button" class="act up" data-roll>Rolar dados</button>';
    else if (myTurn && ui.pick !== null) {
      right = v.opts.filter(o => o.i === ui.pick).map((o, q) => `<button type="button" class="act ok" data-q="${q}">${o.to === 0 ? 'Sair da casa' : 'Andar ' + o.v}</button>`).join('');
    } else {
      right = `<p class="hint">${v.phase === 'end' ? '' : myTurn ? (v.stuck ? 'Sem jogada possível' : 'Toque no peão que vai andar') : 'Vez de ' + esc(ctx.seats[v.turn].name)}<small>${esc(v.msg)}</small></p>`;
    }
    const d = v.dice || [0, 0];
    const left = v.moves.slice();
    const used = d.map(n => { const m = left.indexOf(n); if (m >= 0) { left.splice(m, 1); return ''; } return v.phase === 'move' ? 'used' : ''; });
    const bonus = v.moves.filter(m => m > 6).map(m => `<span class="bonus">+${m}</span>`).join('');
    root.querySelector('.fb-bar').innerHTML = `<div class="dice ${rolled ? 'rolling' : ''} k${v.p[v.turn].c}">${die(d[0], used[0])}${die(d[1], used[1])}${bonus}</div><div class="fb-act">${right}</div>`;

    const again = () => render(root, v, ctx);
    const tap = el => {
      const i = Number(el.dataset.i);
      const mine = v.opts.filter(o => o.i === i);
      if (Number(el.dataset.k) !== ctx.me || !mine.length) return;
      if (mine.length === 1) return send(mine[0]);
      ui.pick = ui.pick === i ? null : i;
      again();
    };
    root.onclick = e => {
      const pawn = e.target.closest('.pawn.can');
      if (pawn) return tap(pawn);
      const b = e.target.closest('button');
      if (!b) return;
      if ('roll' in b.dataset) ctx.send({ t: 'roll' });
      if (b.dataset.q) send(v.opts.filter(o => o.i === ui.pick)[Number(b.dataset.q)]);
    };
    root.onkeydown = e => { const p = e.target.closest('.pawn.can'); if (p && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); tap(p); } };
  }

  MDA.games.fubica = {
    name: 'Fubica', min: 2, max: 4, tagline: 'Parcheesi com dados e captura',
    about: 'Tire os peões da casa, dê a volta no tabuleiro e chegue ao centro antes dos outros.',
    options: [{ id: 'pawns', label: 'Peões por jogador', values: [['4', '4 peões'], ['2', '2, partida rápida']] }],
    rules: `<ul><li>Na sua vez, role os dois dados. Cada dado move um peão, e pode ser o mesmo peão.</li>
      <li>Um 5 em um dado, ou a soma 5, tira um peão da casa.</li>
      <li>Cair em cima de um peão adversário manda ele de volta para casa e dá 20 casas de bônus.</li>
      <li>Nas casas com estrela ninguém é capturado. A exceção é a saída: se ela estiver cheia, quem sai captura o adversário que está nela.</li>
      <li>Dois peões da mesma cor juntos formam uma barreira. Ninguém passa por ela.</li>
      <li>Para chegar ao centro, o número precisa ser exato. Cada chegada dá 10 casas de bônus.</li>
      <li>Dados iguais dão direito a jogar de novo. Na terceira vez seguida, você perde a vez.</li></ul>`,
    create, act, view, render,
    waiting: s => (s.phase === 'end' ? [] : [s.turn]),
    auto(s) {
      if (s.phase === 'roll') return { t: 'roll' };
      const o = options(s).sort((a, b) => b.to - a.to)[0];
      return { t: 'move', i: o.i, v: o.v, both: o.use.length === 2 };
    },
    timer: s => (s.phase === 'move' && !options(s).length ? { ms: 1600, act: { t: 'skip' } } : null),
    over: s => s.over || null,
    _test: { cell, lane }
  };
})();
