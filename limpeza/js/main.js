const API_URL = "/api/limpeza";

// ---- versão do app (atualizada a cada release) ----
const VERSAO = '2.12.0';
const VERSAO_DATA = '2026-12-29T12:55:00-03:00';

// Histórico de versões em topicos, igual ao CHANGELOG do projeto.
// A versão mais nova fica no topo; a lista rola dentro do modal.
const HISTORICO_VERSOES = [
    { versao: '2.12.0', data: '29/12/2026 12:55', topicos: [
        'Layout novo: os cards (tempo em turno, ciclo de folga, pendentes e concluídas) saíram de cima e foram para um painel lateral na direita. A lista de missões ganhou a altura inteira da tela e coisa nova entra no painel sem empurrar a lista.',
        'Bater o ponto ficou bem mais rápido: o servidor lê a planilha de uma vez só, sem leituras repetidas nem formatação de abas que não mudaram, e já devolve as missões na resposta — a tela não precisa recarregar tudo depois.',
        'Os cards de pendentes e concluídas não repetem mais a porcentagem no texto; fica só a em destaque na direita.'
    ] },
    { versao: '2.11.0', data: '23/12/2026', topicos: [
        'Login igual ao do Assistidos: mesmo usuário e mesma senha, conferidos no servidor. Antes a Limpeza esperava outra senha (a chave da API), então a senha do Assistidos dava "senha incorreta" aqui.',
        'Mesma tela de login: olhinho para ver a senha, erro com tremidinha no card e sessão que vale o dia todo — recarregar a página não pede login de novo, só no dia seguinte.'
    ] },
    { versao: '2.10.0', data: '22/12/2026', topicos: [
        'Animação no botão salvar, no padrão de todos os projetos: ao salvar, o botão desabilita, mostra o ícone de reload girando e o texto "Salvando..." até terminar. Vale para cadastrar missão e conquista, salvar alterações, frequências, ordem, ciclo de folga, ajuste de tempo e repetir selecionadas.',
        'O modal agora espera o salvamento terminar antes de fechar, para a animação ser vista e o aviso refletir o resultado na planilha.'
    ] },
    { versao: '2.9.0', data: '13/12/2026', topicos: [
        'No Repetir Missão dá para selecionar mais de uma missão de uma vez: clica para marcar/desmarcar, a busca não perde a seleção, e o botão Repetir selecionadas repete todas.',
        'As repetidas são salvas uma por vez, aguardando cada salvamento, para os IDs saírem sequenciais sem colidir.'
    ] },
    { versao: '2.8.0', data: '13/12/2026', topicos: [
        'Ao iniciar uma missão, a lista rola de volta para o topo: a missão em andamento fica em primeiro e você vê ela iniciando, mesmo se estava lá no fim da lista.'
    ] },
    { versao: '2.7.0', data: '11/12/2026', topicos: [
        'O rótulo de versão no cabeçalho virou clicável: clicar nele abre este histórico de versões (changelog), no mesmo padrao dos outros projetos.',
        'Modal de histórico com tamanho fixo, lista rolando por dentro e scrollbar fina quase invisível.',
        'Passar o mouse no rótulo mostra a data e a hora da última atualização.'
    ] },
    { versao: '2.6.0', data: '', topicos: [
        'Versão que já estava no ar antes deste histórico começar a ser registrado.'
    ] }
];

function mostrarVersao() {
    const el = document.getElementById('versaoApp');
    if (!el) return;
    el.textContent = 'v' + VERSAO;
    const d = new Date(VERSAO_DATA);
    const data = String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear();
    const hora = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
    el.title = 'Última atualização: ' + data + ' às ' + hora + ' - clique para ver o histórico de versões';
}

function abrirModalVersao() {
    const modal = document.getElementById('modalVersao');
    const lista = document.getElementById('listaVersoes');
    if (!modal || !lista) return;
    lista.innerHTML = HISTORICO_VERSOES.map(r =>
        '<div class="release">' +
            '<div class="release-cab"><b>v' + escHtml(r.versao) + '</b>' +
            (r.data ? '<span class="release-data">' + escHtml(r.data) + '</span>' : '') + '</div>' +
            '<ul>' + r.topicos.map(t => '<li>' + escHtml(t) + '</li>').join('') + '</ul>' +
        '</div>'
    ).join('');
    lista.scrollTop = 0;
    modal.classList.remove('hidden');
}

function fecharModalVersao() {
    const modal = document.getElementById('modalVersao');
    if (modal) modal.classList.add('hidden');
}


// Animacao do botao salvar (padrao de todos os projetos): desabilita,
// icone de reload girando + "Salvando..." ate terminar. A largura fica
// travada na original para o botao nao crescer/encolher ("flicar").
const ICONE_SALVANDO = '<svg class="spin-reload-svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/><path d="M16 16h5v5"/></svg><span>Salvando...</span>';

function botaoSalvando(btn, sim) {
    if (!btn) return;
    if (sim) {
        if (btn.dataset.rotuloOriginal === undefined) {
            btn.dataset.rotuloOriginal = btn.innerHTML;
            if (btn.offsetWidth) btn.style.minWidth = btn.offsetWidth + 'px';
            if (btn.offsetHeight) btn.style.minHeight = btn.offsetHeight + 'px';
        }
        btn.disabled = true;
        btn.innerHTML = ICONE_SALVANDO;
        btn.classList.add('btn-salvando');
    } else {
        btn.disabled = false;
        if (btn.dataset.rotuloOriginal !== undefined) {
            btn.innerHTML = btn.dataset.rotuloOriginal;
            delete btn.dataset.rotuloOriginal;
        }
        btn.style.minWidth = '';
        btn.style.minHeight = '';
        btn.classList.remove('btn-salvando');
    }
}

let estadoPonto = {
    trabalhando: false,
    inicioTurnoMs: null,
    segundosTurnoAtual: 0,
    totalSegundosTrabalhados: 0,
    ultimoTempoTrabalhadoFormatado: "00:00:00"
};

let missoes = [];
// Catalogo da aba "Missoes" (todas as missoes cadastradas, sem filtro de data).
// E o que alimenta o modal de Frequencias: a aba Progresso Diario so tem as
// missoes dos dias que ja foram lancados.
let catalogoMissoes = [];
let turnosRegistrados = [];
let contadorConcluidas = 0;
let visaoAtual = 'fila'; 
let cicloFolgaAtual = null;

function obterDataHojeStr() {
    const d = new Date();
    return String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear();
}

function encontrarMissaoHoje(id) {
    const hojeStr = obterDataHojeStr();
    let m = missoes.find(x => String(x.id) === String(id) && String(x.data || hojeStr) === hojeStr);
    if (!m) {
        m = missoes.find(x => String(x.id) === String(id));
    }
    return m;
}

function mostrarLoader(status, tempoMs = null) {
    const loader = document.getElementById('globalLoader');
    if (!loader) return;

    if (status) {
        loader.classList.remove('hidden');
        loader.classList.add('flex');
        const txtMs = document.getElementById('loaderMsText');
        if (txtMs && tempoMs !== null) {
            const segs = (tempoMs / 1000).toFixed(1);
            txtMs.innerText = `${segs} s`;
        }
    } else {
        if (tempoMs !== null) {
            const txtMs = document.getElementById('loaderMsText');
            if (txtMs) {
                const segs = (tempoMs / 1000).toFixed(1);
                txtMs.innerText = `${segs} s`;
            }
            setTimeout(() => {
                loader.classList.add('hidden');
                loader.classList.remove('flex');
            }, 800);
        } else {
            loader.classList.add('hidden');
            loader.classList.remove('flex');
        }
    }
}

function mostrarNotificacao(titulo, mensagem, tipo = 'info', duracaoMs = 3000) {
    const container = document.getElementById('toastContainer');
    if (!container) return;

    const toastId = 'toast-' + Date.now();
    let corBorda = 'border-purple-500/50';
    let corIcone = 'text-purple-400';
    let iconeFa = 'fa-circle-info';
    let corBarra = 'bg-purple-500';

    if (tipo === 'sucesso') {
        corBorda = 'border-emerald-500/50';
        corIcone = 'text-emerald-400';
        iconeFa = 'fa-circle-check';
        corBarra = 'bg-emerald-500';
    } else if (tipo === 'atencao' || tipo === 'aviso') {
        corBorda = 'border-amber-500/50';
        corIcone = 'text-amber-400';
        iconeFa = 'fa-triangle-exclamation';
        corBarra = 'bg-amber-500';
    } else if (tipo === 'vitoria') {
        corBorda = 'border-amber-400/70';
        corIcone = 'text-amber-300';
        iconeFa = 'fa-trophy';
        corBarra = 'bg-amber-400';
    } else if (tipo === 'sincronizando') {
        corBorda = 'border-indigo-500/60';
        corIcone = 'text-indigo-400 animate-spin';
        iconeFa = 'fa-rotate';
        corBarra = 'bg-indigo-500';
    }

    const toastEl = document.createElement('div');
    toastEl.id = toastId;
    toastEl.className = `toast-gta pointer-events-auto bg-[#17112d]/95 backdrop-blur-md border ${corBorda} rounded-xl p-3.5 shadow-2xl w-80 flex flex-col space-y-2 relative overflow-hidden`;
    
    toastEl.innerHTML = `
        <div class="flex items-start space-x-3">
            <div class="${corIcone} text-base mt-0.5"><i class="fa-solid ${iconeFa}"></i></div>
            <div class="flex-grow">
                <div class="flex justify-between items-center">
                    <h5 class="text-xs font-bold text-white">${titulo}</h5>
                </div>
                <p class="text-[11px] text-purple-200/80 leading-snug mt-0.5">${mensagem}</p>
            </div>
        </div>
        <div class="w-full bg-[#090614] h-1 rounded-full overflow-hidden mt-1">
            <div id="bar-${toastId}" class="${corBarra} h-full w-full transition-all ease-linear" style="transition-duration: ${duracaoMs}ms;"></div>
        </div>
    `;

    container.appendChild(toastEl);
    setTimeout(() => {
        const bar = document.getElementById(`bar-${toastId}`);
        if (bar) bar.style.width = '0%';
    }, 50);

    setTimeout(() => {
        toastEl.classList.add('hiding');
        setTimeout(() => toastEl.remove(), 300);
    }, duracaoMs);

    return toastId;
}

function iniciarRelogio() {
    function atualizar() {
        const agora = new Date();
        const dia = String(agora.getDate()).padStart(2, '0');
        const mes = String(agora.getMonth() + 1).padStart(2, '0');
        const ano = agora.getFullYear();

        const horas = String(agora.getHours()).padStart(2, '0');
        const minutos = String(agora.getMinutes()).padStart(2, '0');
        const segundos = String(agora.getSeconds()).padStart(2, '0');
        
        const elClock = document.getElementById('clockRealtime');
        const elDate = document.getElementById('dateRealtime');

        if (elClock) elClock.innerText = `${horas}:${minutos}:${segundos}`;
        if (elDate) elDate.innerText = `${dia}/${mes}/${ano}`;

        processarCicloSegundo();
    }

    atualizar();
    setInterval(atualizar, 1000);
}

function processarCicloSegundo() {
    if (estadoPonto.trabalhando && estadoPonto.inicioTurnoMs) {
        const diffMs = Date.now() - estadoPonto.inicioTurnoMs;
        estadoPonto.segundosTurnoAtual = Math.floor(diffMs / 1000);
    }

    const agora = Date.now();

    missoes.forEach(m => {
        if (m.estadoMissao === 'EmAndamento' && m.tempoInicioMs) {
            const elTimer = document.getElementById(`timer-missao-${m.id}`);
            const elAvisoAtraso = document.getElementById(`aviso-atraso-${m.id}`);
            
            const diffSec = Math.floor((agora - m.tempoInicioMs) / 1000);
            if (elTimer) {
                const h = String(Math.floor(diffSec / 3600)).padStart(2, '0');
                const min = String(Math.floor((diffSec % 3600) / 60)).padStart(2, '0');
                const s = String(diffSec % 60).padStart(2, '0');
                elTimer.innerText = `${h}:${min}:${s}`;
            }

            const tempoEstimadoSegundos = m.tempoEstimado * 60;
            if (elAvisoAtraso) {
                if (diffSec > tempoEstimadoSegundos) elAvisoAtraso.classList.remove('hidden');
                else elAvisoAtraso.classList.add('hidden');
            }
        }
    });

    atualizarDisplaysPonto();
    atualizarOcioso();
}

document.addEventListener('DOMContentLoaded', async () => {
    mostrarVersao();
    limparChaveAntiga();

    preencherSelectsComodo();

    carregarDadosLocalStorage();
    renderizarVisaoAtual();
    iniciarRelogio();
    carregarUltimasPreferenciasSelects();

    // Login diario, igual ao Assistidos: sessao salva de hoje entra
    // direto; sem sessao (ou de ontem), pede usuario e senha.
    if (obterChaveAPI()) {
        carregarDadosDoServidor(true);
    } else {
        abrirModalChave();
    }
});

// =====================================================================
// PAINEL DE LINHAS DA PLANILHA
// Permite ver as linhas reais de cada aba e excluir as que nao servem,
// sem precisar abrir a planilha.
// =====================================================================
let painelLinhas = {
    abas: [],
    abaAtual: null,
    selecionadas: new Set(),   // guarda "aba|linha"
    carregando: false
};

async function abrirModalGerenciarLinhas() {
    const modal = document.getElementById('modalGerenciarLinhas');
    if (!modal) return;
    modal.classList.remove('hidden');
    painelLinhas.selecionadas.clear();
    await carregarLinhasPainel();
}

function fecharModalGerenciarLinhas() {
    const modal = document.getElementById('modalGerenciarLinhas');
    if (modal) modal.classList.add('hidden');
}

async function carregarLinhasPainel() {
    const container = document.getElementById('tabelaLinhasContainer');
    if (container) container.innerHTML = '<p class="text-xs text-purple-300/50 p-6 text-center">Carregando linhas da planilha...</p>';

    painelLinhas.carregando = true;
    try {
        const resp = await chamarAPI(API_URL + '?painel=linhas', { method: 'GET', redirect: 'follow' });
        const json = await resp.json();

        if (!json || json.status !== 'success') {
            throw new Error((json && json.message) || 'Falha ao carregar');
        }

        painelLinhas.abas = json.abas || [];
        if (!painelLinhas.abaAtual || !painelLinhas.abas.some(a => a.aba === painelLinhas.abaAtual)) {
            painelLinhas.abaAtual = painelLinhas.abas.length > 0 ? painelLinhas.abas[0].aba : null;
        }

        renderizarAbasPainel();
        renderizarTabelaLinhas();
    } catch (err) {
        console.error('Erro ao carregar painel de linhas:', err);
        const msgErro = String(err && err.message || '') === 'NAO_AUTORIZADO'
            ? 'Sessão expirada. Entre novamente para continuar.'
            : 'Não foi possível carregar. Tente novamente.';
        if (container) container.innerHTML = '<p class="text-xs text-red-400 p-6 text-center">' + msgErro + '</p>';
    } finally {
        painelLinhas.carregando = false;
    }
}

function renderizarAbasPainel() {
    const box = document.getElementById('abasPainelLinhas');
    if (!box) return;

    box.innerHTML = painelLinhas.abas.map(a => {
        const ativa = a.aba === painelLinhas.abaAtual;
        const classes = ativa
            ? 'bg-purple-600 text-white border-purple-500'
            : 'bg-[#090614] text-purple-300 border-purple-900/60 hover:border-purple-500';
        return `<button onclick="trocarAbaPainel('${a.aba.replace(/'/g, "\\'")}')" class="px-3 py-1.5 rounded-xl text-xs font-mono-code border transition ${classes}">
            ${a.rotulo} <span class="opacity-60">(${a.linhas.length})</span>
        </button>`;
    }).join('');
}

function trocarAbaPainel(nomeAba) {
    painelLinhas.abaAtual = nomeAba;
    const busca = document.getElementById('buscaLinhas');
    if (busca) busca.value = '';
    renderizarAbasPainel();
    renderizarTabelaLinhas();
}

function obterAbaAtual() {
    return painelLinhas.abas.find(a => a.aba === painelLinhas.abaAtual) || null;
}

