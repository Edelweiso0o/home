import { google } from 'googleapis';
import { createHash } from 'crypto';

// =====================================================================
// API do painel "Assistidos" — diário de séries, filmes e animes
//
// Planilha REAL e EXCLUSIVA: "Assistidos — Diário"
//   variável: SPREADSHEET_ID_ASSISTIDOS  (exatamente esse nome — já existe
//             no Vercel; sem fallback para nenhuma outra variável)
// Abas REAIS (minúsculas, já existentes — esta API NÃO cria aba nenhuma):
//
//   Layout (v7.16.0): linha 1 e coluna A vazias; o cabecalho comeca
//   em B2 e os dados na linha 3. A API migra sozinha uma unica vez
//   (insere linha+coluna) se a tabela ainda estiver no A1.
//
//   obras:      id | tipo | titulo | titulo_original | ano | plataforma |
//               total_episodios | status | nota | comentario |
//               criado_em | atualizado_em | temporadas | ep_por_temporada
//
//   episodios:  id | obra_id | obra_titulo | data_assistido | data_original |
//               temporada | episodio | nome_episodio | duracao_min | plataforma
//
//   temporadas: obra_id | temporada | total_episodios
//               (v7.6.0 — uma linha por temporada de cada obra; a meta da
//               obra é a SOMA desses totais. A aba é criada pela API na
//               primeira escrita, com autorização do dono em 2026-12-09,
//               Etapa 6 item 1 — é a ÚNICA exceção à regra de não criar aba.)
//
// O progresso NÃO fica numa coluna: ele é contado pelos registros de
// "episodios" de cada obra. Nada aqui apaga ou reescreve dados que não
// sejam a linha que a própria ação pediu para mudar.
// =====================================================================

const ABA_OBRAS = 'Obras';
const ABA_EPS = 'Episódios';
const ABA_TEMPORADAS = 'Temporadas'; // v7.6.0 — totais de episódios por temporada

// Colunas reais das abas (1-based, na ordem da planilha)
const OBRAS_COLS = [
  'id', 'tipo', 'titulo', 'titulo_original', 'ano', 'plataforma',
  'total_episodios', 'status', 'nota',
  'temporadas',
  'meta_diaria',
  // v7.38.0 — metadados TVmaze via script HBO (preenche só vazio)
  'canal_original', 'generos', 'pais', 'idioma', 'duracao_media_min', 'poster',
];
const EPS_COLS = [
  'id', 'obra_id', 'obra_titulo', 'data_assistido', 'data_original',
  'temporada', 'episodio', 'nome_episodio', 'duracao_min', 'plataforma',
  'duracao_seg', 'nome_original_episodio',
];
// v7.6.0 — aba `temporadas`: obra_id | temporada | total_episodios
const TEMPORADAS_COLS = ['obra_id', 'temporada', 'total_episodios'];

const TIPOS = ['filme', 'serie', 'anime', 'desenho', 'novela', 'documentario'];
const STATUS = ['assistindo', 'completo', 'pausado', 'largado', 'quero_ver'];

// ------------------------------------------------------------ utilidades

function getAuth() {
  const json = process.env.GOOGLE_CREDENTIALS;
  if (!json) throw new Error('GOOGLE_CREDENTIALS ausente');
  return new google.auth.GoogleAuth({
    credentials: JSON.parse(json),
    scopes: ['https://www.googleapis.com/auth/spreadsheets'],
  });
}

// #####################################################################
// #  NÃO MEXER — LEIA ANTES DE QUALQUER COISA                          #
// #                                                                    #
// #  Cada projeto tem a SUA planilha Google. O Assistidos usa a        #
// #  planilha "Assistidos — Diário", abas `obras` e `episodios`.       #
// #                                                                    #
// #  A variável de ambiente é EXATAMENTE: SPREADSHEET_ID_ASSISTIDOS    #
// #  (ela já existe no Vercel, configurada pelo dono do projeto).      #
// #                                                                    #
// #  NUNCA renomeie essa variável. NUNCA adicione fallback para        #
// #  SPREADSHEET_ID — essa é a planilha do projeto LIMPEZA, e foi      #
// #  exatamente assim que o Assistidos já escreveu abas dentro da      #
// #  planilha do limpeza (05/12/2026). O nome da variável já esteve    #
// #  certo em 17/11/2026 e foi trocado por engano numa reescrita.      #
// #                                                                    #
// #  Também NUNCA crie aba nova em planilha existente sem pedir ao     #
// #  dono. ÚNICA exceção autorizada (2026-12-09, Etapa 6 item 1): a    #
// #  aba `temporadas`, criada pela API na primeira escrita de meta    #
// #  por temporada. Se a variável faltar, a API falha com erro claro  #
// #  — nunca cai em outra planilha.                                    #
// #####################################################################
function idPlanilha() {
  const id = process.env.SPREADSHEET_ID_ASSISTIDOS;
  if (!id) throw new Error('SPREADSHEET_ID_ASSISTIDOS ausente no Vercel (planilha "Assistidos — Diário"). NÃO use SPREADSHEET_ID: essa é a planilha do limpeza.');
  return id;
}

