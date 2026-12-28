/* pife.js: motor de trincas e sequências (Pife). A Cacheta usa este mesmo motor. */
(function () {
  'use strict';
  const { shuffle, deck, card, avatar, esc, others, rankOf, suitOf, cardName } = MDA;

  /* ====================== Jogos (trincas e sequências) ====================== */
  // Devolve as cartas do jogo na ordem de exibição, ou null se não formam jogo.
  function asMeld(nat, wild) {
    const total = nat.length + wild.length;
    if (total < 3 || nat.length < 2) return null; // no mínimo 2 cartas de verdade por jogo
    const suits = new Set(nat.map(suitOf));
    if (total <= 4 && suits.size === nat.length && nat.every(c => c[0] === nat[0][0])) return nat.concat(wild);
    if (suits.size !== 1 || total > 13) return null;
    for (const ace of [1, 14]) { // Ás antes do 2 ou depois do Rei
      const at = {};
      let ok = true;
      nat.forEach(c => { const r = rankOf(c) === 1 ? ace : rankOf(c); if (at[r]) ok = false; at[r] = c; });
      const pos = Object.keys(at).map(Number);
      const lo = Math.min(...pos), hi = Math.max(...pos);
      if (!ok || hi - lo + 1 > total) continue;
      const spare = wild.slice(), out = [];
      for (let r = lo; r <= hi; r++) out.push(at[r] || spare.shift());
      let end = hi;
      spare.forEach(w => { if (end < 14) { out.push(w); end++; } else out.unshift(w); });
      return out;
    }
    return null;
  }
  // Um coringa também pode valer como a carta que ele é.
  function meldOf(cards, isWild) {
    const nat = cards.filter(c => !isWild(c)), wild = cards.filter(isWild);
    for (let m = 0; m < 1 << wild.length; m++) {
      const r = asMeld(nat.concat(wild.filter((_, i) => m >> i & 1)), wild.filter((_, i) => !(m >> i & 1)));
      if (r) return r;
    }
    return null;
  }
  // Melhor divisão da mão: o máximo de cartas encaixadas em jogos.
  function arrange(cards, isWild) {
    const n = cards.length, melds = [];
    for (let m = 7; m < 1 << n; m++) {
      const set = cards.filter((_, i) => m >> i & 1);
      if (set.length < 3) continue;
      const r = meldOf(set, isWild);
      if (r) melds.push({ m, cards: r, low: m & -m, size: set.length });
    }
    const memo = new Map();
    const solve = left => {
      if (!left) return { v: 0, g: [] };
      if (memo.has(left)) return memo.get(left);
      const low = left & -left;
      let top = solve(left ^ low);
      for (const x of melds) {
        if (x.low !== low || (x.m & left) !== x.m) continue;
        const rest = solve(left ^ x.m);
        const v = rest.v + x.size;
        if (v > top.v) top = { v, g: [x.cards].concat(rest.g) };
      }
      memo.set(left, top);
      return top;
    };
    const groups = solve((1 << n) - 1).g;
    const used = new Set([].concat(...groups));
    return { groups, rest: cards.filter(c => !used.has(c)) };
  }
  // Dá para bater? Devolve { drop, groups } (drop = carta que sobra) ou null.
  function goOut(cards, isWild, locked) {
    const all = arrange(cards, isWild);
    if (!all.rest.length) return { drop: null, groups: all.groups };
    if (all.rest.length > 1) return null;
    for (const c of cards) {
      if (c === locked) continue;
      const r = arrange(cards.filter(x => x !== c), isWild);
      if (!r.rest.length) return { drop: c, groups: r.groups };
    }
    return null;
  }

  /* ====================== Regras (host) ====================== */
  function build(cfg) {
    const wildTest = w => c => !!w && c[0] === w.rank && (!w.suit || c[1] === w.suit);

    function create(names, opts) {
      const s = {
        names, target: Number(opts.target) || 3, allSuits: opts.wild === 'todos', round: 0,
        dealer: MDA.rand(names.length),
        p: names.map(() => ({ score: cfg.lives ? Number(opts.lives) || 10 : 0, out: false }))
      };
      deal(s);
      return s;
    }
    const next = (s, k) => { do { k = (k + 1) % s.p.length; } while (s.p[k].out || s.p[k].st === 'ran'); return k; };

    function deal(s) {
      s.round++;
      s.deck = shuffle(deck(2));
      s.discard = []; s.result = null; s.took = null; s.msg = '';
      s.p.forEach(p => { p.cards = p.out ? [] : s.deck.splice(-9); p.st = p.out ? 'out' : cfg.lives ? 'ask' : 'in'; p.ready = false; });
      do { s.dealer = (s.dealer + 1) % s.p.length; } while (s.p[s.dealer].out);
      if (cfg.wild) {
        s.vira = s.deck.pop();
        s.wild = { rank: MDA.RANKS[rankOf(s.vira) % 13], suit: s.allSuits ? null : suitOf(s.vira) };
      }
      s.turn = -1;
      if (cfg.lives) s.phase = 'ask'; else start(s);
    }
    function start(s) { s.phase = 'play'; s.step = 'draw'; s.turn = next(s, s.dealer); }

    function close(s, winner, out) {
      const lost = {};
      s.p.forEach((p, i) => {
        if (p.st === 'out') return;
        if (cfg.lives) {
          const d = i === winner ? 0 : p.st === 'ran' ? 1 : 2;
          lost[i] = d;
          p.score = Math.max(0, p.score - d);
        } else if (i === winner) p.score++;
      });
      s.result = { winner, groups: out ? out.groups : null, drop: out ? out.drop : null, lost, ran: !out };
      s.turn = -1; s.phase = 'round';
      if (cfg.lives) {
        const alive = s.p.map((p, i) => i).filter(i => s.p[i].score > 0);
        if (alive.length === 1) s.over = { winners: alive, text: 'Foi quem sobrou com vidas depois de ' + s.round + ' rodadas.' };
      } else if (s.p[winner].score >= s.target) {
        s.over = { winners: [winner], text: s.target === 1 ? 'Bateu primeiro.' : 'Bateu ' + s.target + ' vezes.' };
      }
    }
    function nextRound(s) {
      if (cfg.lives) s.p.forEach(p => { if (p.score <= 0) p.out = true; });
      deal(s);
    }

    function act(s, seat, a) {
      if (s.over) return 'A partida acabou';
      if (s.phase === 'round') {
        if (a.t !== 'next') return 'A rodada já acabou';
        if (seat >= 0) s.p[seat].ready = true;
        if (seat === -1 || s.p.every(p => p.ready || p.out || p.score <= 0 && cfg.lives)) nextRound(s);
        return null;
      }
      if (seat < 0) return 'Fora de hora';
      const p = s.p[seat], name = s.names[seat];
      if (s.phase === 'ask') {
        if (p.st !== 'ask') return 'Você já decidiu';
        if (a.t !== 'stay' && a.t !== 'run') return 'Escolha jogar ou correr';
        p.st = a.t === 'run' ? 'ran' : 'in';
        s.msg = name + (p.st === 'ran' ? ' correu' : ' vai jogar');
        const left = s.p.map((x, i) => i).filter(i => s.p[i].st === 'in' || s.p[i].st === 'ask');
        if (left.length === 1) close(s, left[0], null);
        else if (!s.p.some(x => x.st === 'ask')) start(s);
        return null;
      }
      if (s.turn !== seat) return 'Ainda não é a sua vez';
      if (a.t === 'draw') {
        if (s.step !== 'draw') return 'Você já comprou. Descarte uma carta';
        if (a.from === 'lixo') {
          if (!s.discard.length) return 'O lixo está vazio';
          s.took = s.discard.pop();
          p.cards.push(s.took);
          s.msg = name + ' pegou ' + cardName(s.took) + ' do lixo';
        } else {
          if (!s.deck.length) { const top = s.discard.pop(); s.deck = shuffle(s.discard); s.discard = top ? [top] : []; }
          if (!s.deck.length) return 'Não há mais cartas';
          s.took = null;
          p.cards.push(s.deck.pop());
          s.msg = name + ' comprou do monte';
        }
        s.step = 'discard';
        return null;
      }
      if (s.step !== 'discard') return 'Compre uma carta primeiro';
      if (a.t === 'discard') {
        const i = p.cards.indexOf(a.card);
        if (i < 0) return 'Essa carta não está na sua mão';
        if (a.card === s.took) return 'Você não pode devolver a carta que acabou de pegar do lixo';
        p.cards.splice(i, 1);
        s.discard.push(a.card);
        s.msg = name + ' descartou ' + cardName(a.card);
        s.took = null; s.step = 'draw'; s.turn = next(s, seat);
        return null;
      }
      if (a.t === 'bater') {
        const out = goOut(p.cards, wildTest(s.wild), s.took);
        if (!out) return 'Sua mão ainda não fecha em trincas e sequências';
        if (out.drop) { p.cards.splice(p.cards.indexOf(out.drop), 1); s.discard.push(out.drop); }
        s.msg = name + ' bateu!';
        close(s, seat, out);
        return null;
      }
      return 'Jogada inválida';
    }

    function auto(s, k) {
      const p = s.p[k];
      if (s.phase === 'ask') return { t: 'run' };
      if (s.step === 'draw') return { t: 'draw', from: 'monte' };
      const w = wildTest(s.wild);
      if (goOut(p.cards, w, s.took)) return { t: 'bater' };
      const rest = arrange(p.cards, w).rest.filter(c => c !== s.took);
      const pool = rest.filter(c => !w(c));
      return { t: 'discard', card: pool[0] || rest[0] || p.cards.find(c => c !== s.took) };
    }

    function view(s, seat) {
      const open = s.phase === 'round';
      return {
        phase: s.phase, step: s.step, turn: s.turn, round: s.round, target: s.target, msg: s.msg, result: s.result,
        deck: s.deck.length, discard: s.discard.slice(-3), took: seat === s.turn ? s.took : null,
        vira: s.vira, wild: s.wild, over: !!s.over,
        p: s.p.map((p, i) => ({
          score: p.score, st: p.st, ready: p.ready, n: p.cards.length,
          cards: i === seat ? p.cards : open && p.st === 'in' && !s.result.ran ? p.cards : null
        }))
      };
    }

    return Object.assign({
      min: 2, max: 4, create, act, view, auto,
      waiting: s => s.phase === 'ask' ? s.p.map((p, i) => i).filter(i => s.p[i].st === 'ask') : s.phase === 'play' ? [s.turn] : [],
      timer: s => (s.phase === 'round' ? { ms: 20000, act: { t: 'next' } } : null),
      over: s => s.over || null,
      render: (root, v, ctx) => render(root, v, ctx, cfg)
    }, cfg.info);
  }

  /* ====================== Tela ====================== */
  let ui = {};
  const bySuit = (a, b) => a[1].localeCompare(b[1]) || rankOf(a) - rankOf(b);
  const byRank = (a, b) => rankOf(a) - rankOf(b) || a[1].localeCompare(b[1]);

  function savedAuto() { try { return localStorage.getItem('mda-auto') !== 'off'; } catch (e) { return true; } }

  function render(root, v, ctx, cfg) {
    if (ctx.fresh) ui = { auto: savedAuto(), sort: 'suit', order: [], sel: null, seen: [], round: 0 };
    const isWild = c => !!v.wild && c[0] === v.wild.rank && (!v.wild.suit || c[1] === v.wild.suit);
    const mine = v.p[ctx.me];
    const hand = (mine && mine.cards) || [];
    const myTurn = v.phase === 'play' && v.turn === ctx.me;
    const canDraw = myTurn && v.step === 'draw', canDrop = myTurn && v.step === 'discard';
    if (ui.round !== v.round) { ui.round = v.round; ui.order = []; ui.seen = []; ui.sel = null; }
    if (!hand.includes(ui.sel)) ui.sel = null;

    // Ordem das cartas na mão
    const fit = arrange(hand, isWild);
    ui.order = ui.order.filter(c => hand.includes(c)).concat(hand.filter(c => !ui.order.includes(c)));
    if (!ui.seen.length) ui.order.sort(bySuit);
    const tone = {};
    let line = ui.order;
    if (ui.auto) {
      fit.groups.forEach((g, i) => g.forEach(c => { tone[c] = i; }));
      line = [].concat(...fit.groups, fit.rest.slice().sort(ui.sort === 'suit' ? bySuit : byRank));
    }
    const ready = canDrop && goOut(hand, isWild, v.took);
    const mid = (line.length - 1) / 2;
    const fan = line.map((c, i) => card(c,
      `${tone[c] !== undefined ? 'meld m' + tone[c] : ''} ${isWild(c) ? 'wild' : ''} ${ui.sel === c ? 'sel' : ''} ${ui.seen.length && !ui.seen.includes(c) ? 'new' : ''}`,
      `data-c="${c}" style="--i:${i};--o:${(i - mid).toFixed(1)};--a:${Math.abs(i - mid).toFixed(1)}" role="button" tabindex="${canDrop ? 0 : -1}"`)).join('');
    ui.seen = hand.slice();

    const hearts = p => cfg.lives ? `<span class="lives" aria-label="${p.score} vidas">${MDA.suitSvg('H')}${p.score}</span>` : `<span class="lives gold">${p.score} de ${v.target}</span>`;
    const status = p => p.st === 'out' ? 'Eliminado' : p.st === 'ran' ? 'Correu' : v.phase === 'ask' ? (p.st === 'ask' ? 'Decidindo' : 'Vai jogar') : '';
    const list = others(v.p.length, ctx.me);
    const rivals = list.map(i => {
      const p = v.p[i];
      return `<div class="rival ${v.turn === i ? 'turn' : ''} ${p.st === 'out' || p.st === 'ran' ? 'away' : ''}">${avatar(i, ctx, 'lg')}
        <div class="plate"><b>${esc(ctx.seats[i].name)}</b>${hearts(p)}</div>
        ${status(p) ? `<span class="tag">${status(p)}</span>` : `<span class="backs" aria-label="${p.n} cartas">${'<i></i>'.repeat(Math.min(p.n, 10))}</span>`}</div>`;
    }).join('');

    const top = v.discard[v.discard.length - 1];
    const under = v.discard.slice(0, -1).map((c, i) => card(c, 'under u' + i)).join('');
    const extra = cfg.wild ? `<div class="pile vira"><div class="stack">${card(v.vira)}</div><span>Vira</span></div>
      <div class="pile"><div class="stack">${card(v.wild.rank + (v.wild.suit || 'S') + '0', 'wild ' + (v.wild.suit ? '' : 'any'))}</div><span>Coringa${v.wild.suit ? '' : ': todos'}</span></div>` : '';
    const middle = `<div class="piles">${extra}
      <button type="button" class="pile ${canDraw ? 'hot' : ''}" data-draw="monte" ${canDraw ? '' : 'disabled'}><div class="stack">${card(null, 'under u0')}${card(null)}</div><span>Monte (${v.deck})</span></button>
      <button type="button" class="pile lixo ${canDraw && top ? 'hot' : ''} ${canDrop && ui.sel ? 'hot' : ''}" data-draw="lixo" ${(canDraw && top) || canDrop ? '' : 'disabled'}><div class="stack">${top ? under + card(top) : '<div class="slot"></div>'}</div><span>Lixo</span></button></div>`;

    let news = v.msg ? esc(v.msg) : '';
    let hint = '';
    if (!mine) hint = 'Você está assistindo';
    else if (mine.st === 'out') hint = 'Você ficou sem vidas';
    else if (mine.st === 'ran') hint = 'Você correu nesta rodada';
    else if (v.phase === 'ask') hint = mine.st === 'ask' ? '' : 'Esperando os outros decidirem';
    else if (canDraw) hint = top ? 'Compre do monte ou pegue o lixo' : 'Compre do monte';
    else if (canDrop) hint = ready && ui.auto ? 'Sua mão fechou. Pode bater!' : ui.sel ? 'Toque em Descartar ou no lixo' : 'Escolha uma carta para descartar';
    else if (v.phase === 'play') hint = 'Vez de ' + esc(ctx.seats[v.turn].name);

    let main;
    if (v.phase === 'ask' && mine && mine.st === 'ask') {
      main = `<div class="ask"><p>Correr custa 1 vida. Jogar e perder custa 2.</p><div class="row"><button type="button" class="act no" data-a="run">Correr</button><button type="button" class="act ok" data-a="stay">Jogar</button></div></div>`;
    } else {
      main = `<button type="button" class="knock ${ready && ui.auto ? 'ready' : ''}" data-a="bater" ${canDrop ? '' : 'disabled'}><span>Bater</span></button>` +
        `<button type="button" class="act no drop" data-drop ${canDrop && ui.sel ? '' : 'disabled'}>Descartar</button>`;
    }

    const loose = ui.auto ? fit.rest.length : '?';
    const bar = mine && hand.length ? `<div class="meld-bar">
        <button type="button" class="sort ${ui.sort === 'suit' ? 'on' : ''}" data-sort="suit" aria-label="Ordenar por sequência"><i>A</i><i>2</i><i>3</i></button>
        <button type="button" class="sort ${ui.sort === 'rank' ? 'on' : ''}" data-sort="rank" aria-label="Ordenar por trinca"><i>7</i><i>7</i><i>7</i></button>
        <div class="loose"><small>Cartas soltas</small><b>${loose}</b></div>
        <button type="button" class="toggle" role="switch" aria-checked="${ui.auto}" data-auto><small>Auto combinar</small><b>${ui.auto ? 'ON' : 'OFF'}</b><i></i></button></div>` : '';

    let end = '';
    if (v.phase === 'round' && !v.over || v.phase === 'round' && v.result.groups) {
      const r = v.result;
      const who = esc(ctx.seats[r.winner].name);
      const rows = v.p.map((p, i) => {
        if (p.st === 'out') return '';
        let cards = '';
        if (i === r.winner && r.groups) cards = r.groups.map((g, k) => `<div class="grp">${g.map(c => card(c, 'xs meld m' + k + (isWild(c) ? ' wild' : ''))).join('')}</div>`).join('');
        else if (p.cards && !r.ran && p.st === 'in') {
          const f = arrange(p.cards, isWild);
          cards = f.groups.map((g, k) => `<div class="grp">${g.map(c => card(c, 'xs meld m' + k + (isWild(c) ? ' wild' : ''))).join('')}</div>`).join('') +
            `<div class="grp">${f.rest.sort(bySuit).map(c => card(c, 'xs')).join('')}</div>`;
        }
        const note = cfg.lives ? (r.lost[i] ? '-' + r.lost[i] : 'Venceu') : i === r.winner ? '+1' : '';
        return `<li class="${i === r.winner ? 'win' : ''}"><div class="who">${avatar(i, ctx)}<b>${esc(ctx.seats[i].name)}</b>${hearts(p)}<em>${note}</em></div><div class="cards">${cards}</div></li>`;
      }).join('');
      end = `<div class="round-end"><h3>${r.ran ? 'Todos correram. ' + who + ' leva a rodada' : who + ' bateu!'}</h3><ul>${rows}</ul>` +
        (v.over ? '' : mine && mine.st !== 'out' && mine.score > 0 || mine && !cfg.lives ? `<button type="button" class="btn gold" data-a="next" ${mine.ready ? 'disabled' : ''}>${mine.ready ? 'Esperando os outros' : 'Próxima rodada'}</button>` : '<p>A próxima rodada começa em instantes.</p>') + '</div>';
    }

    root.innerHTML = `<div class="rm ${cfg.wild ? 'cacheta' : 'pife'}"><div class="rm-table"><div class="rivals n${list.length}">${rivals}</div>${middle}<p class="news">${news}</p></div>
      <div class="rm-me ${myTurn ? 'turn' : ''}">
        ${mine ? `<div class="my-info">${avatar(ctx.me, ctx, 'lg')}<div class="plate"><b>${esc(ctx.seats[ctx.me].name)}</b>${hearts(mine)}</div></div>` : ''}
        <p class="hint">${hint}</p>
        <div class="fan ${canDrop ? 'can' : ''}" style="--n:${Math.max(line.length, 1)}">${fan}</div>
        ${mine && mine.st !== 'out' && v.phase !== 'round' ? `<div class="rm-actions">${main}</div>` : ''}
        ${bar}
      </div>${end}</div>`;

    const again = () => render(root, v, Object.assign({}, ctx, { fresh: false }), cfg);
    const drop = () => { if (ui.sel) { ctx.send({ t: 'discard', card: ui.sel }); } };
    root.onclick = e => {
      const b = e.target.closest('button');
      if (!b) return;
      const d = b.dataset;
      if (d.a) ctx.send({ t: d.a });
      if ('drop' in d) drop();
      if (d.draw) { if (canDraw) ctx.send({ t: 'draw', from: d.draw }); else if (canDrop && d.draw === 'lixo') { if (ui.sel) drop(); else ctx.toast('Escolha uma carta da sua mão primeiro'); } }
      if (d.sort) { ui.sort = d.sort; ui.order.sort(d.sort === 'suit' ? bySuit : byRank); again(); }
      if ('auto' in d) {
        ui.order = line.slice(); // desligar mantém as cartas onde estavam
        ui.auto = !ui.auto;
        try { localStorage.setItem('mda-auto', ui.auto ? 'on' : 'off'); } catch (x) { /* modo privado */ }
        again();
      }
    };

    // Tocar seleciona. Arrastar para os lados reordena (auto desligado). Arrastar para cima descarta.
    const fanEl = root.querySelector('.fan');
    fanEl.onkeydown = e => {
      const el = e.target.closest('.card');
      if (el && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); ui.sel = ui.sel === el.dataset.c ? null : el.dataset.c; again(); }
    };
    fanEl.onpointerdown = e => {
      const el = e.target.closest('.card');
      if (!el || !el.dataset.c) return;
      e.preventDefault();
      const c = el.dataset.c, x0 = e.clientX, y0 = e.clientY;
      let moved = false;
      el.setPointerCapture(e.pointerId);
      el.onpointermove = m => {
        const dx = m.clientX - x0, dy = m.clientY - y0;
        if (!moved && Math.hypot(dx, dy) < 9) return;
        moved = true;
        el.classList.add('drag');
        el.style.translate = dx + 'px ' + dy + 'px';
      };
      el.onpointercancel = again;
      el.onpointerup = u => {
        if (!moved) { ui.sel = ui.sel === c ? null : c; return again(); }
        if (canDrop && u.clientY - y0 < -70) { ui.sel = c; again(); return drop(); }
        if (!ui.auto) {
          const rest = line.filter(x => x !== c);
          const els = [...fanEl.children].filter(x => x !== el);
          let at = els.findIndex(x => { const r = x.getBoundingClientRect(); return u.clientX < r.left + 18; });
          if (at < 0) at = rest.length;
          rest.splice(at, 0, c);
          ui.order = rest;
        }
        again();
      };
    };
  }

  MDA.rummy = { build, arrange, goOut };
  MDA.games.pife = build({
    wild: false, lives: false,
    info: {
      name: 'Pife', tagline: 'Trincas, sequências e batida',
      about: 'Nove cartas na mão. Compre do monte ou do lixo e bata quando fechar tudo em trincas e sequências.',
      options: [{ id: 'target', label: 'Vence quem bater', values: [['3', '3 vezes'], ['1', '1 vez'], ['5', '5 vezes']] }],
      rules: `<ul><li>São dois baralhos sem coringa. Cada um recebe 9 cartas.</li>
        <li>Na sua vez, compre do monte ou pegue a última carta do lixo e depois descarte uma.</li>
        <li>Trinca: 3 ou 4 cartas do mesmo valor, sem repetir o naipe.</li>
        <li>Sequência: 3 ou mais cartas seguidas do mesmo naipe. O Ás vale antes do 2 ou depois do Rei.</li>
        <li>Bata quando as 9 cartas estiverem em jogos. Dá para bater também com as 10.</li>
        <li>A carta pega do lixo não pode ser devolvida na mesma vez.</li>
        <li>Com Auto combinar em ON, seus jogos aparecem coloridos. Em OFF, você arruma a mão arrastando as cartas.</li></ul>`
    }
  });
})();
