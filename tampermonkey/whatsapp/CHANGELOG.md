# Projeto WhatsApp — histórico

## v1.5.6.2026.12.30 — 2026-12-30 00:00

Bolinhas só com círculo de verdade: ele reparou que a paleta
clara tinha corações (🩵 🩷 🩶) e pediu pra trocar. Paleta nova
🟢 🟣 🔵 🟠 🟡 ⚪ 🔴 🟤, exemplo da configuração junto.
Testes 58/58 (`testes/teste-v1.5.6.js`).

## v1.5.5.2026.12.29 — 2026-12-29 23:55

Controles do cartão de filtros distribuídos pela largura toda:
sai o empurrão que concentrava o espaço livre antes do Filtrar e
os controles voltam a crescer um pouco (selecionar 132px, campos
118px, Filtrar 72px, Limpar 62px, vãos de 8px). Teste confere
uma linha só e vãos entre itens entre 6 e 16px. E o padrão de
data e hora nas versões aplicado aqui também: histórico do
modal e títulos deste changelog com a data e hora reais de cada
versão, desde a v1.0.0, pelos horários dos commits no GitHub.
Testes 58/58
(`testes/teste-v1.5.5.js`), print `print-v1.5.5.png` conferido.

## v1.5.4.2026.12.29 — 2026-12-29 23:52

Correção do cartão de filtros: uma linha só, com Selecionar
todas, De, Até, Filtrar e Limpar lado a lado — a v1.5.3 tinha
deixado Filtrar/Limpar numa segunda linha, contra a ideia de
eliminar linha. Controles encolhidos pra caber (selecionar
124px, campos 112px, Filtrar 68px, Limpar 58px) e teste novo
conferindo que todos os itens do cartão estão no mesmo topo,
sem quebra. E as setinhas da hora do calendário agora somem de
verdade fora de foco (a regra anterior só baixava a opacidade e
não pegou no Chrome dele), valor centralizado; no foco elas
voltam. Testes 58/58 (`testes/teste-v1.5.4.js`), prints
`print-v1.5.4.png`, `print-v1.5.4-calendario.png` e
`print-v1.5.4-hora-foco.png` conferidos.

## v1.5.3.2026.12.29 — 2026-12-29 23:42

Rodada de layout pedida por ele, item a item: Selecionar todas
dentro do cartão de filtros como primeiro item e liga/desliga
(vira Desmarcar todas, largura fixa); Limpar da barra removido;
contador de selecionadas no rodapé à esquerda, na diagonal dos
botões; campos De/Até menores (124px) com valor centralizado;
botão Selecionar período vira Filtrar; texto de dica e a barra
de cima removidos; título do calendário removido nos dois
campos; hora do calendário centralizada com as setinhas do campo
numérico aparecendo só no foco. Cartão de filtros em duas linhas.
Testes 57/57 (`testes/teste-v1.5.3.js`), print `print-v1.5.3.png`
conferido.

## v1.5.2.2026.12.29 — 2026-12-29 23:23

Ele testou o verde suave e achou muito ruim: tema claro agora no
cinza do WhatsApp (`#f0f2f5`, modelo A dos tons). Layout do modal
melhorado a pedido: filtro de data em cartão próprio (mistura do
modelo B, sem os cartõezinhos por mensagem), campos De/Até em
largura fixa de 142px do tamanho do texto em vez de retângulos
esticados, e respiro entre o cartão do filtro e a lista.
Testes 58/58 (`testes/teste-v1.5.2.js`), print `print-v1.5.2.png`
conferido.

## v1.5.1.2026.12.29 — 2026-12-29 22:35

Paleta das bolinhas mais clara no lugar da anterior
(🩵 🩷 🟡 ⚪ 🩶 🟢 🟣 🟠; vermelho, marrom, preto e azul forte
saíram), com o exemplo na configuração acompanhando. Calendário
modelo A escolhido por ele entre três modelos: hora centralizada
em dois dígitos com divisor embaixo da grade e botões iguais na
ordem Cancelar, Agora e Aplicar. Modal do tema claro em verde
suave (`#e7f3ee`) no lugar do branco puro, valendo pro principal,
histórico, configurações e calendário; tema escuro intacto.
Testes 58/58 (`testes/teste-v1.5.1.js`), print
`print-v1.5.1-calendario.png` conferido.

