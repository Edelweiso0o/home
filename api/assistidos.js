import { google } from 'googleapis';

// =====================================================================
// API do painel "Assistidos" — diário de séries, filmes e animes
//
// Planilha REAL e EXCLUSIVA: "Assistidos — Diário"
//   variável: SPREADSHEET_ID_ASSISTIDOS  (exatamente esse nome — já existe
//             no Vercel; sem fallback para nenhuma outra variável)
// Abas REAIS (minúsculas, já existentes — esta API NÃO cria aba nenhuma):
//
//   obras:      id | tipo | titulo | titulo_original | ano | plataforma |
//               total_episodios | status | nota | comentario |
//               criado_em | atualizado_em | temporadas | ep_por_temporada
//
//   episodios:  id | obra_id | obra_titulo | data_assistido | data_original |
//               temporada | episodio | nome_episodio | duracao_min | plataforma
//
// O progresso NÃO fica numa coluna: ele é contado pelos registros de
// "episodios" de cada obra. Nada aqui apaga ou reescreve dados que não
// sejam a linha que a própria ação pediu para mudar.
// =====================================================================

const ABA_OBRAS = 'obras';
const ABA_EPS = 'episodios';

// Colunas reais das abas (1-based, na ordem da planilha)
const OBRAS_COLS = [
  'id', 'tipo', 'titulo', 'titulo_original', 'ano', 'plataforma',
  'total_episodios', 'status', 'nota', 'comentario', 'criado_em', 'atualizado_em',
  'temporadas', 'ep_por_temporada', // M e N (13ª e 14ª) — meta por temporada
];
const EPS_COLS = [
  'id', 'obra_id', 'obra_titulo', 'data_assistido', 'data_original',
  'temporada', 'episodio', 'nome_episodio', 'duracao_min', 'plataforma',
  'duracao_seg', // coluna K (11ª) — o id é a 1ª
];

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
// #  dono. Se a variável faltar, a API falha com erro claro — nunca    #
// #  cai em outra planilha.                                            #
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
const ALFABETO_ID = 'abcdefghjkmnpqrstuvwxyz23456789';
function gerarId(prefixo) {
  let s = '';
  if (typeof globalThis !== 'undefined' && globalThis.crypto && typeof globalThis.crypto.getRandomValues === 'function') {
    const buf = new Uint8Array(6);
    globalThis.crypto.getRandomValues(buf);
    for (const b of buf) s += ALFABETO_ID[b % ALFABETO_ID.length];
  } else {
    for (let i = 0; i < 6; i++) s += ALFABETO_ID[Math.floor(Math.random() * ALFABETO_ID.length)];
  }
  return `${prefixo}-${s}`;
}
// Gera um id único contra os registros já lidos; até 10 tentativas.
function novoIdUnico(prefixo, existentes) {
  const ids = new Set((existentes || []).map(x => String(x.id)));
  for (let t = 0; t < 10; t++) {
    const id = gerarId(prefixo);
    if (!ids.has(id)) return id;
  }
  throw new Error('Não foi possível gerar um id único.');
}

// ------------------------------------------------------------ leitura

async function lerObras(sheets, spreadsheetId) {
  const r = await sheets.spreadsheets.values.get({ spreadsheetId, range: `${ABA_OBRAS}!A2:N` });
  return (r.data.values || []).map((row, i) => ({
    _linha: i + 2,
    id: texto(row[0]),
    tipo: texto(row[1]) || 'serie',
    titulo: texto(row[2]),
    tituloOriginal: texto(row[3]),
    ano: texto(row[4]),
    plataforma: texto(row[5]),
    totalEpisodios: texto(row[6]) === '' ? null : inteiro(row[6]),
    status: texto(row[7]) || 'assistindo',
    nota: numeroOuNull(row[8]),
    comentario: texto(row[9]),
    criadoEm: texto(row[10]),
    atualizadoEm: texto(row[11]),
    temporadas: texto(row[12]) === '' ? null : inteiro(row[12]),
    epPorTemporada: texto(row[13]) === '' ? null : inteiro(row[13]),
  })).filter(o => o.id || o.titulo);
}