function renderizarTabelaLinhas() {
    const container = document.getElementById('tabelaLinhasContainer');
    if (!container) return;

    const aba = obterAbaAtual();
    if (!aba) {
        container.innerHTML = '<p class="text-xs text-purple-300/50 p-6 text-center">Nenhuma aba carregada.</p>';
        return;
    }

    const termo = String((document.getElementById('buscaLinhas') || {}).value || '').trim().toLowerCase();
    const linhas = aba.linhas.filter(l =>
        termo === '' || l.celulas.some(v => String(v).toLowerCase().includes(termo))
    );

    if (linhas.length === 0) {
        container.innerHTML = '<p class="text-xs text-purple-300/50 p-6 text-center">Nenhuma linha encontrada.</p>';
        atualizarContadorSelecionadas();
        return;
    }

    const cabecalho = `
        <tr class="bg-[#090614] sticky top-0 z-10">
            <th class="p-2 text-left text-[10px] font-mono-code text-purple-400 border-b border-purple-900/60 w-10">
                <input type="checkbox" onclick="marcarVisiveis(this.checked)" class="accent-purple-500 cursor-pointer">
            </th>
            <th class="p-2 text-left text-[10px] font-mono-code text-purple-400 border-b border-purple-900/60 whitespace-nowrap">Linha</th>
            ${aba.colunas.map(col => `<th class="p-2 text-left text-[10px] font-mono-code text-purple-400 border-b border-purple-900/60 whitespace-nowrap">${col}</th>`).join('')}
        </tr>`;

    const corpo = linhas.map(l => {
        const chave = aba.aba + '|' + l.numeroLinha;
        const marcada = painelLinhas.selecionadas.has(chave);
        return `
            <tr class="hover:bg-purple-900/20 transition ${marcada ? 'bg-red-950/30' : ''}">
                <td class="p-2 border-b border-purple-900/30">
                    <input type="checkbox" ${marcada ? 'checked' : ''} onchange="alternarSelecaoLinha('${chave.replace(/'/g, "\\'")}', this.checked)" class="accent-red-500 cursor-pointer">
                </td>
                <td class="p-2 border-b border-purple-900/30 text-[11px] font-mono-code text-purple-400">${l.numeroLinha}</td>
                ${l.celulas.map(v => `<td class="p-2 border-b border-purple-900/30 text-[11px] text-purple-100/90 max-w-[220px] truncate" title="${String(v).replace(/"/g, '&quot;')}">${v === '' ? '<span class="text-purple-500/30">—</span>' : String(v)}</td>`).join('')}
            </tr>`;
    }).join('');

    container.innerHTML = `<table class="w-full border-collapse">${cabecalho}${corpo}</table>`;
    atualizarContadorSelecionadas();
}

function filtrarLinhasPainel() {
    renderizarTabelaLinhas();
}

function alternarSelecaoLinha(chave, marcada) {
    if (marcada) painelLinhas.selecionadas.add(chave);
    else painelLinhas.selecionadas.delete(chave);
    renderizarTabelaLinhas();
}

function marcarVisiveis(marcar) {
    const aba = obterAbaAtual();
    if (!aba) return;

    const termo = String((document.getElementById('buscaLinhas') || {}).value || '').trim().toLowerCase();
    aba.linhas
        .filter(l => termo === '' || l.celulas.some(v => String(v).toLowerCase().includes(termo)))
        .forEach(l => {
            const chave = aba.aba + '|' + l.numeroLinha;
            if (marcar) painelLinhas.selecionadas.add(chave);
            else painelLinhas.selecionadas.delete(chave);
        });

    renderizarTabelaLinhas();
}

function alternarTodasLinhas() {
    const aba = obterAbaAtual();
    if (!aba) return;
    const todasMarcadas = aba.linhas.every(l => painelLinhas.selecionadas.has(aba.aba + '|' + l.numeroLinha));
    marcarVisiveis(!todasMarcadas);
}

function atualizarContadorSelecionadas() {
    const total = painelLinhas.selecionadas.size;
    const contador = document.getElementById('contadorSelecionadas');
    const botao = document.getElementById('btnExcluirLinhas');
    const btnTodas = document.getElementById('btnMarcarTodas');

    if (contador) contador.textContent = total + ' selecionada(s)';
    if (botao) botao.disabled = total === 0;

    const aba = obterAbaAtual();
    if (btnTodas && aba) {
        const todas = aba.linhas.length > 0 && aba.linhas.every(l => painelLinhas.selecionadas.has(aba.aba + '|' + l.numeroLinha));
        btnTodas.textContent = todas ? 'Desmarcar todas' : 'Marcar todas';
    }
}

// Aplica a formatacao (autofit +10%, CLIP, bordas, filtro) em TODAS as abas.
// Nao envia nem apaga dado: so formato. Serve para testar a largura das colunas.
async function formatarPlanilhaToda() {
    const botao = document.getElementById('btnFormatarPlanilha');
    const rotulo = botao ? botao.querySelector('span') : null;
    const textoOriginal = rotulo ? rotulo.textContent : '';

    if (botao) {
        botao.disabled = true;
        if (rotulo) rotulo.textContent = 'Formatando...';
    }

    try {
        const resp = await chamarAPI(API_URL, {
            method: 'POST',
            body: JSON.stringify({ acao: 'formatarPlanilha' })
        });
        const json = await resp.json();

        if (json && json.status === 'success') {
            const qtd = (json.formatadas || []).length;
            const falhas = json.falhas || [];
            if (falhas.length === 0) {
                mostrarNotificacao("Sucesso", `Formatação aplicada em ${qtd} aba(s).`, "sucesso", 3000);
            } else {
                mostrarNotificacao("Atenção", `${qtd} aba(s) formatada(s); falhou em: ${falhas.map(f => f.aba).join(', ')}`, "aviso", 5000);
            }
        } else {
            mostrarNotificacao("Erro", (json && json.message) || "Não foi possível formatar.", "erro", 3500);
        }
    } catch (err) {
        console.error('Erro ao formatar planilha:', err);
        mostrarNotificacao("Erro", "Falha de conexão ao formatar.", "erro", 3500);
    } finally {
        if (botao) {
            botao.disabled = false;
            if (rotulo) rotulo.textContent = textoOriginal;
        }
    }
}

async function excluirLinhasSelecionadas() {
    const total = painelLinhas.selecionadas.size;
    if (total === 0) return;

    const resumo = {};
    painelLinhas.selecionadas.forEach(chave => {
        const [aba, linha] = chave.split('|');
        resumo[aba] = (resumo[aba] || 0) + 1;
    });

    const detalhe = Object.keys(resumo).map(a => `• ${a}: ${resumo[a]} linha(s)`).join('\n');

    if (!confirm(`Excluir ${total} linha(s) da planilha?\n\n${detalhe}\n\nEsta ação não pode ser desfeita.`)) return;

    const itens = Array.from(painelLinhas.selecionadas).map(chave => {
        const partes = chave.split('|');
        return { aba: partes[0], linha: parseInt(partes[1], 10) };
    });

    try {
        const resp = await chamarAPI(API_URL, {
            method: 'POST',
            body: JSON.stringify({ acao: 'excluirLinhas', itens: itens })
        });
        const json = await resp.json();

        if (json && json.status === 'success') {
            painelLinhas.selecionadas.clear();
            mostrarNotificacao("Sucesso", `${total} linha(s) excluída(s).`, "sucesso", 2500);
            await carregarLinhasPainel();
            await carregarDadosDoServidor(false);
        } else {
            mostrarNotificacao("Erro", (json && json.message) || "Não foi possível excluir.", "erro", 3000);
        }
    } catch (err) {
        console.error('Erro ao excluir linhas:', err);
        mostrarNotificacao("Erro", "Falha de conexão ao excluir.", "erro", 3000);
    }
}

// =====================================================================
// COMODOS
// Lista unica. Para adicionar um comodo novo, basta incluir aqui:
// os quatro selects do HTML sao preenchidos a partir desta lista.
// =====================================================================
const COMODOS = ['Quarto', 'Banheiro', 'Cozinha', 'Sala', 'Lavanderia', 'Quintal', 'Corredor'];

function preencherSelectsComodo() {
    COMODOS.forEach((comodo, idx) => {
        // 1) Filtro da Fila de Missoes
        const filtroFila = document.getElementById('filtroFilaComodo');
        if (filtroFila && !filtroFila.querySelector('option[value="' + comodo + '"]')) {
            const opt = document.createElement('option');
            opt.value = comodo;
            opt.textContent = comodo;
            filtroFila.appendChild(opt);
        }

        // 2) Filtro do Historico
        const filtroHist = document.getElementById('filtroHistoricoComodo');
        if (filtroHist && !filtroHist.querySelector('option[value="' + comodo + '"]')) {
            const opt = document.createElement('option');
            opt.value = comodo;
            opt.textContent = comodo;
            filtroHist.appendChild(opt);
        }

        // 3) Modal Nova Missao (sem opcao "TODOS")
        const selectNova = document.getElementById('selectComodo');
        if (selectNova && !selectNova.querySelector('option[value="' + comodo + '"]')) {
            const opt = document.createElement('option');
            opt.value = comodo;
            opt.textContent = comodo;
            selectNova.appendChild(opt);
        }

        // 4) Modal Editar Missao
        const selectEdit = document.getElementById('editSelectComodo');
        if (selectEdit && !selectEdit.querySelector('option[value="' + comodo + '"]')) {
            const opt = document.createElement('option');
            opt.value = comodo;
            opt.textContent = comodo;
            selectEdit.appendChild(opt);
        }
    });
}

// =====================================================================
// CHAVE DE ACESSO DA API
// A API recusa qualquer pedido sem o header X-Api-Key.
// A chave e digitada uma vez pelo usuario e guardada no navegador.
// =====================================================================
const CHAVE_STORAGE = 'cq_api_key';

// Login igual ao Assistidos: o que fica salvo no navegador e o TOKEN
// de sessao (nunca a senha), e so vale no dia em que logou. No primeiro
// acesso do dia seguinte, pede usuario e senha de novo.
function hojeLocalISO() {
    const d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

let chaveEmMemoria = '';
try {
    const sessaoSalva = JSON.parse(localStorage.getItem('limpeza.sessao') || 'null');
    if (sessaoSalva && sessaoSalva.token && sessaoSalva.data === hojeLocalISO()) {
        chaveEmMemoria = sessaoSalva.token;
    } else {
        localStorage.removeItem('limpeza.sessao');
    }
} catch (e) {}

function obterChaveAPI() {
    return chaveEmMemoria;
}

function salvarChaveAPI(chave) {
    chaveEmMemoria = String(chave || '').trim();
    try {
        if (chaveEmMemoria) localStorage.setItem('limpeza.sessao', JSON.stringify({ token: chaveEmMemoria, data: hojeLocalISO() }));
        else localStorage.removeItem('limpeza.sessao');
    } catch (e) {}
}

// Remove qualquer chave que versoes antigas tenham deixado no navegador
function limparChaveAntiga() {
    try { localStorage.removeItem(CHAVE_STORAGE); } catch (e) { /* ignora */ }
}

function cabecalhosAPI(comJson = true) {
    const h = { 'X-Api-Key': obterChaveAPI() };
    if (comJson) h['Content-Type'] = 'application/json';
    return h;
}

// Chama a API. Se voltar 401, abre o modal da chave e lanca um erro
// tratado, para o chamador simplesmente parar sem quebrar a tela.
async function chamarAPI(url, opcoes = {}) {
    const opcoesFinais = {
        ...opcoes,
        headers: { ...cabecalhosAPI(opcoes.body !== undefined), ...(opcoes.headers || {}) }
    };

    const resp = await fetch(url, opcoesFinais);

    if (resp.status === 401) {
        // Se o modal ja esta aberto, nao reabre (evita loop com pedidos paralelos)
        salvarChaveAPI('');
        const modalAberto = document.getElementById('modalChaveAcesso');
        const jaVisivel = modalAberto && !modalAberto.classList.contains('hidden');
        if (!jaVisivel) {
            abrirModalChave('Sessão expirada. Entre novamente.');
        }
        throw new Error('NAO_AUTORIZADO');
    }

    return resp;
}

// ---- Modal da chave ----
function abrirModalChave(mensagem) {
    let modal = document.getElementById('modalChaveAcesso');

    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'modalChaveAcesso';
        modal.className = 'fixed inset-0 w-screen h-screen bg-[#090614]/95 backdrop-blur-md z-[100] flex items-center justify-center p-4';
        modal.innerHTML = `
            <form id="formChaveAcesso" autocomplete="on" onsubmit="event.preventDefault(); confirmarChaveAcesso();"
                  class="bg-[#17112d] border border-purple-800/80 rounded-2xl max-w-sm w-full p-6 space-y-4 shadow-2xl">
                <div class="border-b border-purple-900/50 pb-3">
                    <h3 class="text-sm font-bold text-white uppercase tracking-wider">
                        <i class="fa-solid fa-lock text-purple-400 mr-2"></i>Entrar
                    </h3>
                </div>
                <p id="chaveMensagem" class="text-xs text-purple-300/70"></p>

                <div class="space-y-1">
                    <label for="inputUsuarioAcesso" class="text-[10px] font-mono-code text-purple-400 uppercase tracking-wider">Usuário</label>
                    <input type="text" id="inputUsuarioAcesso" name="username" autocomplete="username"
                           placeholder="seu usuário"
                           class="w-full bg-[#090614] border border-purple-900/80 rounded-xl px-3 py-2 text-sm text-white placeholder-purple-400/40 focus:outline-none focus:border-purple-500">
                </div>

                <div class="space-y-1">
                    <label for="inputChaveAcesso" class="text-[10px] font-mono-code text-purple-400 uppercase tracking-wider">Senha</label>
                    <div class="relative">
                        <input type="password" id="inputChaveAcesso" name="password" autocomplete="current-password"
                               placeholder="sua senha"
                               class="w-full bg-[#090614] border border-purple-900/80 rounded-xl px-3 py-2 pr-10 text-sm text-white placeholder-purple-400/40 focus:outline-none focus:border-purple-500">
                        <button type="button" id="btnVerSenha" title="Mostrar senha"
                                class="absolute right-1.5 top-1/2 -translate-y-1/2 text-purple-300/50 hover:text-white transition px-1.5 py-1">
                            <i class="fa-solid fa-eye"></i>
                        </button>
                    </div>
                </div>

                <p id="erroChave" class="text-[11px] text-red-400 hidden"></p>

                <button type="submit" class="w-full bg-purple-600 hover:bg-purple-500 text-white py-2 rounded-xl text-xs font-mono-code font-bold transition">
                    Entrar
                </button>
            </form>
        `;
        document.body.appendChild(modal);

        const btnVerSenha = modal.querySelector('#btnVerSenha');
        if (btnVerSenha) btnVerSenha.addEventListener('click', () => {
            const campo = document.getElementById('inputChaveAcesso');
            if (!campo) return;
            const mostrando = campo.type === 'text';
            campo.type = mostrando ? 'password' : 'text';
            btnVerSenha.innerHTML = '<i class="fa-solid fa-eye' + (mostrando ? '' : '-slash') + '"></i>';
            campo.focus();
        });
    }

    const msg = modal.querySelector('#chaveMensagem');
    if (msg) msg.textContent = mensagem || 'Entre com o mesmo usuário e senha do Assistidos.';

    const erro = modal.querySelector('#erroChave');
    if (erro) erro.classList.add('hidden');

    // O navegador pode preencher usuario e senha sozinho (senha salva no Chrome).
    // Nao sobrescrevemos o campo com a chave antiga para nao atrapalhar o autofill.
    const inputUsuario = modal.querySelector('#inputUsuarioAcesso');
    const inputSenha = modal.querySelector('#inputChaveAcesso');

    if (inputUsuario && !inputUsuario.value) {
        inputUsuario.value = localStorage.getItem('cq_usuario') || '';
    }
    if (inputSenha) inputSenha.value = '';

    modal.classList.remove('hidden');

    setTimeout(() => {
        if (inputUsuario && !inputUsuario.value) inputUsuario.focus();
        else if (inputSenha) inputSenha.focus();
    }, 80);
}

async function confirmarChaveAcesso() {
    const modal = document.getElementById('modalChaveAcesso');
    const input = document.getElementById('inputChaveAcesso');
    const inputUsuario = document.getElementById('inputUsuarioAcesso');
    const erro = document.getElementById('erroChave');
    const card = document.getElementById('formChaveAcesso');
    if (!modal || !input) return;

    const senha = input.value.trim();
    const usuario = inputUsuario ? inputUsuario.value.trim() : '';

    const botao = document.querySelector('#formChaveAcesso button[type="submit"]');
    const rotuloBotao = botao ? botao.innerHTML : '';
    const liberarBotao = () => { if (botao) { botao.disabled = false; botao.innerHTML = rotuloBotao; } };
    const falhar = (mensagem) => {
        liberarBotao();
        if (erro) { erro.textContent = mensagem; erro.classList.remove('hidden'); }
        if (card) { card.classList.remove('login-treme'); void card.offsetWidth; card.classList.add('login-treme'); }
    };

    if (!usuario || !senha) {
        falhar('Digite usuário e senha.');
        return;
    }

    if (botao) {
        botao.disabled = true;
        botao.innerHTML = '<i class="fa-solid fa-spinner fa-spin mr-1.5"></i>Entrando...';
    }
    if (erro) erro.classList.add('hidden');

    // Mesmo login do Assistidos: quem confere usuario e senha e o
    // servidor; o que volta e o token de sessao do dia.
    let resp;
    try {
        resp = await fetch(API_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ acao: 'login', usuario: usuario, senha: senha }),
            redirect: 'follow'
        });
    } catch (e) {
        falhar('Sem conexão. Tente de novo.');
        return;
    }

    if (resp.status === 401) {
        falhar('Usuário ou senha incorretos.');
        return;
    }

    let corpo = null;
    try { corpo = await resp.json(); } catch (e) {}
    if (!resp.ok || !corpo || !corpo.token) {
        falhar('Erro ao entrar: ' + ((corpo && corpo.message) || resp.status));
        return;
    }

    salvarChaveAPI(corpo.token);
    localStorage.setItem('cq_usuario', usuario);
    liberarBotao();
    modal.classList.add('hidden');
    mostrarNotificacao("Sucesso", "Acesso liberado.", "sucesso", 2000);
    carregarDadosDoServidor(true);
}

// Reconciliacao tela x planilha.
// A planilha continua sendo a fonte principal, mas quando a leitura chega
// ATRASADA em relacao a uma acao feita na tela, o status que ela traz e
// antigo. Enquanto a escrita correspondente nao voltar (ou por ate 25s),
// o status local mais recente tem prioridade; depois disso a planilha manda.
const PRAZO_STATUS_LOCAL_MS = 25000;

function statusLocalMaisRecente(mServidor, mLocal) {
    if (!mLocal) return null;
    const localEm = mLocal.statusEm || 0;
    if (!localEm || (Date.now() - localEm) > PRAZO_STATUS_LOCAL_MS) return null;
    const stServ = String(mServidor['Status'] || '').trim();
    const stLocal = String(mLocal.status || '').trim();
    if (!stLocal || stLocal === stServ) return null;
    // A planilha so pode "ganhar" quando avancou para o estado final.
    if (stServ === 'Concluído' || stServ === 'Cancelado') return null;
    return mLocal;
}

// Aplica na tela os dados que o servidor devolveu (GET de carga ou a
// resposta do bater ponto, que ja vem com as missoes: v2.12.0).
function aplicarDadosDoServidor(data) {
    if (!data || data.status !== "success") return;
        if (data.cicloFolga) {
            cicloFolgaAtual = data.cicloFolga;
            atualizarPainelFolga();
        }

        if (data.pontoAtivo !== undefined) {
            if (data.pontoAtivo) {
                estadoPonto.trabalhando = true;
                if (data.horaEntradaMs && !estadoPonto.inicioTurnoMs) {
                    estadoPonto.inicioTurnoMs = data.horaEntradaMs;
                }
                localStorage.setItem('cq_ponto_trabalhando', 'true');
                if (estadoPonto.inicioTurnoMs) localStorage.setItem('cq_ponto_inicio', estadoPonto.inicioTurnoMs);
            } else {
                if (!localStorage.getItem('cq_ponto_inicio')) {
                    estadoPonto.trabalhando = false;
                    estadoPonto.inicioTurnoMs = null;
                    estadoPonto.segundosTurnoAtual = 0;
                    localStorage.setItem('cq_ponto_trabalhando', 'false');
                }
            }
        }

        if (data.turnos && data.turnos.length > 0) {
            turnosRegistrados = data.turnos;
            const ultimoTurno = data.turnos[data.turnos.length - 1];
            if (ultimoTurno && ultimoTurno["Tempo Trabalhado"]) {
                estadoPonto.ultimoTempoTrabalhadoFormatado = ultimoTurno["Tempo Trabalhado"];
            }
        }

        // PLANILHA É A FONTE ABSOLUTA DA VERDADE
        if (data.missoes && data.missoes.length > 0) {
            missoes = data.missoes.map(mServidor => {
                // Leitura antiga: mantem o status que a tela ja tem.
                const localNovo = statusLocalMaisRecente(mServidor, missoes.find(x => String(x.id) === String(mServidor.id) && (!x.data || x.data === mServidor.data)));
                if (localNovo) {
                    mServidor = Object.assign({}, mServidor, {
                        "Status": localNovo.status,
                        tempoInicioMs: localNovo.tempoInicioMs,
                        horaInicioStr: localNovo.horaInicioStr,
                        statusEm: localNovo.statusEm
                    });
                }

                let statusServidor = (mServidor["Status"] || mServidor.status || "Pendente").trim();
                
                let estadoObj = {
                    ...mServidor,
                    status: statusServidor,
                    estadoMissao: statusServidor === "Concluído" ? "Concluído" : (statusServidor === "Cancelado" ? "Cancelado" : (statusServidor === "Em Andamento" ? "EmAndamento" : "Pendente"))
                };

                // Se a planilha marca Concluído ou Cancelado, limpa qualquer estado temporário local
                if (estadoObj.status === 'Concluído' || estadoObj.status === 'Cancelado') {
                    estadoObj.tempoInicioMs = null;
                    estadoObj.horaInicioStr = null;
                } else if (estadoObj.status === 'Em Andamento') {
                    estadoObj.estadoMissao = 'EmAndamento';
                    let mLocal = missoes.find(x => String(x.id) === String(mServidor.id));
                    // A resposta do servidor pode chegar ANTES de a planilha gravar a
                    // hora de inicio. Sem hora local e sem hora da planilha, a missao
                    // fica "Em Andamento" sem cronometro (relogio zerado). Nesse caso
                    // aproveita a hora da planilha ou fixa o inicio agora, uma vez so.
                    if (mLocal && mLocal.tempoInicioMs) {
                        estadoObj.tempoInicioMs = mLocal.tempoInicioMs;
                        if (mLocal.horaInicioStr) estadoObj.horaInicioStr = mLocal.horaInicioStr;
                    } else {
                        const inicioMs = msDoHoraString(mServidor["Hora de Início"]);
                        estadoObj.tempoInicioMs = inicioMs || Date.now();
                        estadoObj.horaInicioStr = String(new Date(estadoObj.tempoInicioMs).getHours()).padStart(2, '0') + ":" + String(new Date(estadoObj.tempoInicioMs).getMinutes()).padStart(2, '0');
                        // fixa no estado em memoria para as proximas respostas nao recalcularem
                        const alvoFix = missoes.find(x => String(x.id) === String(mServidor.id));
                        if (alvoFix) { alvoFix.tempoInicioMs = estadoObj.tempoInicioMs; alvoFix.horaInicioStr = estadoObj.horaInicioStr; }
                    }
                } else {
                    estadoObj.tempoInicioMs = null;
                    estadoObj.horaInicioStr = null;
                }
                return estadoObj;
            });
        }
        if (data.catalogo && data.catalogo.length > 0) {
            catalogoMissoes = data.catalogo.map(m => ({
                ...m,
                frequenciaDias: parseInt(m.frequenciaDias, 10) || 1
            }));
        }
        if (data.estatisticas) contadorConcluidas = data.estatisticas.concluidas || 0;
}

async function carregarDadosDoServidor(forcarVerificacao = true) {
    // Sem a senha em memoria, nao faz sentido chamar a API: mostra a tela local
    // e deixa o modal de login cuidar do resto.
    if (!obterChaveAPI()) {
        mostrarLoader(false);
        renderizarVisaoAtual();
        return;
    }

    const inicioMs = performance.now();
    mostrarLoader(true);

    try {
        let urlFinal = API_URL + '?verificarLancamento=' + (forcarVerificacao ? 'sim' : 'sim');
        const response = await chamarAPI(urlFinal, { method: 'GET', redirect: 'follow' });
        const data = await response.json();
        
        const fimMs = performance.now();
        const latenciaMs = fimMs - inicioMs;

        aplicarDadosDoServidor(data);

        mostrarLoader(false, latenciaMs);
    } catch (error) {
        console.warn("Aviso offline:", error);
        mostrarLoader(false, performance.now() - inicioMs);
    }

    salvarDadosLocalStorage();
    atualizarDisplaysPonto();
    renderizarVisaoAtual();
}

// Converte "HH:MM" ou "HH:MM:SS" de hoje para milissegundos (0 se vazio/invalido).
function msDoHoraString(valor) {
    const txt = String(valor || '').trim();
    const partes = txt.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
    if (!partes) return 0;
    const d = new Date();
    d.setHours(parseInt(partes[1], 10), parseInt(partes[2], 10), parseInt(partes[3] || '0', 10), 0);
    return d.getTime();
}

let filaRecarregar = Promise.resolve();
// Escritas em voo: enquanto houver POST sem resposta, a planilha ainda nao
// reflete o que esta na tela e recarregar agora faria a missao "voltar" de
// status (o bug visual de finalizar uma e iniciar outra). Recarregar so
// depois que a ultima escrita voltar.
let escritasEmVoo = 0;

async function sincronizarComServidorEmSegundoPlano(acao, payload) {
    escritasEmVoo++;
    try {
        const response = await chamarAPI(API_URL, {
            method: "POST",
            body: JSON.stringify({ acao, ...payload })
        });
        const resJson = await response.json();
        if (resJson && resJson.status === 'success' && resJson.dados) {
            // O servidor ja devolveu o estado novo (bater ponto): aplica direto,
            // sem o GET de recarga inteiro atras. Espera as outras escritas em
            // voo para uma resposta antiga nao sobrescrever estado mais novo.
            filaRecarregar = filaRecarregar.then(async () => {
                let tentativas = 0;
                while (escritasEmVoo > 0 && tentativas < 40) {
                    await new Promise(r => setTimeout(r, 250));
                    tentativas++;
                }
                aplicarDadosDoServidor(resJson.dados);
                salvarDadosLocalStorage();
                atualizarDisplaysPonto();
                renderizarVisaoAtual();
            });
        } else if (resJson && resJson.status === 'success') {
            // serializa: uma resposta antiga nunca pode sobrescrever um estado mais novo
            // (era isso que fazia a missao "voltar para iniciar" ao concluir outra).
            // E espera as outras escritas em voo, senao a leitura volta desatualizada.
            filaRecarregar = filaRecarregar.then(async () => {
                let tentativas = 0;
                while (escritasEmVoo > 0 && tentativas < 40) {
                    await new Promise(r => setTimeout(r, 250));
                    tentativas++;
                }
                await carregarDadosDoServidor(false);
            });
        }
        return resJson;
    } catch (error) {
        console.error("Erro background sync:", error);
        return { status: "error" };
    } finally {
        escritasEmVoo--;
    }
}

async function alternarPonto() {
    if (estadoPonto.trabalhando) {
        const missaoEmAndamento = missoes.find(m => m.estadoMissao === 'EmAndamento' || m.status === 'Em Andamento');
        if (missaoEmAndamento) {
            mostrarNotificacao("Ação Bloqueada", `Conclua a missão "${missaoEmAndamento.titulo}" antes de encerrar o turno!`, "aviso", 4000);
            return;
        }
    }

    const proximoStatus = !estadoPonto.trabalhando;
    
    if (proximoStatus) {
        const dataAtual = new Date();
        const horaEntradaStr = String(dataAtual.getHours()).padStart(2, '0') + ":" + String(dataAtual.getMinutes()).padStart(2, '0') + ":" + String(dataAtual.getSeconds()).padStart(2, '0');
        
        estadoPonto.trabalhando = true;
        estadoPonto.inicioTurnoMs = dataAtual.getTime();
        estadoPonto.segundosTurnoAtual = 0;
        
        localStorage.setItem('cq_ponto_inicio', estadoPonto.inicioTurnoMs);
        localStorage.setItem('cq_ponto_trabalhando', 'true');

        atualizarDisplaysPonto();
        mostrarNotificacao("Ponto Registrado", "Turno iniciado instantaneamente!", "sucesso", 2000);

        sincronizarComServidorEmSegundoPlano('baterPonto', { status: 'ENTRADA', horaExata: horaEntradaStr });
    } else {
        const duracaoSegs = estadoPonto.segundosTurnoAtual;
        
        estadoPonto.trabalhando = false;
        estadoPonto.inicioTurnoMs = null;
        estadoPonto.segundosTurnoAtual = 0;
        
        localStorage.removeItem('cq_ponto_inicio');
        localStorage.setItem('cq_ponto_trabalhando', 'false');

        atualizarDisplaysPonto();
        mostrarNotificacao("Turno Encerrado", "Você entrou em folga.", "atencao", 2000);

        sincronizarComServidorEmSegundoPlano('baterPonto', { status: 'SAIDA', duracaoSegundos: duracaoSegs });
    }
    salvarDadosLocalStorage();
}

function atualizarDisplaysPonto() {
    const elTimerTurno = document.getElementById('timerTurnoActual');
    const elLabelTitulo = document.getElementById('labelTurnoTitulo');

    if (estadoPonto.trabalhando) {
        const hTurno = String(Math.floor(estadoPonto.segundosTurnoAtual / 3600)).padStart(2, '0');
        const mTurno = String(Math.floor((estadoPonto.segundosTurnoAtual % 3600) / 60)).padStart(2, '0');
        const sTurno = String(estadoPonto.segundosTurnoAtual % 60).padStart(2, '0');
        if (elTimerTurno) elTimerTurno.innerText = `${hTurno}:${mTurno}:${sTurno}`;
        if (elLabelTitulo) elLabelTitulo.innerText = "Tempo em Turno";
    } else {
        if (elTimerTurno) elTimerTurno.innerText = estadoPonto.ultimoTempoTrabalhadoFormatado || "00:00:00";
        if (elLabelTitulo) elLabelTitulo.innerText = "Último Turno";
    }

    const badge = document.getElementById('badgePontoStatus');
    const textStatus = document.getElementById('textPontoStatus');
    const btnLabel = document.getElementById('btnPontoLabel');

    if (badge && textStatus && btnLabel) {
        if (estadoPonto.trabalhando) {
            badge.className = 'w-2.5 h-2.5 rounded-full bg-emerald-500 animate-ping';
            textStatus.innerText = 'EM SERVIÇO';
            textStatus.className = 'text-xs font-bold font-mono-code text-emerald-400';
            btnLabel.innerText = 'Encerrar Turno';
        } else {
            badge.className = 'w-2.5 h-2.5 rounded-full bg-[#64748b]';
            textStatus.innerText = 'DE FOLGA';
            textStatus.className = 'text-xs font-bold font-mono-code text-slate-400';
            btnLabel.innerText = 'Bater Ponto';
        }
    }

    atualizarEstatisticasGerais();
}

function mudarVisaoPrincipal(visao) {
    visaoAtual = visao;
    const ativo = 'px-3.5 py-1.5 rounded-xl text-xs font-mono-code bg-purple-600 text-white font-bold transition shadow-md';
    const inativo = 'px-3.5 py-1.5 rounded-xl text-xs font-mono-code bg-[#17112d] text-purple-300 border border-purple-900/60 hover:border-purple-500 transition';
    const alvo = (id, mostrar) => { const el = document.getElementById(id); if (el) el.classList.toggle('hidden', !mostrar); };

    const btnF = document.getElementById('btnVisaoFila');
    const btnH = document.getElementById('btnVisaoHistorico');
    const btnT = document.getElementById('btnVisaoTrofeus');
    if (btnF) btnF.className = visao === 'fila' ? ativo : inativo;
    if (btnH) btnH.className = visao === 'historico' ? ativo : inativo;
    if (btnT) btnT.className = visao === 'trofeus'
        ? 'px-3.5 py-1.5 rounded-xl text-xs font-mono-code bg-amber-500 text-slate-950 font-bold transition shadow-md'
        : 'px-3.5 py-1.5 rounded-xl text-xs font-mono-code bg-[#17112d] text-purple-300 border border-purple-900/60 hover:border-amber-500 transition';

    alvo('secaoFilaMissoes', visao === 'fila');
    alvo('secaoHistoricoGeral', visao === 'historico');
    alvo('secaoTrofeus', visao === 'trofeus');
    alvo('filtrosFilaContainer', visao === 'fila');
    alvo('filtrosHistoricoHeaderContainer', visao === 'historico');
    alvo('filtrosTrofeusHeaderContainer', visao === 'trofeus');

    if (visao === 'fila') renderizarMissoes();
    else if (visao === 'historico') renderizarHistoricoGeral();
    else carregarTrofeus();
}

// =====================================================================
// TROFEUS (CONQUISTAS) - estilo Steam. Dados vivem na aba "Conquistas".
// =====================================================================
let conquistas = [];
let conquistasCarregadas = false;

const ESTILO_RARIDADE = {
    'Comum':    { borda: 'border-slate-500/50',   texto: 'text-slate-300',  barra: 'bg-slate-400',   brilho: '' },
    'Raro':     { borda: 'border-sky-500/60',     texto: 'text-sky-300',    barra: 'bg-sky-400',     brilho: 'shadow-sky-500/10' },
    'Épico':    { borda: 'border-purple-500/70',  texto: 'text-purple-300', barra: 'bg-purple-400',  brilho: 'shadow-purple-500/20' },
    'Lendário': { borda: 'border-amber-400/80',   texto: 'text-amber-300',  barra: 'bg-amber-400',   brilho: 'shadow-amber-500/25' }
};

function escHtml(t) {
    return String(t == null ? '' : t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

async function carregarTrofeus() {
    const lista = document.getElementById('listaTrofeusContainer');
    if (lista && !conquistasCarregadas) {
        lista.innerHTML = '<p class="text-xs text-purple-300/50 p-6 text-center col-span-full">Carregando troféus...</p>';
    }
    try {
        const resp = await chamarAPI(API_URL + '?conquistas=1', { method: 'GET', redirect: 'follow' });
        const json = await resp.json();
        if (!json || json.status !== 'success') throw new Error((json && json.message) || 'Falha');
        conquistas = json.conquistas || [];
        conquistasCarregadas = true;
        anunciarNovasConquistas(json.novas);
    } catch (err) {
        console.error('Erro ao carregar troféus:', err);
        if (lista && !conquistasCarregadas) {
            lista.innerHTML = '<p class="text-xs text-red-400 p-6 text-center col-span-full">Não foi possível carregar os troféus. Tente novamente.</p>';
            return;
        }
    }
    renderizarTrofeus();
}

function anunciarNovasConquistas(novas) {
    (novas || []).forEach((c, i) => {
        setTimeout(() => mostrarNotificacao('🏆 Conquista Desbloqueada!', `${c.icone || '🏆'} ${escHtml(c.titulo)} (${escHtml(c.raridade)})`, 'vitoria', 5000), i * 600);
    });
}

function renderizarTrofeus() {
    const lista = document.getElementById('listaTrofeusContainer');
    const resumo = document.getElementById('resumoTrofeus');
    if (!lista || !resumo) return;

    const total = conquistas.length;
    const feitas = conquistas.filter(c => c.status === 'Desbloqueada').length;
    const pct = total > 0 ? Math.round((feitas / total) * 100) : 0;

    resumo.innerHTML = `
        <div class="bg-[#17112d] border border-amber-500/30 rounded-2xl p-4 space-y-2">
            <div class="flex items-center justify-between">
                <div class="flex items-center space-x-2">
                    <i class="fa-solid fa-trophy text-amber-300"></i>
                    <span class="text-xs font-bold uppercase tracking-wider text-amber-300 font-mono-code">Seus Troféus</span>
                </div>
                <span class="text-xs font-mono-code text-white"><strong class="text-amber-300">${feitas}</strong> de ${total} desbloqueados • ${pct}%</span>
            </div>
            <div class="w-full h-2 bg-[#090614] rounded-full overflow-hidden border border-purple-900/50">
                <div class="h-full bg-gradient-to-r from-amber-500 to-yellow-300 rounded-full transition-all duration-700" style="width:${pct}%"></div>
            </div>
        </div>`;

    const filtro = (document.getElementById('filtroTrofeuStatus') || {}).value || 'TODAS';
    const ordem = { 'Lendário': 0, 'Épico': 1, 'Raro': 2, 'Comum': 3 };
    const visiveis = conquistas
        .filter(c => filtro === 'TODAS' || c.status === filtro)
        .sort((a, b) => (a.status === b.status ? 0 : (a.status === 'Desbloqueada' ? -1 : 1)) || ((ordem[a.raridade] ?? 4) - (ordem[b.raridade] ?? 4)));

    if (visiveis.length === 0) {
        lista.innerHTML = `<p class="text-xs text-purple-300/50 p-6 text-center col-span-full">${total === 0 ? 'Nenhuma conquista cadastrada ainda. Use "Nova Conquista".' : 'Nenhuma conquista neste filtro.'}</p>`;
        return;
    }

    lista.innerHTML = visiveis.map(c => {
        const est = ESTILO_RARIDADE[c.raridade] || ESTILO_RARIDADE['Comum'];
        const ok = c.status === 'Desbloqueada';
        const prog = Math.min(c.progresso, c.meta);
        const pctC = Math.min(100, Math.round((prog / c.meta) * 100));
        const falta = Math.max(0, c.meta - prog);
        const fmt = n => (Math.round(n * 100) / 100).toString().replace('.', ',');
        const unidade = c.tipoChave === 'tempo_economizado' ? ' min' : '';
        const alvoTxt = c.filtro ? ` • ${escHtml(c.filtro)}` : '';

        const rodape = ok
            ? `<span class="text-emerald-400"><i class="fa-solid fa-circle-check mr-1"></i>Desbloqueada em ${escHtml(c.dataConquista || '—')}</span>`
            : `<span class="text-purple-200/80">${fmt(prog)} / ${fmt(c.meta)}${unidade} • Faltam ${fmt(falta)}${unidade}</span>`;

        return `
            <div class="bg-[#17112d] border ${ok ? est.borda : 'border-purple-900/50'} rounded-2xl p-4 flex items-start space-x-3.5 shadow-lg ${ok ? est.brilho : ''} ${ok ? '' : 'opacity-70'}">
                <div class="w-14 h-14 shrink-0 rounded-xl bg-[#231a42] border ${ok ? est.borda : 'border-purple-900/60'} flex items-center justify-center text-2xl ${ok ? '' : 'grayscale'} relative">
                    ${escHtml(c.icone || '🏆')}
                    ${ok ? '' : '<i class="fa-solid fa-lock absolute -bottom-1 -right-1 text-[10px] text-purple-300/80 bg-[#090614] rounded-full p-1 border border-purple-900/70"></i>'}
                </div>
                <div class="flex-grow min-w-0 space-y-1">
                    <div class="flex items-center justify-between gap-2">
                        <h4 class="font-bold text-sm text-white truncate">${escHtml(c.titulo)}</h4>
                        <span class="text-[9px] font-mono-code uppercase tracking-wider ${est.texto} shrink-0">${escHtml(c.raridade)}</span>
                    </div>
                    <p class="text-[11px] text-purple-300/70 leading-snug">${escHtml(c.descricao || c.tipo)}${alvoTxt}</p>
                    <div class="w-full h-1.5 bg-[#090614] rounded-full overflow-hidden border border-purple-900/50">
                        <div class="h-full ${ok ? est.barra : 'bg-purple-500/70'} rounded-full transition-all duration-700" style="width:${ok ? 100 : pctC}%"></div>
                    </div>
                    <div class="text-[10px] font-mono-code">${rodape}</div>
                </div>
            </div>`;
    }).join('');
}

function abrirModalNovaConquista() {
    const modal = document.getElementById('modalNovaConquista');
    if (!modal) return;
    const dl = document.getElementById('conqListaFiltro');
    if (dl) dl.innerHTML = COMODOS.map(c => `<option value="${escHtml(c)}"></option>`).join('');
    document.getElementById('formNovaConquista').reset();
    atualizarCampoFiltroConquista();
    modal.classList.remove('hidden');
}

function fecharModalNovaConquista() {
    const modal = document.getElementById('modalNovaConquista');
    if (modal) modal.classList.add('hidden');
}

function atualizarCampoFiltroConquista() {
    const tipo = document.getElementById('conqTipo').value;
    const bloco = document.getElementById('conqBlocoFiltro');
    const label = document.getElementById('conqLabelFiltro');
    const campo = document.getElementById('conqFiltro');
    const dl = document.getElementById('conqListaFiltro');
    const precisa = tipo === 'Missões concluídas em um cômodo' || tipo === 'Vezes que concluiu uma tarefa';
    bloco.classList.toggle('hidden', !precisa);
    campo.required = precisa;
    if (!precisa) { campo.value = ''; return; }
    if (tipo === 'Missões concluídas em um cômodo') {
        label.innerText = 'Cômodo';
        dl.innerHTML = COMODOS.map(c => `<option value="${escHtml(c)}"></option>`).join('');
    } else {
        label.innerText = 'Título da tarefa (igual ao da missão)';
        const titulos = Array.from(new Set((catalogoMissoes || []).map(m => m.titulo).filter(Boolean)));
        dl.innerHTML = titulos.map(t => `<option value="${escHtml(t)}"></option>`).join('');
    }
}

async function cadastrarConquista(event) {
    event.preventDefault();
    const btn = document.getElementById('btnSalvarConquista');
    if (btn && btn.disabled) return;
    botaoSalvando(btn, true);
    try {
        const resp = await chamarAPI(API_URL, {
            method: 'POST',
            body: JSON.stringify({
                acao: 'adicionarConquista',
                icone: document.getElementById('conqIcone').value,
                titulo: document.getElementById('conqTitulo').value,
                descricao: document.getElementById('conqDescricao').value,
                raridade: document.getElementById('conqRaridade').value,
                tipoMeta: document.getElementById('conqTipo').value,
                filtro: document.getElementById('conqFiltro').value,
                meta: document.getElementById('conqMeta').value
            })
        });
        const json = await resp.json();
        if (!json || json.status !== 'success') {
            mostrarNotificacao('Atenção', (json && json.message) || 'Não foi possível cadastrar.', 'aviso', 3500);
            return;
        }
        conquistas = json.conquistas || conquistas;
        conquistasCarregadas = true;
        fecharModalNovaConquista();
        renderizarTrofeus();
        mostrarNotificacao('Sucesso', 'Conquista cadastrada.', 'sucesso', 2000);
        anunciarNovasConquistas(json.novas);
    } catch (err) {
        console.error('Erro ao cadastrar conquista:', err);
        mostrarNotificacao('Erro', 'Falha ao cadastrar a conquista.', 'aviso', 3500);
    } finally {
        botaoSalvando(btn, false);
    }
}

function abrirModalNovaMissao() {
    const modal = document.getElementById('modalNovaMissao');
    if (modal) modal.classList.remove('hidden');
}

function fecharModalNovaMissao() {
    const modal = document.getElementById('modalNovaMissao');
    if (modal) modal.classList.add('hidden');
}

async function cadastrarMissao(event) {
    event.preventDefault();
    const btn = document.getElementById('btnSalvarNovaMissao');
    if (btn && btn.disabled) return;

    const titulo = document.getElementById('inputTitulo').value.trim();
    const comodo = document.getElementById('selectComodo').value;
    const tempoEst = parseInt(document.getElementById('inputTempoEstimado').value, 10);
    const prioridade = document.getElementById('selectPrioridade').value;
    const freqEl = document.getElementById('inputFrequencia');
    const frequenciaDias = parseInt(freqEl ? freqEl.value : 1, 10) || 1;
    const missaoUnicaEl = document.getElementById('inputUnica');
    const missaoUnica = missaoUnicaEl ? missaoUnicaEl.checked : false;

    if (!titulo) return;

    localStorage.setItem('cq_last_comodo', comodo);
    localStorage.setItem('cq_last_prioridade', prioridade);

    const hojeStr = obterDataHojeStr();

    const novaMissao = {
        id: Date.now(),
        data: hojeStr,
        titulo: titulo,
        comodo: comodo,
        tempoEstimado: tempoEst,
        frequenciaDias: frequenciaDias,
        prioridade: prioridade,
        status: 'Pendente',
        estadoMissao: 'Pendente',
        tempoInicioMs: null,
        horaInicioStr: null,
        missaoUnica: missaoUnica
    };

    missoes.push(novaMissao);
    salvarDadosLocalStorage();
    renderizarVisaoAtual();

    botaoSalvando(btn, true);
    const resposta = await sincronizarComServidorEmSegundoPlano('adicionarMissao', novaMissao);
    if (resposta && resposta.status === 'success' && resposta.id) {
        novaMissao.id = resposta.id;
        salvarDadosLocalStorage();
        renderizarVisaoAtual();
    }
    botaoSalvando(btn, false);

    document.getElementById('formNovaMissao').reset();
    if (missaoUnicaEl) missaoUnicaEl.checked = false;
    fecharModalNovaMissao();
    carregarUltimasPreferenciasSelects();
    if (resposta && resposta.status === 'success') {
        mostrarNotificacao("Sucesso", "Missão adicionada.", "sucesso", 2000);
    } else {
        mostrarNotificacao("Atenção", "Missão salva na tela, mas a planilha não confirmou. Recarregue depois.", "aviso", 4000);
    }
}

// Selecao multipla do modal Repetir Missao: chave "tituloBase|comodo"
// -> { titulo, comodo }. A busca filtra a lista sem perder a selecao.
let duplicarSelecionadas = new Map();
let salvandoDuplicar = false;
let listaDuplicarAtual = [];

function chaveDuplicar(tituloBase, comodo) {
    return String(tituloBase || '').trim().toLowerCase() + '|' + String(comodo || '').trim().toLowerCase();
}

function atualizarContadorDuplicar() {
    const n = duplicarSelecionadas.size;
    const contador = document.getElementById('contadorDuplicarSelecionadas');
    if (contador) contador.textContent = n + (n === 1 ? ' selecionada' : ' selecionadas');
    const btn = document.getElementById('btnRepetirSelecionadas');
    if (btn) btn.disabled = n === 0;
}

function alternarSelecaoDuplicar(indice) {
    if (salvandoDuplicar) return;
    const m = listaDuplicarAtual[indice];
    if (!m) return;
    const chave = chaveDuplicar(m._tituloBase, m.comodo);
    if (duplicarSelecionadas.has(chave)) {
        duplicarSelecionadas.delete(chave);
    } else {
        duplicarSelecionadas.set(chave, { titulo: m._tituloBase, comodo: m.comodo || '' });
    }
    // Redesenha mantendo a posicao da rolagem da lista.
    const container = document.getElementById('listaOpcoesDuplicar');
    const rolagem = container ? container.scrollTop : 0;
    const campo = document.getElementById('buscaDuplicar');
    renderizarListaDuplicar(campo ? campo.value : '');
    if (container) container.scrollTop = rolagem;
    atualizarContadorDuplicar();
}

function abrirModalDuplicarRapido() {
    const modal = document.getElementById('modalDuplicarRapido');
    const container = document.getElementById('listaOpcoesDuplicar');
    if (!modal || !container) return;

    const campo = document.getElementById('buscaDuplicar');
    if (campo) campo.value = '';

    duplicarSelecionadas.clear();
    renderizarListaDuplicar('');
    atualizarContadorDuplicar();
    modal.classList.remove('hidden');
}

function renderizarListaDuplicar(termo) {
    const container = document.getElementById('listaOpcoesDuplicar');
    if (!container) return;

    const hojeStr = obterDataHojeStr();
    const unicasBase = {};

    // Somente missoes de HOJE. A chave inclui o comodo, para nao misturar
    // "Juntar o lixo" do Quarto com "Juntar o lixo" da Sala.
    missoes
        .filter(m => String(m.data || hojeStr).trim() === hojeStr)
        .forEach(m => {
            const tituloBaseClean = String(m.titulo || '').replace(/\s+(I|II|III|IV|V|VI|VII|VIII|IX|X)$/i, '').trim();
            const chave = tituloBaseClean.toLowerCase() + '|' + String(m.comodo || '').trim().toLowerCase();
            if (!unicasBase[chave]) {
                unicasBase[chave] = { ...m, _tituloBase: tituloBaseClean };
            }
        });

    const lista = filtrarPorBusca(Object.values(unicasBase), termo, ['_tituloBase', 'comodo']);
    listaDuplicarAtual = lista;
    if (lista.length === 0) {
        container.innerHTML = `<p class="text-xs text-purple-300/50 p-3 text-center">Nenhuma missão encontrada.</p>`;
    } else {
        container.innerHTML = lista.map((m, indice) => {
            const selecionada = duplicarSelecionadas.has(chaveDuplicar(m._tituloBase, m.comodo));
            const caixa = selecionada
                ? 'bg-purple-600/10 border-purple-500'
                : 'bg-[#090614] border-purple-900/60 hover:border-purple-500';
            const selo = selecionada
                ? '<span class="text-xs bg-purple-600 text-white px-2.5 py-1 rounded-lg font-mono-code shrink-0"><i class="fa-solid fa-check mr-1"></i> Selecionada</span>'
                : '<span class="text-xs bg-purple-600/20 text-purple-300 px-2.5 py-1 rounded-lg font-mono-code shrink-0"><i class="fa-solid fa-plus mr-1"></i> Repetir</span>';
            return `
            <div onclick="alternarSelecaoDuplicar(${indice})" class="${caixa} border p-3 rounded-xl cursor-pointer transition flex justify-between items-center">
                <div>
                    <h4 class="font-bold text-xs text-white">${escHtml(m._tituloBase)}</h4>
                    <p class="text-[10px] text-purple-300/60">${escHtml(m.comodo)} • tempo missão: ${tempoReferenciaMissao(m)} min</p>
                </div>
                ${selo}
            </div>`;
        }).join('');
    }
}

function filtrarListaDuplicar() {
    const campo = document.getElementById('buscaDuplicar');
    renderizarListaDuplicar(campo ? campo.value : '');
}

function fecharModalDuplicarRapido() {
    const modal = document.getElementById('modalDuplicarRapido');
    if (modal) modal.classList.add('hidden');
}

async function repetirMissoesSelecionadas() {
    if (duplicarSelecionadas.size === 0 || salvandoDuplicar) return;
    const selecionadas = Array.from(duplicarSelecionadas.values());
    salvandoDuplicar = true;
    const btn = document.getElementById('btnRepetirSelecionadas');
    botaoSalvando(btn, true);

    // Uma por vez, aguardando cada salvamento: o ID definitivo e gerado
    // pelo servidor (maior ID da planilha + 1), entao salvar em paralelo
    // faria as repetidas nascerem com o mesmo ID.
    let repetidas = 0;
    for (let i = 0; i < selecionadas.length; i++) {
        const ok = await duplicarMissaoPorTitulo(selecionadas[i].titulo, selecionadas[i].comodo, { emLote: true, indice: i });
        if (ok) repetidas++;
    }

    salvandoDuplicar = false;
    botaoSalvando(btn, false);
    fecharModalDuplicarRapido();

    if (repetidas > 0) {
        mostrarNotificacao("Sucesso", repetidas === 1 ? "1 missão repetida" : `${repetidas} missões repetidas`, "sucesso", 2500);
    }
    if (repetidas < selecionadas.length) {
        mostrarNotificacao("Aviso", "Alguma missão selecionada não foi encontrada para repetir.", "erro", 3000);
    }
}

async function duplicarMissaoPorTitulo(tituloOriginal, comodoOriginal, opcoes = {}) {
    if (!opcoes.emLote) fecharModalDuplicarRapido();

    const hojeStr = obterDataHojeStr();
    const alvoLower = String(tituloOriginal || '').trim().toLowerCase();
    const comodoAlvo = String(comodoOriginal || '').trim().toLowerCase();

    // Busca apenas entre as missoes de HOJE, do mesmo comodo, com o titulo exato
    // (ou titulo + sufixo romano). Evita pegar a missao de outro dia.
    const missaoRef = missoes.find(m => {
        if (String(m.data || hojeStr).trim() !== hojeStr) return false;
        if (comodoAlvo && String(m.comodo || '').trim().toLowerCase() !== comodoAlvo) return false;
        const base = String(m.titulo || '').replace(/\s+(I|II|III|IV|V|VI|VII|VIII|IX|X)$/i, '').trim().toLowerCase();
        return base === alvoLower;
    });
    if (!missaoRef) {
        if (!opcoes.emLote) mostrarNotificacao("Aviso", "Missão de hoje não encontrada para repetir.", "erro", 2500);
        return false;
    }

    // --- Separar titulo base do sufixo romano ---
    // "Juntar o lixo II" -> base "Juntar o lixo", romano 2
    // "Juntar o lixo"    -> base "Juntar o lixo", romano 1  (a original conta como I)
    const romanos = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X',
                     'XI', 'XII', 'XIII', 'XIV', 'XV', 'XVI', 'XVII', 'XVIII', 'XIX', 'XX'];

    // Mapa numero -> romano, para nao depender da posicao do array
    const intParaRomano = (n) => {
        const tabela = [[10,'X'],[9,'IX'],[5,'V'],[4,'IV'],[1,'I']];
        let resto = n, saida = '';
        for (const [v, s] of tabela) {
            while (resto >= v) { saida += s; resto -= v; }
        }
        return saida || 'I';
    };

    // Mapa romano -> numero
    const romanoParaInt = (r) => {
        const val = { I: 1, V: 5, X: 10, L: 50, C: 100 };
        let total = 0, anterior = 0;
        for (const ch of String(r).toUpperCase().split('').reverse()) {
            const v = val[ch] || 0;
            if (v < anterior) total -= v; else { total += v; anterior = v; }
        }
        return total;
    };

    const separarSufixo = (titulo) => {
        const t = String(titulo || '').trim();
        const m = t.match(/^(.*?)\s+([IVXLC]+)$/i);
        if (!m) return { base: t, romano: 0 };   // sem sufixo: romano 0 = "original"
        const n = romanoParaInt(m[2]);
        if (n <= 0) return { base: t, romano: 0 };
        return { base: m[1].trim(), romano: n };
    };

    const ref = separarSufixo(missaoRef.titulo);
    const baseRef = ref.base;
    const baseLower = baseRef.toLowerCase();
    const comodoRef = String(missaoRef.comodo || '').trim().toLowerCase();

    // --- Filtrar: 1) do dia  2) do mesmo comodo  3) mesmo titulo base ---
    let maiorRomano = 0;

    missoes.forEach(m => {
        if (String(m.data || '').trim() !== hojeStr) return;                 // 1) somente hoje
        if (String(m.comodo || '').trim().toLowerCase() !== comodoRef) return; // 2) somente o comodo
        const s = separarSufixo(m.titulo);
        if (s.base.toLowerCase() !== baseLower) return;                       // 3) somente o titulo
        // Original (sem sufixo) vale 1; "II" vale 2; "III" vale 3...
        const peso = s.romano === 0 ? 1 : s.romano;
        if (peso > maiorRomano) maiorRomano = peso;
    });

    // Proximo = maior encontrado + 1. Sem nenhuma ocorrencia -> "I".
    const proximoNum = maiorRomano + 1;
    const proximoSufixo = intParaRomano(proximoNum);
    const tituloNovo = `${baseRef} ${proximoSufixo}`;

    const novaMissaoDuplicada = {
        // ID local unico mesmo repetindo varias no mesmo instante.
        id: Date.now() + (opcoes.indice || 0),
        data: hojeStr,
        titulo: tituloNovo,
        comodo: missaoRef.comodo,
        tempoEstimado: tempoReferenciaMissao(missaoRef),
        tempoMedio: String(missaoRef.tempoMedio || '').trim(),
        prioridade: missaoRef.prioridade,
        status: 'Pendente',
        estadoMissao: 'Pendente',
        tempoInicioMs: null,
        horaInicioStr: null,
        missaoUnica: true
    };

    missoes.push(novaMissaoDuplicada);
    salvarDadosLocalStorage();
    renderizarVisaoAtual();
    if (!opcoes.emLote) mostrarNotificacao("Sucesso", `Missão repetida: ${tituloNovo}`, "sucesso", 2000);

    const sincronizacao = sincronizarComServidorEmSegundoPlano('adicionarMissao', { ...novaMissaoDuplicada, repeticao: true }).then(resposta => {
        if (resposta && resposta.status === 'success' && resposta.id) {
            novaMissaoDuplicada.id = resposta.id;
            salvarDadosLocalStorage();
            renderizarVisaoAtual();
        }
    });
    // Em lote, espera este salvamento terminar antes da proxima repetida.
    if (opcoes.emLote) await sincronizacao;
    return true;
}

function carregarUltimasPreferenciasSelects() {
    const lastComodo = localStorage.getItem('cq_last_comodo');
    const lastPrioridade = localStorage.getItem('cq_last_prioridade');
    if (lastComodo) {
        const sel = document.getElementById('selectComodo');
        if (sel) sel.value = lastComodo;
    }
    if (lastPrioridade) {
        const selP = document.getElementById('selectPrioridade');
        if (selP) selP.value = lastPrioridade;
    }
}

function abrirModalEdicao(id) {
    const missao = encontrarMissaoHoje(id);
    if (!missao) return;

    if (missao.status === 'Concluído') {
        mostrarNotificacao("Bloqueado", "Você não pode editar uma missão já concluída.", "aviso");
        return;
    }

    if (missao.estadoMissao === 'EmAndamento' || missao.status === 'Em Andamento') {
        mostrarNotificacao("Bloqueado", "Missão em andamento não pode ser editada. Finalize antes.", "aviso");
        return;
    }

    const elId = document.getElementById('editIdMissao');
    const elTituloOriginal = document.getElementById('editTituloOriginal');
    const elTitulo = document.getElementById('editInputTitulo');
    const elComodo = document.getElementById('editSelectComodo');
    const elTempo = document.getElementById('editInputTempoEstimado');
    const elPrioridade = document.getElementById('editSelectPrioridade');
    const elUnica = document.getElementById('editInputUnica');

    if (elId) elId.value = missao.id;
    if (elTituloOriginal) elTituloOriginal.value = missao.titulo;
    if (elTitulo) elTitulo.value = missao.titulo;
    if (elComodo) elComodo.value = missao.comodo;
    if (elTempo) elTempo.value = missao.tempoEstimado;
    if (elPrioridade) elPrioridade.value = missao.prioridade;
    if (elUnica) elUnica.checked = !!missao.missaoUnica;

    const modal = document.getElementById('modalEditarMissao');
    if (modal) modal.classList.remove('hidden');
}

function fecharModalEdicao() {
    const modal = document.getElementById('modalEditarMissao');
    if (modal) modal.classList.add('hidden');
}

async function salvarEdicaoMissao(event) {
    event.preventDefault();
    const btn = document.getElementById('btnSalvarEdicao');
    if (btn && btn.disabled) return;

    const id = document.getElementById('editIdMissao').value;
    const tituloOriginal = document.getElementById('editTituloOriginal').value;
    const missao = encontrarMissaoHoje(id);
    if (!missao) return;

    // Missao em andamento nao pode ser editada (o botao ja fica oculto,
    // isto e a trava caso o modal seja aberto por outro caminho).
    if (missao.estadoMissao === 'EmAndamento' || missao.status === 'Em Andamento') {
        mostrarNotificacao("Bloqueado", "Missão em andamento não pode ser editada. Finalize antes.", "aviso");
        fecharModalEdicao();
        return;
    }

    const tituloNovo = document.getElementById('editInputTitulo').value.trim();
    const comodoNovo = document.getElementById('editSelectComodo').value;
    const tempoNovo = parseInt(document.getElementById('editInputTempoEstimado').value, 10);
    const prioridadeNova = document.getElementById('editSelectPrioridade').value;

    missao.titulo = tituloNovo;
    missao.comodo = comodoNovo;
    missao.tempoEstimado = tempoNovo;
    missao.prioridade = prioridadeNova;
    
    const elUnica = document.getElementById('editInputUnica');
    if (elUnica) missao.missaoUnica = elUnica.checked;

    salvarDadosLocalStorage();
    renderizarVisaoAtual();

    botaoSalvando(btn, true);
    const resposta = await sincronizarComServidorEmSegundoPlano('editarMissao', {
        id: missao.id,
        tituloOriginal: tituloOriginal,
        titulo: tituloNovo,
        comodo: comodoNovo,
        tempoEstimado: tempoNovo,
        prioridade: prioridadeNova
    });
    botaoSalvando(btn, false);
    fecharModalEdicao();
    if (!resposta || resposta.status !== 'success') {
        mostrarNotificacao("Atenção", "Alterações salvas na tela, mas a planilha não confirmou. Recarregue depois.", "aviso", 4000);
    }
}

function iniciarMissao(id) {
    if (!estadoPonto.trabalhando) {
        mostrarNotificacao("Atenção", "Você está de folga! Bata o ponto para iniciar.", "aviso");
        return;
    }

    const missao = encontrarMissaoHoje(id);

    // Ja existe uma missao rodando: nao inicia outra sem finalizar a primeira.
    if (missao && !(missao.estadoMissao === 'EmAndamento' || missao.status === 'Em Andamento')) {
        const rodando = missoes.find(m => m.estadoMissao === 'EmAndamento' && m.tempoInicioMs && String(m.id) !== String(id));
        if (rodando) {
            mostrarNotificacao("Missão em andamento", `Finalize "${rodando.titulo}" antes de iniciar outra.`, "aviso", 4000);
            return;
        }
    }

    if (missao) {
        const dataAtual = new Date();
        const horaInicioExata = String(dataAtual.getHours()).padStart(2, '0') + ":" + String(dataAtual.getMinutes()).padStart(2, '0') + ":" + String(dataAtual.getSeconds()).padStart(2, '0');

        missao.estadoMissao = 'EmAndamento';
        missao.status = 'Em Andamento';
        missao.statusEm = Date.now();
        missao.tempoInicioMs = dataAtual.getTime();
        missao.horaInicioStr = String(dataAtual.getHours()).padStart(2, '0') + ":" + String(dataAtual.getMinutes()).padStart(2, '0');
        
        salvarDadosLocalStorage();
        renderizarVisaoAtual();

        // A missao em andamento fica em primeiro: rola a fila de volta
        // para o topo para ele ver a missao iniciando, mesmo se estava
        // la no fim da lista.
        const secaoFila = document.getElementById('secaoFilaMissoes');
        if (secaoFila) secaoFila.scrollTo({ top: 0, behavior: 'smooth' });

        mostrarNotificacao("Missão Iniciada", `Cronômetro rodando para: ${missao.titulo}`, "sucesso", 2000);

        sincronizarComServidorEmSegundoPlano('atualizarEstadoMissao', { id: missao.id, estadoMissao: 'EmAndamento', horaExata: horaInicioExata });
    }
}

function concluirMissao(id) {
    // Encerra pelo card. Se a missao esta PENDENTE (esqueceu de clicar em
    // Iniciar), abre o ajuste de tempo para informar o inicio real.
    const alvo = encontrarMissaoHoje(id);
    if (alvo && !(alvo.estadoMissao === 'EmAndamento' || alvo.status === 'Em Andamento')) {
        abrirAjusteTempo(id);
        return;
    }

    if (!estadoPonto.trabalhando) {
        mostrarNotificacao("Atenção", "Você está de folga!", "aviso");
        return;
    }

    const missao = encontrarMissaoHoje(id);
    if (!missao) return;

    const dataAtual = new Date();
    const horaTerminoExata = String(dataAtual.getHours()).padStart(2, '0') + ":" + String(dataAtual.getMinutes()).padStart(2, '0') + ":" + String(dataAtual.getSeconds()).padStart(2, '0');

    let horaInicioExata = missao.horaInicioStr || "";
    if (missao.tempoInicioMs) {
        const dInicio = new Date(missao.tempoInicioMs);
        horaInicioExata = String(dInicio.getHours()).padStart(2, '0') + ":" + String(dInicio.getMinutes()).padStart(2, '0') + ":" + String(dInicio.getSeconds()).padStart(2, '0');
    }

    if (missao.tempoInicioMs) {
        const diffMin = Math.round((dataAtual.getTime() - missao.tempoInicioMs) / 60000);
        missao.tempoRealMin = diffMin > 0 ? diffMin : 1;
        missao.duracaoSeg = Math.max(1, Math.round((dataAtual.getTime() - missao.tempoInicioMs) / 1000));
    } else {
        missao.tempoRealMin = missao.tempoEstimado;
    }

    missao.status = 'Concluído';
    missao.estadoMissao = 'Concluído';
    missao.statusEm = Date.now();
    missao.tempoInicioMs = null;
    missao.horaInicioStr = null;
    contadorConcluidas++;

    salvarDadosLocalStorage();
    persistirMissoesAgora();
    renderizarVisaoAtual();

    const hojeStr = obterDataHojeStr();
    const aindaPendentes = missoes.some(m => {
        if (m.data && m.data !== hojeStr) return false;
        const st = (m.status || '').trim();
        return st !== 'Concluído' && st !== 'Cancelado';
    });

    const resComodo = resumoComodoHoje(missao.comodo);
    if (!aindaPendentes) {
        mostrarNotificacao("🏆 Dia Zerado!", "Todas as missões de hoje foram cumpridas. Parabéns e bom descanso!", "vitoria", 4500);
    } else if (resComodo.completo) {
        mostrarNotificacao("🎉 Parabéns!", "Todas as tarefas de " + missao.comodo + " concluídas hoje!", "vitoria", 4000);
    } else {
        mostrarNotificacao("Missão Concluída!", "Tarefa finalizada com sucesso.", "sucesso", 2500);
    }

    sincronizarComServidorEmSegundoPlano('concluirMissao', { 
        id: missao.id,
        titulo: missao.titulo,
        horaInicio: horaInicioExata,
        horaExata: horaTerminoExata,
        tempoEst: missao.tempoEstimado
    }).then(() => verificarConquistasEmSegundoPlano());
}

// =====================================================================
// AJUSTE DE TEMPO DA MISSAO
// Corrige Hora de Inicio / Hora de Termino de uma missao de hoje (o caso
// de esquecer de clicar em Iniciar). Sugere minimo / medio / maximo a
// partir do historico e da janela livre do turno, e grava na planilha.
// =====================================================================
let ajusteTempoAtual = null;

function hhmmParaMin(txt) {
    const m = String(txt || '').trim().match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
    if (!m) return null;
    return parseInt(m[1], 10) * 60 + parseInt(m[2], 10) + (parseInt(m[3] || '0', 10) / 60);
}

// Segundos desde a meia-noite de uma hora "HH:MM" ou "HH:MM:SS".
// Tempo de referencia da missao na aba "Missões": o Tempo Médio (min) calculado
// pela planilha. Sem ele (missao nunca concluida, formula devolve "-"), usa o estimado.
function tempoReferenciaMissao(missao) {
    const medio = parseFloat(String(missao.tempoMedio !== undefined ? missao.tempoMedio : '').replace(',', '.'));
    if (Number.isFinite(medio) && medio > 0) return Math.round(medio);
    const est = parseFloat(String(missao.tempoEstimado !== undefined ? missao.tempoEstimado : '').replace(',', '.'));
    return Number.isFinite(est) && est > 0 ? Math.round(est) : 15;
}

function horaParaSegundos(txt) {
    const m = String(txt || '').trim().match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
    if (!m) return null;
    return parseInt(m[1], 10) * 3600 + parseInt(m[2], 10) * 60 + parseInt(m[3] || '0', 10);
}

function segundosParaHora(seg) {
    const t = Math.round(seg || 0);
    return String(Math.floor(t / 3600) % 24).padStart(2, '0') + ':' +
           String(Math.floor((t % 3600) / 60)).padStart(2, '0') + ':' +
           String(t % 60).padStart(2, '0');
}

function minParaHHMM(min) {
    const total = Math.round(min);
    return String(Math.floor(total / 60) % 24).padStart(2, '0') + ':' + String(total % 60).padStart(2, '0');
}

function minParaHHMMSS(min) {
    const total = Math.round((min || 0) * 60);
    return String(Math.floor(total / 3600)).padStart(2, '0') + ':' +
           String(Math.floor((total % 3600) / 60)).padStart(2, '0') + ':' +
           String(total % 60).padStart(2, '0');
}

// Estatisticas do historico daquele titulo: min / medio / max do tempo real.
function estatisticasDaMissao(missao) {
    const titulo = String(missao.titulo || '').trim().toLowerCase();
    const reais = [];
    missoes.forEach(m => {
        if (String(m.titulo || '').trim().toLowerCase() !== titulo) return;
        if (String(m.id) === String(missao.id) && m.data === missao.data) return;
        if ((m.status || '').trim() !== 'Concluído') return;
        const seg = duracaoSegDaMissao(m);
        if (seg > 0) reais.push(seg / 60);
    });
    const estimado = parseFloat(missao.tempoEstimado) || 0;
    const medioPlanilha = parseFloat(missao.tempoMedio);
    let media = reais.length ? reais.reduce((a, b) => a + b, 0) / reais.length : null;
    if (media === null && Number.isFinite(medioPlanilha) && medioPlanilha > 0) media = medioPlanilha;
    if (media === null) media = estimado || 5;
    const minimo = reais.length ? Math.min.apply(null, reais) : Math.max(1, Math.round(media * 0.5));
    const maximo = reais.length ? Math.max.apply(null, reais) : Math.round(media * 2);
    return { minimo: Math.max(1, Math.round(minimo)), media: Math.round(media), maximo: Math.max(1, Math.round(maximo)), execucoes: reais.length, estimado };
}

// Janela em que a missao pode ter acontecido hoje:
// nao antes do inicio do turno, nao antes da ultima missao finalizada,
// e nao depois de agora.
function janelaDaMissao(missao) {
    const agora = new Date();
    const agoraSeg = agora.getHours() * 3600 + agora.getMinutes() * 60 + agora.getSeconds();
    let pisoSeg = 0;
    let ultimaFimSeg = null;
    let ultimaTitulo = '';
    if (estadoPonto.inicioTurnoMs) {
        const d = new Date(estadoPonto.inicioTurnoMs);
        pisoSeg = Math.max(pisoSeg, d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds());
    }
    const hojeStr = obterDataHojeStr();
    missoes.forEach(m => {
        if (m.data && m.data !== hojeStr) return;
        if (String(m.id) === String(missao.id)) return;
        if ((m.status || '').trim() !== 'Concluído') return;
        const fim = horaParaSegundos(m['Hora de Término'] || m.horaFim);
        if (fim !== null && fim >= pisoSeg) {
            if (ultimaFimSeg === null || fim > ultimaFimSeg) {
                ultimaFimSeg = fim;
                ultimaTitulo = m.titulo || '';
            }
            pisoSeg = Math.max(pisoSeg, fim);
        }
    });
    // tetoSeg e' recalculado na hora de validar (o modal pode ficar aberto).
    return {
        pisoSeg: Math.ceil(pisoSeg),
        tetoSeg: agoraSeg,
        ultimaFimSeg: ultimaFimSeg,
        ultimaTitulo: ultimaTitulo
    };
}

function abrirAjusteTempo(id) {
    const missao = encontrarMissaoHoje(id);
    if (!missao) return;
    if ((missao.status || '').trim() === 'Concluído') {
        mostrarNotificacao("Atenção", "Missão já concluída. O tempo dela já está na planilha.", "aviso", 3000);
        return;
    }
    const stats = estatisticasDaMissao(missao);
    const janela = janelaDaMissao(missao);
    const maxDuracaoSeg = Math.max(60, janela.tetoSeg - janela.pisoSeg);

    // Sugestao: termina agora e comeca a media antes, respeitando a janela.
    const duracaoSugeridaSeg = Math.min(stats.media * 60, maxDuracaoSeg);
    const inicioSugeridoSeg = Math.max(janela.pisoSeg, janela.tetoSeg - duracaoSugeridaSeg);

    ajusteTempoAtual = { missao, stats, janela };

    const elTitulo = document.getElementById('ajusteTempoTitulo');
    const elSub = document.getElementById('ajusteTempoSub');
    const elIni = document.getElementById('ajusteTempoInicio');
    const elFim = document.getElementById('ajusteTempoFim');
    const elDur = document.getElementById('ajusteTempoDuracao');
    const elInfo = document.getElementById('ajusteTempoInfo');
    const elDica = document.getElementById('ajusteTempoDica');

    if (elTitulo) elTitulo.innerText = missao.titulo;
    if (elSub) elSub.innerText = `${missao.comodo} • ID ${missao.id} • tempo estimado ${missao.tempoEstimado} min`;
    if (elIni) elIni.value = segundosParaHora(inicioSugeridoSeg);
    if (elFim) elFim.value = segundosParaHora(inicioSugeridoSeg + duracaoSugeridaSeg);
    if (elDur) elDur.value = fmtMinDuracao(duracaoSugeridaSeg);

    if (elInfo) {
        elInfo.innerHTML = `
            <div class="grid grid-cols-3 gap-2 font-mono-code text-center">
                <div class="bg-[#090614] border border-emerald-500/30 rounded-lg py-1.5"><div class="text-[9px] text-purple-300/60 uppercase">Mínimo</div><div class="text-sm font-black text-emerald-300">${stats.minimo} min</div></div>
                <div class="bg-[#090614] border border-indigo-500/30 rounded-lg py-1.5"><div class="text-[9px] text-purple-300/60 uppercase">Médio</div><div class="text-sm font-black text-indigo-300">${stats.media} min</div></div>
                <div class="bg-[#090614] border border-amber-500/30 rounded-lg py-1.5"><div class="text-[9px] text-purple-300/60 uppercase">Máximo</div><div class="text-sm font-black text-amber-300">${stats.maximo} min</div></div>
            </div>
            <p class="text-[10px] text-purple-300/60 font-mono-code mt-2">Base: ${stats.execucoes} execução(ões) registrada(s).</p>
            <p class="text-[10px] font-mono-code mt-1">${janela.ultimaFimSeg !== null
                ? `Última missão ("${escHtml(janela.ultimaTitulo)}") terminou às <span class="text-amber-300 font-bold">${segundosParaHora(janela.ultimaFimSeg)}</span> — o início não pode ser antes disso.`
                : `Sem missão concluída antes desta hoje; início permitido desde <span class="text-amber-300 font-bold">${segundosParaHora(janela.pisoSeg)}</span>.`}
            </p>
        `;
    }
    if (elDica) { elDica.innerText = ''; elDica.className = 'hidden'; }

    const modal = document.getElementById('modalAjusteTempo');
    if (modal) modal.classList.remove('hidden');
    atualizarAjusteTempo();
}

function fecharAjusteTempo() {
    const modal = document.getElementById('modalAjusteTempo');
    if (modal) modal.classList.add('hidden');
    ajusteTempoAtual = null;
}

// Recalcula duracao, validade e avisos a cada mudanca nos campos.
function atualizarAjusteTempo() {
    if (!ajusteTempoAtual) return;
    const { stats, janela } = ajusteTempoAtual;
    const elIni = document.getElementById('ajusteTempoInicio');
    const elFim = document.getElementById('ajusteTempoFim');
    const elDur = document.getElementById('ajusteTempoDuracao');
    const elDica = document.getElementById('ajusteTempoDica');
    const btn = document.getElementById('btnSalvarAjusteTempo');
    if (!elIni || !elFim || !elDur || !elDica) return;

    const ini = horaParaSegundos(elIni.value);
    const fim = horaParaSegundos(elFim.value);
    const durSeg = (ini !== null && fim !== null && fim > ini) ? (fim - ini) : null;
    // Duracao em MINUTOS com precisao de segundos: 1 min 30 s -> "1.50".
    if (durSeg !== null && document.activeElement !== elDur) elDur.value = fmtMinDuracao(durSeg);

    let erro = '';
    if (ini === null) erro = 'Informe a hora de início (HH:MM:SS).';
    else if (fim === null) erro = 'Informe a hora de término (HH:MM:SS).';
    else if (fim <= ini) erro = 'O término tem que ser depois do início.';
    else if (ini < janela.pisoSeg) erro = `O início não pode ser antes de ${segundosParaHora(janela.pisoSeg)} (última missão finalizada / início do turno).`;
    else {
        // "Agora" e' lido a cada validacao: se o modal ficou aberto 1 min,
        // o limite andou junto e 16:05:30 continua valido.
        const agora = new Date();
        const agoraSeg = agora.getHours() * 3600 + agora.getMinutes() * 60 + agora.getSeconds();
        janela.tetoSeg = agoraSeg;
        if (fim > agoraSeg + 1) erro = `O término não pode passar de agora (${segundosParaHora(agoraSeg)}).`;
    }

    if (erro) {
        elDica.innerText = erro;
        elDica.className = 'text-[11px] font-mono-code text-rose-400 bg-rose-950/30 border border-rose-900/50 rounded-lg px-3 py-2';
        if (btn) btn.disabled = true;
        return;
    }

    if (btn) btn.disabled = false;
    const durMin = durSeg / 60;
    let aviso = `Duração: ${fmtHMS(durSeg)} (${fmtMinDuracao(durSeg)} min) · média ${stats.media} min.`;
    if (durMin < stats.media) aviso += ` Abaixo da média — ganho de ${Math.round(stats.media - durMin)} min.`;
    else if (durMin > stats.media) aviso += ` Acima da média — ${Math.round(durMin - stats.media)} min a mais.`;
    if (durMin > stats.maximo) aviso += ` Passa do máximo já registrado (${stats.maximo} min).`;
    elDica.innerText = aviso;
    elDica.className = 'text-[11px] font-mono-code text-emerald-300 bg-emerald-950/25 border border-emerald-900/50 rounded-lg px-3 py-2';
}

// Alterar a duracao move a hora de inicio (mantendo o termino).
// Duracao em minutos para o campo do modal: 1 min 30 s -> "1.5".
// Segundos sempre com duas casas (o campo aceita decimal, nunca "#,#").
function fmtMinDuracao(seg) {
    const m = Math.max(0, seg || 0) / 60;
    return (Math.round(m * 100) / 100).toFixed(2);
}

function ajustarDuracaoManual() {
    if (!ajusteTempoAtual) return;
    const elDur = document.getElementById('ajusteTempoDuracao');
    const elIni = document.getElementById('ajusteTempoInicio');
    const elFim = document.getElementById('ajusteTempoFim');
    if (!elDur || !elIni || !elFim) return;
    // Duracao digitada em MINUTOS, com segundos como decimal: 1.5 = 1 min 30 s.
    const dur = parseFloat(String(elDur.value).replace(',', '.'));
    const fim = horaParaSegundos(elFim.value);
    if (!Number.isFinite(dur) || dur <= 0 || fim === null) return;
    const ini = Math.max(0, fim - Math.round(dur * 60));
    elIni.value = segundosParaHora(ini);
    atualizarAjusteTempo();
}

async function salvarAjusteTempo() {
    if (!ajusteTempoAtual) return;
    const missao = ajusteTempoAtual.missao;
    const ini = horaParaSegundos(document.getElementById('ajusteTempoInicio').value);
    const fim = horaParaSegundos(document.getElementById('ajusteTempoFim').value);
    if (ini === null || fim === null || fim <= ini) return;

    const durSeg = Math.round(fim - ini);
    const durMin = Math.max(1, Math.round(durSeg / 60));
    const horaInicio = segundosParaHora(ini);
    const horaFim = segundosParaHora(fim);
    const hojeStr = obterDataHojeStr();

    const alvo = missoes.find(m => String(m.id) === String(missao.id) && (!m.data || m.data === hojeStr));
    if (alvo) {
        alvo.status = 'Concluído';
        alvo.estadoMissao = 'Concluído';
        alvo.statusEm = Date.now();
        alvo['Hora de Início'] = horaInicio;
        alvo['Hora de Término'] = horaFim;
        alvo.tempoRealMin = durSeg / 60;
        alvo.duracaoSeg = durSeg;
        alvo.tempoInicioMs = null;
        alvo.horaInicioStr = null;
    }
    contadorConcluidas++;

    salvarDadosLocalStorage();
    persistirMissoesAgora();
    renderizarVisaoAtual();

    const btn = document.getElementById('btnSalvarAjusteTempo');
    botaoSalvando(btn, true);
    let gravou = true;
    try {
        await chamarAPI(API_URL, {
            method: 'POST',
            body: JSON.stringify({
                acao: 'ajustarTempoMissao',
                id: missao.id,
                data: hojeStr,
                titulo: missao.titulo,
                horaInicio: horaInicio,
                horaFim: horaFim
            })
        });
    } catch (err) {
        gravou = false;
        console.warn('Falha ao gravar ajuste de tempo:', err);
    }
    botaoSalvando(btn, false);
    fecharAjusteTempo();
    if (gravou) {
        mostrarNotificacao("Tempo ajustado", `"${missao.titulo}" concluída em ${fmtHMS(durSeg)} (${horaInicio} → ${horaFim}). Tempo ocioso recalculado.`, "sucesso", 4000);
    } else {
        mostrarNotificacao("Atenção", "Salvo na tela, mas a planilha não confirmou. Recarregue depois.", "aviso", 4000);
    }
    atualizarOcioso();
}

function alternarNaoFazerHoje(id) {
    const missao = encontrarMissaoHoje(id);
    if (missao) {
        missao.status = 'Cancelado';
        missao.estadoMissao = 'Cancelado';
        missao.statusEm = Date.now();
        missao.tempoInicioMs = null;
        missao.horaInicioStr = null;
        
        salvarDadosLocalStorage();
        persistirMissoesAgora();
        renderizarVisaoAtual();
        mostrarNotificacao("Cancelado", "Missão cancelada para hoje.", "atencao", 2000);

        sincronizarComServidorEmSegundoPlano('atualizarEstadoMissao', { id: missao.id, estadoMissao: 'Cancelado' });
    }
}

function excluirMissao(id) {
    const hojeStr = obterDataHojeStr();
    missoes = missoes.filter(m => !(String(m.id) === String(id) && String(m.data || hojeStr) === hojeStr));
    salvarDadosLocalStorage();
    renderizarVisaoAtual();
    mostrarNotificacao("Excluído", "Missão removida.", "atencao", 2000);
    sincronizarComServidorEmSegundoPlano('excluirMissao', { id });
}

function getIconeComodo(comodo) {
    switch (comodo) {
        case 'Quarto': return 'fa-bed';
        case 'Banheiro': return 'fa-sink';
        case 'Corredor': return 'fa-road';
        case 'Cozinha': return 'fa-utensils';
        case 'Sala': return 'fa-tv';
        case 'Lavanderia': return 'fa-shirt';
        case 'Quintal': return 'fa-tree';
        default: return 'fa-broom';
    }
}

// Reavalia as conquistas depois de concluir uma missao e avisa se alguma foi desbloqueada.
async function verificarConquistasEmSegundoPlano() {
    try {
        const resp = await chamarAPI(API_URL + '?conquistas=1', { method: 'GET', redirect: 'follow' });
        const json = await resp.json();
        if (json && json.status === 'success') {
            conquistas = json.conquistas || conquistas;
            conquistasCarregadas = true;
            anunciarNovasConquistas(json.novas);
            if (visaoAtual === 'trofeus') renderizarTrofeus();
        }
    } catch (e) { /* silencioso: nao atrapalha o fluxo da missao */ }
}

function renderizarVisaoAtual() {
    if (visaoAtual === 'fila') {
        renderizarMissoes();
    } else if (visaoAtual === 'historico') {
        renderizarHistoricoGeral();
    }
    atualizarEstatisticasGerais();
}

function renderizarMissoes() {
    const container = document.getElementById('listaMissoesContainer');
    if (!container) return;

    const hojeStr = obterDataHojeStr();

    const fComodo = document.getElementById('filtroFilaComodo') ? document.getElementById('filtroFilaComodo').value : 'TODOS';
    const fPrioridade = document.getElementById('filtroFilaPrioridade') ? document.getElementById('filtroFilaPrioridade').value : 'TODOS';

    const missoesAtivas = missoes.filter(m => {
        if (m.data && m.data !== hojeStr) return false;
        const stAtual = (m.status || '').trim();
        if (stAtual === 'Concluído' || stAtual === 'Cancelado') return false;
        if (fComodo !== 'TODOS' && m.comodo !== fComodo) return false;
        if (fPrioridade !== 'TODOS' && m.prioridade !== fPrioridade) return false;
        return true;
    });

    const pesoPrioridade = { 'Alta': 1, 'Média': 2, 'Baixa': 3 };
    missoesAtivas.sort((a, b) => {
        const aEmAndamento = (a.estadoMissao === 'EmAndamento' || a.status === 'Em Andamento') ? 0 : 1;
        const bEmAndamento = (b.estadoMissao === 'EmAndamento' || b.status === 'Em Andamento') ? 0 : 1;
        if (aEmAndamento !== bEmAndamento) return aEmAndamento - bEmAndamento;
        // A ordem vem da coluna "Ordem" da aba Missões (modal Ordem).
        // Sem ordem definida (0), cai na prioridade de sempre.
        const oa = parseInt(a.ordem, 10) || 0;
        const ob = parseInt(b.ordem, 10) || 0;
        if (oa > 0 && ob > 0 && oa !== ob) return oa - ob;
        if (oa > 0 && ob === 0) return -1;
        if (oa === 0 && ob > 0) return 1;
        return (pesoPrioridade[a.prioridade] || 2) - (pesoPrioridade[b.prioridade] || 2);
    });

    if (missoesAtivas.length === 0 && fComodo !== 'TODOS' && resumoComodoHoje(fComodo).completo) {
        const rc = resumoComodoHoje(fComodo);
        const ganho = rc.prev - rc.real;
        const ganhoTxt = ganho >= 0 ? '+' + fmtMin(ganho) : '-' + fmtMin(-ganho);
        const cancTxt = rc.canceladas > 0 ? `<p class="text-[11px] text-purple-300/70 font-mono-code">${rc.canceladas} ${rc.canceladas === 1 ? 'missão pulada' : 'missões puladas'} hoje</p>` : '';
        container.innerHTML = `
            <div class="card-vitoria-dia relative overflow-hidden bg-gradient-to-br from-[#1b1438] via-[#17112d] to-[#111c2b] border border-emerald-400/40 p-8 rounded-2xl text-center space-y-4">
                <div class="vitoria-brilho"></div>
                <div class="relative inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-emerald-500/15 border border-emerald-400/50 text-emerald-300 shadow-lg shadow-emerald-500/20 trofeu-flutuar">
                    <i class="fa-solid fa-circle-check text-3xl"></i>
                </div>
                <div class="relative space-y-1.5">
                    <h3 class="text-lg font-black uppercase tracking-wider text-white">Parabéns! ${fComodo} concluído</h3>
                    <p class="text-xs text-purple-200/80 max-w-md mx-auto leading-relaxed">Todas as tarefas de ${fComodo} de hoje estão feitas.</p>
                    ${cancTxt}
                </div>
                <div class="relative grid grid-cols-4 gap-2 max-w-lg mx-auto pt-1 font-mono-code">
                    <div class="bg-[#090614]/80 border border-emerald-500/30 rounded-xl px-2 py-2"><div class="text-[10px] text-purple-300/60 uppercase">Concluídas</div><div class="text-sm font-black text-emerald-400">${rc.concluidas}</div></div>
                    <div class="bg-[#090614]/80 border border-indigo-500/30 rounded-xl px-2 py-2"><div class="text-[10px] text-purple-300/60 uppercase">Previsto</div><div class="text-sm font-black text-indigo-300">${fmtMin(rc.prev)}</div></div>
                    <div class="bg-[#090614]/80 border border-purple-500/30 rounded-xl px-2 py-2"><div class="text-[10px] text-purple-300/60 uppercase">Real</div><div class="text-sm font-black text-purple-200">${fmtMin(rc.real)}</div></div>
                    <div class="bg-[#090614]/80 border border-amber-500/30 rounded-xl px-2 py-2"><div class="text-[10px] text-purple-300/60 uppercase">Saldo</div><div class="text-sm font-black text-amber-300">${ganhoTxt}</div></div>
                </div>
            </div>
        `;
        return;
    }

    if (missoesAtivas.length === 0) {
        const missoesHoje = missoes.filter(m => !m.data || m.data === hojeStr);
        const totalPendentesHoje = missoesHoje.filter(m => {
            const st = (m.status || '').trim();
            return st !== 'Concluído' && st !== 'Cancelado';
        }).length;
        const concluidasHoje = missoesHoje.filter(m => (m.status || '').trim() === 'Concluído');
        const totalCanceladasHoje = missoesHoje.filter(m => (m.status || '').trim() === 'Cancelado').length;

        if (totalPendentesHoje === 0 && concluidasHoje.length > 0) {
            let tempoGanhoMin = 0;
            let tempoTotalMin = 0;
            concluidasHoje.forEach(m => {
                const est = parseFloat(m.tempoEstimado) || 0;
                const real = m.tempoRealMin || est;
                tempoTotalMin += real;
                if (est - real > 0) tempoGanhoMin += (est - real);
            });

            // Puladas contam como feitas: 30 feitas + 5 puladas de 35 = 100%.
            // Pulada fica de fora: só o que foi realmente feito conta no rank.
            const taxaConclusao = missoesHoje.length > 0 ? concluidasHoje.length / missoesHoje.length : 1;
            let rank = 'A';
            let rankCor = 'text-emerald-300 border-emerald-400/50 bg-emerald-500/15';
            if (taxaConclusao === 1 && tempoGanhoMin > 0) {
                rank = 'S';
                rankCor = 'text-amber-300 border-amber-400/60 bg-amber-500/20';
            } else if (totalCanceladasHoje > concluidasHoje.length) {
                rank = 'B';
                rankCor = 'text-purple-300 border-purple-400/50 bg-purple-500/15';
            }

            container.innerHTML = `
                <div class="card-vitoria-dia relative overflow-hidden bg-gradient-to-br from-[#1b1438] via-[#17112d] to-[#111c2b] border border-amber-400/40 p-8 rounded-2xl text-center space-y-4">
                    <div class="vitoria-brilho"></div>
                    <div class="relative inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-amber-500/15 border border-amber-400/50 text-amber-300 shadow-lg shadow-amber-500/20 trofeu-flutuar">
                        <i class="fa-solid fa-trophy text-3xl"></i>
                    </div>
                    <div class="relative space-y-1.5">
                        <div class="inline-flex items-center space-x-2 px-3 py-0.5 rounded-full border ${rankCor} text-[10px] font-bold font-mono-code uppercase tracking-widest">
                            <i class="fa-solid fa-star text-[9px]"></i>
                            <span>Rank do Dia: ${rank}</span>
                        </div>
                        <h3 class="text-lg font-black uppercase tracking-wider text-white">Dia Zerado! Missões Cumpridas</h3>
                        <p class="text-xs text-purple-200/80 max-w-md mx-auto leading-relaxed">
                            Valeu pelo esforço de hoje — casa em ordem e dever cumprido. Aproveite seu descanso!
                        </p>
                    </div>
                    <div class="relative grid grid-cols-3 gap-2 max-w-md mx-auto pt-1 font-mono-code">
                        <div class="bg-[#090614]/80 border border-emerald-500/30 rounded-xl px-3 py-2">
                            <div class="text-[10px] text-purple-300/60 uppercase">Concluídas</div>
                            <div class="text-sm font-black text-emerald-400">${concluidasHoje.length}</div>
                        </div>
                        <div class="bg-[#090614]/80 border border-amber-500/30 rounded-xl px-3 py-2">
                            <div class="text-[10px] text-purple-300/60 uppercase">Tempo Ganho</div>
                            <div class="text-sm font-black text-amber-300">+${fmtMin(tempoGanhoMin)}</div>
                        </div>
                        <div class="bg-[#090614]/80 border border-purple-500/30 rounded-xl px-3 py-2">
                            <div class="text-[10px] text-purple-300/60 uppercase">Tempo Ativo</div>
                            <div class="text-sm font-black text-purple-200">${fmtMin(tempoTotalMin)}</div>
                        </div>
                    </div>
                    <div class="relative flex justify-center gap-2 pt-1">
                        <button onclick="mudarVisaoPrincipal('historico')" class="px-3.5 py-1.5 rounded-xl text-xs font-mono-code bg-[#231a42] hover:bg-purple-900/50 text-purple-200 border border-purple-700/60 transition flex items-center space-x-1.5">
                            <i class="fa-solid fa-clock-rotate-left text-purple-400"></i>
                            <span>Ver Histórico</span>
                        </button>
                        <button onclick="abrirModalDuplicarRapido()" class="px-3.5 py-1.5 rounded-xl text-xs font-mono-code bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 border border-amber-400/40 transition flex items-center space-x-1.5">
                            <i class="fa-solid fa-plus text-amber-300"></i>
                            <span>Missão Extra</span>
                        </button>
                    </div>
                </div>
            `;
        } else if (totalPendentesHoje > 0) {
            container.innerHTML = `
                <div class="bg-[#17112d] border border-purple-900/50 p-8 rounded-2xl text-center space-y-2">
                    <i class="fa-solid fa-filter text-2xl text-purple-400/50"></i>
                    <p class="text-xs text-purple-200/70 font-mono-code">Nenhuma missão encontrada na fila com esses filtros.</p>
                </div>
            `;
        } else if (!estadoPonto.trabalhando) {
            container.innerHTML = `
                <div class="bg-[#17112d] border border-purple-900/50 p-8 rounded-2xl text-center space-y-2">
                    <i class="fa-solid fa-gamepad text-2xl text-purple-400/60"></i>
                    <p class="text-xs text-purple-200/80 font-mono-code">Bata o ponto no topo para iniciar as missões de hoje.</p>
                </div>
            `;
        } else {
            container.innerHTML = `
                <div class="bg-[#17112d] border border-purple-900/50 p-8 rounded-2xl text-center space-y-2">
                    <i class="fa-solid fa-check-double text-2xl text-purple-400/50"></i>
                    <p class="text-xs text-purple-200/70 font-mono-code">Nenhuma missão pendente para hoje.</p>
                </div>
            `;
        }
        return;
    }

    container.innerHTML = missoesAtivas.map(m => {
        let isUrgent = m.prioridade === 'Alta';
        let botoesAcao = '';
        let statusBadge = '';
        let emAndamento = m.estadoMissao === 'EmAndamento' || m.status === 'Em Andamento';

        let infoDinamicaInicioEPrevisao = '';
        if (emAndamento && m.tempoInicioMs) {
            let dataInicio = new Date(m.tempoInicioMs);
            let horaInicioFmt = m.horaInicioStr || (String(dataInicio.getHours()).padStart(2, '0') + ":" + String(dataInicio.getMinutes()).padStart(2, '0'));
            
            let dataTerminoPrev = new Date(m.tempoInicioMs + (m.tempoEstimado * 60000));
            let previsaoFmt = String(dataTerminoPrev.getHours()).padStart(2, '0') + ":" + String(dataTerminoPrev.getMinutes()).padStart(2, '0');

            infoDinamicaInicioEPrevisao = `
                <span class="bg-[#090614] text-emerald-400 px-2 py-0.5 rounded border border-emerald-500/30">
                    Início: ${horaInicioFmt}
                </span>
                <span class="bg-[#090614] text-indigo-300 px-2 py-0.5 rounded border border-indigo-500/30">
                    Previsão Término: ${previsaoFmt}
                </span>
            `;
        }

        if (!emAndamento) {
            statusBadge = '<span class="text-[9px] bg-purple-500/10 text-purple-300 border border-purple-500/30 px-1.5 py-0.5 rounded font-mono-code">PENDENTE</span>';
            botoesAcao = `
                <button onclick="abrirModalEdicao('${m.id}')" class="text-purple-300/50 hover:text-purple-300 px-2 py-2 text-xs transition" title="Editar">
                    <i class="fa-solid fa-pen"></i>
                </button>
                <button onclick="abrirAjusteTempo('${m.id}')" class="text-indigo-300/50 hover:text-indigo-300 px-2 py-2 text-xs transition" title="Ajustar tempo / marcar como feita">
                    <i class="fa-solid fa-clock-rotate-left"></i>
                </button>
                <button onclick="alternarNaoFazerHoje('${m.id}')" class="text-slate-400 hover:text-amber-400 px-2 py-2 text-xs transition" title="Não fazer hoje">
                    <i class="fa-solid fa-ban"></i>
                </button>
                <button onclick="iniciarMissao('${m.id}')" class="bg-purple-600 hover:bg-purple-500 text-white px-3 py-2 rounded-xl text-xs font-mono-code transition flex items-center space-x-1.5 shadow-md">
                    <i class="fa-solid fa-play"></i>
                    <span>Iniciar</span>
                </button>
            `;
        } else {
            statusBadge = '<span class="text-[9px] bg-amber-500/10 text-amber-400 border border-amber-500/30 px-1.5 py-0.5 rounded font-mono-code animate-pulse">EM ANDAMENTO</span>';
            // Missao em andamento nao pode ser editada: sem botao de edicao.
            botoesAcao = `
                <div class="flex items-center space-x-2 mr-2 font-mono-code text-xs text-amber-400 bg-[#090614] px-2.5 py-1 rounded-lg border border-amber-500/30">
                    <i class="fa-solid fa-stopwatch animate-spin"></i>
                    <span id="timer-missao-${m.id}">00:00:00</span>
                </div>
                <button onclick="abrirAjusteTempo('${m.id}')" class="text-indigo-300/60 hover:text-indigo-300 px-2 py-2 text-xs transition" title="Ajustar o tempo (esqueceu de iniciar?)">
                    <i class="fa-solid fa-clock-rotate-left"></i>
                </button>
                <button onclick="concluirMissao('${m.id}')" class="bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold px-3 py-2 rounded-xl text-xs font-mono-code transition flex items-center space-x-1.5 shadow-md">
                    <i class="fa-solid fa-check"></i>
                    <span>Finalizar</span>
                </button>
            `;
        }

        return `
            <div class="bg-[#17112d] border ${isUrgent && !emAndamento ? 'card-urgent border-amber-500/50' : 'border-purple-900/50'} p-4 rounded-xl flex items-center justify-between hover:border-purple-500/50 transition">
                <div class="flex items-start space-x-3.5">
                    <div class="w-10 h-10 rounded-xl bg-[#231a42] border border-purple-800/60 flex items-center justify-center text-purple-400 mt-0.5 font-bold">
                        <i class="fa-solid ${getIconeComodo(m.comodo)}"></i>
                    </div>
                    <div>
                        <div class="flex items-center space-x-2">
                            <h4 class="font-bold text-sm text-white">${m.titulo}</h4>
                            ${statusBadge}
                            ${m.missaoUnica ? '<span class="text-[9px] bg-indigo-500/10 text-indigo-300 border border-indigo-500/30 px-1.5 py-0.5 rounded font-mono-code">ÚNICA</span>' : ''}
                        </div>
                        <p class="text-xs text-purple-300/70 mt-0.5">${m.comodo} • ID: ${m.id}</p>
                        
                        <div class="flex flex-wrap items-center gap-1.5 mt-2 font-mono-code text-[10px]">
                            <span class="bg-[#090614] text-purple-300 px-2 py-0.5 rounded border border-purple-900/60">
                                Prioridade: ${m.prioridade}
                            </span>
                            <span class="bg-[#090614] text-purple-200 px-2 py-0.5 rounded border border-purple-900/60">
                                tempo missão: ${m.tempoEstimado} min
                            </span>
                            ${infoDinamicaInicioEPrevisao}
                            <span id="aviso-atraso-${m.id}" class="hidden bg-red-950/40 text-red-400 px-2 py-0.5 rounded border border-red-900/60 animate-pulse font-bold">
                                ⚠️ ATRASADO
                            </span>
                        </div>
                    </div>
                </div>

                <div class="flex items-center space-x-2">
                    ${botoesAcao}
                    <button onclick="excluirMissao('${m.id}')" class="text-purple-300/40 hover:text-red-400 px-2 py-2 text-xs transition" title="Excluir">
                        <i class="fa-solid fa-trash"></i>
                    </button>
                </div>
            </div>
        `;
    }).join('');
}

function renderizarHistoricoGeral() {
    const container = document.getElementById('listaHistoricoContainer');
    if (!container) return;

    const fComodo = document.getElementById('filtroHistoricoComodo').value;
    const fStatus = document.getElementById('filtroHistoricoStatus').value;
    const inputDataVal = document.getElementById('filtroHistoricoData').value; 

    // A data da missao pode chegar em formatos diferentes ("11/11/2026",
    // serial do Sheets, ISO, ou com hora junto). normalizarDataDeMissao
    // padroniza tudo em DD/MM/AAAA antes de comparar, senao o filtro por
    // data nao trazia todas as linhas.
    let fDataFormatted = '';
    if (inputDataVal) {
        const [ano, mes, dia] = inputDataVal.split('-');
        fDataFormatted = `${dia}/${mes}/${ano}`;
    }

    const dataDe = m => normalizarDataDeMissao(m && m.data);

    let filtradas = missoes.filter(m => {
        if (fComodo !== 'TODOS' && m.comodo !== fComodo) return false;
        const st = (m.status || 'Pendente').trim();
        if (fStatus !== 'TODOS' && st !== fStatus) return false;
        if (fDataFormatted !== '' && dataDe(m) !== fDataFormatted) return false;
        return true;
    });

    // Mais recente primeiro (por data, depois por ID/linha)
    const msDe = m => { const d = dataDe(m).split('/'); return d.length === 3 ? new Date(+d[2], +d[1] - 1, +d[0]).getTime() : 0; };
    filtradas.sort((a, b) => (msDe(b) - msDe(a)) || ((parseInt(b.id, 10) || 0) - (parseInt(a.id, 10) || 0)));

    if (filtradas.length === 0) {
        container.innerHTML = `
            <div class="bg-[#17112d] border border-purple-900/50 p-8 rounded-2xl text-center space-y-2">
                <i class="fa-solid fa-filter-circle-xmark text-2xl text-purple-400/50"></i>
                <p class="text-xs text-purple-200/70 font-mono-code">Nenhum registro encontrado com esses filtros.</p>
            </div>
        `;
        return;
    }

    container.innerHTML = filtradas.map(m => {
        const st = (m.status || 'Pendente').trim();
        let corStatus = 'text-purple-300 bg-purple-500/10 border-purple-500/30';
        if (st === 'Concluído') corStatus = 'text-emerald-400 bg-emerald-500/10 border-emerald-500/30';
        if (st === 'Cancelado') corStatus = 'text-red-400 bg-red-500/10 border-red-500/30';

        return `
            <div class="bg-[#17112d] border border-purple-900/50 p-3.5 rounded-xl flex items-center justify-between">
                <div class="flex items-center space-x-3">
                    <div class="w-8 h-8 rounded-lg bg-[#231a42] border border-purple-800/60 flex items-center justify-center text-purple-400 font-bold text-xs">
                        <i class="fa-solid ${getIconeComodo(m.comodo)}"></i>
                    </div>
                    <div>
                        <div class="flex items-center space-x-2">
                            <h4 class="font-bold text-xs text-white">${m.titulo}</h4>
                            <span class="text-[9px] ${corStatus} border px-1.5 py-0.5 rounded font-mono-code">${st}</span>
                        </div>
                        <p class="text-[11px] text-purple-300/60 mt-0.5">${m.comodo} • Data: ${m.data || 'N/D'} • tempo missão: ${m.tempoEstimado} min</p>
                    </div>
                </div>
                <span class="text-[10px] font-mono-code text-purple-300/40">ID: ${m.id}</span>
            </div>
        `;
    }).join('');
}

function limparFiltroData() {
    const el = document.getElementById('filtroHistoricoData');
    if (el) {
        el.value = '';
        renderizarHistoricoGeral();
    }
}

// Converte qualquer data de missao para "DD/MM/AAAA".
// Aceita "11/11/2026", "2026-11-11", "11/11/2026 08:30", serial do Sheets (46327)
// e vazio (-> ""). E o que faz o filtro por data do historico trazer tudo.
function normalizarDataDeMissao(valor) {
    const bruto = String(valor == null ? '' : valor).trim();
    if (!bruto) return '';

    if (/^\d+(\.\d+)?$/.test(bruto)) {
        const serial = parseFloat(bruto);
        if (serial > 0 && serial < 100000) {
            const ms = Math.round((serial - 25559) * 86400 * 1000);
            const d = new Date(ms);
            if (!isNaN(d.getTime())) {
                return String(d.getUTCDate()).padStart(2, '0') + '/' +
                       String(d.getUTCMonth() + 1).padStart(2, '0') + '/' +
                       d.getUTCFullYear();
            }
        }
        return '';
    }

    const iso = bruto.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (iso) return `${iso[3]}/${iso[2]}/${iso[1]}`;

    const ptBr = bruto.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    if (ptBr) {
        return String(ptBr[1]).padStart(2, '0') + '/' + String(ptBr[2]).padStart(2, '0') + '/' + ptBr[3];
    }
    return '';
}

// =====================================================================
// ORDEM DE EXECUCAO DAS MISSOES
// A ordem fica na coluna "Ordem" da aba Missoes. As missoes do dia sao
// lancadas na ordem da planilha; com a coluna preenchida, o lancamento
// passa a respeitar essa ordem.
// =====================================================================
let ordemMissoes = [];   // copia de trabalho enquanto o modal esta aberto
let ordemSalvando = false;
let ordemMovida = null;   // ultima missao movida (destacada no modal)

function abrirModalOrdemMissoes() {
    const modal = document.getElementById('modalOrdemMissoes');
    if (!modal) return;
    const busca = document.getElementById('buscaOrdem');
    if (busca) busca.value = '';

    // Fonte: catalogo da aba Missoes (todas as cadastradas).
    const fonte = (catalogoMissoes && catalogoMissoes.length > 0) ? catalogoMissoes : missoes;
    // A ordem e a posicao da linha na aba "Missoes" (a mesma do lancamento).
    ordemMissoes = fonte
        .filter(m => m && m.titulo)
        .map(m => ({
            titulo: String(m.titulo || '').trim(),
            comodo: String(m.comodo || '').trim(),
            prioridade: m.prioridade || 'Média'
        }));

    ordemMovida = null;
    renderizarListaOrdem('');
    modal.classList.remove('hidden');
}

function fecharModalOrdemMissoes() {
    const modal = document.getElementById('modalOrdemMissoes');
    if (modal) modal.classList.add('hidden');
}

function filtrarListaOrdem() {
    const campo = document.getElementById('buscaOrdem');
    renderizarListaOrdem(campo ? campo.value : '');
}

function renderizarListaOrdem(termo) {
    const container = document.getElementById('listaOrdemMissoes');
    const contador = document.getElementById('contadorOrdem');
    if (!container) return;

    if (contador) contador.innerText = `${ordemMissoes.length} missão(ões) cadastrada(s)`;

    const lista = filtrarPorBusca(ordemMissoes, termo, ['titulo', 'comodo']);
    if (lista.length === 0) {
        container.innerHTML = '<p class="text-xs text-purple-300/50 text-center py-6">Nenhuma missão encontrada.</p>';
        return;
    }

    const corPrioridade = { 'Alta': 'text-amber-300 border-amber-500/40', 'Média': 'text-purple-300 border-purple-500/40', 'Baixa': 'text-slate-300 border-slate-500/40' };

    container.innerHTML = lista.map(m => {
        const pos = ordemMissoes.indexOf(m);
        const primeiro = pos === 0;
        const ultimo = pos === ordemMissoes.length - 1;
        const movida = !!ordemMovida && ordemMovida.titulo === m.titulo && ordemMovida.comodo === m.comodo;
        const classesCard = movida
            ? 'ordem-card-movida bg-[#1b1030] border-amber-400/80 ring-1 ring-amber-400/40'
            : 'bg-[#090614] border-purple-900/60';
        const classesNumero = movida
            ? 'bg-amber-400/20 border-amber-400/70 text-amber-300'
            : 'bg-[#231a42] border-purple-800/60 text-emerald-300';
        return `
            <div class="ordem-card flex items-center justify-between gap-3 border rounded-xl px-3 py-2 transition-all duration-300 ${classesCard}">
                <div class="flex items-center gap-3 min-w-0">
                    <span class="w-7 h-7 shrink-0 rounded-lg border flex items-center justify-center text-[11px] font-bold font-mono-code ${classesNumero}">${pos + 1}</span>
                    <div class="min-w-0">
                        <div class="text-xs font-bold text-white truncate">${escHtml(m.titulo)}</div>
                        <div class="text-[10px] text-purple-300/60 font-mono-code">${escHtml(m.comodo || 'Sem cômodo')} • <span class="${(corPrioridade[m.prioridade] || corPrioridade['Média']).split(' ')[0]}">${escHtml(m.prioridade || 'Média')}</span></div>
                    </div>
                </div>
                <div class="flex items-center space-x-1 shrink-0">
                    <button onclick="moverMissaoOrdem(${pos}, -1)" ${primeiro ? 'disabled' : ''} class="w-7 h-7 rounded-lg bg-[#17112d] border border-purple-900/70 text-purple-300 hover:text-white hover:border-purple-500 transition disabled:opacity-25 disabled:cursor-not-allowed" title="Subir">
                        <i class="fa-solid fa-chevron-up text-[10px]"></i>
                    </button>
                    <button onclick="moverMissaoOrdem(${pos}, 1)" ${ultimo ? 'disabled' : ''} class="w-7 h-7 rounded-lg bg-[#17112d] border border-purple-900/70 text-purple-300 hover:text-white hover:border-purple-500 transition disabled:opacity-25 disabled:cursor-not-allowed" title="Descer">
                        <i class="fa-solid fa-chevron-down text-[10px]"></i>
                    </button>
                </div>
            </div>`;
    }).join('');
}

function moverMissaoOrdem(pos, direcao) {
    const alvo = pos + direcao;
    if (pos < 0 || pos >= ordemMissoes.length || alvo < 0 || alvo >= ordemMissoes.length) return;
    const item = ordemMissoes[pos];
    ordemMissoes[pos] = ordemMissoes[alvo];
    ordemMissoes[alvo] = item;
    ordemMovida = item;   // fica destacada no modal
    const campo = document.getElementById('buscaOrdem');
    renderizarListaOrdem(campo ? campo.value : '');
}

async function salvarOrdemMissoes() {
    if (ordemSalvando) return;
    ordemSalvando = true;

    // O envio para a planilha demora: o botao mostra a animacao de salvar.
    const btnSalvar = document.getElementById('btnSalvarOrdem');
    botaoSalvando(btnSalvar, true);

    try {
        // A ordem E a posicao: a planilha e reescrita nessa sequencia.
        const itens = ordemMissoes.map(m => ({ titulo: m.titulo, comodo: m.comodo }));

        // Atualiza o estado local na hora, reordenando o catalogo
        if (Array.isArray(catalogoMissoes)) {
            const posicao = new Map(itens.map((i, idx) => [normalizarBusca(i.titulo) + '|' + normalizarBusca(i.comodo || ''), idx]));
            catalogoMissoes.sort((a, b) => {
                const pa = posicao.has(normalizarBusca(a.titulo) + '|' + normalizarBusca(a.comodo || '')) ? posicao.get(normalizarBusca(a.titulo) + '|' + normalizarBusca(a.comodo || '')) : 9999;
                const pb = posicao.has(normalizarBusca(b.titulo) + '|' + normalizarBusca(b.comodo || '')) ? posicao.get(normalizarBusca(b.titulo) + '|' + normalizarBusca(b.comodo || '')) : 9999;
                return pa - pb;
            });
        }
        salvarDadosLocalStorage();
        renderizarMissoes();

        const resp = await chamarAPI(API_URL, {
            method: 'POST',
            body: JSON.stringify({ acao: 'salvarOrdem', itens })
        });
        const json = await resp.json();
        if (!json || json.status !== 'success') {
            mostrarNotificacao('Atenção', (json && json.message) || 'Não foi possível salvar a ordem.', 'aviso', 3500);
            return;
        }
        // IDs foram reescritos (1001, 1002...): atualiza o catalogo local na hora
        if (Array.isArray(json.missoes) && Array.isArray(catalogoMissoes)) {
            json.missoes.forEach(item => {
                const achou = catalogoMissoes.find(c =>
                    normalizarBusca(c.titulo) === normalizarBusca(item.titulo) &&
                    normalizarBusca(c.comodo || '') === normalizarBusca(item.comodo || ''));
                if (achou) achou.id = item.id;
            });
            salvarDadosLocalStorage();
        }
        fecharModalOrdemMissoes();
        mostrarNotificacao('Ordem salva', 'A planilha foi reescrita nessa sequência, com os IDs renumerados.', 'sucesso', 2500);
        botaoSalvando(btnSalvar, false);
        await carregarDadosDoServidor(false);
    } catch (e) {
        console.error('[salvarOrdemMissoes]', e);
        mostrarNotificacao('Erro', 'Falha ao salvar a ordem das missões.', 'aviso', 3500);
    } finally {
        ordemSalvando = false;
        botaoSalvando(btnSalvar, false);
    }
}

function abrirDetalhesComodo(comodo, statusFiltro = 'Concluído') {
    const modal = document.getElementById('modalDetalhesComodo');
    const titulo = document.getElementById('modalComodoTitulo');
    const conteudo = document.getElementById('modalComodoConteudo');
    if (!modal || !conteudo) return;

    const statusTexto = statusFiltro === 'Concluído' ? 'Concluídas' : 'Pendentes';
    const corClass = statusFiltro === 'Concluído' ? 'text-emerald-400' : 'text-amber-400';
    titulo.className = `text-sm font-bold ${corClass} uppercase tracking-wider`;
    titulo.innerText = `Missões ${statusTexto} em: ${comodo}`;

    const hojeStr = obterDataHojeStr();
    const missoesDoComodo = missoes.filter(m => {
        if (m.comodo !== comodo || m.data !== hojeStr) return false;
        const st = (m.status || '').trim();
        if (statusFiltro === 'Concluído') {
            return st === 'Concluído';
        } else {
            return st !== 'Concluído' && st !== 'Cancelado';
        }
    });

    if (missoesDoComodo.length === 0) {
        conteudo.innerHTML = `<p class="text-xs text-purple-300/50 p-4 text-center">Nenhuma missão ${statusTexto.toLowerCase()} neste cômodo hoje.</p>`;
    } else {
        conteudo.innerHTML = missoesDoComodo.map(m => {
            const st = (m.status || 'Pendente').trim();
            const badgeBg = statusFiltro === 'Concluído' ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30' : 'bg-amber-500/20 text-amber-400 border-amber-500/30';
            return `
                <div class="bg-[#090614] border border-purple-900/60 p-3 rounded-xl space-y-1">
                    <div class="flex justify-between items-center">
                        <span class="text-xs font-bold text-white">${m.titulo}</span>
                        <span class="text-[10px] font-mono-code ${badgeBg} px-2 py-0.5 rounded border">${st}</span>
                    </div>
                    <p class="text-[11px] text-purple-300/70 font-mono-code">tempo missão: ${m.tempoEstimado} min • Prioridade: ${m.prioridade}</p>
                </div>
            `;
        }).join('');
    }

    modal.classList.remove('hidden');
}

function fecharModalDetalhesComodo() {
    const modal = document.getElementById('modalDetalhesComodo');
    if (modal) modal.classList.add('hidden');
}

function hmsParaSeg(h) {
    const m = String(h || '').trim().match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
    return m ? (+m[1]) * 3600 + (+m[2]) * 60 + (+(m[3] || 0)) : null;
}

// Tempo real (min) de uma missao concluida: medido na sessao, ou pela planilha
// (Hora de Termino - Hora de Inicio); sem nenhum dos dois, assume o estimado.
function tempoRealDaMissao(m) {
    if (m.tempoRealMin) return m.tempoRealMin;
    const ini = hmsParaSeg(m['Hora de Início'] || m.horaInicio);
    const fim = hmsParaSeg(m['Hora de Término'] || m.horaFim);
    if (ini !== null && fim !== null && fim > ini) return Math.max(1, Math.round((fim - ini) / 60));
    return parseFloat(m.tempoEstimado) || 0;
}

// Duracao em segundos de uma missao concluida (precisao de segundos quando possivel).
function duracaoSegDaMissao(m) {
    if (m.duracaoSeg) return m.duracaoSeg;
    const ini = hmsParaSeg(m['Hora de Início'] || m.horaInicio);
    const fim = hmsParaSeg(m['Hora de Término'] || m.horaFim);
    if (ini !== null && fim !== null && fim > ini) return fim - ini;
    return Math.round(tempoRealDaMissao(m) * 60);
}

function fmtHMS(seg) {
    seg = Math.max(0, Math.floor(seg || 0));
    return String(Math.floor(seg / 3600)).padStart(2, '0') + ':' + String(Math.floor((seg % 3600) / 60)).padStart(2, '0') + ':' + String(seg % 60).padStart(2, '0');
}

// Tempo ocioso do turno = tempo de turno - tempo dentro de missoes.
// Conta em tempo real; pausa enquanto ha missao em andamento.
function atualizarOcioso() {
    const el = document.getElementById('statOcioso');
    if (!el) return;
    if (!estadoPonto.trabalhando || !estadoPonto.inicioTurnoMs) { el.innerText = '--:--:--'; return; }
    const agora = Date.now();
    const hojeStr = obterDataHojeStr();
    let emMissao = 0;
    let rodando = false;
    missoes.forEach(m => {
        if (m.data && m.data !== hojeStr) return;
        const st = (m.status || '').trim();
        if (st === 'Concluído') {
            emMissao += duracaoSegDaMissao(m);
        } else if (m.estadoMissao === 'EmAndamento' && m.tempoInicioMs) {
            emMissao += Math.floor((agora - Math.max(m.tempoInicioMs, estadoPonto.inicioTurnoMs)) / 1000);
            rodando = true;
        }
    });
    const ocioso = Math.floor((agora - estadoPonto.inicioTurnoMs) / 1000) - emMissao;
    el.innerText = fmtHMS(ocioso);
    // Pausado: o proprio numero pisca em vermelho. Sem texto extra na tela,
    // senao o card muda de altura e a pagina inteira fica pulando.
    el.className = 'font-bold tabular-nums ' + (rodando ? 'ocioso-pausado' : 'text-rose-300');
}

function fmtMin(min) {
    min = Math.round(min || 0);
    if (min < 60) return min + ' min';
    const h = Math.floor(min / 60), r = min % 60;
    return h + 'h' + (r ? String(r).padStart(2, '0') : '');
}

// Resumo de um comodo no dia: so "completo" quando nao resta nada pendente
// e ao menos uma missao foi concluida (canceladas nao contam como pendentes).
function resumoComodoHoje(comodo) {
    const hojeStr = obterDataHojeStr();
    const doComodo = missoes.filter(m => (!m.data || m.data === hojeStr) && m.comodo === comodo);
    const conc = doComodo.filter(m => (m.status || '').trim() === 'Concluído');
    const canc = doComodo.filter(m => (m.status || '').trim() === 'Cancelado');
    const pend = doComodo.length - conc.length - canc.length;
    let prev = 0, real = 0;
    conc.forEach(m => { prev += parseFloat(m.tempoEstimado) || 0; real += tempoRealDaMissao(m); });
    return { completo: pend === 0 && conc.length > 0, concluidas: conc.length, canceladas: canc.length, prev, real };
}

function atualizarEstatisticasGerais() {
    const hojeStr = obterDataHojeStr();

    let pendentesPorComodo = {};
    let concluidasPorComodo = {};
    let pendentesTotal = 0;
    let concluidasTotal = 0;
    let puladasTotal = 0;
    let tempoTotalPrevistoMin = 0;
    let creditosEconomizadosMin = 0;
    let concluidasPrevMin = 0;
    let concluidasRealMin = 0;

    missoes.forEach(m => {
        if (m.data === hojeStr) {
            let comodoKey = m.comodo || 'Outros';
            let st = (m.status || '').trim();

            if (st === 'Concluído') {
                concluidasTotal++;
                concluidasPorComodo[comodoKey] = (concluidasPorComodo[comodoKey] || 0) + 1;

                let tempoEst = parseFloat(m.tempoEstimado) || 0;
                let tempoReal = tempoRealDaMissao(m);
                concluidasPrevMin += tempoEst;
                concluidasRealMin += tempoReal;
                let ganho = tempoEst - tempoReal;
                if (ganho > 0) creditosEconomizadosMin += ganho;

            } else if (st === 'Cancelado') {
                // Pulada fica fora dos pendentes, mas continua no total do dia.
                puladasTotal++;
            } else {
                pendentesTotal++;
                pendentesPorComodo[comodoKey] = (pendentesPorComodo[comodoKey] || 0) + 1;
                tempoTotalPrevistoMin += (parseFloat(m.tempoEstimado) || 0);
            }
        }
    });

    // Progresso do dia: base = TOTAL lançado hoje (concluídas + pendentes + puladas).
    // Missão pulada continua no denominador, então pular nunca fecha 100%.
    const totalDia = concluidasTotal + pendentesTotal + puladasTotal;
    const pctDia = totalDia > 0 ? Math.round((concluidasTotal / totalDia) * 100) : 0;
    // No card de PENDENTES a barra mostra o que ainda falta fazer no dia.
    const pctFalta = totalDia > 0 ? Math.round((pendentesTotal / totalDia) * 100) : 0;
    const barraPend = document.getElementById('barraPendentes');
    const pctPend = document.getElementById('pctPendentes');
    if (barraPend) barraPend.style.width = pctFalta + '%';
    if (pctPend) pctPend.innerText = pctFalta + '%';
    const barraConc = document.getElementById('barraConcluidas');
    const pctConc = document.getElementById('pctConcluidas');
    if (barraConc) barraConc.style.width = pctDia + '%';
    if (pctConc) pctConc.innerText = pctDia + '%';
    const resumoPend = document.getElementById('resumoPendentes');
    if (resumoPend) resumoPend.innerText = `${pendentesTotal} de ${totalDia} missões pendentes`;
    const resumoConc = document.getElementById('resumoConcluidas');
    if (resumoConc) resumoConc.innerText = `${concluidasTotal} de ${totalDia} missões`;

    const boxPend = document.getElementById('boxPendentesPorComodo');
    const tagTotalPend = document.getElementById('totalPendentesTag');
    const diaZerado = pendentesTotal === 0 && concluidasTotal > 0;
    if (tagTotalPend) {
        tagTotalPend.innerText = diaZerado ? 'ZERADO' : pendentesTotal;
        tagTotalPend.className = diaZerado
            ? 'text-[10px] font-bold font-mono-code text-emerald-300 bg-emerald-500/20 px-2 py-0.5 rounded border border-emerald-400/40'
            : 'text-xs font-bold font-mono-code text-white bg-amber-500/20 px-2 py-0.5 rounded border border-amber-500/30';
    }

    if (boxPend) {
        const chavesPend = Object.keys(pendentesPorComodo);
        if (chavesPend.length === 0) {
            boxPend.innerHTML = diaZerado
                ? `<span class="col-span-2 text-emerald-300 font-semibold flex items-center gap-1.5"><i class="fa-solid fa-sparkles text-amber-300"></i> Tudo limpo! Bom descanso</span>`
                : `<span class="col-span-2 text-purple-300/40 italic">Nenhuma pendente</span>`;
        } else {
            boxPend.innerHTML = chavesPend.map(c => `
                <div onclick="abrirDetalhesComodo('${c}', 'Pendente')" class="flex justify-between items-center bg-[#090614] px-2 py-1 rounded border border-purple-900/60 hover:border-amber-500/60 cursor-pointer transition" title="Ver detalhes pendentes de ${c}">
                    <span class="text-purple-300/80 font-medium"># ${c.toLowerCase()}</span>
                    <span class="font-bold text-amber-400">${pendentesPorComodo[c]}</span>
                </div>
            `).join('');
        }
    }

    const boxConc = document.getElementById('boxConcluidasPorComodo');
    const tagTotalConc = document.getElementById('totalConcluidasTag');
    if (tagTotalConc) tagTotalConc.innerText = concluidasTotal;

    if (boxConc) {
        const chavesConc = Object.keys(concluidasPorComodo);
        if (chavesConc.length === 0) {
            boxConc.innerHTML = `<span class="col-span-2 text-purple-300/40 italic">Nenhuma concluída</span>`;
        } else {
            boxConc.innerHTML = chavesConc.map(c => `
                <div onclick="abrirDetalhesComodo('${c}', 'Concluído')" class="flex justify-between items-center bg-[#090614] px-2 py-1 rounded border border-purple-900/60 hover:border-emerald-500/60 cursor-pointer transition" title="Ver detalhes de ${c}">
                    <span class="text-purple-300/80 font-medium"># ${c.toLowerCase()}</span>
                    <span class="font-bold text-emerald-400">${concluidasPorComodo[c]}</span>
                </div>
            `).join('');
        }
    }

    const elPrev = document.getElementById('statTempoPrevisto');
    if (elPrev) elPrev.innerText = `${tempoTotalPrevistoMin} min`;

    const elTerm = document.getElementById('statPrevisaoTermino');
    if (elTerm) {
        if (pendentesTotal > 0 && tempoTotalPrevistoMin > 0) {
            const agora = new Date();
            agora.setMinutes(agora.getMinutes() + tempoTotalPrevistoMin);
            const hTerm = String(agora.getHours()).padStart(2, '0');
            const mTerm = String(agora.getMinutes()).padStart(2, '0');
            elTerm.innerText = `${hTerm}:${mTerm}`;
        } else {
            elTerm.innerText = '--:--';
        }
    }

    const elIni = document.getElementById('statInicioTurno');
    if (elIni) {
        elIni.innerText = estadoPonto.inicioTurnoMs
            ? String(new Date(estadoPonto.inicioTurnoMs).getHours()).padStart(2, '0') + ':' + String(new Date(estadoPonto.inicioTurnoMs).getMinutes()).padStart(2, '0')
            : '--:--';
    }
    const elPrevC = document.getElementById('statPrevistoConcluidas');
    if (elPrevC) elPrevC.innerText = fmtMin(concluidasPrevMin);
    const elRealC = document.getElementById('statRealConcluidas');
    if (elRealC) elRealC.innerText = fmtMin(concluidasRealMin);

    const elCoins = document.getElementById('coinsBalance');
    if (elCoins) elCoins.innerText = `${creditosEconomizadosMin}m`;
}

function salvarDadosLocalStorage() {
    localStorage.setItem('cq_missoes', JSON.stringify(missoes));
    localStorage.setItem('cq_concluidas', contadorConcluidas.toString());
    if (estadoPonto.trabalhando && estadoPonto.inicioTurnoMs) {
        localStorage.setItem('cq_ponto_inicio', estadoPonto.inicioTurnoMs);
        localStorage.setItem('cq_ponto_trabalhando', 'true');
    } else {
        localStorage.setItem('cq_ponto_trabalhando', 'false');
    }
}

// Grava agora o que acabou de mudar na tela (sem esperar a planilha), para
// um F5 ou uma leitura atrasada nao "desfacam" a acao.
function persistirMissoesAgora() {
    try {
        localStorage.setItem('cq_missoes', JSON.stringify(missoes.map(m => ({
            id: m.id, data: m.data, titulo: m.titulo, comodo: m.comodo,
            tempoEstimado: m.tempoEstimado, tempoMedio: m.tempoMedio, prioridade: m.prioridade,
            status: m.status, estadoMissao: m.estadoMissao, statusEm: m.statusEm,
            tempoInicioMs: m.tempoInicioMs, horaInicioStr: m.horaInicioStr,
            tempoRealMin: m.tempoRealMin, duracaoSeg: m.duracaoSeg,
            'Hora de Início': m['Hora de Início'], 'Hora de Término': m['Hora de Término'],
            missaoUnica: m.missaoUnica, ordem: m.ordem
        }))));
    } catch (e) { /* quota cheia: ignora */ }
}

function carregarDadosLocalStorage() {
    const m = localStorage.getItem('cq_missoes');
    if (m) missoes = JSON.parse(m);

    const c = localStorage.getItem('cq_concluidas');
    if (c) contadorConcluidas = parseInt(c, 10);

    const trabalhandoLocal = localStorage.getItem('cq_ponto_trabalhando');
    const inicioTurnoLocal = localStorage.getItem('cq_ponto_inicio');

    if (trabalhandoLocal === 'true' && inicioTurnoLocal) {
        estadoPonto.trabalhando = true;
        estadoPonto.inicioTurnoMs = parseInt(inicioTurnoLocal, 10);
        const agora = Date.now();
        const diffSec = Math.floor((agora - estadoPonto.inicioTurnoMs) / 1000);
        if (diffSec > 0) estadoPonto.segundosTurnoAtual = diffSec;
    } else {
        estadoPonto.trabalhando = false;
        estadoPonto.inicioTurnoMs = null;
        estadoPonto.segundosTurnoAtual = 0;
    }
    atualizarDisplaysPonto();
}
/* ===== Gerenciamento de Frequências ===== */

const OPCOES_FREQUENCIA = [
    { valor: 1, rotulo: 'Todos os dias' },
    { valor: 2, rotulo: 'A cada 2 dias' },
    { valor: 3, rotulo: 'A cada 3 dias' },
    { valor: 4, rotulo: 'A cada 4 dias' },
    { valor: 5, rotulo: 'A cada 5 dias' },
    { valor: 7, rotulo: 'A cada 7 dias' },
    { valor: 15, rotulo: 'A cada 15 dias' }
];

// Lista base do modal de frequencias: o catalogo da aba "Missões" (todas as
// missoes cadastradas). Se o catalogo ainda nao chegou, cai nas missoes do dia.
function obterListaFrequencias() {
    const fonte = (catalogoMissoes && catalogoMissoes.length > 0) ? catalogoMissoes : missoes;
    return fonte.filter(m => m && m.titulo);
}

// Filtro de pesquisa por titulo/comodo (usado nos modais de frequencia e de repetir).
function normalizarBusca(txt) {
    return String(txt || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

function filtrarPorBusca(lista, termo, campos) {
    const alvo = normalizarBusca(termo);
    if (!alvo) return lista;
    const pedacos = alvo.split(/\s+/).filter(Boolean);
    return lista.filter(item => {
        const alvoItem = normalizarBusca(campos.map(c => item[c]).join(' '));
        return pedacos.every(p => alvoItem.includes(p));
    });
}

function abrirModalGerenciarFrequencias() {
    const modal = document.getElementById('modalGerenciarFrequencias');
    const container = document.getElementById('listaConfigFrequencias');
    if (!modal || !container) return;

    const campo = document.getElementById('buscaFrequencia');
    if (campo) campo.value = '';

    renderizarListaFrequencias('');
    modal.classList.remove('hidden');
}

function renderizarListaFrequencias(termo) {
    const container = document.getElementById('listaConfigFrequencias');
    if (!container) return;

    const base = obterListaFrequencias();
    const lista = filtrarPorBusca(base, termo, ['titulo', 'comodo'])
        .sort((a, b) => String(a.comodo || '').localeCompare(String(b.comodo || '')) || String(a.titulo || '').localeCompare(String(b.titulo || '')));

    if (lista.length === 0) {
        container.innerHTML = '<p class="text-xs text-purple-300/50 text-center py-6">Nenhuma missão encontrada.</p>';
        return;
    }

    container.innerHTML = lista.map(m => {
        const freq = parseInt(m.frequenciaDias, 10) || 1;
        // Se a frequência atual não estiver na lista de opções, inclui como opção extra
        const opcoes = OPCOES_FREQUENCIA.slice();
        if (!opcoes.some(o => o.valor === freq)) {
            opcoes.push({ valor: freq, rotulo: `A cada ${freq} dias` });
            opcoes.sort((a, b) => a.valor - b.valor);
        }
        const tituloEscapado = String(m.titulo).replace(/"/g, '&quot;');
        const comodoEscapado = String(m.comodo || '').replace(/"/g, '&quot;');

        return `
            <div class="flex items-center justify-between gap-3 bg-[#090614] border border-purple-900/60 rounded-xl px-3 py-2">
                <div class="min-w-0 flex-grow">
                    <div class="text-xs font-bold text-white truncate">${m.titulo}</div>
                    <div class="text-[10px] text-purple-300/60 font-mono-code">${m.comodo || 'Sem cômodo'}</div>
                </div>
                <select data-titulo="${tituloEscapado}" data-comodo="${comodoEscapado}" class="bg-[#17112d] border border-purple-900/80 rounded-lg px-2 py-1 text-xs text-white shrink-0">
                    ${opcoes.map(o => `<option value="${o.valor}"${o.valor === freq ? ' selected' : ''}>${o.rotulo}</option>`).join('')}
                </select>
            </div>
        `;
    }).join('');
}

function filtrarListaFrequencias() {
    const campo = document.getElementById('buscaFrequencia');
    renderizarListaFrequencias(campo ? campo.value : '');
}

function fecharModalGerenciarFrequencias() {
    const modal = document.getElementById('modalGerenciarFrequencias');
    if (modal) modal.classList.add('hidden');
}

async function salvarTodasFrequencias() {
    const container = document.getElementById('listaConfigFrequencias');
    if (!container) return;

    const selects = container.querySelectorAll('select[data-titulo]');
    if (selects.length === 0) {
        fecharModalGerenciarFrequencias();
        return;
    }

    // Compara com o valor de ORIGEM (catalogo), nao com o que a tela mostra agora.
    const fonte = obterListaFrequencias();
    const alteracoes = [];
    selects.forEach(sel => {
        const titulo = sel.getAttribute('data-titulo');
        const comodo = sel.getAttribute('data-comodo') || '';
        const novaFreq = parseInt(sel.value, 10) || 1;
        const orig = fonte.find(m => String(m.titulo) === titulo && String(m.comodo || '') === comodo);
        const freqAntiga = orig ? (parseInt(orig.frequenciaDias, 10) || 1) : null;
        if (freqAntiga !== null && freqAntiga !== novaFreq) {
            alteracoes.push({ titulo, comodo, frequenciaDias: novaFreq });
        }
    });

    if (alteracoes.length === 0) {
        mostrarNotificacao("Sem alterações", "Nenhuma frequência foi modificada.", "info", 2000);
        fecharModalGerenciarFrequencias();
        return;
    }

    // Atualiza o estado local na hora, para a tela responder imediatamente
    alteracoes.forEach(a => {
        [catalogoMissoes, missoes].forEach(arr => {
            arr.forEach(m => {
                if (String(m.titulo) === a.titulo && String(m.comodo || '') === a.comodo) m.frequenciaDias = a.frequenciaDias;
            });
        });
    });
    salvarDadosLocalStorage();

    const btn = document.getElementById('btnSalvarFrequencias');
    botaoSalvando(btn, true);
    try {
        const resultados = await Promise.all(alteracoes.map(a =>
            chamarAPI(API_URL, {
                method: "POST",
                body: JSON.stringify({ acao: 'editarFrequencia', titulo: a.titulo, comodo: a.comodo, frequenciaDias: a.frequenciaDias })
            }).then(r => r.json()).catch(() => ({ status: 'error' }))
        ));

        const falhas = resultados.filter(r => !r || r.status !== 'success').length;

        if (falhas === 0) {
            mostrarNotificacao("Sucesso", `${alteracoes.length} frequência(s) atualizada(s).`, "sucesso", 2500);
        } else {
            mostrarNotificacao("Atenção", `${falhas} de ${alteracoes.length} não foram salvas no servidor.`, "aviso", 4000);
        }
        // recarrega do servidor para refletir exatamente o que ficou na planilha
        await carregarDadosDoServidor(false);
    } catch (erro) {
        console.error("Erro ao salvar frequências:", erro);
        mostrarNotificacao("Erro", "Não foi possível salvar as frequências.", "aviso", 4000);
    } finally {
        botaoSalvando(btn, false);
        fecharModalGerenciarFrequencias();
    }
}

// =====================================================================
// CICLO DE FOLGA
// A configuracao mora na aba "Configurações" da planilha.
// A contagem vem do "Registro de Ponto": 1 dia com turno = 1 dia trabalhado.
// =====================================================================

let somFolgaLigado = false;
let audioCtxFolga = null;
let particulasRodando = false;
let somPraia = null;

function atualizarPainelFolga() {
    const c = cicloFolgaAtual;
    const card = document.getElementById('cardCicloFolga');
    const banner = document.getElementById('bannerFolga');

    if (!c) {
        if (banner) banner.classList.add('hidden');
        if (card) card.classList.remove('card-folga-ativa');
        return;
    }

    const total = parseInt(c.diasParaFolga, 10) || 9;
    const feitos = parseInt(c.diasTrabalhados, 10) || 0;
    const faltam = parseInt(c.faltam, 10) || 0;
    const pct = total > 0 ? Math.min(100, Math.round((feitos / total) * 100)) : 0;

    const elFeitos = document.getElementById('folgaDiasTrabalhados');
    const elTotal = document.getElementById('folgaDeTotal');
    const elFaltam = document.getElementById('folgaFaltam');
    const elBarra = document.getElementById('folgaBarra');

    if (elFeitos) elFeitos.innerText = feitos;
    if (elTotal) elTotal.innerText = '/ ' + total + ' dias';
    if (elFaltam) elFaltam.innerText = faltam;
    if (elBarra) elBarra.style.width = pct + '%';
    const elTol = document.getElementById('folgaTolerancia');
    if (elTol) {
        const meta = c.percentualDia !== undefined ? c.percentualDia : 90;
        const pctHoje = c.percentualHoje !== undefined ? c.percentualHoje : 0;
        const totalHoje = c.totalHoje || 0;
        const ok = pctHoje >= meta;
        elTol.innerHTML = 'Hoje: <span class="' + (ok ? 'text-emerald-300' : 'text-indigo-300') + ' font-bold">' + pctHoje + '%</span> concluído' +
            (totalHoje > 0 ? ' (' + (c.concluidasHoje || 0) + '/' + totalHoje + ')' : '') +
            '<br>Meta do dia: <span class="text-indigo-300 font-bold">' + meta + '%</span> · ciclo reinicia todo dia 1';
    }

    const cfgDias = document.getElementById('cfgDiasTrabalhados');
    const cfgFaltam = document.getElementById('cfgFaltam');
    const cfgUltima = document.getElementById('cfgUltimaFolga');
    const inputDias = document.getElementById('inputDiasParaFolga');
    if (cfgDias) cfgDias.innerText = feitos;
    if (cfgFaltam) cfgFaltam.innerText = faltam;
    if (cfgUltima) cfgUltima.innerText = c.ultimaFolga || 'início';
    if (inputDias && document.activeElement !== inputDias) inputDias.value = total;

    const ehFolgaVisivel = c.ehFolgaHoje || c.modoTeste === true;
    const emTeste = c.modoTeste === true;

    const bannerTitulo = document.getElementById('bannerFolgaTitulo');
    const bannerSub = document.getElementById('bannerFolgaSub');
    const btnEncerrar = document.getElementById('btnEncerrarTeste');
    const btnTestar = document.getElementById('btnTestarFolga');

    if (bannerTitulo) bannerTitulo.innerText = emTeste ? 'Modo teste: dia de folga' : 'Hoje é dia de folga';
    if (bannerSub) bannerSub.innerText = emTeste
        ? 'Simulação ativa. Nenhuma missão é lançada enquanto o teste estiver ligado.'
        : 'Nenhuma missão foi lançada. Aproveita.';
    if (btnEncerrar) btnEncerrar.classList.toggle('hidden', !emTeste);
    if (btnTestar) {
        btnTestar.className = emTeste
            ? 'text-amber-300 hover:text-amber-200 transition'
            : 'text-amber-400/60 hover:text-amber-300 transition';
        btnTestar.title = emTeste ? 'Encerrar o teste de folga' : 'Testar o dia de folga agora';
    }

    const fundo = document.getElementById('fundoFolga');

    if (ehFolgaVisivel) {
        if (banner) banner.classList.remove('hidden');
        if (fundo) fundo.classList.remove('hidden');
        if (card) card.classList.add('card-folga-ativa');
        iniciarParticulasFolga();
        if (somFolgaLigado) iniciarSomFolga();
    } else {
        if (banner) banner.classList.add('hidden');
        if (fundo) fundo.classList.add('hidden');
        if (card) card.classList.remove('card-folga-ativa');
        pararParticulasFolga();
        pararSomFolga();
    }
}

function iniciarParticulasFolga() {
    const alvoBanner = document.getElementById('particulasFolga');
    const alvoFundo = document.getElementById('particulasFundoFolga');
    if ((!alvoBanner && !alvoFundo) || particulasRodando) return;
    particulasRodando = true;

    const simbolos = ['🌴', '🌞', '🍃', '✨', '🌊', '☀️', '🥥', '🐚'];

    const criar = (alvo, escala) => {
        if (!particulasRodando || !alvo) return;
        const p = document.createElement('span');
        p.className = 'particula-folga';
        p.innerText = simbolos[Math.floor(Math.random() * simbolos.length)];
        p.style.left = (Math.random() * 96) + '%';
        p.style.animationDuration = (escala.durMin + Math.random() * escala.durVar) + 's';
        p.style.animationDelay = (Math.random() * 1.4) + 's';
        p.style.fontSize = (escala.fontMin + Math.random() * escala.fontVar) + 'px';
        if (escala.altura) p.style.setProperty('--subida', escala.altura);
        if (escala.opacidade) p.style.opacity = escala.opacidade;
        alvo.appendChild(p);
        setTimeout(() => { if (p.parentNode) p.parentNode.removeChild(p); }, 9000);
    };

    const noBanner = { durMin: 3.5, durVar: 2.5, fontMin: 11, fontVar: 8, altura: '-90px' };
    const noFundo  = { durMin: 9, durVar: 6, fontMin: 16, fontVar: 20, altura: '-100vh' };

    const tick = () => {
        if (!particulasRodando) return;
        criar(alvoBanner, noBanner);
        criar(alvoFundo, noFundo);
        if (Math.random() > 0.5) criar(alvoFundo, noFundo);
    };

    for (let i = 0; i < 5; i++) setTimeout(tick, i * 280);
    window._folgaInterval = setInterval(tick, 850);
}

function pararParticulasFolga() {
    particulasRodando = false;
    if (window._folgaInterval) {
        clearInterval(window._folgaInterval);
        window._folgaInterval = null;
    }
    const alvoBanner = document.getElementById('particulasFolga');
    const alvoFundo = document.getElementById('particulasFundoFolga');
    if (alvoBanner) alvoBanner.innerHTML = '';
    if (alvoFundo) alvoFundo.innerHTML = '';
}

// Som relaxante gerado na hora (sem arquivo). Acorde suave com fade-in/out.
// Som ambiente de folga: pad continuo gerado por Web Audio (sem arquivo).
// Um acorde suave que respira, com osciladores em loop.
// ===== SOM DE PRAIA (gerado por codigo, sem arquivo) =====
// Tres camadas: ondas do mar (ruido filtrado), vento suave, e um
// carrilhao de "ukulele" em notas soltas. Tudo em loop continuo.

function criarRuido(ctx, segundos) {
    const n = ctx.sampleRate * segundos;
    const buf = ctx.createBuffer(1, n, ctx.sampleRate);
    const dados = buf.getChannelData(0);
    let ultimo = 0;
    for (let i = 0; i < n; i++) {
        const branco = Math.random() * 2 - 1;
        // filtro passa-baixa simples: deixa o ruido "grosso", tipo agua
        ultimo = (ultimo * 0.94) + (branco * 0.06);
        dados[i] = ultimo * 3.2;
    }
    return buf;
}

// Uma nota dedilhada, tipo ukulele: ataque rapido, cauda curta, harmonico suave
function dedilhar(ctx, destino, freq, quando, volume) {
    const osc = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const gain = ctx.createGain();
    const filtro = ctx.createBiquadFilter();

    osc.type = 'triangle';
    osc.frequency.value = freq;
    osc2.type = 'sine';
    osc2.frequency.value = freq * 2;          // harmonico, da brilho

    filtro.type = 'lowpass';
    filtro.frequency.setValueAtTime(2600, quando);
    filtro.frequency.exponentialRampToValueAtTime(700, quando + 0.6);

    gain.gain.setValueAtTime(0.0001, quando);
    gain.gain.exponentialRampToValueAtTime(volume, quando + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, quando + 1.1);

    const gain2 = ctx.createGain();
    gain2.gain.value = 0.28;

    osc.connect(gain);
    osc2.connect(gain2);
    gain2.connect(gain);
    gain.connect(filtro);
    filtro.connect(destino);

    osc.start(quando); osc.stop(quando + 1.2);
    osc2.start(quando); osc2.stop(quando + 1.2);
}

function iniciarSomFolga() {
    try {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) return;
        if (!audioCtxFolga) audioCtxFolga = new Ctx();
        const ctx = audioCtxFolga;
        if (ctx.state === 'suspended') ctx.resume();
        if (somPraia) return;

        const agora = ctx.currentTime;

        // ---- barramento geral ----
        const master = ctx.createGain();
        master.gain.setValueAtTime(0.0001, agora);
        master.gain.exponentialRampToValueAtTime(0.55, agora + 3);
        master.connect(ctx.destination);

        // ---- 1) ondas do mar ----
        const mar = ctx.createBufferSource();
        mar.buffer = criarRuido(ctx, 8);
        mar.loop = true;

        const filtroMar = ctx.createBiquadFilter();
        filtroMar.type = 'lowpass';
        filtroMar.frequency.value = 520;
        filtroMar.Q.value = 0.6;

        const gainMar = ctx.createGain();
        gainMar.gain.value = 0.14;

        // LFO lento = a mare indo e voltando
        const lfoMar = ctx.createOscillator();
        const lfoMarGain = ctx.createGain();
        lfoMar.frequency.value = 0.075;
        lfoMarGain.gain.value = 0.09;
        lfoMar.connect(lfoMarGain);
        lfoMarGain.connect(gainMar.gain);
        lfoMar.start();

        mar.connect(filtroMar);
        filtroMar.connect(gainMar);
        gainMar.connect(master);
        mar.start();

        // ---- 2) vento (ruido mais agudo e bem baixo) ----
        const vento = ctx.createBufferSource();
        vento.buffer = criarRuido(ctx, 6);
        vento.loop = true;

        const filtroVento = ctx.createBiquadFilter();
        filtroVento.type = 'bandpass';
        filtroVento.frequency.value = 1400;
        filtroVento.Q.value = 0.8;

        const gainVento = ctx.createGain();
        gainVento.gain.value = 0.028;

        const lfoVento = ctx.createOscillator();
        const lfoVentoGain = ctx.createGain();
        lfoVento.frequency.value = 0.045;
        lfoVentoGain.gain.value = 0.02;
        lfoVento.connect(lfoVentoGain);
        lfoVentoGain.connect(gainVento.gain);
        lfoVento.start();

        vento.connect(filtroVento);
        filtroVento.connect(gainVento);
        gainVento.connect(master);
        vento.start();

        // ---- 3) carrilhao de ukulele ----
        // Acorde de Dó maior (C E G) + Sol maior esparso, notas soltas
        const escala = [261.63, 329.63, 392.00, 523.25, 587.33, 659.25];
        const agendaNotas = () => {
            if (!somPraia) return;
            const t = audioCtxFolga.currentTime;
            const quantas = 1 + Math.floor(Math.random() * 2);
            for (let n = 0; n < quantas; n++) {
                const freq = escala[Math.floor(Math.random() * escala.length)];
                dedilhar(audioCtxFolga, master, freq, t + n * (0.18 + Math.random() * 0.22), 0.055);
            }
        };
        agendaNotas();
        const timerNotas = setInterval(agendaNotas, 1700 + Math.random() * 900);

        somPraia = { master, mar, vento, lfoMar, lfoVento, timerNotas };
    } catch (e) {
        console.error('[iniciarSomFolga]', e);
    }
}

function pararSomFolga() {
    try {
        if (!somPraia || !audioCtxFolga) return;
        const { master, mar, vento, lfoMar, lfoVento, timerNotas } = somPraia;
        const agora = audioCtxFolga.currentTime;
        master.gain.cancelScheduledValues(agora);
        master.gain.setValueAtTime(Math.max(master.gain.value, 0.0001), agora);
        master.gain.exponentialRampToValueAtTime(0.0001, agora + 1.5);
        clearInterval(timerNotas);
        const parar = [mar, vento, lfoMar, lfoVento];
        setTimeout(() => {
            parar.forEach(o => { try { o.stop(); } catch (e) {} });
            try { master.disconnect(); } catch (e) {}
        }, 1800);
        somPraia = null;
    } catch (e) {
        console.error('[pararSomFolga]', e);
    }
}

function alternarSomFolga() {
    somFolgaLigado = !somFolgaLigado;
    const label = document.getElementById('labelSomFolga');
    const btn = document.getElementById('btnSomFolga');
    if (label) label.innerText = somFolgaLigado ? 'Som ligado' : 'Som';
    if (btn) {
        btn.className = somFolgaLigado
            ? 'px-3 py-1.5 rounded-xl text-xs font-mono-code bg-amber-400/30 hover:bg-amber-400/40 text-amber-100 border border-amber-400/60 transition flex items-center space-x-1.5'
            : 'px-3 py-1.5 rounded-xl text-xs font-mono-code bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 border border-amber-500/40 transition flex items-center space-x-1.5';
    }
    if (somFolgaLigado) iniciarSomFolga();
    else pararSomFolga();
}

function abrirModalConfigFolga() {
    const modal = document.getElementById('modalConfigFolga');
    if (!modal) return;
    atualizarPainelFolga();
    modal.classList.remove('hidden');
}

function fecharModalConfigFolga() {
    const modal = document.getElementById('modalConfigFolga');
    if (modal) modal.classList.add('hidden');
}

async function salvarConfigFolga() {
    const input = document.getElementById('inputDiasParaFolga');
    const valor = parseInt(input ? input.value : 9, 10);
    if (!Number.isFinite(valor) || valor < 1 || valor > 365) {
        mostrarNotificacao("Atenção", "Informe um número de dias entre 1 e 365.", "aviso");
        return;
    }
    const btn = document.getElementById('btnSalvarConfigFolga');
    if (btn && btn.disabled) return;
    botaoSalvando(btn, true);
    try {
        const resposta = await sincronizarComServidorEmSegundoPlano('salvarConfigFolga', { diasParaFolga: valor });
        if (resposta && resposta.cicloFolga) {
            cicloFolgaAtual = resposta.cicloFolga;
            atualizarPainelFolga();
        }
        fecharModalConfigFolga();
        mostrarNotificacao("Salvo", `Ciclo de folga: ${valor} dias trabalhados.`, "sucesso", 2500);
    } catch (e) {
        console.error('[salvarConfigFolga]', e);
        mostrarNotificacao("Erro", "Não foi possível salvar o ciclo de folga.", "aviso", 4000);
    } finally {
        botaoSalvando(btn, false);
    }
}

async function resetarCicloFolga() {
    try {
        const resposta = await sincronizarComServidorEmSegundoPlano('resetarCicloFolga', {});
        if (resposta && resposta.cicloFolga) {
            cicloFolgaAtual = resposta.cicloFolga;
            atualizarPainelFolga();
        }
        mostrarNotificacao("Contagem zerada", "O ciclo recomeça hoje.", "sucesso", 2500);
    } catch (e) {
        console.error('[resetarCicloFolga]', e);
        mostrarNotificacao("Erro", "Não foi possível zerar a contagem.", "aviso", 4000);
    }
}

async function trabalharNaFolga() {
    try {
        const resposta = await sincronizarComServidorEmSegundoPlano('trabalharNaFolga', {});
        if (resposta && resposta.cicloFolga) {
            cicloFolgaAtual = resposta.cicloFolga;
            atualizarPainelFolga();
        }
        mostrarNotificacao("Bora", "A folga fica para o próximo dia.", "sucesso", 2500);
    } catch (e) {
        console.error('[trabalharNaFolga]', e);
        mostrarNotificacao("Erro", "Não foi possível pular a folga.", "aviso", 4000);
    }
}

async function testarFolga() {
    const estaTestando = cicloFolgaAtual && cicloFolgaAtual.modoTeste === true;
    if (estaTestando) {
        await encerrarTesteFolga();
        return;
    }
    try {
        const resposta = await sincronizarComServidorEmSegundoPlano('testarFolga', { ativo: true });
        if (resposta && resposta.cicloFolga) {
            cicloFolgaAtual = resposta.cicloFolga;
            atualizarPainelFolga();
        }
        mostrarNotificacao("Modo teste", "Simulando um dia de folga. Nenhuma missão será lançada.", "atencao", 4000);
    } catch (e) {
        console.error('[testarFolga]', e);
        mostrarNotificacao("Erro", "Não foi possível iniciar o teste.", "aviso", 4000);
    }
}

async function encerrarTesteFolga() {
    try {
        const resposta = await sincronizarComServidorEmSegundoPlano('testarFolga', { ativo: false });
        if (resposta && resposta.cicloFolga) {
            cicloFolgaAtual = resposta.cicloFolga;
            atualizarPainelFolga();
        }
        mostrarNotificacao("Teste encerrado", "Tudo volta ao normal.", "sucesso", 2500);
    } catch (e) {
        console.error('[encerrarTesteFolga]', e);
    }
}

