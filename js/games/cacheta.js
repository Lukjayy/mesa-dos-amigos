/* cacheta.js: Cacheta com vira, coringa e vidas. Usa o motor de pife.js. */
(function () {
  'use strict';
  MDA.games.cacheta = MDA.rummy.build({
    wild: true, lives: true,
    info: {
      name: 'Cacheta', tagline: 'Com vira, coringa e vidas',
      about: 'Parecida com o pife, com um coringa novo a cada rodada. Quem perde a rodada perde vidas.',
      options: [
        { id: 'lives', label: 'Vidas', values: [['10', '10'], ['6', '6'], ['16', '16']] },
        { id: 'wild', label: 'Coringa', values: [['naipe', 'Mesmo naipe da vira'], ['todos', 'Todos os naipes']], hint: 'O coringa é a carta seguinte à vira.' }
      ],
      rules: `<ul><li>São dois baralhos. Cada um recebe 9 cartas e uma carta é virada: a vira.</li>
        <li>O coringa é a carta seguinte à vira. Se virou o 5 de copas, o coringa é o 6 de copas. Depois do Rei vem o Ás.</li>
        <li>O coringa substitui qualquer carta, mas cada jogo precisa de pelo menos 2 cartas de verdade.</li>
        <li>Antes de cada rodada, escolha jogar ou correr. Correr custa 1 vida. Jogar e perder custa 2.</li>
        <li>Se todos correrem menos um, ele leva a rodada.</li>
        <li>Compra, descarte, trincas, sequências e batida funcionam como no pife.</li>
        <li>Quem fica sem vidas sai. Vence o último que sobrar.</li></ul>`
    }
  });
})();
