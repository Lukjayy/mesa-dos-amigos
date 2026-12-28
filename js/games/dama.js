/* dama.js: dama brasileira 8x8 com captura obrigatória pela maioria e dama voadora */
(function () {
  'use strict';
  const { avatar, esc, rand } = MDA;
  // Tabuleiro: 64 casas, linha 0 no topo. 'b'/'B' = claras (sobem), 'p'/'P' = escuras (descem).
  const DIRS = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
  const inside = (r, c) => r >= 0 && r < 8 && c >= 0 && c < 8;
  const side = x => (x ? x.toLowerCase() : null);
  const king = x => x === 'B' || x === 'P';

  function create(names) {
    const b = Array(64).fill(null);
    for (let i = 0; i < 64; i++) {
      const r = i >> 3, c = i & 7;
      if ((r + c) % 2 && r < 3) b[i] = 'p';
      if ((r + c) % 2 && r > 4) b[i] = 'b';
    }
    const light = rand(2);
    return { names, light, b, turn: light, chain: null, dead: [], quiet: 0, last: null, msg: names[light] + ' começa com as claras' };
  }
  const colorOf = (s, seat) => (seat === s.light ? 'b' : 'p');

  // Capturas de um passo: { to, hit }. Peça já capturada continua na mesa até o fim do lance.
  function jumps(b, from, piece, dead) {
    const out = [], r0 = from >> 3, c0 = from & 7, me = side(piece);
    for (const [dr, dc] of DIRS) {
      let r = r0 + dr, c = c0 + dc, hit = -1;
      while (inside(r, c)) {
        const i = r * 8 + c, x = b[i];
        if (hit < 0) {
          if (x) { if (side(x) === me || dead.includes(i)) break; hit = i; } else if (!king(piece)) break;
        } else {
          if (x) break;
          out.push({ to: i, hit });
          if (!king(piece)) break;
        }
        r += dr; c += dc;
      }
    }
    return out;
  }
  function depth(b, from, piece, dead) { // maior número de capturas a partir daqui
    let top = 0;
    for (const j of jumps(b, from, piece, dead)) top = Math.max(top, 1 + depth(b, j.to, piece, dead.concat(j.hit)));
    return top;
  }
  function moves(s) { // lances legais: { from, to, hit? }
    if (s.over) return [];
    const col = colorOf(s, s.turn), b = s.b.slice();
    let top = 0, caps = [];
    b.forEach((x, i) => {
      if (side(x) !== col || (s.chain !== null && s.chain !== i)) return;
      b[i] = null;
      for (const j of jumps(b, i, x, s.dead)) {
        const n = 1 + depth(b, j.to, x, s.dead.concat(j.hit));
        if (n > top) { top = n; caps = []; }
        if (n === top) caps.push({ from: i, to: j.to, hit: j.hit });
      }
      b[i] = x;
    });
    if (caps.length || s.chain !== null) return caps;
    const out = [];
    b.forEach((x, i) => {
      if (side(x) !== col) return;
      for (const [dr, dc] of DIRS) {
        if (!king(x) && dr !== (col === 'b' ? -1 : 1)) continue;
        let r = (i >> 3) + dr, c = (i & 7) + dc;
        while (inside(r, c) && !b[r * 8 + c]) {
          out.push({ from: i, to: r * 8 + c });
          if (!king(x)) break;
          r += dr; c += dc;
        }
      }
    });
    return out;
  }

  function act(s, seat, a) {
    if (s.over) return 'A partida acabou';
    if (seat < 0) return 'Fora de hora';
    if (a.t === 'resign') { s.over = { winners: [1 - seat], text: s.names[seat] + ' desistiu.' }; return null; }
    if (s.turn !== seat) return 'Ainda não é a sua vez';
    if (a.t !== 'move') return 'Jogada inválida';
    const legal = moves(s);
    const m = legal.find(x => x.from === a.from && x.to === a.to);
    if (!m) return legal[0] && legal[0].hit !== undefined ? 'A captura é obrigatória, pelo caminho que pega mais peças' : 'Essa peça não pode ir para aí';
    const x = s.b[m.from];
    s.b[m.from] = null; s.b[m.to] = x;
    if (s.chain === null) s.last = [m.from];
    s.last.push(m.to);
    if (m.hit !== undefined) {
      s.dead.push(m.hit); s.chain = m.to; s.quiet = 0;
      if (jumps(s.b, m.to, x, s.dead).length) { s.msg = s.names[seat] + ' continua capturando'; return null; }
      s.dead.forEach(i => { s.b[i] = null; });
      s.msg = s.names[seat] + ' capturou ' + s.dead.length + (s.dead.length > 1 ? ' peças' : ' peça');
    } else {
      s.quiet = king(x) ? s.quiet + 1 : 0;
      s.msg = s.names[seat] + ' moveu';
    }
    s.chain = null; s.dead = [];
    if (!king(x) && (m.to >> 3) === (x === 'b' ? 0 : 7)) { s.b[m.to] = x.toUpperCase(); s.msg = s.names[seat] + ' fez uma dama'; }
    s.turn = 1 - seat;
    if (!s.b.some(y => side(y) === colorOf(s, s.turn))) s.over = { winners: [seat], text: 'Capturou todas as peças.' };
    else if (!moves(s).length) s.over = { winners: [seat], text: s.names[s.turn] + ' ficou sem jogadas.' };
    else if (s.quiet >= 40) s.over = { winners: [], text: 'Foram 20 lances de dama de cada lado sem captura.' };
    return null;
  }

  function view(s, seat) {
    return { b: s.b, turn: s.turn, light: s.light, dead: s.dead, chain: s.chain, last: s.last, msg: s.msg, over: !!s.over, moves: seat === s.turn ? moves(s) : [] };
  }

  let ui = {};
  function render(root, v, ctx) {
    if (ctx.fresh) ui = { sel: null };
    const flip = ctx.me >= 0 && ctx.me !== v.light;
    const myTurn = v.turn === ctx.me && !v.over;
    if (v.chain !== null && myTurn) ui.sel = v.chain;
    if (!myTurn || !v.moves.some(m => m.from === ui.sel)) ui.sel = null;
    const dest = v.moves.filter(m => m.from === ui.sel).map(m => m.to);
    let cells = '';
    for (let k = 0; k < 64; k++) {
      const i = flip ? 63 - k : k;
      const dark = ((i >> 3) + (i & 7)) % 2;
      const x = v.b[i];
      const can = v.moves.some(m => m.from === i);
      const cls = `sq ${dark ? 'dark' : ''} ${v.last && v.last.includes(i) ? 'last' : ''} ${dest.includes(i) ? 'dest' : ''}`;
      const man = x ? `<span class="man ${side(x)} ${king(x) ? 'king' : ''} ${v.dead.includes(i) ? 'dead' : ''} ${can ? 'can' : ''} ${ui.sel === i ? 'sel' : ''}"></span>` : '';
      cells += can || dest.includes(i) ? `<button type="button" class="${cls}" data-i="${i}" aria-label="Casa ${'abcdefgh'[i & 7]}${8 - (i >> 3)}">${man}</button>` : `<div class="${cls}">${man}</div>`;
    }
    const start = 12;
    const plate = k => {
      const col = k === v.light ? 'b' : 'p';
      const foe = col === 'b' ? 'p' : 'b';
      const took = start - v.b.filter(x => side(x) === foe).length;
      return `<div class="dama-seat ${v.turn === k && !v.over ? 'turn' : ''}">${avatar(k, ctx, 'lg')}<div class="plate"><b>${esc(ctx.seats[k].name)}</b><span>${col === 'b' ? 'Claras' : 'Escuras'}</span></div><span class="took" aria-label="${took} capturadas">${`<i class="${foe}"></i>`.repeat(took)}</span></div>`;
    };
    const low = ctx.me >= 0 ? ctx.me : v.light;
    root.innerHTML = `<div class="da">${plate(1 - low)}<div class="da-board"><div class="grid">${cells}</div></div>${plate(low)}
      <div class="da-bar"><p class="hint">${v.over ? '' : ctx.me < 0 ? 'Você está assistindo' : myTurn ? (v.moves[0] && v.moves[0].hit !== undefined ? 'Captura obrigatória' : 'Sua vez. Toque em uma peça') : 'Vez de ' + esc(ctx.seats[v.turn].name)}<small>${esc(v.msg)}</small></p>
      ${ctx.me >= 0 && !v.over ? '<button type="button" class="act no" data-resign>Desistir</button>' : ''}</div></div>`;
    root.onclick = e => {
      const b = e.target.closest('button');
      if (!b) return;
      if ('resign' in b.dataset) {
        if (b.dataset.sure) return ctx.send({ t: 'resign' });
        b.dataset.sure = '1'; b.textContent = 'Confirmar desistência';
        return;
      }
      const i = Number(b.dataset.i);
      if (dest.includes(i)) return ctx.send({ t: 'move', from: ui.sel, to: i });
      if (v.chain === null) { ui.sel = ui.sel === i ? null : i; render(root, v, Object.assign({}, ctx, { fresh: false })); }
    };
    root.onkeydown = null;
  }

  MDA.games.dama = {
    name: 'Dama', min: 2, max: 2, tagline: 'Dois jogam, os outros assistem',
    about: 'Dama brasileira em tabuleiro 8x8. Com mais gente na sala, o host escolhe quem joga e o resto assiste.',
    options: [],
    rules: `<ul><li>As peças andam uma casa na diagonal, sempre para a frente. As claras começam.</li>
      <li>A captura é obrigatória e pode ser para trás. Se houver mais de um caminho, vale o que captura mais peças.</li>
      <li>A peça que termina o lance na última linha vira dama e anda quantas casas quiser na diagonal.</li>
      <li>Perde quem ficar sem peças ou sem jogadas.</li>
      <li>São 20 lances seguidos de dama de cada lado sem captura para dar empate.</li></ul>`,
    create, act, view, render,
    waiting: s => (s.over ? [] : [s.turn]),
    auto: s => { const l = moves(s); const m = l[rand(l.length)]; return { t: 'move', from: m.from, to: m.to }; },
    timer: () => null,
    over: s => s.over || null,
    _test: { moves }
  };
})();