async function lerEpisodios(sheets, spreadsheetId) {
  const r = await sheets.spreadsheets.values.get({ spreadsheetId, range: `${ABA_EPS}!A2:L` });
  return (r.data.values || []).map((row, i) => ({
    _linha: i + 2,
    id: texto(row[0]),
    obraId: texto(row[1]),
    obraTitulo: texto(row[2]),
    data: dataISO(row[3]),
    dataOriginal: texto(row[4]),
    temporada: inteiro(row[5]) || 1,
    episodio: inteiro(row[6]),
    nome: texto(row[7]),
    duracaoMin: inteiro(row[8]),
    plataforma: texto(row[9]),
    duracaoSeg: inteiro(row[10]),
  })).filter(e => e.id && e.obraId);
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
      case 'comentario': return o.comentario;
      case 'criado_em': return o.criadoEm;
      case 'atualizado_em': return o.atualizadoEm;
      case 'temporadas': return o.temporadas == null ? '' : String(o.temporadas);
      case 'ep_por_temporada': return o.epPorTemporada == null ? '' : String(o.epPorTemporada);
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
      case 'data_original': return e.dataOriginal;
      case 'temporada': return String(e.temporada);
      case 'episodio': return String(e.episodio);
      case 'nome_episodio': return e.nome;
      case 'duracao_min': return ''; // v7.3.0: duracao_min não é mais gravado
      case 'plataforma': return e.plataforma;
      case 'duracao_seg': return e.duracaoSeg ? String(e.duracaoSeg) : '';
      default: return '';
    }
  });
}

// v7.4.0 — localiza a linha pelo id NA HORA de escrever/apagar: lê a
// coluna A da aba e devolve o número da linha onde o id está agora
// (ou null se não achar). Nada mais escreve/apaga pelo _linha guardado
// na leitura inicial — a planilha pode ter sido reordenada no meio.
async function localizarLinha(sheets, spreadsheetId, aba, id) {
  const r = await sheets.spreadsheets.values.get({ spreadsheetId, range: `${aba}!A2:A` });
  const valores = r.data.values || [];
  for (let i = 0; i < valores.length; i++) {
    if (texto(valores[i] && valores[i][0]) === String(id)) return i + 2;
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
    range: `${aba}!A${linha}:${colLetra(valores.length)}${linha}`,
    valueInputOption: 'USER_ENTERED',
    requestBody: { values: [valores] },
  });
}

