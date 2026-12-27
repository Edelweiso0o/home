/* ============================================================
   Assistidos — o que estou vendo agora
   Tela 1 (padrão): só as obras que estou assistindo neste mês,
                    com um botão para anotar o episódio.
   Tela 2: histórico e pesquisa (filtros por texto, status, tipo,
           mês e tabela de episódios assistidos).
   Dados na planilha Google via /api/assistidos (abas `obras` e
   `episodios` da planilha "Assistidos — Diário").
   ============================================================ */

(function () {
    'use strict';

    window.__assistidos_v = '2.0.0';

    var API_URL = '/api/assistidos';
    var CHAVE_STORAGE = 'assistidos.itens.v1';

    var ROTULOS_TIPO = { filme: 'Filme', serie: 'Série', anime: 'Anime', desenho: 'Desenho', novela: 'Novela', documentario: 'Documentário' };
    var ROTULOS_STATUS = { assistindo: 'Assistindo', completo: 'Completo', pausado: 'Pausado', largado: 'Largado', quero_ver: 'Quero ver' };

    // v7.40.0: login diário — a sessão salva só vale no dia em que
    // logou; no primeiro acesso do dia seguinte, pede login de novo.
    function hojeLocalISO() {
        var d = new Date();
        return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    }
    var chaveEmMemoria = '';
    try {
        var sessaoSalva = JSON.parse(localStorage.getItem('assistidos.sessao') || 'null');
        if (sessaoSalva && sessaoSalva.token && sessaoSalva.data === hojeLocalISO()) {
            chaveEmMemoria = sessaoSalva.token;
        } else {
            localStorage.removeItem('assistidos.sessao');
        }
    } catch (e) {}
    function obterChaveAPI() { return chaveEmMemoria; }
    function salvarChaveAPI(c) {
        chaveEmMemoria = String(c || '').trim();
        try {
            if (chaveEmMemoria) localStorage.setItem('assistidos.sessao', JSON.stringify({ token: chaveEmMemoria, data: hojeLocalISO() }));
            else localStorage.removeItem('assistidos.sessao');
        } catch (e) {}
    }

    function reqAPI(metodo, corpo) {
        var opcoes = {
            method: metodo,
            headers: { 'Content-Type': 'application/json', 'X-Api-Key': obterChaveAPI() }
        };
        if (corpo) opcoes.body = JSON.stringify(corpo);
        return fetch(API_URL, opcoes).then(function (r) {
            if (r.status === 401) {
                salvarChaveAPI(''); abrirModalChave('Sessão expirada. Entre novamente.');
                throw new Error('NAO_AUTORIZADO');
            }
            return r.json().then(function (j) {
                if (!r.ok) {
                    var erro = new Error(j && j.message ? j.message : ('HTTP ' + r.status));
                    if (j) {
                        if (j.jaMarcado) erro.jaMarcado = true;
                        erro.status = r.status;
                    }
                    throw erro;
                }
                return j;
            });
        });
    }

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
        var usu = modal.querySelector('#inputUsuario'); setTimeout(function () { if (usu && !usu.value) usu.focus(); else if (senha) senha.focus(); }, 80);
    }

    function fecharModalChave() {
        var modal = document.getElementById('modalChaveAcesso');
        if (modal) modal.hidden = true;
    }

    function confirmarChaveAcesso(evento) {
        if (evento) evento.preventDefault();
        var inputUsuario = document.getElementById('inputUsuario');
        var input = document.getElementById('inputChaveAcesso');
        var erro = document.getElementById('erroChave');
        var card = document.getElementById('formChaveAcesso');
        if (!input) return;
        var usuario = inputUsuario ? inputUsuario.value.trim() : '';
        var senha = input.value.trim();
        function falhar(msg) {
            firmar();
            if (erro) { erro.textContent = msg; erro.hidden = false; }
            if (card) { card.classList.remove('login-treme'); void card.offsetWidth; card.classList.add('login-treme'); }
        }
        if (!usuario || !senha) return falhar('Digite usuário e senha.');
        if (erro) erro.hidden = true;
        var botao = document.querySelector('#formChaveAcesso button[type="submit"]');
        if (botao) { botao.disabled = true; botao.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i> Entrando...'; }
        function firmar() { if (botao) { botao.disabled = false; botao.textContent = 'Entrar'; } }
        fetch(API_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ acao: 'login', usuario: usuario, senha: senha })
        }).then(function (r) {
            return r.json().then(function (j) { return { status: r.status, corpo: j }; });
        }).then(function (res) {
            if (res.status === 401) return falhar('Usuário ou senha incorretos.');
            if (res.status >= 400 || !res.corpo || !res.corpo.token) {
                return falhar('Erro ao entrar: ' + ((res.corpo && res.corpo.message) || res.status));
            }
            salvarChaveAPI(res.corpo.token);
            firmar();
            fecharModalChave();
            carregar();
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

    function obraParaItem(o) {
        return {
            id: o.id,
            titulo: o.titulo,
            tituloOriginal: o.tituloOriginal || '',
            tipo: o.tipo,
            status: o.status,
            temporada: o.temporada || 1,
            epTotal: o.epTotal == null ? null : o.epTotal,
            temporadas: o.temporadas == null ? null : o.temporadas,
            // v7.6.0 — totais por temporada { "1": 10, "2": 8 } ou null
            // (obra antiga sem linhas na aba `temporadas`)
            epsPorTemporada: o.epsPorTemporada || null,
            metaDiaria: o.metaDiaria == null ? null : o.metaDiaria,
            poster: o.poster || '',
            epDuracaoMin: o.epDuracaoMin || 0,
            nota: o.nota,
            onde: o.plataforma || '',
            ano: o.ano || '',
            minutos: o.minutos || 0,
            episodios: (o.episodios || []).map(function (e) {
                return {
                    id: e.id, obraId: e.obraId, obraTitulo: e.obraTitulo,
                    temporada: e.temporada, episodio: e.episodio,
                    nome: e.nome || '',
                    nomeOriginalEpisodio: e.nomeOriginalEpisodio || '',
                    duracaoMin: e.duracaoMin || e.minutos || 0,
                    minutos: e.duracaoMin || e.minutos || 0,
                    duracaoSeg: e.duracaoSeg || 0,
                    plataforma: e.plataforma || o.plataforma || '',
                    data: e.data || '', ano: e.ano || o.ano || '',
                    nota: e.nota, ordem: e.ordem || 0
                };
            }),
        };
    }

    function desenharResumo(resumo) {
        var el = document.getElementById('resumoTopo');
        if (!el) return;
        function num(v) { return (v === null || v === undefined || v === '') ? '—' : v; }
        var horas = (resumo && resumo.horas !== null && resumo.horas !== undefined && resumo.horas !== '') ? fmtHoras(Math.round(resumo.horas * 60)) : '—';
        el.innerHTML = '<span><i class="fa-solid fa-tv"></i> <b>' + escaparHTML(num(resumo && resumo.assistindo)) + '</b> assistindo</span>' +
            '<span><i class="fa-solid fa-circle-play"></i> <b>' + escaparHTML(num(resumo && resumo.esteMes)) + '</b> episódios este mês</span>' +
            '<span><i class="fa-solid fa-clock"></i> <b>' + escaparHTML(horas) + '</b> este mês</span>' +
            '<span><i class="fa-solid fa-list"></i> <b>' + escaparHTML(num(resumo && resumo.episodios)) + '</b> episódios no total</span>';
        el.hidden = false;
    }

    function aplicarDados(dados) {
        try {
            itens = (dados.obras || []).map(obraParaItem);
            cacheLocal(itens);
            render();
            desenharResumo(dados.resumo);
        } catch (e) {
            console.error('[assistidos] falha ao desenhar a lista:', e);
            var av = document.getElementById('avisoOffline');
            if (av) { av.hidden = false; av.textContent = 'Erro ao montar a lista: ' + e.message; }
        }
    }

    // v7.3.0: após um POST, a API devolve só o objeto alterado (+ resumo).
    // Funde ele no estado local em vez de baixar a planilha inteira de novo.
    function fundirObra(obraTela) {
        if (!obraTela || !obraTela.id) return false;
        var item = obraParaItem(obraTela);
        var i = -1;
        for (var k = 0; k < itens.length; k++) if (itens[k].id === item.id) { i = k; break; }
        if (i >= 0) itens[i] = item; else itens.push(item);
        cacheLocal(itens);
        render();
        return true;
    }

    function aposPOST(r) {
        if (r && r.obra) {
            fundirObra(r.obra);
            if (r.resumo) desenharResumo(r.resumo);
            return Promise.resolve(r);
        }
        return recarregar().then(function () { return r; });
    }

    function carregar() {
        if (!obterChaveAPI()) { abrirModalChave(); return; }
        reqAPI('GET').then(function (r) {
            assinaturaDados = JSON.stringify(r.obras || []) + JSON.stringify(r.resumo || {});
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

    function recarregar() {
        return reqAPI('GET').then(function (r) { aplicarDados(r); return r; });
    }

    // v7.36.0: episódio salvo por fora (script HBO) aparece ao voltar
    // para a janela/aba, sem F5 e sem polling.
    var assinaturaDados = '';
    var atualizandoAoVoltar = false;
    var atualizacaoPendente = false;
    var ultimoRetorno = 0;
    function algumModalAberto() {
        return !!document.querySelector('.modal-overlay:not([hidden])');
    }
    function atualizarAoVoltar() {
        var agora = Date.now();
        if (agora - ultimoRetorno < 1000 || atualizandoAoVoltar) return;
        ultimoRetorno = agora;
        if (!obterChaveAPI()) return;
        if (algumModalAberto()) { atualizacaoPendente = true; return; }
        atualizandoAoVoltar = true;
        var rolagemJanela = window.scrollY;
        var elHist = document.getElementById('tabelaEps');
        var rolagemHist = elHist ? elHist.scrollTop : 0;
        reqAPI('GET').then(function (r) {
            var assinatura = JSON.stringify(r.obras || []) + JSON.stringify(r.resumo || {});
            if (assinatura !== assinaturaDados) {
                assinaturaDados = assinatura;
                aplicarDados(r);
                window.scrollTo(0, rolagemJanela);
                if (elHist) elHist.scrollTop = rolagemHist;
            }
        }).catch(function () { /* silencioso: mantém o que está na tela */ })
        .then(function () { atualizandoAoVoltar = false; });
    }
    window.addEventListener('focus', atualizarAoVoltar);
    document.addEventListener('visibilitychange', function () {
        if (!document.hidden) atualizarAoVoltar();
    });
    setInterval(function () {
        if (atualizacaoPendente && !algumModalAberto()) {
            atualizacaoPendente = false;
            ultimoRetorno = 0;
            atualizarAoVoltar();
        }
    }, 2000);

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

    function mesAtual() { return hojeISO().slice(0, 7); }

    function dataBR(iso) {
        if (!iso) return '';
        var p = String(iso).slice(0, 10).split('-');
        if (p.length !== 3) return iso;
        return p[2] + '/' + p[1] + '/' + p[0];
    }

    function fmtHoras(min) {
        min = parseInt(min, 10) || 0;
        if (min < 60) return min + ' min';
        var h = Math.floor(min / 60);
        var m = min % 60;
        return h + 'h' + (m ? ' ' + m + 'min' : '');
    }

    // ---- colar tudo: série / temporada / episódio / título / duração ----
    var RE_DURACAO_LINHA = /^(\d{1,2}:\d{2}(:\d{2})?|\d{1,2}\s*h(\s*\d{1,2}\s*m?)?(\s*\d{1,2}\s*s)?|\d{1,2}\s*(h|hs|hora|horas|m|min|mins|minuto|minutos|s|seg|segundos?)|\d{1,2}\s*m\s*\d{1,2}\s*s?|\d{1,2}\s*min\s*\d{1,2}\s*s?)$/i;
    var RE_DATA = /^(\d{1,2}[\/.\-]\d{1,2}[\/.\-]\d{2,4}|\d{4}-\d{1,2}-\d{1,2})$/;

    // aceita 07/12/2026, 7/12/2026, 2026-12-07, 07-12-2026 e devolve ISO (YYYY-MM-DD)
    function dataDaLinha(l) {
        var m = /^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})$/.exec(l);
        if (m) {
            var d = parseInt(m[1], 10), mo = parseInt(m[2], 10), a = parseInt(m[3], 10);
            if (a < 100) a += 2000;
            return a + '-' + ('0' + mo).slice(-2) + '-' + ('0' + d).slice(-2);
        }
        m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(l);
        if (m) return m[1] + '-' + ('0' + parseInt(m[2], 10)).slice(-2) + '-' + ('0' + parseInt(m[3], 10)).slice(-2);
        return '';
    }

    // Lê o texto colado. Ordem preferida das linhas:
    // data > série > ano > temporada > episódio > título > duração > plataforma
    // (a 1ª linha também pode vir com tudo junto: "07/12/2026 · House · 2004 · T1E2 · Paternidade · 00:43:16 · HBO Max")
    function interpretarColarTudo(txt) {
        var bruto = String(txt || '').trim();
        var out = { titulo: '', ano: null, temporada: null, episodio: null, nome: '', duracao: '', data: '', plataforma: '' };
        if (!bruto) return out;

        var linhas = bruto.split(/\r?\n/).map(function (l) { return l.trim(); }).filter(function (l) { return l !== ''; });

        // várias infos numa linha só: quebra por · | ; ou tabulação
        if (linhas.length === 1 && /[·|;\t]/.test(bruto)) {
            linhas = bruto.split(/\s*[·|;\t]\s*/).map(function (l) { return l.trim(); }).filter(Boolean);
        }

        var restantes = [];
        linhas.forEach(function (l) {
            if (!out.data) { var dt = dataDaLinha(l); if (dt) { out.data = dt; return; } }
            if (!out.duracao && RE_DURACAO_LINHA.test(l)) { out.duracao = l; return; }
            var mTE = /^t?(\d{1,2})\s*[ex]\s*(\d{1,3})$/i.exec(l);
            if (mTE) { out.temporada = parseInt(mTE[1], 10); out.episodio = parseInt(mTE[2], 10); return; }
            var mX = /^(\d{1,2})\s*x\s*(\d{1,3})$/i.exec(l);
            if (mX) { out.temporada = parseInt(mX[1], 10); out.episodio = parseInt(mX[2], 10); return; }
            var mTemp = /^(temporada|season|temp\.?|t)\s*(\d{1,2})$/i.exec(l);
            if (mTemp) { out.temporada = parseInt(mTemp[2], 10); return; }
            var mEp = /^(epis[oó]dio|episode|ep\.?|e)\s*(\d{1,3})$/i.exec(l);
            if (mEp) { out.episodio = parseInt(mEp[2], 10); return; }
            if (/^\d{1,4}$/.test(l)) {
                var n = parseInt(l, 10);
                if (n >= 1900 && n <= 2100) {
                    // primeiro número de 4 dígitos é o ano; um segundo número nessa faixa é episódio
                    if (out.ano === null) { out.ano = n; return; }
                    if (out.episodio === null) { out.episodio = n; return; }
                }
                if (out.temporada === null) { out.temporada = n; return; }
                if (out.episodio === null) { out.episodio = n; return; }
            }
            restantes.push(l);
        });

        // a 1ª sobra é a série; depois disso, o que vier é título; a última sobra pode ser a plataforma
        if (restantes.length) out.titulo = restantes.shift();
        if (restantes.length) out.nome = restantes.join(' ');

        // a plataforma vem depois do título: se a última palavra for um serviço conhecido, separa
        var servicos = ['netflix', 'hbo max', 'max', 'disney+', 'disney plus', 'prime video', 'amazon prime',
            'apple tv+', 'apple tv', 'paramount+', 'globoplay', 'star+', 'star plus', 'crunchyroll', 'spotify',
            'youtube', 'pluto tv', 'plex', 'starz', 'hulu', 'peacock', 'mubi', 'looke', 'claro tv', 'sky'];
        if (out.nome) {
            var partes = out.nome.split(' ');
            var ultima = partes[partes.length - 1];
            var penultima = partes.length > 1 ? normalizar(partes[partes.length - 2]) : '';
            if (partes.length > 2 && (penultima === 'hbo' || penultima === 'disney' || penultima === 'apple' ||
                penultima === 'prime' || penultima === 'paramount' || penultima === 'pluto' || penultima === 'amazon')) {
                // "HBO Max", "Disney Plus"…
                var duas = partes[partes.length - 2] + ' ' + ultima;
                if (servicos.indexOf(normalizar(duas)) !== -1) {
                    partes.pop(); partes.pop();
                    out.plataforma = duas;
                    out.nome = partes.join(' ');
                    return out;
                }
            }
            if (partes.length > 1 && servicos.indexOf(normalizar(ultima)) !== -1) {
                out.plataforma = partes.pop();
                out.nome = partes.join(' ');
            }
        }
        return out;
    }

    function aplicarColarTudo(txt) {
        var d = interpretarColarTudo(txt);
        if (!d.titulo) { avisarNoModal('Não consegui ler. Cole data, série, temporada, episódio, título, duração e plataforma.', 'erro'); return; }

        // série: procura uma obra com esse título; se não houver, sugere cadastrar
        var achada = null;
        var alvo = normalizar(d.titulo);
        itens.forEach(function (i) {
            if (!achada && normalizar(i.titulo) === alvo) achada = i;
        });
        if (!achada) {
            itens.forEach(function (i) {
                if (!achada && normalizar(i.titulo).indexOf(alvo) !== -1) achada = i;
            });
        }

        if (achada) {
            if (!candidatasNoSelect(achada.id)) {
                anotar.obra.insertAdjacentHTML('beforeend',
                    '<option value="' + escaparHTML(achada.id) + '">' + escaparHTML(achada.titulo) + '</option>');
            }
            anotar.obra.value = achada.id;
        } else {
            var opcao = null;
            for (var i = 0; i < anotar.obra.options.length; i++) {
                if (normalizar(anotar.obra.options[i].text) === alvo) { opcao = anotar.obra.options[i]; break; }
            }
            if (opcao) anotar.obra.value = opcao.value;
            avisarNoModal('"' + d.titulo + '" não está cadastrada. Cadastre em Nova série e cole de novo.', 'erro');
        }

        if (d.data) anotar.data.value = d.data;
        if (d.temporada) anotar.temp.value = d.temporada;
        if (d.episodio) anotar.ep.value = d.episodio;
        if (d.nome) anotar.nome.value = d.nome;
        if (d.plataforma) anotar.plataforma.value = d.plataforma;
        if (d.duracao) anotar.duracao.value = segParaHMS(lerDuracao(d.duracao));
        else if (achada) preencherDuracaoPelaObra(achada);

        // a caixa continua aberta: você confere e clica em "preencher campos" de novo se precisar
        if (d.titulo) avisarNoModal('Campos preenchidos com "' + d.titulo + '".');
    }

    function candidatasNoSelect(id) {
        for (var i = 0; i < anotar.obra.options.length; i++) if (anotar.obra.options[i].value === id) return true;
        return false;
    }

    function preencherDuracaoPelaObra(item) {
        if (item && item.epDuracaoMin) anotar.duracao.value = segParaHMS(item.epDuracaoMin * 60);
    }

    // ícone de colar: lê a área de transferência e joga no campo
    function colarNoCampo() {
        if (!colarTudoTexto) return;
        if (navigator.clipboard && navigator.clipboard.readText) {
            navigator.clipboard.readText().then(function (t) {
                if (t && t.trim()) {
                    colarTudoTexto.value = t.trim().replace(/\s*\n\s*/g, ' · ');
                    avisarNoModal('Colado. Clique na varinha para preencher os campos.');
                } else {
                    avisarNoModal('A área de transferência está vazia.', 'erro');
                }
            }).catch(function () {
                colarTudoTexto.focus();
                avisarNoModal('O navegador não liberou a colagem. Use Ctrl+V no campo.', 'erro');
            });
            return;
        }
        colarTudoTexto.focus();
    }

    // varinha: interpreta o texto do campo e preenche tudo
    function preencherColarTudo() {
        var texto = colarTudoTexto ? colarTudoTexto.value : '';
        if (!texto || !texto.trim()) { avisarNoModal('Cole os dados no campo primeiro.', 'erro'); return; }
        aplicarColarTudo(texto);
    }

    // Duração exata: a planilha guarda em segundos (coluna duracao_seg).
    function lerDuracao(txt) {
        var t = String(txt || '').trim().toLowerCase();
        if (!t) return 0;

        // formatos com letras: 1h 2m 3s, 47m05s, 47 min, 1 hora
        if (/[a-z]/.test(t)) {
            var h = /([\d.,]+)\s*h/.exec(t);
            var m = /([\d.,]+)\s*m/.exec(t);
            var sg = /([\d.,]+)\s*s/.exec(t);
            if (h || m || sg) {
                var num = function (x) { return x ? parseFloat(String(x[1]).replace(',', '.')) || 0 : 0; };
                return Math.round(num(h) * 3600 + num(m) * 60 + num(sg));
            }
            // "47 minutos" / "1 hora"
            var so = /([\d.,]+)/.exec(t);
            if (so) {
                var v = parseFloat(String(so[1]).replace(',', '.')) || 0;
                return Math.round(/hora/.test(t) ? v * 3600 : v * 60);
            }
            return 0;
        }

        // formatos com dois-pontos: 1:02:03 / 47:05 / 47:5
        if (t.indexOf(':') !== -1) {
            var p = t.split(':').map(function (x) { return parseInt(x, 10) || 0; });
            if (p.length >= 3) return p[0] * 3600 + p[1] * 60 + p[2];
            if (p.length === 2) return p[0] * 60 + p[1];
            return p[0] * 60;
        }

        // só números: 00:47:05 colado sem pontuação, ou minutos soltos
        // "47.05" (ponto/vírgula como separador de segundos) vira 47:05
        var pt = t.replace(',', '.');
        if (/^\d{1,2}[.]\d{2}$/.test(pt)) {
            var partes = pt.split('.');
            return (parseInt(partes[0], 10) || 0) * 60 + (parseInt(partes[1], 10) || 0);
        }

        var so2 = t.replace(/\D/g, '');
        if (!so2) return 0;
        // 3 ou 4 dígitos colados = mm:ss (4705 = 47:05)
        if (so2.length === 3 || so2.length === 4) return lerDuracao(mascararDuracao(so2));
        if (so2.length >= 5) return lerDuracao(mascararDuracao(so2));
        return (parseInt(so2, 10) || 0) * 60;
    }

    // 4705 -> 47:05 ; 4705 0 -> 47:05 ... (2 dígitos: min ; 4: hh:mm ; 6: hh:mm:ss)
    function mascararDuracao(digitos) {
        var d = String(digitos).replace(/\D/g, '').slice(0, 6);
        if (d.length <= 2) return d;
        if (d.length <= 4) return d.slice(0, 2) + ':' + d.slice(2);
        return d.slice(0, 2) + ':' + d.slice(2, 4) + ':' + d.slice(4);
    }

    function segParaHMS(seg) {
        seg = Math.max(0, parseInt(seg, 10) || 0);
        var h = Math.floor(seg / 3600);
        var m = Math.floor((seg % 3600) / 60);
        var s2 = seg % 60;
        return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0') + ':' + String(s2).padStart(2, '0');
    }

    // v7.3.0: segundos é a fonte; minutos antigos só como fallback legado.
    function duracaoSegEp(e, item) {
        if (e && e.duracaoSeg) return parseInt(e.duracaoSeg, 10) || 0;
        var min = (e && (e.duracaoMin || e.minutos)) || (item && item.epDuracaoMin) || 0;
        return (parseInt(min, 10) || 0) * 60;
    }

    var NOMES_MES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
    function nomeMes(chave) {
        var p = String(chave || '').split('-');
        if (p.length !== 2) return chave;
        return NOMES_MES[parseInt(p[1], 10) - 1] + ' de ' + p[0];
    }

    function ehSerie(item) {
        return item.tipo !== 'filme' && item.tipo !== 'documentario';
    }

    // Episódios únicos (T+E), ignorando reassistidas: é o que conta como progresso.
    function epsUnicos(item) {
        var vistos = {};
        (item.episodios || []).forEach(function (e) {
            vistos['T' + e.temporada + 'E' + e.episodio] = true;
        });
        return Object.keys(vistos).length;
    }

    function minutosObra(item) {
        var soma = 0;
        (item.episodios || []).forEach(function (e) {
            soma += Math.round(duracaoSegEp(e, item) / 60);
        });
        return soma;
    }

    function pctObra(item) {
        var total = parseInt(item.epTotal, 10) || 0;
        var vistos = epsUnicos(item);
        if (total > 0) return Math.min(100, Math.round((vistos / total) * 100));
        return 0;
    }

    // Último episódio ASSISTIDO = o de data mais recente (não o de maior T/E).
    function ultimoEpisodio(item) {
        var eps = item.episodios || [];
        if (!eps.length) return null;
        var melhor = eps[0];
        for (var i = 1; i < eps.length; i++) {
            var a = String(eps[i].data || '');
            var b = String(melhor.data || '');
            if (a > b) { melhor = eps[i]; continue; }
            if (a === b) {
                // mesma data: vale o T/E maior
                if ((eps[i].temporada - melhor.temporada) || (eps[i].episodio - melhor.episodio) > 0) melhor = eps[i];
            }
        }
        return melhor;
    }

    // Episódios em ordem cronológica (mais antigo primeiro).
    function epsPorData(item) {
        return (item.episodios || []).slice().sort(function (a, b) {
            var d = String(a.data || '').localeCompare(String(b.data || ''));
            if (d) return d;
            return (a.temporada - b.temporada) || (a.episodio - b.episodio);
        });
    }

    function proximoEpisodio(item) {
        var eps = item.episodios || [];
        var total = item.epTotal == null ? null : parseInt(item.epTotal, 10);
        if (total > 0 && epsUnicos(item) >= total) return null;
        if (!eps.length) return { temporada: parseInt(item.temporada, 10) || 1, episodio: 1 };
        var maior = eps.slice().sort(function (a, b) {
            return (b.temporada - a.temporada) || (b.episodio - a.episodio);
        })[0];
        // v7.6.0 — se a temporada do último visto já acabou (total por
        // temporada conhecido), o próximo é o 1º da temporada seguinte
        // (ex.: T1 tem 10 eps e o último foi T1E10 -> sugere T2E1).
        // Sem totais por temporada, mantém o comportamento de antes.
        var mapa = item.epsPorTemporada || null;
        if (mapa && mapa[String(maior.temporada)] != null &&
            maior.episodio >= parseInt(mapa[String(maior.temporada)], 10)) {
            return { temporada: maior.temporada + 1, episodio: 1 };
        }
        return { temporada: maior.temporada, episodio: maior.episodio + 1 };
    }


    var itens = [];
    var filtros = { busca: '', tipo: '', status: '', mes: '', ordem: 'recentes' };
    var filtrosAgora = { busca: '', tipo: '', status: '', plataforma: '', mes: mesAtual(), temporada: '', dataInicio: '', dataFim: '', ordem: 'recentes' };
    var episodiosAbertos = null;

    var elCardsAgora = document.getElementById('cardsAgora');
    var elCabecalhoEps = document.getElementById('cabecalhoEps');
    var elTabela = document.getElementById('tabelaEps');
    var elBuscaAgora = document.getElementById('buscaAgora');
    var elFiltroAgoraTipo = document.getElementById('filtroAgoraTipo');
    var elFiltroAgoraPlataforma = document.getElementById('filtroAgoraPlataforma');
    var elFiltroAgoraOrdem = document.getElementById('filtroAgoraOrdem');
    var elFiltroAgoraMes = document.getElementById('filtroAgoraMes');
    var elFiltroAgoraTemporada = document.getElementById('filtroAgoraTemporada');
    var elFiltroAgoraDataInicio = document.getElementById('filtroAgoraDataInicio');
    var elFiltroAgoraDataFim = document.getElementById('filtroAgoraDataFim');

    function acharItem(id) {
        for (var i = 0; i < itens.length; i++) if (itens[i].id === id) return itens[i];
        return null;
    }

    // v7.10.0: filtros que valem por episódio (mês, temporada e período
    // de datas). Um episódio "casa" se passar em todos os que estiverem
    // preenchidos; datas inicial/final são inclusive.
    function epCasaFiltros(e) {
        if (filtrosAgora.mes && String(e.data || '').slice(0, 7) !== filtrosAgora.mes) return false;
        if (filtrosAgora.temporada && String(e.temporada) !== String(filtrosAgora.temporada)) return false;
        if (filtrosAgora.dataInicio && String(e.data || '') < filtrosAgora.dataInicio) return false;
        if (filtrosAgora.dataFim && String(e.data || '') > filtrosAgora.dataFim) return false;
        return true;
    }
    function temFiltroDeEp() {
        return !!(filtrosAgora.mes || filtrosAgora.temporada || filtrosAgora.dataInicio || filtrosAgora.dataFim);
    }

    // v7.12.0 — opções facetadas dos selects: cada select só lista
    // valores que dão resultado dentro dos OUTROS filtros ativos.
    // `exceto` é o filtro do próprio select, ignorado no cálculo.
    function epCasaExceto(e, exceto) {
        if (exceto !== 'mes' && filtrosAgora.mes && String(e.data || '').slice(0, 7) !== filtrosAgora.mes) return false;
        if (exceto !== 'temporada' && filtrosAgora.temporada && String(e.temporada) !== String(filtrosAgora.temporada)) return false;
        if (filtrosAgora.dataInicio && String(e.data || '') < filtrosAgora.dataInicio) return false;
        if (filtrosAgora.dataFim && String(e.data || '') > filtrosAgora.dataFim) return false;
        return true;
    }
    function obraPassaExceto(item, exceto) {
        if (filtrosAgora.status && item.status !== filtrosAgora.status) return false;
        if (filtrosAgora.tipo && item.tipo !== filtrosAgora.tipo) return false;
        if (exceto !== 'plataforma' && filtrosAgora.plataforma && normalizar(item.onde) !== normalizar(filtrosAgora.plataforma)) return false;
        if (filtrosAgora.busca) {
            var alvo = normalizar(item.titulo + ' ' + (item.onde || '') + ' ' +
                (item.episodios || []).map(function (e) { return e.nome; }).join(' '));
            if (alvo.indexOf(normalizar(filtrosAgora.busca)) === -1) return false;
        }
        return true;
    }

    // ---- tela 1: assistindo agora ----
    function obrasDoMes() {
        return itens.filter(function (item) {
            if (temFiltroDeEp()) {
                // filtro por episódio ativo: só obras com ALGUM episódio que casa
                var temEp = (item.episodios || []).some(epCasaFiltros);
                if (!temEp) return false;
            } else if (item.status !== 'assistindo') {
                return false;
            }
            if (filtrosAgora.status && item.status !== filtrosAgora.status) return false;
            if (filtrosAgora.tipo && item.tipo !== filtrosAgora.tipo) return false;
            if (filtrosAgora.plataforma && normalizar(item.onde) !== normalizar(filtrosAgora.plataforma)) return false;
            if (filtrosAgora.busca) {
                var alvo = normalizar(item.titulo + ' ' + (item.onde || '') + ' ' +
                    (item.episodios || []).map(function (e) { return e.nome; }).join(' '));
                if (alvo.indexOf(normalizar(filtrosAgora.busca)) === -1) return false;
            }
            return true;
        }).sort(compararOrdem);
    }

    // v7.12.0 — recência de uma obra = posição do episódio mais embaixo
    // na aba `episodios` (`ordem`): episódio novo entra no fim da aba,
    // então posição maior = anotado por último. É a ordem da aba pura,
    // sem a data do episódio mandar (pedido dele: classificar pela
    // ordem da aba episódios).
    function recenciaObra(item) {
        var maior = 0;
        (item.episodios || []).forEach(function (e) {
            if ((e.ordem || 0) > maior) maior = e.ordem || 0;
        });
        return maior;
    }

    // Ordem escolhida no select, valendo para cards e histórico.
    function compararOrdem(a, b) {
        if (filtrosAgora.ordem === 'titulo') return String(a.titulo).localeCompare(String(b.titulo), 'pt-BR');
        if (filtrosAgora.ordem === 'progresso') return pctObra(b) - pctObra(a);
        if (filtrosAgora.ordem === 'episodios') return (b.episodios || []).length - (a.episodios || []).length;
        // padrão "recentes": ordem da aba episódios, último anotado primeiro
        var ra = recenciaObra(a), rb = recenciaObra(b);
        if (ra !== rb) return rb - ra;
        // sem episódio nenhum: as que ainda não começaram vão para o fim
        return String(a.titulo).localeCompare(String(b.titulo), 'pt-BR');
    }

    // agrupa as linhas por série, na ordem em que as séries chegam na
    // lista (episodiosDoHistorico já ordena tudo antes de paginar) e,
    // dentro de cada série, do mais recente para o mais antigo
    function agruparLinhasEp(lista, totaisPorSerie) {
        var posicaoSerie = {};
        lista.forEach(function (t, i) {
            if (posicaoSerie[t.obra.id] === undefined) posicaoSerie[t.obra.id] = i;
        });
        var ordenada = lista.slice().sort(function (a, b) {
            if (a.obra.id !== b.obra.id) return posicaoSerie[a.obra.id] - posicaoSerie[b.obra.id];
            // ordem da aba episódios: último anotado primeiro
            if ((b.ep.ordem || 0) !== (a.ep.ordem || 0)) return (b.ep.ordem || 0) - (a.ep.ordem || 0);
            var d = String(b.ep.data || '').localeCompare(String(a.ep.data || ''));
            if (d) return d;
            return (b.ep.temporada - a.ep.temporada) || (b.ep.episodio - a.ep.episodio);
        });
        // quantos episódios cada série tem: no total filtrado, quando
        // informado (a página pode cortar uma série ao meio); senão, nesta lista
        var qtdPorSerie = totaisPorSerie || {}, totalPorSerie = {};
        ordenada.forEach(function (t) {
            if (!totaisPorSerie) qtdPorSerie[t.obra.id] = (qtdPorSerie[t.obra.id] || 0) + 1;
            totalPorSerie[t.obra.id] = t.obra;
        });

        var html = '', anterior = null;
        ordenada.forEach(function (t) {
            if (anterior !== t.obra.id) {
                var o = totalPorSerie[t.obra.id];
                var meta = o && o.epTotal != null && parseInt(o.epTotal, 10) > 0 ? ' / ' + parseInt(o.epTotal, 10) : '';
                var extras = [];
                if (o && o.ano) extras.push(String(o.ano));
                if (o && o.onde) extras.push(o.onde);
                var detalhe = extras.length ? ' · ' + extras.map(function (x) { return escaparHTML(x); }).join(' · ') : '';
                html += '<div class="sep-serie"><span>' + escaparHTML(t.obra.titulo) + detalhe + '</span>' +
                    '<span class="sep-serie-qtd">' + qtdPorSerie[t.obra.id] + meta + ' eps</span></div>';
            }
            anterior = t.obra.id;
            html += linhaEpHTML(t, true);
        });
        return html;
    }

    function linhaEpHTML(t, comObra) {
        var e = t.ep;
        var obraTitulo = t.obra && t.obra.titulo ? t.obra.titulo : (e.obraTitulo || '');
        var acoes = '<span class="ep-acoes">' +
            '<button type="button" class="btn-icone-acao" data-acao="editarEp" data-ep="' + escaparHTML(e.id) + '" title="Editar episódio">' +
                '<i class="fa-solid fa-pen"></i></button>' +
            '<button type="button" class="btn-icone-acao btn-icone-perigo" data-acao="excluirEp" data-ep="' + escaparHTML(e.id) + '" title="Excluir registro">' +
                '<i class="fa-solid fa-trash"></i></button>' +
        '</span>';

        // histórico: Data > T/Ep > Título > Duração > Ações
        // (Ano e Plataforma da obra aparecem uma só vez no separador da série)
        if (comObra) {
            var tituloOriginalEp = e.nomeOriginalEpisodio || e.nome || '';
            var tituloPtEp = e.nomeOriginalEpisodio ? (e.nome || '') : '';
            return '<div class="linha-ep">' +
                '<span class="ep-data mono">' + escaparHTML(dataBR(e.data)) + '</span>' +
                '<span class="mono ep-cod">T' + escaparHTML(e.temporada) + 'E' + escaparHTML(e.episodio) + '</span>' +
                '<span class="ep-nome">' + (tituloOriginalEp ? escaparHTML(tituloOriginalEp) : '<span class="fraco">sem título</span>') + '</span>' +
                '<span class="ep-nome">' + (tituloPtEp ? escaparHTML(tituloPtEp) : '<span class="fraco">—</span>') + '</span>' +
                '<span class="ep-min mono">' + escaparHTML(duracaoSegEp(e, t.obra) ? segParaHMS(duracaoSegEp(e, t.obra)) : '—') + '</span>' +
                acoes +
            '</div>';
        }

        // modal de episódios: [x] Data > T/E > Títulos > Duração > Plataforma > Ações
        return '<div class="linha-ep">' +
            (modoEditarDatas
                ? '<input type="checkbox" class="ep-selecionar" data-ep="' + escaparHTML(e.id) + '"' +
                    (epsSelecionados[e.id] ? ' checked' : '') + ' aria-label="Selecionar episódio">'
                : '<span></span>') +
            '<span class="ep-data mono">' + escaparHTML(dataBR(e.data)) + '</span>' +
            '<span class="mono ep-cod">T' + escaparHTML(e.temporada) + 'E' + escaparHTML(e.episodio) + '</span>' +
            '<span class="ep-nome">' + ((e.nomeOriginalEpisodio || e.nome) ? escaparHTML(e.nomeOriginalEpisodio || e.nome) : '<span class="fraco">sem título</span>') + '</span>' +
            '<span class="ep-nome">' + (e.nomeOriginalEpisodio && e.nome ? escaparHTML(e.nome) : '<span class="fraco">—</span>') + '</span>' +
            '<span class="ep-min mono">' + escaparHTML(duracaoSegEp(e, t.obra) ? segParaHMS(duracaoSegEp(e, t.obra)) : '—') + '</span>' +
            '<span class="ep-plat">' + escaparHTML(e.plataforma || '—') + '</span>' +
            acoes +
        '</div>';
    }

    function cardAgoraHTML(item) {
        var eps = item.episodios || [];
        var vistos = epsUnicos(item);
        var total = item.epTotal == null ? null : parseInt(item.epTotal, 10);
        var pct = pctObra(item);
        var prox = proximoEpisodio(item);
        var ult = ultimoEpisodio(item);
        var min = minutosObra(item);

        var progressoHTML = '';
        if (total > 0) {
            progressoHTML =
                '<div class="progresso">' +
                    '<div class="progresso-texto"><span>' + vistos + ' / ' + total + ' eps</span><span>' + pct + '%</span></div>' +
                    '<div class="barra"><span style="width:' + pct + '%"></span></div>' +
                '</div>';
        } else {
            progressoHTML =
                '<div class="progresso"><div class="progresso-texto">' +
                    '<span>' + vistos + (vistos === 1 ? ' episódio visto' : ' episódios vistos') + '</span>' +
                    (ult ? '<span>até T' + escaparHTML(ult.temporada) + 'E' + escaparHTML(ult.episodio) + '</span>' : '<span class="dica-total">sem episódio ainda</span>') +
                '</div></div>';
        }

        var ultimoHTML = ult
            ? '<div class="ultimo-ep">' +
                '<span class="ultimo-ep-titulo">' +
                    '<i class="fa-solid fa-check"></i> ' +
                    '<b>T' + escaparHTML(ult.temporada) + 'E' + escaparHTML(ult.episodio) + '</b> ' +
                    (ult.nome ? escaparHTML(ult.nome) : '<span class="fraco">sem título</span>') +
                '</span>' +
                '<span class="ultimo-ep-data fraco">' + escaparHTML(dataBR(ult.data)) +
                    (duracaoSegEp(ult, item) ? ' · ' + escaparHTML(segParaHMS(duracaoSegEp(ult, item))) : '') +
                '</span>' +
              '</div>'
            : '<div class="ultimo-ep fraco">nenhum episódio anotado ainda</div>';

        var botaoPrincipal = prox
            ? '<button type="button" class="btn btn-check btn-grande" data-acao="anotar" data-id="' + escaparHTML(item.id) + '">' +
                '<i class="fa-solid fa-circle-plus"></i> Anotar T' + prox.temporada + 'E' + prox.episodio +
              '</button>'
            : '<span class="concluida"><i class="fa-solid fa-flag-checkered"></i> concluída</span>';

        return '' +
            '<article class="card status-card-' + escaparHTML(item.status) + '" data-id="' + escaparHTML(item.id) + '">' +
                '<div class="card-top">' +
                    '<h3 class="card-titulo">' + escaparHTML(item.titulo || 'Sem título') + '</h3>' +
                    '<div class="card-acoes">' +
                        (item.poster
                            ? '<button type="button" class="btn-icon btn-mini btn-poster" data-acao="poster" data-id="' + escaparHTML(item.id) + '" title="Ver poster"><i class="fa-solid fa-image"></i></button>'
                            : '') +
                        '<button type="button" class="btn-icon btn-mini" data-acao="editar" data-id="' + escaparHTML(item.id) + '" title="Editar série"><i class="fa-solid fa-pen"></i></button>' +
                        '<button type="button" class="btn-icon btn-mini" data-acao="excluirObra" data-id="' + escaparHTML(item.id) + '" title="Excluir série"><i class="fa-solid fa-trash"></i></button>' +
                    '</div>' +
                '</div>' +
                '<div class="card-meta">' +
                    '<span class="tag status-' + escaparHTML(item.status) + '">' + escaparHTML(ROTULOS_STATUS[item.status] || item.status) + '</span>' +
                    '<span class="tag">' + escaparHTML(ROTULOS_TIPO[item.tipo] || item.tipo) + '</span>' +
                    (item.onde ? '<span class="tag"><i class="fa-solid fa-tv"></i> ' + escaparHTML(item.onde) + '</span>' : '') +
                    (item.ano ? '<span class="tag">' + escaparHTML(item.ano) + '</span>' : '') +
                    (min > 0 ? '<span class="tag tag-tempo"><i class="fa-solid fa-clock"></i> ' + fmtHoras(min) + '</span>' : '') +
                '</div>' +
                progressoHTML +
                ultimoHTML +
                '<div class="card-acoes-rapidas">' + botaoPrincipal +
                    '<button type="button" class="btn btn-ghost btn-mini" data-acao="abrirEps" data-id="' + escaparHTML(item.id) + '">' +
                        '<i class="fa-solid fa-list-ol"></i> eps (' + vistos + ')' +
                    '</button>' +
                    (item.metaDiaria > 0
                        ? '<button type="button" class="btn btn-ghost btn-mini" data-acao="metaDiaria" data-id="' + escaparHTML(item.id) + '">' +
                            '<i class="fa-solid fa-bullseye"></i> meta' +
                          '</button>'
                        : '') +
                    (item.epsPorTemporada && Object.keys(item.epsPorTemporada).length
                        ? '<button type="button" class="btn btn-ghost btn-mini" data-acao="temporadas" data-id="' + escaparHTML(item.id) + '">' +
                            '<i class="fa-solid fa-layer-group"></i> temp.' +
                          '</button>'
                        : '') +
                '</div>' +
            '</article>';
    }

    // ---- carrossel dos cards ----
    var indiceCarrossel = 0;

    // 3 posições fixas no desktop, 1 no celular
    function porPagina() { return window.innerWidth <= 700 ? 1 : 3; }

    function paginasDoCarrossel(total) { return Math.max(1, Math.ceil(total / porPagina())); }

    function moverCarrossel(passo, total) {
        var paginas = paginasDoCarrossel(total);
        indiceCarrossel = Math.min(Math.max(0, indiceCarrossel + passo), paginas - 1);
        desenharAgora();
    }


    // ---- calculadora de tempo (v7.50.0) ----
    document.getElementById('btnCalculadora').addEventListener('click', function () {
        desenharCalculadora();
        document.getElementById('modalCalculadora').hidden = false;
    });
    document.getElementById('btnFecharCalc').addEventListener('click', function () {
        document.getElementById('modalCalculadora').hidden = true;
    });
    document.addEventListener('keydown', function (ev) {
        if (ev.key === 'Escape') document.getElementById('modalCalculadora').hidden = true;
    });
    var calcQtd = {};
    try { calcQtd = JSON.parse(localStorage.getItem('assistidos.calcQtd') || '{}'); } catch (e) { calcQtd = {}; }
    var calcInicio = localStorage.getItem('assistidos.calcInicio') || '';
    var calcMeta = null;
    try { calcMeta = JSON.parse(localStorage.getItem('assistidos.calcMeta') || 'null'); } catch (e) { calcMeta = null; }
    var calcMarcados = {};
    try { calcMarcados = JSON.parse(localStorage.getItem('assistidos.calcMarcados') || '{}'); } catch (e) { calcMarcados = {}; }
    function desenharCalculadora() {
        var caixa = document.getElementById('calculadoraTempo');
        if (!caixa) return;
        var mes = hojeISO().slice(0, 7);
        var linhas = itens.map(function (item) {
            var epsMes = (item.episodios || []).filter(function (e) { return (e.data || '').slice(0, 7) === mes; });
            if (!epsMes.length) return null;
            var segs = epsMes.map(function (e) { return duracaoSegEp(e, item); }).filter(function (v) { return v > 0; });
            if (!segs.length) return null;
            var media = Math.round(segs.reduce(function (a, b) { return a + b; }, 0) / segs.length);
            if (calcQtd[item.id] === undefined) calcQtd[item.id] = item.metaDiaria > 0 ? item.metaDiaria : 1;
            return { item: item, media: media };
        }).filter(Boolean);
        if (!linhas.length) { caixa.innerHTML = ''; return; }
        caixa.innerHTML = '<div class="calc-linha"><span>Hora inicial</span><span></span>' +
            '<input type="time" class="calc-qtd calc-inicio" id="calcInicio" value="' + calcInicio + '"></div>' +
            linhas.map(function (l) {
                return '<div class="calc-linha">' +
                    '<span class="calc-nome" title="' + escaparHTML(l.item.titulo) + '">' + escaparHTML(l.item.titulo) + '</span>' +
                    '<span class="calc-media mono">' + segParaHMS(l.media) + '</span>' +
                    '<input type="number" class="calc-qtd" min="0" max="99" step="1" value="' + calcQtd[l.item.id] + '" data-calc="' + escaparHTML(l.item.id) + '" data-media="' + l.media + '" aria-label="Episódios de ' + escaparHTML(l.item.titulo) + '">' +
                    '<button type="button" class="btn btn-ghost btn-mini calc-marcar" data-marcar="' + escaparHTML(l.item.id) + '">assisti ' + ((calcMarcados[l.item.id] || []).length) + '/' + calcQtd[l.item.id] + '</button>' +
                '</div>';
            }).join('') +
            '<div class="calc-total" id="calcTotal"></div>' +
            '<div class="calc-total" id="calcMetaInfo"></div>' +
            '<div class="calc-acoes"><button type="button" class="btn btn-primary btn-mini" id="btnConfirmarMeta">Confirmar meta</button>' +
            '<button type="button" class="btn btn-ghost btn-mini" id="btnResetCalc">Resetar</button></div>';
        caixa.querySelectorAll('.calc-qtd').forEach(function (inp) {
            inp.addEventListener('input', function () {
                calcQtd[inp.getAttribute('data-calc')] = Math.max(0, parseInt(inp.value, 10) || 0);
                localStorage.setItem('assistidos.calcQtd', JSON.stringify(calcQtd));
                atualizarCalcTotal();
            });
        });
        caixa.querySelectorAll('.calc-marcar').forEach(function (btn) {
            btn.addEventListener('click', function () {
                var id = btn.getAttribute('data-marcar');
                calcMarcados[id] = calcMarcados[id] || [];
                calcMarcados[id].push(new Date().toISOString());
                localStorage.setItem('assistidos.calcMarcados', JSON.stringify(calcMarcados));
                desenharCalculadora();
            });
        });
        document.getElementById('calcInicio').addEventListener('input', function (ev) {
            calcInicio = ev.target.value;
            localStorage.setItem('assistidos.calcInicio', calcInicio);
            atualizarCalcTotal();
        });
        document.getElementById('btnResetCalc').addEventListener('click', function () {
            calcMarcados = {}; calcMeta = null;
            localStorage.removeItem('assistidos.calcMarcados');
            localStorage.removeItem('assistidos.calcMeta');
            desenharCalculadora();
        });
        document.getElementById('btnConfirmarMeta').addEventListener('click', function () {
            calcMeta = { inicio: calcInicio, qtd: Object.assign({}, calcQtd), quando: new Date().toISOString() };
            localStorage.setItem('assistidos.calcMeta', JSON.stringify(calcMeta));
            atualizarCalcTotal();
            avisar('Meta confirmada e salva.');
        });
        atualizarCalcTotal();
    }
    function atualizarCalcTotal() {
        var el = document.getElementById('calcTotal');
        if (!el) return;
        var totalSeg = 0, restanteSeg = 0;
        document.querySelectorAll('.calc-qtd[data-calc]').forEach(function (inp) {
            var qtd = parseInt(inp.value, 10) || 0, media = parseInt(inp.getAttribute('data-media'), 10) || 0;
            var feitos = (calcMarcados[inp.getAttribute('data-calc')] || []).length;
            totalSeg += qtd * media;
            restanteSeg += Math.max(0, qtd - feitos) * media;
        });
        var base = new Date();
        if (calcInicio) { var p = calcInicio.split(':'); base.setHours(parseInt(p[0],10)||0, parseInt(p[1],10)||0, 0, 0); }
        var fim = new Date(base.getTime() + totalSeg * 1000);
        var hh = String(fim.getHours()).padStart(2, '0'), mm = String(fim.getMinutes()).padStart(2, '0');
        var fimNovo = new Date(Date.now() + restanteSeg * 1000);
        var nh = String(fimNovo.getHours()).padStart(2, '0'), nm = String(fimNovo.getMinutes()).padStart(2, '0');
        el.innerHTML = '<div class="calc-grade">' +
            '<div><span>Total</span><strong>' + segParaHMS(totalSeg) + '</strong></div>' +
            '<div><span>Previsão inicial</span><strong>' + hh + ':' + mm + '</strong></div>' +
            '<div><span>Restam</span><strong>' + segParaHMS(restanteSeg) + '</strong></div>' +
            '<div><span>Nova previsão</span><strong>' + nh + ':' + nm + '</strong></div>' +
            '<div><span>Tempo perdido</span><strong>' + segParaHMS(Math.max(0, Math.round((fimNovo - fim) / 1000))) + '</strong></div>' +
            '</div>';
        var mi = document.getElementById('calcMetaInfo');
        if (mi) mi.innerHTML = calcMeta ? 'Meta confirmada: início ' + (calcMeta.inicio || 'agora') + ' · ' + Object.values(calcMeta.qtd).reduce(function(a,b){return a+b;},0) + ' episódio(s)' : '';
    }

    function desenharAgora() {
        var lista = obrasDoMes();
        var pag = porPagina();
        var paginas = Math.max(1, Math.ceil(lista.length / pag));
        if (indiceCarrossel > paginas - 1) indiceCarrossel = paginas - 1;
        if (indiceCarrossel < 0) indiceCarrossel = 0;

        // só os cards da página atual; as posições (3 ou 1) ficam sempre no lugar
        var fatia = lista.slice(indiceCarrossel * pag, indiceCarrossel * pag + pag);
        elCardsAgora.innerHTML = fatia.map(cardAgoraHTML).join('');
        elCardsAgora.setAttribute('data-posicoes', String(pag));

        var esq = document.getElementById('btnCarrosselEsq');
        var dir = document.getElementById('btnCarrosselDir');
        if (esq && dir) {
            var temNav = paginas > 1;
            esq.hidden = !temNav;
            dir.hidden = !temNav;
            esq.disabled = indiceCarrossel <= 0;
            dir.disabled = indiceCarrossel >= paginas - 1;
        }

        var indCarrossel = document.getElementById('indicadorCarrossel');
        if (indCarrossel) {
            indCarrossel.hidden = paginas <= 1;
            indCarrossel.textContent = (indiceCarrossel + 1) + ' de ' + paginas;
        }

        var vazio = document.getElementById('vazioAgora');
        vazio.hidden = lista.length > 0;
        vazio.innerHTML = 'Nada encontrado com esses filtros. Clique em <b>limpar</b> para ver tudo.';

        // v7.12.0: opções dos selects só com resultado de verdade,
        // calculadas dentro dos outros filtros ativos (facetas). O
        // valor já escolhido continua na lista para o select não
        // trocar sozinho.
        if (elFiltroAgoraPlataforma) {
            var plataformas = {};
            itens.forEach(function (i) {
                if (!i.onde || !obraPassaExceto(i, 'plataforma')) return;
                if (temFiltroDeEp()) {
                    if (!(i.episodios || []).some(epCasaFiltros)) return;
                } else if (i.status !== 'assistindo') return;
                plataformas[i.onde] = true;
            });
            var escolhida = filtrosAgora.plataforma;
            if (escolhida) plataformas[escolhida] = true;
            elFiltroAgoraPlataforma.innerHTML = '<option value="">Todas as plataformas</option>' +
                Object.keys(plataformas).sort(function (a, b) { return a.localeCompare(b, 'pt-BR'); })
                    .map(function (p) {
                        return '<option value="' + escaparHTML(p) + '"' + (p === escolhida ? ' selected' : '') + '>' + escaparHTML(p) + '</option>';
                    }).join('');
        }

        if (elFiltroAgoraMes) {
            var mesesSet = {};
            itens.forEach(function (i) {
                if (!obraPassaExceto(i, null)) return;
                (i.episodios || []).forEach(function (e) {
                    if (!epCasaExceto(e, 'mes')) return;
                    var m = String(e.data || '').slice(0, 7);
                    if (m) mesesSet[m] = true;
                });
            });
            var meses = Object.keys(mesesSet).sort().reverse();
            var atual = filtrosAgora.mes;
            if (atual && meses.indexOf(atual) === -1) meses.unshift(atual);
            elFiltroAgoraMes.innerHTML = '<option value="">Qualquer mês</option>' +
                meses.map(function (m) {
                    return '<option value="' + m + '"' + (m === atual ? ' selected' : '') + '>' + escaparHTML(nomeMes(m)) + '</option>';
                }).join('');
        }

        if (elFiltroAgoraTemporada) {
            var temporadas = {};
            itens.forEach(function (i) {
                if (!obraPassaExceto(i, null)) return;
                (i.episodios || []).forEach(function (e) {
                    if (!epCasaExceto(e, 'temporada')) return;
                    if (e.temporada != null && e.temporada !== '') temporadas[e.temporada] = true;
                });
            });
            var tempEscolhida = filtrosAgora.temporada;
            if (tempEscolhida) temporadas[tempEscolhida] = true;
            elFiltroAgoraTemporada.innerHTML = '<option value="">Todas as temporadas</option>' +
                Object.keys(temporadas).sort(function (a, b) { return Number(a) - Number(b); })
                    .map(function (t) {
                        return '<option value="' + escaparHTML(t) + '"' + (String(t) === String(tempEscolhida) ? ' selected' : '') + '>Temporada ' + escaparHTML(t) + '</option>';
                    }).join('');
        }

        var mes = filtrosAgora.mes;
        var epsMes = 0, minMes = 0;
        itens.forEach(function (i) {
            (i.episodios || []).forEach(function (e) {
                if (!epCasaFiltros(e)) return;
                epsMes++;
                minMes += Math.round(duracaoSegEp(e, i) / 60);
            });
        });
    }

    // ---- aba 2: histórico ----
    // episódios do histórico: as mesmas obras que os cards mostram
    // (mesmos filtros de busca/status/tipo/plataforma) e, dentro de
    // cada obra, só os episódios que casam com mês/temporada/período.
    function episodiosDoHistorico() {
        var obras = obrasDoMes();
        var lista = [];
        obras.forEach(function (item) {
            (item.episodios || []).forEach(function (e) {
                if (!epCasaFiltros(e)) return;
                if (filtrosAgora.busca) {
                    var b = normalizar(filtrosAgora.busca);
                    var alvoObra = normalizar(item.titulo + ' ' + (item.onde || ''));
                    if (alvoObra.indexOf(b) === -1 && normalizar(e.nome || '').indexOf(b) === -1) return;
                }
                lista.push({ obra: item, ep: e });
            });
        });
        // v7.11.0: ordena a lista INTEIRA antes de paginar — séries na
        // ordem do select (obrasDoMes já vem ordenado) e episódios de
        // cada série do mais recente para o mais antigo. Antes a página
        // era cortada sem ordenação global.
        var posicaoObra = {};
        obras.forEach(function (item, i) { posicaoObra[item.id] = i; });
        lista.sort(function (a, b) {
            if (a.obra.id !== b.obra.id) return posicaoObra[a.obra.id] - posicaoObra[b.obra.id];
            // ordem da aba episódios: último anotado primeiro
            if ((b.ep.ordem || 0) !== (a.ep.ordem || 0)) return (b.ep.ordem || 0) - (a.ep.ordem || 0);
            var d = String(b.ep.data || '').localeCompare(String(a.ep.data || ''));
            if (d) return d;
            return (b.ep.temporada - a.ep.temporada) || (b.ep.episodio - a.ep.episodio);
        });
        return lista;
    }

    function desenharHistorico() {
        var todos = episodiosDoHistorico();
        var total = todos.length;
        var series = {};
        todos.forEach(function (t) { series[t.obra.id] = true; });
        var nSeries = Object.keys(series).length;

        // v7.18.0: sem paginação — o histórico mostra tudo, só na
        // ordem escolhida.
        var totaisPorSerie = {};
        todos.forEach(function (t) { totaisPorSerie[t.obra.id] = (totaisPorSerie[t.obra.id] || 0) + 1; });

        var contador = document.getElementById('contadorEps');
        if (contador) {
            contador.textContent = total + (total === 1 ? ' episódio' : ' episódios') +
                ' · ' + nSeries + (nSeries === 1 ? ' série' : ' séries');
        }

        // v7.9.0: o cabeçalho das colunas (#cabecalhoEps) é fixo, fora da
        // rolagem — aqui dentro só vão as linhas (ou a mensagem de vazio).
        elTabela.innerHTML = total
            ? agruparLinhasEp(todos, totaisPorSerie)
            : '<p class="vazio-mini">Nenhum episódio anotado ainda.</p>';
        if (elCabecalhoEps) elCabecalhoEps.hidden = !total;

    }

    function render() {
        desenharAgora();
        desenharHistorico();
    }

    // ---- modal de obra (nova série / editar) ----
    var elModalObra = document.getElementById('modalObra');
    var elFormObra = document.getElementById('formObra');
    var elErroObra = document.getElementById('erroObra');

    var obra = {
        id: document.getElementById('obraId'),
        titulo: document.getElementById('obraTitulo'),
        tipo: document.getElementById('obraTipo'),
        plataforma: document.getElementById('obraPlataforma'),
        anoInicio: document.getElementById('obraAnoInicio'),
        anoFim: document.getElementById('obraAnoFim'),
        temporadas: document.getElementById('obraTemporadas'),
        // v7.6.0 — não existe mais input único "ep por temporada": são os
        // campos por temporada gerados em #listaEpsPorTemporada.
        epTotal: document.getElementById('obraEpTotal'),
        status: document.getElementById('obraStatus'),
        nota: document.getElementById('obraNota'),
        metaDiaria: document.getElementById('obraMetaDiaria')
    };

    // v7.6.0 — valor único antigo de "ep por temporada", só para
    // pré-preencher os campos por temporada de obras antigas sem mapa.

    // v7.12.0: ano de-até. Final vazio = "presente", exceto obra
    // completa, que grava só o ano inicial.
    function comporAno() {
        var ini = obra.anoInicio.value === '' ? '' : String(parseInt(obra.anoInicio.value, 10));
        var fim = obra.anoFim.value === '' ? '' : String(parseInt(obra.anoFim.value, 10));
        if (!ini && !fim) return '';
        if (!ini) return fim;
        if (fim) return ini + '–' + fim;
        return obra.status.value === 'completo' ? ini : ini + '–presente';
    }

    function abrirModalObra(item) {
        obra.id.value = '';
        obra.titulo.value = '';
        obra.tipo.value = 'serie';
        obra.plataforma.value = '';
        obra.anoInicio.value = '';
        obra.anoFim.value = '';
        var elDuracaoMedia = document.getElementById('obraDuracaoMedia');
        if (elDuracaoMedia) elDuracaoMedia.textContent = 'Duração média: — (nenhum episódio anotado ainda)';
        obra.temporadas.value = '';
        gerarCamposPorTemporada(null);
        obra.epTotal.value = '';
        obra.status.value = 'assistindo';
        obra.nota.value = '';
        obra.metaDiaria.value = '';
        var secaoDetalhes = document.getElementById('secaoDetalhesObra');
        if (secaoDetalhes) secaoDetalhes.open = false;
        if (elErroObra) elErroObra.hidden = true;
        document.getElementById('modalObraTitulo').textContent = 'Nova série';

        if (item) {
            document.getElementById('modalObraTitulo').textContent = 'Editar obra';
            obra.id.value = item.id;
            obra.titulo.value = item.titulo || '';
            obra.tipo.value = item.tipo || 'serie';
            obra.plataforma.value = item.onde || '';
            // v7.12.0: ano de-até gravado como "2011–2019"/"2011–presente"
            // (ano antigo único vira só o inicial, final vazio)
            var partesAno = String(item.ano || '').split(/[–-]/);
            obra.anoInicio.value = (partesAno[0] || '').trim();
            obra.anoFim.value = partesAno[1] && partesAno[1].trim() !== 'presente' ? partesAno[1].trim() : '';
            if (elDuracaoMedia) elDuracaoMedia.textContent = item.epDuracaoMin ? ('Duração média: ' + item.epDuracaoMin + ' min — calculada dos episódios anotados.') : 'Duração média: — (nenhum episódio anotado ainda)';
            obra.temporadas.value = item.temporadas == null ? '' : item.temporadas;
            // v7.6.0 — pré-preenche os campos por temporada com o mapa salvo;
            // obra antiga sem mapa usa o valor único antigo em todas as
            // temporadas (para o usuário ajustar, sem apagar nada).
            var mapaSalvo = (item.epsPorTemporada && Object.keys(item.epsPorTemporada).length)
                ? item.epsPorTemporada : null;
            gerarCamposPorTemporada(mapaSalvo);
            obra.epTotal.value = item.epTotal == null ? '' : item.epTotal;
            obra.status.value = item.status || 'assistindo';
            obra.nota.value = (item.nota === null || item.nota === undefined) ? '' : String(item.nota);
            obra.metaDiaria.value = item.metaDiaria == null ? '' : item.metaDiaria;
            // obra com nota: abre a seção Detalhes sozinha,
            // para o dado não ficar escondido sem o usuário saber
            if (secaoDetalhes) secaoDetalhes.open = (item.nota !== null && item.nota !== undefined && item.nota !== '');
        }
        atualizarResumoMeta();
        elModalObra.hidden = false;
        setTimeout(function () { obra.titulo.focus(); }, 30);
    }

    function fecharModalObra() { elModalObra.hidden = true; }

    // v7.8.0 — a meta saiu do modal da obra para um modal próprio (#modalMeta).
    var elModalMeta = document.getElementById('modalMeta');

    // Resumo da meta no modal da obra ("Meta: 9 temporadas · 204 episódios"
    // ou "Sem meta definida"); atualizado a cada mudança nos campos da meta.
    function atualizarResumoMeta() {
        var el = document.getElementById('resumoMetaObra');
        if (!el) return;
        var t = parseInt(obra.temporadas.value, 10) || 0;
        var soma = obra.epTotal.value === '' || obra.epTotal.value == null ? null : parseInt(obra.epTotal.value, 10);
        if (soma != null && Number.isFinite(soma)) {
            el.textContent = 'Meta: ' + t + (t === 1 ? ' temporada' : ' temporadas') + ' · ' + soma + (soma === 1 ? ' episódio' : ' episódios');
        } else if (t > 0) {
            el.textContent = 'Meta: ' + t + (t === 1 ? ' temporada' : ' temporadas') + ' · total por temporada não informado';
        } else {
            el.textContent = 'Sem meta definida';
        }
    }

    // Abre o modal da meta com a meta atual da obra; esconde o modal da
    // obra enquanto isso. O campo de colar não é persistido: começa vazio
    // a cada abertura (junto com o aviso de total e o erro).
    function abrirModalMeta() {
        var campoColar = document.getElementById('colarTemporadas');
        if (campoColar) campoColar.value = '';
        var avisoColar = document.getElementById('avisoTemporadas');
        if (avisoColar) avisoColar.hidden = true;
        var erroMeta = document.getElementById('erroMeta');
        if (erroMeta) erroMeta.hidden = true;
        elModalObra.hidden = true;
        elModalMeta.hidden = false;
        setTimeout(function () { var t = document.getElementById('obraTemporadas'); if (t) t.focus(); }, 30);
    }

    // Fecha o modal da meta e volta ao modal da obra. Nada é descartado nem
    // salvo aqui: os campos continuam no DOM e a meta só é gravada ao
    // salvar a obra.
    function fecharModalMeta() {
        elModalMeta.hidden = true;
        atualizarResumoMeta();
        elModalObra.hidden = false;
    }

    // v7.6.0 — meta = SOMA dos episódios de cada temporada.
    // Lê os campos por temporada ({ "1": 10, "2": 8 }); campos vazios
    // são ignorados (temporada sem total informado).
    function lerEpsPorTemporada() {
        var mapa = {};
        var lista = document.getElementById('listaEpsPorTemporada');
        if (!lista) return mapa;
        var inputs = lista.querySelectorAll('input[data-temporada]');
        for (var i = 0; i < inputs.length; i++) {
            var v = inputs[i].value;
            if (v === '' || v == null) continue;
            var n = parseInt(v, 10);
            if (Number.isFinite(n) && n >= 0) mapa[inputs[i].getAttribute('data-temporada')] = n;
        }
        return mapa;
    }

    // Gera um campo numérico por temporada (T1, T2, ...), conforme o nº
    // digitado em Temporadas. `valores` pré-preenche (mapa salvo); sem
    // ele, preserva o que já foi digitado e, se não houver nada, usa o
    // valor único antigo em todas as temporadas.
    function gerarCamposPorTemporada(valores) {
        var lista = document.getElementById('listaEpsPorTemporada');
        if (!lista) return;
        var t = parseInt(obra.temporadas.value, 10) || 0;
        if (t < 0) t = 0;
        if (t > 99) t = 99;
        var atuais = lerEpsPorTemporada();
        var html = '';
        for (var i = 1; i <= t; i++) {
            var v = '';
            if (valores && valores[String(i)] != null) v = valores[String(i)];
            else if (atuais[String(i)] != null) v = atuais[String(i)];
            html += '<div class="campo"><label for="epsTemp' + i + '">T' + i + '</label>' +
                '<input type="number" id="epsTemp' + i + '" data-temporada="' + i + '" min="0" max="999" placeholder="Ex: 10"' +
                (v === '' || v == null ? '' : ' value="' + v + '"') + '></div>';
        }
        lista.innerHTML = html;
        recalcularMeta();
    }

    function recalcularMeta() {
        var mapa = lerEpsPorTemporada();
        var chaves = Object.keys(mapa).sort(function (a, b) { return a - b; });
        var dica = document.getElementById('dicaMeta');
        if (chaves.length) {
            var soma = 0;
            var partes = [];
            chaves.forEach(function (k) {
                soma += mapa[k];
                partes.push('T' + k + ': ' + mapa[k]);
            });
            obra.epTotal.value = soma;
            if (dica) dica.textContent = partes.join(' + ') + ' = meta de ' + soma + ' episódios.';
        } else {
            obra.epTotal.value = '';
            if (dica) dica.textContent = 'Preencha as temporadas e os episódios de cada uma para a meta ser calculada.';
        }
        atualizarResumoMeta();
    }

    // v7.7.0 — colar lista de temporadas para preencher a meta (ex.:
    // "The Office • HBO Max · T01 · 6 eps", uma temporada por entrada).
    // v7.8.0 — o campo de colar agora é de uma linha: ao colar uma lista
    // de várias linhas o navegador junta as quebras em espaços. O parser
    // busca os padrões no texto INTEIRO (com quebras ou tudo numa linha
    // só), em vez de depender de quebra de linha. A linha "Total: ..." é
    // comparada com a soma, sem bloquear.
    function parsearListaTemporadas(texto) {
        var mapa = {};
        var totalInformado = null;
        var t = String(texto || '');
        if (!t.trim()) return { mapa: mapa, totalInformado: totalInformado };
        // Total: "Total: 9 temporadas · 204 eps" — o total de episódios é
        // o número seguido de eps/ep/episódios (o 9 de "9 temporadas" não
        // conta, porque não é seguido de eps).
        var mTotal = t.match(/total\s*:[\s\S]*?(\d+)\s*(?:[Ee]ps?|[Ee]pis[óo]dios?)\b/i);
        if (mTotal) totalInformado = parseInt(mTotal[1], 10);
        // Temporadas: T + número (aceita T01, T1, T 2), depois a quantidade,
        // de preferência seguida de eps/ep/episódios. O [^T]*? não atravessa
        // o T da próxima entrada ("The" de "The Office" barra a passagem).
        var vistas = {};
        var re = /T\s*0*(\d+)\b[^T]*?(\d+)\s*(?:[Ee]ps?|[Ee]pis[óo]dios?)\b/g;
        var m;
        while ((m = re.exec(t)) !== null) {
            var temporada = parseInt(m[1], 10);
            var quantidade = parseInt(m[2], 10);
            if (!Number.isFinite(temporada) || temporada < 1) continue;
            if (!Number.isFinite(quantidade) || quantidade < 0) continue;
            mapa[String(temporada)] = quantidade; // repetida: vale a última
            vistas[String(temporada)] = true;
        }
        // Sem a palavra eps/episódios: vale o número logo depois do Txx
        // (janela curta, para não atravessar para a próxima temporada).
        var re2 = /T\s*0*(\d+)\b[^\dT]{0,10}(\d+)/g;
        while ((m = re2.exec(t)) !== null) {
            var k = String(parseInt(m[1], 10));
            if (vistas[k]) continue;
            var q = parseInt(m[2], 10);
            if (!Number.isFinite(q) || q < 0) continue;
            mapa[k] = q;
            vistas[k] = true;
        }
        return { mapa: mapa, totalInformado: totalInformado };
    }

    // Aplica o texto colado em #colarTemporadas aos campos por temporada:
    // ajusta o nº de Temporadas para a maior encontrada, gera os campos,
    // preenche-os e recalcula o total (soma). Temporadas sem linha na
    // lista ficam com o campo vazio — nenhum valor é inventado.
    function aplicarListaTemporadas() {
        var campo = document.getElementById('colarTemporadas');
        var aviso = document.getElementById('avisoTemporadas');
        if (aviso) aviso.hidden = true;
        // v7.8.0 — o erro da colagem aparece no modal da meta (#erroMeta);
        // o #erroObra fica no modal da obra, escondido enquanto a meta
        // está aberta, então o usuário não o veria.
        var erroMeta = document.getElementById('erroMeta');
        if (!campo) return;
        var resultado = parsearListaTemporadas(campo.value);
        var chaves = Object.keys(resultado.mapa);
        if (!chaves.length) {
            var msg = 'Não encontrei temporadas nesse texto. Cole uma lista como "The Office • HBO Max · T01 · 6 eps".';
            if (erroMeta) {
                erroMeta.textContent = msg;
                erroMeta.hidden = false;
            } else if (elErroObra) {
                elErroObra.textContent = msg;
                elErroObra.hidden = false;
            }
            return;
        }
        if (erroMeta) erroMeta.hidden = true;
        if (elErroObra) elErroObra.hidden = true;
        var maior = 0;
        chaves.forEach(function (k) { maior = Math.max(maior, parseInt(k, 10)); });
        if (maior > 99) maior = 99; // os campos por temporada vão até T99
        obra.temporadas.value = maior;
        // Mapa completo 1..maior, com '' nas temporadas sem linha na lista,
        // para gerarCamposPorTemporada não preencher nada por conta própria
        // (nem o valor digitado antes, nem o valor único antigo).
        var completo = {};
        for (var t = 1; t <= maior; t++) {
            completo[String(t)] = resultado.mapa[String(t)] != null ? resultado.mapa[String(t)] : '';
        }
        gerarCamposPorTemporada(completo);
        var soma = 0;
        chaves.forEach(function (k) { soma += resultado.mapa[k]; });
        if (resultado.totalInformado != null && resultado.totalInformado !== soma && aviso) {
            aviso.textContent = 'A soma das temporadas é ' + soma + ', mas o total informado é ' + resultado.totalInformado + ' — confira os valores.';
            aviso.hidden = false;
        }
    }

    function salvarObra(evento) {
        evento.preventDefault();
        var titulo = obra.titulo.value.trim();
        if (!titulo) {
            if (elErroObra) { elErroObra.textContent = 'Informe o título.'; elErroObra.hidden = false; }
            obra.titulo.focus();
            return;
        }
        var idExistente = obra.id.value.trim();
        var corpo = {
            acao: 'salvarObra',
            obra: {
                id: idExistente,
                titulo: titulo,
                tipo: obra.tipo.value,
                plataforma: obra.plataforma.value.trim(),
                ano: comporAno(),
                temporadas: obra.temporadas.value === '' ? null : parseInt(obra.temporadas.value, 10),
                // v7.6.0 — totais por temporada { "1": 10, "2": 8 }; a API
                // ignora o epTotal enviado e deriva a soma. O valor único
                // antigo de epPorTemporada não é mais enviado (a API mantém
                // o que já existe na coluna, sem zerar).
                epsPorTemporada: lerEpsPorTemporada(),
                status: obra.status.value,
                nota: obra.nota.value === '' ? null : parseInt(obra.nota.value, 10),
                metaDiaria: obra.metaDiaria.value === '' ? null : parseInt(obra.metaDiaria.value, 10)
            }
        };
        var criada = false;
        reqAPI('POST', corpo).then(function (r) {
            criada = !idExistente && r && r.obra && r.obra.id;
            return aposPOST(r);
        }).then(function (r) {
            fecharModalObra();
            avisar('"' + titulo + '" salva.');
            if (criada && r && r.obra) abrirAnotar(r.obra.id);
        }).catch(function (e) {
            if (elErroObra) { elErroObra.textContent = e.message; elErroObra.hidden = false; }
        });
    }

    // ---- modal de anotar episódio ----
    var elModalAnotar = document.getElementById('modalAnotar');
    var elFormAnotar = document.getElementById('formAnotar');
    var elErroAnotar = document.getElementById('erroAnotar');

    var epEmEdicao = null;   // id do registro sendo editado (null = anotando novo)

    var anotar = {
        obra: document.getElementById('anotarObra'),
        temp: document.getElementById('anotarTemp'),
        ep: document.getElementById('anotarEp'),
        nome: document.getElementById('anotarNome'),
        nomeOriginal: document.getElementById('anotarNomeOriginal'),
        duracao: document.getElementById('anotarDuracao'),
        data: document.getElementById('anotarData'),
        plataforma: document.getElementById('anotarPlataforma')
    };

    // duração: um campo único (aceita 00:47:05, 47:05, 47m05s, 47 min, 47)
    var btnToggleColar = document.getElementById('btnToggleColar');
    var colarTudoTexto = document.getElementById('colarTudoTexto');
    var btnAplicarColarTudo = document.getElementById('btnAplicarColarTudo');

    function abrirAnotar(obraId, epParaEditar) {
        epEmEdicao = epParaEditar || null;
        var candidatas = itens.filter(function (i) { return ehSerie(i) && i.status !== 'completo'; });
        if (!candidatas.length) candidatas = itens.filter(ehSerie);
        if (!candidatas.length) {
            avisar('Cadastre uma série primeiro.');
            abrirModalObra(null);
            return;
        }

        anotar.obra.innerHTML = candidatas.map(function (i) {
            return '<option value="' + escaparHTML(i.id) + '">' + escaparHTML(i.titulo) + '</option>';
        }).join('');

        if (obraId && candidatas.some(function (i) { return i.id === obraId; })) anotar.obra.value = obraId;

        anotar.data.value = hojeISO();
        anotar.nome.value = '';
        if (elErroAnotar) elErroAnotar.hidden = true;
        var avisoInicial = document.getElementById('avisoAnotar');
        if (avisoInicial) { avisoInicial.textContent = ''; avisoInicial.hidden = true; }

        var tituloModal = document.getElementById('anotarTitulo');
        var botaoSalvar = elFormAnotar.querySelector('button[type="submit"]');

        if (epEmEdicao) {
            // ---- modo edição: carrega o registro escolhido ----
            anotar.obra.value = epEmEdicao.obraId;
            if (tituloModal) tituloModal.innerHTML = '<i class="fa-solid fa-pen"></i> Editar episódio';
            anotar.temp.value = epEmEdicao.temporada;
            anotar.ep.value = epEmEdicao.episodio;
            anotar.nomeOriginal.value = epEmEdicao.nomeOriginalEpisodio || epEmEdicao.nome || '';
            anotar.nome.value = epEmEdicao.nomeOriginalEpisodio ? (epEmEdicao.nome || '') : '';
            anotar.duracao.value = duracaoSegEp(epEmEdicao, acharItem(epEmEdicao.obraId))
                ? segParaHMS(duracaoSegEp(epEmEdicao, acharItem(epEmEdicao.obraId))) : '';
            anotar.data.value = epEmEdicao.data || hojeISO();
            anotar.plataforma.value = epEmEdicao.plataforma || '';
            // a série de um registro já salvo não muda: o progresso depende dela
            anotar.obra.disabled = true;
            anotar.obra.title = 'A série não pode ser trocada em um episódio já salvo.';
            // v7.5.1 — NÃO trocar o innerHTML do botão aqui: isso apagava
            // os spans .spinner e .rotulo-btn que o ocupadoBotao() usa, e o
            // botão ficava sem o estado de "salvando" correto. Só muda o texto.
            if (botaoSalvar) {
                botaoSalvar.innerHTML = '<span class="spinner" hidden></span><span class="rotulo-btn">Salvar alterações</span>';
                botaoSalvar.disabled = false;
                botaoSalvar.classList.remove('salvando');
            }
            } else {
            if (tituloModal) tituloModal.innerHTML = '<i class="fa-solid fa-circle-plus"></i> Anotar episódio';
            anotar.obra.disabled = false;
            anotar.obra.title = '';
            if (botaoSalvar) {
                botaoSalvar.innerHTML = '<span class="spinner" hidden></span><span class="rotulo-btn">Salvar episódio</span>';
                botaoSalvar.disabled = false;
                botaoSalvar.classList.remove('salvando');
            }
                preencherAnotarPelaObra();
        }

        elModalAnotar.hidden = false;
        elModalAnotar.style.zIndex = '1300';
        // v7.12.0: foco direto no campo de colagem ao abrir
        setTimeout(function () { if (colarTudoTexto) colarTudoTexto.focus(); }, 30);
    }

    function preencherAnotarPelaObra() {
        var item = acharItem(anotar.obra.value);
        if (!item) return;
        var p = proximoEpisodio(item);
        anotar.temp.value = p ? p.temporada : (item.temporada || 1);
        anotar.ep.value = p ? p.episodio : 1;
        anotar.duracao.value = item.epDuracaoMin ? segParaHMS(item.epDuracaoMin * 60) : '';
        anotar.plataforma.value = item.onde || '';
    }

    function fecharAnotar() {
        elModalAnotar.hidden = true;
        epEmEdicao = null;
        // v7.11.0: o campo de colar é limpo ao fechar, para o texto não
        // reaparecer na próxima abertura
        if (colarTudoTexto) colarTudoTexto.value = '';
        if (anotar.obra) anotar.obra.disabled = false;
        // v7.5.1 — o botão "Salvar episódio" era desabilitado ao salvar e
        // nunca reabilitado: ficava travado com o cursor de "carregando"
        // (cursor: progress) e o clique não fazia nada. Ao fechar o modal,
        // o botão volta ao estado normal.
        var btnSalvar = document.getElementById('btnSalvarAnotar');
        ocupadoBotao(btnSalvar, false);
    }

    function mostrarErroAnotar(msg) {
        avisarNoModal(msg, 'erro');
        if (!elErroAnotar) return;
        elErroAnotar.textContent = msg;
        elErroAnotar.hidden = false;
    }

    function salvarAnotar(evento) {
        evento.preventDefault();
        var obraId = anotar.obra.value;
        var item = acharItem(obraId);
        if (!item) { mostrarErroAnotar('Escolha a série.'); return; }

        var temporada = parseInt(anotar.temp.value, 10);
        var episodio = parseInt(anotar.ep.value, 10);
        var duracaoSeg = lerDuracao(anotar.duracao.value);
        var data = anotar.data.value;

        if (!temporada || temporada < 1) { mostrarErroAnotar('Informe a temporada.'); return; }
        if (!episodio || episodio < 1) { mostrarErroAnotar('Informe o número do episódio.'); return; }
        if (!duracaoSeg || duracaoSeg < 1) { mostrarErroAnotar('Informe a duração exata no formato hh:mm:ss (ex: 00:47:00).'); return; }
        if (!data) { mostrarErroAnotar('Informe a data em que assistiu.'); return; }

        if (epEmEdicao) {
            var corpoEdit = {
                acao: 'editarEp',
                id: epEmEdicao.id,
                temporada: temporada,
                episodio: episodio,
                nome: anotar.nome.value.trim() || anotar.nomeOriginal.value.trim(),
                nomeOriginalEpisodio: anotar.nome.value.trim() ? anotar.nomeOriginal.value.trim() : '',
                segundos: duracaoSeg,
                data: data,
                plataforma: anotar.plataforma.value.trim()
            };
            var btnEd = document.getElementById('btnSalvarAnotar');
            ocupadoBotao(btnEd, true);
            reqAPI('POST', corpoEdit)
                .then(function (r) { return aposPOST(r); })
                .then(function () {
                    fecharAnotar();
                    if (!elModalEps.hidden) desenharEps();
                    avisar('T' + temporada + 'E' + episodio + ' atualizado.');
                })
                .catch(function (e) { mostrarErroAnotar(e.message); })
                .then(function () { ocupadoBotao(btnEd, false); });
            return;
        }

        var corpo = {
            acao: 'marcarEp',
            obraId: obraId,
            temporada: temporada,
            episodio: episodio,
            nome: anotar.nome.value.trim() || anotar.nomeOriginal.value.trim(),
            nomeOriginalEpisodio: anotar.nome.value.trim() ? anotar.nomeOriginal.value.trim() : '',
            segundos: duracaoSeg,
            data: data,
            plataforma: anotar.plataforma.value.trim()
        };

        var botao = document.getElementById('btnSalvarAnotar');
        ocupadoBotao(botao, true);

        function enviar(permitirRepetir) {
            var payload = Object.assign({}, corpo, permitirRepetir ? { permitirRepetir: true } : {});
            return reqAPI('POST', payload);
        }

        enviar(false).then(aposPOST).then(function () {
            fecharAnotar();
            avisar('T' + temporada + 'E' + episodio + ' anotado em "' + item.titulo + '".');
        }).catch(function (e) {
            if (e && e.jaMarcado) {
                var resp = window.confirm('T' + temporada + 'E' + episodio + ' já foi anotado hoje.\n\nAnotar de novo como um novo episódio assistido?');
                if (!resp) { ocupadoBotao(botao, false); return; }
                return enviar(true).then(aposPOST).then(function () {
                    fecharAnotar();
                    avisar('T' + temporada + 'E' + episodio + ' anotado de novo (2ª exibição).');
                }).catch(function (err) { mostrarErroAnotar(err.message); })
                  .then(function () { ocupadoBotao(botao, false); });
            }
            mostrarErroAnotar(e.message);
            ocupadoBotao(botao, false);
        });
    }

    // ---- modal de episódios de uma obra ----
    var elModalEps = document.getElementById('modalEps');

    function fecharModalEps() { elModalEps.hidden = true; episodiosAbertos = null; epsSelecionados = {}; modoEditarDatas = false; }

    function abrirEps(id) {
        episodiosAbertos = id;
        desenharEps();
        elModalEps.hidden = false;
    }

// ---- modal da meta diária (v7.21.0) ----
    var elModalMetaDiaria = document.getElementById('modalMetaDiaria');

    function fecharModalMetaDiaria() { elModalMetaDiaria.hidden = true; }

    function abrirMetaDiaria(id) {
        var item = acharItem(id);
        if (!item || !(item.metaDiaria > 0)) return;
        var meta = item.metaDiaria;
        var eps = item.episodios || [];
        var porDia = {};
        eps.forEach(function (e) { if (e.data) porDia[e.data] = (porDia[e.data] || 0) + 1; });
        var hoje = hojeISO();
        function isoDe(d) {
            var m = String(d.getMonth() + 1).padStart(2, '0');
            var dia = String(d.getDate()).padStart(2, '0');
            return d.getFullYear() + '-' + m + '-' + dia;
        }
        function diasAtras(n) { var d = new Date(); d.setDate(d.getDate() - n); return isoDe(d); }
        var datas = Object.keys(porDia).sort();
        // v7.22.0: só a fase atual conta — se houve uma pausa maior que
        // 30 dias sem assistir, o início é o primeiro dia depois dela
        // (episódios antigos de uma tentativa anterior não entram).
        var inicio = datas.length ? datas[0] : hoje;
        for (var g = 1; g < datas.length; g++) {
            var pausa = Math.round((new Date(datas[g] + 'T12:00:00') - new Date(datas[g - 1] + 'T12:00:00')) / 86400000);
            if (pausa > 30) inicio = datas[g];
        }
        var datasFase = datas.filter(function (d) { return d >= inicio; });
        var diasTotal = 0, diasNaMeta = 0, diasAssistiu = datasFase.length;
        if (datasFase.length) {
            diasTotal = Math.max(1, Math.round((new Date(hoje + 'T12:00:00') - new Date(inicio + 'T12:00:00')) / 86400000) + 1);
            datasFase.forEach(function (d) { if (porDia[d] >= meta) diasNaMeta++; });
        }
        var vistos = epsUnicos(item);
        var total = item.epTotal == null ? null : parseInt(item.epTotal, 10);
        var faltam = total > 0 ? Math.max(0, total - vistos) : null;
        function previsao(ritmo) {
            if (faltam == null || faltam <= 0 || !(ritmo > 0)) return '—';
            var dias = Math.ceil(faltam / ritmo);
            var d = new Date(); d.setDate(d.getDate() + dias);
            return dataBR(isoDe(d)) + ' (' + dias + ' dias)';
        }
        var hojeQtd = porDia[hoje] || 0;
        var pctHoje = Math.min(100, Math.round(hojeQtd / meta * 100));

        // v7.26.0: calendário tipo agenda — mês atual com navegação,
        // dia pintado conforme a meta.
        var mesesNomes = ['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];
        function calendarioHTML(desloc) {
            var ref = new Date(); ref.setDate(1); ref.setMonth(ref.getMonth() + desloc);
            var ano = ref.getFullYear(), mes = ref.getMonth();
            var primeiroDiaSemana = new Date(ano, mes, 1).getDay();
            var diasNoMes = new Date(ano, mes + 1, 0).getDate();
            var celulas = '';
            for (var v = 0; v < primeiroDiaSemana; v++) celulas += '<span class="cal-dia cal-vazio"></span>';
            for (var d = 1; d <= diasNoMes; d++) {
                var iso = ano + '-' + String(mes + 1).padStart(2, '0') + '-' + String(d).padStart(2, '0');
                var q = porDia[iso] || 0;
                var classe = 'cal-dia';
                var ponto = '';
                var estado = '';
                if (iso < inicio || iso > hoje) { classe += ' cal-fora'; }
                else if (q >= meta) { ponto = '<i class="cal-ponto cal-ponto-meta"></i>'; estado = ' · meta batida'; }
                else if (q > 0) { ponto = '<i class="cal-ponto cal-ponto-parcial"></i>'; estado = ' · abaixo da meta'; }
                else { estado = ' · não assistiu'; }
                if (iso === hoje) classe += ' cal-hoje';
                var titulo = dataBR(iso) + ' — ' + q + (q === 1 ? ' episódio' : ' episódios') + estado;
                celulas += '<span class="' + classe + '" title="' + titulo + '"><b>' + d + '</b>' + ponto + '</span>';
            }
            // v7.27.0: sempre 6 linhas, todo mês do mesmo tamanho
            var totalCelulas = primeiroDiaSemana + diasNoMes;
            for (var f = totalCelulas; f < 42; f++) celulas += '<span class="cal-dia cal-vazio"></span>';
            return '<div class="cal-topo">' +
                    '<button type="button" class="btn-icon btn-mini" data-cal="-1" aria-label="Mês anterior"><i class="fa-solid fa-chevron-left"></i></button>' +
                    '<span class="cal-mes">' + mesesNomes[mes].charAt(0).toUpperCase() + mesesNomes[mes].slice(1) + ' de ' + ano + '</span>' +
                    '<button type="button" class="btn-icon btn-mini" data-cal="1" aria-label="Próximo mês"><i class="fa-solid fa-chevron-right"></i></button>' +
                '</div>' +
                '<div class="cal-semana"><span>D</span><span>S</span><span>T</span><span>Q</span><span>Q</span><span>S</span><span>S</span></div>' +
                '<div class="cal-grade">' + celulas + '</div>';
        }

        // meses navegáveis: só os que têm episódio na fase atual
        var mesesComEps = [];
        datasFase.forEach(function (d) {
            var m = d.slice(0, 7);
            if (mesesComEps.indexOf(m) === -1) mesesComEps.push(m);
        });
        var mesAtual = hoje.slice(0, 7);
        if (mesesComEps.indexOf(mesAtual) === -1) mesesComEps.push(mesAtual);
        mesesComEps.sort();
        var indiceMes = mesesComEps.indexOf(mesAtual);
        function deslocDoMes(ym) {
            var a = parseInt(ym.slice(0, 4), 10), m = parseInt(ym.slice(5, 7), 10) - 1;
            var agora = new Date();
            return (a - agora.getFullYear()) * 12 + (m - agora.getMonth());
        }
        function cardzinho(rotulo, valor) {
            return '<div class="meta-cardzinho"><span>' + rotulo + '</span><b>' + valor + '</b></div>';
        }
        function desenharMeta() {
            document.getElementById('metaDiariaConteudo').innerHTML =
                '<div class="meta-cardzinhos">' +
                    cardzinho('Hoje', hojeQtd + '/' + meta) +
                    cardzinho('Na meta', diasNaMeta + '/' + diasTotal + ' (' + (diasTotal ? Math.round(diasNaMeta / diasTotal * 100) : 0) + '%)') +
                    cardzinho('Restam', faltam == null ? '—' : faltam + ' eps') +
                    cardzinho('Termina', previsao(meta)) +
                '</div>' +
                calendarioHTML(deslocDoMes(mesesComEps[indiceMes]));
            document.querySelectorAll('#metaDiariaConteudo [data-cal]').forEach(function (btn) {
                var passo = parseInt(btn.getAttribute('data-cal'), 10);
                btn.disabled = indiceMes + passo < 0 || indiceMes + passo >= mesesComEps.length;
                btn.addEventListener('click', function () {
                    indiceMes = Math.max(0, Math.min(mesesComEps.length - 1, indiceMes + passo));
                    desenharMeta();
                });
            });
        }

        document.getElementById('metaDiariaTitulo').textContent = item.titulo;
        document.getElementById('metaDiariaSub').textContent =
            'Meta diária: ' + meta + (meta === 1 ? ' episódio' : ' episódios') + ' por dia';
        desenharMeta();
        elModalMetaDiaria.hidden = false;
    }

// ---- modal de temporadas (v7.29.0) ----
    var elModalTemporadas = document.getElementById('modalTemporadas');

    function fecharModalTemporadas() { elModalTemporadas.hidden = true; }

    function abrirTemporadas(id) {
        var item = acharItem(id);
        if (!item) return;
        var mapaTemp = item.epsPorTemporada || {};
        var chavesTemp = Object.keys(mapaTemp).map(Number).filter(function (n) { return n > 0; }).sort(function (a, b) { return a - b; });
        var vistosPorTemp = {};
        (item.episodios || []).forEach(function (e) {
            if (!vistosPorTemp[e.temporada]) vistosPorTemp[e.temporada] = {};
            vistosPorTemp[e.temporada][e.episodio] = true;
        });
        var dados = chavesTemp.map(function (t) {
            var totalT = parseInt(mapaTemp[t], 10) || 0;
            var vistosT = vistosPorTemp[t] ? Object.keys(vistosPorTemp[t]).length : 0;
            return {
                t: t, total: totalT, vistos: vistosT,
                faltam: Math.max(0, totalT - vistosT),
                pct: totalT > 0 ? Math.min(100, Math.round(vistosT / totalT * 100)) : 0
            };
        });
        var concluidas = dados.filter(function (d) { return d.total > 0 && d.faltam === 0; }).length;

        // v7.31.0: três modelos de apresentação, select pra comparar
        function modeloBarras() {
            return dados.map(function (d) {
                return '<div class="temp-linha' + (d.faltam === 0 && d.total > 0 ? ' temp-concluida' : '') + '">' +
                    '<span class="temp-nome">T' + d.t + '</span>' +
                    '<span class="temp-barra"><span style="width:' + d.pct + '%"></span></span>' +
                    '<span class="temp-info">' + d.vistos + '/' + d.total + ' · ' + d.pct + '%' +
                    (d.faltam > 0 ? ' · faltam ' + d.faltam : ' · concluída') + '</span></div>';
            }).join('');
        }
        function modeloCards() {
            return '<div class="temp-cards">' + dados.map(function (d) {
                return '<div class="temp-card' + (d.faltam === 0 && d.total > 0 ? ' temp-concluida' : '') + '">' +
                    '<span class="temp-card-nome">T' + d.t + '</span>' +
                    '<b>' + d.pct + '%</b>' +
                    '<span>' + d.vistos + '/' + d.total + ' eps</span>' +
                    '<span>' + (d.faltam > 0 ? 'faltam ' + d.faltam : 'concluída') + '</span></div>';
            }).join('') + '</div>';
        }
        function modeloBolinhas() {
            return dados.map(function (d) {
                var bolinhas = '';
                for (var i = 1; i <= d.total; i++) {
                    bolinhas += '<i class="temp-bolinha' + (i <= d.vistos ? ' temp-bolinha-vista' : '') + '"></i>';
                }
                return '<div class="temp-bolinhas-linha">' +
                    '<span class="temp-nome">T' + d.t + '</span>' +
                    '<span class="temp-bolinhas">' + bolinhas + '</span>' +
                    '<span class="temp-info">' + d.vistos + '/' + d.total + '</span></div>';
            }).join('');
        }
        var modelos = { barras: modeloBarras, cards: modeloCards, bolinhas: modeloBolinhas };
        var modeloAtual = localStorage.getItem('assistidos.modeloTemporadas') || 'barras';
        if (!modelos[modeloAtual]) modeloAtual = 'barras';

        function desenharTemporadas() {
            document.getElementById('temporadasConteudo').innerHTML = dados.length
                ? '<div class="temp-topo">' +
                    '<p class="temp-titulo">Temporadas: ' + concluidas + '/' + dados.length + ' concluídas</p>' +
                    '<select id="selectModeloTemp" aria-label="Modelo de apresentação">' +
                        '<option value="barras"' + (modeloAtual === 'barras' ? ' selected' : '') + '>Barras</option>' +
                        '<option value="cards"' + (modeloAtual === 'cards' ? ' selected' : '') + '>Cards</option>' +
                        '<option value="bolinhas"' + (modeloAtual === 'bolinhas' ? ' selected' : '') + '>Bolinhas</option>' +
                    '</select></div>' +
                  modelos[modeloAtual]()
                : '<p class="vazio-mini">Sem meta por temporada definida.</p>';
            var sel = document.getElementById('selectModeloTemp');
            if (sel) sel.addEventListener('change', function () {
                modeloAtual = sel.value;
                localStorage.setItem('assistidos.modeloTemporadas', modeloAtual);
                desenharTemporadas();
            });
        }

        document.getElementById('temporadasTitulo').textContent = item.titulo;
        document.getElementById('temporadasSub').textContent = 'Controle por temporada';
        desenharTemporadas();
        elModalTemporadas.hidden = false;
    }

    var epsSelecionados = {};
    var moverDiasValor = -1;
    var modoEditarDatas = false;

    function desenharEps() {
        var item = acharItem(episodiosAbertos);
        if (!item) { fecharModalEps(); return; }

        // v7.18.0: por data, mais recente primeiro (desempate T/E maior)
        var eps = (item.episodios || []).slice().sort(function (a, b) {
            var d = String(b.data || '').localeCompare(String(a.data || ''));
            if (d) return d;
            return (b.temporada - a.temporada) || (b.episodio - a.episodio);
        });

        document.getElementById('epsTitulo').textContent = item.titulo;
        document.getElementById('epsSub').textContent =
            epsUnicos(item) + (item.epTotal ? ' de ' + item.epTotal : '') + ' episódios · ' + fmtHoras(minutosObra(item)) + ' assistidas';

        // v7.19.0: sem botão Anotar; cabeçalho fixo e scrollbar só no
        // corpo da tabela.
        var qtdSel = Object.keys(epsSelecionados).length;
        var toolbarHTML = modoEditarDatas
            ? '<div class="eps-toolbar">' +
                '<span class="fraco eps-sel-info">' + (qtdSel ? qtdSel + ' selecionado' + (qtdSel > 1 ? 's' : '') : 'Selecione os episódios') + '</span>' +
                '<span class="eps-toolbar-espaco"></span>' +
                '<span>Mover</span>' +
                '<span class="stepper-dias">' +
                '<button type="button" class="stepper-menos" id="btnMoverMenos" aria-label="Diminuir dias">−</button>' +
                '<input type="text" inputmode="numeric" maxlength="2" id="moverDias" value="' + moverDiasValor + '">' +
                '<button type="button" class="stepper-mais" id="btnMoverMais" aria-label="Aumentar dias">+</button>' +
                '</span><span>dias</span>' +
                '<button type="button" class="btn btn-check btn-mini" id="btnPreviaMover"' + (qtdSel ? '' : ' disabled') + '>Ver prévia</button>' +
                '<button type="button" class="btn btn-ghost btn-mini" id="btnSairEditarDatas">Cancelar</button>' +
              '</div>'
            : '<div class="eps-toolbar">' +
                '<button type="button" class="btn btn-ghost btn-mini" id="btnEditarDatas">' +
                '<i class="fa-solid fa-calendar-days"></i> Editar datas</button>' +
                '<button type="button" class="btn btn-ghost btn-mini" id="btnAtualizarTitulos">' +
                '<i class="fa-solid fa-language"></i> Atualizar títulos</button>' +
              '</div>';

        var listaHTML = eps.length
            ? toolbarHTML +
              '<div class="linha-ep linha-ep-cab"><span>' +
              (modoEditarDatas ? '<input type="checkbox" id="chkTodosEps" title="Marcar todos"' + (qtdSel === eps.length && eps.length ? ' checked' : '') + '>' : '') +
              '</span><span>Data</span><span>T/E</span><span>Título original</span><span>Título em Português</span><span>Duração</span><span>Plataforma</span><span>Ações</span></div>' +
              '<div class="eps-corpo">' +
              eps.map(function (e) { return linhaEpHTML({ obra: item, ep: e }, false); }).join('') +
              '</div>'
            : '<p class="vazio-mini">Nenhum episódio anotado ainda.</p>';

        var corpoAntes = document.querySelector('#epsConteudo .eps-corpo');
        var rolagemEps = corpoAntes ? corpoAntes.scrollTop : 0;
        document.getElementById('epsConteudo').innerHTML = listaHTML;
        var corpoDepois = document.querySelector('#epsConteudo .eps-corpo');
        if (corpoDepois && rolagemEps) corpoDepois.scrollTop = rolagemEps;

        document.querySelectorAll('#epsConteudo .ep-selecionar').forEach(function (chk) {
            chk.addEventListener('change', function () {
                if (chk.checked) epsSelecionados[chk.getAttribute('data-ep')] = true;
                else delete epsSelecionados[chk.getAttribute('data-ep')];
                desenharEps();
            });
        });
        var chkTodos = document.getElementById('chkTodosEps');
        if (chkTodos) {
            chkTodos.indeterminate = qtdSel > 0 && qtdSel < eps.length;
            chkTodos.addEventListener('change', function () {
                epsSelecionados = {};
                if (chkTodos.checked) eps.forEach(function (e) { epsSelecionados[e.id] = true; });
                desenharEps();
            });
        }
        var btnTitulos = document.getElementById('btnAtualizarTitulos');
        if (btnTitulos) btnTitulos.addEventListener('click', function () { buscarTitulosObra(item, eps, btnTitulos); });
        var btnEditar = document.getElementById('btnEditarDatas');
        if (btnEditar) btnEditar.addEventListener('click', function () {
            modoEditarDatas = true;
            desenharEps();
        });
        var btnSair = document.getElementById('btnSairEditarDatas');
        if (btnSair) btnSair.addEventListener('click', function () {
            modoEditarDatas = false;
            epsSelecionados = {};
            desenharEps();
        });
        var campoMoverDias = document.getElementById('moverDias');
        if (campoMoverDias) campoMoverDias.addEventListener('input', function () {
            var v = campoMoverDias.value.replace(/[^0-9-]/g, '');
            var sinal = v.charAt(0) === '-' ? '-' : '';
            campoMoverDias.value = sinal + v.replace(/-/g, '').slice(0, 1);
            moverDiasValor = parseInt(campoMoverDias.value, 10) || 0;
        });
        function ajustarMoverDias(delta) {
            moverDiasValor = Math.max(-9, Math.min(9, (moverDiasValor || 0) + delta));
            if (moverDiasValor === 0) moverDiasValor = delta > 0 ? 1 : -1;
            if (campoMoverDias) campoMoverDias.value = moverDiasValor;
        }
        var btnMenos = document.getElementById('btnMoverMenos');
        if (btnMenos) btnMenos.addEventListener('click', function () { ajustarMoverDias(-1); });
        var btnMais = document.getElementById('btnMoverMais');
        if (btnMais) btnMais.addEventListener('click', function () { ajustarMoverDias(1); });
        var btnPrevia = document.getElementById('btnPreviaMover');
        if (btnPrevia) btnPrevia.addEventListener('click', function () {
            var dias = parseInt(document.getElementById('moverDias').value, 10) || 0;
            if (!dias) { avisar('Informe quantos dias mover (ex.: -1).', true); return; }
            abrirPreviaDatas(item, eps, dias);
        });
    }

    // Padroniza título: palavras de ligação em minúscula (exceto a primeira)
    function padronizarTitulo(titulo) {
        var ligacoes = { de:1, do:1, da:1, dos:1, das:1, em:1, no:1, na:1, nos:1, nas:1,
            e:1, a:1, o:1, as:1, os:1, um:1, uma:1, uns:1, umas:1, ao:1, aos:1, 'à':1, 'às':1,
            pelo:1, pela:1, pelos:1, pelas:1, com:1, sem:1, por:1, para:1, que:1 };
        return String(titulo || '').split(/\s+/).map(function (palavra, i) {
            if (i === 0) return palavra;
            var limpa = palavra.toLowerCase().replace(/[.,;:!?]+$/, '');
            return ligacoes[limpa] ? palavra.toLowerCase() : palavra;
        }).join(' ');
    }

    // ---- atualizar títulos pelo site (v7.45.0) ----
    var elModalPreviaTitulos = document.getElementById('modalPreviaTitulos');
    var previaTitulosAtual = null;

    function fecharPreviaTitulos() { elModalPreviaTitulos.hidden = true; previaTitulosAtual = null; }
    document.getElementById('btnFecharPreviaTitulos').addEventListener('click', fecharPreviaTitulos);
    document.getElementById('btnCancelarPreviaTitulos').addEventListener('click', fecharPreviaTitulos);
    document.getElementById('btnConfirmarPreviaTitulos').addEventListener('click', function () {
        if (!previaTitulosAtual) return;
        var marcados = previaTitulosAtual.filter(function (t) {
            var chk = document.querySelector('.previa-titulo-chk[data-ep="' + t.id + '"]');
            return chk && chk.checked;
        });
        if (!marcados.length) { avisar('Nenhum título marcado para aplicar.', true); return; }
        var btn = this;
        btn.disabled = true;
        btn.innerHTML = '<svg class="spin-reload-svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/><path d="M16 16h5v5"/></svg><span>Salvando...</span>';
        reqAPI('POST', { acao: 'atualizarTitulos', itens: marcados }).then(function (resp) {
            aposPOST(resp);
            fecharPreviaTitulos();
            desenharEps();
            avisar('Títulos atualizados e salvos na planilha.');
        }).catch(function (err) {
            avisar('Não foi possível salvar os títulos.', true);
        }).finally(function () {
            btn.disabled = false;
            btn.textContent = 'Aplicar e salvar';
        });
    });

    function buscarTitulosObra(item, eps, btn) {
        var unicos = {};
        eps.forEach(function (e) { unicos['T' + e.temporada + 'E' + e.episodio] = e; });
        var lista = Object.keys(unicos).map(function (k) { return unicos[k]; })
            .sort(function (a, b) { return (a.temporada - b.temporada) || (a.episodio - b.episodio); });
        var ano = parseInt(String(item.ano || '').slice(0, 4), 10) || null;
        var resultados = [];
        var i = 0;
        btn.disabled = true;
        function proximo() {
            if (i >= lista.length) {
                btn.disabled = false;
                btn.innerHTML = '<i class="fa-solid fa-language"></i> Atualizar títulos';
                abrirPreviaTitulos(item, resultados);
                return;
            }
            var e = lista[i++];
            btn.innerHTML = '<span class="spinner"></span> Buscando ' + i + ' de ' + lista.length + '...';
            var originalAtual = e.nomeOriginalEpisodio || e.nome || '';
            reqAPI('POST', {
                acao: 'tituloPtBr', tipo: item.tipo,
                tituloOriginal: item.tituloOriginal || item.titulo,
                tituloMax: item.titulo, ano: ano,
                temporada: e.temporada, episodio: e.episodio,
                nomeOriginalEpisodio: originalAtual
            }).then(function (resp) {
                var novoPt = resp && resp.tituloEpisodioPtBr ? padronizarTitulo(resp.tituloEpisodioPtBr) : '';
                var atualPt = e.nomeOriginalEpisodio ? (e.nome || '') : '';
                var novoOriginal = resp && resp.nomeOriginalEpisodio ? resp.nomeOriginalEpisodio : originalAtual;
                // sem fonte e com PT salvo: oferece limpar (ex.: Miguel Arteta)
                var limpar = !novoPt && !!atualPt;
                if ((novoPt && (novoPt !== atualPt || !e.nomeOriginalEpisodio)) ||
                    limpar || novoOriginal !== originalAtual) {
                    resultados.push({
                        id: e.id, temporada: e.temporada, episodio: e.episodio,
                        atual: atualPt, nome: limpar ? novoOriginal : (novoPt || atualPt || novoOriginal),
                        limpar: limpar,
                        nomeOriginalEpisodio: novoOriginal, atualOriginal: originalAtual, fonte: resp.fonteEpisodio || ''
                    });
                }
            }).catch(function () {}).finally(proximo);
        }
        proximo();
    }

    function abrirPreviaTitulos(item, resultados) {
        if (!resultados.length) {
            avisar('Nenhum título novo encontrado (ou já estão todos atualizados).');
            return;
        }
        previaTitulosAtual = resultados;
        document.getElementById('previaTitulosSub').textContent =
            item.titulo + ' · ' + resultados.length + ' título(s) com alteração — desmarque o que não quer aplicar';
        document.getElementById('previaTitulosConteudo').innerHTML =
            '<div class="previa-tabela">' +
            resultados.map(function (t) {
                var ptNovo = t.limpar ? '<span class="fraco">limpar</span>' :
                    (t.nome && t.nome !== t.nomeOriginalEpisodio ? escaparHTML(t.nome) : '<span class="fraco">—</span>');
                return '<div class="previa-linha previa-titulo-linha">' +
                    '<input type="checkbox" class="previa-titulo-chk" data-ep="' + escaparHTML(t.id) + '" checked>' +
                    '<span class="mono">T' + t.temporada + 'E' + t.episodio + '</span>' +
                    '<span class="previa-titulo-bloco">' +
                        (t.nomeOriginalEpisodio === t.atualOriginal
                            ? '<span class="fraco"><span class="previa-rotulo">Original:</span> ' + escaparHTML(t.atualOriginal || '—') + ' (sem alteração)</span>'
                            : '<span><span class="previa-rotulo">Original:</span> ' + escaparHTML(t.atualOriginal || '—') +
                                ' <span class="previa-seta">→</span> <span class="previa-nova">' + escaparHTML(t.nomeOriginalEpisodio || '—') + '</span></span>') +
                        ((t.nome === t.atual) || (!t.atual && t.nome === t.nomeOriginalEpisodio)
                            ? '<span class="fraco"><span class="previa-rotulo">Português:</span> ' + (t.atual ? escaparHTML(t.atual) : '—') + ' (sem alteração)</span>'
                            : '<span><span class="previa-rotulo">Português:</span> ' + (t.atual ? escaparHTML(t.atual) : '<span class="fraco">—</span>') +
                                ' <span class="previa-seta">→</span> <span class="previa-nova">' + ptNovo + '</span></span>') +
                    '</span>' +
                '</div>';
            }).join('') + '</div>';
        elModalPreviaTitulos.hidden = false;
    }

    // ---- modal de prévia: mover datas (v7.33.0) ----
    var elModalPreviaDatas = document.getElementById('modalPreviaDatas');
    var previaDatasAtual = null;

    function fecharPreviaDatas() { elModalPreviaDatas.hidden = true; previaDatasAtual = null; }

    function abrirPreviaDatas(item, eps, dias) {
        var mov = eps.filter(function (e) { return epsSelecionados[e.id]; })
            .map(function (e) {
                var d = new Date(e.data + 'T12:00:00');
                d.setDate(d.getDate() + dias);
                return { ep: e, nova: d.toISOString().slice(0, 10) };
            });
        previaDatasAtual = { dias: dias, ids: mov.map(function (m) { return m.ep.id; }) };
        document.getElementById('previaDatasSub').textContent =
            item.titulo + ' · mover ' + mov.length + (mov.length === 1 ? ' episódio' : ' episódios') +
            ' em ' + (dias > 0 ? '+' : '') + dias + (Math.abs(dias) === 1 ? ' dia' : ' dias');
        document.getElementById('previaDatasConteudo').innerHTML =
            '<div class="previa-tabela">' +
                '<div class="previa-linha previa-cab"><span>Episódio</span><span>Data atual</span><span></span><span>Nova data</span></div>' +
                mov.map(function (m) {
                    return '<div class="previa-linha">' +
                        '<span class="mono">T' + m.ep.temporada + 'E' + m.ep.episodio + '</span>' +
                        '<span class="mono">' + dataBR(m.ep.data) + '</span>' +
                        '<span class="fraco">→</span>' +
                        '<span class="mono previa-nova">' + dataBR(m.nova) + '</span></div>';
                }).join('') +
            '</div>';
        elModalPreviaDatas.hidden = false;
    }

    // ---- achar / editar / excluir um episódio pelo id do registro ----
    function acharEp(epId) {
        for (var i = 0; i < itens.length; i++) {
            var eps = itens[i].episodios || [];
            for (var j = 0; j < eps.length; j++) {
                if (String(eps[j].id) === String(epId)) return { obra: itens[i], ep: eps[j] };
            }
        }
        return null;
    }

    function editarEp(epId) {
        var achado = acharEp(epId);
        if (!achado) { avisar('Registro não encontrado. Recarregue a página.'); return; }
        abrirAnotar(achado.obra.id, achado.ep);
    }

    function excluirEp(epId) {
        var achado = acharEp(epId);
        if (!achado) { avisar('Registro não encontrado. Recarregue a página.'); return; }
        var e = achado.ep;
        if (!window.confirm('Excluir o registro de T' + e.temporada + 'E' + e.episodio +
            ' de "' + achado.obra.titulo + '" (' + dataBR(e.data) + ')?')) return;
        desmarcarEp(epId);
    }

    // v7.35.1: painelzinho de confirmação no lugar do alert/confirm
    var resolverConfirmar = null;
    function confirmarPainel(titulo, texto, rotuloOk) {
        document.getElementById('confirmarTitulo').textContent = titulo;
        document.getElementById('confirmarTexto').textContent = texto;
        document.getElementById('btnOkConfirmar').textContent = rotuloOk || 'Confirmar';
        document.getElementById('modalConfirmar').hidden = false;
        return new Promise(function (resolve) { resolverConfirmar = resolve; });
    }
    function fecharConfirmar(ok) {
        document.getElementById('modalConfirmar').hidden = true;
        if (resolverConfirmar) { var r = resolverConfirmar; resolverConfirmar = null; r(ok); }
    }
    document.getElementById('btnOkConfirmar').addEventListener('click', function () { fecharConfirmar(true); });
    document.getElementById('btnCancelarConfirmar').addEventListener('click', function () { fecharConfirmar(false); });

    function excluirObra(id) {
        var item = acharItem(id);
        if (!item) { avisar('Série não encontrada. Recarregue a página.'); return; }
        var qtd = (item.episodios || []).length;
        confirmarPainel('Excluir série',
            'Excluir "' + item.titulo + '" e todos os ' + qtd + ' episódio(s) anotados? Isso apaga a série e os episódios da planilha e não tem volta.',
            'Excluir')
        .then(function (ok) {
            if (!ok) return;
            return reqAPI('POST', { acao: 'excluirObra', id: id })
                .then(aposPOST)
                .then(function () { avisar('Série excluída.'); });
        })
        .catch(function (e) { avisar('Não foi possível excluir: ' + e.message); });
    }

    function desmarcarEp(epId) {
        reqAPI('POST', { acao: 'desmarcarEp', id: epId })
            .then(aposPOST)
            .then(function () {
                if (!elModalEps.hidden) desenharEps();
                avisar('Registro excluído.');
            })
            .catch(function (e) { alert('Não foi possível desmarcar: ' + e.message); });
    }

    // ---- toast ----
    var elToast = document.getElementById('toast');
    var elToastTexto = document.getElementById('toastTexto');
    var tempoToast = null;

    function fecharToast() {
        if (elToast) elToast.hidden = true;
        if (tempoToast) { clearTimeout(tempoToast); tempoToast = null; }
    }

    // ---- versão do app (atualizada a cada release) ----
    var VERSAO = '7.50.3';
    var VERSAO_DATA = '2026-12-27T10:11:00-03:00';

    // Histórico de versões em tópicos, igual ao CHANGELOG do projeto.
    // A versão mais nova fica no topo; a lista rola dentro do modal.
    var HISTORICO_VERSOES = [
        { versao: '7.50.3', data: '27/12/2026', topicos: [
            'Calculadora com reset e informações organizadas.'
        ] },
        { versao: '7.50.2', data: '27/12/2026', topicos: [
            'Calculadora salva hora inicial, quantidades e meta confirmada.'
        ] },
        { versao: '7.50.1', data: '27/12/2026', topicos: [
            'Calculadora vira botão no painel e abre em modal.'
        ] },
        { versao: '7.50.0', data: '27/12/2026', topicos: [
            'Calculadora de tempo no painel lateral, com previsão de término.'
        ] },
        { versao: '7.49.4', data: '25/12/2026', topicos: [
            'Notificações por cima dos modais, não mais debaixo do blur.'
        ] },
        { versao: '7.49.3', data: '25/12/2026', topicos: [
            'Título PT mantém sua parte e capitalização padronizada na fonte.'
        ] },
        { versao: '7.49.2', data: '25/12/2026', topicos: [
            'Episódio em duas partes casa certo; prévia marca sem alteração.'
        ] },
        { versao: '7.49.1', data: '25/12/2026', topicos: [
            'Título PT casa pelo nome original, não pelo número do episódio.'
        ] },
        { versao: '7.49.0', data: '23/12/2026', topicos: [
            'Formatação da tabela inteira a cada nova entrada de dados.'
        ] },
        { versao: '7.48.3', data: '23/12/2026', topicos: [
            'Prévia de títulos com Original e Português rotulados, atual → novo.'
        ] },
        { versao: '7.48.2', data: '23/12/2026', topicos: [
            'Sem título PT, o nome salvo é o original corrigido.'
        ] },
        { versao: '7.48.1', data: '23/12/2026', topicos: [
            'Prévia de títulos mostra também a correção do título original.'
        ] },
        { versao: '7.48.0', data: '23/12/2026', topicos: [
            'Editar episódio com título original e em português separados.'
        ] },
        { versao: '7.47.0', data: '22/12/2026', topicos: [
            'Animação de salvar igual à do Projeto eventos em todos os botões.'
        ] },
        { versao: '7.46.0', data: '21/12/2026', topicos: [
            'Atualizar títulos também limpa PT sem fonte e corrige o título original.'
        ] },
        { versao: '7.45.4', data: '21/12/2026', topicos: [
            'Título PT que é nome de pessoa dos créditos é descartado.'
        ] },
        { versao: '7.45.3', data: '21/12/2026', topicos: [
            'Busca no TMDB em pt-BR pra casar pelo nome em português.'
        ] },
        { versao: '7.45.2', data: '21/12/2026', topicos: [
            'Busca de títulos casa também pelo nome em português da série.'
        ] },
        { versao: '7.45.1', data: '21/12/2026', topicos: [
            'Títulos padronizados: palavras de ligação em minúscula.',
            'Botões do rodapé dos modais com espaçamento.'
        ] },
        { versao: '7.45.0', data: '21/12/2026', topicos: [
            'Atualizar títulos pelo site: busca TMDB/Wikipédia pra todos, prévia com checkbox.'
        ] },
        { versao: '7.44.0', data: '21/12/2026', topicos: [
            'Fora a linha Assistindo agora; horas do resumo em 33h 37min.'
        ] },
        { versao: '7.43.3', data: '21/12/2026', topicos: [
            'Texto do cabeçalho do modal centralizado igual nos dois modos.'
        ] },
        { versao: '7.43.2', data: '21/12/2026', topicos: [
            'Flick do editar datas: cabeçalho da tabela com altura travada.'
        ] },
        { versao: '7.43.1', data: '21/12/2026', topicos: [
            'Barra de editar datas com altura travada e campo sem borda ao focar.'
        ] },
        { versao: '7.43.0', data: '21/12/2026', topicos: [
            'Editar datas sem flick: barra com altura fixa e stepper − vermelho / + verde.'
        ] },
        { versao: '7.42.1', data: '21/12/2026', topicos: [
            'Data na primeira coluna do modal de episódios.'
        ] },
        { versao: '7.42.0', data: '21/12/2026', topicos: [
            'Limpeza do CSS: fora regras mortas de versões antigas, sem mudança visual.'
        ] },
        { versao: '7.41.1', data: '21/12/2026', topicos: [
            'Crédito na base sem criar rolagem no painel de filtros.'
        ] },
        { versao: '7.41.0', data: '21/12/2026', topicos: [
            'Crédito das fontes na base do painel de filtros.',
            'Histórico e modal de episódios com Título original e Título em Português.',
            'Contagem do modal só com episódios únicos.',
            'Login diário: primeiro acesso do dia pede usuário e senha.'
        ] },
        { versao: '7.39.0', data: '19/12/2026', topicos: [
            'Busca de título oficial PT-BR (TMDB, Wikipédia de reserva) para o script HBO.'
        ] },
        { versao: '7.38.4', data: '19/12/2026', topicos: [
            'Correção: ícone do poster não abria a imagem.'
        ] },
        { versao: '7.38.3', data: '19/12/2026', topicos: [
            'Poster fora do card: ícone discreto abre a imagem.'
        ] },
        { versao: '7.38.2', data: '19/12/2026', topicos: [
            'Poster na esquerda do card, no formato vertical.'
        ] },
        { versao: '7.38.1', data: '19/12/2026', topicos: [
            'Poster inteiro no card, com fundo borrado nas laterais.'
        ] },
        { versao: '7.38.0', data: '19/12/2026', topicos: [
            'Coluna Data Original de volta em Episódios; o script HBO grava a data de estreia do episódio.'
        ] },
        { versao: '7.37.1', data: '19/12/2026', topicos: [
            'Correção do login: servidor quebrava ao conferir a senha.'
        ] },
        { versao: '7.37.0', data: '19/12/2026', topicos: [
            'Tela de login profissional com usuário e senha conferidos no servidor, sessão salva e botão Sair.'
        ] },
        { versao: '7.36.1', data: '17/12/2026', topicos: [
            'Modal de episódios mantém a rolagem ao marcar/desmarcar; salvar datas mostra Salvando... no botão.'
        ] },
        { versao: '7.36.0', data: '17/12/2026', topicos: [
            'Ao voltar para a janela/aba, busca os dados de novo: episódio salvo pelo script HBO aparece sem F5.'
        ] },
        { versao: '7.35.1', data: '17/12/2026', topicos: [
            'Excluir série confirma num painelzinho do site, sem alert do navegador.'
        ] },
        { versao: '7.35.0', data: '17/12/2026', topicos: [
            'Botão de excluir no card: apaga a série, os episódios e as temporadas da planilha, com confirmação.'
        ] },
        { versao: '7.34.3', data: '15/12/2026', topicos: [
            'Editar datas: check no cabeçalho marca/desmarca todos os episódios.'
        ] },
        { versao: '7.34.2', data: '15/12/2026', topicos: [
            'Coluna EP/Temp removida; Temporadas continua em Obras.'
        ] },
        { versao: '7.34.1', data: '15/12/2026', topicos: [
            'Colunas Criado Em e Atualizado Em removidas da planilha e do código.'
        ] },
        { versao: '7.34.0', data: '15/12/2026', topicos: [
            'Planilha padronizada: abas e cabeçalhos Propercase sem _, Comentário e Data Original removidas, IDs numéricos desde 1001.'
        ] },
        { versao: '7.33.6', data: '15/12/2026', topicos: [
            'Campo de dias do Editar datas: um dígito só, de -9 a 9.'
        ] },
        { versao: '7.33.5', data: '15/12/2026', topicos: [
            'Campo de dias do Editar datas: no máximo 3 dígitos.'
        ] },
        { versao: '7.33.4', data: '15/12/2026', topicos: [
            'Campo de dias do Editar datas limitado de verdade a 10 dígitos.'
        ] },
        { versao: '7.33.3', data: '15/12/2026', topicos: [
            'Editar datas: contador com largura fixa, campo de dias limitado a 10 dígitos e prévia na mesma ordem do modal de episódios.'
        ] },
        { versao: '7.33.2', data: '15/12/2026', topicos: [
            'Prévia de mover datas por cima, de verdade dessa vez.'
        ] },
        { versao: '7.33.1', data: '15/12/2026', topicos: [
            'Prévia de mover datas abre por cima do modal de episódios.'
        ] },
        { versao: '7.33.0', data: '15/12/2026', topicos: [
            'Editar datas vira modo próprio no modal de episódios, com prévia em modal separado e tabela certinha.'
        ] },
        { versao: '7.32.0', data: '15/12/2026', topicos: [
            'Modal de episódios: selecionar vários e mover a data em lote, com prévia antes de salvar na planilha.'
        ] },
        { versao: '7.31.0', data: '15/12/2026', topicos: [
            'Modal de temporadas com 3 modelos pra comparar: Barras, Cards e Bolinhas, com select no topo.'
        ] },
        { versao: '7.30.0', data: '15/12/2026', topicos: [
            'Controles do card em duas linhas: Anotar em cima ocupando tudo, eps/meta/temp. embaixo dividindo o espaço.'
        ] },
        { versao: '7.29.1', data: '15/12/2026', topicos: [
            'Com modal aberto, a roda do mouse não rola mais o histórico atrás dele.'
        ] },
        { versao: '7.29.0', data: '15/12/2026', topicos: [
            'Controle por temporada sai do modal de episódios e ganha modal próprio, com botão "temporadas" no card.'
        ] },
        { versao: '7.28.0', data: '15/12/2026', topicos: [
            'Controle por temporada no modal de episódios: concluídas, vistos/total, % e faltantes por temporada.'
        ] },
        { versao: '7.27.1', data: '15/12/2026', topicos: [
            'Calendário da meta: só o mês com inicial maiúscula, o "de" fica minúsculo.'
        ] },
        { versao: '7.27.0', data: '15/12/2026', topicos: [
            'Modal da meta: cardzinhos em cima e calendário embaixo, sempre 6 linhas, navegação só em meses com episódios, novo estilo com ponto no dia.'
        ] },
        { versao: '7.26.0', data: '15/12/2026', topicos: [
            'Modal da meta vira calendário tipo agenda: mês navegável, dia verde bateu, amarelo parcial, hoje destacado.'
        ] },
        { versao: '7.25.0', data: '15/12/2026', topicos: [
            'Modal da meta em 4 cards limpos; o hoje vira bolinhas preenchidas, sem barra.'
        ] },
        { versao: '7.24.0', data: '15/12/2026', topicos: [
            'Modal da meta mínimo: hoje, dias na meta, restantes, previsão e bolinhas. Sem texto sobrando.'
        ] },
        { versao: '7.23.0', data: '14/12/2026', topicos: [
            'Modal da meta em lista simples, sem cards: rótulo à esquerda, valor à direita.'
        ] },
        { versao: '7.22.0', data: '14/12/2026', topicos: [
            'Modal da meta enxuto: fora sequência, 7/30 dias e previsão no ritmo; bolinhas desde o início da fase atual (pausa maior que 30 dias reinicia a contagem).'
        ] },
        { versao: '7.21.0', data: '14/12/2026', topicos: [
            'Meta diária sai do card e ganha botão "meta" com modal detalhado: hoje, sequência, dias na meta, últimos 7/30 dias, restantes, previsões e mapa dos últimos 35 dias.'
        ] },
        { versao: '7.20.0', data: '14/12/2026', topicos: [
            'Meta diária por série (modelo inicial): campo eps/dia no modal da obra e, no card, hoje x/meta, dias na meta com % e previsão de término.'
        ] },
        { versao: '7.19.0', data: '13/12/2026', topicos: [
            'Modal de episódios sem o botão Anotar e com scrollbar só no corpo da tabela.'
        ] },
        { versao: '7.18.0', data: '13/12/2026', topicos: [
            'Ordem "último episódio assistido" corrigida de verdade: a posição na planilha não chegava ao site e a lista caía na ordem alfabética.',
            'Editar episódio atualiza o modal de episódios na hora; o modal ordena por data, mais recente primeiro.',
            'Cards sem o espaço vazio embaixo e histórico sem paginação.'
        ] },
        { versao: '7.17.0', data: '13/12/2026', topicos: [
            'Modal Formatar planilha ganhou autoajuste de largura das colunas (autofit pela coluna inteira + folga em %, padrão 5%). O modal não fecha mais ao aplicar.'
        ] },
        { versao: '7.16.0', data: '13/12/2026', topicos: [
            'Planilha com linha 1 e coluna A vazias: a tabela começa no B2 (migração automática e única na primeira execução).'
        ] },
        { versao: '7.15.0', data: '13/12/2026', topicos: [
            'Modal Formatar planilha ganhou cor de fundo, cor do texto e alinhamento (cabeçalho e corpo separados), paleta de cores tipo Google Planilhas e botão Padrão.'
        ] },
        { versao: '7.14.0', data: '13/12/2026', topicos: [
            'Novo botão "Formatar planilha" na barra lateral: modal de teste das bordas das 3 abas, com espessura e cor de cada parte (externa, interna e cabeçalho) e opção de remover.'
        ] },
        { versao: '7.13.0', data: '11/12/2026', topicos: [
            'Ao anotar um episódio, a série sobe para primeiro na hora, sem precisar recarregar a página.',
            'Opções de ordem renomeadas: "Progresso (%)" e "Mais episódios assistidos".',
            'Sem cursor de carregando ao salvar.',
            'Colunas do modal de episódios: Plataforma junto das Ações, espaço de sobra para o Título.',
            'Scrollbar do histórico escura, padronizada com o site.'
        ] },
        { versao: '7.12.0', data: '11/12/2026', topicos: [
            'Ordem "últimos episódios assistidos" agora segue a ordem da aba episódios: o último anotado vem primeiro nos cards e no histórico.',
            'Selects de filtro só mostram opções que dão resultado dentro dos outros filtros ativos.',
            'Colunas do modal de episódios redistribuídas e alinhadas.',
            'Ano vira de-até: ano inicial e final, com "presente" quando a série não foi finalizada.',
            'Bloquinhos do card (status, tipo, plataforma, ano) um pouco maiores.',
            'Ao abrir o modal de anotar, o foco vai direto para o campo de colagem.'
        ] },
        { versao: '7.11.0', data: '11/12/2026', topicos: [
            'Ordem "último episódio assistido" corrigida nos cards e no histórico: quem foi anotado por último vem primeiro, mesmo no mesmo dia.',
            'Campo Status antes do Ano no modal da obra; campo Comentário removido.',
            'Modal de anotar: campo de colar limpo ao fechar e espaço fixo reservado para a notificação, sem o modal crescer e encolher.',
            'Campo "colar tudo" com fundo escuro, no tema do app.'
        ] },
        { versao: '7.10.0', data: '11/12/2026', topicos: [
            'Novos filtros na lateral: temporada e data inicial/final, valendo para os cards e para o histórico.',
            'Campos de filtro com fundo escuro, no tema do app (antes eram brancos).',
            'Card de horas do resumo corrigido: agora é só as horas deste mês, não o total de tudo.',
            'Rótulo de versão virou um bloquinho clicável que abre este histórico de versões.'
        ] },
        { versao: '7.9.0', data: '09/12/2026', topicos: [
            'Cabeçalho das colunas do histórico fixo fora da rolagem — só os episódios rolam, e a barra de rolagem começa abaixo do cabeçalho.',
            'Cabeçalho do app com fundo sólido, sem transparência nem blur.'
        ] },
        { versao: '7.8.0', data: '09/12/2026', topicos: [
            'A configuração de meta saiu do modal da obra e foi para um modal próprio; no modal da obra ficou só o botão "Configurar meta" e o resumo da meta atual.'
        ] },
        { versao: '7.7.0', data: '09/12/2026', topicos: [
            'Campo "Colar lista de temporadas" no "Definir meta": cola a lista inteira (T01 · 6 eps, T02 · 22 eps...) e os valores vão para os campos de cada temporada, com a soma conferida contra o total.'
        ] },
        { versao: '7.6.0', data: '09/12/2026', topicos: [
            'Metas por temporada: um campo por temporada (T1, T2, T3...); o total da obra vira a soma deles.',
            'Aba nova "temporadas" na planilha, criada pela API no primeiro salvamento com meta por temporada.'
        ] },
        { versao: '7.5.1', data: '09/12/2026', topicos: [
            'O botão "Salvar episódio" ficava travado desabilitado depois de salvar. Corrigido.'
        ] },
        { versao: '7.5.0', data: '09/12/2026', topicos: [
            'Scrollbar só dentro do histórico, com o topo fixo.',
            'Filtros como painel lateral esquerdo fixo, sempre visíveis.',
            'Tamanhos fixos de card e botão, com títulos truncados (nada mais "flica" de tamanho).'
        ] },
        { versao: '7.4.0', data: '09/12/2026', topicos: [
            'IDs novos com prefixo aleatório (o-xxxxxx / e-xxxxxx); IDs antigos continuam valendo.',
            'Escritas e exclusões localizam a linha de novo pelo id.',
            'CSS consolidado por componente, sem mudar o visual.',
            'Título do episódio passa a vir sempre da obra.'
        ] },
        { versao: '7.3.0', data: '09/12/2026', topicos: [
            'Atualização local só do objeto alterado após salvar, sem recarregar tudo.',
            'Duração em segundos como única fonte da verdade.',
            'Uma só meta: total derivado das temporadas.',
            '"Completo" só com episódios únicos suficientes, no front e na API.',
            'Bloqueio de duplicatas e validação no servidor.'
        ] },
        { versao: '7.2.0', data: '09/12/2026', topicos: [
            'Histórico paginado (25 por página), respeitando os filtros dos cards.',
            'Carrossel com indicador de página.',
            'Ano/Plataforma no separador da série, fora das linhas do histórico.',
            'Modais enxugados.'
        ] },
        { versao: '7.1.0', data: '09/12/2026', topicos: [
            'Código repetido deduplicado.',
            'Campo editável de duração da obra removido.',
            'Botão falso de Desfazer e exclusão da obra inteira removidos.',
            'Filtros recolhidos com padrão do mês atual, faixa de resumo no topo e busca com debounce.'
        ] },
        { versao: '7.0.0', data: '05/12/2026', topicos: [
            'Versão inicial analisada, que deu origem a todas as melhorias seguintes.'
        ] }
    ];

    function mostrarVersao() {
        var el = document.getElementById('versaoApp');
        if (!el) return;
        el.textContent = 'v' + VERSAO;
        var d = new Date(VERSAO_DATA);
        var data = ('0' + d.getDate()).slice(-2) + '/' + ('0' + (d.getMonth() + 1)).slice(-2) + '/' + d.getFullYear();
        var hora = ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
        el.title = 'Última atualização: ' + data + ' às ' + hora + ' — clique para ver o histórico de versões';
    }

    // v7.10.0: clicar no rótulo de versão abre o histórico (modal de
    // tamanho fixo, lista rolando por dentro).
    var elModalVersao = document.getElementById('modalVersao');
    function abrirModalVersao() {
        var lista = document.getElementById('listaVersoes');
        if (lista) {
            lista.innerHTML = HISTORICO_VERSOES.map(function (r) {
                return '<div class="release">' +
                    '<div class="release-cab"><b>v' + escaparHTML(r.versao) + '</b>' +
                    '<span class="release-data">' + escaparHTML(r.data) + '</span></div>' +
                    '<ul>' + r.topicos.map(function (t) { return '<li>' + escaparHTML(t) + '</li>'; }).join('') + '</ul>' +
                '</div>';
            }).join('');
            lista.scrollTop = 0;
        }
        if (elModalVersao) elModalVersao.hidden = false;
    }
    function fecharModalVersao() {
        if (elModalVersao) elModalVersao.hidden = true;
    }

    // v7.14.0/v7.15.0: modal Formatar planilha — fase de teste.
    // Ele escolhe as opções, clica em Aplicar e a API formata as 3 abas.
    // Depois dos testes, vira automático no código.
    var elModalFormatar = document.getElementById('modalFormatar');

    // Paleta de cores prontas, tipo Google Planilhas.
    var PALETA_CORES = [
        '#000000','#434343','#666666','#999999','#b7b7b7','#cccccc','#d9d9d9','#eeeeee','#f3f3f3','#ffffff',
        '#980000','#ff0000','#ff9900','#ffff00','#00ff00','#00ffff','#4a86e8','#0000ff','#9900ff','#ff00ff',
        '#e6b8af','#f4cccc','#fce5cd','#fff2cc','#d9ead3','#d0e0e3','#c9daf8','#cfe2f3','#d9d2e9','#ead1dc',
        '#dd7e6b','#ea9999','#f9cb9c','#ffe599','#b6d7a8','#a2c4c9','#a4c2f4','#9fc5e8','#b4a7d6','#d5a6bd',
        '#cc4125','#e06666','#f6b26b','#ffd966','#93c47d','#76a5af','#6d9eeb','#6fa8dc','#8e7cc3','#c27ba0',
        '#a61c00','#cc0000','#e69138','#f1c232','#6aa84f','#45818e','#3c78d8','#3d85c6','#674ea7','#a64d79',
        '#85200c','#990000','#b45f06','#bf9000','#38761d','#134f5c','#1155cc','#0b5394','#351c75','#741b47',
        '#5b0f00','#660000','#783f04','#7f6000','#274e13','#0c343d','#1c4587','#073763','#20124d','#4c1130',
        '#ff6b00','#33404d'
    ];
    var seletorCorAberto = null;
    function pintarSeletorCor(btn) {
        if (btn) btn.querySelector('span').style.background = btn.getAttribute('data-cor');
    }
    function fecharPaleta() {
        var paleta = document.getElementById('paletaCores');
        if (paleta) paleta.hidden = true;
        seletorCorAberto = null;
    }
    function abrirPaleta(btn) {
        var paleta = document.getElementById('paletaCores');
        if (!paleta) return;
        if (seletorCorAberto === btn && !paleta.hidden) { fecharPaleta(); return; }
        seletorCorAberto = btn;
        paleta.innerHTML = PALETA_CORES.map(function (cor) {
            return '<button type="button" data-paleta-cor="' + cor + '" style="background:' + cor + '" title="' + cor + '" aria-label="' + cor + '"></button>';
        }).join('');
        var modal = btn.closest('.modal-formatar');
        var rBtn = btn.getBoundingClientRect();
        var rModal = modal.getBoundingClientRect();
        paleta.hidden = false;
        var largura = paleta.offsetWidth;
        var esquerda = Math.min(rBtn.left - rModal.left, rModal.width - largura - 10);
        paleta.style.left = Math.max(10, esquerda) + 'px';
        paleta.style.top = (rBtn.bottom - rModal.top + 6) + 'px';
    }

    // Configurações padrão do modelo dele (botão Padrão).
    var PADRAO_FORMATAR = {
        bordaExterna:    { aplicar: true,  estilo: 'SOLID_MEDIUM', cor: '#000000' },
        bordaInterna:    { aplicar: true,  estilo: 'SOLID',        cor: '#ff6b00' },
        bordaCabecalho:  { aplicar: true,  estilo: 'SOLID',        cor: '#000000' },
        fundoCabecalho:  { aplicar: true,  cor: '#33404d' },
        fundoCorpo:      { aplicar: false, cor: '#ffffff' },
        textoCabecalho:  { aplicar: true,  cor: '#ffffff' },
        textoCorpo:      { aplicar: false, cor: '#000000' },
        alinhCabecalho:  { h: 'CENTER', v: 'MIDDLE' },
        alinhCorpo:      { h: 'CENTER', v: 'MIDDLE' },
        largura:         { aplicar: true, folga: 5 }
    };
    function aplicarPadraoFormatar() {
        Object.keys(PADRAO_FORMATAR).forEach(function (chave) {
            var cfg = PADRAO_FORMATAR[chave];
            var elAplicar = document.getElementById(chave + 'Aplicar');
            if (elAplicar) elAplicar.checked = cfg.aplicar;
            var elEstilo = document.getElementById(chave + 'Estilo');
            if (elEstilo) elEstilo.value = cfg.estilo;
            var elCor = document.getElementById(chave + 'Cor');
            if (elCor) { elCor.setAttribute('data-cor', cfg.cor); pintarSeletorCor(elCor); }
            var elH = document.getElementById(chave + 'H');
            if (elH) elH.value = cfg.h;
            var elV = document.getElementById(chave + 'V');
            if (elV) elV.value = cfg.v;
            var elFolga = document.getElementById(chave + 'Folga');
            if (elFolga) elFolga.value = cfg.folga;
        });
        fecharPaleta();
    }
    function abrirModalFormatar() {
        var aviso = document.getElementById('avisoFormatar');
        if (aviso) aviso.hidden = true;
        document.querySelectorAll('.seletor-cor').forEach(pintarSeletorCor);
        fecharPaleta();
        if (elModalFormatar) elModalFormatar.hidden = false;
    }
    function fecharModalFormatar() {
        fecharPaleta();
        if (elModalFormatar) elModalFormatar.hidden = true;
    }
    function lerParteBorda(parte) {
        return {
            aplicar: document.getElementById('borda' + parte + 'Aplicar').checked,
            estilo: document.getElementById('borda' + parte + 'Estilo').value,
            cor: document.getElementById('borda' + parte + 'Cor').getAttribute('data-cor')
        };
    }
    function lerParteCor(chave) {
        return {
            aplicar: document.getElementById(chave + 'Aplicar').checked,
            cor: document.getElementById(chave + 'Cor').getAttribute('data-cor')
        };
    }
    function lerAlinhamento(chave) {
        return {
            h: document.getElementById(chave + 'H').value,
            v: document.getElementById(chave + 'V').value
        };
    }
    function aplicarFormatacao() {
        var btn = document.getElementById('btnAplicarFormatar');
        var aviso = document.getElementById('avisoFormatar');
        fecharPaleta();
        btn.disabled = true;
        btn.textContent = 'Aplicando...';
        reqAPI('POST', {
            acao: 'formatarPlanilha',
            bordas: {
                externa: lerParteBorda('Externa'),
                interna: lerParteBorda('Interna'),
                cabecalho: lerParteBorda('Cabecalho')
            },
            fundo: {
                cabecalho: lerParteCor('fundoCabecalho'),
                corpo: lerParteCor('fundoCorpo')
            },
            texto: {
                cabecalho: lerParteCor('textoCabecalho'),
                corpo: lerParteCor('textoCorpo')
            },
            alinhamento: {
                cabecalho: lerAlinhamento('alinhCabecalho'),
                corpo: lerAlinhamento('alinhCorpo')
            },
            largura: {
                aplicar: document.getElementById('larguraAplicar').checked,
                folgaPct: parseFloat(document.getElementById('larguraFolga').value)
            }
        }).then(function () {
            // v7.17.0: nao fecha o modal apos aplicar (testes em sequencia).
            if (aviso) { aviso.textContent = 'Formatação aplicada nas 3 abas da planilha.'; aviso.className = 'aviso-no-modal'; aviso.hidden = false; }
        }).catch(function (e) {
            if (aviso) { aviso.textContent = 'Não deu para aplicar: ' + e.message; aviso.className = 'aviso-no-modal erro'; aviso.hidden = false; }
        }).then(function () {
            btn.disabled = false;
            btn.textContent = 'Aplicar';
        });
    }

    function ocupadoBotao(btn, sim) {
        if (!btn) return;
        btn.disabled = !!sim;
        btn.classList.toggle('salvando', !!sim);
        var rotulo = btn.querySelector('.rotulo-btn');
        var giro = btn.querySelector('.spinner');
        if (rotulo) rotulo.textContent = sim ? 'Salvando...' : (epEmEdicao ? 'Salvar alterações' : 'Salvar episódio');
        if (giro) giro.hidden = !sim;
    }

    // aviso dentro do modal de anotar (o toast global fica atrás do blur)
    function avisarNoModal(mensagem, tipo) {
        var caixa = document.getElementById('avisoAnotar');
        if (!caixa) { avisar(mensagem); return; }
        caixa.textContent = mensagem;
        caixa.className = 'aviso-no-modal' + (tipo === 'erro' ? ' erro' : '');
        caixa.hidden = false;
        clearTimeout(caixa._t);
        caixa._t = setTimeout(function () { caixa.hidden = true; caixa.textContent = ''; }, 4000);
    }

    function avisar(mensagem) {
        if (!elToast) return;
        elToastTexto.textContent = mensagem;
        elToast.hidden = false;
        if (tempoToast) clearTimeout(tempoToast);
        tempoToast = setTimeout(fecharToast, 4000);
    }

    // ---- eventos ----
    document.getElementById('btnNovaSerie').addEventListener('click', function () { abrirModalObra(null); });
    var elVersaoApp = document.getElementById('versaoApp');
    if (elVersaoApp) {
        elVersaoApp.addEventListener('click', abrirModalVersao);
        elVersaoApp.addEventListener('keydown', function (e) {
            if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); abrirModalVersao(); }
        });
    }
    var btnFecharVersao = document.getElementById('btnFecharVersao');
    if (btnFecharVersao) btnFecharVersao.addEventListener('click', fecharModalVersao);
    var btnFecharVersao2 = document.getElementById('btnFecharVersao2');
    if (btnFecharVersao2) btnFecharVersao2.addEventListener('click', fecharModalVersao);
    var btnFormatarPlanilha = document.getElementById('btnFormatarPlanilha');
    if (btnFormatarPlanilha) btnFormatarPlanilha.addEventListener('click', abrirModalFormatar);
    var btnFecharFormatar = document.getElementById('btnFecharFormatar');
    if (btnFecharFormatar) btnFecharFormatar.addEventListener('click', fecharModalFormatar);
    var btnCancelarFormatar = document.getElementById('btnCancelarFormatar');
    if (btnCancelarFormatar) btnCancelarFormatar.addEventListener('click', fecharModalFormatar);
    var btnPadraoFormatar = document.getElementById('btnPadraoFormatar');
    if (btnPadraoFormatar) btnPadraoFormatar.addEventListener('click', aplicarPadraoFormatar);
    document.querySelectorAll('.seletor-cor').forEach(function (btn) {
        pintarSeletorCor(btn);
        btn.addEventListener('click', function () { abrirPaleta(btn); });
    });
    var elPaleta = document.getElementById('paletaCores');
    if (elPaleta) elPaleta.addEventListener('click', function (e) {
        var swatch = e.target.closest('[data-paleta-cor]');
        if (!swatch || !seletorCorAberto) return;
        seletorCorAberto.setAttribute('data-cor', swatch.getAttribute('data-paleta-cor'));
        pintarSeletorCor(seletorCorAberto);
        fecharPaleta();
    });
    var btnAplicarFormatar = document.getElementById('btnAplicarFormatar');
    if (btnAplicarFormatar) btnAplicarFormatar.addEventListener('click', aplicarFormatacao);
    var btnCarrosselEsq = document.getElementById('btnCarrosselEsq');
    var btnCarrosselDir = document.getElementById('btnCarrosselDir');
    if (btnCarrosselEsq) btnCarrosselEsq.addEventListener('click', function () { moverCarrossel(-1, obrasDoMes().length); });
    if (btnCarrosselDir) btnCarrosselDir.addEventListener('click', function () { moverCarrossel(1, obrasDoMes().length); });
    window.addEventListener('resize', function () { desenharAgora(); });


    anotar.obra.addEventListener('change', preencherAnotarPelaObra);

    // v7.6.0 — meta por temporada: mudar o nº de temporadas regenera os
    // campos por temporada (preservando o já digitado); digitar num campo
    // por temporada recalcula a soma.
    if (obra.temporadas) obra.temporadas.addEventListener('input', function () { gerarCamposPorTemporada(null); });
    var listaEpsPorTemporada = document.getElementById('listaEpsPorTemporada');
    if (listaEpsPorTemporada) listaEpsPorTemporada.addEventListener('input', recalcularMeta);

    // v7.7.0 — colar lista de temporadas: o botão aplica o texto, e o
    // paste aplica sozinho (com pequeno atraso, para o texto já estar no
    // campo quando o parser rodar).
    var btnAplicarTemporadas = document.getElementById('btnAplicarTemporadas');
    if (btnAplicarTemporadas) btnAplicarTemporadas.addEventListener('click', aplicarListaTemporadas);
    var campoColarTemporadas = document.getElementById('colarTemporadas');
    if (campoColarTemporadas) campoColarTemporadas.addEventListener('paste', function () { setTimeout(aplicarListaTemporadas, 50); });

    // v7.8.0 — meta em modal próprio: abre/fecha o modal da meta. Fechar
    // (X) ou Aplicar volta ao modal da obra sem salvar nada (a meta só é
    // gravada ao salvar a obra).
    var btnConfigurarMeta = document.getElementById('btnConfigurarMeta');
    if (btnConfigurarMeta) btnConfigurarMeta.addEventListener('click', abrirModalMeta);
    var btnFecharMeta = document.getElementById('btnFecharMeta');
    if (btnFecharMeta) btnFecharMeta.addEventListener('click', fecharModalMeta);
    var btnAplicarMeta = document.getElementById('btnAplicarMeta');
    if (btnAplicarMeta) btnAplicarMeta.addEventListener('click', fecharModalMeta);

    var btnCancelarAnotar = document.getElementById('btnCancelarAnotar');
    if (btnCancelarAnotar) btnCancelarAnotar.addEventListener('click', fecharAnotar);

    mostrarVersao();
    document.getElementById('btnFecharObra').addEventListener('click', fecharModalObra);
    document.getElementById('btnCancelarObra').addEventListener('click', fecharModalObra);
    document.getElementById('btnFecharAnotar').addEventListener('click', fecharAnotar);
    document.getElementById('btnFecharEps').addEventListener('click', fecharModalEps);
    document.getElementById('btnFecharMetaDiaria').addEventListener('click', fecharModalMetaDiaria);
    document.getElementById('btnOkMetaDiaria').addEventListener('click', fecharModalMetaDiaria);
    document.getElementById('btnFecharTemporadas').addEventListener('click', fecharModalTemporadas);
    document.getElementById('btnOkTemporadas').addEventListener('click', fecharModalTemporadas);
    document.getElementById('btnFecharPreviaDatas').addEventListener('click', fecharPreviaDatas);
    document.getElementById('btnCancelarPreviaDatas').addEventListener('click', fecharPreviaDatas);
    document.getElementById('btnConfirmarPreviaDatas').addEventListener('click', function () {
        if (!previaDatasAtual) return;
        var btn = document.getElementById('btnConfirmarPreviaDatas');
        var rotuloBtn = btn.innerHTML;
        btn.disabled = true;
        btn.innerHTML = '<svg class="spin-reload-svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/><path d="M16 16h5v5"/></svg><span>Salvando...</span>';
        reqAPI('POST', { acao: 'moverDatas', ids: previaDatasAtual.ids, dias: previaDatasAtual.dias })
            .then(function (r) { return aposPOST(r); })
            .then(function () {
                fecharPreviaDatas();
                epsSelecionados = {};
                modoEditarDatas = false;
                desenharEps();
                avisar('Datas movidas e salvas na planilha.');
            })
            .catch(function (e) { avisar(e.message, true); })
            .finally(function () { btn.disabled = false; btn.innerHTML = rotuloBtn; });
    });

    elFormObra.addEventListener('submit', salvarObra);
    elFormAnotar.addEventListener('submit', salvarAnotar);
    // digitação: formata sozinho enquanto digita (apenas números viram hh:mm:ss)
    if (anotar.duracao) {
        anotar.duracao.addEventListener('input', function () {
            var pos = anotar.duracao.selectionStart;
            var antes = anotar.duracao.value;
            var digitos = antes.replace(/\D/g, '');
            if (!digitos) { anotar.duracao.value = ''; return; }
            // se já tem dois-pontos digitado, respeita
            if (/:/.test(antes)) {
                anotar.duracao.value = antes.replace(/[^\d:]/g, '').slice(0, 8);
                return;
            }
            anotar.duracao.value = mascararDuracao(digitos);
            if (pos > antes.length) {
                try { anotar.duracao.setSelectionRange(anotar.duracao.value.length, anotar.duracao.value.length); } catch (e) {}
            }
        });
        anotar.duracao.addEventListener('blur', function () {
            if (anotar.duracao.value.trim()) anotar.duracao.value = segParaHMS(lerDuracao(anotar.duracao.value));
        });
    }

    // botão COLAR TUDO (série, temporada, episódio, título, duração)
    if (btnToggleColar) {
        btnToggleColar.addEventListener('click', colarNoCampo);
    }

    if (btnAplicarColarTudo) {
        btnAplicarColarTudo.addEventListener('click', preencherColarTudo);
    }
    if (colarTudoTexto) {
        colarTudoTexto.addEventListener('keydown', function (e) {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); preencherColarTudo(); }
        });
    }

    // clicar fora NÃO fecha o modal: só o X, Cancelar ou Esc.
    // (o mousedown no overlay também é ignorado, para não perder o que foi digitado)
    [elModalObra, elModalAnotar, elModalEps, elModalMeta].forEach(function (m) {
        if (m) m.addEventListener('mousedown', function (e) { if (e.target === m) e.preventDefault(); });
    });

    document.addEventListener('keydown', function (e) {
        if (e.key !== 'Escape') return;
        if (!document.getElementById('modalConfirmar').hidden) fecharConfirmar(false);
        else if (elModalFormatar && !elModalFormatar.hidden) fecharModalFormatar();
        if (elModalVersao && !elModalVersao.hidden) fecharModalVersao();
        else if (elModalMeta && !elModalMeta.hidden) fecharModalMeta();
        else if (!elModalAnotar.hidden) fecharAnotar();
        else if (elModalPreviaDatas && !elModalPreviaDatas.hidden) fecharPreviaDatas();
        else if (elModalTemporadas && !elModalTemporadas.hidden) fecharModalTemporadas();
        else if (elModalMetaDiaria && !elModalMetaDiaria.hidden) fecharModalMetaDiaria();
        else if (!elModalEps.hidden) fecharModalEps();
        else if (!elModalObra.hidden) fecharModalObra();
    });

    function abrirPoster(id) {
        var item = acharItem(id);
        if (!item || !item.poster) return;
        var fundo = document.createElement('div');
        fundo.className = 'modal-overlay modal-poster';
        fundo.innerHTML = '<div class="poster-caixa">' +
            '<button type="button" class="btn-icon poster-fechar" title="Fechar"><i class="fa-solid fa-xmark"></i></button>' +
            '<img src="' + escaparHTML(item.poster) + '" alt="Poster de ' + escaparHTML(item.titulo || '') + '">' +
            '<div class="poster-titulo">' + escaparHTML(item.titulo || '') + '</div></div>';
        function fechar() { fundo.remove(); document.removeEventListener('keydown', tecla); }
        function tecla(e) { if (e.key === 'Escape') fechar(); }
        fundo.addEventListener('click', function (e) {
            if (e.target === fundo || e.target.closest('.poster-fechar')) fechar();
        });
        document.addEventListener('keydown', tecla);
        document.body.appendChild(fundo);
    }

    function tratarCliqueAcao(e) {
        var botao = e.target.closest('[data-acao]');
        if (!botao) return;
        var acao = botao.getAttribute('data-acao');
        var id = botao.getAttribute('data-id');
        if (acao === 'poster') abrirPoster(id);
        else if (acao === 'editar') abrirModalObra(acharItem(id));
        else if (acao === 'excluirObra') excluirObra(id);
        else if (acao === 'abrirEps') abrirEps(id);
        else if (acao === 'metaDiaria') abrirMetaDiaria(id);
        else if (acao === 'temporadas') abrirTemporadas(id);
        else if (acao === 'anotar') { fecharModalEps(); abrirAnotar(id); }
        else if (acao === 'editarEp') editarEp(botao.getAttribute('data-ep'));
        else if (acao === 'excluirEp') excluirEp(botao.getAttribute('data-ep'));
        else if (acao === 'desmarcarEp') desmarcarEp(botao.getAttribute('data-ep'));
    }

    elCardsAgora.addEventListener('click', tratarCliqueAcao);
    elTabela.addEventListener('click', tratarCliqueAcao);
    elModalEps.addEventListener('click', tratarCliqueAcao);

    // mudar qualquer filtro volta o histórico à página 1
    function aplicarFiltros() {
        desenharAgora();
        desenharHistorico();
    }

    var tempoBusca = null;
    if (elBuscaAgora) elBuscaAgora.addEventListener('input', function () {
        filtrosAgora.busca = elBuscaAgora.value;
        if (tempoBusca) clearTimeout(tempoBusca);
        tempoBusca = setTimeout(aplicarFiltros, 200);
    });
    var elFiltroAgoraStatus = document.getElementById('filtroAgoraStatus');
    if (elFiltroAgoraStatus) elFiltroAgoraStatus.addEventListener('change', function () { filtrosAgora.status = elFiltroAgoraStatus.value; aplicarFiltros(); });
    if (elFiltroAgoraTipo) elFiltroAgoraTipo.addEventListener('change', function () { filtrosAgora.tipo = elFiltroAgoraTipo.value; aplicarFiltros(); });
    if (elFiltroAgoraPlataforma) elFiltroAgoraPlataforma.addEventListener('change', function () { filtrosAgora.plataforma = elFiltroAgoraPlataforma.value; aplicarFiltros(); });
    if (elFiltroAgoraOrdem) elFiltroAgoraOrdem.addEventListener('change', function () { filtrosAgora.ordem = elFiltroAgoraOrdem.value; aplicarFiltros(); });
    if (elFiltroAgoraMes) elFiltroAgoraMes.addEventListener('change', function () { filtrosAgora.mes = elFiltroAgoraMes.value; aplicarFiltros(); });
    if (elFiltroAgoraTemporada) elFiltroAgoraTemporada.addEventListener('change', function () { filtrosAgora.temporada = elFiltroAgoraTemporada.value; aplicarFiltros(); });
    if (elFiltroAgoraDataInicio) elFiltroAgoraDataInicio.addEventListener('change', function () { filtrosAgora.dataInicio = elFiltroAgoraDataInicio.value; aplicarFiltros(); });
    if (elFiltroAgoraDataFim) elFiltroAgoraDataFim.addEventListener('change', function () { filtrosAgora.dataFim = elFiltroAgoraDataFim.value; aplicarFiltros(); });
    var btnLimparAgora = document.getElementById('btnLimparAgora');
    if (btnLimparAgora) btnLimparAgora.addEventListener('click', function () {
        filtrosAgora = { busca: '', tipo: '', status: '', plataforma: '', mes: mesAtual(), temporada: '', dataInicio: '', dataFim: '', ordem: 'recentes' };
        if (elBuscaAgora) elBuscaAgora.value = '';
        if (elFiltroAgoraMes) elFiltroAgoraMes.value = mesAtual();
        if (elFiltroAgoraTemporada) elFiltroAgoraTemporada.value = '';
        if (elFiltroAgoraDataInicio) elFiltroAgoraDataInicio.value = '';
        if (elFiltroAgoraDataFim) elFiltroAgoraDataFim.value = '';
        if (elFiltroAgoraStatus) elFiltroAgoraStatus.value = '';
        if (elFiltroAgoraTipo) elFiltroAgoraTipo.value = '';
        if (elFiltroAgoraPlataforma) elFiltroAgoraPlataforma.value = '';
        if (elFiltroAgoraOrdem) elFiltroAgoraOrdem.value = 'recentes';
        aplicarFiltros();
    });


    // v7.5.0 — filtros no painel lateral: sem botão de avançados.
    // No celular (<=700px) a lateral vira drawer: abre por botão, não fecha
    // sozinha ao escolher um filtro (para ajustar vários de uma vez) e não
    // desloca o conteúdo (drawer sobreposto, position: fixed).
    var painelFiltros = document.getElementById('painelFiltros');
    var btnAbrirFiltros = document.getElementById('btnAbrirFiltros');
    var btnFecharFiltros = document.getElementById('btnFecharFiltros');
    function abrirDrawerFiltros(abrir) {
        if (!painelFiltros) return;
        painelFiltros.classList.toggle('aberto', abrir);
        if (btnAbrirFiltros) btnAbrirFiltros.setAttribute('aria-expanded', abrir ? 'true' : 'false');
    }
    if (btnAbrirFiltros) btnAbrirFiltros.addEventListener('click', function () {
        abrirDrawerFiltros(!(painelFiltros && painelFiltros.classList.contains('aberto')));
    });
    if (btnFecharFiltros) btnFecharFiltros.addEventListener('click', function () { abrirDrawerFiltros(false); });
    document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') abrirDrawerFiltros(false);
    });

    window.confirmarChaveAcesso = confirmarChaveAcesso;
    var btnVerSenha = document.getElementById('btnVerSenha');
    if (btnVerSenha) btnVerSenha.addEventListener('click', function () {
        var campo = document.getElementById('inputChaveAcesso');
        var mostrando = campo.type === 'text';
        campo.type = mostrando ? 'password' : 'text';
        btnVerSenha.innerHTML = '<i class="fa-solid fa-eye' + (mostrando ? '' : '-slash') + '"></i>';
        campo.focus();
    });
    var btnSair = document.getElementById('btnSair');
    if (btnSair) btnSair.addEventListener('click', function () {
        salvarChaveAPI('');
        abrirModalChave('Você saiu. Entre novamente para continuar.');
    });

    if (obterChaveAPI()) {
        itens = lerCache();
        render();
        desenharResumo(null);
        carregar();
    } else {
        abrirModalChave();
    }
})();
