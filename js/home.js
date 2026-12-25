/* ============================================================
   Central de Projetos - script da página HOME
   ------------------------------------------------------------
   Só comportamento de interface: relógio, contagem e busca
   de projetos, histórico de versões. Nenhum acesso a dados/API.
   ============================================================ */

// ---- Configuração de tema para o Tailwind CDN ----
// (vinha do js/main.js local; o main.js do GitHub é backend e não serve aqui)
if (typeof tailwind !== 'undefined') {
  tailwind.config = {
    darkMode: 'class',
    theme: {
      extend: {
        colors: {
          dark: {
            bg: '#0b0f17',
            card: '#151c28',
            border: '#1f293d',
            accent: '#6366f1'
          }
        }
      }
    }
  };
}

(function () {
  'use strict';

  // ---- Relógio local (24h, fuso America/Sao_Paulo) ----
  var elRelogio = document.getElementById('relogioLocal');
  if (elRelogio) {
    var formato = new Intl.DateTimeFormat('pt-BR', {
      timeZone: 'America/Sao_Paulo',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false
    });
    var tick = function () {
      elRelogio.textContent = formato.format(new Date());
    };
    tick();
    setInterval(tick, 1000);
  }

  // ---- Contagem de módulos no subtítulo (data-modulos) ----
  var cards = document.querySelectorAll('[data-projeto]');
  var elContagem = document.querySelector('[data-contagem-projetos]');
  if (elContagem && cards.length) {
    elContagem.textContent = cards.length + ' módulos ativos';
  }

  // ---- Filtro/atalho: digitar para achar um projeto ----
  var campoBusca = document.getElementById('buscaProjeto');
  if (campoBusca && cards.length) {
    campoBusca.addEventListener('input', function () {
      var termo = campoBusca.value
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim();

      Array.prototype.forEach.call(cards, function (card) {
        var alvo = [
          card.getAttribute('data-projeto') || '',
          card.textContent || ''
        ].join(' ').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        var visivel = termo === '' || alvo.indexOf(termo) !== -1;
        // Esconde o próprio card: todos os cards são irmãos dentro do mesmo grid.
        card.classList.toggle('busca-oculto', !visivel);
      });
    });
  }

  // ---- Histórico de versões (modal aberto pelo rótulo da versão) ----
  // O histórico começa na v2.0.0: ajustes anteriores não foram registrados.
  var HISTORICO_VERSOES = [
    {
      versao: 'v2.1.0',
      data: '25/12/2026',
      itens: [
        'Rodapé removido da página.'
      ]
    },
    {
      versao: 'v2.0.0',
      data: '13/12/2026',
      itens: [
        'Controle de versão iniciado: o histórico de ajustes passa a ser registrado a partir desta versão.',
        'Rótulo da versão no cabeçalho, com largura fixa e tooltip da última atualização.',
        'Clicar no rótulo abre o histórico de versões em modal de tamanho fixo, com a lista rolando por dentro e scrollbar praticamente invisível.',
        'O modal fecha pelo botão de fechar ou pela tecla Esc.',
        'Card do Assistidos atualizado de Beta para Ativo, igual aos outros projetos.'
      ]
    }
  ];

  var rotuloVersao = document.getElementById('rotuloVersao');
  var modalHistorico = document.getElementById('modalHistorico');
  var listaHistorico = document.getElementById('listaHistorico');
  var fecharHistorico = document.getElementById('fecharHistorico');

  if (rotuloVersao && modalHistorico && listaHistorico && fecharHistorico) {
    HISTORICO_VERSOES.forEach(function (release) {
      var bloco = document.createElement('div');

      var cabecalho = document.createElement('div');
      cabecalho.className = 'flex items-center gap-2';

      var versao = document.createElement('span');
      versao.className = 'text-xs font-mono-code bg-indigo-500/10 text-indigo-300 px-2 py-0.5 rounded border border-indigo-500/25';
      versao.textContent = release.versao;

      var data = document.createElement('span');
      data.className = 'text-[11px] text-slate-500 font-mono-code';
      data.textContent = release.data;

      cabecalho.appendChild(versao);
      cabecalho.appendChild(data);
      bloco.appendChild(cabecalho);

      var lista = document.createElement('ul');
      lista.className = 'mt-2 space-y-1.5 text-sm text-slate-300 leading-relaxed list-disc pl-5';
      release.itens.forEach(function (item) {
        var li = document.createElement('li');
        li.textContent = item;
        lista.appendChild(li);
      });
      bloco.appendChild(lista);
      listaHistorico.appendChild(bloco);
    });

    var abrirHistorico = function () {
      modalHistorico.classList.remove('hidden');
      modalHistorico.classList.add('flex');
      fecharHistorico.focus();
    };
    var fecharModalHistorico = function () {
      modalHistorico.classList.add('hidden');
      modalHistorico.classList.remove('flex');
      rotuloVersao.focus();
    };

    rotuloVersao.addEventListener('click', abrirHistorico);
    fecharHistorico.addEventListener('click', fecharModalHistorico);
    document.addEventListener('keydown', function (evento) {
      if (evento.key === 'Escape' && !modalHistorico.classList.contains('hidden')) {
        fecharModalHistorico();
      }
    });
    // Sem fechar ao clicar fora: fecha só pelo botão ou Esc (padrão dos projetos).
  }
})();
