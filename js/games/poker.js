/* poker.js: Texas Hold'em sem limite, com modo clássico (52) e cartas altas (9 ao Ás) */
(function () {
  'use strict';
  const { shuffle, deck, card, avatar, esc, num, others } = MDA;

  /* ====================== Força das mãos ====================== */
  const HANDS = ['Carta alta', 'Um par', 'Dois pares', 'Trinca', 'Sequência', 'Flush', 'Full house', 'Quadra', 'Straight flush', 'Royal flush'];
  const LEVEL = ['Fraca', 'Razoável', 'Boa', 'Forte', 'Forte', 'Muito forte', 'Muito forte', 'Quase imbatível', 'Quase imbatível', 'Imbatível'];
  const FILL = [10, 28, 44, 57, 66, 75, 84, 92, 97, 100];
  const EXAMPLE = [
    ['AS', 'JH', '8D', '5C', '2S'], ['JS', 'JH', '9D', '5C', '2S'], ['KS', 'KH', '7D', '7C', '2S'],
    ['QS', 'QH', 'QD', '6C', '2S'], ['5S', '6H', '7D', '8C', '9S'], ['2H', '6H', '9H', 'JH', 'KH'],
    ['TS', 'TH', 'TD', '4C', '4S'], ['9S', '9H', '9D', '9C', 'KS'], ['5D', '6D', '7D', '8D', '9D'],
    ['TH', 'JH', 'QH', 'KH', 'AH']
  ];
  const high = c => { const r = MDA.rankOf(c); return r === 1 ? 14 : r; };
  const label = v => ({ 14: 'Ás', 13: 'K', 12: 'Q', 11: 'J' }[v] || String(v));

  // Avalia de 1 a 5 cartas. score é comparável entre mãos.
  function rate(cards) {
    const by = {};
    cards.forEach(c => { const v = high(c); by[v] = (by[v] || 0) + 1; });
    const groups = Object.keys(by).map(Number).sort((a, b) => by[b] - by[a] || b - a);
    const shape = groups.map(v => by[v]).join('');
    let cat = 0, order = groups;
    if (cards.length === 5) {
      const flush = cards.every(c => c[1] === cards[0][1]);
      let top = 0;
      if (groups.length === 5) {
        if (groups[0] - groups[4] === 4) top = groups[0];
        else if (groups.join() === '14,5,4,3,2') { top = 5; order = [5, 4, 3, 2, 1]; }
      }
      if (flush && top) cat = top === 14 ? 9 : 8;
      else if (shape === '32') cat = 6;
      else if (flush) cat = 5;
      else if (top) cat = 4;
    }
    if (!cat) cat = shape[0] === '4' ? 7 : shape[0] === '3' ? 3 : shape.startsWith('22') ? 2 : shape[0] === '2' ? 1 : 0;
    let score = cat;
    for (let i = 0; i < 5; i++) score = score * 15 + (order[i] || 0);
    let detail = '';
    if (cat === 0) detail = label(order[0]);
    else if (cat === 1 || cat === 3 || cat === 7) detail = 'de ' + label(order[0]);
    else if (cat === 2) detail = label(order[0]) + ' e ' + label(order[1]);
    else if (cat === 6) detail = label(order[0]) + ' com ' + label(order[1]);
    else if (cat !== 9) detail = 'até ' + label(order[0]);
    return { cat, score, name: HANDS[cat], detail, cards };
  }
  function best(cards) { // melhor combinação de 5 entre até 7 cartas
    if (cards.length <= 5) return rate(cards);
    let top = null;
    const pick = (from, chosen) => {
      if (chosen.length === 5) { const r = rate(chosen); if (!top || r.score > top.score) top = r; return; }
      for (let i = from; i <= cards.length - (5 - chosen.length); i++) pick(i + 1, chosen.concat(cards[i]));
    };
    pick(0, []);
    return top;
  }

  /* ====================== Regras (host) ====================== */
  const LEVEL_HANDS = 8; // blinds dobram a cada 8 mãos

  function create(names, opts) {
    const stack = Number(opts.stack) || 1000;
    const s = {
      mode: opts.mode, names, bb0: Math.max(2, stack / 50), hand: 0, dealer: MDA.rand(names.length) - 1,
      p: names.map(() => ({ chips: stack, out: false })), phase: 'bet'
    };
    if (s.dealer < 0) s.dealer = names.length - 1;
    deal(s);
    return s;
  }

  function after(s, from, test) {
    const n = s.p.length;
    for (let i = 1; i <= n; i++) { const k = (from + i) % n; if (test(s.p[k])) return k; }
    return -1;
  }

  function deal(s) {
    s.hand++;
    const level = Math.floor((s.hand - 1) / LEVEL_HANDS);
    s.bb = s.bb0 * Math.pow(2, level);
    s.sb = s.bb / 2;
    s.deck = shuffle(deck(1, s.mode === 'altas' ? '9TJQKA' : null));
    s.board = []; s.phase = 'bet'; s.result = null; s.over = null;
    s.p.forEach(p => {
      p.out = p.chips <= 0;
      Object.assign(p, { cards: p.out ? [] : [s.deck.pop(), s.deck.pop()], bet: 0, total: 0, folded: p.out, allin: false, acted: false, last: '' });
    });
    const alive = p => !p.out;
    s.dealer = after(s, s.dealer, alive);
    const duel = s.p.filter(alive).length === 2;
    const sb = duel ? s.dealer : after(s, s.dealer, alive);
    const bb = after(s, sb, alive);
    put(s, sb, s.sb); s.p[sb].last = 'SB';
    put(s, bb, s.bb); s.p[bb].last = 'BB';
    s.curBet = s.bb; s.minRaise = s.bb;
    s.turn = bb;
    move(s);
  }

  function put(s, k, amount) {
    const p = s.p[k];
    const v = Math.min(amount, p.chips);
    p.chips -= v; p.bet += v; p.total += v;
    if (p.chips === 0) p.allin = true;
  }

  // Passa a vez ou fecha a rodada de apostas.
  function move(s) {
    const live = s.p.filter(p => !p.folded);
    if (live.length === 1) return finish(s);
    const can = live.filter(p => !p.allin);
    let next = after(s, s.turn, p => !p.folded && !p.allin && (!p.acted || p.bet < s.curBet));
    if (can.length === 1 && can[0].bet >= s.curBet) next = -1; // ninguém para apostar contra
    if (next >= 0) { s.turn = next; return; }
    s.turn = -1;
    s.phase = can.length <= 1 && s.board.length < 5 ? 'runout' : 'street';
  }

  function street(s) {
    if (s.board.length === 5) return finish(s);
    const n = s.board.length === 0 ? 3 : 1;
    for (let i = 0; i < n; i++) s.board.push(s.deck.pop());
    s.p.forEach(p => { p.bet = 0; p.acted = false; if (!p.folded && !p.allin) p.last = ''; });
    s.curBet = 0; s.minRaise = s.bb;
    s.phase = 'bet';
    s.turn = s.dealer;
    move(s);
  }

  function finish(s) {
    const live = s.p.map((p, i) => i).filter(i => !s.p[i].folded);
    const pot = s.p.reduce((a, p) => a + p.total, 0);
    const won = {}, hands = {};
    if (live.length === 1) won[live[0]] = pot;
    else {
      live.forEach(i => { hands[i] = best(s.p[i].cards.concat(s.board)); });
      const levels = [...new Set(live.map(i => s.p[i].total))].sort((a, b) => a - b);
      let prev = 0, paid = 0;
      levels.forEach((lv, k) => { // um pote para cada nível de all-in
        let amount = s.p.reduce((a, p) => a + Math.min(p.total, lv) - Math.min(p.total, prev), 0);
        if (k === levels.length - 1) amount = pot - paid;
        paid += amount; prev = lv;
        const inPot = live.filter(i => s.p[i].total >= lv);
        const top = Math.max(...inPot.map(i => hands[i].score));
        const win = inPot.filter(i => hands[i].score === top);
        const share = Math.floor(amount / win.length);
        let rest = amount - share * win.length;
        const n = s.p.length;
        win.sort((a, b) => (a - s.dealer - 1 + n) % n - (b - s.dealer - 1 + n) % n)
          .forEach(i => { won[i] = (won[i] || 0) + share + (rest-- > 0 ? 1 : 0); });
      });
    }
    // Quem só recebeu de volta a aposta que ninguém pagou não conta como vencedor.
    const top = live.length > 1 ? Math.max(...live.map(i => hands[i].score)) : 0;
    s.p.forEach((p, i) => { if (won[i]) p.chips += won[i]; });
    const winners = live.filter(i => won[i] && (live.length === 1 || hands[i].score === top || won[i] > s.p[i].total));
    s.result = { pot, won, winners, hands, shown: live.length > 1 };
    s.turn = -1;
    s.phase = 'show';
    const rich = s.p.map((p, i) => i).filter(i => s.p[i].chips > 0);
    if (rich.length === 1) s.last = rich[0];
  }

  function act(s, seat, a) {
    if (seat === -1) {
      if (a.t === 'street' && (s.phase === 'street' || s.phase === 'runout')) return street(s), null;
      if (a.t === 'next' && s.phase === 'show') {
        if (s.last !== undefined) { s.over = { winners: [s.last], text: 'Ficou com todas as fichas depois de ' + s.hand + ' mãos.' }; s.phase = 'over'; } else deal(s);
        return null;
      }
      return 'Fora de hora';
    }
    if (s.phase !== 'bet') return 'Espere a próxima rodada de apostas';
    if (s.turn !== seat) return 'Ainda não é a sua vez';
    const p = s.p[seat];
    const owe = s.curBet - p.bet;
    if (a.t === 'fold') { p.folded = true; p.last = 'Desistiu'; }
    else if (a.t === 'check') {
      if (owe > 0) return 'Você precisa pagar ' + num(owe) + ' ou desistir';
      p.last = 'Passou';
    } else if (a.t === 'call') {
      if (owe <= 0) return 'Não há aposta para pagar';
      put(s, seat, owe); p.last = p.allin ? 'All-in' : 'Pagou';
    } else if (a.t === 'raise') {
      const max = p.bet + p.chips;
      const to = Math.floor(Number(a.to));
      if (!Number.isFinite(to) || to > max || to <= s.curBet) return 'Valor de aposta inválido';
      if (p.acted) return 'Você só pode pagar ou desistir nesta rodada';
      if (to < s.curBet + s.minRaise && to !== max) return 'O mínimo é ' + num(s.curBet + s.minRaise);
      const by = to - s.curBet;
      const opened = s.curBet === 0;
      put(s, seat, to - p.bet);
      if (by >= s.minRaise) { s.minRaise = by; s.p.forEach(x => { x.acted = false; }); }
      s.curBet = to;
      p.last = p.allin ? 'All-in' : opened ? 'Apostou' : 'Aumentou';
    } else return 'Jogada inválida';
    p.acted = true;
    move(s);
    return null;
  }

  function view(s, seat) {
    const open = s.phase === 'runout' || (s.result && s.result.shown);
    return {
      mode: s.mode, hand: s.hand, sb: s.sb, bb: s.bb, nextLevel: LEVEL_HANDS - (s.hand - 1) % LEVEL_HANDS,
      board: s.board, phase: s.phase, dealer: s.dealer, turn: s.turn, curBet: s.curBet, minRaise: s.minRaise,
      pot: s.p.reduce((a, p) => a + p.total, 0), result: s.result,
      p: s.p.map((p, i) => ({
        chips: p.chips, bet: p.bet, out: p.out, folded: p.folded, allin: p.allin, last: p.last, acted: p.acted,
        cards: p.out ? [] : i === seat || (open && !p.folded) ? p.cards : [null, null]
      }))
    };
  }

  /* ====================== Tela ====================== */
  let ui = {};
  function strength(cards, board, small) {
    if (!cards.length || !cards[0]) return '';
    const r = best(cards.concat(board));
    return `<div class="power l${r.cat} ${small ? 'small' : ''}"><div class="power-txt"><b>${r.name}</b> <span>${r.detail}</span>${small ? '' : `<em>${LEVEL[r.cat]}</em>`}</div>` +
      `<div class="meter" role="img" aria-label="Força da mão: ${LEVEL[r.cat]}"><i style="width:${FILL[r.cat]}%"></i></div></div>`;
  }

  function render(root, v, ctx) {
    if (ctx.fresh) ui = { board: 0, hand: 0, ranks: false };
    const mine = v.p[ctx.me];
    const cat = mine && mine.cards[0] && !mine.folded ? best(mine.cards.concat(v.board)).cat : -1;
    const res = v.result;
    const glow = new Set();
    if (res && res.shown) res.winners.forEach(i => res.hands[i].cards.forEach(c => glow.add(c)));
    const lit = c => (res && res.shown ? (glow.has(c) ? 'lit' : 'dim') : '');
    const freshHand = ui.hand !== v.hand;
    if (freshHand) { ui.board = 0; ui.raise = null; }

    const seats = others(v.p.length, ctx.me);
    const seatHtml = seats.map((i, k) => {
      const p = v.p[i];
      const won = res && res.winners.includes(i);
      return `<div class="seat s${k + 1}of${seats.length} ${v.turn === i ? 'turn' : ''} ${p.folded ? 'folded' : ''} ${won ? 'won' : ''}">
        ${avatar(i, ctx)}
        <div class="plate"><b>${esc(ctx.seats[i].name)}</b><span>${p.out ? 'Eliminado' : num(p.chips)}</span></div>
        <div class="holes">${p.cards.map(c => card(c, 'xs ' + (c ? lit(c) : ''))).join('')}</div>
        ${v.dealer === i ? '<span class="dealer" title="Dealer">D</span>' : ''}
        <div class="tags" ${res && res.shown ? 'hidden' : ''}>${p.last && !p.out ? `<span class="tag t-${p.last[0]}">${p.last}</span>` : ''}${p.bet && !res ? `<span class="bet"><i class="chip"></i>${num(p.bet)}</span>` : ''}</div>
        ${res && res.shown && !p.folded ? strength(p.cards, v.board, true) : ''}
      </div>`;
    }).join('');

    const board = Array.from({ length: 5 }, (_, i) => v.board[i]
      ? card(v.board[i], lit(v.board[i]) + (i >= ui.board ? ' flip' : ''), `style="--d:${Math.max(0, i - ui.board) * 120}ms"`) : '<div class="slot"></div>').join('');
    ui.board = v.board.length;

    let news = '';
    if (res) {
      news = res.winners.map(i => `<b>${esc(ctx.seats[i].name)}</b> ganhou ${num(res.won[i])}${res.shown ? ' com ' + res.hands[i].name.toLowerCase() : ''}`).join('<br>');
    } else if (v.phase === 'runout') news = 'Todos em all-in: abrindo a mesa';

    const canAct = mine && v.phase === 'bet' && v.turn === ctx.me;
    let actions = '';
    if (canAct) {
      const owe = Math.min(v.curBet - mine.bet, mine.chips);
      const max = mine.bet + mine.chips;
      const min = Math.min(v.curBet + v.minRaise, max);
      const canRaise = !mine.acted && max > v.curBet;
      if (ui.raise !== null && canRaise) {
        const val = Math.max(min, Math.min(max, ui.raise));
        const unit = v.curBet || v.bb;
        const quick = [['2x', unit * 2], ['4x', unit * 4], ['Pote', v.curBet + v.pot + owe], ['All-in', max]]
          .map(([t, x]) => `<button type="button" data-to="${Math.max(min, Math.min(max, x))}">${t}</button>`).join('');
        actions = `<div class="raise"><div class="quick">${quick}</div>
          <input type="range" id="rng" min="${min}" max="${max}" step="1" value="${val}" aria-label="Valor da aposta">
          <div class="row"><button type="button" class="act no" data-cancel>Voltar</button><button type="button" class="act up" data-raise>${v.curBet ? 'Aumentar para' : 'Apostar'} <span id="rv">${num(val)}</span></button></div></div>`;
      } else {
        actions = `<button type="button" class="act no" data-a="fold">Desistir</button>` +
          (owe > 0 ? `<button type="button" class="act ok" data-a="call">Pagar ${num(owe)}</button>` : '<button type="button" class="act ok" data-a="check">Passar</button>') +
          (canRaise ? `<button type="button" class="act up" data-open="${min}">${v.curBet ? 'Aumentar' : 'Apostar'}</button>` : '');
      }
    } else {
      ui.raise = null;
      const t = v.phase === 'bet' && v.turn >= 0 ? 'Vez de ' + esc(ctx.seats[v.turn].name)
        : v.phase === 'show' ? 'Próxima mão em instantes' : '';
      actions = `<p class="turn-note">${mine && mine.out ? 'Você ficou sem fichas. ' : mine && mine.folded && v.phase === 'bet' ? 'Você desistiu desta mão. ' : ''}${t}</p>`;
    }

    const rows = HANDS.map((h, i) => i).reverse().map(i =>
      `<li class="${i === cat ? 'now' : ''}"><span>${h(i)}</span><div>${EXAMPLE[i].map(c => card(c + '0', 'tiny')).join('')}</div></li>`).join('');
    function h(i) { return HANDS[i]; }

    root.innerHTML = `<div class="pk ${v.mode} ${ui.ranks ? 'show-ranks' : ''}">
      <aside class="ranks" aria-label="Ranking das mãos"><header><h3>Ranking das mãos</h3><button type="button" class="mini-btn" data-ranks>Fechar</button></header><ol>${rows}</ol></aside>
      <div class="pk-main">
        <div class="pk-table"><div class="rail"><div class="cloth"><span class="mark">${news ? '' : v.mode === 'altas' ? 'Cartas altas' : 'Mesa dos Amigos'}</span></div></div>
          <div class="center"><div class="pot"><i class="chip"></i>${num(v.pot)}</div><div class="board">${board}</div><div class="news">${news}</div></div>
          ${seatHtml}
        </div>
        <div class="me ${canAct ? 'turn' : ''} ${mine && mine.folded ? 'folded' : ''} ${res && res.winners.includes(ctx.me) ? 'won' : ''}">
          ${mine ? `<div class="my-info">${avatar(ctx.me, ctx, 'lg')}<div class="plate"><b>${esc(ctx.seats[ctx.me].name)}</b><span>${num(mine.chips)}</span></div>${v.dealer === ctx.me ? '<span class="dealer">D</span>' : ''}
              ${mine.bet && !res ? `<span class="bet"><i class="chip"></i>${num(mine.bet)}</span>` : ''}</div>
            <div class="my-hand"><div class="my-cards">${mine.cards.map((c, i) => card(c, lit(c) + (freshHand ? ' flip' : ''), `style="--d:${i * 120}ms"`)).join('')}</div>${strength(mine.cards, v.board)}</div>` : '<p class="turn-note">Você está assistindo</p>'}
          <div class="my-extra"><button type="button" class="mini-btn" data-ranks>Ranking</button><small>Mão ${v.hand}<br>Blinds ${num(v.sb)}/${num(v.bb)}</small></div>
        </div>
        <div class="actions">${actions}</div>
      </div></div>`;
    ui.hand = v.hand;

    const again = () => render(root, v, Object.assign({}, ctx, { fresh: false }));
    const rng = root.querySelector('#rng');
    if (rng) rng.oninput = () => { ui.raise = Number(rng.value); root.querySelector('#rv').textContent = num(ui.raise); };
    root.onclick = e => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.a) ctx.send({ t: b.dataset.a });
      if (b.dataset.open) { ui.raise = Number(b.dataset.open); again(); }
      if ('cancel' in b.dataset) { ui.raise = null; again(); }
      if (b.dataset.to) { ui.raise = Number(b.dataset.to); again(); }
      if ('raise' in b.dataset) { ctx.send({ t: 'raise', to: Number(rng.value) }); ui.raise = null; }
      if ('ranks' in b.dataset) { ui.ranks = !ui.ranks; root.firstElementChild.classList.toggle('show-ranks', ui.ranks); }
    };
  }

  MDA.games.poker = {
    name: 'Poker', min: 2, max: 4,
    tagline: 'Clássico ou só cartas altas',
    about: "Texas Hold'em com fichas virtuais. A barra embaixo da sua mão mostra o jogo que você tem.",
    options: [
      { id: 'mode', label: 'Baralho', values: [['classico', 'Clássico'], ['altas', 'Cartas altas']], hint: 'Cartas altas usa só do 9 ao Ás: sai jogo forte quase toda mão.' },
      { id: 'stack', label: 'Fichas por jogador', values: [['1000', '1.000'], ['5000', '5.000'], ['20000', '20.000']], hint: 'Os blinds dobram a cada 8 mãos.' }
    ],
    rules: `<ul><li>Cada um recebe 2 cartas fechadas. A mesa abre 5 cartas: 3, depois 1, depois 1.</li>
      <li>Entre cada abertura há uma rodada de apostas: passar, pagar, aumentar ou desistir.</li>
      <li>Vence a melhor combinação de 5 cartas, usando as suas e as da mesa.</li>
      <li>Quem entra de all-in disputa só o valor que conseguiu cobrir. O resto vira um pote separado.</li>
      <li>Nas cartas altas o ranking das mãos é o mesmo, com 24 cartas (9 ao Ás).</li>
      <li>Ganha a partida quem ficar com todas as fichas.</li></ul>`,
    create, act, view, render,
    waiting: s => (s.phase === 'bet' && s.turn >= 0 ? [s.turn] : []),
    auto: (s, k) => ({ t: s.curBet > s.p[k].bet ? 'fold' : 'check' }),
    timer: s => s.phase === 'street' ? { ms: 700, act: { t: 'street' } }
      : s.phase === 'runout' ? { ms: 1500, act: { t: 'street' } }
        : s.phase === 'show' ? { ms: s.result.shown ? 7500 : 3500, act: { t: 'next' } } : null,
    over: s => s.over || null,
    _test: { rate, best }
  };
})();