## v1.5.0.2026.12.29 — 2026-12-29 22:07

Botão de configurar (engrenagem) no topo do modal, abrindo painel
de configurações com o estilo de marcação dos participantes na
cópia: bolinhas (padrão), negrito no nome (`*Você*`), maiúsculas
ou sem marcação, cada um com exemplo na tela e a escolha guardada
no script (`GM_setValue`/`GM_getValue` voltam aos `@grant`). E o
filtro de data agora filtra de verdade: aplicar o período esconde
da lista as mensagens fora dele, e o botão Limpar na faixa do
filtro desfaz, mostrando todas as carregadas e restaurando os
campos pra primeira e última. Selecionar todas e seleção por
intervalo respeitam o que está visível. Testes 56/56
(`testes/teste-v1.5.0.js`), prints `print-v1.5.0.png` e
`print-v1.5.0-config.png` conferidos.

## v1.4.0.2026.12.26 — 2026-12-26 01:38

Botão de colar removido da barra de mensagem, a pedido dele.
Saem junto o texto guardado (`GM_setValue`/`GM_getValue` e os
`@grant`), o aviso na tela e todo o código de colagem — sem
código morto. Fica só o botão de copiar no topo da conversa e o
modal. Testes 47/47 (`testes/teste-v1.4.0.js`), incluindo
conferir que não há botão de colar na barra.

## v1.3.1.2026.12.26 — 2026-12-26 01:31

Correção da colagem: no teste real dele, texto de duas linhas
colou numa linha só, sem quebra — o editor do WhatsApp junta tudo
quando recebe o texto inteiro de uma vez. Agora a colagem insere
linha por linha, com `insertLineBreak` (reserva
`insertParagraph`) entre elas. Teste novo de várias linhas
conferindo a quebra no campo. Testes 53/53
(`testes/teste-v1.3.1.js`).

## v1.3.0.2026.12.26 — 2026-12-26 01:29

Botão de colar refeito pro que o WhatsApp Web permite: o console
mostrou "Permissions policy violation: The Clipboard API has been
blocked" — o site bloqueia ler a área de transferência na página,
então permissão do Chrome e `unsafeWindow` não resolviam. Agora o
script guarda a cópia feita pelo modal (`GM_setValue`) e o botão
de colar insere esse texto guardado no cursor, sem enviar; texto
copiado de fora continua no Ctrl+V. Sem nada guardado, o aviso
explica isso. `@grant unsafeWindow` sai, entram `GM_setValue` e
`GM_getValue`. Testes 52/52 (`testes/teste-v1.3.0.js`).

## v1.2.1.2026.12.26 — 2026-12-26 01:22

Correção do botão de colar: a leitura da área de transferência
passa a ser feita pela janela da página (`unsafeWindow`, novo
`@grant` na casca), porque na caixa isolada do Tampermonkey o
Chrome negava a leitura mesmo com a permissão liberada pro
WhatsApp Web — o Edelweis liberou e continuou o aviso. O campo é
focado antes da leitura e o aviso de erro agora mostra o nome do
erro pra diagnóstico. Testes 52/52 (`testes/teste-v1.2.1.js`).

## v1.2.0.2026.12.26 — 2026-12-26 00:58

Rodapé do modal volta ao modo original: [Cancelar] [Copiar], e o
Copiar fecha o modal ao terminar (erro mantém aberto com aviso).
Botão de colar entra dentro da div da mensagem, logo depois do
bloco de figurinhas — antes ele caía dentro do bloco e ficava
fora da div, como mostrou o outerHTML do Edelweis. Data e hora
do filtro ganham calendário próprio: clicar no campo abre painel
destacado (borda verde, sombra, resto do modal ofuscado) com
título do campo, grade do mês, hora/minuto e
[Agora] [Cancelar] [Aplicar]; aplicar já seleciona o período se
o intervalo estiver válido, Esc fecha só o calendário. Sai o
calendário do navegador, que abria por cima dos dados sem se
diferenciar. Campos mostram dd/mm/aaaa hh:mm. Testes 51/51
(`testes/teste-v1.2.0.js`).

