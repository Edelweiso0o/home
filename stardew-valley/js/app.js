/* =========================================================
   Stardew Valley · Presentes
   Base do jogo vem de js/dados.js (window.SDV).
   Estado fica na planilha; o navegador só guarda a chave da API
   enquanto a aba estiver aberta.
   ========================================================= */

const API_URL = '/api/stardew';
const CHAVE_SESSAO = 'sdv_chave';
const ORDEM_CATEGORIAS = ['Ama', 'Gosta', 'Neutro', 'Desgosta', 'Odeia'];

const D = window.SDV || { npcs: [], itens: {}, universais: {}, categorias: ORDEM_CATEGORIAS };
const ITENS = D.itens || {};
const NPCS = (D.npcs || []).slice().sort((a, b) => a.n.localeCompare(b.n, 'pt-BR'));
const NOMES_NPC = new Set(NPCS.map(n => n.n));
const ITENS_ORDENADOS = Object.keys(ITENS)
  .map(id => ({ id, ...ITENS[id] }))
  .sort((a, b) => a.n.localeCompare(b.n, 'pt-BR'));

const estado = {
  presentes: [],
  hoje: '',
  estacao: '',
  itemSelecionado: null,   // id
  npcsMarcados: new Set(),
  soAmam: false,
  carregando: false,
};

/* ------------------------------------------------------------ util */

const $ = sel => document.querySelector(sel);
const $$ = sel => Array.from(document.querySelectorAll(sel));

function normalizar(txt) {
  return String(txt || '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().trim();
}

function nomeItem(id) {
  const it = ITENS[String(id)];
  return it ? it.n : `Item ${id}`;
}

function categoriaEfetiva(npcNome, id) {
  const npc = NPCS.find(n => n.n === npcNome);
  const iid = String(id);
  if (!npc) return 'Neutro';
  for (const cat of ORDEM_CATEGORIAS) {
    if ((npc.g[cat] || []).map(String).includes(iid)) return cat;
  }
  for (const cat of ORDEM_CATEGORIAS) {
    if ((D.universais[cat] || []).map(String).includes(iid)) return cat;
  }
  return 'Neutro';
}

function classeCategoria(cat) {
  const mapa = { Ama: 'cat-ama', Gosta: 'cat-gosta', Neutro: 'cat-neutro', Desgosta: 'cat-desgosta', Odeia: 'cat-odeia' };
  return mapa[cat] || 'cat-neutro';
}

function chavePresente(npc, item) {
  return `${normalizar(npc)}|${normalizar(item)}`;
}

// Set com o que ja foi dado a cada NPC
function mapaDados() {
  const m = new Map();  // npcNorm -> Set(itemNorm)
  estado.presentes.forEach(p => {
    const k = normalizar(p.npc);
    if (!m.has(k)) m.set(k, new Set());
    m.get(k).add(normalizar(p.item));
  });
  return m;
}

let _dadosCache = null;
let _dadosSujo = true;
function dados() {
  if (_dadosSujo || !_dadosCache) { _dadosCache = mapaDados(); _dadosSujo = false; }
  return _dadosCache;
}
function invalidarDados() { _dadosSujo = true; }

function toast(msg, erro) {
  const el = $('#toast');
  el.textContent = msg;
  el.className = 'toast visivel' + (erro ? ' erro' : '');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => { el.className = 'toast'; }, 2600);
}

function status(msg, tipo) {
  const el = $('#statusSalvo');
  el.textContent = msg || '';
  el.className = 'status-salvo' + (tipo ? ' ' + tipo : '');
}

/* ------------------------------------------------------------ API */

let chaveEmMemoria = '';

function abrirModalChave(msg) {
  $('#modalChave').classList.remove('escondido');
  $('#inputChave').value = '';
  if (msg) toast(msg, true);
  setTimeout(() => $('#inputChave').focus(), 50);
}

function fecharModalChave() { $('#modalChave').classList.add('escondido'); }

async function chamarAPI(opcoes = {}) {
  const headers = { 'X-Api-Key': chaveEmMemoria };
  if (opcoes.body !== undefined) headers['Content-Type'] = 'application/json';

  const resp = await fetch(API_URL, {
    ...opcoes,
    headers: { ...headers, ...(opcoes.headers || {}) },
  });

  if (resp.status === 401) {
    abrirModalChave('Chave inválida ou sessão expirada.');
    throw new Error('NAO_AUTORIZADO');
  }
  return resp;
}