// Apaga as linhas informadas (números reais da planilha, 1 = cabeçalho).
async function apagarLinhas(sheets, spreadsheetId, aba, linhas) {
  const nums = [...new Set(linhas)].filter(n => n > 1).sort((a, b) => b - a);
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
// v7.3.0 — meta derivada: temporadas × episódios por temporada.
// Sem os dois, sem meta (null).
function totalDerivado(temporadas, epPorTemporada) {
  const t = temporadas == null ? 0 : inteiro(temporadas);
  const e = epPorTemporada == null ? 0 : inteiro(epPorTemporada);
  return (t > 0 && e > 0) ? t * e : null;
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
  const minutos = eps.reduce((s, e) => s + Math.round(segDe(e) / 60), 0);
  const mesAtual = hojeISO().slice(0, 7);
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
function obraParaTela(o, eps) {
  const meus = eps.filter(e => e.obraId === o.id)
    .sort((a, b) => (a.temporada - b.temporada) || (a.episodio - b.episodio) || String(a.data).localeCompare(String(b.data)));
  const total = totalDerivado(o.temporadas, o.epPorTemporada);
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
    comentario: limpa.comentario,
    nota: limpa.nota,
    criadoEm: limpa.criadoEm,
    atualizadoEm: limpa.atualizadoEm,
    totalEpisodios: total,
    epTotal: total,
    temporadas: limpa.temporadas,
    epPorTemporada: limpa.epPorTemporada,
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
      minutos: e.duracaoMin,
      ano: limpa.ano,
      nota: e.nota,
      comentario: e.comentario,
    })),
  };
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

  const chaveEsperada = process.env.API_KEY;
  if (chaveEsperada && req.headers['x-api-key'] !== chaveEsperada) {
    return res.status(401).json({ status: 'error', message: 'Não autorizado. Chave de acesso inválida.' });
  }

  try {
    const auth = getAuth();
    const sheets = google.sheets({ version: 'v4', auth });
    const spreadsheetId = idPlanilha();

    if (req.method === 'GET') {
      const [obras, eps] = await Promise.all([
        lerObras(sheets, spreadsheetId),
        lerEpisodios(sheets, spreadsheetId),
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
        obras: obrasF.map(o => obraParaTela(o, epsF)),
        resumo: resumoDe(obrasF, epsF),
      });
    }

    if (req.method !== 'POST') {
      return res.status(405).json({ status: 'error', message: 'Método não permitido.' });
    }

    const dados = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const acao = dados.acao;

    const [obras, eps] = await Promise.all([
      lerObras(sheets, spreadsheetId),
      lerEpisodios(sheets, spreadsheetId),
    ]);

    // ---- salvar / editar obra ----
    if (acao === 'salvarObra') {
      const entrada = dados.obra || {};
      const titulo = texto(entrada.titulo);
      if (!titulo) return res.status(400).json({ status: 'error', message: 'Informe o título.' });

      const existente = entrada.id ? obras.find(o => o.id === entrada.id) : null;

      // v7.3.0 — validação no servidor.
      const anoNum = entrada.ano === '' || entrada.ano === null || entrada.ano === undefined ? null : inteiro(entrada.ano);
      if (anoNum !== null && (anoNum < 1900 || anoNum > 2100)) return res.status(400).json({ status: 'error', message: 'Ano deve estar entre 1900 e 2100.' });
      const notaNum = entrada.nota === '' || entrada.nota === null || entrada.nota === undefined ? null : numeroOuNull(entrada.nota);
      if (notaNum !== null && (notaNum < 1 || notaNum > 5)) return res.status(400).json({ status: 'error', message: 'Nota deve estar entre 1 e 5.' });
      for (const campo of ['temporadas', 'epPorTemporada']) {
        const v = entrada[campo];
        if (v !== '' && v !== null && v !== undefined && inteiro(v) < 0) return res.status(400).json({ status: 'error', message: 'Temporadas e episódios por temporada não podem ser negativos.' });
      }
      // v7.3.0 — obra duplicada: título normalizado igual ao de OUTRA obra.
      if (obras.some(o => o.id !== (existente ? existente.id : '') && normalizarTitulo(o.titulo) === normalizarTitulo(titulo))) {
        return res.status(409).json({ status: 'error', message: `Já existe uma obra com o título "${titulo}".` });
      }
      // v7.3.0 — meta derivada (o front não envia mais epTotal).
      const temporadasFinal = entrada.temporadas === null || entrada.temporadas === '' || entrada.temporadas === undefined
        ? (existente ? existente.temporadas : null) : inteiro(entrada.temporadas);
      const epPorTemporadaFinal = entrada.epPorTemporada === null || entrada.epPorTemporada === '' || entrada.epPorTemporada === undefined
        ? (existente ? existente.epPorTemporada : null) : inteiro(entrada.epPorTemporada);

      const obra = {
        id: existente ? existente.id : novoIdUnico('o', obras),
        tipo: TIPOS.includes(entrada.tipo) ? entrada.tipo : (existente ? existente.tipo : 'serie'),
        titulo,
        tituloOriginal: entrada.tituloOriginal !== undefined ? texto(entrada.tituloOriginal) : (existente ? existente.tituloOriginal : ''),
        ano: entrada.ano !== undefined ? texto(entrada.ano) : (existente ? existente.ano : ''),
        plataforma: entrada.plataforma !== undefined ? texto(entrada.plataforma) : (existente ? existente.plataforma : ''),
        totalEpisodios: totalDerivado(temporadasFinal, epPorTemporadaFinal),
        temporadas: temporadasFinal,
        epPorTemporada: epPorTemporadaFinal,
        status: STATUS.includes(entrada.status) ? entrada.status : (existente ? existente.status : 'assistindo'),
        nota: entrada.nota === undefined ? (existente ? existente.nota : null) : numeroOuNull(entrada.nota),
        comentario: entrada.comentario !== undefined ? texto(entrada.comentario) : (existente ? existente.comentario : ''),
        criadoEm: existente ? existente.criadoEm : hojeISO(),
        atualizadoEm: agoraISO(),
      };

      // Completa sozinho quando todos os episódios ÚNICOS já foram vistos.
      const meus = eps.filter(e => e.obraId === obra.id);
      if (obra.totalEpisodios != null && obra.totalEpisodios > 0 && unicos(meus) >= obra.totalEpisodios) {
        obra.status = 'completo';
      }

      if (existente) {
        await gravarLinhaPorId(sheets, spreadsheetId, ABA_OBRAS, obra.id, linhaObra(obra));
      } else {
        await sheets.spreadsheets.values.append({
          spreadsheetId, range: `${ABA_OBRAS}!A1`, valueInputOption: 'USER_ENTERED',
          insertDataOption: 'INSERT_ROWS', requestBody: { values: [linhaObra(obra)] },
        });
      }
      // v7.3.0 — devolve a obra já no formato da tela (+ resumo) para o
      // front fundir no estado local sem baixar a planilha inteira.
      const obrasFinais = existente ? obras.map(o => (o.id === obra.id ? obra : o)) : [...obras, obra];
      return res.status(200).json({ status: 'success', obra: obraParaTela(obra, eps), resumo: resumoDe(obrasFinais, eps) });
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
        dataOriginal: '',
        temporada,
        episodio,
        nome: texto(dados.nome) || texto(dados.nomeEpisodio),
        nota: dados.nota === undefined || dados.nota === null || dados.nota === '' ? null : numeroOuNull(dados.nota),
        comentario: texto(dados.comentario),
        // v7.3.0: duracaoMin não é mais gravado (linhaEpisodio escreve '').
        // Segundos: do front, ou legado duracaoMin*60 para compatibilidade.
        duracaoSeg: dados.segundos === undefined || dados.segundos === null || dados.segundos === ''
          ? (inteiro(dados.duracaoMin) * 60) : inteiro(dados.segundos),
        plataforma: texto(dados.plataforma) || obra.plataforma,
      };
      if (!ep.duracaoSeg || ep.duracaoSeg < 1) return res.status(400).json({ status: 'error', message: 'Informe a duração do episódio.' });

      await sheets.spreadsheets.values.append({
        spreadsheetId, range: `${ABA_EPS}!A1`, valueInputOption: 'USER_ENTERED',
        insertDataOption: 'INSERT_ROWS', requestBody: { values: [linhaEpisodio(ep)] },
      });

      // status acompanha o progresso (episódios ÚNICOS; reassistidas não contam)
      const todos = [...meus, ep];
      const totalMeta = totalDerivado(obra.temporadas, obra.epPorTemporada);
      let novoStatus = obra.status;
      if (totalMeta != null && totalMeta > 0 && unicos(todos) >= totalMeta) novoStatus = 'completo';
      else if (obra.status === 'quero_ver') novoStatus = 'assistindo';
      if (novoStatus !== obra.status) {
        obra.status = novoStatus;
        obra.atualizadoEm = agoraISO();
        await gravarLinhaPorId(sheets, spreadsheetId, ABA_OBRAS, obra.id, linhaObra(obra));
      }

      const epsDepois = [...eps, ep];
      const obrasFinais = obras.map(o => (o.id === obra.id ? obra : o));
      return res.status(200).json({ status: 'success', episodio: ep, obra: obraParaTela(obra, epsDepois), resumo: resumoDe(obrasFinais, epsDepois) });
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
      ep.nome = dados.nome === undefined ? ep.nome : texto(dados.nome);
      ep.plataforma = dados.plataforma === undefined ? ep.plataforma : texto(dados.plataforma);
      ep.duracaoSeg = seg;
      // v7.3.0: duracaoMin não é mais gravado (linhaEpisodio escreve '').

      await gravarLinhaPorId(sheets, spreadsheetId, ABA_EPS, ep.id, linhaEpisodio(ep));
      const epsDepois = eps.map(e => (e.id === ep.id ? ep : e));
      const obra = obras.find(o => o.id === ep.obraId);
      const { _linha: _le, ...epLimpo } = ep;
      return res.status(200).json({ status: 'success', episodio: epLimpo, obra: obra ? obraParaTela(obra, epsDepois) : null, resumo: resumoDe(obras, epsDepois) });
    }

    // ---- desmarcar um episódio ----
    if (acao === 'desmarcarEp') {
      const ep = eps.find(e => e.id === dados.id);
      if (!ep) return res.status(404).json({ status: 'error', message: 'Registro não encontrado.' });
      await apagarPorId(sheets, spreadsheetId, ABA_EPS, ep.id);

      const obra = obras.find(o => o.id === ep.obraId);
      if (obra) {
        const restantes = eps.filter(e => e.obraId === obra.id && e.id !== ep.id);
        const totalMeta = totalDerivado(obra.temporadas, obra.epPorTemporada);
        if (obra.status === 'completo' && (totalMeta == null || unicos(restantes) < totalMeta)) {
          obra.status = 'assistindo';
          obra.atualizadoEm = agoraISO();
          await gravarLinhaPorId(sheets, spreadsheetId, ABA_OBRAS, obra.id, linhaObra(obra));
        }
      }
      const epsDepois = eps.filter(e => e.id !== ep.id);
      const obrasFinais = obra ? obras.map(o => (o.id === obra.id ? obra : o)) : obras;
      return res.status(200).json({ status: 'success', obra: obra ? obraParaTela(obra, epsDepois) : null, resumo: resumoDe(obrasFinais, epsDepois) });
    }

    return res.status(400).json({ status: 'error', message: 'Ação desconhecida.' });
  } catch (e) {
    console.error('[assistidos]', e);
    const st = e && Number.isFinite(e.status) ? e.status : 500;
    return res.status(st).json({ status: 'error', message: e && e.message ? e.message : 'Erro interno.' });
  }
}
