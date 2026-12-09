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

    function obraParaItem(o) {
        return {
            id: o.id,
            titulo: o.titulo,
            tipo: o.tipo,
            status: o.status,
            temporada: o.temporada || 1,
            epTotal: o.epTotal == null ? null : o.epTotal,
            temporadas: o.temporadas == null ? null : o.temporadas,
            epPorTemporada: o.epPorTemporada == null ? null : o.epPorTemporada,
            epDuracaoMin: o.epDuracaoMin || 0,
            nota: o.nota,
            onde: o.plataforma || '',
            comentario: o.comentario || '',
            ano: o.ano || '',
            minutos: o.minutos || 0,
            episodios: (o.episodios || []).map(function (e) {
                return {
                    id: e.id, obraId: e.obraId, obraTitulo: e.obraTitulo,
                    temporada: e.temporada, episodio: e.episodio,
                    nome: e.nome || '',
                    duracaoMin: e.duracaoMin || e.minutos || 0,
                    minutos: e.duracaoMin || e.minutos || 0,
                    duracaoSeg: e.duracaoSeg || 0,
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

    function recarregar() {
        return reqAPI('GET').then(function (r) { aplicarDados(r); return r; });
    }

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
        return h + 'h' + (m ? String(m).padStart(2, '0') : '');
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

    // Data do episódio mais recente da série (é o que ordena "vi por último").
    function dataUltimoEp(item) {
        var ult = ultimoEpisodio(item);
        return ult && ult.data ? String(ult.data) : '';
    }

    function proximoEpisodio(item) {
        var eps = item.episodios || [];
        var total = item.epTotal == null ? null : parseInt(item.epTotal, 10);
        if (total > 0 && epsUnicos(item) >= total) return null;
        if (!eps.length) return { temporada: parseInt(item.temporada, 10) || 1, episodio: 1 };
        var maior = eps.slice().sort(function (a, b) {
            return (b.temporada - a.temporada) || (b.episodio - a.episodio);
        })[0];
        return { temporada: maior.temporada, episodio: maior.episodio + 1 };
    }

    function mesesComRegistro() {
        var set = {};
        itens.forEach(function (i) {
            (i.episodios || []).forEach(function (e) {
                var m = String(e.data || '').slice(0, 7);
                if (m) set[m] = true;
            });
        });
        return Object.keys(set).sort().reverse();
    }

    var itens = [];
    var filtros = { busca: '', tipo: '', status: '', mes: '', ordem: 'recentes' };
    var filtrosAgora = { busca: '', tipo: '', status: '', plataforma: '', mes: mesAtual(), ordem: 'recentes' };
    var episodiosAbertos = null;

    var elCardsAgora = document.getElementById('cardsAgora');
    var elTabela = document.getElementById('tabelaEps');
    var elBuscaAgora = document.getElementById('buscaAgora');
    var elFiltroAgoraTipo = document.getElementById('filtroAgoraTipo');
    var elFiltroAgoraPlataforma = document.getElementById('filtroAgoraPlataforma');
    var elFiltroAgoraOrdem = document.getElementById('filtroAgoraOrdem');
    var elFiltroAgoraMes = document.getElementById('filtroAgoraMes');

    function acharItem(id) {
        for (var i = 0; i < itens.length; i++) if (itens[i].id === id) return itens[i];
        return null;
    }

    // ---- tela 1: assistindo agora ----
    function obrasDoMes() {
        var mes = filtrosAgora.mes;   // '' = qualquer mês
        return itens.filter(function (item) {
            if (mes) {
                // mês escolhido: só obras com ALGUM episódio assistido nesse mês
                var temNoMes = (item.episodios || []).some(function (e) { return String(e.data || '').slice(0, 7) === mes; });
                if (!temNoMes) return false;
            } else if (item.status !== 'assistindo') {
                return false;
            }
            if (filtrosAgora.status && item.status !== filtrosAgora.status) return false;
            if (filtrosAgora.tipo && item.tipo !== filtrosAgora.tipo) return false;
            if (filtrosAgora.plataforma && normalizar(item.onde) !== normalizar(filtrosAgora.plataforma)) return false;
            if (filtrosAgora.busca) {
                var alvo = normalizar(item.titulo + ' ' + (item.onde || '') + ' ' + (item.comentario || '') + ' ' +
                    (item.episodios || []).map(function (e) { return e.nome; }).join(' '));
                if (alvo.indexOf(normalizar(filtrosAgora.busca)) === -1) return false;
            }
            return true;
        }).sort(function (a, b) {
            if (filtrosAgora.ordem === 'titulo') return String(a.titulo).localeCompare(String(b.titulo), 'pt-BR');
            if (filtrosAgora.ordem === 'progresso') return pctObra(b) - pctObra(a);
            if (filtrosAgora.ordem === 'episodios') return (b.episodios || []).length - (a.episodios || []).length;
            // "Vi por último" = data do último EPISÓDIO assistido (não a data de cadastro da série)
            var da = dataUltimoEp(a);
            var db = dataUltimoEp(b);
            if (da !== db) return db.localeCompare(da);
            // sem episódio nenhum: as que ainda não começaram vão para o fim
            return String(a.titulo).localeCompare(String(b.titulo), 'pt-BR');
        });
    }

    var CAB_EP = '<div class="linha-ep linha-ep-cab">' +
        '<span>Data</span><span>Ano</span><span>T/Ep</span><span>Título</span>' +
        '<span>Duração</span><span>Plataforma</span><span>Ações</span></div>';

    // agrupa as linhas por série: as séries pela data do episódio mais recente,
    // e dentro de cada série do mais recente para o mais antigo
    function agruparLinhasEp(lista) {
        var recenteDaSerie = {};
        lista.forEach(function (t) {
            var d = String(t.ep.data || '');
            if (!recenteDaSerie[t.obra.id] || d > recenteDaSerie[t.obra.id]) recenteDaSerie[t.obra.id] = d;
        });
        var ordenada = lista.slice().sort(function (a, b) {
            if (a.obra.id !== b.obra.id) {
                var ra = recenteDaSerie[a.obra.id] || '', rb = recenteDaSerie[b.obra.id] || '';
                if (ra !== rb) return rb.localeCompare(ra);
                return String(a.obra.titulo).localeCompare(String(b.obra.titulo), 'pt-BR');
            }
            var d = String(b.ep.data || '').localeCompare(String(a.ep.data || ''));
            if (d) return d;
            return (b.ep.temporada - a.ep.temporada) || (b.ep.episodio - a.ep.episodio);
        });
        // quantos episódios cada série tem nesta lista
        var qtdPorSerie = {}, totalPorSerie = {};
        ordenada.forEach(function (t) {
            qtdPorSerie[t.obra.id] = (qtdPorSerie[t.obra.id] || 0) + 1;
            totalPorSerie[t.obra.id] = t.obra;
        });

        var html = '', anterior = null;
        ordenada.forEach(function (t) {
            if (anterior !== t.obra.id) {
                var o = totalPorSerie[t.obra.id];
                var meta = o && o.epTotal != null && parseInt(o.epTotal, 10) > 0 ? ' / ' + parseInt(o.epTotal, 10) : '';
                html += '<div class="sep-serie"><span>' + escaparHTML(t.obra.titulo) + '</span>' +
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
        var ano = t.obra && t.obra.ano ? t.obra.ano : '';
        var acoes = '<span class="ep-acoes">' +
            '<button type="button" class="btn-icone-acao" data-acao="editarEp" data-ep="' + escaparHTML(e.id) + '" title="Editar episódio">' +
                '<i class="fa-solid fa-pen"></i></button>' +
            '<button type="button" class="btn-icone-acao btn-icone-perigo" data-acao="excluirEp" data-ep="' + escaparHTML(e.id) + '" title="Excluir registro">' +
                '<i class="fa-solid fa-trash"></i></button>' +
        '</span>';

        // histórico: Data > Série > Ano > T/Ep > Título > Duração > Plataforma > Ações
        if (comObra) {
            return '<div class="linha-ep">' +
                '<span class="ep-data mono">' + escaparHTML(dataBR(e.data)) + '</span>' +
                '<span class="ep-ano mono">' + escaparHTML(ano || '—') + '</span>' +
                '<span class="mono ep-cod">T' + escaparHTML(e.temporada) + 'E' + escaparHTML(e.episodio) + '</span>' +
                '<span class="ep-nome">' + (e.nome ? escaparHTML(e.nome) : '<span class="fraco">sem título</span>') + '</span>' +
                '<span class="ep-min mono">' + escaparHTML(duracaoSegEp(e, t.obra) ? segParaHMS(duracaoSegEp(e, t.obra)) : '—') + '</span>' +
                '<span class="ep-plat">' + escaparHTML(e.plataforma || '—') + '</span>' +
                acoes +
            '</div>';
        }

        // modal de episódios de uma obra: T/E > Título > Data > Duração > Plataforma > Ações
        return '<div class="linha-ep">' +
            '<span class="mono ep-cod">T' + escaparHTML(e.temporada) + 'E' + escaparHTML(e.episodio) + '</span>' +
            '<span class="ep-nome">' + (e.nome ? escaparHTML(e.nome) : '<span class="fraco">sem título</span>') + '</span>' +
            '<span class="ep-data mono">' + escaparHTML(dataBR(e.data)) + '</span>' +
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
                        '<button type="button" class="btn-icon btn-mini" data-acao="editar" data-id="' + escaparHTML(item.id) + '" title="Editar série"><i class="fa-solid fa-pen"></i></button>' +
                        '<button type="button" class="btn-perigo btn-mini" data-acao="remover" data-id="' + escaparHTML(item.id) + '" title="Excluir série"><i class="fa-solid fa-trash"></i></button>' +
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
                        '<i class="fa-solid fa-list-ol"></i> episódios (' + vistos + ')' +
                    '</button>' +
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

        var vazio = document.getElementById('vazioAgora');
        vazio.hidden = lista.length > 0;
        vazio.innerHTML = 'Nada encontrado com esses filtros. Clique em <b>limpar</b> para ver tudo.';

        // plataformas disponíveis no seletor (mantendo a escolhida)
        if (elFiltroAgoraPlataforma) {
            var plataformas = {};
            itens.forEach(function (i) { if (i.onde) plataformas[i.onde] = true; });
            var escolhida = filtrosAgora.plataforma;
            elFiltroAgoraPlataforma.innerHTML = '<option value="">Todas as plataformas</option>' +
                Object.keys(plataformas).sort(function (a, b) { return a.localeCompare(b, 'pt-BR'); })
                    .map(function (p) {
                        return '<option value="' + escaparHTML(p) + '"' + (p === escolhida ? ' selected' : '') + '>' + escaparHTML(p) + '</option>';
                    }).join('');
        }

        // seletor de meses (default = mês atual)
        if (elFiltroAgoraMes) {
            var meses = mesesComRegistro();
            var atual = filtrosAgora.mes;
            if (atual && meses.indexOf(atual) === -1) meses.unshift(atual);
            elFiltroAgoraMes.innerHTML = '<option value="">Qualquer mês</option>' +
                meses.map(function (m) {
                    return '<option value="' + m + '"' + (m === atual ? ' selected' : '') + '>' + escaparHTML(nomeMes(m)) + '</option>';
                }).join('');
        }

        var mes = filtrosAgora.mes;
        var epsMes = 0, minMes = 0;
        itens.forEach(function (i) {
            (i.episodios || []).forEach(function (e) {
                if (mes && String(e.data || '').slice(0, 7) !== mes) return;
                epsMes++;
                minMes += Math.round(duracaoSegEp(e, i) / 60);
            });
        });
        document.getElementById('agoraSub').textContent =
            (mes ? nomeMes(mes) : 'todos os meses') + ' · ' + epsMes +
            (epsMes === 1 ? ' episódio' : ' episódios') + ' · ' + fmtHoras(minMes);
    }

    // ---- aba 2: histórico ----
    function desenharHistorico() {
        // a tabela mostra TODOS os episódios, agrupados por série
        var eps = [];
        itens.forEach(function (i) {
            (i.episodios || []).forEach(function (e) { eps.push({ obra: i, ep: e }); });
        });

        var contador = document.getElementById('contadorEps');
        if (contador) {
            contador.textContent = eps.length + (eps.length === 1 ? ' episódio' : ' episódios') +
                ' · ' + itens.length + (itens.length === 1 ? ' série' : ' séries');
        }

        elTabela.innerHTML = eps.length
            ? CAB_EP + agruparLinhasEp(eps)
            : '<p class="vazio-mini">Nenhum episódio anotado ainda.</p>';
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
        ano: document.getElementById('obraAno'),
        duracao: document.getElementById('obraDuracao'),
        temporadas: document.getElementById('obraTemporadas'),
        epPorTemporada: document.getElementById('obraEpPorTemporada'),
        epTotal: document.getElementById('obraEpTotal'),
        status: document.getElementById('obraStatus'),
        nota: document.getElementById('obraNota'),
        comentario: document.getElementById('obraComentario')
    };

    function abrirModalObra(item) {
        obra.id.value = '';
        obra.titulo.value = '';
        obra.tipo.value = 'serie';
        obra.plataforma.value = '';
        obra.ano.value = '';
        obra.duracao.value = '';
        obra.temporadas.value = '';
        obra.epPorTemporada.value = '';
        obra.epTotal.value = '';
        obra.status.value = 'assistindo';
        obra.nota.value = '';
        obra.comentario.value = '';
        if (elErroObra) elErroObra.hidden = true;
        document.getElementById('modalObraTitulo').textContent = 'Nova série';

        if (item) {
            document.getElementById('modalObraTitulo').textContent = 'Editar obra';
            obra.id.value = item.id;
            obra.titulo.value = item.titulo || '';
            obra.tipo.value = item.tipo || 'serie';
            obra.plataforma.value = item.onde || '';
            obra.ano.value = item.ano || '';
            obra.duracao.value = item.epDuracaoMin || '';
            obra.temporadas.value = item.temporadas == null ? '' : item.temporadas;
            obra.epPorTemporada.value = item.epPorTemporada == null ? '' : item.epPorTemporada;
            obra.epTotal.value = item.epTotal == null ? '' : item.epTotal;
            obra.status.value = item.status || 'assistindo';
            obra.nota.value = (item.nota === null || item.nota === undefined) ? '' : String(item.nota);
            obra.comentario.value = item.comentario || '';
        }
        elModalObra.hidden = false;
        setTimeout(function () { obra.titulo.focus(); }, 30);
    }

    function fecharModalObra() { elModalObra.hidden = true; }

    // meta = temporadas × episódios por temporada
    function recalcularMeta() {
        var t = parseInt(obra.temporadas.value, 10) || 0;
        var e = parseInt(obra.epPorTemporada.value, 10) || 0;
        var dica = document.getElementById('dicaMeta');
        if (t > 0 && e > 0) {
            obra.epTotal.value = t * e;
            if (dica) dica.textContent = t + ' temporada(s) × ' + e + ' episódio(s) = meta de ' + (t * e) + ' episódios.';
        } else if (dica) {
            dica.textContent = 'Preencha temporadas e episódios por temporada para a meta ser calculada.';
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
                ano: obra.ano.value === '' ? '' : parseInt(obra.ano.value, 10),
                epDuracaoMin: obra.duracao.value === '' ? 0 : parseInt(obra.duracao.value, 10),
                epTotal: obra.epTotal.value === '' ? null : parseInt(obra.epTotal.value, 10),
                temporadas: obra.temporadas.value === '' ? null : parseInt(obra.temporadas.value, 10),
                epPorTemporada: obra.epPorTemporada.value === '' ? null : parseInt(obra.epPorTemporada.value, 10),
                status: obra.status.value,
                nota: obra.nota.value === '' ? null : parseInt(obra.nota.value, 10),
                comentario: obra.comentario.value.trim()
            }
        };
        var criada = false;
        reqAPI('POST', corpo).then(function (r) {
            criada = !idExistente && r && r.obra && r.obra.id;
            return recarregar().then(function () { return r; });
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
            anotar.nome.value = epEmEdicao.nome || '';
            anotar.duracao.value = duracaoSegEp(epEmEdicao, acharItem(epEmEdicao.obraId))
                ? segParaHMS(duracaoSegEp(epEmEdicao, acharItem(epEmEdicao.obraId))) : '';
            anotar.data.value = epEmEdicao.data || hojeISO();
            anotar.plataforma.value = epEmEdicao.plataforma || '';
            // a série de um registro já salvo não muda: o progresso depende dela
            anotar.obra.disabled = true;
            anotar.obra.title = 'A série não pode ser trocada em um episódio já salvo.';
            if (botaoSalvar) botaoSalvar.innerHTML = '<i class="fa-solid fa-check"></i> Salvar alterações';
            } else {
            if (tituloModal) tituloModal.innerHTML = '<i class="fa-solid fa-circle-plus"></i> Anotar episódio';
            anotar.obra.disabled = false;
            anotar.obra.title = '';
            if (botaoSalvar) botaoSalvar.innerHTML = '<i class="fa-solid fa-check"></i> Salvar episódio';
                preencherAnotarPelaObra();
        }

        elModalAnotar.hidden = false;
        elModalAnotar.style.zIndex = '1300';
        setTimeout(function () { anotar.ep.focus(); anotar.ep.select(); }, 30);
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
        if (anotar.obra) anotar.obra.disabled = false;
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
                nome: anotar.nome.value.trim(),
                segundos: duracaoSeg,
                data: data,
                plataforma: anotar.plataforma.value.trim()
            };
            var btnEd = document.getElementById('btnSalvarAnotar');
            ocupadoBotao(btnEd, true);
            reqAPI('POST', corpoEdit)
                .then(function () { return recarregar(); })
                .then(function () {
                    fecharAnotar();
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
            nome: anotar.nome.value.trim(),
            minutos: Math.round(duracaoSeg / 60),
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

        enviar(false).then(function () {
            return recarregar();
        }).then(function () {
            fecharAnotar();
            avisar('T' + temporada + 'E' + episodio + ' anotado em "' + item.titulo + '".');
        }).catch(function (e) {
            if (e && e.jaMarcado) {
                var resp = window.confirm('T' + temporada + 'E' + episodio + ' já foi anotado hoje.\n\nAnotar de novo como um novo episódio assistido?');
                if (!resp) { ocupadoBotao(botao, false); return; }
                return enviar(true).then(function () { return recarregar(); }).then(function () {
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

    function fecharModalEps() { elModalEps.hidden = true; episodiosAbertos = null; }

    function abrirEps(id) {
        episodiosAbertos = id;
        desenharEps();
        elModalEps.hidden = false;
    }

    function desenharEps() {
        var item = acharItem(episodiosAbertos);
        if (!item) { fecharModalEps(); return; }

        var eps = (item.episodios || []).slice().sort(function (a, b) {
            return (b.temporada - a.temporada) || (b.episodio - a.episodio);
        });

        document.getElementById('epsTitulo').textContent = item.titulo;
        document.getElementById('epsSub').textContent =
            eps.length + (item.epTotal ? ' de ' + item.epTotal : '') + ' episódios · ' + fmtHoras(minutosObra(item)) + ' assistidas';

        var acoesHTML = '<div class="acoes-modal-linha">' +
            '<button type="button" class="btn btn-check" data-acao="anotar" data-id="' + escaparHTML(item.id) + '">' +
                '<i class="fa-solid fa-circle-plus"></i> Anotar episódio' +
            '</button>' +
        '</div>';

        var listaHTML = eps.length
            ? '<div class="linha-ep linha-ep-cab"><span>T/E</span><span>Título</span><span>Data</span><span>Duração</span><span>Plataforma</span><span>Ações</span></div>' +
              eps.map(function (e) { return linhaEpHTML({ obra: item, ep: e }, false); }).join('')
            : '<p class="vazio-mini">Nenhum episódio anotado ainda.</p>';

        document.getElementById('epsConteudo').innerHTML = acoesHTML + listaHTML;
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

    function desmarcarEp(epId) {
        reqAPI('POST', { acao: 'desmarcarEp', id: epId })
            .then(function () { return recarregar(); })
            .then(function () {
                if (!elModalEps.hidden) desenharEps();
                avisar('Registro excluído.');
            })
            .catch(function (e) { alert('Não foi possível desmarcar: ' + e.message); });
    }

    function removerItem(id) {
        var item = acharItem(id);
        if (!item) return;
        if (!window.confirm('Remover "' + item.titulo + '" e todo o histórico de episódios dela?')) return;
        reqAPI('POST', { acao: 'removerObra', id: id })
            .then(function () { return recarregar(); })
            .then(function () { avisar('"' + item.titulo + '" removida.'); })
            .catch(function (e) { alert('Não foi possível remover: ' + e.message); });
    }

    // ---- toast ----
    var elToast = document.getElementById('toast');
    var elToastTexto = document.getElementById('toastTexto');
    var elToastDesfazer = document.getElementById('toastDesfazer');
    var tempoToast = null;

    function fecharToast() {
        if (elToast) elToast.hidden = true;
        if (tempoToast) { clearTimeout(tempoToast); tempoToast = null; }
    }

    // ---- versão do app (atualizada a cada release) ----
    var VERSAO = '7.0.0';
    var VERSAO_DATA = '2026-12-09T00:22:41-03:00';

    function mostrarVersao() {
        var el = document.getElementById('versaoApp');
        if (!el) return;
        el.textContent = 'v' + VERSAO;
        var d = new Date(VERSAO_DATA);
        var data = ('0' + d.getDate()).slice(-2) + '/' + ('0' + (d.getMonth() + 1)).slice(-2) + '/' + d.getFullYear();
        var hora = ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
        el.title = 'Última atualização ' + data + ' ' + hora;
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
        if (elToastDesfazer) elToastDesfazer.hidden = true;
        elToast.hidden = false;
        if (tempoToast) clearTimeout(tempoToast);
        tempoToast = setTimeout(fecharToast, 4000);
    }

    // ---- eventos ----
    document.getElementById('btnNovaSerie').addEventListener('click', function () { abrirModalObra(null); });
    var btnCarrosselEsq = document.getElementById('btnCarrosselEsq');
    var btnCarrosselDir = document.getElementById('btnCarrosselDir');
    if (btnCarrosselEsq) btnCarrosselEsq.addEventListener('click', function () { moverCarrossel(-1, obrasDoMes().length); });
    if (btnCarrosselDir) btnCarrosselDir.addEventListener('click', function () { moverCarrossel(1, obrasDoMes().length); });
    window.addEventListener('resize', function () { desenharAgora(); });


    anotar.obra.addEventListener('change', preencherAnotarPelaObra);

    // meta = temporadas × episódios por temporada
    if (obra.temporadas) obra.temporadas.addEventListener('input', recalcularMeta);
    if (obra.epPorTemporada) obra.epPorTemporada.addEventListener('input', recalcularMeta);

    var btnCancelarAnotar = document.getElementById('btnCancelarAnotar');
    if (btnCancelarAnotar) btnCancelarAnotar.addEventListener('click', fecharAnotar);

    mostrarVersao();
    document.getElementById('btnFecharObra').addEventListener('click', fecharModalObra);
    document.getElementById('btnCancelarObra').addEventListener('click', fecharModalObra);
    document.getElementById('btnFecharAnotar').addEventListener('click', fecharAnotar);
    document.getElementById('btnFecharEps').addEventListener('click', fecharModalEps);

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

    // ---- ícone de colar em CADA campo do modal anotar ----
    function colarEmCampo(campoId) {
        var campo = document.getElementById(campoId);
        if (!campo) return;
        function aplicar(texto) {
            var limpo = String(texto == null ? '' : texto).trim();
            if (!limpo) return;
            if (campo.type === 'number') {
                var m = limpo.match(/\d+/);
                campo.value = m ? m[0] : campo.value;
            } else if (campo.type === 'date') {
                var so = limpo.match(/^(\d{4})-(\d{2})-(\d{2})$/);
                var br = limpo.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/);
                if (so) campo.value = limpo;
                else if (br) campo.value = br[3] + '-' + ('0' + br[2]).slice(-2) + '-' + ('0' + br[1]).slice(-2);
            } else if (campo.id === 'anotarDuracao') {
                campo.value = segParaHMS(lerDuracao(limpo));
            } else {
                campo.value = limpo.split(/\r?\n/)[0].slice(0, parseInt(campo.getAttribute('maxlength'), 10) || 200);
            }
            campo.dispatchEvent(new Event('input', { bubbles: true }));
        }
        if (navigator.clipboard && navigator.clipboard.readText) {
            navigator.clipboard.readText().then(aplicar).catch(function () {
                avisarNoModal('O navegador não deixou ler a área de transferência. Use Ctrl+V no campo.', 'erro');
                campo.focus();
            });
        } else {
            campo.focus();
            avisarNoModal('Use Ctrl+V para colar neste campo.', 'aviso');
        }
    }

    document.querySelectorAll('.btn-colar-campo').forEach(function (b) {
        b.addEventListener('click', function () { colarEmCampo(b.getAttribute('data-campo')); });
    });
    if (btnAplicarColarTudo) {
        btnAplicarColarTudo.addEventListener('click', preencherColarTudo);
    }
    if (colarTudoTexto) {
        colarTudoTexto.addEventListener('keydown', function (e) {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); preencherColarTudo(); }
        });
    }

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

    // ---- ícone de colar em CADA campo do modal anotar ----
    function colarEmCampo(campoId) {
        var campo = document.getElementById(campoId);
        if (!campo) return;
        function aplicar(texto) {
            var limpo = String(texto == null ? '' : texto).trim();
            if (!limpo) return;
            if (campo.type === 'number') {
                var m = limpo.match(/\d+/);
                campo.value = m ? m[0] : campo.value;
            } else if (campo.type === 'date') {
                var so = limpo.match(/^(\d{4})-(\d{2})-(\d{2})$/);
                var br = limpo.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/);
                if (so) campo.value = limpo;
                else if (br) campo.value = br[3] + '-' + ('0' + br[2]).slice(-2) + '-' + ('0' + br[1]).slice(-2);
            } else if (campo.id === 'anotarDuracao') {
                campo.value = segParaHMS(lerDuracao(limpo));
            } else {
                campo.value = limpo.split(/\r?\n/)[0].slice(0, parseInt(campo.getAttribute('maxlength'), 10) || 200);
            }
            campo.dispatchEvent(new Event('input', { bubbles: true }));
        }
        if (navigator.clipboard && navigator.clipboard.readText) {
            navigator.clipboard.readText().then(aplicar).catch(function () {
                avisarNoModal('O navegador não deixou ler a área de transferência. Use Ctrl+V no campo.', 'erro');
                campo.focus();
            });
        } else {
            campo.focus();
            avisarNoModal('Use Ctrl+V para colar neste campo.', 'aviso');
        }
    }

    document.querySelectorAll('.btn-colar-campo').forEach(function (b) {
        b.addEventListener('click', function () { colarEmCampo(b.getAttribute('data-campo')); });
    });
    if (btnAplicarColarTudo) {
        btnAplicarColarTudo.addEventListener('click', preencherColarTudo);
    }
    if (colarTudoTexto) {
        colarTudoTexto.addEventListener('keydown', function (e) {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); preencherColarTudo(); }
        });
    }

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

    // ---- ícone de colar em CADA campo do modal anotar ----
    function colarEmCampo(campoId) {
        var campo = document.getElementById(campoId);
        if (!campo) return;
        function aplicar(texto) {
            var limpo = String(texto == null ? '' : texto).trim();
            if (!limpo) return;
            if (campo.type === 'number') {
                var m = limpo.match(/\d+/);
                campo.value = m ? m[0] : campo.value;
            } else if (campo.type === 'date') {
                var so = limpo.match(/^(\d{4})-(\d{2})-(\d{2})$/);
                var br = limpo.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/);
                if (so) campo.value = limpo;
                else if (br) campo.value = br[3] + '-' + ('0' + br[2]).slice(-2) + '-' + ('0' + br[1]).slice(-2);
            } else if (campo.id === 'anotarDuracao') {
                campo.value = segParaHMS(lerDuracao(limpo));
            } else {
                campo.value = limpo.split(/\r?\n/)[0].slice(0, parseInt(campo.getAttribute('maxlength'), 10) || 200);
            }
            campo.dispatchEvent(new Event('input', { bubbles: true }));
        }
        if (navigator.clipboard && navigator.clipboard.readText) {
            navigator.clipboard.readText().then(aplicar).catch(function () {
                avisarNoModal('O navegador não deixou ler a área de transferência. Use Ctrl+V no campo.', 'erro');
                campo.focus();
            });
        } else {
            campo.focus();
            avisarNoModal('Use Ctrl+V para colar neste campo.', 'aviso');
        }
    }

    document.querySelectorAll('.btn-colar-campo').forEach(function (b) {
        b.addEventListener('click', function () { colarEmCampo(b.getAttribute('data-campo')); });
    });
    if (btnAplicarColarTudo) {
        btnAplicarColarTudo.addEventListener('click', preencherColarTudo);
    }
    if (colarTudoTexto) {
        colarTudoTexto.addEventListener('keydown', function (e) {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); preencherColarTudo(); }
        });
    }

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

    // ---- ícone de colar em CADA campo do modal anotar ----
    function colarEmCampo(campoId) {
        var campo = document.getElementById(campoId);
        if (!campo) return;
        function aplicar(texto) {
            var limpo = String(texto == null ? '' : texto).trim();
            if (!limpo) return;
            if (campo.type === 'number') {
                var m = limpo.match(/\d+/);
                campo.value = m ? m[0] : campo.value;
            } else if (campo.type === 'date') {
                var so = limpo.match(/^(\d{4})-(\d{2})-(\d{2})$/);
                var br = limpo.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/);
                if (so) campo.value = limpo;
                else if (br) campo.value = br[3] + '-' + ('0' + br[2]).slice(-2) + '-' + ('0' + br[1]).slice(-2);
            } else if (campo.id === 'anotarDuracao') {
                campo.value = segParaHMS(lerDuracao(limpo));
            } else {
                campo.value = limpo.split(/\r?\n/)[0].slice(0, parseInt(campo.getAttribute('maxlength'), 10) || 200);
            }
            campo.dispatchEvent(new Event('input', { bubbles: true }));
        }
        if (navigator.clipboard && navigator.clipboard.readText) {
            navigator.clipboard.readText().then(aplicar).catch(function () {
                avisarNoModal('O navegador não deixou ler a área de transferência. Use Ctrl+V no campo.', 'erro');
                campo.focus();
            });
        } else {
            campo.focus();
            avisarNoModal('Use Ctrl+V para colar neste campo.', 'aviso');
        }
    }

    document.querySelectorAll('.btn-colar-campo').forEach(function (b) {
        b.addEventListener('click', function () { colarEmCampo(b.getAttribute('data-campo')); });
    });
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
    [elModalObra, elModalAnotar, elModalEps].forEach(function (m) {
        m.addEventListener('mousedown', function (e) { if (e.target === m) e.preventDefault(); });
    });

    document.addEventListener('keydown', function (e) {
        if (e.key !== 'Escape') return;
        if (!elModalAnotar.hidden) fecharAnotar();
        else if (!elModalEps.hidden) fecharModalEps();
        else if (!elModalObra.hidden) fecharModalObra();
    });

    function tratarCliqueAcao(e) {
        var botao = e.target.closest('[data-acao]');
        if (!botao) return;
        var acao = botao.getAttribute('data-acao');
        var id = botao.getAttribute('data-id');
        if (acao === 'editar') abrirModalObra(acharItem(id));
        else if (acao === 'remover') removerItem(id);
        else if (acao === 'abrirEps') abrirEps(id);
        else if (acao === 'anotar') { fecharModalEps(); abrirAnotar(id); }
        else if (acao === 'editarEp') editarEp(botao.getAttribute('data-ep'));
        else if (acao === 'excluirEp') excluirEp(botao.getAttribute('data-ep'));
        else if (acao === 'desmarcarEp') desmarcarEp(botao.getAttribute('data-ep'));
    }

    elCardsAgora.addEventListener('click', tratarCliqueAcao);
    elTabela.addEventListener('click', tratarCliqueAcao);
    elModalEps.addEventListener('click', tratarCliqueAcao);

    if (elBuscaAgora) elBuscaAgora.addEventListener('input', function () { filtrosAgora.busca = elBuscaAgora.value; desenharAgora(); });
    var elFiltroAgoraStatus = document.getElementById('filtroAgoraStatus');
    if (elFiltroAgoraStatus) elFiltroAgoraStatus.addEventListener('change', function () { filtrosAgora.status = elFiltroAgoraStatus.value; desenharAgora(); });
    if (elFiltroAgoraTipo) elFiltroAgoraTipo.addEventListener('change', function () { filtrosAgora.tipo = elFiltroAgoraTipo.value; desenharAgora(); });
    if (elFiltroAgoraPlataforma) elFiltroAgoraPlataforma.addEventListener('change', function () { filtrosAgora.plataforma = elFiltroAgoraPlataforma.value; desenharAgora(); });
    if (elFiltroAgoraOrdem) elFiltroAgoraOrdem.addEventListener('change', function () { filtrosAgora.ordem = elFiltroAgoraOrdem.value; desenharAgora(); });
    if (elFiltroAgoraMes) elFiltroAgoraMes.addEventListener('change', function () { filtrosAgora.mes = elFiltroAgoraMes.value; desenharAgora(); });
    var btnLimparAgora = document.getElementById('btnLimparAgora');
    if (btnLimparAgora) btnLimparAgora.addEventListener('click', function () {
        filtrosAgora = { busca: '', tipo: '', status: '', plataforma: '', mes: mesAtual(), ordem: 'recentes' };
        if (elBuscaAgora) elBuscaAgora.value = '';
        if (elFiltroAgoraMes) elFiltroAgoraMes.value = mesAtual();
        if (elFiltroAgoraStatus) elFiltroAgoraStatus.value = '';
        if (elFiltroAgoraTipo) elFiltroAgoraTipo.value = '';
        if (elFiltroAgoraPlataforma) elFiltroAgoraPlataforma.value = '';
        if (elFiltroAgoraOrdem) elFiltroAgoraOrdem.value = 'recentes';
        desenharAgora();
    });


    window.confirmarChaveAcesso = confirmarChaveAcesso;

    itens = lerCache();
    render();
    abrirModalChave();
    if (obterChaveAPI()) carregar();
})();