async function carregar() {
  if (estado.carregando) return;
  estado.carregando = true;
  status('carregando…');
  try {
    const resp = await chamarAPI({ method: 'GET' });
    const dados = await resp.json();
    if (!resp.ok) throw new Error(dados.message || 'Erro ao carregar');

    estado.presentes = dados.presentes || [];
    estado.hoje = dados.hoje || '';
    estado.estacao = dados.estacao || '';
    invalidarDados();

    status(`atualizado ${new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`, 'ok');
    $('#subtitulo').textContent = `Stardew Valley · ${estado.hoje} · ${estado.estacao}`;

    desenharTudo();
  } catch (e) {
    if (e.message !== 'NAO_AUTORIZADO') {
      status('sem conexão com a planilha', 'erro');
      toast('Não consegui falar com a planilha: ' + e.message, true);
    }
  } finally {
    estado.carregando = false;
  }
}

/* ------------------------------------------------------------ aba Lançar */

function desenharItens(filtro) {
  const termo = normalizar(filtro);
  const alvo = $('#listaItens');
  const lista = ITENS_ORDENADOS.filter(it => !termo || normalizar(it.n).includes(termo));
  $('#contagemItens').textContent = `${lista.length} item${lista.length === 1 ? '' : 's'}`;

  const mostrados = lista.slice(0, 400);
  if (!mostrados.length) {
    alvo.innerHTML = '<p class="vazio">Nenhum item com esse nome.</p>';
    return;
  }

  alvo.innerHTML = mostrados.map(it => {
    const ativo = String(estado.itemSelecionado) === String(it.id) ? ' ativo' : '';
    return `<button class="item-chip${ativo}" data-item="${it.id}" title="Valor base: ${it.p || 0}g">${it.n}</button>`;
  }).join('');
}

function infoDoItemSelecionado() {
  const id = estado.itemSelecionado;
  const box = $('#infoItem');
  if (!id) {
    box.textContent = 'Escolha um item acima para ver a categoria de cada morador.';
    return;
  }
  const contagem = {};
  NPCS.forEach(n => {
    const c = categoriaEfetiva(n.n, id);
    contagem[c] = (contagem[c] || 0) + 1;
  });
  const partes = ORDEM_CATEGORIAS
    .filter(c => contagem[c])
    .map(c => `<span class="${classeCategoria(c)}"><strong>${contagem[c]}</strong> ${c.toLowerCase()}</span>`);
  box.innerHTML = `<strong>${nomeItem(id)}</strong> · ${partes.join(' · ')}`;
}

function desenharNpcs() {
  const alvo = $('#listaNpcs');
  const id = estado.itemSelecionado;
  const dadosPorNpc = dados();

  if (!id) {
    alvo.innerHTML = '<p class="vazio">Selecione um item para escolher os moradores.</p>';
    return;
  }

  const itens = NPCS.map(n => ({ npc: n, cat: categoriaEfetiva(n.n, id) }))
    .filter(({ npc, cat }) => {
      if (estado.soAmam && cat !== 'Ama') return false;
      return true;
    })
    .sort((a, b) => {
      const ia = ORDEM_CATEGORIAS.indexOf(a.cat);
      const ib = ORDEM_CATEGORIAS.indexOf(b.cat);
      if (ia !== ib) return ia - ib;
      return a.npc.n.localeCompare(b.npc.n, 'pt-BR');
    });

  if (!itens.length) {
    alvo.innerHTML = '<p class="vazio">Nenhum morador nessa condição.</p>';
    return;
  }

  alvo.innerHTML = itens.map(({ npc, cat }) => {
    const marcado = estado.npcsMarcados.has(npc.n) ? ' marcado' : '';
    const ja = (dadosPorNpc.get(normalizar(npc.n)) || new Set()).has(normalizar(nomeItem(id)));
    const titulo = npc.aniv ? `Aniversário: ${npc.aniv}` : '';
    return `<button class="npc-chip${marcado}${ja ? ' ja' : ''}" data-npc="${npc.n}" title="${titulo}">
      <span>${npc.n}</span>
      <span class="tag ${classeCategoria(cat)}">${cat}</span>
    </button>`;
  }).join('');
}

function atualizarResumo() {
  const id = estado.itemSelecionado;
  const qtd = estado.npcsMarcados.size;
  const btn = $('#btnLancar');
  if (!id || !qtd) {
    $('#resumoSelecao').textContent = id
      ? `Nenhum morador marcado (${nomeItem(id)})`
      : 'Nenhum item selecionado';
    btn.disabled = true;
    return;
  }
  const nomes = Array.from(estado.npcsMarcados);
  const amostra = nomes.slice(0, 4).join(', ') + (nomes.length > 4 ? ` +${nomes.length - 4}` : '');
  $('#resumoSelecao').textContent = `${nomeItem(id)} → ${qtd} morador${qtd > 1 ? 'es' : ''} (${amostra})`;
  btn.disabled = false;
}

