/* ============================================================
   Assistidos — diário de séries, animes, novelas e filmes
   Dados na planilha Google via /api/assistidos (mesmo esquema do
   módulo limpeza). O localStorage guarda só o último estado bom,
   para a tela não abrir vazia enquanto a rede responde.
   ============================================================ */

(function () {
    'use strict';

    window.__assistidos_v = '1.0.0';

    var API_URL = '/api/assistidos';
    var CHAVE_STORAGE = 'assistidos.itens.v1';

    var ROTULOS_TIPO = { filme: 'Filme', serie: 'Série', anime: 'Anime', desenho: 'Desenho', novela: 'Novela', documentario: 'Documentário' };
    var ROTULOS_STATUS = { assistindo: 'Assistindo', completo: 'Completo', pausado: 'Pausado', largado: 'Largado', quero_ver: 'Quero ver' };

    // ============================================================
    // Camada de dados
    // ============================================================

    var chaveEmMemoria = '';
    function obterChaveAPI() { return chaveEmMemoria; }
    function salvarChaveAPI(c) { chaveEmMemoria = String(c || '').trim(); }

    function reqAPI(metodo, corpo) {
        var opcoes = {
            method: metodo,
            headers: { 'Content-Type': 'application/json', 'X-Api-Key': obterChaveAPI() }
        };
        if (corpo) opcoes.body = JSON.stringify(corpo);
        return fetch(API_URL, opcoes).then(function (r) {
            if (r.status === 401) {
                abrirModalChave('Sessão expirada ou senha incorreta. Entre novamente.');
                throw new Error('NAO_AUTORIZADO');
            }
            return r.json().then(function (j) {
                if (!r.ok) throw new Error(j && j.message ? j.message : ('HTTP ' + r.status));
                return j;
            });
        });
    }

    // ---- Modal da chave de acesso ----
    function abrirModalChave(mensagem) {
        var modal = document.getElementById('modalChaveAcesso');
        if (!modal) return;
        var msg = modal.querySelector('#chaveMensagem');
        if (msg) msg.textContent = mensagem || 'Digite a senha para acessar o diário.';
        var erro = modal.querySelector('#erroChave');
        if (erro) erro.hidden = true;
        var senha = modal.querySelector('#inputChaveAcesso');
        if (senha) senha.value = '';
        modal.hidden = false;
        setTimeout(function () { if (senha) senha.focus(); }, 80);
    }

    function fecharModalChave() {
        var modal = document.getElementById('modalChaveAcesso');
        if (modal) modal.hidden = true;
    }

    function confirmarChaveAcesso(evento) {
        if (evento) evento.preventDefault();
        var input = document.getElementById('inputChaveAcesso');
        var erro = document.getElementById('erroChave');
        if (!input) return;
        var chave = input.value.trim();
        if (!chave) {
            if (erro) { erro.textContent = 'Digite a senha.'; erro.hidden = false; }
            return;
        }
        if (erro) erro.hidden = true;
        var botao = document.querySelector('#formChaveAcesso button[type="submit"]');
        if (botao) { botao.disabled = true; botao.textContent = 'Entrando...'; }
        function firmar() { if (botao) { botao.disabled = false; botao.textContent = 'Entrar'; } }
        function falhar(msg) {
            firmar();
            salvarChaveAPI('');
            if (erro) { erro.textContent = msg; erro.hidden = false; }
        }
        fetch(API_URL, { method: 'GET', headers: { 'X-Api-Key': chave } }).then(function (r) {
            return r.text().then(function (corpo) { return { status: r.status, corpo: corpo }; });
        }).then(function (res) {
            if (res.status === 401) return falhar('Senha incorreta. Tente de novo.');
            if (res.status >= 400) return falhar('Erro ' + res.status + ': ' + res.corpo.slice(0, 140));
            var dados;
            try { dados = JSON.parse(res.corpo); } catch (e) { return falhar('Resposta inválida do servidor.'); }
            if (dados && dados.status === 'error') return falhar('API: ' + (dados.message || 'erro desconhecido'));
            salvarChaveAPI(chave);
            firmar();
            fecharModalChave();
            aplicarDados(dados);
        }).catch(function (e) {
            falhar('Sem conexão: ' + (e && e.message ? e.message : 'falhou'));
        });
    }

    function cacheLocal(lista) {
        try { localStorage.setItem(CHAVE_STORAGE, JSON.stringify(lista)); } catch (e) {}
    }

    function lerCache() {
        try {
            var bruto = localStorage.getItem(CHAVE_STORAGE);
            var dados = bruto ? JSON.parse(bruto) : null;
            return Array.isArray(dados) ? dados : [];
        } catch (e) { return []; }
    }

    // A API devolve a obra com o histórico de episódios dentro.
    function obraParaItem(o) {
        return {
            id: o.id,
            titulo: o.titulo,
            tipo: o.tipo,
            status: o.status,
            temporada: o.temporada || 1,
            epAtual: o.epAtual || 0,
            epTotal: o.epTotal == null ? null : o.epTotal,
            epDuracaoMin: o.epDuracaoMin || 0,
            nota: o.nota,
            onde: o.plataforma || '',
            comentario: o.comentario || '',
            ano: o.ano || '',
            horas: o.horas || 0,
            minutos: o.minutos || 0,
            episodios: (o.episodios || []).map(function (e) {
                return {
                    id: e.id, obraId: e.obraId, obraTitulo: e.obraTitulo,
                    temporada: e.temporada, episodio: e.episodio,
                    nome: e.nome || '', duracaoMin: e.duracaoMin || e.minutos || 0,
                    minutos: e.duracaoMin || e.minutos || 0,
                    plataforma: e.plataforma || o.plataforma || '',
                    data: e.data || '', ano: e.ano || o.ano || '',
                    nota: e.nota, comentario: e.comentario || ''
                };
            }),
            criadoEm: o.criadoEm || '',
            atualizadoEm: o.atualizadoEm || ''
        };
    }

    function aplicarDados(dados) {
        try {
            itens = (dados.obras || []).map(obraParaItem);
            cacheLocal(itens);
            render();
            atualizarResumo(dados.resumo);
        } catch (e) {
            console.error('[assistidos] falha ao desenhar a lista:', e);
            var av = document.getElementById('avisoOffline');
            if (av) { av.hidden = false; av.textContent = 'Erro ao montar a lista: ' + e.message; }
        }
    }

    function carregar() {
        if (!obterChaveAPI()) { abrirModalChave(); return; }
        reqAPI('GET').then(function (r) {
            aplicarDados(r);
            var av = document.getElementById('avisoOffline');
            if (av) av.hidden = true;
        }).catch(function (e) {
            if (e.message === 'NAO_AUTORIZADO') return;
            console.warn('[assistidos] API indisponível:', e.message);
            var el = document.getElementById('avisoOffline');
            if (el) {
                el.hidden = false;
                el.textContent = 'Sem conexão com a planilha: ' + e.message + ' — mostrando os últimos dados salvos.';
            }
        });
    }

    function atualizarResumo(r) {
        var el = document.getElementById('resumo');
        if (!el || !r) return;
        el.hidden = false;
        document.getElementById('resumoAssistindo').textContent = r.assistindo || 0;
        document.getElementById('resumoEps').textContent = r.episodios || 0;
        document.getElementById('resumoHoras').textContent = fmtHoras(r.minutos || 0);
        document.getElementById('resumoMes').textContent = r.esteMes || 0;
    }

    // ============================================================
    // Utilidades
    // ============================================================

    function escaparHTML(txt) {
        return String(txt == null ? '' : txt)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }

    function normalizar(txt) {
        return String(txt || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    }

    function hojeISO() {
        var d = new Date();
        var mes = String(d.getMonth() + 1).padStart(2, '0');
        var dia = String(d.getDate()).padStart(2, '0');
        return d.getFullYear() + '-' + mes + '-' + dia;
    }

    function dataBR(iso) {
        if (!iso) return '';
        var p = String(iso).slice(0, 10).split('-');
        if (p.length !== 3) return iso;
        return p[2] + '/' + p[1] + '/' + p[0];
    }

    // "3h20", "45min", "0min"
    function fmtHoras(min) {
        min = parseInt(min, 10) || 0;
        if (min < 60) return min + ' min';
        var h = Math.floor(min / 60);
        var m = min % 60;
        return h + 'h' + (m ? String(m).padStart(2, '0') : '');
    }

    function estrelas(nota) {
        if (nota === null || nota === undefined || nota === '') return '';
        var n = Math.max(0, Math.min(5, Number(nota)));
        var html = '';
        for (var i = 1; i <= 5; i++) {
            if (n >= i) html += '<span>★</span>';
            else if (n >= i - 0.5) html += '<span class="meia">★</span>';
            else html += '<span class="vazia">★</span>';
        }
        return html;
    }

    function ehSerie(item) {
        return item.tipo !== 'filme' && item.tipo !== 'documentario';
    }

    // Tempo assistido: soma os minutos dos registros; se algum não tem
    // minutos próprios, usa a duração do episódio da obra.
    function minutosObra(item) {
        var soma = 0;
        (item.episodios || []).forEach(function (e) {
            soma += parseInt(e.minutos, 10) || parseInt(item.epDuracaoMin, 10) || 0;
        });
        return soma;
    }

    // ============================================================
    // Estado da tela
    // ============================================================

    var itens = [];
    var filtros = { busca: '', tipo: '', status: '', ordem: 'recentes' };
    var episodiosAbertos = null; // id da obra no modal de episódios

    var elCards = document.getElementById('cards');
    var elVazio = document.getElementById('vazio');
    var elContadorLista = document.getElementById('contadorLista');
    var elContadorTotal = document.getElementById('contadorTotal');
    var elBusca = document.getElementById('busca');
    var elFiltroTipo = document.getElementById('filtroTipo');
    var elFiltroStatus = document.getElementById('filtroStatus');
    var elFiltroOrdem = document.getElementById('filtroOrdem');
    var elModal = document.getElementById('modal');
    var elModalEps = document.getElementById('modalEps');
    var elModalAnotar = document.getElementById('modalAnotar');
    var elFormAnotar = document.getElementById('formAnotar');
    var elErroAnotar = document.getElementById('erroAnotar');
    var elModalTitulo = document.getElementById('modalTitulo');
    var elForm = document.getElementById('formItem');
    var elErroForm = document.getElementById('erroForm');

    function acharItem(id) {
        for (var i = 0; i < itens.length; i++) if (itens[i].id === id) return itens[i];
        return null;
    }

    function listaFiltrada() {
        var lista = itens.filter(function (item) {
            if (filtros.tipo && item.tipo !== filtros.tipo) return false;
            if (filtros.status && item.status !== filtros.status) return false;
            if (filtros.busca) {
                var alvo = normalizar(item.titulo + ' ' + (item.onde || '') + ' ' + (item.comentario || ''));
                if (alvo.indexOf(normalizar(filtros.busca)) === -1) return false;
            }
            return true;
        });

        lista.sort(function (a, b) {
            if (filtros.ordem === 'titulo') return String(a.titulo).localeCompare(String(b.titulo), 'pt-BR');
            if (filtros.ordem === 'nota') return (Number(b.nota) || -1) - (Number(a.nota) || -1);
            if (filtros.ordem === 'progresso') return pctObra(b) - pctObra(a);
            var da = a.atualizadoEm || a.criadoEm || '';
            var db = b.atualizadoEm || b.criadoEm || '';
            if (da === db) return String(a.titulo).localeCompare(String(b.titulo), 'pt-BR');
            return db.localeCompare(da);
        });
        return lista;
    }

    function pctObra(item) {
        var total = parseInt(item.epTotal, 10) || 0;
        var vistos = (item.episodios || []).length;
        if (total > 0) return Math.min(100, Math.round((vistos / total) * 100));
        return 0;
    }

    // ============================================================
    // Card
    // ============================================================

    function cardHTML(item) {
        var eps = item.episodios || [];
        var vistos = eps.length;
        var total = item.epTotal == null ? null : parseInt(item.epTotal, 10);
        var serie = ehSerie(item);
        var pct = total > 0 ? Math.min(100, Math.round((vistos / total) * 100)) : 0;

        // ---- progresso ----
        var progressoHTML = '';
        if (serie) {
            if (total !== null && total > 0) {
                progressoHTML =
                    '<div class="progresso">' +
                        '<div class="progresso-texto">' +
                            '<span>' + vistos + ' / ' + total + ' eps</span>' +
                            '<span>' + pct + '%</span>' +
                        '</div>' +
                        '<div class="barra"><span style="width:' + pct + '%"></span></div>' +
                    '</div>';
            } else {
                progressoHTML =
                    '<div class="progresso">' +
                        '<div class="progresso-texto">' +
                            '<span>' + vistos + (vistos === 1 ? ' episódio visto' : ' episódios vistos') + '</span>' +
                            (vistos ? '<span>até T' + eps[eps.length - 1].temporada + 'E' + eps[eps.length - 1].episodio + '</span>' : '<span class="dica-total">sem total definido</span>') +
                        '</div>' +
                    '</div>';
            }
        }

        // ---- meta ----
        var tempHTML = (serie && parseInt(item.temporada, 10) > 0)
            ? '<span class="tag">T' + escaparHTML(item.temporada) + '</span>' : '';
        var anoHTML = item.ano ? '<span class="tag">' + escaparHTML(item.ano) + '</span>' : '';
        var min = minutosObra(item);
        var tempoHTML = min > 0
            ? '<span class="tag tag-tempo" title="Tempo assistido"><i class="fa-solid fa-clock"></i> ' + fmtHoras(min) + '</span>'
            : '';
        var notaHTML = (item.nota !== null && item.nota !== undefined && item.nota !== '')
            ? '<div class="nota" title="Nota">' + estrelas(item.nota) + '</div>' : '';
        var comentarioHTML = item.comentario
            ? '<p class="card-comentario">“' + escaparHTML(item.comentario) + '”</p>' : '';
        var ondeHTML = item.onde
            ? '<span><i class="fa-solid fa-tv"></i> ' + escaparHTML(item.onde) + '</span>' : '';

        // ---- botões rápidos ----
        var acoesRapidas = '';
        if (serie) {
            var proximo = proximoEpisodio(item);
            if (proximo) {
                acoesRapidas =
                    '<button type="button" class="btn btn-check" data-acao="marcarProximo" data-id="' + escaparHTML(item.id) + '" ' +
                        'title="Marcar ' + escaparHTML('T' + proximo.temporada + 'E' + proximo.episodio) + ' como assistido">' +
                        '<i class="fa-solid fa-check"></i> +1 <span class="mono">T' + proximo.temporada + 'E' + proximo.episodio + '</span>' +
                    '</button>';
            } else if (item.status === 'completo') {
                acoesRapidas = '<span class="concluida"><i class="fa-solid fa-flag-checkered"></i> concluída</span>';
            }
            acoesRapidas +=
                '<button type="button" class="btn btn-ghost btn-mini" data-acao="anotar" data-id="' + escaparHTML(item.id) + '" title="Anotar episódio assistido">' +
                    '<i class="fa-solid fa-circle-plus"></i> anotar' +
                '</button>' +
                '<button type="button" class="btn btn-ghost btn-mini" data-acao="abrirEps" data-id="' + escaparHTML(item.id) + '">' +
                    '<i class="fa-solid fa-list-ol"></i> episódios' + (vistos ? ' (' + vistos + ')' : '') +
                '</button>';
        } else if (item.status !== 'completo') {
            acoesRapidas =
                '<button type="button" class="btn btn-check" data-acao="marcarFilme" data-id="' + escaparHTML(item.id) + '">' +
                    '<i class="fa-solid fa-check"></i> assisti</button>';
        }

        return '' +
            '<article class="card status-card-' + escaparHTML(item.status) + '" data-id="' + escaparHTML(item.id) + '">' +
                '<div class="card-top">' +
                    '<h3 class="card-titulo">' + escaparHTML(item.titulo || 'Sem título') + '</h3>' +
                    '<button type="button" class="btn-perigo" data-acao="remover" data-id="' + escaparHTML(item.id) + '" title="Remover" aria-label="Remover">' +
                        '<i class="fa-solid fa-trash"></i>' +
                    '</button>' +
                '</div>' +
                '<div class="card-meta">' +
                    '<span class="tag">' + escaparHTML(ROTULOS_TIPO[item.tipo] || item.tipo) + '</span>' +
                    '<span class="tag status-' + escaparHTML(item.status) + '">' + escaparHTML(ROTULOS_STATUS[item.status] || item.status) + '</span>' +
                    tempHTML + anoHTML + tempoHTML +
                '</div>' +
                progressoHTML +
                notaHTML +
                comentarioHTML +
                '<div class="card-acoes-rapidas">' + acoesRapidas + '</div>' +
                '<div class="card-footer">' +
                    '<span>' + ondeHTML + '</span>' +
                    '<div class="card-acoes">' +
                        '<button type="button" class="btn-perigo" data-acao="editar" data-id="' + escaparHTML(item.id) + '" title="Editar" aria-label="Editar">' +
                            '<i class="fa-solid fa-pen"></i>' +
                        '</button>' +
                    '</div>' +
                '</div>' +
            '</article>';
    }

    // Próximo episódio na sequência: depois do último visto na temporada
    // atual; se a temporada acabou (e o total conhecido já foi todo visto),
    // começa a próxima.
    function proximoEpisodio(item) {
        var total = item.epTotal == null ? null : parseInt(item.epTotal, 10);
        var vistos = (item.episodios || []).length;
        if (total !== null && total > 0 && vistos >= total) return null;
        if (item.status === 'quero_ver' && vistos === 0) {
            return { temporada: item.temporada || 1, episodio: 1 };
        }
        var eps = (item.episodios || []).slice().sort(function (a, b) {
            return (a.temporada - b.temporada) || (a.episodio - b.episodio);
        });
        if (!eps.length) return { temporada: item.temporada || 1, episodio: 1 };

        var ultimo = eps[eps.length - 1];
        var temporada = ultimo.temporada;
        var mesmoNivel = eps.filter(function (e) { return e.temporada === temporada; });
        var maior = mesmoNivel.reduce(function (m, e) { return Math.max(m, e.episodio); }, 0);
        return { temporada: temporada, episodio: maior + 1 };
    }

    function render() {
        var lista = listaFiltrada();

        if (lista.length === 0) {
            elCards.innerHTML = '';
            elVazio.hidden = false;
            if (itens.length > 0) {
                elVazio.innerHTML = '<i class="fa-regular fa-folder-open"></i> Nenhuma obra com esses filtros.';
            }
        } else {
            elVazio.hidden = true;
            elCards.innerHTML = lista.map(cardHTML).join('');
        }

        elContadorTotal.textContent = itens.length + (itens.length === 1 ? ' obra' : ' obras');
        elContadorLista.textContent = lista.length + ' de ' + itens.length;
    }

    // ============================================================
    // Modal de obra
    // ============================================================

    var campos = {
        id: document.getElementById('campoId'),
        titulo: document.getElementById('campoTitulo'),
        tipo: document.getElementById('campoTipo'),
        status: document.getElementById('campoStatus'),
        temporada: document.getElementById('campoTemporada'),
        epTotal: document.getElementById('campoEpTotal'),
        epDuracao: document.getElementById('campoEpDuracao'),
        ano: document.getElementById('campoAno'),
        nota: document.getElementById('campoNota'),
        onde: document.getElementById('campoOnde'),
        comentario: document.getElementById('campoComentario')
    };

    function limparForm() {
        campos.id.value = '';
        campos.titulo.value = '';
        campos.tipo.value = 'serie';
        campos.status.value = 'assistindo';
        campos.temporada.value = '';
        campos.epTotal.value = '';
        campos.epDuracao.value = '';
        campos.ano.value = '';
        campos.nota.value = '';
        campos.onde.value = '';
        campos.comentario.value = '';
        campos.titulo.classList.remove('invalido');
        elErroForm.hidden = true;
        elErroForm.textContent = '';
    }

    function abrirModal(item) {
        limparForm();
        if (item) {
            elModalTitulo.textContent = 'Editar obra';
            campos.id.value = item.id;
            campos.titulo.value = item.titulo || '';
            campos.tipo.value = item.tipo || 'serie';
            campos.status.value = item.status || 'assistindo';
            campos.temporada.value = item.temporada || '';
            campos.epTotal.value = item.epTotal == null ? '' : item.epTotal;
            campos.epDuracao.value = item.epDuracaoMin || '';
            campos.ano.value = item.ano || '';
            campos.nota.value = (item.nota === null || item.nota === undefined) ? '' : String(item.nota);
            campos.onde.value = item.onde || '';
            campos.comentario.value = item.comentario || '';
        } else {
            elModalTitulo.textContent = 'Nova obra';
        }
        elModal.hidden = false;
        setTimeout(function () { campos.titulo.focus(); }, 30);
    }

    function fecharModal() { elModal.hidden = true; }
    function fecharModalEps() { elModalEps.hidden = true; episodiosAbertos = null; }

    function salvarItem(evento) {
        evento.preventDefault();

        var titulo = campos.titulo.value.trim();
        if (!titulo) {
            campos.titulo.classList.add('invalido');
            elErroForm.textContent = 'Informe o título.';
            elErroForm.hidden = false;
            campos.titulo.focus();
            return;
        }

        var obra = {
            id: campos.id.value.trim(),
            titulo: titulo,
            tipo: campos.tipo.value,
            status: campos.status.value,
            temporada: parseInt(campos.temporada.value, 10) || 0,
            epTotal: campos.epTotal.value === '' ? null : parseInt(campos.epTotal.value, 10),
            epDuracaoMin: parseInt(campos.epDuracao.value, 10) || 0,
            ano: campos.ano.value === '' ? null : parseInt(campos.ano.value, 10),
            nota: campos.nota.value === '' ? null : Number(campos.nota.value),
            plataforma: campos.onde.value.trim(),
            comentario: campos.comentario.value.trim()
        };

        var botao = document.getElementById('btnSalvar');
        if (botao) botao.disabled = true;

        reqAPI('POST', { acao: 'salvarObra', obra: obra }).then(function () {
            fecharModal();
            carregar();
            avisar(obra.id ? 'Alterações salvas.' : '"' + titulo + '" adicionada ao diário.');
        }).catch(function (e) {
            elErroForm.textContent = 'Não foi possível salvar: ' + e.message;
            elErroForm.hidden = false;
        }).finally(function () {
            if (botao) botao.disabled = false;
        });
    }

    // ============================================================
    // Modal de episódios
    // ============================================================

    function abrirEps(id) {
        episodiosAbertos = id;
        desenharEps();
        elModalEps.hidden = false;
    }

    function desenharEps() {
        var item = acharItem(episodiosAbertos);
        if (!item) { fecharModalEps(); return; }

        var eps = (item.episodios || []).slice().sort(function (a, b) {
            return (b.temporada - a.temporada) || (b.episodio - a.episodio) ||
                String(b.data).localeCompare(String(a.data));
        });
        var total = item.epTotal == null ? null : parseInt(item.epTotal, 10);
        var serie = ehSerie(item);

        document.getElementById('epsTitulo').textContent = item.titulo;
        document.getElementById('epsSub').textContent = serie
            ? eps.length + (total ? ' de ' + total : '') + ' episódios · ' + fmtHoras(minutosObra(item)) + ' assistidas'
            : 'Assistido em ' + (eps[0] ? dataBR(eps[0].data) : '—');

        var proximo = serie ? proximoEpisodio(item) : null;

        var formHTML = serie
            ? '<form class="form-ep" id="formEp">' +
                '<div class="form-ep-linha">' +
                    '<label>Temporada <input type="number" id="epTemp" min="1" max="99" value="' + escaparHTML(proximo ? proximo.temporada : (item.temporada || 1)) + '"></label>' +
                    '<label>Episódio <input type="number" id="epNum" min="1" max="999" value="' + escaparHTML(proximo ? proximo.episodio : 1) + '"></label>' +
                    '<label class="largo">Título do episódio <input type="text" id="epNome" maxlength="120" value="" placeholder="opcional"></label>' +
                    '<label>Duração (min) <input type="number" id="epMin" min="0" max="600" step="1" value="' + escaparHTML(item.epDuracaoMin || '') + '" placeholder="' + escaparHTML(item.epDuracaoMin || '45') + '"></label>' +
                    '<label>Data <input type="date" id="epData" value="' + hojeISO() + '"></label>' +
                    '<label>Plataforma <input type="text" id="epPlat" maxlength="40" value="' + escaparHTML(item.onde || '') + '" placeholder="onde assistiu"></label>' +
                    '<button type="submit" class="btn btn-primary"><i class="fa-solid fa-check"></i> Marcar assistido</button>' +
                '</div>' +
                '<p class="dica">Marcar até o episódio <b id="epAteNum">' + escaparHTML(proximo ? proximo.episodio : 1) + '</b> de uma vez: ' +
                    '<button type="button" class="btn-link" id="btnMarcarAte">marcar 1 até o episódio X desta temporada</button>' +
                '</p>' +
                '<p class="erro" id="erroEp" hidden></p>' +
              '</form>'
            : '';

        var cabHTML = eps.length
            ? '<div class="lista-eps-cab"><span>T/E</span><span>Episódio</span><span>Data</span><span>Duração</span><span>Plataforma</span><span></span></div>'
            : '';

        var listaHTML = eps.length
            ? cabHTML + '<ul class="lista-eps">' + eps.map(function (e) {
                var dur = parseInt(e.duracaoMin || e.minutos, 10) || 0;
                return '<li>' +
                    '<span class="ep-cod mono">T' + escaparHTML(e.temporada) + 'E' + escaparHTML(e.episodio) + '</span>' +
                    '<span class="ep-nome">' + (e.nome ? escaparHTML(e.nome) : '<i class="fraco">sem título</i>') + '</span>' +
                    '<span class="ep-data">' + escaparHTML(dataBR(e.data)) + '</span>' +
                    '<span class="ep-min">' + (dur ? escaparHTML(dur + ' min') : '—') + '</span>' +
                    '<span class="ep-plat">' + (e.plataforma ? escaparHTML(e.plataforma) : '—') + '</span>' +
                    (e.nota !== null && e.nota !== undefined && e.nota !== '' ? '<span class="nota nota-mini">' + estrelas(e.nota) + '</span>' : '') +
                    (e.comentario ? '<span class="ep-com">“' + escaparHTML(e.comentario) + '”</span>' : '') +
                    '<button type="button" class="btn-perigo" data-acao="desmarcarEp" data-ep="' + escaparHTML(e.id) + '" title="Desmarcar">' +
                        '<i class="fa-solid fa-rotate-left"></i></button>' +
                '</li>';
            }).join('') + '</ul>'
            : '<p class="vazio-mini">Nenhum episódio marcado ainda.</p>';

        document.getElementById('epsConteudo').innerHTML = formHTML + listaHTML;
    }

    function marcarEpisodio(evento) {
        if (evento) evento.preventDefault();
        var item = acharItem(episodiosAbertos);
        if (!item) return;
        var erro = document.getElementById('erroEp');
        var corpo = {
            acao: 'marcarEp',
            obraId: item.id,
            temporada: parseInt(document.getElementById('epTemp').value, 10) || 1,
            episodio: parseInt(document.getElementById('epNum').value, 10) || 0,
            minutos: document.getElementById('epMin').value,
            data: document.getElementById('epData').value,
            nome: document.getElementById('epNome').value.trim(),
            plataforma: document.getElementById('epPlat').value.trim()
        };
        if (!corpo.episodio) {
            if (erro) { erro.textContent = 'Informe o número do episódio.'; erro.hidden = false; }
            return;
        }
        reqAPI('POST', corpo).then(function () {
            return reqAPI('GET');
        }).then(function (r) {
            aplicarDados(r);
            desenharEps();
            avisar('T' + corpo.temporada + 'E' + corpo.episodio + ' marcado como assistido.');
        }).catch(function (e) {
            if (erro) { erro.textContent = e.message; erro.hidden = false; }
        });
    }

    function marcarAte() {
        var item = acharItem(episodiosAbertos);
        if (!item) return;
        var temporada = parseInt(document.getElementById('epTemp').value, 10) || 1;
        var ate = parseInt(document.getElementById('epNum').value, 10) || 0;
        if (ate <= 0) return;
        if (!confirm('Marcar da T' + temporada + 'E1 até T' + temporada + 'E' + ate + ' como assistidos?')) return;
        reqAPI('POST', { acao: 'marcarAte', obraId: item.id, temporada: temporada, episodio: ate, data: document.getElementById('epData').value })
            .then(function (r) { return reqAPI('GET').then(function (dados) { return { r: r, dados: dados }; }); })
            .then(function (o) {
                aplicarDados(o.dados);
                desenharEps();
                avisar((o.r.inseridos || 0) + ' episódio(s) marcados.');
            })
            .catch(function (e) { alert('Não foi possível marcar: ' + e.message); });
    }

    // Marcar o próximo episódio direto do card (+1)
    function marcarProximo(id) {
        var item = acharItem(id);
        if (!item) return;
        var p = proximoEpisodio(item);
        if (!p) { avisar('Essa obra já está completa.'); return; }
        reqAPI('POST', { acao: 'marcarEp', obraId: id, temporada: p.temporada, episodio: p.episodio })
            .then(function () { return reqAPI('GET'); })
            .then(function (r) {
                aplicarDados(r);
                avisar('T' + p.temporada + 'E' + p.episodio + ' marcado em "' + item.titulo + '".');
            })
            .catch(function (e) { alert('Não foi possível marcar: ' + e.message); });
    }

    function marcarFilme(id) {
        var item = acharItem(id);
        if (!item) return;
        reqAPI('POST', {
            acao: 'marcarEp', obraId: id, temporada: 1, episodio: 1,
            minutos: item.epDuracaoMin || 0, data: hojeISO()
        }).then(function () {
            return reqAPI('POST', { acao: 'salvarObra', obra: {
                id: item.id, titulo: item.titulo, tipo: item.tipo, status: 'completo',
                temporada: 1, epTotal: 1, epDuracaoMin: item.epDuracaoMin || 0,
                nota: item.nota, plataforma: item.onde, comentario: item.comentario, ano: item.ano
            } });
        }).then(function () { return reqAPI('GET'); })
          .then(function (r) { aplicarDados(r); avisar('"' + item.titulo + '" marcado como assistido.'); })
          .catch(function (e) { alert('Não foi possível marcar: ' + e.message); });
    }

    function desmarcarEp(epId) {
        var item = acharItem(episodiosAbertos);
        if (!item) return;
        reqAPI('POST', { acao: 'desmarcarEp', id: epId })
            .then(function () { return reqAPI('GET'); })
            .then(function (r) { aplicarDados(r); desenharEps(); avisar('Episódio desmarcado.'); })
            .catch(function (e) { alert('Não foi possível desmarcar: ' + e.message); });
    }

    // ============================================================
    // Remover
    // ============================================================

    function removerItem(id) {
        var alvo = acharItem(id);
        if (!alvo) return;
        var qtd = (alvo.episodios || []).length;
        var msg = 'Remover "' + alvo.titulo + '" do diário?' +
            (qtd ? ' Isso apaga também os ' + qtd + ' registros de episódios dela.' : '');
        if (!confirm(msg)) return;

        reqAPI('POST', { acao: 'removerObra', id: id }).then(function () {
            carregar();
            avisar('"' + alvo.titulo + '" removida do diário.');
        }).catch(function (e) {
            alert('Não foi possível remover: ' + e.message);
        });
    }

    function editarItem(id) {
        var item = acharItem(id);
        if (item) abrirModal(item);
    }

    // ============================================================
    // Aviso flutuante
    // ============================================================

    var elToast = document.getElementById('toast');
    var elToastTexto = document.getElementById('toastTexto');
    var elToastDesfazer = document.getElementById('toastDesfazer');
    var timerToast = null;
    var acaoDesfazer = null;

    function fecharToast() {
        if (timerToast) { clearTimeout(timerToast); timerToast = null; }
        elToast.hidden = true;
        acaoDesfazer = null;
    }

    function avisar(mensagem, desfazer) {
        elToastTexto.textContent = mensagem;
        acaoDesfazer = desfazer || null;
        elToastDesfazer.hidden = !desfazer;
        elToast.hidden = false;
        if (timerToast) clearTimeout(timerToast);
        timerToast = setTimeout(fecharToast, 5000);
    }

    elToastDesfazer.addEventListener('click', function () {
        var fn = acaoDesfazer;
        fecharToast();
        if (fn) fn();
    });


    // ============================================================
    // Anotar o episódio que acabei de assistir
    // ============================================================

    var anotar = {
        obra: document.getElementById('anotarObra'),
        temp: document.getElementById('anotarTemp'),
        ep: document.getElementById('anotarEp'),
        nome: document.getElementById('anotarNome'),
        duracao: document.getElementById('anotarDuracao'),
        data: document.getElementById('anotarData'),
        plataforma: document.getElementById('anotarPlataforma'),
        nota: document.getElementById('anotarNota'),
        comentario: document.getElementById('anotarComentario')
    };

    function abrirAnotar(obraId) {
        var series = itens.filter(function (i) { return ehSerie(i) && i.status !== 'completo'; });
        if (!series.length) series = itens.filter(ehSerie);
        if (!series.length) {
            avisar('Cadastre uma série primeiro (botão "Nova obra").');
            return;
        }

        anotar.obra.innerHTML = series.map(function (i) {
            return '<option value="' + escaparHTML(i.id) + '">' + escaparHTML(i.titulo) + '</option>';
        }).join('');

        var alvo = obraId ? series.filter(function (i) { return i.id === obraId; })[0] : null;
        if (alvo) anotar.obra.value = alvo.id;

        anotar.data.value = hojeISO();
        anotar.nome.value = '';
        anotar.nota.value = '';
        anotar.comentario.value = '';
        if (elErroAnotar) elErroAnotar.hidden = true;

        preencherAnotarPelaObra();
        elModalAnotar.hidden = false;
        setTimeout(function () { anotar.ep.focus(); }, 30);
    }

    // Ao escolher a série, já sugere o próximo episódio, a duração e a plataforma.
    function preencherAnotarPelaObra() {
        var item = acharItem(anotar.obra.value);
        if (!item) return;
        var p = proximoEpisodio(item);
        anotar.temp.value = p ? p.temporada : (item.temporada || 1);
        anotar.ep.value = p ? p.episodio : 1;
        anotar.duracao.value = item.epDuracaoMin || '';
        anotar.plataforma.value = item.onde || '';
    }

    function fecharAnotar() { elModalAnotar.hidden = true; }

    function salvarAnotar(evento) {
        evento.preventDefault();
        var obraId = anotar.obra.value;
        var item = acharItem(obraId);
        if (!item) { mostrarErroAnotar('Escolha a série.'); return; }

        var temporada = parseInt(anotar.temp.value, 10);
        var episodio = parseInt(anotar.ep.value, 10);
        var duracao = parseInt(anotar.duracao.value, 10);
        var data = anotar.data.value;

        if (!temporada || temporada < 1) { mostrarErroAnotar('Informe a temporada.'); return; }
        if (!episodio || episodio < 1) { mostrarErroAnotar('Informe o número do episódio.'); return; }
        if (!duracao || duracao < 1) { mostrarErroAnotar('Informe a duração exata em minutos.'); return; }
        if (!data) { mostrarErroAnotar('Informe a data em que assistiu.'); return; }

        var corpo = {
            acao: 'marcarEp',
            obraId: obraId,
            temporada: temporada,
            episodio: episodio,
            nome: anotar.nome.value.trim(),
            minutos: duracao,
            data: data,
            plataforma: anotar.plataforma.value.trim(),
            nota: anotar.nota.value === '' ? null : parseInt(anotar.nota.value, 10),
            comentario: anotar.comentario.value.trim()
        };

        var botao = elFormAnotar.querySelector('button[type="submit"]');
        if (botao) botao.disabled = true;

        reqAPI('POST', corpo).then(function () {
            return reqAPI('GET');
        }).then(function (r) {
            aplicarDados(r);
            fecharAnotar();
            avisar('T' + temporada + 'E' + episodio + ' anotado em "' + item.titulo + '".');
        }).catch(function (e) {
            mostrarErroAnotar(e.message);
        }).then(function () {
            if (botao) botao.disabled = false;
        });
    }

    function mostrarErroAnotar(mensagem) {
        if (!elErroAnotar) return;
        elErroAnotar.textContent = mensagem;
        elErroAnotar.hidden = false;
    }

    // ============================================================
    // Eventos
    // ============================================================

    document.getElementById('btnNovo').addEventListener('click', function () { abrirModal(null); });
    document.getElementById('btnAnotar').addEventListener('click', function () { abrirAnotar(null); });
    document.getElementById('btnFecharAnotar').addEventListener('click', fecharAnotar);
    elFormAnotar.addEventListener('submit', salvarAnotar);
    anotar.obra.addEventListener('change', preencherAnotarPelaObra);
    elModalAnotar.addEventListener('click', function (e) { if (e.target === elModalAnotar) fecharAnotar(); });
    document.getElementById('btnCancelar').addEventListener('click', fecharModal);
    document.getElementById('btnFecharModal').addEventListener('click', fecharModal);
    document.getElementById('btnFecharEps').addEventListener('click', fecharModalEps);
    elForm.addEventListener('submit', salvarItem);

    elModal.addEventListener('click', function (e) { if (e.target === elModal) fecharModal(); });
    elModalEps.addEventListener('click', function (e) { if (e.target === elModalEps) fecharModalEps(); });

    document.addEventListener('keydown', function (e) {
        if (e.key !== 'Escape') return;
        if (!elModalAnotar.hidden) fecharAnotar();
        else if (!elModalEps.hidden) fecharModalEps();
        else if (!elModal.hidden) fecharModal();
    });

    elCards.addEventListener('click', function (e) {
        var botao = e.target.closest('[data-acao]');
        if (!botao) return;
        var acao = botao.getAttribute('data-acao');
        var id = botao.getAttribute('data-id');
        if (acao === 'editar') editarItem(id);
        else if (acao === 'remover') removerItem(id);
        else if (acao === 'abrirEps') abrirEps(id);
        else if (acao === 'marcarProximo') marcarProximo(id);
        else if (acao === 'anotar') abrirAnotar(id);
        else if (acao === 'marcarFilme') marcarFilme(id);
    });

    elModalEps.addEventListener('submit', function (e) {
        if (e.target && e.target.id === 'formEp') marcarEpisodio(e);
    });

    elModalEps.addEventListener('click', function (e) {
        if (e.target.closest('#btnMarcarAte')) { marcarAte(); return; }
        var botao = e.target.closest('[data-acao="desmarcarEp"]');
        if (botao) desmarcarEp(botao.getAttribute('data-ep'));
    });

    // Sugere a data de hoje sempre que o campo existir
    elModalEps.addEventListener('input', function (e) {
        if (e.target && e.target.id === 'epNum') {
            var alvo = document.getElementById('epAteNum');
            if (alvo) alvo.textContent = e.target.value || '1';
        }
    });

    elBusca.addEventListener('input', function () { filtros.busca = elBusca.value; render(); });
    elFiltroTipo.addEventListener('change', function () { filtros.tipo = elFiltroTipo.value; render(); });
    elFiltroStatus.addEventListener('change', function () { filtros.status = elFiltroStatus.value; render(); });
    elFiltroOrdem.addEventListener('change', function () { filtros.ordem = elFiltroOrdem.value; render(); });

    window.confirmarChaveAcesso = confirmarChaveAcesso;

    // ---- Início ----
    itens = lerCache();
    render();
    abrirModalChave();
    if (obterChaveAPI()) carregar();
})();