const texto = v => String(v == null ? '' : v).trim();
const inteiro = v => {
  const n = parseInt(String(v == null ? '' : v).replace(/[^\d-]/g, ''), 10);
  return Number.isFinite(n) ? n : 0;
};
const numeroOuNull = v => {
  const s = texto(v);
  if (s === '') return null;
  const n = Number(s.replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};
const dataISO = v => {
  const s = texto(v);
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  const br = s.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (br) return `${br[3]}-${br[2]}-${br[1]}`;
  return '';
};
const hojeISO = () => new Date().toISOString().slice(0, 10);
const agoraISO = () => new Date().toISOString().slice(0, 19).replace('T', ' ');

function colLetra(n) {
  let s = '';
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

// v7.4.0 — IDs aleatórios com prefixo: o-xxxxxx / e-xxxxxx.
// Alfabeto: 32 caracteres (letras minúsculas + dígitos), sem os ambíguos
// 0, 1, i, l, o. IDs antigos (o001, e00001...) continuam valendo.
// Aleatoriedade: crypto.getRandomValues quando disponível (Node/Vercel);
// senão Math.random (só fallback; a unicidade é checada antes de gravar).
// v7.34.0: IDs numéricos a partir de 1001, sequência pelo maior existente.
function novoIdUnico(prefixo, existentes) {
  const maior = (existentes || []).reduce((m, x) => {
    const n = parseInt(String(x.id), 10);
    return Number.isFinite(n) && n > m ? n : m;
  }, 1000);
  return String(maior + 1);
}

// ------------------------------------------------------------ layout B2
// v7.16.0: linha 1 e coluna A vazias, cabecalho em B2, dados da linha 3.
// Migracao automatica e unica: se o cabecalho ainda estiver no A1,
// insere 1 linha no topo e 1 coluna a esquerda empurrando a tabela
// inteira; se ja estiver no B2, nao mexe. Roda antes de qualquer
// leitura/escrita, uma vez por instancia quente da funcao.
let layoutPromise = null;
function garantirLayout(sheets, spreadsheetId) {
  if (!layoutPromise) {
    layoutPromise = (async () => {
      const meta = await sheets.spreadsheets.get({ spreadsheetId, fields: 'sheets.properties' });
      const abas = {};
      (meta.data.sheets || []).forEach(sh => {
        if (sh.properties) abas[sh.properties.title] = sh.properties.sheetId;
      });
      const tabelas = [
        { aba: ABA_OBRAS, cabecalho: 'ID' },
        { aba: ABA_EPS, cabecalho: 'ID' },
        { aba: ABA_TEMPORADAS, cabecalho: 'Obra ID' },
      ];
      for (const t of tabelas) {
        const sheetId = abas[t.aba];
        if (sheetId === undefined) continue;
        const r = await sheets.spreadsheets.values.get({
          spreadsheetId, range: `${t.aba}!A1:B2`,
        });
        const v = r.data.values || [];
        const a1 = texto(v[0] && v[0][0]);
        const b2 = texto(v[1] && v[1][1]);
        if (a1 === t.cabecalho && b2 !== t.cabecalho) {
          await sheets.spreadsheets.batchUpdate({
            spreadsheetId,
            requestBody: { requests: [
              { insertDimension: { range: { sheetId, dimension: 'ROWS', startIndex: 0, endIndex: 1 }, inheritFromBefore: false } },
              { insertDimension: { range: { sheetId, dimension: 'COLUMNS', startIndex: 0, endIndex: 1 }, inheritFromBefore: false } },
            ] },
          });
        }
      }
    })().catch(e => { layoutPromise = null; throw e; });
  }
  return layoutPromise;
}

// ------------------------------------------------------------ leitura

async function lerObras(sheets, spreadsheetId) {
  const r = await sheets.spreadsheets.values.get({ spreadsheetId, range: `${ABA_OBRAS}!B3:R` });
  return (r.data.values || []).map((row, i) => ({
    _linha: i + 3,
    id: texto(row[0]),
    tipo: texto(row[1]) || 'serie',
    titulo: texto(row[2]),
    tituloOriginal: texto(row[3]),
    ano: texto(row[4]),
    plataforma: texto(row[5]),
    totalEpisodios: texto(row[6]) === '' ? null : inteiro(row[6]),
    status: texto(row[7]) || 'assistindo',
    nota: numeroOuNull(row[8]),
    temporadas: texto(row[9]) === '' ? null : inteiro(row[9]),
    metaDiaria: texto(row[10]) === '' ? null : inteiro(row[10]),
    canalOriginal: texto(row[11]),
    generos: texto(row[12]),
    pais: texto(row[13]),
    idioma: texto(row[14]),
    duracaoMediaMin: texto(row[15]) === '' ? null : inteiro(row[15]),
    poster: texto(row[16]),
  })).filter(o => o.id || o.titulo);
}

async function lerEpisodios(sheets, spreadsheetId) {
  const r = await sheets.spreadsheets.values.get({ spreadsheetId, range: `${ABA_EPS}!B3:M` });
  return (r.data.values || []).map((row, i) => ({
    _linha: i + 3,
    id: texto(row[0]),
    obraId: texto(row[1]),
    obraTitulo: texto(row[2]),
    data: dataISO(row[3]),
    dataOriginal: dataISO(row[4]),
    temporada: inteiro(row[5]) || 1,
    episodio: inteiro(row[6]),
    nome: texto(row[7]),
    duracaoMin: inteiro(row[8]),
    plataforma: texto(row[9]),
    duracaoSeg: inteiro(row[10]),
    nomeOriginalEpisodio: texto(row[11]),
  })).filter(e => e.id && e.obraId);
}

// ------------------------------------------------------------ temporadas (v7.6.0)
//
// Mapa obraId -> { "1": total, "2": total, ... } com os totais de
// episódios de cada temporada. A aba pode ainda não existir (planilhas
// criadas antes da v7.6.0): nesse caso a leitura devolve mapa vazio e
// NUNCA quebra o GET — a aba só é criada na primeira escrita.

// Normaliza o que o front envia (objeto { "1": 10 } ou array [10, 8])
// para o mapa { "1": 10, "2": 8 }. Lança Error (400) se inválido.
// Formato documentado: objeto com chaves = nº da temporada (string) e
// valores = total de episódios (inteiro >= 0); entradas vazias são
// ignoradas (temporada sem total informado).
function normalizarEpsPorTemporada(entrada) {
  const mapa = {};
  if (entrada === null || entrada === undefined || entrada === '') return mapa;
  const pares = Array.isArray(entrada)
    ? entrada.map((v, i) => [i + 1, v])
    : Object.entries(entrada);
  for (const [tempRaw, totalRaw] of pares) {
    if (totalRaw === '' || totalRaw === null || totalRaw === undefined) continue;
    const temp = inteiro(tempRaw);
    const total = inteiro(totalRaw);
    if (!Number.isInteger(temp) || temp < 1) throw new Error('Temporada inválida na meta por temporada (deve ser maior que zero).');
    if (!Number.isInteger(total) || total < 0) throw new Error('Total de episódios por temporada deve ser zero ou maior.');
    if (String(totalRaw).trim() !== '' && !/^-?\d+$/.test(String(totalRaw).trim())) throw new Error('Total de episódios por temporada deve ser um número inteiro.');
    mapa[String(temp)] = total;
  }
  return mapa;
}

function totalPorTemporadas(mapa) {
  if (!mapa) return null;
  const vals = Object.values(mapa);
  if (!vals.length) return null;
  return vals.reduce((s, v) => s + inteiro(v), 0);
}

// Meta da obra: soma dos totais por temporada quando a obra TEM entrada
// no mapa (mesmo que vazia — mapa vazio explícito = sem meta, null);
// sem entrada no mapa, o fallback antigo (temporadas × epPorTemporada).
function totalMetaDe(obra, mapaTemporadas) {
  const mapa = mapaTemporadas ? mapaTemporadas[obra.id] : null;
  if (mapa != null) return totalPorTemporadas(mapa);
  return null;
}

async function lerTemporadas(sheets, spreadsheetId) {
  try {
    const r = await sheets.spreadsheets.values.get({ spreadsheetId, range: `${ABA_TEMPORADAS}!B3:D` });
    const mapa = {};
    for (const row of (r.data.values || [])) {
      const obraId = texto(row[0]);
      const temp = inteiro(row[1]);
      const total = inteiro(row[2]);
      if (!obraId || temp < 1 || total < 0) continue;
      if (!mapa[obraId]) mapa[obraId] = {};
      mapa[obraId][String(temp)] = total;
    }
    return mapa;
  } catch (e) {
    // Aba ainda não existe (ou sem acesso de leitura): GET continua com
    // mapa vazio e a meta cai no fallback temporadas × epPorTemporada.
    return {};
  }
}

// Garante que a aba `temporadas` existe (cria + cabeçalho se preciso).
// Lança erro claro se a criação falhar — nunca falha em silêncio.
async function garantirAbaTemporadas(sheets, spreadsheetId) {
  const meta = await sheets.spreadsheets.get({ spreadsheetId, fields: 'sheets.properties' });
  const existe = (meta.data.sheets || []).some(s => s.properties && s.properties.title === ABA_TEMPORADAS);
  if (existe) return;
  try {
    await sheets.spreadsheets.batchUpdate({
      spreadsheetId,
      requestBody: { requests: [{ addSheet: { properties: { title: ABA_TEMPORADAS } } }] },
    });
    await sheets.spreadsheets.values.update({
      spreadsheetId, range: `${ABA_TEMPORADAS}!B2:D2`, valueInputOption: 'USER_ENTERED',
      requestBody: { values: [['Obra ID', 'Temporada', 'Total Episódios']] },
    });
  } catch (e) {
    throw new Error('A aba "temporadas" não existe na planilha e não foi possível criá-la automaticamente. Crie manualmente uma aba chamada "temporadas" com o cabeçalho obra_id | temporada | total_episodios e tente de novo.');
  }
}

// Substitui as linhas de UMA obra na aba `temporadas` pelo mapa novo
// (apaga as existentes e grava as novas; mapa vazio = só apaga).
async function substituirTemporadas(sheets, spreadsheetId, obraId, mapa) {
  await garantirAbaTemporadas(sheets, spreadsheetId);
  const r = await sheets.spreadsheets.values.get({ spreadsheetId, range: `${ABA_TEMPORADAS}!B3:D` });
  const linhas = [];
  (r.data.values || []).forEach((row, i) => {
    if (texto(row[0]) === String(obraId)) linhas.push(i + 3);
  });
  if (linhas.length) await apagarLinhas(sheets, spreadsheetId, ABA_TEMPORADAS, linhas);
  const novas = Object.entries(mapa || {})
    .map(([t, total]) => [String(obraId), String(t), String(total)])
    .sort((a, b) => parseInt(a[1], 10) - parseInt(b[1], 10));
  if (novas.length) {
    await sheets.spreadsheets.values.append({
      spreadsheetId, range: `${ABA_TEMPORADAS}!B2`, valueInputOption: 'USER_ENTERED',
      insertDataOption: 'INSERT_ROWS', requestBody: { values: novas },
    });
  }
}

function linhaObra(o) {
  return OBRAS_COLS.map(c => {
    switch (c) {
      case 'id': return o.id;
      case 'tipo': return o.tipo;
      case 'titulo': return o.titulo;
      case 'titulo_original': return o.tituloOriginal;
      case 'ano': return o.ano == null ? '' : String(o.ano);
      case 'plataforma': return o.plataforma;
      case 'total_episodios': return o.totalEpisodios == null ? '' : String(o.totalEpisodios);
      case 'status': return o.status;
      case 'nota': return o.nota == null ? '' : String(o.nota);
      case 'temporadas': return o.temporadas == null ? '' : String(o.temporadas);
      case 'meta_diaria': return o.metaDiaria == null ? '' : String(o.metaDiaria);
      case 'canal_original': return o.canalOriginal || '';
      case 'generos': return o.generos || '';
      case 'pais': return o.pais || '';
      case 'idioma': return o.idioma || '';
      case 'duracao_media_min': return o.duracaoMediaMin == null ? '' : String(o.duracaoMediaMin);
      case 'poster': return o.poster || '';
      default: return '';
    }
  });
}

function linhaEpisodio(e) {
  return EPS_COLS.map(c => {
    switch (c) {
      case 'id': return e.id;
      case 'obra_id': return e.obraId;
      case 'obra_titulo': return ''; // v7.4.0: obra_titulo não é mais gravado — o título é derivado da obra na leitura
      case 'data_assistido': return e.data;
      case 'data_original': return e.dataOriginal || '';
      case 'temporada': return String(e.temporada);
      case 'episodio': return String(e.episodio);
      case 'nome_episodio': return e.nome;
      case 'duracao_min': return ''; // v7.3.0: duracao_min não é mais gravado
      case 'plataforma': return e.plataforma;
      case 'duracao_seg': return e.duracaoSeg ? String(e.duracaoSeg) : '';
      case 'nome_original_episodio': return e.nomeOriginalEpisodio || '';
      default: return '';
    }
  });
}

// v7.4.0 — localiza a linha pelo id NA HORA de escrever/apagar: lê a
// coluna B da aba (v7.16.0: coluna A vazia, tabela a partir do B2) e devolve o número da linha onde o id está agora
// (ou null se não achar). Nada mais escreve/apaga pelo _linha guardado
// na leitura inicial — a planilha pode ter sido reordenada no meio.
async function localizarLinha(sheets, spreadsheetId, aba, id) {
  const r = await sheets.spreadsheets.values.get({ spreadsheetId, range: `${aba}!B3:B` });
  const valores = r.data.values || [];
  for (let i = 0; i < valores.length; i++) {
    if (texto(valores[i] && valores[i][0]) === String(id)) return i + 3;
  }
  return null;
}

function erroNaoEncontrado(aba, id) {
  const e = new Error(`Registro não encontrado (${aba}: ${id}).`);
  e.status = 404;
  return e;
}

async function gravarLinhaPorId(sheets, spreadsheetId, aba, id, valores) {
  const linha = await localizarLinha(sheets, spreadsheetId, aba, id);
  if (linha == null) throw erroNaoEncontrado(aba, id);
  await gravarLinha(sheets, spreadsheetId, aba, linha, valores);
}

async function apagarPorId(sheets, spreadsheetId, aba, id) {
  const linha = await localizarLinha(sheets, spreadsheetId, aba, id);
  if (linha == null) throw erroNaoEncontrado(aba, id);
  await apagarLinhas(sheets, spreadsheetId, aba, [linha]);
}

async function gravarLinha(sheets, spreadsheetId, aba, linha, valores) {
  await sheets.spreadsheets.values.update({
    spreadsheetId,
    range: `${aba}!B${linha}:${colLetra(valores.length + 1)}${linha}`,
    valueInputOption: 'USER_ENTERED',
    requestBody: { values: [valores] },
  });
}

// Apaga as linhas informadas (números reais da planilha, 2 = cabeçalho).
async function apagarLinhas(sheets, spreadsheetId, aba, linhas) {
  const nums = [...new Set(linhas)].filter(n => n > 2).sort((a, b) => b - a);
  if (!nums.length) return;
  const meta = await sheets.spreadsheets.get({ spreadsheetId, fields: 'sheets.properties' });
  const alvo = (meta.data.sheets || []).find(s => s.properties && s.properties.title === aba);
  if (!alvo) return;
  const sheetId = alvo.properties.sheetId;
  await sheets.spreadsheets.batchUpdate({
    spreadsheetId,
    requestBody: {
      requests: nums.map(n => ({
        deleteDimension: { range: { sheetId, dimension: 'ROWS', startIndex: n - 1, endIndex: n } },
      })),
    },
  });
}

// v7.17.0: autoajuste de largura, mesmo caminho da API da limpeza:
// autofit na coluna INTEIRA -> le a largura que o Sheets calculou ->
// reaplica com a folga. Quem manda e o autoResizeDimensions (o mesmo
// do duplo clique no separador de coluna); medir texto na mao nao bate.
async function autoajustarColunas(sheets, spreadsheetId, sheetId, startColumnIndex, endColumnIndex, folga) {
  await sheets.spreadsheets.batchUpdate({
    spreadsheetId,
    requestBody: { requests: [{
      autoResizeDimensions: {
        dimensions: { sheetId, dimension: 'COLUMNS', startIndex: startColumnIndex, endIndex: endColumnIndex },
      },
    }] },
  });
  const meta = await sheets.spreadsheets.get({
    spreadsheetId,
    includeGridData: true,
    fields: 'sheets(properties(sheetId),data(columnMetadata(pixelSize)))',
  });
  const aba = (meta.data.sheets || []).find(sh => sh.properties && sh.properties.sheetId === sheetId);
  const cols = (aba && aba.data && aba.data[0] && aba.data[0].columnMetadata) || [];
  const requests = [];
  for (let i = startColumnIndex; i < endColumnIndex; i++) {
    const largura = parseInt(cols[i] && cols[i].pixelSize, 10);
    if (!Number.isFinite(largura) || largura <= 0) continue;
    requests.push({
      updateDimensionProperties: {
        range: { sheetId, dimension: 'COLUMNS', startIndex: i, endIndex: i + 1 },
        properties: { pixelSize: Math.round(largura * (1 + folga)) },
        fields: 'pixelSize',
      },
    });
  }
  if (requests.length) {
    await sheets.spreadsheets.batchUpdate({ spreadsheetId, requestBody: { requests } });
  }
}

// ------------------------------------------------------------ regras

// v7.3.0 — normalização de título para detectar obra duplicada.
function normalizarTitulo(t) {
  return texto(t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim();
}
// v7.3.0 — duração em segundos: ÚNICA fonte da verdade. duracaoMin antigo
// só serve como fallback para linhas legadas sem duracaoSeg.
function segDe(e) {
  if (!e) return 0;
  if (e.duracaoSeg) return inteiro(e.duracaoSeg);
  if (e.duracaoMin) return inteiro(e.duracaoMin) * 60;
  return 0;
}
// v7.3.0 — episódios ÚNICOS (T+E): é o que conta como progresso.
// Reassistidas não contam.
function unicos(eps) {
  return new Set((eps || []).map(e => `${e.temporada}|${e.episodio}`)).size;
}

// Progresso = registros da obra. "episodio atual" quando o total não é
// conhecido é o maior episódio visto na temporada corrente.
function progressoDaObra(obra, eps) {
  const vistos = unicos(eps);
  const porPosicao = obra.totalEpisodios != null && obra.totalEpisodios > 0;
  const maiorEp = eps.reduce((m, e) => (e.temporada === (obra.temporada || 0) && e.episodio > m ? e.episodio : m), 0);
  return { vistos, epAtual: porPosicao ? vistos : Math.max(maiorEp, 0) };
}

function minutosDe(obra, eps) {
  return eps.reduce((soma, e) => soma + Math.round(segDe(e) / 60), 0);
}

function resumoDe(obras, eps) {
  const mesAtual = hojeISO().slice(0, 7);
  // v7.10.0: horas/minutos são SÓ do mês atual, igual ao rótulo "este
  // mês" do card. Antes somava todos os episódios (o total geral) e o
  // card mostrava centenas de horas como se fossem do mês.
  const minutos = eps
    .filter(e => (e.data || '').slice(0, 7) === mesAtual)
    .reduce((s, e) => s + Math.round(segDe(e) / 60), 0);
  const porMes = {};
  eps.forEach(e => {
    const mes = (e.data || '').slice(0, 7);
    if (mes) porMes[mes] = (porMes[mes] || 0) + 1;
  });
  return {
    obras: obras.length,
    episodios: eps.length,
    horas: Math.round((minutos / 60) * 10) / 10,
    minutos,
    assistindo: obras.filter(o => o.status === 'assistindo').length,
    esteMes: porMes[mesAtual] || 0,
    porMes,
  };
}

// Obra no formato que a tela consome (o mesmo de antes).
// v7.6.0 — recebe o mapa de temporadas; a meta é a soma por temporada
// (ou o fallback temporadas × epPorTemporada) e a obra carrega o mapa.
function obraParaTela(o, eps, mapaTemporadas) {
  const meus = eps.filter(e => e.obraId === o.id)
    .sort((a, b) => (a.temporada - b.temporada) || (a.episodio - b.episodio) || String(a.data).localeCompare(String(b.data)));
  const mapaDaObra = (mapaTemporadas && mapaTemporadas[o.id]) ? mapaTemporadas[o.id] : null;
  const total = totalMetaDe(o, mapaTemporadas);
  const prog = progressoDaObra({ ...o, totalEpisodios: total }, meus);
  const ultimaTemp = meus.length ? meus[meus.length - 1].temporada : 0;
  const segs = meus.map(segDe).filter(s => s > 0);
  const duracaoMedia = segs.length
    ? Math.round((segs.reduce((s, v) => s + v, 0) / segs.length) / 60)
    : 0;
  const { _linha, ...limpa } = o;
  return {
    id: limpa.id,
    titulo: limpa.titulo,
    tipo: limpa.tipo,
    status: limpa.status,
    tituloOriginal: limpa.tituloOriginal,
    ano: limpa.ano,
    plataforma: limpa.plataforma,
    nota: limpa.nota,
    totalEpisodios: total,
    epTotal: total,
    temporadas: limpa.temporadas,
    metaDiaria: limpa.metaDiaria == null ? null : limpa.metaDiaria,
    canalOriginal: limpa.canalOriginal || '',
    generos: limpa.generos || '',
    pais: limpa.pais || '',
    idioma: limpa.idioma || '',
    duracaoMediaMin: limpa.duracaoMediaMin == null ? null : limpa.duracaoMediaMin,
    poster: limpa.poster || '',
    epsPorTemporada: mapaDaObra, // v7.6.0 — { "1": 10, "2": 8 } ou null (sem linhas na aba `temporadas`)
    temporada: ultimaTemp || 1,
    epAtual: prog.epAtual,
    epDuracaoMin: Number.isFinite(duracaoMedia) ? duracaoMedia : 0,
    assistidos: prog.vistos,
    minutos: minutosDe(limpa, meus),
    episodios: meus.map(({ _linha: _l, ...e }) => ({
      id: e.id,
      obraId: e.obraId,
      obraTitulo: limpa.titulo || e.obraTitulo, // v7.4.0: título derivado da obra; o valor gravado só serve de fallback
      temporada: e.temporada,
      episodio: e.episodio,
      nome: e.nome,
      duracaoMin: e.duracaoMin,
      duracaoSeg: e.duracaoSeg,
      plataforma: e.plataforma,
      data: e.data,
      dataOriginal: e.dataOriginal || '',
      nomeOriginalEpisodio: e.nomeOriginalEpisodio || '',
      minutos: e.duracaoMin,
      ano: limpa.ano,
      nota: e.nota,
      ordem: _l, // v7.18.0: posicao na planilha. Era e._linha, mas a desestruturacao acima remove _linha do objeto — a ordem nunca chegava ao front e a lista caia no desempate alfabetico.
    })),
  };
}

// v7.38.0 — metadados TVmaze: preenche só campo vazio, nunca
// sobrescreve ajuste manual. Devolve true se algo mudou.
function completarAno(atual, novo) {
  const a = texto(atual), n = texto(novo);
  if (!n) return a;
  if (!a) return n;
  const ma = a.match(/^(\d{4})(?:[–-](\d{4}|presente))?$/);
  const mn = n.match(/^(\d{4})(?:[–-](\d{4}|presente))?$/);
  if (!ma || !mn || ma[1] !== mn[1]) return a;
  if (!ma[2] && mn[2]) return n;
  if (ma[2] === 'presente' && mn[2] && mn[2] !== 'presente') return n;
  return a;
}
function aplicarMetadados(obra, meta) {
  if (!meta || typeof meta !== 'object') return false;
  let mudou = false;
  const anoNovo = completarAno(obra.ano, meta.ano);
  if (anoNovo !== texto(obra.ano)) { obra.ano = anoNovo; mudou = true; }
  for (const campo of ['canalOriginal', 'generos', 'pais', 'idioma']) {
    if (!texto(obra[campo]) && texto(meta[campo])) { obra[campo] = texto(meta[campo]); mudou = true; }
  }
  if ((obra.duracaoMediaMin == null || !obra.duracaoMediaMin) && inteiro(meta.duracaoMediaMin) > 0) {
    obra.duracaoMediaMin = inteiro(meta.duracaoMediaMin); mudou = true;
  }
  if (!texto(obra.poster) && /^https:\/\//.test(texto(meta.poster))) {
    obra.poster = texto(meta.poster); mudou = true;
  }
  return mudou;
}

// v7.39.0 — título oficial PT-BR (série e episódio): TMDB primeiro,
// Wikipédia PT de reserva. Nunca tradução literal inventada.
function normalizarTituloBusca(t) {
  return texto(t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ').trim();
}
function tituloPtValido(candidato, original) {
  const c = texto(candidato);
  if (!c) return '';
  if (/^epis[oó]dio\s*\d+$/i.test(c)) return '';
  if (normalizarTituloBusca(c) === normalizarTituloBusca(original)) return '';
  return c;
}
async function buscarJSON(url) {
  const r = await fetch(url, { headers: { 'User-Agent': 'Assistidos/1.0 (uso pessoal)' } });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
}
async function tituloPtTmdb(dados) {
  const chave = process.env.TMDB_API_KEY;
  if (!chave) return null;
  const ehFilme = texto(dados.tipo) === 'filme';
  const base = 'https://api.themoviedb.org/3';
  const original = texto(dados.tituloOriginal) || texto(dados.tituloMax);
  if (!original) return null;
  const ano = inteiro(String(dados.ano || '').slice(0, 4));
  const busca = await buscarJSON(base + '/search/' + (ehFilme ? 'movie' : 'tv') +
    '?api_key=' + encodeURIComponent(chave) + '&language=pt-BR&query=' + encodeURIComponent(original) +
    (ano ? (ehFilme ? '&year=' : '&first_air_date_year=') + ano : ''));
  const candidatos = (busca.results || []).filter(r => {
    const nomeOriginal = ehFilme ? r.original_title : r.original_name;
    const nomeLocalizado = ehFilme ? r.title : r.name;
    // aceita casar pelo título original OU pelo localizado (obra antiga
    // pode não ter Título Original salvo, só o em português)
    if (normalizarTituloBusca(nomeOriginal) !== normalizarTituloBusca(original) &&
        normalizarTituloBusca(nomeLocalizado) !== normalizarTituloBusca(original) &&
        normalizarTituloBusca(nomeLocalizado) !== normalizarTituloBusca(texto(dados.tituloMax))) return false;
    if (!ano) return true;
    const estreia = ehFilme ? r.release_date : r.first_air_date;
    return inteiro(String(estreia || '').slice(0, 4)) === ano;
  });
  if (candidatos.length !== 1) return null;
  const id = candidatos[0].id;
  const tipoTmdb = ehFilme ? 'movie' : 'tv';
  let tituloSerie = '', tituloEpisodio = '', nomeOriginalEpisodio = '';
  try {
    const trad = await buscarJSON(base + '/' + tipoTmdb + '/' + id + '/translations?api_key=' + encodeURIComponent(chave));
    const br = (trad.translations || []).find(t => t.iso_639_1 === 'pt' && t.iso_3166_1 === 'BR');
    tituloSerie = tituloPtValido(br && br.data && (br.data.name || br.data.title), original);
  } catch (e) { /* segue para alternativas */ }
  if (!tituloSerie) {
    try {
      const alt = await buscarJSON(base + '/' + tipoTmdb + '/' + id + '/alternative_titles?api_key=' + encodeURIComponent(chave));
      const lista = alt.results || alt.titles || [];
      const br = lista.find(t => t.iso_3166_1 === 'BR');
      tituloSerie = tituloPtValido(br && br.title, original);
    } catch (e) { /* sem título PT-BR no TMDB */ }
  }
  const temporada = inteiro(dados.temporada), episodio = inteiro(dados.episodio);
  if (!ehFilme && temporada > 0 && episodio > 0) {
    // Numeração pode desencontrar: a HBO divide episódio duplo em
    // Parte 1/2 e o TMDB conta como um só (The Office T3). Casa pelo
    // nome original na lista da temporada e usa o número do TMDB.
    let epTmdb = episodio;
    const nomeBusca = normalizarTituloBusca(texto(dados.nomeOriginalEpisodio).replace(/[-–:]?\s*(\((part|parte)?\s*\d+\)|(part|parte)\s*\d+)\s*$/i, ''));
    if (nomeBusca) {
      try {
        const temp = await buscarJSON(base + '/tv/' + id + '/season/' + temporada + '?api_key=' + encodeURIComponent(chave));
        const achado = (temp.episodes || []).find(e => normalizarTituloBusca(e.name) === nomeBusca);
        if (achado && achado.episode_number) epTmdb = achado.episode_number;
      } catch (e) { /* usa o número informado */ }
    }
    try {
      const trad = await buscarJSON(base + '/tv/' + id +  '/season/' + temporada + '/episode/' + epTmdb +
        '/translations?api_key=' + encodeURIComponent(chave));
      const br = (trad.translations || []).find(t => t.iso_639_1 === 'pt' && t.iso_3166_1 === 'BR');
      tituloEpisodio = tituloPtValido(br && br.data && br.data.name, texto(dados.nomeOriginalEpisodio));
      // TMDB às vezes traz nome de pessoa (diretor/convidado) como título
      // PT-BR — ex.: The Office T3E6 veio "Miguel Arteta". Se o título
      // bate com alguém dos créditos do episódio, descarta e cai pra Wikipédia.
      try {
        const ep = await buscarJSON(base + '/tv/' + id + '/season/' + temporada + '/episode/' + epTmdb +
          '?api_key=' + encodeURIComponent(chave));
        nomeOriginalEpisodio = /\(\d+\)\s*$/.test(texto(dados.nomeOriginalEpisodio)) ? texto(dados.nomeOriginalEpisodio) : texto(ep.name);
        if (tituloEpisodio) {
          const pessoas = [...(ep.crew || []), ...(ep.guest_stars || [])].map(p => normalizarTituloBusca(p.name));
          if (pessoas.includes(normalizarTituloBusca(tituloEpisodio))) tituloEpisodio = '';
        }
      } catch (e) { /* mantém o título */ }
    } catch (e) { /* sem título PT-BR do episódio no TMDB */ }
  }
  return { tituloSerie, tituloEpisodio, nomeOriginalEpisodio };
}
function limparWikitexto(t) {
  return texto(t).replace(/<ref[^>]*>.*?<\/ref>/gi, '').replace(/<[^>]+>/g, '')
    .replace(/\[\[(?:[^|\]]*\|)?([^\]]*)\]\]/g, '$1')
    .replace(/'{2,}/g, '').replace(/\{\{[^}]*\}\}/g, '').trim();
}
async function tituloPtWikipedia(dados) {
  const original = texto(dados.tituloOriginal) || texto(dados.tituloMax);
  if (!original) return null;
  const api = 'https://pt.wikipedia.org/w/api.php?format=json&origin=*';
  const busca = await buscarJSON(api + '&action=query&list=search&srlimit=5&srsearch=' +
    encodeURIComponent('lista de episódios ' + original));
  const paginas = (busca.query && busca.query.search) || [];
  const temporada = inteiro(dados.temporada), episodio = inteiro(dados.episodio);
  const nomeOriginal = normalizarTituloBusca(dados.nomeOriginalEpisodio);
  for (const pagina of paginas) {
    if (!/epis[oó]dios/i.test(pagina.title)) continue;
    let wikitexto = '';
    try {
      const r = await buscarJSON(api + '&action=parse&prop=wikitext&redirects=1&page=' + encodeURIComponent(pagina.title));
      wikitexto = (r.parse && r.parse.wikitext && r.parse.wikitext['*']) || '';
    } catch (e) { continue; }
    if (!wikitexto) continue;
    // linhas de tabela: separa por |- e lê as células
    for (const linha of wikitexto.split(/\n\|-/)) {
      const celulas = linha.split(/\n\|/).map(c => limparWikitexto(c.replace(/^[^\n]*?\|/, '')));
      if (celulas.length < 3) continue;
      const numeros = celulas.slice(0, 3).map(c => inteiro(c));
      const casaNumero = numeros.includes(episodio) &&
        (temporada <= 0 || numeros.includes(temporada) || true);
      const idxOriginal = celulas.findIndex(c => normalizarTituloBusca(c) === nomeOriginal && nomeOriginal);
      if (idxOriginal < 0) continue;
      if (!casaNumero && temporada > 0) { /* título original confere: aceita */ }
      const candidato = celulas.find((c, i) => i !== idxOriginal && tituloPtValido(c, dados.nomeOriginalEpisodio) &&
        !/^\d+$/.test(c) && !/^\d{1,2} de /.test(c));
      if (candidato) return { tituloSerie: '', tituloEpisodio: candidato };
    }
  }
  return null;
}

function padronizarTituloPt(titulo, nomeOriginal) {
  let t = texto(titulo);
  if (!t) return t;
  const parte = /\((\d+)\)\s*$/.exec(texto(nomeOriginal)) || /(?:part|parte)\s*(\d+)\s*$/i.exec(texto(nomeOriginal));
  t = t.replace(/[,\-–:]?\s*parte\s*\d+\s*e\s*\d+\.?\s*$/i, '').trim();
  const lig = new Set(['de','do','da','dos','das','em','no','na','nos','nas','e','a','o','as','os','um','uma','uns','umas','ao','aos','à','às','pelo','pela','pelos','pelas','com','sem','por','para','que']);
  t = t.split(/\s+/).map((palavra, i) => {
    const limpa = palavra.toLowerCase().replace(/[.,;:!?]+$/, '');
    if (i > 0 && lig.has(limpa)) return palavra.toLowerCase();
    return palavra.charAt(0).toUpperCase() + palavra.slice(1);
  }).join(' ');
  if (parte) t += ' - Parte ' + parte[1];
  return t;
}

async function buscarTituloPtBr(dados) {
  let serie = '', episodio = '', fonteSerie = null, fonteEpisodio = null, nomeOriginalEpisodio = '';
  try {
    const tmdb = await tituloPtTmdb(dados);
    if (tmdb) {
      if (tmdb.tituloSerie) { serie = tmdb.tituloSerie; fonteSerie = 'tmdb'; }
      if (tmdb.tituloEpisodio) { episodio = tmdb.tituloEpisodio; fonteEpisodio = 'tmdb'; }
      if (tmdb.nomeOriginalEpisodio) nomeOriginalEpisodio = tmdb.nomeOriginalEpisodio;
    }
  } catch (e) { /* TMDB falhou: tenta Wikipédia */ }
  if (!episodio) {
    try {
      const wiki = await tituloPtWikipedia(dados);
      if (wiki && wiki.tituloEpisodio) { episodio = wiki.tituloEpisodio; fonteEpisodio = 'wikipedia'; }
    } catch (e) { /* nenhuma fonte */ }
  }
  return {
    tituloSeriePtBr: serie || null,
    tituloEpisodioPtBr: episodio ? padronizarTituloPt(episodio, dados.nomeOriginalEpisodio) : null,
    nomeOriginalEpisodio: nomeOriginalEpisodio || null,
    fonteSerie, fonteEpisodio,
  };
}

// v7.49.0: formatação da tabela INTEIRA (modelo do Edelweis) a cada
// nova entrada de dados — uma chamada batchUpdate com tudo junto.
async function formatarTabelaInteira(sheets, spreadsheetId, obras, eps, mapaTemporadas) {
  const meta = await sheets.spreadsheets.get({ spreadsheetId });
  const idDaAba = {};
  (meta.data.sheets || []).forEach(sh => { if (sh.properties) idDaAba[sh.properties.title] = sh.properties.sheetId; });
  const linhasTemp = Object.values(mapaTemporadas || {}).reduce((soma, m) => soma + Object.keys(m || {}).length, 0);
  const tabelas = [
    { aba: ABA_OBRAS, linhas: obras.length + 1, colunas: OBRAS_COLS.length, titulos: [2, 3] },
    { aba: ABA_EPS, linhas: eps.length + 1, colunas: EPS_COLS.length, titulos: [2, 7] },
    { aba: ABA_TEMPORADAS, linhas: linhasTemp + 1, colunas: TEMPORADAS_COLS.length, titulos: [] },
  ];
  const externa = { style: 'SOLID_MEDIUM', color: { red: 0, green: 0, blue: 0 } };
  const interna = { style: 'SOLID', color: { red: 1, green: 0.42, blue: 0 } };
  const cab = { style: 'SOLID', color: { red: 0, green: 0, blue: 0 } };
  const requests = [];
  tabelas.forEach(t => {
    const sheetId = idDaAba[t.aba];
    if (sheetId === undefined) return;
    const faixa = { sheetId, startRowIndex: 1, endRowIndex: t.linhas + 1, startColumnIndex: 1, endColumnIndex: t.colunas + 1 };
    requests.push({ updateBorders: { range: faixa, top: externa, bottom: externa, left: externa, right: externa } });
    if (t.linhas > 1) requests.push({ updateBorders: { range: { ...faixa, startRowIndex: 2 }, innerHorizontal: interna, innerVertical: interna } });
    requests.push({ updateBorders: { range: { ...faixa, endRowIndex: 2 }, bottom: cab, innerVertical: cab } });
    requests.push({ repeatCell: {
      range: { ...faixa, endRowIndex: 2 },
      cell: { userEnteredFormat: {
        backgroundColor: { red: 0.2, green: 0.25, blue: 0.3 },
        textFormat: { foregroundColor: { red: 1, green: 1, blue: 1 }, bold: true },
        horizontalAlignment: 'CENTER', verticalAlignment: 'MIDDLE',
      } },
      fields: 'userEnteredFormat.backgroundColor,userEnteredFormat.textFormat.foregroundColor,userEnteredFormat.textFormat.bold,userEnteredFormat.horizontalAlignment,userEnteredFormat.verticalAlignment',
    } });
    if (t.linhas > 1) {
      requests.push({ repeatCell: {
        range: { ...faixa, startRowIndex: 2 },
        cell: { userEnteredFormat: { horizontalAlignment: 'CENTER', verticalAlignment: 'MIDDLE' } },
        fields: 'userEnteredFormat.horizontalAlignment,userEnteredFormat.verticalAlignment',
      } });
      t.titulos.forEach(col => {
        requests.push({ repeatCell: {
          range: { sheetId, startRowIndex: 2, endRowIndex: t.linhas + 1, startColumnIndex: col + 1, endColumnIndex: col + 2 },
          cell: { userEnteredFormat: { horizontalAlignment: 'LEFT' } },
          fields: 'userEnteredFormat.horizontalAlignment',
        } });
      });
    }
  });
  if (requests.length) await sheets.spreadsheets.batchUpdate({ spreadsheetId, requestBody: { requests } });
}

// ------------------------------------------------------------ handler

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.setHeader('CDN-Cache-Control', 'no-store');
  res.setHeader('Vercel-CDN-Cache-Control', 'no-store');

  const ORIGENS = [
    'https://home-limpeza.vercel.app',
    'http://localhost:3000', 'http://127.0.0.1:3000',
    'http://localhost:8080', 'http://127.0.0.1:8080',
    'http://localhost:8123', 'http://127.0.0.1:8123',
  ];
  const origem = req.headers.origin || '';
  if (ORIGENS.includes(origem)) {
    res.setHeader('Access-Control-Allow-Origin', origem);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS,POST');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Api-Key');
  if (req.method === 'OPTIONS') return res.status(200).end();

  // v7.37.0: login usuário+senha conferido no servidor.
  // Env: LOGIN_USUARIO / LOGIN_SENHA. Sem elas, vale qualquer usuário
  // com a senha = API_KEY (não tranca ninguém fora). O token de sessão
  // é derivado das credenciais e aceito no lugar da API_KEY (o script
  // HBO continua usando a API_KEY direto).
  const chaveEsperada = process.env.API_KEY;
  const tokenSessao = () => createHash('sha256')
    .update(String(process.env.LOGIN_USUARIO || '') + ':' + String(process.env.LOGIN_SENHA || chaveEsperada || '') + ':' + String(chaveEsperada || ''))
    .digest('hex');
  if (req.method === 'POST') {
    const corpoLogin = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    if (corpoLogin.acao === 'login') {
      const usuarioOk = !process.env.LOGIN_USUARIO || texto(corpoLogin.usuario) === process.env.LOGIN_USUARIO;
      const senhaEsperada = process.env.LOGIN_SENHA || chaveEsperada;
      if (!usuarioOk || !senhaEsperada || texto(corpoLogin.senha) !== senhaEsperada) {
        return res.status(401).json({ status: 'error', message: 'Usuário ou senha incorretos.' });
      }
      return res.status(200).json({ status: 'success', token: tokenSessao() });
    }
  }
  const chaveRecebida = req.headers['x-api-key'];
  if (chaveEsperada && chaveRecebida !== chaveEsperada && chaveRecebida !== tokenSessao()) {
    return res.status(401).json({ status: 'error', message: 'Não autorizado. Faça login novamente.' });
  }

  try {
    const auth = getAuth();
    const sheets = google.sheets({ version: 'v4', auth });
    const spreadsheetId = idPlanilha();
    await garantirLayout(sheets, spreadsheetId);

    if (req.method === 'GET') {
      const [obras, eps, mapaTemporadas] = await Promise.all([
        lerObras(sheets, spreadsheetId),
        lerEpisodios(sheets, spreadsheetId),
        lerTemporadas(sheets, spreadsheetId),
      ]);
      // v7.3.0 — filtros opcionais: ?mes=YYYY-MM, ?obra=<id>, ?limite=<n>.
      // Sem query, comportamento igual ao de antes (tudo).
      const q = req.query || {};
      const mes = /^\d{4}-\d{2}$/.test(texto(q.mes)) ? texto(q.mes) : '';
      const obraId = texto(q.obra);
      const limiteRaw = parseInt(String(q.limite || ''), 10);
      const limite = Number.isFinite(limiteRaw) && limiteRaw > 0 ? Math.min(limiteRaw, 500) : 0;
      let epsF = eps;
      if (mes) epsF = epsF.filter(e => String(e.data || '').slice(0, 7) === mes);
      if (obraId) epsF = epsF.filter(e => e.obraId === obraId);
      if (limite) {
        epsF = epsF.slice().sort((a, b) =>
          String(b.data || '').localeCompare(String(a.data || '')) ||
          (b.temporada - a.temporada) || (b.episodio - a.episodio)).slice(0, limite);
      }
      let obrasF = obras;
      if (obraId) obrasF = obras.filter(o => o.id === obraId);
      else if (mes || limite) obrasF = obras.filter(o => epsF.some(e => e.obraId === o.id));
      return res.status(200).json({
        status: 'success',
        obras: obrasF.map(o => obraParaTela(o, epsF, mapaTemporadas)),
        temporadas: mapaTemporadas,
        resumo: resumoDe(obrasF, epsF),
      });
    }

    if (req.method !== 'POST') {
      return res.status(405).json({ status: 'error', message: 'Método não permitido.' });
    }

    const dados = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const acao = dados.acao;

    // v7.39.0 — título oficial PT-BR para o script HBO (não lê planilha)
    if (acao === 'tituloPtBr') {
      const resultado = await buscarTituloPtBr(dados);
      return res.status(200).json({ status: 'success', ...resultado });
    }

    const [obras, eps, mapaTemporadas] = await Promise.all([
      lerObras(sheets, spreadsheetId),
      lerEpisodios(sheets, spreadsheetId),
      lerTemporadas(sheets, spreadsheetId),
    ]);

    // ---- salvar / editar obra ----
    if (acao === 'salvarObra') {
      const entrada = dados.obra || {};
      const titulo = texto(entrada.titulo);
      if (!titulo) return res.status(400).json({ status: 'error', message: 'Informe o título.' });

      const existente = entrada.id ? obras.find(o => o.id === entrada.id) : null;

      // v7.3.0 — validação no servidor.
      // v7.12.0: ano de-até ("2011–2019" / "2011–presente" / "2011");
      // cada ano do intervalo deve estar entre 1900 e 2100.
      if (entrada.ano !== '' && entrada.ano !== null && entrada.ano !== undefined) {
        const partesAno = texto(entrada.ano).split(/[–-]/).map(p => p.trim());
        const anosOk = partesAno.length <= 2 && partesAno.every((p, i) =>
          (i === 1 && p === 'presente') || (/^\d{4}$/.test(p) && inteiro(p) >= 1900 && inteiro(p) <= 2100));
        if (!anosOk) return res.status(400).json({ status: 'error', message: 'Ano deve estar entre 1900 e 2100.' });
      }
      const notaNum = entrada.nota === '' || entrada.nota === null || entrada.nota === undefined ? null : numeroOuNull(entrada.nota);
      if (notaNum !== null && (notaNum < 1 || notaNum > 5)) return res.status(400).json({ status: 'error', message: 'Nota deve estar entre 1 e 5.' });
      if (entrada.metaDiaria !== '' && entrada.metaDiaria !== null && entrada.metaDiaria !== undefined &&
          (inteiro(entrada.metaDiaria) < 1 || inteiro(entrada.metaDiaria) > 50)) {
        return res.status(400).json({ status: 'error', message: 'Meta diária deve estar entre 1 e 50 episódios.' });
      }
      for (const campo of ['temporadas']) {
        const v = entrada[campo];
        if (v !== '' && v !== null && v !== undefined && inteiro(v) < 0) return res.status(400).json({ status: 'error', message: 'Temporadas e episódios por temporada não podem ser negativos.' });
      }
      // v7.3.0 — obra duplicada: título normalizado igual ao de OUTRA obra.
      if (obras.some(o => o.id !== (existente ? existente.id : '') && normalizarTitulo(o.titulo) === normalizarTitulo(titulo))) {
        return res.status(409).json({ status: 'error', message: `Já existe uma obra com o título "${titulo}".` });
      }
      // v7.6.0 — meta por temporada: o front envia epsPorTemporada
      // { "1": 10, "2": 8 } e o total é a SOMA. Se não enviar o campo,
      // vale o que já existe na aba `temporadas` (ou o fallback antigo).
      // A coluna ep_por_temporada NÃO é zerada: mantém o valor antigo
      // quando ele existir (só serve de fallback para obras sem linhas
      // na aba `temporadas`).
      let mapaNovo = null; // null = front não enviou o campo
      if (entrada.epsPorTemporada !== undefined) {
        try {
          mapaNovo = normalizarEpsPorTemporada(entrada.epsPorTemporada);
        } catch (e) {
          return res.status(400).json({ status: 'error', message: e.message });
        }
      }
      const temporadasFinal = entrada.temporadas === null || entrada.temporadas === '' || entrada.temporadas === undefined
        ? (existente ? existente.temporadas : null) : inteiro(entrada.temporadas);
      const totalFinal = mapaNovo !== null
        ? totalPorTemporadas(mapaNovo)
        : totalMetaDe({ id: existente ? existente.id : '' }, mapaTemporadas);

      const obra = {
        id: existente ? existente.id : novoIdUnico('o', obras),
        tipo: TIPOS.includes(entrada.tipo) ? entrada.tipo : (existente ? existente.tipo : 'serie'),
        titulo,
        tituloOriginal: entrada.tituloOriginal !== undefined ? texto(entrada.tituloOriginal) : (existente ? existente.tituloOriginal : ''),
        ano: entrada.ano !== undefined ? texto(entrada.ano) : (existente ? existente.ano : ''),
        plataforma: entrada.plataforma !== undefined ? texto(entrada.plataforma) : (existente ? existente.plataforma : ''),
        totalEpisodios: totalFinal,
        temporadas: temporadasFinal,
        metaDiaria: entrada.metaDiaria === undefined ? (existente ? existente.metaDiaria : null)
          : (entrada.metaDiaria === '' || entrada.metaDiaria === null ? null : inteiro(entrada.metaDiaria)),
        status: STATUS.includes(entrada.status) ? entrada.status : (existente ? existente.status : 'assistindo'),
        nota: entrada.nota === undefined ? (existente ? existente.nota : null) : numeroOuNull(entrada.nota),
        canalOriginal: existente ? existente.canalOriginal : '',
        generos: existente ? existente.generos : '',
        pais: existente ? existente.pais : '',
        idioma: existente ? existente.idioma : '',
        duracaoMediaMin: existente ? existente.duracaoMediaMin : null,
        poster: existente ? existente.poster : '',
      };
      aplicarMetadados(obra, entrada);

      // Completa sozinho quando todos os episódios ÚNICOS já foram vistos.
      const meus = eps.filter(e => e.obraId === obra.id);
      if (obra.totalEpisodios != null && obra.totalEpisodios > 0 && unicos(meus) >= obra.totalEpisodios) {
        obra.status = 'completo';
      }

      // v7.6.0 — a aba `temporadas` é escrita ANTES da obra: se a criação
      // da aba falhar, o salvamento é bloqueado com erro claro e nada
      // muda na planilha.
      if (mapaNovo !== null) {
        await substituirTemporadas(sheets, spreadsheetId, obra.id, mapaNovo);
      }
      if (existente) {
        await gravarLinhaPorId(sheets, spreadsheetId, ABA_OBRAS, obra.id, linhaObra(obra));
      } else {
        await sheets.spreadsheets.values.append({
          spreadsheetId, range: `${ABA_OBRAS}!B2`, valueInputOption: 'USER_ENTERED',
          insertDataOption: 'INSERT_ROWS', requestBody: { values: [linhaObra(obra)] },
        });
      }
      // v7.3.0 — devolve a obra já no formato da tela (+ resumo) para o
      // front fundir no estado local sem baixar a planilha inteira.
      const mapaDepois = { ...mapaTemporadas };
      if (mapaNovo !== null) {
        if (Object.keys(mapaNovo).length) mapaDepois[obra.id] = mapaNovo;
        else mapaDepois[obra.id] = {}; // sem meta por temporada (não cair no fallback)
      }
      const obrasFinais = existente ? obras.map(o => (o.id === obra.id ? obra : o)) : [...obras, obra];
      if (!existente) await formatarTabelaInteira(sheets, spreadsheetId, obrasFinais, eps, mapaDepois);
      return res.status(200).json({ status: 'success', obra: obraParaTela(obra, eps, mapaDepois), resumo: resumoDe(obrasFinais, eps) });
    }

    // ---- marcar um episódio como assistido ----
    if (acao === 'marcarEp') {
      const obra = obras.find(o => o.id === dados.obraId);
      if (!obra) return res.status(404).json({ status: 'error', message: 'Obra não encontrada.' });

      const temporada = inteiro(dados.temporada) || 1;
      const episodio = inteiro(dados.episodio);
      if (temporada < 1) return res.status(400).json({ status: 'error', message: 'Temporada deve ser maior que zero.' });
      if (episodio <= 0) return res.status(400).json({ status: 'error', message: 'Informe o número do episódio.' });

      // Reassistir é permitido: cada exibição vira um registro novo.
      // Só bloqueia quando o episódio já foi registrado NESTA mesma data
      // (evita clique duplo acidental no mesmo dia).
      const meus = eps.filter(e => e.obraId === obra.id);
      const dataDoEp = dataISO(dados.data) || hojeISO();
      if (!dados.permitirRepetir &&
          meus.some(e => e.temporada === temporada && e.episodio === episodio && e.data === dataDoEp)) {
        return res.status(409).json({
          status: 'error',
          jaMarcado: true,
          message: `T${temporada}E${episodio} já foi anotado em ${dataDoEp}.`,
        });
      }

      const ep = {
        id: novoIdUnico('e', eps),
        obraId: obra.id,
        obraTitulo: obra.titulo,
        data: dataISO(dados.data) || hojeISO(),
        dataOriginal: dados.dataOriginal === undefined || dados.dataOriginal === null || dados.dataOriginal === ''
          ? '' : dataISO(dados.dataOriginal),
        temporada,
        episodio,
        nome: texto(dados.nome) || texto(dados.nomeEpisodio),
        nota: dados.nota === undefined || dados.nota === null || dados.nota === '' ? null : numeroOuNull(dados.nota),
        // v7.3.0: duracaoMin não é mais gravado (linhaEpisodio escreve '').
        // Segundos: do front, ou legado duracaoMin*60 para compatibilidade.
        duracaoSeg: dados.segundos === undefined || dados.segundos === null || dados.segundos === ''
          ? (inteiro(dados.duracaoMin) * 60) : inteiro(dados.segundos),
        plataforma: texto(dados.plataforma) || obra.plataforma,
        nomeOriginalEpisodio: texto(dados.nomeOriginalEpisodio),
      };
      if (!ep.duracaoSeg || ep.duracaoSeg < 1) return res.status(400).json({ status: 'error', message: 'Informe a duração do episódio.' });
      if (dados.dataOriginal && !ep.dataOriginal) return res.status(400).json({ status: 'error', message: 'Data original inválida.' });

      await sheets.spreadsheets.values.append({
        spreadsheetId, range: `${ABA_EPS}!B2`, valueInputOption: 'USER_ENTERED',
        insertDataOption: 'INSERT_ROWS', requestBody: { values: [linhaEpisodio(ep)] },
      });

      // v7.13.0: o episódio novo foi anexado no fim da aba, então a
      // posição dele é a maior linha existente + 1. Sem isso ele voltava
      // para o front com `ordem` vazia e a série não subia para primeiro
      // na ordem "últimos episódios assistidos" até recarregar a página.
      ep._linha = eps.reduce((maior, e) => Math.max(maior, e._linha || 0), 1) + 1;

      // status acompanha o progresso (episódios ÚNICOS; reassistidas não contam)
      const todos = [...meus, ep];
      const totalMeta = totalMetaDe(obra, mapaTemporadas);
      let novoStatus = obra.status;
      if (totalMeta != null && totalMeta > 0 && unicos(todos) >= totalMeta) novoStatus = 'completo';
      else if (obra.status === 'quero_ver') novoStatus = 'assistindo';
      if (novoStatus !== obra.status) {
        obra.status = novoStatus;
        await gravarLinhaPorId(sheets, spreadsheetId, ABA_OBRAS, obra.id, linhaObra(obra));
      }

      if (aplicarMetadados(obra, dados.metadadosObra)) {
        await gravarLinhaPorId(sheets, spreadsheetId, ABA_OBRAS, obra.id, linhaObra(obra));
      }
      const epsDepois = [...eps, ep];
      const obrasFinais = obras.map(o => (o.id === obra.id ? obra : o));
      await formatarTabelaInteira(sheets, spreadsheetId, obrasFinais, epsDepois, mapaTemporadas);
      return res.status(200).json({ status: 'success', episodio: ep, obra: obraParaTela(obra, epsDepois, mapaTemporadas), resumo: resumoDe(obrasFinais, epsDepois) });
    }

    // ---- editar um episódio já anotado ----
    if (acao === 'editarEp') {
      const ep = eps.find(e => e.id === dados.id);
      if (!ep) return res.status(404).json({ status: 'error', message: 'Registro não encontrado.' });

      const temporada = inteiro(dados.temporada) || ep.temporada;
      const episodio = inteiro(dados.episodio) || ep.episodio;
      const seg = dados.segundos === undefined || dados.segundos === null || dados.segundos === ''
        ? (inteiro(dados.duracaoMin) * 60 || ep.duracaoSeg)
        : inteiro(dados.segundos);
      const dataFinal = dataISO(dados.data) || ep.data;
      if (temporada < 1 || episodio < 1) return res.status(400).json({ status: 'error', message: 'Temporada e episódio devem ser maiores que zero.' });
      if (!seg || seg < 1) return res.status(400).json({ status: 'error', message: 'Informe a duração do episódio.' });
      // v7.3.0 — mesma trava do marcarEp: outro episódio da mesma obra com
      // o mesmo T/E na mesma data não pode ser criado pela edição.
      if (eps.some(e => e.id !== ep.id && e.obraId === ep.obraId && e.temporada === temporada && e.episodio === episodio && e.data === dataFinal)) {
        return res.status(409).json({ status: 'error', message: `T${temporada}E${episodio} já foi anotado em ${dataFinal}.` });
      }

      ep.temporada = temporada;
      ep.episodio = episodio;
      // v7.4.0: título derivado da obra (o valor gravado em obra_titulo é ignorado).
      const obraDoEp = obras.find(o => o.id === ep.obraId);
      if (obraDoEp) ep.obraTitulo = obraDoEp.titulo;
      ep.data = dataFinal;
      if (dados.dataOriginal !== undefined) {
        const novaOriginal = dados.dataOriginal === null || dados.dataOriginal === '' ? '' : dataISO(dados.dataOriginal);
        if (dados.dataOriginal && !novaOriginal) return res.status(400).json({ status: 'error', message: 'Data original inválida.' });
        ep.dataOriginal = novaOriginal;
      }
      ep.nome = dados.nome === undefined ? ep.nome : texto(dados.nome);
      if (dados.nomeOriginalEpisodio !== undefined) ep.nomeOriginalEpisodio = texto(dados.nomeOriginalEpisodio);
      ep.plataforma = dados.plataforma === undefined ? ep.plataforma : texto(dados.plataforma);
      ep.duracaoSeg = seg;
      // v7.3.0: duracaoMin não é mais gravado (linhaEpisodio escreve '').

      await gravarLinhaPorId(sheets, spreadsheetId, ABA_EPS, ep.id, linhaEpisodio(ep));
      const epsDepois = eps.map(e => (e.id === ep.id ? ep : e));
      const obra = obras.find(o => o.id === ep.obraId);
      const { _linha: _le, ...epLimpo } = ep;
      return res.status(200).json({ status: 'success', episodio: epLimpo, obra: obra ? obraParaTela(obra, epsDepois, mapaTemporadas) : null, resumo: resumoDe(obras, epsDepois) });
    }

    // v7.45.0 — atualizar títulos de vários episódios de uma vez
    if (acao === 'atualizarTitulos') {
      const itens = Array.isArray(dados.itens) ? dados.itens : [];
      if (!itens.length) return res.status(400).json({ status: 'error', message: 'Nenhum título para atualizar.' });
      let atualizados = 0;
      for (const item of itens) {
        const ep = eps.find(e => e.id === String(item.id));
        if (!ep) continue;
        if (item.nome !== undefined) ep.nome = texto(item.nome);
        if (item.nomeOriginalEpisodio !== undefined) ep.nomeOriginalEpisodio = texto(item.nomeOriginalEpisodio);
        await gravarLinhaPorId(sheets, spreadsheetId, ABA_EPS, ep.id, linhaEpisodio(ep));
        atualizados++;
      }
      const obra = obras.find(o => o.id === (eps.find(e => e.id === String(itens[0].id)) || {}).obraId);
      return res.status(200).json({ status: 'success', atualizados, obra: obra ? obraParaTela(obra, eps, mapaTemporadas) : null, resumo: resumoDe(obras, eps) });
    }

    // ---- desmarcar um episódio ----
    // v7.32.0 — mover a data de vários episódios de uma vez (dias +/−)
    if (acao === 'moverDatas') {
      const ids = Array.isArray(dados.ids) ? dados.ids.map(String) : [];
      const dias = inteiro(dados.dias);
      if (!ids.length) return res.status(400).json({ status: 'error', message: 'Selecione ao menos um episódio.' });
      if (!dias || dias < -365 || dias > 365) return res.status(400).json({ status: 'error', message: 'Informe quantos dias mover (de -365 a 365, sem zero).' });
      const alvo = eps.filter(e => ids.includes(e.id));
      if (!alvo.length) return res.status(404).json({ status: 'error', message: 'Nenhum episódio encontrado.' });
      for (const ep of alvo) {
        const d = new Date(ep.data + 'T12:00:00');
        d.setDate(d.getDate() + dias);
        ep.data = d.toISOString().slice(0, 10);
        await gravarLinhaPorId(sheets, spreadsheetId, ABA_EPS, ep.id, linhaEpisodio(ep));
      }
      const obra = obras.find(o => o.id === alvo[0].obraId);
      return res.status(200).json({ status: 'success', obra: obra ? obraParaTela(obra, eps, mapaTemporadas) : null, resumo: resumoDe(obras, eps), movidos: alvo.length });
    }

    if (acao === 'excluirObra') {
      const obra = obras.find(o => o.id === dados.id);
      if (!obra) return res.status(404).json({ status: 'error', message: 'Obra não encontrada.' });
      const epsObra = eps.filter(e => e.obraId === obra.id);
      if (epsObra.length) await apagarLinhas(sheets, spreadsheetId, ABA_EPS, epsObra.map(e => e._linha));
      await substituirTemporadas(sheets, spreadsheetId, obra.id, {});
      await apagarPorId(sheets, spreadsheetId, ABA_OBRAS, obra.id);
      const obrasFinais = obras.filter(o => o.id !== obra.id);
      const epsFinais = eps.filter(e => e.obraId !== obra.id);
      return res.status(200).json({ status: 'success', obra: null, excluida: obra.id, resumo: resumoDe(obrasFinais, epsFinais) });
    }

    if (acao === 'desmarcarEp') {
      const ep = eps.find(e => e.id === dados.id);
      if (!ep) return res.status(404).json({ status: 'error', message: 'Registro não encontrado.' });
      await apagarPorId(sheets, spreadsheetId, ABA_EPS, ep.id);

      const obra = obras.find(o => o.id === ep.obraId);
      if (obra) {
        const restantes = eps.filter(e => e.obraId === obra.id && e.id !== ep.id);
        const totalMeta = totalMetaDe(obra, mapaTemporadas);
        if (obra.status === 'completo' && (totalMeta == null || unicos(restantes) < totalMeta)) {
          obra.status = 'assistindo';
            await gravarLinhaPorId(sheets, spreadsheetId, ABA_OBRAS, obra.id, linhaObra(obra));
        }
      }
      const epsDepois = eps.filter(e => e.id !== ep.id);
      const obrasFinais = obra ? obras.map(o => (o.id === obra.id ? obra : o)) : obras;
      return res.status(200).json({ status: 'success', obra: obra ? obraParaTela(obra, epsDepois, mapaTemporadas) : null, resumo: resumoDe(obrasFinais, epsDepois) });
    }

    // ---- formatar bordas da planilha (v7.14.0, fase de teste) ----
    // Modelo do dono, o mesmo já usado na API da limpeza:
    //   externa   -> MEDIA (SOLID_MEDIUM), preta
    //   interna   -> FINA (SOLID), laranja
    //   cabecalho -> FINA (SOLID), preta (interna e embaixo)
    // No modal ele pode trocar espessura/cor de cada parte ou não
    // aplicar a parte; estilo NONE remove a borda daquela parte.
    // Ordem: externa -> interna do corpo -> cabecalho por ultimo,
    // sobrescrevendo a interna na faixa do cabecalho.
    if (acao === 'formatarPlanilha') {
      const ESTILOS = ['NONE', 'DOTTED', 'DASHED', 'SOLID', 'SOLID_MEDIUM', 'SOLID_THICK', 'DOUBLE'];
      const parteBorda = (parte) => {
        if (!parte || !parte.aplicar) return null;
        const estilo = ESTILOS.includes(parte.estilo) ? parte.estilo : 'SOLID';
        const m = /^#([0-9a-f]{6})$/i.exec(texto(parte.cor));
        const cor = m ? {
          red: parseInt(m[1].slice(0, 2), 16) / 255,
          green: parseInt(m[1].slice(2, 4), 16) / 255,
          blue: parseInt(m[1].slice(4, 6), 16) / 255,
        } : { red: 0, green: 0, blue: 0 };
        return { style: estilo, color: cor };
      };
      const entrada = dados.bordas || {};
      const bordaExterna = parteBorda(entrada.externa);
      const bordaInterna = parteBorda(entrada.interna);
      const bordaCabecalho = parteBorda(entrada.cabecalho);

      // v7.15.0: fundo, cor do texto e alinhamento (fase de teste).
      // Padrao do modelo: fundo so do cabecalho (cinza da limpeza),
      // texto do cabecalho branco em negrito, tudo centralizado e as
      // colunas de titulo a esquerda.
      const corDe = (parte) => {
        if (!parte || !parte.aplicar) return null;
        const m = /^#([0-9a-f]{6})$/i.exec(texto(parte.cor));
        if (!m) return null;
        return {
          red: parseInt(m[1].slice(0, 2), 16) / 255,
          green: parseInt(m[1].slice(2, 4), 16) / 255,
          blue: parseInt(m[1].slice(4, 6), 16) / 255,
        };
      };
      const fundoCab = corDe((dados.fundo || {}).cabecalho);
      const fundoCorpo = corDe((dados.fundo || {}).corpo);
      const textoCab = corDe((dados.texto || {}).cabecalho);
      const textoCorpo = corDe((dados.texto || {}).corpo);
      const alinhDe = (parte) => {
        const H = ['LEFT', 'CENTER', 'RIGHT'];
        const V = ['TOP', 'MIDDLE', 'BOTTOM'];
        if (!parte) return null;
        return {
          h: H.includes(parte.h) ? parte.h : 'CENTER',
          v: V.includes(parte.v) ? parte.v : 'MIDDLE',
        };
      };
      const alinhCab = alinhDe((dados.alinhamento || {}).cabecalho);
      const alinhCorpo = alinhDe((dados.alinhamento || {}).corpo);

      const meta = await sheets.spreadsheets.get({ spreadsheetId });
      const idDaAba = {};
      (meta.data.sheets || []).forEach(sh => {
        if (sh.properties) idDaAba[sh.properties.title] = sh.properties.sheetId;
      });
      const linhasTemporadas = Object.values(mapaTemporadas || {})
        .reduce((soma, porTemp) => soma + Object.keys(porTemp || {}).length, 0);
      const tabelas = [
        { aba: ABA_OBRAS, linhas: obras.length + 1, colunas: OBRAS_COLS.length, titulos: [2, 3] },
        { aba: ABA_EPS, linhas: eps.length + 1, colunas: EPS_COLS.length, titulos: [2, 7] },
        { aba: ABA_TEMPORADAS, linhas: linhasTemporadas + 1, colunas: TEMPORADAS_COLS.length, titulos: [] },
      ];

      const requests = [];
      tabelas.forEach(t => {
        const sheetId = idDaAba[t.aba];
        if (sheetId === undefined) return;
        // v7.16.0: tabela a partir do B2 (linha 1 e coluna A livres).
        const faixa = {
          sheetId, startRowIndex: 1, endRowIndex: t.linhas + 1,
          startColumnIndex: 1, endColumnIndex: t.colunas + 1,
        };
        if (bordaExterna) {
          requests.push({ updateBorders: {
            range: faixa,
            top: bordaExterna, bottom: bordaExterna,
            left: bordaExterna, right: bordaExterna,
          } });
        }
        if (bordaInterna && t.linhas > 1) {
          requests.push({ updateBorders: {
            range: { ...faixa, startRowIndex: 2 },
            innerHorizontal: bordaInterna, innerVertical: bordaInterna,
          } });
        }
        if (bordaCabecalho) {
          requests.push({ updateBorders: {
            range: { ...faixa, endRowIndex: 2 },
            bottom: bordaCabecalho, innerVertical: bordaCabecalho,
          } });
        }

        // Fundo + texto + alinhamento, cabecalho e corpo separados.
        const formatoFaixa = (fundo, textoCor, alinh, negrito) => {
          const fmt = {};
          const campos = [];
          if (fundo) { fmt.backgroundColor = fundo; campos.push('userEnteredFormat.backgroundColor'); }
          if (textoCor) {
            fmt.textFormat = { foregroundColor: textoCor, bold: !!negrito };
            campos.push('userEnteredFormat.textFormat.foregroundColor', 'userEnteredFormat.textFormat.bold');
          }
          if (alinh) {
            fmt.horizontalAlignment = alinh.h;
            fmt.verticalAlignment = alinh.v;
            campos.push('userEnteredFormat.horizontalAlignment', 'userEnteredFormat.verticalAlignment');
          }
          return campos.length ? { fmt, campos: campos.join(',') } : null;
        };
        const fmtCab = formatoFaixa(fundoCab, textoCab, alinhCab, true);
        if (fmtCab) {
          requests.push({ repeatCell: {
            range: { ...faixa, endRowIndex: 2 },
            cell: { userEnteredFormat: fmtCab.fmt },
            fields: fmtCab.campos,
          } });
        }
        if (t.linhas > 1) {
          const fmtCorpo = formatoFaixa(fundoCorpo, textoCorpo, alinhCorpo, false);
          if (fmtCorpo) {
            requests.push({ repeatCell: {
              range: { ...faixa, startRowIndex: 2 },
              cell: { userEnteredFormat: fmtCorpo.fmt },
              fields: fmtCorpo.campos,
            } });
            // Colunas de titulo a esquerda, por cima do alinhamento do corpo.
            if (alinhCorpo) {
              t.titulos.forEach(col => {
                requests.push({ repeatCell: {
                  range: { sheetId, startRowIndex: 2, endRowIndex: t.linhas + 1, startColumnIndex: col + 1, endColumnIndex: col + 2 },
                  cell: { userEnteredFormat: { horizontalAlignment: 'LEFT' } },
                  fields: 'userEnteredFormat.horizontalAlignment',
                } });
              });
            }
          }
        }
      });
      if (requests.length) {
        await sheets.spreadsheets.batchUpdate({ spreadsheetId, requestBody: { requests } });
      }

      // Largura das colunas (teste): autofit pela coluna inteira + folga.
      // Colunas da tabela (a partir da B); a coluna A vazia nao mexe.
      const larguraCfg = dados.largura || {};
      if (larguraCfg.aplicar) {
        let folgaPct = parseFloat(larguraCfg.folgaPct);
        if (!Number.isFinite(folgaPct)) folgaPct = 5;
        folgaPct = Math.min(100, Math.max(0, folgaPct));
        for (const t of tabelas) {
          const sheetId = idDaAba[t.aba];
          if (sheetId === undefined) continue;
          await autoajustarColunas(sheets, spreadsheetId, sheetId, 1, t.colunas + 1, folgaPct / 100);
        }
      }
      return res.status(200).json({ status: 'success' });
    }

    return res.status(400).json({ status: 'error', message: 'Ação desconhecida.' });
  } catch (e) {
    console.error('[assistidos]', e);
    const st = e && Number.isFinite(e.status) ? e.status : 500;
    return res.status(st).json({ status: 'error', message: e && e.message ? e.message : 'Erro interno.' });
  }
}