function selecionarItem(id) {
  if (String(estado.itemSelecionado) === String(id)) {
    estado.itemSelecionado = null;
  } else {
    estado.itemSelecionado = id;
    estado.npcsMarcados.clear();
  }
  desenharItens($('#buscaItem').value);
  infoDoItemSelecionado();
  desenharNpcs();
  atualizarResumo();
}

async function lancar() {
  const id = estado.itemSelecionado;
  if (!id || !estado.npcsMarcados.size) return;

  const item = nomeItem(id);
  const obs = $('#obs').value.trim();
  const lancamentos = Array.from(estado.npcsMarcados).map(npc => ({
    npc,
    item,
    categoria: categoriaEfetiva(npc, id),
    obs,
  }));

  const btn = $('#btnLancar');
  btn.disabled = true;
  btn.textContent = 'Salvando…';

  try {
    const resp = await chamarAPI({
      method: 'POST',
      body: JSON.stringify({ acao: 'lancar', lancamentos }),
    });
    const r = await resp.json();
    if (!resp.ok) throw new Error(r.message || 'Erro ao salvar');

    // Atualiza a tela sem recarregar tudo
    lancamentos.forEach(l => {
      const ja = estado.presentes.find(p => normalizar(p.npc) === normalizar(l.npc) && normalizar(p.item) === normalizar(l.item));
      if (ja) {
        ja.categoria = l.categoria;
        ja.obs = l.obs;
      } else {
        estado.presentes.push({
          data: estado.hoje, dia: '', estacao: estado.estacao,
          npc: l.npc, item: l.item, categoria: l.categoria, obs: l.obs,
        });
      }
    });
    invalidarDados();

    toast(`${r.inseridos || 0} novo(s), ${r.atualizados || 0} atualizado(s).`);
    estado.npcsMarcados.clear();
    $('#obs').value = '';
    desenharNpcs();
    atualizarResumo();
    desenharHistorico();
    status('salvo', 'ok');
  } catch (e) {
    if (e.message !== 'NAO_AUTORIZADO') toast('Erro ao salvar: ' + e.message, true);
  } finally {
    btn.textContent = 'Lançar presentes';
    atualizarResumo();
  }
}

/* ------------------------------------------------------------ aba Por NPC */

function desenharGradeNpcs() {
  const termo = normalizar($('#buscaNpc').value);
  const filtro = $('#filtroNpcCategoria').value;
  const dadosPorNpc = dados();
  const alvo = $('#gradeNpcs');

  const cards = NPCS
    .filter(n => !termo || normalizar(n.n).includes(termo))
    .map(n => {
      const dadosNpc = dadosPorNpc.get(normalizar(n.n)) || new Set();
      const lista = [];
      ORDEM_CATEGORIAS.forEach(cat => {
        (n.g[cat] || []).forEach(id => {
          lista.push({ id: String(id), nome: nomeItem(id), cat });
        });
      });
      lista.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
      const feitos = lista.filter(x => dadosNpc.has(normalizar(x.nome))).length;
      return { npc: n, lista, feitos, total: lista.length };
    })
    .filter(x => {
      if (filtro === 'pendente') return x.feitos < x.total;
      if (filtro === 'completo') return x.total > 0 && x.feitos >= x.total;
      return true;
    })
    .sort((a, b) => (b.feitos / (b.total || 1)) - (a.feitos / (a.total || 1)) || a.npc.n.localeCompare(b.npc.n, 'pt-BR'));

  if (!cards.length) {
    alvo.innerHTML = '<p class="vazio">Nenhum morador encontrado.</p>';
    return;
  }

  alvo.innerHTML = cards.map(({ npc, lista, feitos, total }) => {
    const pct = total ? Math.round((feitos / total) * 100) : 0;
    const selo = total && feitos >= total
      ? '<span class="selo">completo</span>'
      : `<span class="selo pendente">${feitos}/${total}</span>`;
    const linhas = lista.map(x => {
      const dado = (dadosPorNpc.get(normalizar(npc.n)) || new Set()).has(normalizar(x.nome));
      return `<li class="${dado ? 'dado' : ''}">
        <span>${x.nome}</span>
        <span class="${classeCategoria(x.cat)}" style="font-size:11.5px">${x.cat}</span>
      </li>`;
    }).join('');
    return `<article class="npc-card">
      <h3><span>${npc.n}</span>${selo}</h3>
      <p class="sub">${npc.aniv ? '🎂 ' + npc.aniv + ' · ' : ''}${pct}% dos favoritos</p>
      <ul>${linhas || '<li style="color:var(--texto-fraco)">Sem gostos individuais (usa os universais).</li>'}</ul>
    </article>`;
  }).join('');
}

