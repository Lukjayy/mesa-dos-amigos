/* domino.js: dominó de 28 peças, individual ou em duplas, com compra e jogo trancado */
(function () {
  'use strict';
  const { shuffle, avatar, esc, others } = MDA;
  const sum = h => h.reduce((a, t) => a + t[0] + t[1], 0);

  /* ====================== Regras (host) ====================== */
  function create(names, opts) {
    const s = {
      names, target: Number(opts.target) || 6, duo: opts.duo === 'sim' && names.length === 4,
      p: names.map(() => ({ score: 0 })), round: 0, starter: -1
    };
    deal(s);
    return s;
  }
  const team = (s, k) => (s.duo ? k % 2 : k);

  function deal(s) {
    const all = [];
    for (let a = 0; a < 7; a++) for (let b = a; b < 7; b++) all.push([a, b]);
    shuffle(all);
    s.round++;
    s.p.forEach(p => { p.hand = all.splice(0, 7); p.ready = false; p.pass = false; });
    s.stock = all; s.board = []; s.origin = 0; s.result = null; s.passes = 0; s.phase = 'play'; s.must = null; s.msg = '';
    if (s.starter < 0) { // primeira rodada: sai quem tem a maior carroça
      let top = -1;
      s.p.forEach((p, i) => p.hand.forEach(t => {
        const v = t[0] === t[1] ? 100 + t[0] : t[0] + t[1];
        if (v > top) { top = v; s.starter = i; s.must = t; }
      }));
      s.msg = s.names[s.starter] + ' começa com ' + s.must.join('-');
    } else s.msg = s.names[s.starter] + ' começa';
    s.turn = s.starter;
  }

  const ends = s => (s.board.length ? [s.board[0][0], s.board[s.board.length - 1][1]] : null);
  function sides(s, t) { // em quais pontas a peça entra
    const e = ends(s);
    if (!e) return !s.must || (t[0] === s.must[0] && t[1] === s.must[1]) ? ['R'] : [];
    const out = [];
    if (t.includes(e[0])) out.push('L');
    if (t.includes(e[1])) out.push('R');
    return out;
  }
  const canPlay = (s, k) => s.p[k].hand.some(t => sides(s, t).length);

  function close(s, winner, kind, points, text) {
    s.phase = 'round'; s.turn = -1;
    if (winner >= 0) {
      s.p.forEach((p, i) => { if (team(s, i) === team(s, winner)) p.score += points; });
      s.starter = winner;
    }
    s.result = { winner, kind, points, text };
    if (winner >= 0 && s.p[winner].score >= s.target) {
      const w = s.p.map((p, i) => i).filter(i => team(s, i) === team(s, winner));
      s.over = { winners: w, text: 'Chegou a ' + s.p[winner].score + ' pontos em ' + s.round + (s.round === 1 ? ' rodada.' : ' rodadas.') };
    }
  }

  function jam(s) { // trancado: ganha a menor soma
    const tot = s.p.map(p => sum(p.hand));
    const low = Math.min(...tot);
    const w = tot.map((x, i) => i).filter(i => tot[i] === low);
    const same = w.every(i => team(s, i) === team(s, w[0]));
    if (same) close(s, w[0], 'trancado', 1, 'Jogo trancado. ' + s.names[w[0]] + ' tem a menor soma: ' + low);
    else close(s, -1, 'trancado', 0, 'Jogo trancado e empatado em ' + low + '. Ninguém pontua');
  }

  function act(s, seat, a) {
    if (s.over) return 'A partida acabou';
    if (s.phase === 'round') {
      if (a.t !== 'next') return 'A rodada já acabou';
      if (seat >= 0) s.p[seat].ready = true;
      if (seat === -1 || s.p.every(p => p.ready)) deal(s);
      return null;
    }
    if (seat === -1) { // passa sozinho quem não tem jogada nem compra
      if (a.t !== 'pass' || canPlay(s, s.turn) || s.stock.length) return 'Fora de hora';
      s.p[s.turn].pass = true;
      s.msg = s.names[s.turn] + ' passou';
      if (++s.passes >= s.p.length) return jam(s), null;
      s.turn = (s.turn + 1) % s.p.length;
      return null;
    }
    if (s.turn !== seat) return 'Ainda não é a sua vez';
    const p = s.p[seat];
    if (a.t === 'buy') {
      if (canPlay(s, seat)) return 'Você tem peça para jogar';
      if (!s.stock.length) return 'O monte acabou';
      p.hand.push(s.stock.pop());
      s.msg = s.names[seat] + ' comprou uma peça';
      return null;
    }
    if (a.t !== 'play') return 'Jogada inválida';
    const i = p.hand.findIndex(t => Array.isArray(a.tile) && t[0] === a.tile[0] && t[1] === a.tile[1]);
    if (i < 0) return 'Essa peça não está na sua mão';
    const t = p.hand[i];
    const fit = sides(s, t);
    if (!fit.length) return s.must ? 'A rodada começa com ' + s.must.join('-') : 'Essa peça não encaixa';
    const e = ends(s);
    const side = fit.includes(a.side) ? a.side : fit[0];
    if (!e) s.board = [t];
    else if (side === 'L') { s.board.unshift(t[1] === e[0] ? t : [t[1], t[0]]); s.origin++; }
    else s.board.push(t[0] === e[1] ? t : [t[1], t[0]]);
    p.hand.splice(i, 1);
    s.must = null; s.passes = 0; s.lastSide = side;
    s.p.forEach(x => { x.pass = false; });
    s.msg = s.names[seat] + ' jogou ' + t.join('-');
    if (!p.hand.length) {
      const dbl = t[0] === t[1], both = e && e[0] !== e[1] && fit.length === 2;
      const kind = dbl && e && e[0] === e[1] && fit.length === 2 ? 'cruzada' : both ? 'lá e lô' : dbl ? 'carroça' : 'simples';
      const pts = { cruzada: 4, 'lá e lô': 3, 'carroça': 2, simples: 1 }[kind];
      close(s, seat, kind, pts, s.names[seat] + ' bateu' + (kind === 'simples' ? '' : ' de ' + kind));
      return null;
    }
    s.turn = (seat + 1) % s.p.length;
    return null;
  }

  function view(s, seat) {
    const open = s.phase === 'round';
    return {
      phase: s.phase, turn: s.turn, board: s.board, origin: s.origin, stock: s.stock.length, must: s.must,
      msg: s.msg, result: s.result, target: s.target, duo: s.duo, round: s.round, over: !!s.over, lastSide: s.lastSide,
      buy: s.phase === 'play' && s.turn === seat && !canPlay(s, seat) && s.stock.length > 0,
      fits: s.phase === 'play' && s.turn === seat && seat >= 0 ? s.p[seat].hand.map(t => sides(s, t)) : null,
      p: s.p.map((p, i) => ({ score: p.score, n: p.hand.length, pass: p.pass, ready: p.ready, hand: i === seat || open ? p.hand : null, sum: open ? sum(p.hand) : null }))
    };
  }

  /* ====================== Tela ====================== */
  const PIPS = { 0: [], 1: [4], 2: [2, 6], 3: [2, 4, 6], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
  function half(n, x, y, turn) { // metade de 10x10 com pontos coloridos
    return PIPS[n].map(k => {
      let c = k % 3, r = Math.floor(k / 3);
      if (turn) [c, r] = [r, c];
      return `<circle class="pip p${n}" cx="${x + 2.4 + c * 2.6}" cy="${y + 2.4 + r * 2.6}" r="1.15"/>`;
    }).join('');
  }
  // Peça com a metade A em (ax, ay) e a metade B em (bx, by), em unidades de meia peça.
  function tile(a, b, ax, ay, bx, by, cls) {
    const x = Math.min(ax, bx) * 10, y = Math.min(ay, by) * 10;
    const flat = ay === by;
    const w = flat ? 20 : 10, h = flat ? 10 : 20;
    const line = flat ? `M${x + 10} ${y + 1.8}v6.4` : `M${x + 1.8} ${y + 10}h6.4`;
    return `<g class="tile ${cls || ''}"><rect class="edge" x="${x + 0.3}" y="${y + 0.9}" width="${w - 0.6}" height="${h - 0.6}" rx="1.8"/><rect class="body" x="${x + 0.3}" y="${y + 0.3}" width="${w - 0.6}" height="${h - 0.9}" rx="1.8"/><path class="mid" d="${line}"/>` +
      half(a, ax * 10, ay * 10, flat) + half(b, bx * 10, by * 10, flat) + '</g>';
  }

  // Distribui a mesa em "cobra": a ponta direita desce, a esquerda sobe.
  function layout(board, origin, limit) {
    const out = [];
    const put = (t, ax, ay, bx, by, i) => out.push({ t, ax, ay, bx, by, i });
    const o = board[origin];
    const dbl = o[0] === o[1];
    if (dbl) put(o, 0, -0.5, 0, 0.5, origin); else put(o, -1, 0, 0, 0, origin);
    const run = (list, startX, dir0, down) => {
      let x = startX, y = 0, dir = dir0, straight = 0;
      list.forEach(({ near, far, i }) => {
        const d = near === far && !straight;
        const len = d ? 1 : 2;
        const end = x + dir * (len - 1);
        if (!straight && Math.abs(end) > limit) { // vira a esquina na vertical
          put([near, far], x, y, x, y + down, i);
          y += 2 * down; dir = -dir; straight = 1;
          return;
        }
        if (d) put([near, far], x, y - 0.5, x, y + 0.5, i);
        else put([near, far], x, y, x + dir, y, i);
        x += dir * len;
        straight = 0;
      });
      return { x, y, dir };
    };
    const right = board.slice(origin + 1).map((t, k) => ({ near: t[0], far: t[1], i: origin + 1 + k }));
    const left = board.slice(0, origin).map((t, k) => ({ near: t[1], far: t[0], i: k })).reverse();
    const R = run(right, 1, 1, 1);
    const L = run(left, dbl ? -1 : -2, -1, -1);
    return { out, R, L };
  }

  let ui = {};
  function drawBoard(v, box, choose) {
    if (!v.board.length) return '<p class="empty-board">A mesa está vazia</p>';
    let top = null;
    for (let limit = 4; limit <= 16; limit++) { // escolhe a largura que deixa as peças maiores
      const l = layout(v.board, v.origin, limit);
      const xs = l.out.flatMap(p => [p.ax, p.bx]).concat(l.R.x, l.L.x), ys = l.out.flatMap(p => [p.ay, p.by]);
      const b = { x: Math.min(...xs) - 0.4, y: Math.min(...ys) - 0.6, r: Math.max(...xs) + 1.4, d: Math.max(...ys) + 1.6 };
      const k = Math.min(box.w / (b.r - b.x), box.h / (b.d - b.y), 46);
      if (!top || k > top.k * 1.02) top = { k, b, l };
    }
    const { b, l, k } = top;
    const w = b.r - b.x, h = b.d - b.y;
    const last = v.lastSide === 'L' ? 0 : v.board.length - 1;
    const spot = (e, side) => `<g class="spot" data-side="${side}" role="button" tabindex="0" aria-label="Jogar na ponta ${side === 'L' ? 'esquerda' : 'direita'}"><rect x="${e.x * 10 - 2}" y="${e.y * 10 - 2}" width="14" height="14" rx="4"/><path d="M${e.x * 10 + 5} ${e.y * 10 + 2}v6M${e.x * 10 + 2} ${e.y * 10 + 5}h6"/></g>`;
    return `<svg class="snake" viewBox="${b.x * 10} ${b.y * 10} ${w * 10} ${h * 10}" style="width:${w * k}px;height:${h * k}px">` +
      l.out.map(p => tile(p.t[0], p.t[1], p.ax, p.ay, p.bx, p.by, p.i === last && v.board.length > 1 ? 'last' : '')).join('') +
      (choose ? spot(l.L, 'L') + spot(l.R, 'R') : '') + '</svg>';
  }

  function render(root, v, ctx) {
    if (ctx.fresh) ui = { sel: null };
    const mine = v.p[ctx.me];
    const myTurn = v.phase === 'play' && v.turn === ctx.me;
    if (!myTurn) ui.sel = null;
    const list = others(v.p.length, ctx.me);
    const pts = p => `<span class="lives gold">${p.score} de ${v.target}</span>`;
    const rivals = list.map(i => {
      const p = v.p[i];
      const mate = v.duo && mine && i % 2 === ctx.me % 2;
      return `<div class="rival ${v.turn === i ? 'turn' : ''}">${avatar(i, ctx, 'lg')}<div class="plate"><b>${esc(ctx.seats[i].name)}</b>${pts(p)}</div>
        ${p.pass ? '<span class="tag">Passou</span>' : mate ? '<span class="tag mate">Sua dupla</span>' : ''}<span class="bones" aria-label="${p.n} peças">${'<i></i>'.repeat(p.n)}</span></div>`;
    }).join('');
    const hand = mine ? mine.hand.map((t, i) => {
      const fit = v.fits && v.fits[i].length;
      return `<button type="button" class="bone ${myTurn ? (fit ? 'fit' : 'no') : ''} ${ui.sel === i ? 'sel' : ''}" data-i="${i}" aria-label="Peça ${t.join('-')}"><svg viewBox="0 0 10 20.500">${tile(t[0], t[1], 0, 0, 0, 1)}</svg></button>`;
    }).join('') : '';

    let hint = 'Você está assistindo';
    if (mine) {
      if (v.phase === 'round') hint = '';
      else if (!myTurn) hint = 'Vez de ' + esc(ctx.seats[v.turn].name);
      else if (v.buy) hint = 'Nenhuma peça encaixa. Compre do monte';
      else if (!v.fits.some(f => f.length)) hint = 'Nenhuma peça encaixa. Passando a vez';
      else if (ui.sel !== null) hint = 'Escolha a ponta na mesa';
      else if (v.must) hint = 'Comece com a peça ' + v.must.join('-');
      else hint = 'Sua vez. Toque em uma peça';
    }

    let end = '';
    if (v.phase === 'round') {
      const r = v.result;
      const rows = v.p.map((p, i) => `<li class="${i === r.winner ? 'win' : ''}"><div class="who">${avatar(i, ctx)}<b>${esc(ctx.seats[i].name)}</b>${pts(p)}<em>${i === r.winner && r.points ? '+' + r.points : ''}</em></div>
        <div class="cards bones-open">${p.hand.map(t => `<svg viewBox="0 0 10 20.500">${tile(t[0], t[1], 0, 0, 0, 1)}</svg>`).join('') || 'Sem peças'}${p.hand.length ? `<small>Soma ${p.sum}</small>` : ''}</div></li>`).join('');
      end = `<div class="round-end"><h3>${esc(r.text)}</h3><ul>${rows}</ul>${v.over ? '' : mine ? `<button type="button" class="btn gold" data-next ${mine.ready ? 'disabled' : ''}>${mine.ready ? 'Esperando os outros' : 'Próxima rodada'}</button>` : ''}</div>`;
    }

    root.innerHTML = `<div class="dm"><div class="rivals n${list.length}">${rivals}</div><div class="dm-board"></div>
      <div class="dm-me ${myTurn ? 'turn' : ''}">
        <div class="dm-info">${mine ? `${avatar(ctx.me, ctx)}<div class="plate"><b>${esc(ctx.seats[ctx.me].name)}</b>${pts(mine)}</div>` : ''}<p class="hint">${hint}<small>${esc(v.msg)}</small></p>
          <button type="button" class="act ok buy" data-buy ${v.buy ? '' : 'disabled'}>Comprar (${v.stock})</button></div>
        <div class="bone-row">${hand}</div></div>${end}</div>`;

    const boardEl = root.querySelector('.dm-board');
    const paint = () => {
      const box = { w: boardEl.clientWidth - 16, h: boardEl.clientHeight - 16 };
      if (box.w > 0 && box.h > 0) boardEl.innerHTML = drawBoard(v, box, myTurn && ui.sel !== null);
    };
    paint();
    window.onresize = () => { if (boardEl.isConnected) paint(); };

    const play = side => { const t = mine.hand[ui.sel]; ui.sel = null; ctx.send({ t: 'play', tile: t, side }); };
    root.onclick = e => {
      const spot = e.target.closest('.spot');
      if (spot && ui.sel !== null) return play(spot.dataset.side);
      const b = e.target.closest('button');
      if (!b) return;
      if ('buy' in b.dataset) ctx.send({ t: 'buy' });
      if ('next' in b.dataset) ctx.send({ t: 'next' });
      if (b.dataset.i !== undefined && myTurn) {
        const i = Number(b.dataset.i), fit = v.fits[i];
        if (!fit.length) return ctx.toast('Essa peça não encaixa agora');
        const same = v.board.length && v.board[0][0] === v.board[v.board.length - 1][1];
        if (fit.length === 2 && !same) {
          ui.sel = ui.sel === i ? null : i;
          return render(root, v, Object.assign({}, ctx, { fresh: false }));
        }
        ui.sel = i;
        play(fit[0]);
      }
    };
    root.onkeydown = e => { if (e.key === 'Enter' && e.target.closest('.spot')) play(e.target.closest('.spot').dataset.side); };
  }

  MDA.games.domino = {
    name: 'Dominó', min: 2, max: 4, tagline: '28 peças, individual ou duplas',
    about: 'Sete peças para cada um. Encaixe nas pontas, compre quando não tiver jogada e tente bater primeiro.',
    options: [
      { id: 'target', label: 'Pontos para vencer', values: [['6', '6'], ['3', '3'], ['10', '10']] },
      { id: 'duo', label: 'Com 4 jogadores', values: [['nao', 'Cada um por si'], ['sim', 'Em duplas']], hint: 'Nas duplas, quem senta de frente joga junto.' }
    ],
    rules: `<ul><li>São 28 peças e cada jogador recebe 7. O que sobra fica no monte.</li>
      <li>Na primeira rodada começa quem tem a maior carroça (peça dupla). Depois, começa quem venceu a anterior.</li>
      <li>Encaixe uma peça em uma das pontas. Sem jogada, compre do monte até conseguir. Com o monte vazio, a vez passa.</li>
      <li>Batida simples vale 1 ponto, de carroça vale 2, lá e lô (serve nas duas pontas) vale 3 e cruzada (carroça nas duas pontas) vale 4.</li>
      <li>Se ninguém puder jogar, o jogo tranca e a menor soma de pontos na mão ganha 1 ponto.</li></ul>`,
    create, act, view, render,
    waiting: s => (s.phase === 'play' ? [s.turn] : []),
    auto(s, k) {
      const t = s.p[k].hand.find(x => sides(s, x).length);
      return t ? { t: 'play', tile: t, side: sides(s, t)[0] } : { t: 'buy' };
    },
    timer: s => s.phase === 'round' ? { ms: 20000, act: { t: 'next' } }
      : !canPlay(s, s.turn) && !s.stock.length ? { ms: 1600, act: { t: 'pass' } } : null,
    over: s => s.over || null,
    _test: { layout }
  };
})();
