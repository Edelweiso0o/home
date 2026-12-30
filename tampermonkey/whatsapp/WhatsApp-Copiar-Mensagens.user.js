// ==UserScript==
// @name         WhatsApp — Copiar mensagens — núcleo
// @namespace    sique.whatsapp.copiar
// @version      1.5.6.2026.12.30
// @description  Núcleo: botão na conversa aberta do WhatsApp Web que abre um modal com as mensagens já carregadas, checkbox em cada uma, seleção por intervalo ou por período de data e hora, cópia formatada com marcação por participante configurável e a citação das respostas (responder) incluída. Carregado por @require a partir da casca; não instalar este arquivo direto no Tampermonkey.
// @match        https://web.whatsapp.com/*
// @run-at       document-idle
// @grant        GM_setClipboard
// @grant        GM_setValue
// @grant        GM_getValue
// @noframes
// ==/UserScript==

// Este arquivo é o NÚCLEO e fica no GitHub (Edelweiso0o/home, pasta
// tampermonkey/whatsapp/). Quem é instalado no Tampermonkey é a casca
// "WhatsApp-Copiar-Mensagens-Require.user.js", que carrega este
// arquivo pelo @require. Atualizar o projeto = subir núcleo novo no
// GitHub e a casca com a versão nova (o @require leva ?v=<versão>
// pra o Tampermonkey buscar o núcleo novo em vez do cache).

