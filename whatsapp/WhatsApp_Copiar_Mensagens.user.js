// ==UserScript==
// @name         WhatsApp — Copiar mensagens — núcleo
// @namespace    sique.whatsapp.copiar
// @version      1.0.0
// @description  Núcleo: botão na conversa aberta do WhatsApp Web que abre um modal com as mensagens já carregadas, checkbox em cada uma, seleção por intervalo (onde começa e onde termina) e cópia formatada com a citação das respostas (responder) incluída. Carregado por @require a partir da casca; não instalar este arquivo direto no Tampermonkey.
// @match        https://web.whatsapp.com/*
// @run-at       document-idle
// @grant        GM_setClipboard
// @noframes
// ==/UserScript==

// Este arquivo é o NÚCLEO e fica no GitHub (Edelweiso0o/home, pasta
// whatsapp/). Quem é instalado no Tampermonkey é a casca
// "WhatsApp_Copiar_Mensagens_Require.user.js", que carrega este
// arquivo pelo @require. Atualizar o projeto = subir núcleo novo no
// GitHub e a casca com a versão nova (o @require leva ?v=<versão>
// pra o Tampermonkey buscar o núcleo novo em vez do cache).

(function () {
  'use strict';

  // ==================================================================
  // CONFIGURAÇÃO
  // ==================================================================
  const VERSAO = '1.0.0';
  const ID = 'wa-copiar';
  // Histórico: só versões que existiram, sem inventar.
  const HISTORICO = [
    ['v' + VERSAO,
      'Primeira versão. Botão de copiar no topo da conversa aberta ' +
      'abre um modal com as mensagens já carregadas (sem rolar pra ' +
      'carregar antigas), checkbox em cada uma: clica onde começa, ' +
      'clica onde termina e marca tudo entre os dois; depois dá pra ' +
      'desmarcar/marcar uma a uma. A cópia sai formatada com hora, ' +
      'data e nome, e mensagem que é resposta leva a citação junto ' +
      '(respondendo a Fulano: "..."). Foto, áudio e afins entram ' +
      'como [foto], [áudio] etc. Dois arquivos no GitHub ' +
      '(Edelweiso0o/home, pasta whatsapp/): este núcleo e a casca ' +
      'require, que é a instalada no Tampermonkey.'],
  ];

  // ==================================================================
  // LEITURA DAS MENSAGENS JÁ CARREGADAS
  // ------------------------------------------------------------------
  // Só lê o que já está na página da conversa aberta. Não rola, não
  // clica em nada e não manda nada pra fora: a cópia vai direto pra
  // área de transferência.
  //
  // Âncoras estáveis do WhatsApp Web (nada de classe embaralhada):
  // - [data-testid="msg-container"]  cada balão de mensagem
  // - [data-pre-plain-text]          "[HH:MM, DD/MM/AAAA] Nome: "
  // - span.selectable-text           texto da mensagem/legenda
  // - [data-testid="quoted-message"] balão da citação (responder)
  // - [data-testid="msg-meta"]       hora e ticks do balão
  // - .message-in / .message-out     direção (reserva)
  // ==================================================================

  function textoDoNo(no) {
    // Texto visível preservando quebra de linha e emoji (o emoji do
    // WhatsApp é uma imagem com o caractere em data-plain-text).
    let saida = '';
    (function andar(n) {
      if (n.nodeType === 3) { saida += n.nodeValue; return; }
      if (n.nodeType !== 1) return;
      const tag = n.tagName;
      if (tag === 'BR') { saida += '\n'; return; }
      if (tag === 'IMG') {
        const emoji = n.getAttribute('data-plain-text');
        if (emoji) saida += emoji;
        return;
      }
      for (let i = 0; i < n.childNodes.length; i++) andar(n.childNodes[i]);
    })(no);
    return saida.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  }

  function foraDaCitacao(el, raiz) {
    // Lendo a própria citação, o que está dentro dela vale.
    if (raiz.matches && raiz.matches('[data-testid="quoted-message"]')) {
      return true;
    }
    const cit = el.closest('[data-testid="quoted-message"]');
    return !cit || !raiz.contains(cit);
  }

  function primeiroFora(raiz, seletor) {
    const els = raiz.querySelectorAll(seletor);
    for (let i = 0; i < els.length; i++) {
      if (foraDaCitacao(els[i], raiz)) return els[i];
    }
    return null;
  }

  // Tipo de mídia do balão (fora da citação), ou '' se é só texto.
  function tipoMidia(raiz) {
    function tem(seletor) { return !!primeiroFora(raiz, seletor); }
    if (tem('[data-testid="sticker-container"]')) return '[figurinha]';
    if (tem('[data-testid="image-album"]')) return '[fotos]';
    if (tem('[data-testid="video-content"], video')) return '[vídeo]';
    const audio = primeiroFora(raiz,
      '[data-testid="audio-play"], [data-testid="ptt-container"], audio, ' +
      '[aria-label*="Mensagem de voz" i], [aria-label*="Voice message" i], ' +
      '[aria-label*="áudio" i], [aria-label*="audio" i]');
    if (audio) {
      const dur = (raiz.textContent || '').match(/\b\d{1,2}:\d{2}\b/g);
      // A última duração antes da hora do balão, quando existe.
      return dur && dur.length > 1 ? '[áudio ' + dur[0] + ']' : '[áudio]';
    }
    const doc = primeiroFora(raiz,
      '[data-testid="document-thumb"], [aria-label*="Documento" i], ' +
      '[aria-label*="Document" i]');
    if (doc) {
      const nome = (raiz.textContent || '').match(
        /[^\s]+\.(pdf|docx?|xlsx?|pptx?|zip|rar|txt|csv)\b/i);
      return nome ? '[documento: ' + nome[0] + ']' : '[documento]';
    }
    if (tem('[data-testid="image-thumb"], img[src^="blob:"]')) return '[foto]';
    if (tem('[aria-label*="GIF" i]')) return '[GIF]';
    if (tem('[aria-label*="localização" i], [aria-label*="location" i]')) {
      return '[localização]';
    }
    if (tem('[aria-label*="contato" i], [aria-label*="contact" i]')) {
      return '[contato]';
    }
    return '';
  }

  // Citação de uma resposta (o balãozinho do "responder"), ou null.
  function lerCitacao(balao) {
    let cit = balao.querySelector('[data-testid="quoted-message"]');
    if (!cit) {
      cit = balao.querySelector(
        '[aria-label*="Quoted message" i], ' +
        '[aria-label*="Mensagem citada" i], ' +
        '[aria-label*="Mensagem respondida" i]');
    }
    if (!cit) return null;

    // Pedaços de texto na ordem: o primeiro é o autor, o resto é o
    // conteúdo citado. Sem repetir pedaço dentro de pedaço.
    const pecas = [];
    const candidatos = cit.querySelectorAll(
      'span[dir="auto"], span.selectable-text');
    candidatos.forEach(function (el) {
      let dentroDeOutra = false;
      candidatos.forEach(function (outra) {
        if (outra !== el && outra.contains(el)) dentroDeOutra = true;
      });
      if (dentroDeOutra) return;
      const t = textoDoNo(el).replace(/\s+/g, ' ').trim();
      if (t) pecas.push(t);
    });

    const midia = tipoMidia(cit);
    let autor = '';
    let texto = '';
    if (pecas.length >= 2) {
      autor = pecas[0];
      texto = pecas.slice(1).join(' ');
    } else if (pecas.length === 1) {
      // Um pedaço só: com mídia, é o autor; sem mídia, é o texto.
      if (midia) autor = pecas[0]; else texto = pecas[0];
    }
    // Rótulo genérico da mídia ("Foto", "Mensagem de voz"...) vira o
    // marcador; legenda de verdade fica depois do marcador.
    const generico = /^(foto|photo|vídeo|video|áudio|audio|mensagem de voz|voice message|figurinha|sticker|documento|document|gif)(\s+\d{1,2}:\d{2})?$/i;
    if (midia) {
      texto = (!texto || generico.test(texto)) ? midia : midia + ' ' + texto;
    }
    if (!texto) texto = '[mensagem]';
    return { autor: autor, texto: texto };
  }

  function nomeDaConversa() {
    const cab = document.querySelector('#main header');
    if (!cab) return '';
    const el = cab.querySelector(
      '[data-testid="conversation-info-header"] span[dir="auto"], ' +
      'span[dir="auto"][title], span[title]');
    return el ? (el.getAttribute('title') || el.textContent || '').trim() : '';
  }

  function lerMensagem(balao, nomeConversa) {
    // Hora, data e nome vêm prontos do próprio WhatsApp quando a
    // mensagem tem texto ou legenda.
    let cabecalho = '';
    let nome = '';
    let hora = '';
    const pre = primeiroFora(balao, '[data-pre-plain-text]');
    if (pre) {
      const bruto = pre.getAttribute('data-pre-plain-text') || '';
      const m = bruto.match(/^\[([^\]]+)\]\s*(.+?):\s*$/);
      if (m) {
        cabecalho = '[' + m[1].trim() + '] ' + m[2].trim();
        nome = m[2].trim();
        const h = m[1].match(/\d{1,2}:\d{2}/);
        hora = h ? h[0] : '';
      }
    }

    const textoEl = primeiroFora(balao, 'span.selectable-text');
    const texto = textoEl ? textoDoNo(textoEl) : '';
    const midia = tipoMidia(balao);
    const corpo = midia
      ? (texto ? midia + ' ' + texto : midia)
      : texto;
    if (!corpo) return null; // balão sem conteúdo copiável

    if (!cabecalho) {
      // Mídia sem legenda: o balão não traz data nem nome completo.
      // Hora vem do rodapé do balão; nome, da direção/conversa.
      const meta = primeiroFora(balao, '[data-testid="msg-meta"]');
      const fonteHora = meta ? meta.textContent : balao.textContent;
      const h = (fonteHora || '').match(/\d{1,2}:\d{2}/);
      hora = h ? h[0] : '';
      const linha = balao.closest('[data-id]');
      const id = linha ? (linha.getAttribute('data-id') || '') : '';
      const minha = id.indexOf('true_') === 0 ||
        !!balao.querySelector('.message-out') ||
        balao.classList.contains('message-out');
      if (minha) {
        nome = 'Você';
      } else {
        const autorEl = primeiroFora(balao,
          '[data-testid="author"], [data-testid="group-author"], ' +
          'span[dir="auto"][title]');
        nome = autorEl
          ? (autorEl.getAttribute('title') || autorEl.textContent || '').trim()
          : nomeConversa;
      }
      cabecalho = (hora ? '[' + hora + '] ' : '') + (nome || 'Mensagem');
    }

    return {
      cabecalho: cabecalho,
      nome: nome,
      hora: hora,
      texto: corpo,
      citada: lerCitacao(balao),
    };
  }

  function lerMensagensCarregadas() {
    const main = document.querySelector('#main');
    if (!main) return [];
    let baloes = main.querySelectorAll('[data-testid="msg-container"]');
    if (!baloes.length) {
      baloes = main.querySelectorAll('.message-in, .message-out');
    }
    const nomeConversa = nomeDaConversa();
    const mensagens = [];
    baloes.forEach(function (balao) {
      const msg = lerMensagem(balao, nomeConversa);
      if (msg) mensagens.push(msg);
    });
    return mensagens;
  }

  function linhaParaCopiar(msg) {
    let linha = msg.cabecalho;
    if (msg.citada) {
      const autor = msg.citada.autor === 'Você'
        ? 'você' : msg.citada.autor;
      linha += autor
        ? ' (respondendo a ' + autor + ': "' + msg.citada.texto + '")'
        : ' (respondendo à mensagem: "' + msg.citada.texto + '")';
    }
    return linha + ': ' + msg.texto;
  }

  // ==================================================================
  // VISUAL — padrões da casa
  // ------------------------------------------------------------------
  // Modal de tamanho fixo, fecha só no ✕/Cancelar/Esc (nada de clicar
  // fora), rótulo de versão com largura fixa abrindo o histórico
  // (scrollbar invisível), contador com largura fixa, botão de copiar
  // já nasce com ícone e largura máxima fixa e usa a animação padrão
  // (desabilita, reload girando + "Copiando..."), sem empurrar nada.
  // Cores próprias, seguindo o tema claro/escuro do WhatsApp.
  // ==================================================================
  const CSS = `
#${ID}-btn{flex:0 0 auto;width:40px;height:40px;border:0;border-radius:50%;
  background:transparent;color:#54656f;cursor:pointer;display:inline-flex;
  align-items:center;justify-content:center;padding:0;margin:0 2px}
#${ID}-btn:hover{background:rgba(0,168,132,.14);color:#00a884}
#${ID}-btn svg{width:22px;height:22px;flex:0 0 auto}
body.dark #${ID}-btn{color:#aebac1}
#${ID}-fundo,#${ID}-hist-fundo{position:fixed;inset:0;display:none;
  align-items:center;justify-content:center;background:rgba(0,0,0,.62);
  font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;
  color:#111b21;font-size:13px}
#${ID}-fundo{z-index:2147483000}
#${ID}-hist-fundo{z-index:2147483001}
.wa-copiar-modal{width:min(640px,calc(100vw - 24px));
  height:min(640px,calc(100vh - 24px));display:flex;flex-direction:column;
  background:#fff;border:1px solid #d1d7db;border-radius:12px;
  box-shadow:0 18px 48px rgba(0,0,0,.45);overflow:hidden;box-sizing:border-box}
.wa-copiar-hist{width:min(420px,calc(100vw - 24px));
  height:min(480px,calc(100vh - 24px))}
.wa-copiar-topo{flex:0 0 52px;height:52px;box-sizing:border-box;
  display:flex;align-items:center;gap:8px;padding:0 12px;
  border-bottom:1px solid #e9edef}
.wa-copiar-titulos{flex:1;min-width:0}
.wa-copiar-titulo{font-size:14px;font-weight:700;white-space:nowrap;
  overflow:hidden;text-overflow:ellipsis;line-height:1.25}
.wa-copiar-sub{font-size:11px;color:#667781;white-space:nowrap;
  overflow:hidden;text-overflow:ellipsis;line-height:1.25;min-height:14px}
.wa-copiar-versao{flex:0 0 52px;width:52px;text-align:center;
  background:transparent;color:#667781;border:1px solid #d1d7db;
  border-radius:7px;padding:3px 0;cursor:pointer;font-size:10px;
  font-family:inherit;line-height:1.4}
.wa-copiar-versao:hover{color:#111b21;background:rgba(0,168,132,.1)}
.wa-copiar-fechar{flex:0 0 32px;width:32px;height:32px;border:0;
  border-radius:50%;background:transparent;color:#54656f;cursor:pointer;
  font-size:15px;line-height:1;padding:0}
.wa-copiar-fechar:hover{background:rgba(0,0,0,.07)}
.wa-copiar-barra{flex:0 0 44px;height:44px;box-sizing:border-box;
  display:flex;align-items:center;gap:6px;padding:0 12px;
  border-bottom:1px solid #e9edef}
.wa-copiar-btn{background:transparent;color:#008069;
  border:1px solid #d1d7db;border-radius:7px;padding:4px 10px;
  cursor:pointer;font-size:12px;font-family:inherit;line-height:1.4;
  flex:0 0 auto;white-space:nowrap}
.wa-copiar-btn:hover{background:rgba(0,168,132,.1)}
.wa-copiar-dica{flex:1;min-width:0;font-size:11px;color:#667781;
  white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.wa-copiar-contador{flex:0 0 128px;width:128px;text-align:right;
  font-size:12px;color:#667781;white-space:nowrap;overflow:hidden}
.wa-copiar-lista{flex:1;min-height:0;overflow-y:auto;padding:6px 0;
  scrollbar-width:thin;scrollbar-color:rgba(0,0,0,.25) transparent}
.wa-copiar-lista::-webkit-scrollbar{width:6px}
.wa-copiar-lista::-webkit-scrollbar-thumb{background:rgba(0,0,0,.25);
  border-radius:6px}
.wa-copiar-lista::-webkit-scrollbar-track{background:transparent}
.wa-copiar-item{display:flex;gap:10px;padding:7px 12px;cursor:pointer;
  border-left:3px solid transparent;box-sizing:border-box}
.wa-copiar-item:hover{background:#f5f6f6}
.wa-copiar-item.selecionada{background:rgba(0,168,132,.12);
  border-left-color:#00a884}
.wa-copiar-item input[type="checkbox"]{flex:0 0 auto;width:17px;height:17px;
  margin:2px 0 0;accent-color:#00a884;cursor:pointer}
.wa-copiar-corpo{flex:1;min-width:0}
.wa-copiar-cab{display:flex;align-items:baseline;gap:8px}
.wa-copiar-nome{flex:1;min-width:0;font-weight:700;font-size:12px;
  white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.wa-copiar-hora{flex:0 0 42px;width:42px;text-align:right;font-size:11px;
  color:#667781}
.wa-copiar-citada{margin:3px 0 4px;padding:4px 8px;border-radius:6px;
  border-left:3px solid #00a884;background:#f0f2f5}
.wa-copiar-citada-autor{font-size:11px;font-weight:700;color:#008069;
  white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.wa-copiar-citada-texto{font-size:12px;color:#3b4a54;display:-webkit-box;
  -webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;
  overflow-wrap:anywhere}
.wa-copiar-texto{white-space:pre-wrap;overflow-wrap:anywhere;
  display:-webkit-box;-webkit-line-clamp:4;-webkit-box-orient:vertical;
  overflow:hidden;line-height:1.45}
.wa-copiar-vazio{padding:28px 20px;text-align:center;color:#667781;
  font-size:12px;line-height:1.5}
.wa-copiar-rodape{flex:0 0 56px;height:56px;box-sizing:border-box;
  display:flex;align-items:center;gap:8px;padding:0 12px;
  border-top:1px solid #e9edef}
.wa-copiar-status{flex:1;min-width:0;font-size:12px;color:#c0392b;
  white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.wa-copiar-cancelar{flex:0 0 96px;width:96px;height:36px;text-align:center;
  background:transparent;color:#54656f;border:1px solid #d1d7db;
  border-radius:8px;cursor:pointer;font-size:13px;font-family:inherit}
.wa-copiar-cancelar:hover{background:rgba(0,0,0,.05)}
.wa-copiar-copiar{flex:0 0 148px;width:148px;height:36px;box-sizing:border-box;
  display:inline-flex;align-items:center;justify-content:center;gap:7px;
  background:#00a884;color:#fff;border:1px solid #00a884;border-radius:8px;
  cursor:pointer;font-size:13px;font-weight:700;font-family:inherit;
  white-space:nowrap;overflow:hidden}
.wa-copiar-copiar:hover{background:#008069}
.wa-copiar-copiar:disabled{cursor:default;opacity:.55}
.wa-copiar-copiar svg{width:15px;height:15px;flex:0 0 auto}
.wa-copiar-copiar .spin-reload-svg{width:14px;height:14px;
  animation:wa-copiar-girar .9s linear infinite}
@keyframes wa-copiar-girar{to{transform:rotate(360deg)}}
.wa-copiar-hist-corpo{flex:1;min-height:0;overflow-y:auto;padding:10px 12px;
  scrollbar-width:none;-ms-overflow-style:none}
.wa-copiar-hist-corpo::-webkit-scrollbar{width:0;height:0;display:none}
.wa-copiar-hist-item{margin-bottom:12px}
.wa-copiar-hist-versao{font-weight:700;font-size:12px;color:#008069;
  margin-bottom:2px}
.wa-copiar-hist-texto{font-size:12px;line-height:1.5;color:#3b4a54}
/* tema escuro do WhatsApp */
#${ID}-fundo.wa-copiar-escuro,#${ID}-hist-fundo.wa-copiar-escuro{color:#e9edef}
.wa-copiar-escuro .wa-copiar-modal{background:#111b21;border-color:#2a3942}
.wa-copiar-escuro .wa-copiar-topo,.wa-copiar-escuro .wa-copiar-barra,
.wa-copiar-escuro .wa-copiar-rodape{border-color:#222d34}
.wa-copiar-escuro .wa-copiar-sub,.wa-copiar-escuro .wa-copiar-dica,
.wa-copiar-escuro .wa-copiar-contador,.wa-copiar-escuro .wa-copiar-hora,
.wa-copiar-escuro .wa-copiar-vazio{color:#8696a0}
.wa-copiar-escuro .wa-copiar-versao{color:#8696a0;border-color:#2a3942}
.wa-copiar-escuro .wa-copiar-versao:hover{color:#e9edef}
.wa-copiar-escuro .wa-copiar-fechar{color:#aebac1}
.wa-copiar-escuro .wa-copiar-fechar:hover{background:rgba(255,255,255,.09)}
.wa-copiar-escuro .wa-copiar-btn{color:#00a884;border-color:#2a3942}
.wa-copiar-escuro .wa-copiar-item:hover{background:#1f2c34}
.wa-copiar-escuro .wa-copiar-item.selecionada{background:rgba(0,168,132,.18)}
.wa-copiar-escuro .wa-copiar-citada{background:#1f2c34}
.wa-copiar-escuro .wa-copiar-citada-autor{color:#00a884}
.wa-copiar-escuro .wa-copiar-citada-texto{color:#aebac1}
.wa-copiar-escuro .wa-copiar-cancelar{color:#aebac1;border-color:#2a3942}
.wa-copiar-escuro .wa-copiar-cancelar:hover{background:rgba(255,255,255,.07)}
.wa-copiar-escuro .wa-copiar-hist-texto{color:#aebac1}
.wa-copiar-escuro .wa-copiar-lista{scrollbar-color:rgba(255,255,255,.25) transparent}
.wa-copiar-escuro .wa-copiar-lista::-webkit-scrollbar-thumb{
  background:rgba(255,255,255,.25)}
`;

  const SVG_COPIAR =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
    'stroke-width="2" stroke-linecap="round" stroke-linejoin="round" ' +
    'aria-hidden="true"><rect x="9" y="9" width="12" height="12" rx="2"/>' +
    '<path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>';
  const SVG_RELOAD =
    '<svg class="spin-reload-svg" viewBox="0 0 24 24" fill="none" ' +
    'stroke="currentColor" stroke-width="2.4" stroke-linecap="round" ' +
    'stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M21 12a9 9 0 1 1-2.64-6.36"/>' +
    '<path d="M21 3v6h-6"/></svg>';
  const SVG_OK =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
    'stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" ' +
    'aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>';

  function el(tag, classe, texto) {
    const n = document.createElement(tag);
    if (classe) n.className = classe;
    if (texto != null) n.textContent = texto;
    return n;
  }

  function temaEscuro() {
    return document.body.classList.contains('dark') ||
      document.documentElement.classList.contains('dark');
  }

  // ==================================================================
  // MODAL
  // ==================================================================
  let fundo = null;
  let histFundo = null;
  let mensagens = [];
  let caixas = [];
  let ancora = null;        // índice onde a seleção começou
  let intervaloFechado = false;
  let overflowAnterior = '';
  let timerBotao = null;

  function montarEstilo() {
    if (document.getElementById(ID + '-estilo')) return;
    const estilo = el('style');
    estilo.id = ID + '-estilo';
    estilo.textContent = CSS;
    document.head.appendChild(estilo);
  }

  function montarModal() {
    if (fundo) return;
    montarEstilo();

    fundo = el('div');
    fundo.id = ID + '-fundo';
    const modal = el('div', 'wa-copiar-modal');

    const topo = el('div', 'wa-copiar-topo');
    const titulos = el('div', 'wa-copiar-titulos');
    titulos.appendChild(el('div', 'wa-copiar-titulo', 'Copiar mensagens'));
    const sub = el('div', 'wa-copiar-sub');
    sub.id = ID + '-sub';
    titulos.appendChild(sub);
    const btnVersao = el('button', 'wa-copiar-versao', 'v' + VERSAO);
    btnVersao.type = 'button';
    btnVersao.title = 'Histórico de versões';
    btnVersao.addEventListener('click', abrirHistorico);
    const btnFechar = el('button', 'wa-copiar-fechar', '✕');
    btnFechar.type = 'button';
    btnFechar.title = 'Fechar';
    btnFechar.addEventListener('click', fecharModal);
    topo.appendChild(titulos);
    topo.appendChild(btnVersao);
    topo.appendChild(btnFechar);

    const barra = el('div', 'wa-copiar-barra');
    const btnTodas = el('button', 'wa-copiar-btn', 'Selecionar todas');
    btnTodas.type = 'button';
    btnTodas.addEventListener('click', selecionarTodas);
    const btnLimpar = el('button', 'wa-copiar-btn', 'Limpar');
    btnLimpar.type = 'button';
    btnLimpar.addEventListener('click', limparSelecao);
    const dica = el('div', 'wa-copiar-dica');
    dica.id = ID + '-dica';
    const contador = el('div', 'wa-copiar-contador');
    contador.id = ID + '-contador';
    barra.appendChild(btnTodas);
    barra.appendChild(btnLimpar);
    barra.appendChild(dica);
    barra.appendChild(contador);

    const lista = el('div', 'wa-copiar-lista');
    lista.id = ID + '-lista';

    const rodape = el('div', 'wa-copiar-rodape');
    const status = el('div', 'wa-copiar-status');
    status.id = ID + '-status';
    const btnCancelar = el('button', 'wa-copiar-cancelar', 'Cancelar');
    btnCancelar.type = 'button';
    btnCancelar.addEventListener('click', fecharModal);
    const btnCopiar = el('button', 'wa-copiar-copiar');
    btnCopiar.type = 'button';
    btnCopiar.id = ID + '-copiar';
    btnCopiar.innerHTML = SVG_COPIAR + '<span>Copiar</span>';
    btnCopiar.addEventListener('click', copiarSelecionadas);
    rodape.appendChild(status);
    rodape.appendChild(btnCancelar);
    rodape.appendChild(btnCopiar);

    modal.appendChild(topo);
    modal.appendChild(barra);
    modal.appendChild(lista);
    modal.appendChild(rodape);
    fundo.appendChild(modal);
    document.body.appendChild(fundo);

    // Histórico de versões, por cima do modal principal.
    histFundo = el('div');
    histFundo.id = ID + '-hist-fundo';
    const hist = el('div', 'wa-copiar-modal wa-copiar-hist');
    const histTopo = el('div', 'wa-copiar-topo');
    const histTitulos = el('div', 'wa-copiar-titulos');
    histTitulos.appendChild(
      el('div', 'wa-copiar-titulo', 'Histórico de versões'));
    histTitulos.appendChild(el('div', 'wa-copiar-sub', ''));
    const histFechar = el('button', 'wa-copiar-fechar', '✕');
    histFechar.type = 'button';
    histFechar.title = 'Fechar';
    histFechar.addEventListener('click', fecharHistorico);
    histTopo.appendChild(histTitulos);
    histTopo.appendChild(histFechar);
    const histCorpo = el('div', 'wa-copiar-hist-corpo');
    HISTORICO.forEach(function (item) {
      const bloco = el('div', 'wa-copiar-hist-item');
      bloco.appendChild(el('div', 'wa-copiar-hist-versao', item[0]));
      bloco.appendChild(el('div', 'wa-copiar-hist-texto', item[1]));
      histCorpo.appendChild(bloco);
    });
    const histRodape = el('div', 'wa-copiar-rodape');
    histRodape.appendChild(el('div', 'wa-copiar-status', ''));
    const histBtnFechar = el('button', 'wa-copiar-cancelar', 'Fechar');
    histBtnFechar.type = 'button';
    histBtnFechar.addEventListener('click', fecharHistorico);
    histRodape.appendChild(histBtnFechar);
    hist.appendChild(histTopo);
    hist.appendChild(histCorpo);
    hist.appendChild(histRodape);
    histFundo.appendChild(hist);
    document.body.appendChild(histFundo);

    // Esc fecha só o modal de cima. Sem fechar clicando fora.
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      if (histFundo.style.display === 'flex') {
        e.stopPropagation();
        fecharHistorico();
      } else if (fundo.style.display === 'flex') {
        e.stopPropagation();
        fecharModal();
      }
    }, true);
  }

  function abrirHistorico() {
    histFundo.classList.toggle('wa-copiar-escuro', temaEscuro());
    histFundo.style.display = 'flex';
  }
  function fecharHistorico() { histFundo.style.display = 'none'; }

  function abrirModal() {
    montarModal();
    mensagens = lerMensagensCarregadas();
    ancora = null;
    intervaloFechado = false;
    fundo.classList.toggle('wa-copiar-escuro', temaEscuro());
    document.getElementById(ID + '-sub').textContent = nomeDaConversa();
    document.getElementById(ID + '-status').textContent = '';
    restaurarBotaoCopiar();

    const lista = document.getElementById(ID + '-lista');
    lista.innerHTML = '';
    caixas = [];
    if (!mensagens.length) {
      lista.appendChild(el('div', 'wa-copiar-vazio',
        'Nenhuma mensagem carregada nesta conversa. ' +
        'Role a conversa até o trecho que tu quer e abre de novo.'));
    }
    mensagens.forEach(function (msg, i) {
      const item = el('label', 'wa-copiar-item');
      const caixa = document.createElement('input');
      caixa.type = 'checkbox';
      caixa.addEventListener('click', function () { clicarCaixa(i); });
      caixas.push(caixa);
      const corpo = el('div', 'wa-copiar-corpo');
      const cab = el('div', 'wa-copiar-cab');
      cab.appendChild(el('div', 'wa-copiar-nome', msg.nome || 'Mensagem'));
      cab.appendChild(el('div', 'wa-copiar-hora', msg.hora));
      corpo.appendChild(cab);
      if (msg.citada) {
        const cit = el('div', 'wa-copiar-citada');
        cit.appendChild(el('div', 'wa-copiar-citada-autor',
          msg.citada.autor || 'Mensagem citada'));
        const citTexto = el('div', 'wa-copiar-citada-texto', msg.citada.texto);
        citTexto.title = msg.citada.texto;
        cit.appendChild(citTexto);
        corpo.appendChild(cit);
      }
      const texto = el('div', 'wa-copiar-texto', msg.texto);
      texto.title = msg.texto;
      corpo.appendChild(texto);
      item.appendChild(caixa);
      item.appendChild(corpo);
      lista.appendChild(item);
    });

    atualizarSelecao();
    overflowAnterior = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    fundo.style.display = 'flex';
    // Começa mostrando o fim da conversa, onde ele estava.
    lista.scrollTop = lista.scrollHeight;
  }

  function fecharModal() {
    fecharHistorico();
    fundo.style.display = 'none';
    document.body.style.overflow = overflowAnterior;
  }

  // ==================================================================
  // SELEÇÃO — clica onde começa, clica onde termina
  // ==================================================================
  function clicarCaixa(i) {
    if (ancora === null) {
      ancora = i;
      intervaloFechado = false;
      caixas.forEach(function (c, j) { c.checked = j === i; });
    } else if (!intervaloFechado) {
      const de = Math.min(ancora, i);
      const ate = Math.max(ancora, i);
      caixas.forEach(function (c, j) { c.checked = j >= de && j <= ate; });
      intervaloFechado = true;
    }
    // Intervalo fechado: o clique vale só pra aquela mensagem
    // (o checkbox já alternou sozinho).
    atualizarSelecao();
  }

  function selecionarTodas() {
    ancora = caixas.length ? 0 : null;
    intervaloFechado = true;
    caixas.forEach(function (c) { c.checked = true; });
    atualizarSelecao();
  }

  function limparSelecao() {
    ancora = null;
    intervaloFechado = false;
    caixas.forEach(function (c) { c.checked = false; });
    atualizarSelecao();
  }

  function atualizarSelecao() {
    let n = 0;
    caixas.forEach(function (c) {
      if (c.checked) n++;
      c.closest('.wa-copiar-item').classList.toggle('selecionada', c.checked);
    });
    document.getElementById(ID + '-contador').textContent =
      n === 1 ? '1 selecionada' : n + ' selecionadas';
    document.getElementById(ID + '-dica').textContent =
      ancora === null
        ? 'Clique onde a cópia começa.'
        : (!intervaloFechado
          ? 'Agora clique onde a cópia termina.'
          : 'Desmarque o que não quiser copiar.');
    const btn = document.getElementById(ID + '-copiar');
    if (!btn.classList.contains('copiando')) btn.disabled = n === 0;
  }

  // ==================================================================
  // COPIAR — animação padrão dos projetos
  // ==================================================================
  function restaurarBotaoCopiar() {
    const btn = document.getElementById(ID + '-copiar');
    if (!btn) return;
    clearTimeout(timerBotao);
    btn.classList.remove('copiando');
    btn.innerHTML = SVG_COPIAR + '<span>Copiar</span>';
    const n = caixas.filter(function (c) { return c.checked; }).length;
    btn.disabled = n === 0;
  }

  function copiarSelecionadas() {
    const escolhidas = mensagens.filter(function (msg, i) {
      return caixas[i] && caixas[i].checked;
    });
    if (!escolhidas.length) return;
    const texto = escolhidas.map(linhaParaCopiar).join('\n');
    const btn = document.getElementById(ID + '-copiar');
    const status = document.getElementById(ID + '-status');
    status.textContent = '';
    btn.disabled = true;
    btn.classList.add('copiando');
    btn.innerHTML = SVG_RELOAD + '<span>Copiando...</span>';
    const inicio = Date.now();

    function terminou(erro) {
      // Segura a animação um instante pra não piscar.
      const espera = Math.max(0, 450 - (Date.now() - inicio));
      setTimeout(function () {
        btn.classList.remove('copiando');
        if (erro) {
          btn.innerHTML = SVG_COPIAR + '<span>Copiar</span>';
          btn.disabled = false;
          status.textContent = 'Não consegui copiar. Tenta de novo.';
        } else {
          btn.innerHTML = SVG_OK + '<span>Copiado ✓</span>';
          btn.disabled = false;
          timerBotao = setTimeout(restaurarBotaoCopiar, 1600);
        }
      }, espera);
    }

    try {
      if (typeof GM_setClipboard === 'function') {
        GM_setClipboard(texto, 'text');
        terminou(false);
      } else if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(texto).then(
          function () { terminou(false); },
          function () { terminou(true); });
      } else {
        const area = document.createElement('textarea');
        area.value = texto;
        area.style.position = 'fixed';
        area.style.opacity = '0';
        document.body.appendChild(area);
        area.select();
        const deu = document.execCommand('copy');
        area.remove();
        terminou(!deu);
      }
    } catch (e) {
      terminou(true);
    }
  }

  // ==================================================================
  // BOTÃO NO TOPO DA CONVERSA
  // ------------------------------------------------------------------
  // Aparece só com conversa aberta. O WhatsApp redesenha o topo ao
  // trocar de conversa, então um observador recoloca o botão quando
  // ele some (sem ficar checando de segundo em segundo).
  // ==================================================================
  function garantirBotao() {
    const cab = document.querySelector('#main header');
    const painel = document.querySelector(
      '#main [data-testid="conversation-panel-messages"], #main footer');
    let btn = document.getElementById(ID + '-btn');
    if (!cab || !painel) {
      if (btn) btn.remove();
      return;
    }
    if (btn && cab.contains(btn)) return;
    if (!btn) {
      btn = el('button');
      btn.id = ID + '-btn';
      btn.type = 'button';
      btn.title = 'Copiar mensagens';
      btn.setAttribute('aria-label', 'Copiar mensagens');
      btn.innerHTML = SVG_COPIAR;
      btn.addEventListener('click', abrirModal);
    }
    cab.appendChild(btn);
  }

  let timerObservador = null;
  const observador = new MutationObserver(function () {
    clearTimeout(timerObservador);
    timerObservador = setTimeout(garantirBotao, 250);
  });
  observador.observe(document.body, { childList: true, subtree: true });
  montarEstilo();
  garantirBotao();
})();