/* ------------------------------------------------------------ aba Por item */

function itensDosNpcs() {
  // ids que algum NPC gosta (ama/gosta) — é o que vale a pena presentear
  const ids = new Set();
  NPCS.forEach(n => {
    ['Ama', 'Gosta'].forEach(cat => (n.g[cat] || []).forEach(id => ids.add(String(id))));
  });
  return Array.from(ids);
}

function desenharGradeItens() {
  const termo = normalizar($('#buscaItemTab').value);
  const filtro = $('#filtroItemStatus').value;
  const dadosPorNpc = dados();
  const alvo = $('#gradeItens');

  const cards = itensDosNpcs()
    .map(id => {
      const nome = nomeItem(id);
      const quem = NPCS.filter(n =>
        (n.g.Ama || []).map(String).includes(id) || (n.g.Gosta || []).map(String).includes(id));
      const dadosQuem = quem.filter(n => (dadosPorNpc.get(normalizar(n.n)) || new Set()).has(normalizar(nome)));
      const faltam = quem.filter(n => !(dadosPorNpc.get(normalizar(n.n)) || new Set()).has(normalizar(nome)));
      return { id, nome, quem, dadosQuem, faltam };
    })
    .filter(x => !termo || normalizar(x.nome).includes(termo))
    .filter(x => {
      if (filtro === 'pendente') return x.faltam.length > 0;
      if (filtro === 'completo') return x.quem.length > 0 && x.faltam.length === 0;
      return true;
    })
    .sort((a, b) => b.faltam.length - a.faltam.length || a.nome.localeCompare(b.nome, 'pt-BR'));

  if (!cards.length) {
    alvo.innerHTML = '<p class="vazio">Nenhum item nessa condição.</p>';
    return;
  }

  alvo.innerHTML = cards.slice(0, 300).map(x => {
    const pct = x.quem.length ? Math.round((x.dadosQuem.length / x.quem.length) * 100) : 0;
    const faltam = x.faltam.map(n => n.n).slice(0, 10).join(', ') +
      (x.faltam.length > 10 ? ` +${x.faltam.length - 10}` : '');
    return `<article class="item-card">
      <h3>${x.nome}</h3>
      <div class="barra"><div style="width:${pct}%"></div></div>
      <p class="faltam">${x.dadosQuem.length}/${x.quem.length} presenteados${
        x.faltam.length ? ' · faltam: ' + faltam : ' · <strong>todos receberam</strong>'}</p>
    </article>`;
  }).join('');
}

/* ------------------------------------------------------------ aba Histórico */

function desenharHistorico() {
  const termo = normalizar($('#buscaHist').value);
  const est = $('#filtroHistEstacao').value;
  const alvo = $('#tabelaHist tbody');

  const lista = estado.presentes
    .filter(p => !est || p.estacao === est)
    .filter(p => !termo || normalizar(`${p.npc} ${p.item} ${p.estacao} ${p.data} ${p.dia} ${p.obs}`).includes(termo))
    .slice()
    .reverse();

  if (!lista.length) {
    alvo.innerHTML = '<tr><td colspan="8"><p class="vazio">Nenhum presente registrado ainda.</p></td></tr>';
    $('#dicaHist').textContent = '';
    return;
  }

  alvo.innerHTML = lista.slice(0, 600).map(p => `
    <tr>
      <td>${p.data || ''}</td>
      <td>${p.dia || ''}</td>
      <td>${p.estacao || ''}</td>
      <td>${p.npc || ''}</td>
      <td>${p.item || ''}</td>
      <td class="${classeCategoria(p.categoria)}">${p.categoria || ''}</td>
      <td class="obs">${p.obs || ''}</td>
      <td><button class="btn-excluir" data-linha="${p.linha}" title="Excluir">✕</button></td>
    </tr>`).join('');

  $('#dicaHist').textContent = `${lista.length} registro${lista.length === 1 ? '' : 's'}` +
    (lista.length > 600 ? ' (mostrando os 600 mais recentes)' : '');
}

async function excluirLinha(linha) {
  if (!linha) return;
  if (!confirm('Excluir este registro da planilha?')) return;
  try {
    const resp = await chamarAPI({ method: 'POST', body: JSON.stringify({ acao: 'excluir', linhas: [linha] }) });
    const r = await resp.json();
    if (!resp.ok) throw new Error(r.message || 'Erro ao excluir');
    estado.presentes = estado.presentes.filter(p => String(p.linha) !== String(linha));
    invalidarDados();
    desenharHistorico();
    toast('Registro excluído.');
  } catch (e) {
    if (e.message !== 'NAO_AUTORIZADO') toast('Erro ao excluir: ' + e.message, true);
  }
}