(function () {
  'use strict';

  // ==================================================================
  // CONFIGURAÇÃO
  // ==================================================================
  const VERSAO = '1.5.6';
  const ID = 'wa-copiar';
  // Histórico: só versões que existiram, sem inventar.
  const HISTORICO = [
    ['v' + VERSAO, '30/12/2026 00:00',
      'Bolinhas só com círculo de verdade: os corações da paleta ' +
      'clara (🩵 🩷 🩶) saem e a paleta fica 🟢 🟣 🔵 🟠 🟡 ⚪ ' +
      '🔴 🟤.'],
    ['v1.5.5', '29/12/2026 23:55',
      'Controles do cartão de filtros distribuídos pela largura ' +
      'toda, sem buraco antes do Filtrar.'],
    ['v1.5.4', '29/12/2026 23:52',
      'Cartão de filtros numa linha só: Selecionar todas, De, Até, ' +
      'Filtrar e Limpar lado a lado, controles encolhidos pra ' +
      'caber sem quebrar.'],
    ['v1.5.3', '29/12/2026 23:42',
      'Selecionar todas dentro do cartão de filtros, como primeiro ' +
      'item e liga/desliga (Desmarcar todas); Limpar da barra e o ' +
      'texto de dica removidos, barra de cima fora; contador de ' +
      'selecionadas no rodapé à esquerda; campos De/Até menores ' +
      'com valor centralizado; botão Selecionar período vira ' +
      'Filtrar; título do calendário removido; hora do calendário ' +
      'centralizada, setinhas só no foco.'],
    ['v1.5.2', '29/12/2026 23:23',
      'Tema claro no cinza do WhatsApp no lugar do verde suave. ' +
      'Filtro de data em cartão próprio, com os campos De/Até em ' +
      'largura fixa do tamanho do texto e respiro antes da lista ' +
      'de mensagens.'],
    ['v1.5.1', '29/12/2026 22:35',
      'Paleta das bolinhas mais clara (🩵 🩷 🟡 ⚪ 🩶 🟢 🟣 🟠), ' +
      'calendário com a hora centralizada em dois dígitos e ' +
      'botões iguais na ordem Cancelar, Agora e Aplicar, e o ' +
      'modal do tema claro em verde suave no lugar do branco.'],
    ['v1.5.0', '29/12/2026 22:07',
      'Botão de configurar no modal: estilo de marcação dos ' +
      'participantes na cópia — bolinhas (padrão), negrito no ' +
      'nome, maiúsculas ou sem marcação — com a escolha guardada. ' +
      'E o filtro de data agora esconde da lista o que está fora ' +
      'do período, com botão Limpar no filtro pra voltar a ver ' +
      'todas as mensagens carregadas.'],
    ['v1.4.0', '26/12/2026 01:38',
      'Botão de colar removido da barra de mensagem, a pedido. ' +
      'Fica só o botão de copiar no topo da conversa e o modal.'],
    ['v1.3.1', '26/12/2026 01:31',
      'Correção da colagem: texto de várias linhas colava tudo ' +
      'numa linha só, sem quebra. Agora cola linha por linha, ' +
      'com a quebra entre elas do jeito que o editor do WhatsApp ' +
      'entende.'],
    ['v1.3.0', '26/12/2026 01:29',
      'Botão de colar do jeito que o WhatsApp deixa: ele bloqueia ' +
      'a leitura da área de transferência na página, então o ' +
      'script guarda a cópia feita pelo modal e o botão cola esse ' +
      'texto guardado, no cursor e sem enviar. Texto copiado de ' +
      'fora continua no Ctrl+V.'],
    ['v1.2.1', '26/12/2026 01:22',
      'Correção do botão de colar: a leitura da área de ' +
      'transferência passa a ser feita pela janela da página ' +
      '(unsafeWindow), porque na caixa isolada do Tampermonkey ' +
      'o Chrome negava mesmo com a permissão liberada. O aviso ' +
      'de erro agora mostra o nome do erro pra diagnóstico.'],
    ['v1.2.0', '26/12/2026 00:58',
      'Rodapé do modal volta ao modo original: [Cancelar] ' +
      '[Copiar], e o Copiar fecha o modal ao terminar. Botão de ' +
      'colar entra dentro da div da mensagem, depois do bloco ' +
      'de figurinhas. Data e hora do filtro ganham calendário ' +
      'próprio, em painel destacado com o resto do modal ' +
      'ofuscado, no lugar do calendário do navegador que abria ' +
      'por cima dos dados sem se diferenciar.'],
    ['v1.1.4', '25/12/2026 23:59',
      'Versão mostrada no modal volta ao padrão dos outros ' +
      'projetos, só o número (v1.1.4): a data fica só no ' +
      '@version do script, sem misturar as duas. Botão de ' +
      'colar muda de lugar: sai do fim da barra e entra na ' +
      'barrinha, logo depois do botão de figurinha. A casca ' +
      'ganha ícone próprio no Tampermonkey. Campos de data e ' +
      'hora do filtro com borda mais marcada e foco verde, ' +
      'faixa do filtro com fundo próprio e fundo do modal ' +
      'ofuscado (blur) atrás dele.'],
    ['v1.1.3', '25/12/2026 23:37',
      'Projeto muda de pasta no GitHub: sai de whatsapp/ e vai ' +
      'pra tampermonkey/whatsapp/, dentro da pasta nova que vai ' +
      'guardar este e outros scripts. Os links mudam junto, então ' +
      'esta versão pede importar a casca uma vez pelo link novo; ' +
      'depois a atualização automática segue pelo caminho novo. ' +
      'Sem mudança de comportamento.'],
    ['v1.1.2', '25/12/2026 23:30',
      'Nome da casca no Tampermonkey vira "WhatsApp copiar ' +
      'mensagens", sem o require, e a versão passa a seguir o ' +
      'padrão versão.data (1.1.2.2026.12.25) nos dois arquivos. ' +
      'Sem mudança de comportamento.'],
    ['v1.1.1', '25/12/2026 23:23',
      'Arquivos renomeados com hífen no GitHub ' +
      '(WhatsApp-Copiar-Mensagens.user.js e ' +
      'WhatsApp-Copiar-Mensagens-Require.user.js), sem mudança de ' +
      'comportamento. Como os nomes antigos foram apagados, esta ' +
      'versão pede reimportar a casca uma vez; depois disso a ' +
      'atualização automática segue normal pelos nomes novos.'],
    ['v1.1.0', '25/12/2026 22:52',
      'Filtro de data e hora no modal: campos De/Até já preenchidos ' +
      'com a primeira e a última mensagem carregadas, e o botão ' +
      'Selecionar período marca automaticamente só as mensagens ' +
      'dentro do período. Na cópia, cada participante ganha uma ' +
      'bolinha colorida no início da linha, a mesma cor na cópia ' +
      'inteira. Rodapé do modal vira [Copiar] [Fechar], com o ' +
      'Copiar mantendo o modal aberto. Botão novo de colar direto ' +
      'na barra de mensagem: cola no cursor, sem apagar o que já ' +
      'foi digitado e sem enviar. E os botões aparecem quase na ' +
      'hora quando a conversa abre ou troca, sem a espera de antes.'],
    ['v1.0.0', '25/12/2026 22:28',
      'Primeira versão. Botão de copiar no topo da conversa aberta ' +
      'abre um modal com as mensagens já carregadas (sem rolar pra ' +
      'carregar antigas), checkbox em cada uma: clica onde começa, ' +
      'clica onde termina e marca tudo entre os dois; depois dá pra ' +
      'desmarcar/marcar uma a uma. A cópia sai formatada com hora, ' +
      'data e nome, e mensagem que é resposta leva a citação junto ' +
      '(respondendo a Fulano: "..."). Foto, áudio e afins entram ' +
      'como [foto], [áudio] etc. Dois arquivos no GitHub ' +
      '(Edelweiso0o/home, pasta tampermonkey/whatsapp/): este núcleo e a casca ' +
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
    let dataHora = null; // timestamp, pro filtro de período
    const pre = primeiroFora(balao, '[data-pre-plain-text]');
    if (pre) {
      const bruto = pre.getAttribute('data-pre-plain-text') || '';
      const m = bruto.match(/^\[([^\]]+)\]\s*(.+?):\s*$/);
      if (m) {
        cabecalho = '[' + m[1].trim() + '] ' + m[2].trim();
        nome = m[2].trim();
        const h = m[1].match(/\d{1,2}:\d{2}/);
        hora = h ? h[0] : '';
        const d = m[1].match(
          /(\d{1,2}):(\d{2}),\s*(\d{1,2})\/(\d{1,2})\/(\d{4})/);
        if (d) {
          dataHora = new Date(+d[5], +d[4] - 1, +d[3], +d[1], +d[2])
            .getTime();
        }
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
      dataHora: dataHora,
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
    inferirDatas(mensagens);
    return mensagens;
  }

  // Mídia sem legenda só traz a hora no balão. Pro filtro de período,
  // a data dela é inferida das mensagens vizinhas na ordem da
  // conversa (só pro filtro; a cópia continua só com a hora).
  function inferirDatas(mensagens) {
    const DIA = 24 * 60 * 60 * 1000;
    function comHora(base, hora) {
      const m = (hora || '').match(/(\d{1,2}):(\d{2})/);
      if (!m) return null;
      const d = new Date(base);
      d.setHours(+m[1], +m[2], 0, 0);
      return d.getTime();
    }
    let anterior = null;
    mensagens.forEach(function (msg) {
      if (msg.dataHora != null) { anterior = msg.dataHora; return; }
      if (anterior == null) return;
      let candidato = comHora(anterior, msg.hora);
      if (candidato == null) return;
      while (candidato < anterior) candidato += DIA;
      msg.dataHora = candidato;
      anterior = candidato;
    });
    // Mídias antes da primeira mensagem com data: infere de trás
    // pra frente a partir da próxima com data.
    let proxima = null;
    for (let i = mensagens.length - 1; i >= 0; i--) {
      const msg = mensagens[i];
      if (msg.dataHora != null) { proxima = msg.dataHora; continue; }
      if (proxima == null) continue;
      let candidato = comHora(proxima, msg.hora);
      if (candidato == null) continue;
      while (candidato > proxima) candidato -= DIA;
      msg.dataHora = candidato;
      proxima = candidato;
    }
  }

  const BOLINHAS = ['🟢', '🟣', '🔵', '🟠', '🟡', '⚪', '🔴', '🟤'];

  // Estilo de marcação dos participantes na cópia, guardado no
  // script: bolinhas (padrão), negrito, maiusculas ou nenhuma.
  const ESTILOS = ['bolinhas', 'negrito', 'maiusculas', 'nenhuma'];
  function estiloMarcacao() {
    const salvo = typeof GM_getValue === 'function'
      ? GM_getValue('estiloMarcacao', 'bolinhas') : 'bolinhas';
    return ESTILOS.indexOf(salvo) >= 0 ? salvo : 'bolinhas';
  }

  function linhaParaCopiar(msg, estilo, bolinha) {
    let cabecalho = msg.cabecalho;
    if (msg.nome && cabecalho.endsWith(msg.nome)) {
      const base = cabecalho.slice(0, cabecalho.length - msg.nome.length);
      if (estilo === 'negrito') cabecalho = base + '*' + msg.nome + '*';
      else if (estilo === 'maiusculas') {
        cabecalho = base + msg.nome.toUpperCase();
      }
    }
    let linha = (estilo === 'bolinhas' && bolinha
      ? bolinha + ' ' : '') + cabecalho;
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
  // Modal de tamanho fixo, fecha só no ✕/Fechar/Esc (nada de clicar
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
#${ID}-fundo,#${ID}-hist-fundo,#${ID}-cfg-fundo{position:fixed;inset:0;display:none;
  align-items:center;justify-content:center;background:rgba(0,0,0,.55);
  backdrop-filter:blur(3px);-webkit-backdrop-filter:blur(3px);
  font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;
  color:#111b21;font-size:13px}
#${ID}-fundo{z-index:2147483000}
#${ID}-hist-fundo,#${ID}-cfg-fundo{z-index:2147483001}
.wa-copiar-modal{position:relative;width:min(640px,calc(100vw - 24px));
  height:min(640px,calc(100vh - 24px));display:flex;flex-direction:column;
  background:#f0f2f5;border:1px solid #d1d7db;border-radius:12px;
  box-shadow:0 18px 48px rgba(0,0,0,.45);overflow:hidden;box-sizing:border-box}
.wa-copiar-hist{width:min(420px,calc(100vw - 24px));
  height:min(480px,calc(100vh - 24px))}
.wa-copiar-topo{flex:0 0 52px;height:52px;box-sizing:border-box;
  display:flex;align-items:center;gap:8px;padding:0 12px;
  border-bottom:1px solid #dfe3e6}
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
.wa-copiar-config-btn{flex:0 0 32px;width:32px;height:32px;border:0;
  border-radius:50%;background:transparent;color:#54656f;cursor:pointer;
  display:inline-flex;align-items:center;justify-content:center;padding:0}
.wa-copiar-config-btn:hover{background:rgba(0,0,0,.07)}
.wa-copiar-config-btn svg{width:18px;height:18px;flex:0 0 auto}
.wa-copiar-cfg{width:min(380px,calc(100vw - 24px));
  height:min(348px,calc(100vh - 24px))}
.wa-copiar-cfg-corpo{flex:1;min-height:0;overflow-y:auto;padding:12px}
.wa-copiar-cfg-rotulo{font-size:12px;font-weight:700;color:#3b4a54;
  margin-bottom:8px}
.wa-copiar-cfg-opcao{display:flex;align-items:center;gap:10px;
  padding:9px 10px;border:1px solid #d1d7db;border-radius:9px;
  margin-bottom:8px;cursor:pointer;box-sizing:border-box}
.wa-copiar-cfg-opcao:hover{background:rgba(0,168,132,.07)}
.wa-copiar-cfg-opcao input{flex:0 0 auto;width:16px;height:16px;
  margin:0;accent-color:#00a884;cursor:pointer}
.wa-copiar-cfg-nome{flex:0 0 104px;width:104px;font-size:13px;
  font-weight:700;white-space:nowrap;overflow:hidden}
.wa-copiar-cfg-exemplo{flex:1;min-width:0;font-size:12px;color:#667781;
  white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.wa-copiar-escuro .wa-copiar-config-btn{color:#aebac1}
.wa-copiar-escuro .wa-copiar-config-btn:hover{background:rgba(255,255,255,.09)}
.wa-copiar-escuro .wa-copiar-cfg-rotulo{color:#aebac1}
.wa-copiar-escuro .wa-copiar-cfg-opcao{border-color:#2a3942}
.wa-copiar-escuro .wa-copiar-cfg-opcao:hover{background:#1f2c34}
.wa-copiar-escuro .wa-copiar-cfg-exemplo{color:#8696a0}
.wa-copiar-btn{background:transparent;color:#008069;
  border:1px solid #d1d7db;border-radius:7px;padding:4px 10px;
  cursor:pointer;font-size:12px;font-family:inherit;line-height:1.4;
  flex:0 0 auto;white-space:nowrap}
.wa-copiar-btn:hover{background:rgba(0,168,132,.1)}
.wa-copiar-contador{flex:0 0 128px;width:128px;text-align:left;
  font-size:12px;color:#667781;white-space:nowrap;overflow:hidden}
.wa-copiar-todas{flex:0 0 132px;width:132px;height:32px;text-align:center;
  padding:0}
.wa-copiar-filtro{flex:0 0 auto;box-sizing:border-box;
  display:flex;align-items:center;flex-wrap:nowrap;gap:8px;padding:10px 12px;
  margin:10px 12px 0;background:#e9edef;border:1px solid #dfe3e6;
  border-radius:10px}
.wa-copiar-campo{flex:0 0 auto;display:flex;align-items:center;gap:6px;
  font-size:12px;color:#667781;white-space:nowrap}
.wa-copiar-campo input{flex:0 0 118px;width:118px;height:32px;box-sizing:border-box;
  border:1px solid #8696a0;border-radius:8px;background:#fff;color:#111b21;
  font-family:inherit;font-size:12px;padding:0 4px;text-align:center;color-scheme:light;
  box-shadow:inset 0 1px 2px rgba(0,0,0,.08);outline:none}
.wa-copiar-campo input:focus{border-color:#00a884;
  box-shadow:0 0 0 3px rgba(0,168,132,.25)}
.wa-copiar-campo input::-webkit-calendar-picker-indicator{
  opacity:.65;cursor:pointer}
.wa-copiar-campo input::-webkit-calendar-picker-indicator:hover{opacity:1}
.wa-copiar-periodo{flex:0 0 72px;width:72px;height:32px;text-align:center;
  padding:0}
.wa-copiar-limpar-filtro{flex:0 0 62px;width:62px;height:32px;
  text-align:center;padding:0}
.wa-copiar-lista{flex:1;min-height:0;overflow-y:auto;padding:10px 0 6px;
  scrollbar-width:thin;scrollbar-color:rgba(0,0,0,.25) transparent}
.wa-copiar-lista::-webkit-scrollbar{width:6px}
.wa-copiar-lista::-webkit-scrollbar-thumb{background:rgba(0,0,0,.25);
  border-radius:6px}
.wa-copiar-lista::-webkit-scrollbar-track{background:transparent}
.wa-copiar-item{display:flex;gap:10px;padding:7px 12px;cursor:pointer;
  border-left:3px solid transparent;box-sizing:border-box}
.wa-copiar-item:hover{background:rgba(0,168,132,.07)}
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
  border-left:3px solid #00a884;background:#e9edef}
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
  border-top:1px solid #dfe3e6}
.wa-copiar-status{flex:1;min-width:0;font-size:12px;color:#c0392b;
  white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.wa-copiar-fechar-btn{flex:0 0 96px;width:96px;height:36px;text-align:center;
  background:transparent;color:#54656f;border:1px solid #d1d7db;
  border-radius:8px;cursor:pointer;font-size:13px;font-family:inherit}
.wa-copiar-fechar-btn:hover{background:rgba(0,0,0,.05)}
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
  white-space:nowrap;margin-bottom:2px}
.wa-copiar-hist-data{font-weight:400;font-size:11px;color:#8696a0}
.wa-copiar-hist-texto{font-size:12px;line-height:1.5;color:#3b4a54}

.wa-copiar-campo input{cursor:pointer}
.wa-copiar-cal-fundo{position:absolute;inset:0;display:none;z-index:5;
  background:rgba(0,0,0,.45);backdrop-filter:blur(2px);
  -webkit-backdrop-filter:blur(2px)}
.wa-copiar-cal{position:absolute;z-index:6;top:148px;left:50%;
  transform:translateX(-50%);width:320px;max-width:calc(100% - 24px);
  box-sizing:border-box;display:none;flex-direction:column;gap:8px;
  background:#f0f2f5;border:2px solid #00a884;border-radius:12px;
  box-shadow:0 18px 48px rgba(0,0,0,.55);padding:12px}
.wa-copiar-cal-mes{display:flex;align-items:center;gap:6px}
.wa-copiar-cal-mes span{flex:1;text-align:center;font-weight:700;
  font-size:13px}
.wa-copiar-cal-nav{width:32px;height:32px;border:1px solid #d1d7db;
  border-radius:8px;background:transparent;color:#008069;cursor:pointer;
  font-size:15px;font-family:inherit}
.wa-copiar-cal-nav:hover{background:rgba(0,168,132,.1)}
.wa-copiar-cal-grade{display:grid;grid-template-columns:repeat(7,1fr);
  gap:2px}
.wa-copiar-cal-semana{text-align:center;font-size:11px;color:#667781;
  padding:2px 0;font-weight:700}
.wa-copiar-cal-dia{height:34px;border:0;border-radius:8px;
  background:transparent;color:#111b21;cursor:pointer;font-size:13px;
  font-family:inherit}
.wa-copiar-cal-dia:hover{background:rgba(0,168,132,.14)}
.wa-copiar-cal-dia.fora{color:#b6c0c7}
.wa-copiar-cal-dia.escolhido{background:#00a884;color:#fff;
  font-weight:700}
.wa-copiar-cal-hora{display:flex;align-items:center;justify-content:center;
  gap:6px;font-size:12px;color:#667781;border-top:1px solid #dfe3e6;
  padding-top:10px}
.wa-copiar-cal-hora input{width:52px;height:32px;box-sizing:border-box;
  border:1px solid #8696a0;border-radius:8px;background:#fff;
  color:#111b21;font-family:inherit;font-size:13px;text-align:center;
  outline:none}
.wa-copiar-cal-hora input::-webkit-inner-spin-button,
.wa-copiar-cal-hora input::-webkit-outer-spin-button{
  -webkit-appearance:none;appearance:none;display:none;margin:0}
.wa-copiar-cal-hora input:focus::-webkit-inner-spin-button,
.wa-copiar-cal-hora input:focus::-webkit-outer-spin-button{
  -webkit-appearance:auto;appearance:auto;display:block}
.wa-copiar-cal-hora input:focus{border-color:#00a884;
  box-shadow:0 0 0 3px rgba(0,168,132,.25)}
.wa-copiar-cal-botoes{display:flex;gap:8px}
.wa-copiar-cal-botoes .wa-copiar-btn{flex:1;height:34px;text-align:center;
  padding:0}
.wa-copiar-escuro .wa-copiar-cal{background:#1f2c34}
.wa-copiar-escuro .wa-copiar-cal-dia{color:#e9edef}
.wa-copiar-escuro .wa-copiar-cal-dia.fora{color:#54656f}
.wa-copiar-escuro .wa-copiar-cal-dia.escolhido{color:#fff}
.wa-copiar-escuro .wa-copiar-cal-semana,
.wa-copiar-escuro .wa-copiar-cal-hora{color:#8696a0}
.wa-copiar-escuro .wa-copiar-cal-nav{border-color:#2a3942;
  color:#00a884}
.wa-copiar-escuro .wa-copiar-cal-hora{border-top-color:#2a3942}
.wa-copiar-escuro .wa-copiar-cal-hora input{background:#2a3942;
  color:#e9edef;border-color:#3b4a54}
/* tema escuro do WhatsApp */
#${ID}-fundo.wa-copiar-escuro,#${ID}-hist-fundo.wa-copiar-escuro,#${ID}-cfg-fundo.wa-copiar-escuro{color:#e9edef}
.wa-copiar-escuro .wa-copiar-modal{background:#111b21;border-color:#2a3942}
.wa-copiar-escuro .wa-copiar-topo,
.wa-copiar-escuro .wa-copiar-filtro,
.wa-copiar-escuro .wa-copiar-rodape{border-color:#222d34}
.wa-copiar-escuro .wa-copiar-campo{color:#8696a0}
.wa-copiar-escuro .wa-copiar-filtro{background:#182229}
.wa-copiar-escuro .wa-copiar-campo input{background:#2a3942;color:#e9edef;
  border-color:#3b4a54;color-scheme:dark;
  box-shadow:inset 0 1px 2px rgba(0,0,0,.35)}
.wa-copiar-escuro .wa-copiar-campo input:focus{border-color:#00a884;
  box-shadow:0 0 0 3px rgba(0,168,132,.3)}
.wa-copiar-escuro .wa-copiar-sub,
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
.wa-copiar-escuro .wa-copiar-fechar-btn{color:#aebac1;border-color:#2a3942}
.wa-copiar-escuro .wa-copiar-fechar-btn:hover{background:rgba(255,255,255,.07)}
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
  const SVG_CONFIG =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
    'stroke-width="2" stroke-linecap="round" stroke-linejoin="round" ' +
    'aria-hidden="true"><circle cx="12" cy="12" r="3"/>' +
    '<path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>';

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
  let cfgFundo = null;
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
    const btnConfig = el('button', 'wa-copiar-config-btn');
    btnConfig.type = 'button';
    btnConfig.title = 'Configurações';
    btnConfig.setAttribute('aria-label', 'Configurações');
    btnConfig.innerHTML = SVG_CONFIG;
    btnConfig.addEventListener('click', abrirConfig);
    topo.appendChild(titulos);
    topo.appendChild(btnConfig);
    topo.appendChild(btnVersao);
    topo.appendChild(btnFechar);

    const filtro = el('div', 'wa-copiar-filtro');
    const btnTodas = el('button',
      'wa-copiar-btn wa-copiar-todas', 'Selecionar todas');
    btnTodas.type = 'button';
    btnTodas.id = ID + '-todas';
    btnTodas.addEventListener('click', alternarTodas);
    filtro.appendChild(btnTodas);
    function campoPeriodo(rotulo, id) {
      const campo = el('label', 'wa-copiar-campo');
      campo.appendChild(el('span', '', rotulo));
      const entrada = document.createElement('input');
      entrada.type = 'text';
      entrada.readOnly = true;
      entrada.id = id;
      entrada.title = 'Escolher data e hora';
      entrada.addEventListener('click', function () {
        abrirCalendario(id);
      });
      entrada.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') selecionarPeriodo();
      });
      campo.appendChild(entrada);
      return campo;
    }
    filtro.appendChild(campoPeriodo('De', ID + '-de'));
    filtro.appendChild(campoPeriodo('Até', ID + '-ate'));
    const btnPeriodo = el('button',
      'wa-copiar-btn wa-copiar-periodo', 'Filtrar');
    btnPeriodo.type = 'button';
    btnPeriodo.addEventListener('click', selecionarPeriodo);
    filtro.appendChild(btnPeriodo);
    const btnLimparFiltro = el('button',
      'wa-copiar-btn wa-copiar-limpar-filtro', 'Limpar');
    btnLimparFiltro.type = 'button';
    btnLimparFiltro.title = 'Limpar o filtro e mostrar todas';
    btnLimparFiltro.addEventListener('click', limparFiltro);
    filtro.appendChild(btnLimparFiltro);

    const lista = el('div', 'wa-copiar-lista');
    lista.id = ID + '-lista';

    const rodape = el('div', 'wa-copiar-rodape');
    const status = el('div', 'wa-copiar-status');
    status.id = ID + '-status';
    const btnCancelar = el('button', 'wa-copiar-fechar-btn', 'Cancelar');
    btnCancelar.type = 'button';
    btnCancelar.addEventListener('click', fecharModal);
    const btnCopiar = el('button', 'wa-copiar-copiar');
    btnCopiar.type = 'button';
    btnCopiar.id = ID + '-copiar';
    btnCopiar.innerHTML = SVG_COPIAR + '<span>Copiar</span>';
    btnCopiar.addEventListener('click', copiarSelecionadas);
    const contador = el('div', 'wa-copiar-contador');
    contador.id = ID + '-contador';
    rodape.appendChild(contador);
    rodape.appendChild(status);
    rodape.appendChild(btnCancelar);
    rodape.appendChild(btnCopiar);

    modal.appendChild(topo);
    modal.appendChild(filtro);
    modal.appendChild(lista);
    modal.appendChild(rodape);
    const calFundo = el('div', 'wa-copiar-cal-fundo');
    calFundo.id = ID + '-cal-fundo';
    modal.appendChild(calFundo);
    modal.appendChild(montarCalendario());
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
      const cabeca = el('div', 'wa-copiar-hist-versao', item[0]);
      cabeca.appendChild(
        el('span', 'wa-copiar-hist-data', ' — ' + item[1]));
      bloco.appendChild(cabeca);
      bloco.appendChild(el('div', 'wa-copiar-hist-texto', item[2]));
      histCorpo.appendChild(bloco);
    });
    const histRodape = el('div', 'wa-copiar-rodape');
    histRodape.appendChild(el('div', 'wa-copiar-status', ''));
    const histBtnFechar = el('button', 'wa-copiar-fechar-btn', 'Fechar');
    histBtnFechar.type = 'button';
    histBtnFechar.addEventListener('click', fecharHistorico);
    histRodape.appendChild(histBtnFechar);
    hist.appendChild(histTopo);
    hist.appendChild(histCorpo);
    hist.appendChild(histRodape);
    histFundo.appendChild(hist);
    document.body.appendChild(histFundo);

    // Configurações, por cima do modal principal.
    cfgFundo = el('div');
    cfgFundo.id = ID + '-cfg-fundo';
    const cfg = el('div', 'wa-copiar-modal wa-copiar-cfg');
    const cfgTopo = el('div', 'wa-copiar-topo');
    const cfgTitulos = el('div', 'wa-copiar-titulos');
    cfgTitulos.appendChild(el('div', 'wa-copiar-titulo', 'Configurações'));
    cfgTitulos.appendChild(el('div', 'wa-copiar-sub', ''));
    const cfgFechar = el('button', 'wa-copiar-fechar', '✕');
    cfgFechar.type = 'button';
    cfgFechar.title = 'Fechar';
    cfgFechar.addEventListener('click', fecharConfig);
    cfgTopo.appendChild(cfgTitulos);
    cfgTopo.appendChild(cfgFechar);
    const cfgCorpo = el('div', 'wa-copiar-cfg-corpo');
    cfgCorpo.appendChild(el('div', 'wa-copiar-cfg-rotulo',
      'Marcação dos participantes na cópia'));
    [['bolinhas', 'Bolinhas', '🟢 [22:03] Você: consigo sim'],
     ['negrito', 'Negrito', '[22:03] *Você*: consigo sim'],
     ['maiusculas', 'Maiúsculas', '[22:03] VOCÊ: consigo sim'],
     ['nenhuma', 'Sem marcação', '[22:03] Você: consigo sim']]
      .forEach(function (opcao) {
        const linha = el('label', 'wa-copiar-cfg-opcao');
        const radio = document.createElement('input');
        radio.type = 'radio';
        radio.name = ID + '-estilo';
        radio.value = opcao[0];
        radio.addEventListener('change', function () {
          if (radio.checked &&
              typeof GM_setValue === 'function') {
            GM_setValue('estiloMarcacao', opcao[0]);
          }
        });
        linha.appendChild(radio);
        linha.appendChild(el('div', 'wa-copiar-cfg-nome', opcao[1]));
        linha.appendChild(el('div', 'wa-copiar-cfg-exemplo', opcao[2]));
        cfgCorpo.appendChild(linha);
      });
    const cfgRodape = el('div', 'wa-copiar-rodape');
    cfgRodape.appendChild(el('div', 'wa-copiar-status', ''));
    const cfgBtnFechar = el('button', 'wa-copiar-fechar-btn', 'Fechar');
    cfgBtnFechar.type = 'button';
    cfgBtnFechar.addEventListener('click', fecharConfig);
    cfgRodape.appendChild(cfgBtnFechar);
    cfg.appendChild(cfgTopo);
    cfg.appendChild(cfgCorpo);
    cfg.appendChild(cfgRodape);
    cfgFundo.appendChild(cfg);
    document.body.appendChild(cfgFundo);

    // Esc fecha só o modal de cima. Sem fechar clicando fora.
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      if (calendarioAberto()) {
        e.stopPropagation();
        fecharCalendario();
      } else if (cfgFundo.style.display === 'flex') {
        e.stopPropagation();
        fecharConfig();
      } else if (histFundo.style.display === 'flex') {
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

  function abrirConfig() {
    cfgFundo.classList.toggle('wa-copiar-escuro', temaEscuro());
    const atual = estiloMarcacao();
    cfgFundo.querySelectorAll('input[name="' + ID + '-estilo"]')
      .forEach(function (radio) {
        radio.checked = radio.value === atual;
      });
    cfgFundo.style.display = 'flex';
  }
  function fecharConfig() { cfgFundo.style.display = 'none'; }

  function abrirModal() {
    montarModal();
    mensagens = lerMensagensCarregadas();
    ancora = null;
    intervaloFechado = false;
    fundo.classList.toggle('wa-copiar-escuro', temaEscuro());
    document.getElementById(ID + '-sub').textContent = nomeDaConversa();
    document.getElementById(ID + '-status').textContent = '';
    restaurarBotaoCopiar();
    // Filtro de período já nasce com a primeira e a última mensagem
    // carregadas; ele só ajusta o que quer cortar.
    const comData = mensagens.filter(function (m) {
      return m.dataHora != null;
    });
    fecharCalendario();
    definirCampoPeriodo(ID + '-de',
      comData.length ? comData[0].dataHora : null);
    definirCampoPeriodo(ID + '-ate',
      comData.length ? comData[comData.length - 1].dataHora : null);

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
    fecharConfig();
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
      caixas.forEach(function (c, j) {
        c.checked = j >= de && j <= ate &&
          c.closest('.wa-copiar-item').style.display !== 'none';
      });
      intervaloFechado = true;
    }
    // Intervalo fechado: o clique vale só pra aquela mensagem
    // (o checkbox já alternou sozinho).
    atualizarSelecao();
  }

  function paraCampoData(ts) {
    const d = new Date(ts);
    const p2 = function (n) { return String(n).padStart(2, '0'); };
    return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' +
      p2(d.getDate()) + 'T' + p2(d.getHours()) + ':' + p2(d.getMinutes());
  }

  function formatarDataHora(ts) {
    const d = new Date(ts);
    const p2 = function (n) { return String(n).padStart(2, '0'); };
    return p2(d.getDate()) + '/' + p2(d.getMonth() + 1) + '/' +
      d.getFullYear() + ' ' + p2(d.getHours()) + ':' +
      p2(d.getMinutes());
  }

  // O valor de verdade fica no dataset (ISO local); o campo mostra
  // dd/mm/aaaa hh:mm e abre o calendário próprio ao clicar.
  function definirCampoPeriodo(id, ts) {
    const campo = document.getElementById(id);
    if (!campo) return;
    campo.dataset.valor = ts == null ? '' : paraCampoData(ts);
    campo.value = ts == null ? '' : formatarDataHora(ts);
  }

  // Calendário próprio do filtro: painel destacado por cima do
  // modal, com o resto ofuscado, pra não confundir com os dados
  // atrás (o calendário do navegador abria colado nos dados).
  let calEstado = null;

  function montarCalendario() {
    const painel = el('div', 'wa-copiar-cal');
    painel.id = ID + '-cal';
    const mes = el('div', 'wa-copiar-cal-mes');
    const anterior = el('button', 'wa-copiar-cal-nav', '‹');
    anterior.type = 'button';
    anterior.title = 'Mês anterior';
    anterior.addEventListener('click', function () {
      calEstado.mes--;
      desenharCalendario();
    });
    const nomeMes = el('span');
    nomeMes.id = ID + '-cal-mes';
    const proximo = el('button', 'wa-copiar-cal-nav', '›');
    proximo.type = 'button';
    proximo.title = 'Próximo mês';
    proximo.addEventListener('click', function () {
      calEstado.mes++;
      desenharCalendario();
    });
    mes.appendChild(anterior);
    mes.appendChild(nomeMes);
    mes.appendChild(proximo);
    painel.appendChild(mes);
    const grade = el('div', 'wa-copiar-cal-grade');
    grade.id = ID + '-cal-grade';
    painel.appendChild(grade);
    const hora = el('div', 'wa-copiar-cal-hora');
    hora.appendChild(el('span', '', 'Hora'));
    const entradaHora = document.createElement('input');
    entradaHora.type = 'number';
    entradaHora.id = ID + '-cal-hora';
    entradaHora.min = '0';
    entradaHora.max = '23';
    const entradaMinuto = document.createElement('input');
    entradaMinuto.type = 'number';
    entradaMinuto.id = ID + '-cal-minuto';
    entradaMinuto.min = '0';
    entradaMinuto.max = '59';
    hora.appendChild(entradaHora);
    hora.appendChild(el('span', '', ':'));
    hora.appendChild(entradaMinuto);
    painel.appendChild(hora);
    const botoes = el('div', 'wa-copiar-cal-botoes');
    const btnAgora = el('button', 'wa-copiar-btn', 'Agora');
    btnAgora.type = 'button';
    btnAgora.addEventListener('click', function () {
      const agora = new Date();
      calEstado.ano = agora.getFullYear();
      calEstado.mes = agora.getMonth();
      calEstado.dia = agora.getDate();
      document.getElementById(ID + '-cal-hora').value =
        String(agora.getHours()).padStart(2, '0');
      document.getElementById(ID + '-cal-minuto').value =
        String(agora.getMinutes()).padStart(2, '0');
      desenharCalendario();
    });
    const btnCancelarCal = el('button', 'wa-copiar-btn', 'Cancelar');
    btnCancelarCal.type = 'button';
    btnCancelarCal.addEventListener('click', fecharCalendario);
    const btnAplicar = el('button', 'wa-copiar-btn', 'Aplicar');
    btnAplicar.type = 'button';
    btnAplicar.addEventListener('click', aplicarCalendario);
    botoes.appendChild(btnCancelarCal);
    botoes.appendChild(btnAgora);
    botoes.appendChild(btnAplicar);
    painel.appendChild(botoes);
    return painel;
  }

  function calendarioAberto() {
    const painel = document.getElementById(ID + '-cal');
    return !!painel && painel.style.display === 'flex';
  }

  function abrirCalendario(id) {
    const campo = document.getElementById(id);
    const base = campo.dataset.valor
      ? new Date(campo.dataset.valor) : new Date();
    calEstado = {
      id: id,
      ano: base.getFullYear(),
      mes: base.getMonth(),
      dia: base.getDate(),
    };
    document.getElementById(ID + '-cal-hora').value =
      String(base.getHours()).padStart(2, '0');
    document.getElementById(ID + '-cal-minuto').value =
      String(base.getMinutes()).padStart(2, '0');
    document.getElementById(ID + '-cal-fundo').style.display = 'block';
    document.getElementById(ID + '-cal').style.display = 'flex';
    desenharCalendario();
  }

  function fecharCalendario() {
    const painel = document.getElementById(ID + '-cal');
    const fundoCal = document.getElementById(ID + '-cal-fundo');
    if (painel) painel.style.display = 'none';
    if (fundoCal) fundoCal.style.display = 'none';
    calEstado = null;
  }

  function desenharCalendario() {
    if (!calEstado) return;
    const primeiro = new Date(calEstado.ano, calEstado.mes, 1);
    calEstado.ano = primeiro.getFullYear();
    calEstado.mes = primeiro.getMonth();
    const meses = ['janeiro', 'fevereiro', 'março', 'abril', 'maio',
      'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro',
      'dezembro'];
    const nomeDoMes = meses[calEstado.mes];
    document.getElementById(ID + '-cal-mes').textContent =
      nomeDoMes.charAt(0).toUpperCase() + nomeDoMes.slice(1) +
      ' de ' + calEstado.ano;
    const grade = document.getElementById(ID + '-cal-grade');
    grade.innerHTML = '';
    ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'].forEach(function (letra) {
      grade.appendChild(el('div', 'wa-copiar-cal-semana', letra));
    });
    // Grade de 6 semanas começando no domingo anterior ao dia 1.
    const inicio = new Date(calEstado.ano, calEstado.mes,
      1 - primeiro.getDay());
    for (let i = 0; i < 42; i++) {
      const data = new Date(inicio.getFullYear(), inicio.getMonth(),
        inicio.getDate() + i);
      const dia = el('button', 'wa-copiar-cal-dia',
        String(data.getDate()));
      dia.type = 'button';
      dia.dataset.dia = String(data.getDate());
      if (data.getMonth() !== calEstado.mes) {
        dia.classList.add('fora');
      }
      if (data.getFullYear() === calEstado.ano &&
          data.getMonth() === calEstado.mes &&
          data.getDate() === calEstado.dia) {
        dia.classList.add('escolhido');
      }
      dia.addEventListener('click', function () {
        calEstado.ano = data.getFullYear();
        calEstado.mes = data.getMonth();
        calEstado.dia = data.getDate();
        desenharCalendario();
      });
      grade.appendChild(dia);
    }
  }

  function aplicarCalendario() {
    if (!calEstado) return;
    function limitar(id, maximo) {
      const valor = parseInt(document.getElementById(id).value, 10);
      if (isNaN(valor)) return 0;
      return Math.min(maximo, Math.max(0, valor));
    }
    const escolhido = new Date(calEstado.ano, calEstado.mes,
      calEstado.dia, limitar(ID + '-cal-hora', 23),
      limitar(ID + '-cal-minuto', 59));
    definirCampoPeriodo(calEstado.id, escolhido.getTime());
    fecharCalendario();
    // Já seleciona o período se os dois lados formam um intervalo
    // válido; senão espera ele ajustar o outro lado.
    const de = document.getElementById(ID + '-de').dataset.valor;
    const ate = document.getElementById(ID + '-ate').dataset.valor;
    if (de && ate && new Date(de) <= new Date(ate)) {
      selecionarPeriodo();
    }
  }

  // Filtra a lista pelo período De/Até (bordas incluídas): marca
  // as de dentro e esconde as de fora da tela. Período inválido,
  // vazio ou sem mensagem não mexe na seleção nem na lista.
  function selecionarPeriodo() {
    const status = document.getElementById(ID + '-status');
    const deValor = document.getElementById(ID + '-de').dataset.valor;
    const ateValor = document.getElementById(ID + '-ate').dataset.valor;
    const de = deValor ? new Date(deValor).getTime() : NaN;
    const ate = ateValor ? new Date(ateValor).getTime() : NaN;
    if (isNaN(de) || isNaN(ate)) {
      status.textContent = 'Preenche o De e o Até do período.';
      return;
    }
    if (de > ate) {
      status.textContent = 'O De está depois do Até.';
      return;
    }
    // O Até vale o minuto inteiro (22:03 inclui a mensagem das 22:03).
    const ateFim = ate + 59999;
    const dentro = mensagens.map(function (msg) {
      return msg.dataHora != null &&
        msg.dataHora >= de && msg.dataHora <= ateFim;
    });
    const primeira = dentro.indexOf(true);
    if (primeira < 0) {
      status.textContent = 'Nenhuma mensagem nesse período.';
      return;
    }
    caixas.forEach(function (c, i) {
      c.checked = !!dentro[i];
      c.closest('.wa-copiar-item').style.display =
        dentro[i] ? '' : 'none';
    });
    status.textContent = '';
    ancora = primeira;
    intervaloFechado = true;
    atualizarSelecao();
    const lista = document.getElementById(ID + '-lista');
    const item = caixas[primeira].closest('.wa-copiar-item');
    lista.scrollTop = Math.max(0, item.offsetTop - 8);
  }

  // Desfaz o filtro: todas as mensagens carregadas voltam pra
  // lista e os campos voltam pra primeira e última carregadas.
  // A seleção atual fica como está.
  function limparFiltro() {
    caixas.forEach(function (c) {
      c.closest('.wa-copiar-item').style.display = '';
    });
    const comData = mensagens.filter(function (m) {
      return m.dataHora != null;
    });
    definirCampoPeriodo(ID + '-de',
      comData.length ? comData[0].dataHora : null);
    definirCampoPeriodo(ID + '-ate',
      comData.length ? comData[comData.length - 1].dataHora : null);
    document.getElementById(ID + '-status').textContent = '';
  }

  // Liga/desliga: marca todas as visíveis; se já estão todas
  // marcadas, desmarca tudo.
  function alternarTodas() {
    const visiveis = caixas.filter(function (c) {
      return c.closest('.wa-copiar-item').style.display !== 'none';
    });
    const todasMarcadas = visiveis.length > 0 &&
      visiveis.every(function (c) { return c.checked; });
    if (todasMarcadas) {
      ancora = null;
      intervaloFechado = false;
      caixas.forEach(function (c) { c.checked = false; });
    } else {
      ancora = caixas.length ? 0 : null;
      intervaloFechado = true;
      caixas.forEach(function (c) {
        c.checked =
          c.closest('.wa-copiar-item').style.display !== 'none';
      });
    }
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
    const visiveis = caixas.filter(function (c) {
      return c.closest('.wa-copiar-item').style.display !== 'none';
    });
    document.getElementById(ID + '-todas').textContent =
      visiveis.length > 0 &&
        visiveis.every(function (c) { return c.checked; })
        ? 'Desmarcar todas' : 'Selecionar todas';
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
    const estilo = estiloMarcacao();
    // Uma cor por participante, na ordem em que aparece na cópia.
    const cores = {};
    let proximaCor = 0;
    const texto = escolhidas.map(function (msg) {
      const quem = msg.nome || msg.cabecalho;
      if (!(quem in cores)) {
        cores[quem] = BOLINHAS[proximaCor % BOLINHAS.length];
        proximaCor++;
      }
      return linhaParaCopiar(msg, estilo, cores[quem]);
    }).join('\n');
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
          // Modo original: copiou, fecha o modal.
          timerBotao = setTimeout(fecharModal, 650);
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
  // BOTÃO NA CONVERSA — copiar no topo
  // ------------------------------------------------------------------
  // Aparece só com conversa aberta. O WhatsApp redesenha a conversa
  // ao trocar de chat, então um observador recoloca o botão quando
  // ele some — conferindo na hora, sem espera e sem ficar checando
  // de segundo em segundo: se já está no lugar, ele nem procura.
  // ==================================================================
  function garantirBotaoCopiar() {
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

  let recolocacaoAgendada = false;
  const observador = new MutationObserver(function () {
    const btn = document.getElementById(ID + '-btn');
    if (btn && btn.isConnected) return;
    if (!document.querySelector('#main header')) return;
    if (recolocacaoAgendada) return;
    recolocacaoAgendada = true;
    setTimeout(function () {
      recolocacaoAgendada = false;
      garantirBotaoCopiar();
    }, 0);
  });
  observador.observe(document.body, { childList: true, subtree: true });
  montarEstilo();
  garantirBotaoCopiar();
})();