## v1.1.4.2026.12.25 — 2026-12-25 23:59

Versão mostrada no modal volta ao padrão dos outros projetos,
só o número (`v1.1.4`), e o rótulo volta à largura de antes.
A data fica só no `@version` do script
(`1.1.4.2026.12.25`), sem misturar a versão do script com a do
modal. Histórico interno também com os números limpos.
Botão de colar muda de lugar: sai do fim da barra (depois do
microfone/enviar) e entra na barrinha, logo depois do botão de
figurinha, como no print do Edelweis. Casca ganha ícone
próprio (`@icon`, prancheta branca em fundo verde, embutido no
arquivo). Campos de data/hora do filtro com borda mais
marcada, cantos arredondados, sombra interna e foco verde;
faixa do filtro com fundo próprio e fundo do modal ofuscado
(blur atrás do modal). Testes 47/47
(`testes/teste-v1.1.4.js`).

## v1.1.3.2026.12.25 — 2026-12-25 23:37

Projeto muda de pasta no GitHub: sai de `whatsapp/` e vai pra
`tampermonkey/whatsapp/`, dentro da pasta `tampermonkey/` criada
pra guardar este e outros scripts. Os links mudam junto
(`@require`, `@updateURL`, `@downloadURL`), então esta versão pede
importar a casca uma vez pelo link novo; depois a atualização
automática segue pelo caminho novo. Pasta antiga apagada.
Sem mudança de comportamento. Testes 45/45
(`testes/teste-v1.1.3.js`).

## v1.1.2.2026.12.25 — 2026-12-25 23:30

Nome da casca no Tampermonkey vira `WhatsApp copiar mensagens`
(sem o require; o `@name` do núcleo não muda, pois não aparece).
Versão passa a seguir o padrão versão.data
(`@version 1.1.2.2026.12.25`) nos dois arquivos e no rótulo do
modal, que alargou pra caber sem cortar. Sem mudança de
comportamento. Como o `@name` mudou, importar esta casca cria a
entrada nova no Tampermonkey; a entrada antiga
("WhatsApp — Copiar mensagens — require") deve ser apagada pra não
duplicar. Testes 45/45 (`testes/teste-v1.1.2.js`).

## v1.1.1 — 2026-12-25 23:23

Arquivos renomeados com hífen no GitHub, a pedido do Edelweis:
`WhatsApp-Copiar-Mensagens.user.js` (núcleo) e
`WhatsApp-Copiar-Mensagens-Require.user.js` (casca), sem mudança de
comportamento. Renomeação limpa: os arquivos antigos com `_` foram
apagados do repositório, então esta versão pede reimportar a casca
uma vez pelo nome novo; depois disso a atualização automática
(`@updateURL`/`@downloadURL` e `@require`) segue normal pelos nomes
com hífen. Testes 43/43 (`testes/teste-v1.1.1.js`).

## v1.1.0 — 2026-12-25 22:52

Rodada de melhorias pedida pelo Edelweis depois de confirmar a
v1.0.0 funcionando no WhatsApp real (require incluído):

- **Filtro de data e hora**: barra nova no modal com campos De/Até
  já preenchidos com a primeira e a última mensagem carregadas.
  "Selecionar período" marca automaticamente só as mensagens dentro
  do período (bordas incluídas, Até vale o minuto inteiro), sem
  esconder as outras; depois desmarca/marca uma a uma. Mídia sem
  legenda entra pela data inferida das mensagens vizinhas, só pro
  filtro. Período inválido ou sem mensagem avisa no rodapé e não
  mexe na seleção atual.
- **Bolinha colorida por participante** na cópia, no início da
  linha (🟢/🟣/🔵...), uma cor por pessoa na ordem em que aparece
  na cópia, a mesma cor na cópia inteira, grupo incluído.
