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

// Ids no formato já usado na planilha: o001, o014, e00001...
function novoIdObra(existentes) {
  let maior = 0;
  existentes.forEach(o => {
    const m = String(o.id).match(/^o(\d+)$/i);
    if (m) maior = Math.max(maior, parseInt(m[1], 10));
  });
  return 'o' + String(maior + 1).padStart(3, '0');
}

function novoIdEpisodio(existentes) {
  let maior = 0;
  existentes.forEach(e => {
    const m = String(e.id).match(/^e(\d+)$/i);
    if (m) maior = Math.max(maior, parseInt(m[1], 10));
  });
  return 'e' + String(maior + 1).padStart(5, '0');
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
      case 'obra_titulo': return e.obraTitulo;
      case 'data_assistido': return e.data;
      case 'data_original': return e.dataOriginal;
      case 'temporada': return String(e.temporada);
      case 'episodio': return String(e.episodio);
      case 'nome_episodio': return e.nome;
      case 'duracao_min': return e.duracaoMin ? String(e.duracaoMin) : '';
      case 'plataforma': return e.plataforma;
      case 'duracao_seg': return e.duracaoSeg ? String(e.duracaoSeg) : '';
      default: return '';
    }
  });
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

// Progresso = registros da obra. "episodio atual" quando o total não é
// conhecido é o maior episódio visto na temporada corrente.
function progressoDaObra(obra, eps) {
  const vistos = eps.length;
  const porPosicao = obra.totalEpisodios != null && obra.totalEpisodios > 0;
  const maiorEp = eps.reduce((m, e) => (e.temporada === (obra.temporada || 0) && e.episodio > m ? e.episodio : m), 0);
  return { vistos, epAtual: porPosicao ? vistos : Math.max(maiorEp, 0) };
}

function minutosDe(obra, eps) {
  return eps.reduce((soma, e) => soma + (e.duracaoSeg ? Math.round(e.duracaoSeg / 60) : (e.duracaoMin || 0)), 0);
}

