# Mesa dos Amigos

Poker, pife, cacheta, dominó, fubica e dama para jogar online com até 4 amigos, direto no navegador. Só HTML, CSS e JavaScript: sem servidor, sem banco de dados e sem build.

## Publicar no GitHub Pages

1. Envie todos os arquivos desta pasta para a raiz de um repositório público.
2. Em **Settings > Pages**, escolha **Deploy from a branch**, branch `main`, pasta `/ (root)`.
3. Em cerca de um minuto o site abre em `https://SEU-USUARIO.github.io/NOME-DO-REPOSITORIO/`.

Para testar no computador: `python -m http.server 8123` dentro da pasta e abra `http://localhost:8123`.

## Como funciona

- Quem cria a sala é o host. O navegador dele embaralha, valida as jogadas e envia a cada pessoa somente o que ela pode ver.
- A conexão é direta entre os navegadores (WebRTC, com PeerJS). Se o host fechar a aba, a sala acaba.
- Quem cai tem a cadeira guardada e volta pelo mesmo link. Depois de 20 segundos na vez dele, o jogo faz uma jogada automática.
- O host precisa manter a aba aberta e a tela ligada. De preferência, crie a sala em um computador.
- Como as regras rodam no navegador do host, ele é a única pessoa que tecnicamente poderia espiar as cartas.

## Se a conexão falhar no 4G/5G

Algumas redes móveis bloqueiam conexão direta. O projeto usa os servidores STUN/TURN públicos do PeerJS, que são gratuitos e sem garantia. Para mais estabilidade, preencha `ICE_SERVERS` no início de `js/network.js` com um servidor TURN próprio.

## Arquivos

```text
index.html          lobby, convite, sala e área do jogo
style.css           visual de todas as mesas
js/common.js        baralho, sorteio e desenho das cartas
js/network.js       transporte (trocar o PeerJS mexe só aqui)
js/lobby.js         sala, host e condução da partida
js/games/*.js       regras e tela de cada jogo
```
