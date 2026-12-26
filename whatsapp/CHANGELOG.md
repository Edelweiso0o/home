# Projeto WhatsApp — histórico

## v1.0.0 — 2026-12-25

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
headless (`testes/teste-v1.0.0.js`, 26/26): cliques nos checkboxes,
intervalo, desmarcar uma a uma, cópia conferida caractere a
caractere, tamanhos medidos antes/durante/depois, Esc, clicar fora,
histórico e tema escuro. Prints em `testes/print-v1.0.0.png` (escuro)
e `testes/print-v1.0.0-claro.png` (claro). Teste no WhatsApp real
pendente com o Edelweis.