/* ------------------------------------------------------------ navegação */

function trocarAba(nome) {
  $$('.aba').forEach(b => b.classList.toggle('ativa', b.dataset.aba === nome));
  $$('.painel').forEach(p => p.classList.toggle('ativo', p.id === 'aba-' + nome));
  if (nome === 'npcs') desenharGradeNpcs();
  if (nome === 'itens') desenharGradeItens();
  if (nome === 'historico') desenharHistorico();
}

function desenharTudo() {
  desenharItens($('#buscaItem').value);
  infoDoItemSelecionado();
  desenharNpcs();
  atualizarResumo();
  const ativa = $('.aba.ativa');
  if (ativa && ativa.dataset.aba !== 'lancar') trocarAba(ativa.dataset.aba);
}

/* ------------------------------------------------------------ eventos */

document.addEventListener('DOMContentLoaded', () => {
  // abas
  $$('.aba').forEach(b => b.addEventListener('click', () => trocarAba(b.dataset.aba)));

  // busca de itens
  let debounce;
  $('#buscaItem').addEventListener('input', e => {
    clearTimeout(debounce);
    debounce = setTimeout(() => desenharItens(e.target.value), 90);
  });

  // clique em item
  $('#listaItens').addEventListener('click', e => {
    const chip = e.target.closest('[data-item]');
    if (chip) selecionarItem(chip.dataset.item);
  });

  // filtro "só quem ama"
  $('#chkSoAmam').addEventListener('change', e => {
    estado.soAmam = e.target.checked;
    estado.npcsMarcados.clear();
    desenharNpcs();
    atualizarResumo();
  });

  // marcar NPCs
  $('#listaNpcs').addEventListener('click', e => {
    const chip = e.target.closest('[data-npc]');
    if (!chip) return;
    const nome = chip.dataset.npc;
    if (estado.npcsMarcados.has(nome)) estado.npcsMarcados.delete(nome);
    else estado.npcsMarcados.add(nome);
    desenharNpcs();
    atualizarResumo();
  });

  $('#btnMarcarTodos').addEventListener('click', () => {
    $$('#listaNpcs [data-npc]').forEach(c => estado.npcsMarcados.add(c.dataset.npc));
    desenharNpcs();
    atualizarResumo();
  });

  $('#btnLimpar').addEventListener('click', () => {
    estado.npcsMarcados.clear();
    desenharNpcs();
    atualizarResumo();
  });

  $('#btnLancar').addEventListener('click', lancar);

  // outras abas
  $('#buscaNpc').addEventListener('input', desenharGradeNpcs);
  $('#filtroNpcCategoria').addEventListener('change', desenharGradeNpcs);
  $('#buscaItemTab').addEventListener('input', desenharGradeItens);
  $('#filtroItemStatus').addEventListener('change', desenharGradeItens);
  $('#buscaHist').addEventListener('input', desenharHistorico);
  $('#filtroHistEstacao').addEventListener('change', desenharHistorico);

  $('#tabelaHist').addEventListener('click', e => {
    const btn = e.target.closest('.btn-excluir');
    if (btn) excluirLinha(btn.dataset.linha);
  });

  // chave
  $('#btnChave').addEventListener('click', () => abrirModalChave());
  $('#btnCancelarChave').addEventListener('click', fecharModalChave);
  $('#btnSalvarChave').addEventListener('click', async () => {
    const v = $('#inputChave').value.trim();
    if (!v) return;
    chaveEmMemoria = v;
    fecharModalChave();
    await carregar();
  });
  $('#inputChave').addEventListener('keydown', e => {
    if (e.key === 'Enter') $('#btnSalvarChave').click();
  });

  // a chave fica só na memória desta aba
  const chaveSalva = sessionStorage.getItem(CHAVE_SESSAO);
  if (chaveSalva) chaveEmMemoria = chaveSalva;
  sessionStorage.setItem(CHAVE_SESSAO, chaveEmMemoria);

  if (!chaveEmMemoria) {
    abrirModalChave();
    desenharItens('');
    infoDoItemSelecionado();
    desenharNpcs();
    return;
  }
  carregar();
});

// mantém a chave entre recarregamentos da mesma aba
window.addEventListener('beforeunload', () => {
  sessionStorage.setItem(CHAVE_SESSAO, chaveEmMemoria);
});