- **Rodapé [Copiar] [Fechar]**: Copiar primeiro, o Cancelar vira
  Fechar, e o Copiar mantém o modal aberto mostrando "Copiado ✓".
- **Botão de colar na barra de mensagem**: cola a área de
  transferência no campo de digitar, na posição do cursor, sem
  apagar o já digitado e sem enviar. Área vazia ou permissão
  negada mostram aviso discreto na tela, sem alert. Na primeira
  vez o Chrome pode pedir permissão de colar pro WhatsApp Web.
- **Botões quase na hora**: saiu a espera de 250ms do observador;
  ele confere na hora se algum botão sumiu e recoloca no mesmo
  instante, sem checagem periódica.

Testado na página simulada (`testes/teste-v1.1.0.js`, 43/43):
período com bordas e áudio inferido, período inválido/vazio sem
mexer na seleção, bolinhas conferidas caractere a caractere, ordem
do rodapé, colar no cursor sem apagar, avisos de área vazia e
permissão negada, botões voltando em menos de 80ms, tamanhos
medidos e temas claro/escuro. Prints em `testes/print-v1.1.0.png`
e `testes/print-v1.1.0-claro.png`. Teste no WhatsApp real pendente
com o Edelweis.

## v1.0.0 — 2026-12-25 22:28

Primeira versão. Dois arquivos, como nos outros projetos: núcleo
(`WhatsApp_Copiar_Mensagens.user.js`) e casca
(`WhatsApp_Copiar_Mensagens_Require.user.js`), que é a importada no
Tampermonkey. Como não há informação sensível, os dois ficam no
GitHub, no repositório `Edelweiso0o/home`, pasta `whatsapp/`, e a
casca carrega o núcleo pelo `@require` do raw do GitHub (com
`?v=1.0.0` pra furar o cache do externo; `@updateURL`/`@downloadURL`
apontam pra própria casca). Atualizar = subir núcleo e casca de
versão nova no GitHub.

- Botão de copiar (40x40) no topo da conversa aberta do WhatsApp Web;
  some quando não há conversa aberta e volta sozinho quando o
  WhatsApp redesenha o topo.
- Modal de tamanho fixo com as mensagens já carregadas na conversa —
  sem rolar pra carregar antigas. Checkbox em cada mensagem: clica
  onde a cópia começa, clica onde termina e marca tudo entre os dois;
  depois desmarca/marca uma a uma. Selecionar todas, Limpar e
  contador com largura fixa.
- Cópia formatada `[HH:MM, DD/MM/AAAA] Nome: texto`, preservando
  quebras de linha, links e emojis.
- Resposta (responder) detectada pelo balão da citação: aparece no
  modal acima do texto e copia junto, no formato
  `(respondendo a Fulano: "texto citado")`, inclusive citação de
  foto/áudio como `[foto]`/`[áudio]`.
- Mídia entra como `[foto]`, `[áudio 0:42]`, `[vídeo]`,
  `[figurinha]`, `[documento: nome.pdf]` etc.; com legenda, o
  marcador vai antes dela. Mídia sem legenda sai só com a hora e o
  nome, porque o balão não traz a data.
- Padrões da casa: modal fecha só no ✕/Cancelar/Esc, rótulo de versão
  com largura fixa abrindo o histórico (scrollbar invisível), botão
  Copiar já nasce com ícone e largura fixa e usa a animação padrão
  (desabilita, reload girando + "Copiando...", depois "Copiado ✓"),
  tema claro/escuro acompanhando o WhatsApp.
- Nada sai do navegador: sem rede, sem armazenamento, a cópia vai
  direto pra área de transferência.

Testado em página simulando a estrutura do WhatsApp Web no Chromium
headless (`testes/teste-v1.0.0.js`, 30/30): cliques nos checkboxes,
intervalo, desmarcar uma a uma, cópia conferida caractere a
caractere, tamanhos medidos antes/durante/depois, Esc, clicar fora,
histórico e tema escuro. Prints em `testes/print-v1.0.0.png` (escuro)
e `testes/print-v1.0.0-claro.png` (claro). Confirmada pelo Edelweis
no WhatsApp real em 2026-12-25, require incluído.
