/* ==========================================================================
   common.js: baralho, sorteio seguro e utilidades usadas por todos os jogos

   Cada jogo se registra em MDA.games[id] com:
     create(nomes, opcoes)        estado inicial (JSON puro, só existe no host)
     act(estado, lugar, acao)     aplica a jogada; devolve texto se for inválida
     view(estado, lugar)          o que aquele lugar PODE ver (-1 = espectador)
     waiting(estado)              lugares que precisam agir agora
     auto(estado, lugar)          jogada automática para quem caiu
     timer(estado)                { ms, act } para avanços automáticos, ou null
     over(estado)                 { winners, text } quando a partida acaba, ou null
     render(raiz, view, ctx)      desenha a tela
   Ações do sistema (timer) chegam com lugar = -1.
   ========================================================================== */
(function () {
  'use strict';

  const RANKS = 'A23456789TJQK';
  const SUITS = 'SHCD';
  const SUIT_NAME = { S: 'espadas', H: 'copas', C: 'paus', D: 'ouros' };
  const RANK_NAME = { A: 'Ás', J: 'Valete', Q: 'Dama', K: 'Rei', T: '10' };

  function rand(n) { // inteiro de 0 a n-1, sem viés
    const limit = Math.floor(0x100000000 / n) * n;
    const buf = new Uint32Array(1);
    do { crypto.getRandomValues(buf); } while (buf[0] >= limit);
    return buf[0] % n;
  }
  function shuffle(list) {
    for (let i = list.length - 1; i > 0; i--) {
      const j = rand(i + 1);
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  }
  // Carta = valor + naipe + número do baralho. Ex.: 'TH0' é o 10 de copas.
  function deck(copies, ranks) {
    const out = [];
    for (let k = 0; k < (copies || 1); k++)
      for (const s of SUITS) for (const r of (ranks || RANKS)) out.push(r + s + k);
    return out;
  }
  const rankOf = c => RANKS.indexOf(c[0]) + 1; // Ás = 1 ... Rei = 13
  const suitOf = c => c[1];
  const isRed = c => c[1] === 'H' || c[1] === 'D';
  const cardName = c => (RANK_NAME[c[0]] || c[0]) + ' de ' + SUIT_NAME[c[1]];

  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, ch =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const num = n => Number(n || 0).toLocaleString('pt-BR');

  function suitSvg(s) { return `<svg class="suit" aria-hidden="true"><use href="#s-${s}"></use></svg>`; }

  /* cls: classes extras; attrs: atributos extras já escapados */
  function card(c, cls, attrs) {
    if (!c || !/^[A2-9TJQK][SHCD]/.test(c)) return `<div class="card back ${cls || ''}" ${attrs || ''} aria-hidden="true"></div>`;
    const r = c[0] === 'T' ? '10' : c[0];
    return `<div class="card ${isRed(c) ? 'red' : 'black'} ${cls || ''}" ${attrs || ''} aria-label="${cardName(c)}">` +
      `<b>${r}</b>${suitSvg(c[1])}<span class="big">${suitSvg(c[1])}</span></div>`;
  }

  function avatar(seat, ctx, cls) {
    const p = ctx.seats[seat] || { name: '?', color: 0, online: true };
    return `<span class="avatar c${p.color} ${p.online ? '' : 'off'} ${cls || ''}">${esc((p.name.trim()[0] || '?').toUpperCase())}</span>`;
  }

  // Lugares dos adversários na ordem em que jogam depois de mim.
  function others(n, me) {
    const base = me < 0 ? 0 : me;
    const out = [];
    for (let i = me < 0 ? 0 : 1; i < n; i++) out.push((base + i) % n);
    return out;
  }

  window.MDA = { games: {}, RANKS, rand, shuffle, deck, rankOf, suitOf, isRed, cardName, esc, num, suitSvg, card, avatar, others };
})();