function resumoDe(obras, eps) {
  const minutos = eps.reduce((s, e) => s + (e.duracaoMin || 0), 0);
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
  const prog = progressoDaObra(o, meus);
  const ultimaTemp = meus.length ? meus[meus.length - 1].temporada : 0;
  const duracaoMedia = meus.length
    ? Math.round(meus.reduce((s, e) => s + (e.duracaoMin || 0), 0) / meus.filter(e => e.duracaoMin).length || 0)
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
    totalEpisodios: limpa.totalEpisodios,
    epTotal: limpa.totalEpisodios,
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
      obraTitulo: e.obraTitulo,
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
      return res.status(200).json({
        status: 'success',
        obras: obras.map(o => obraParaTela(o, eps)),
        resumo: resumoDe(obras, eps),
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

      const obra = {
        id: existente ? existente.id : novoIdObra(obras),
        tipo: TIPOS.includes(entrada.tipo) ? entrada.tipo : (existente ? existente.tipo : 'serie'),
        titulo,
        tituloOriginal: entrada.tituloOriginal !== undefined ? texto(entrada.tituloOriginal) : (existente ? existente.tituloOriginal : ''),
        ano: entrada.ano !== undefined ? texto(entrada.ano) : (existente ? existente.ano : ''),
        plataforma: entrada.plataforma !== undefined ? texto(entrada.plataforma) : (existente ? existente.plataforma : ''),
        totalEpisodios: entrada.epTotal === null || entrada.epTotal === '' || entrada.epTotal === undefined
          ? (existente ? existente.totalEpisodios : null)
          : inteiro(entrada.epTotal),
        temporadas: entrada.temporadas === null || entrada.temporadas === '' || entrada.temporadas === undefined
          ? (existente ? existente.temporadas : null)
          : inteiro(entrada.temporadas),
        epPorTemporada: entrada.epPorTemporada === null || entrada.epPorTemporada === '' || entrada.epPorTemporada === undefined
          ? (existente ? existente.epPorTemporada : null)
          : inteiro(entrada.epPorTemporada),
        status: STATUS.includes(entrada.status) ? entrada.status : (existente ? existente.status : 'assistindo'),
        nota: entrada.nota === undefined ? (existente ? existente.nota : null) : numeroOuNull(entrada.nota),
        comentario: entrada.comentario !== undefined ? texto(entrada.comentario) : (existente ? existente.comentario : ''),
        criadoEm: existente ? existente.criadoEm : hojeISO(),
        atualizadoEm: agoraISO(),
      };

      // Completa sozinho quando todos os episódios já foram vistos.
      const meus = eps.filter(e => e.obraId === obra.id);
      if (obra.totalEpisodios != null && obra.totalEpisodios > 0 && meus.length >= obra.totalEpisodios) {
        obra.status = 'completo';
      }

      if (existente) {
        await gravarLinha(sheets, spreadsheetId, ABA_OBRAS, existente._linha, linhaObra(obra));
      } else {
        await sheets.spreadsheets.values.append({
          spreadsheetId, range: `${ABA_OBRAS}!A1`, valueInputOption: 'USER_ENTERED',
          insertDataOption: 'INSERT_ROWS', requestBody: { values: [linhaObra(obra)] },
        });
      }
      return res.status(200).json({ status: 'success', obra });
    }

    // ---- marcar um episódio como assistido ----
    if (acao === 'marcarEp') {
      const obra = obras.find(o => o.id === dados.obraId);
      if (!obra) return res.status(404).json({ status: 'error', message: 'Obra não encontrada.' });

      const temporada = inteiro(dados.temporada) || 1;
      const episodio = inteiro(dados.episodio);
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
        id: novoIdEpisodio(eps),
        obraId: obra.id,
        obraTitulo: obra.titulo,
        data: dataISO(dados.data) || hojeISO(),
        dataOriginal: '',
        temporada,
        episodio,
        nome: texto(dados.nome) || texto(dados.nomeEpisodio),
        nota: dados.nota === undefined || dados.nota === null || dados.nota === '' ? null : numeroOuNull(dados.nota),
        comentario: texto(dados.comentario),
        duracaoSeg: dados.segundos === undefined || dados.segundos === null || dados.segundos === ''
          ? (inteiro(dados.duracaoMin) * 60) : inteiro(dados.segundos),
        duracaoMin: dados.segundos !== undefined && dados.segundos !== null && dados.segundos !== ''
          ? Math.round(inteiro(dados.segundos) / 60)
          : (dados.minutos === undefined || dados.minutos === null || dados.minutos === ''
              ? (inteiro(dados.duracaoMin) || 0) : inteiro(dados.minutos)),
        plataforma: texto(dados.plataforma) || obra.plataforma,
      };

      await sheets.spreadsheets.values.append({
        spreadsheetId, range: `${ABA_EPS}!A1`, valueInputOption: 'USER_ENTERED',
        insertDataOption: 'INSERT_ROWS', requestBody: { values: [linhaEpisodio(ep)] },
      });

      // status acompanha o progresso (sem inventar coluna de episódio atual)
      const todos = [...meus, ep];
      let novoStatus = obra.status;
      if (obra.totalEpisodios != null && obra.totalEpisodios > 0 && todos.length >= obra.totalEpisodios) novoStatus = 'completo';
      else if (obra.status === 'quero_ver') novoStatus = 'assistindo';
      if (novoStatus !== obra.status) {
        obra.status = novoStatus;
        obra.atualizadoEm = agoraISO();
        await gravarLinha(sheets, spreadsheetId, ABA_OBRAS, obra._linha, linhaObra(obra));
      }

      const { _linha: _l, ...obraLimpa } = obra;
      return res.status(200).json({ status: 'success', episodio: ep, obra: obraLimpa });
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

      ep.temporada = temporada;
      ep.episodio = episodio;
      ep.data = dataISO(dados.data) || ep.data;
      ep.nome = dados.nome === undefined ? ep.nome : texto(dados.nome);
      ep.plataforma = dados.plataforma === undefined ? ep.plataforma : texto(dados.plataforma);
      ep.duracaoSeg = seg;
      ep.duracaoMin = Math.round(seg / 60);

      await gravarLinha(sheets, spreadsheetId, ABA_EPS, ep._linha, linhaEpisodio(ep));
      const { _linha: _le, ...epLimpo } = ep;
      return res.status(200).json({ status: 'success', episodio: epLimpo });
    }

    // ---- desmarcar um episódio ----
    if (acao === 'desmarcarEp') {
      const ep = eps.find(e => e.id === dados.id);
      if (!ep) return res.status(404).json({ status: 'error', message: 'Registro não encontrado.' });
      await apagarLinhas(sheets, spreadsheetId, ABA_EPS, [ep._linha]);

      const obra = obras.find(o => o.id === ep.obraId);
      if (obra) {
        const restantes = eps.filter(e => e.obraId === obra.id && e.id !== ep.id);
        if (obra.status === 'completo' && (obra.totalEpisodios == null || restantes.length < obra.totalEpisodios)) {
          obra.status = 'assistindo';
          obra.atualizadoEm = agoraISO();
          await gravarLinha(sheets, spreadsheetId, ABA_OBRAS, obra._linha, linhaObra(obra));
        }
      }
      return res.status(200).json({ status: 'success' });
    }

    // ---- marcar de 1 até o episódio X de uma temporada ----
    if (acao === 'marcarAte') {
      const obra = obras.find(o => o.id === dados.obraId);
      if (!obra) return res.status(404).json({ status: 'error', message: 'Obra não encontrada.' });
      const temporada = inteiro(dados.temporada) || 1;
      const ate = inteiro(dados.episodio);
      const temLista = Array.isArray(dados.episodios) && dados.episodios.length;
      if (!temLista && ate <= 0) return res.status(400).json({ status: 'error', message: 'Informe o episódio.' });

      const meus = eps.filter(e => e.obraId === obra.id);
      const jaVistos = new Set(meus.filter(e => e.temporada === temporada).map(e => e.episodio));
      const dataBase = dataISO(dados.data) || hojeISO();
      const duracao = inteiro(dados.duracaoMin) || 0;
      // lista explícita de episódios (opcional) ou "de 1 até X"
      const lista = Array.isArray(dados.episodios) && dados.episodios.length
        ? dados.episodios.map(n => inteiro(n)).filter(n => n > 0)
        : Array.from({ length: ate }, (_, i) => i + 1);
      const novas = [];
      for (const n of lista) {
        if (jaVistos.has(n)) continue;
        novas.push({
          id: novoIdEpisodio([...eps, ...novas]),
          obraId: obra.id, obraTitulo: obra.titulo,
          data: dataBase, dataOriginal: '', temporada, episodio: n,
          nome: '', duracaoMin: duracao, plataforma: obra.plataforma,
        });
      }
      if (!novas.length) {
        return res.status(200).json({ status: 'success', inseridos: 0, message: 'Nada novo: esses episódios já estavam marcados.' });
      }

      await sheets.spreadsheets.values.append({
        spreadsheetId, range: `${ABA_EPS}!A1`, valueInputOption: 'USER_ENTERED',
        insertDataOption: 'INSERT_ROWS', requestBody: { values: novas.map(linhaEpisodio) },
      });

      const todos = [...meus, ...novas];
      let novoStatus = obra.status;
      if (obra.totalEpisodios != null && obra.totalEpisodios > 0 && todos.length >= obra.totalEpisodios) novoStatus = 'completo';
      else if (obra.status === 'quero_ver') novoStatus = 'assistindo';
      if (novoStatus !== obra.status) {
        obra.status = novoStatus;
        obra.atualizadoEm = agoraISO();
        await gravarLinha(sheets, spreadsheetId, ABA_OBRAS, obra._linha, linhaObra(obra));
      }

      const { _linha: _l2, ...obraLimpa } = obra;
      return res.status(200).json({ status: 'success', inseridos: novas.length, obra: obraLimpa });
    }

    // ---- remover obra (e o histórico dela) ----
    if (acao === 'removerObra') {
      const obra = obras.find(o => o.id === dados.id);
      if (!obra) return res.status(404).json({ status: 'error', message: 'Obra não encontrada.' });
      const meus = eps.filter(e => e.obraId === obra.id);
      await apagarLinhas(sheets, spreadsheetId, ABA_EPS, meus.map(e => e._linha));
      await apagarLinhas(sheets, spreadsheetId, ABA_OBRAS, [obra._linha]);
      return res.status(200).json({ status: 'success', episodiosRemovidos: meus.length });
    }

    return res.status(400).json({ status: 'error', message: 'Ação desconhecida.' });
  } catch (e) {
    console.error('[assistidos]', e);
    return res.status(500).json({ status: 'error', message: e && e.message ? e.message : 'Erro interno.' });
  }
}
