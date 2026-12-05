import { google } from 'googleapis';

// =====================================================================
// API do painel "Assistidos" — diário de séries, filmes e animes
// Planilha própria (ASSISTIDOS_SPREADSHEET_ID, ou a mesma do projeto
// se não existir). Abas criadas sozinhas na primeira chamada:
//   Obras   (ID|Titulo|Tipo|Status|Temporada|EpAtual|EpTotal|EpDuracaoMin|
//            Nota|Plataforma|Comentario|Ano|CriadoEm|AtualizadoEm)
//   Episodios (ID|ObraID|Temporada|Episodio|AssistidoEm|Minutos|Nota|Comentario)
// Tudo é gravado por id, então mudar o título não perde o histórico.
// =====================================================================

const ABA_OBRAS = 'Obras';
const ABA_EPS = 'Episodios';

const CAB_OBRAS = [
  'ID', 'Titulo', 'Tipo', 'Status', 'Temporada', 'EpAtual', 'EpTotal', 'EpDuracaoMin',
  'Nota', 'Plataforma', 'Comentario', 'Ano', 'CriadoEm', 'AtualizadoEm',
];
const CAB_EPS = ['ID', 'ObraID', 'Temporada', 'Episodio', 'AssistidoEm', 'Minutos', 'Nota', 'Comentario'];

const TIPOS = ['filme', 'serie', 'anime', 'desenho', 'novela', 'documentario'];
const STATUS = ['assistindo', 'completo', 'pausado', 'largado', 'quero_ver'];

// ------------------------------------------------------------ utilidades

function getAuth() {
  const json = process.env.ASSISTIDOS_GOOGLE_CREDENTIALS || process.env.GOOGLE_CREDENTIALS;
  if (!json) throw new Error('GOOGLE_CREDENTIALS ausente');
  return new google.auth.GoogleAuth({
    credentials: JSON.parse(json),
    scopes: ['https://www.googleapis.com/auth/spreadsheets'],
  });
}

function idPlanilha() {
  const id = process.env.ASSISTIDOS_SPREADSHEET_ID || process.env.SPREADSHEET_ID;
  if (!id) throw new Error('ASSISTIDOS_SPREADSHEET_ID/SPREADSHEET_ID ausente');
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
const agora = () => new Date().toISOString();
const novoId = prefixo => prefixo + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

function colLetra(n) {
  let s = '';
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

// ------------------------------------------------------------ planilha

async function garantirAbas(sheets, spreadsheetId) {
  const meta = await sheets.spreadsheets.get({ spreadsheetId, fields: 'sheets.properties' });
  const abas = (meta.data.sheets || []).map(s => s.properties).filter(Boolean);
  const titulos = abas.map(a => a.title);
  const criar = [];
  if (!titulos.includes(ABA_OBRAS)) criar.push({ addSheet: { properties: { title: ABA_OBRAS } } });
  if (!titulos.includes(ABA_EPS)) criar.push({ addSheet: { properties: { title: ABA_EPS } } });
  if (criar.length) {
    await sheets.spreadsheets.batchUpdate({ spreadsheetId, requestBody: { requests: criar } });
    await Promise.all([
      sheets.spreadsheets.values.update({
        spreadsheetId, range: `${ABA_OBRAS}!A1`, valueInputOption: 'RAW',
        requestBody: { values: [CAB_OBRAS] },
      }),
      sheets.spreadsheets.values.update({
        spreadsheetId, range: `${ABA_EPS}!A1`, valueInputOption: 'RAW',
        requestBody: { values: [CAB_EPS] },
      }),
    ]);
  } else {
    // aba pode existir vazia (criada à mão)
    const a = await sheets.spreadsheets.values.get({ spreadsheetId, range: `${ABA_OBRAS}!A1:N1` });
    if (!(a.data.values || []).length) {
      await sheets.spreadsheets.values.update({
        spreadsheetId, range: `${ABA_OBRAS}!A1`, valueInputOption: 'RAW',
        requestBody: { values: [CAB_OBRAS] },
      });
    }
    const b = await sheets.spreadsheets.values.get({ spreadsheetId, range: `${ABA_EPS}!A1:H1` });
    if (!(b.data.values || []).length) {
      await sheets.spreadsheets.values.update({
        spreadsheetId, range: `${ABA_EPS}!A1`, valueInputOption: 'RAW',
        requestBody: { values: [CAB_EPS] },
      });
    }
  }
}

// Lê as linhas de dados de uma aba e devolve o número real da linha na
// planilha. O range já começa em A2, então o índice 0 é a linha 2 (a 1 é o
// cabeçalho) — é esse número que deleteDimension usa, menos 1.
async function lerLinhas(sheets, spreadsheetId, aba, colunas) {
  const r = await sheets.spreadsheets.values.get({ spreadsheetId, range: `${aba}!A2:${colLetra(colunas)}` });
  return (r.data.values || []).map((row, i) => ({ linha: i + 2, row }));
}

function obraDeLinha(row) {
  return {
    id: texto(row[0]),
    titulo: texto(row[1]),
    tipo: texto(row[2]) || 'serie',
    status: texto(row[3]) || 'assistindo',
    temporada: inteiro(row[4]),
    epAtual: inteiro(row[5]),
    epTotal: texto(row[6]) === '' ? null : inteiro(row[6]),
    epDuracaoMin: inteiro(row[7]),
    nota: numeroOuNull(row[8]),
    plataforma: texto(row[9]),
    comentario: texto(row[10]),
    ano: texto(row[11]) === '' ? null : inteiro(row[11]),
    criadoEm: texto(row[12]),
    atualizadoEm: texto(row[13]),
  };
}

function epDeLinha(row) {
  return {
    id: texto(row[0]),
    obraId: texto(row[1]),
    temporada: inteiro(row[2]),
    episodio: inteiro(row[3]),
    data: dataISO(row[4]),
    minutos: inteiro(row[5]),
    nota: numeroOuNull(row[6]),
    comentario: texto(row[7]),
  };
}

function linhaDeObra(o) {
  return [
    o.id, o.titulo, o.tipo, o.status, o.temporada, o.epAtual,
    o.epTotal == null ? '' : o.epTotal, o.epDuracaoMin,
    o.nota == null ? '' : o.nota, o.plataforma, o.comentario,
    o.ano == null ? '' : o.ano, o.criadoEm, o.atualizadoEm,
  ];
}

function linhaDeEp(e) {
  return [e.id, e.obraId, e.temporada, e.episodio, e.data, e.minutos, e.nota == null ? '' : e.nota, e.comentario];
}

async function lerTudo(sheets, spreadsheetId) {
  const [obrasLinhas, epsLinhas] = await Promise.all([
    lerLinhas(sheets, spreadsheetId, ABA_OBRAS, CAB_OBRAS.length),
    lerLinhas(sheets, spreadsheetId, ABA_EPS, CAB_EPS.length),
  ]);
  const obras = obrasLinhas.map(l => Object.assign(obraDeLinha(l.row), { _linha: l.linha })).filter(o => o.id);
  const eps = epsLinhas.map(l => Object.assign(epDeLinha(l.row), { _linha: l.linha })).filter(e => e.id);
  return { obras, eps };
}

async function gravarLinha(sheets, spreadsheetId, aba, linha, valores) {
  await sheets.spreadsheets.values.update({
    spreadsheetId,
    range: `${aba}!A${linha}:${colLetra(valores.length)}${linha}`,
    valueInputOption: 'RAW',
    requestBody: { values: [valores] },
  });
}

async function apagarLinhas(sheets, spreadsheetId, aba, linhas) {
  if (!linhas.length) return;
  const meta = await sheets.spreadsheets.get({ spreadsheetId, fields: 'sheets.properties' });
  const alvo = (meta.data.sheets || []).find(s => s.properties && s.properties.title === aba);
  if (!alvo) return;
  const sheetId = alvo.properties.sheetId;
  // linhas = números reais da planilha (1 = cabeçalho); deleteDimension é 0-based.
  const ord = [...new Set(linhas)].filter(n => n > 1).sort((a, b) => b - a);
  await sheets.spreadsheets.batchUpdate({
    spreadsheetId,
    requestBody: {
      requests: ord.map(n => ({
        deleteDimension: { range: { sheetId, dimension: 'ROWS', startIndex: n - 1, endIndex: n } },
      })),
    },
  });
}

// ------------------------------------------------------------ regras

// Mantém a obra coerente com o que foi marcado como assistido.
function recalcular(obra, epsDaObra) {
  const lista = epsDaObra.slice().sort((a, b) =>
    (a.temporada - b.temporada) || (a.episodio - b.episodio) || String(a.data).localeCompare(String(b.data)));
  const vistos = lista.length;

  // Quando o total é conhecido, "episódio atual" é o que foi assistido.
  // Quando não é, ele é o maior episódio já visto (o "vou no 7 da 2ª").
  const porPosicao = obra.epTotal != null && obra.epTotal > 0;
  const maiorEp = lista.reduce((m, e) => (e.temporada === (obra.temporada || 0) && e.episodio > m ? e.episodio : m), 0);
  obra.epAtual = porPosicao ? vistos : Math.max(maiorEp, 0);

  if (obra.epTotal != null && obra.epTotal > 0 && vistos >= obra.epTotal) obra.status = 'completo';
  else if (vistos > 0 && obra.status === 'quero_ver') obra.status = 'assistindo';

  obra.atualizadoEm = agora();
  return obra;
}

function minutosDaObra(obra, eps) {
  let min = 0;
  eps.forEach(e => { min += e.minutos || obra.epDuracaoMin || 0; });
  return min;
}

function resumoDe(obras, eps) {
  const porObra = new Map();
  eps.forEach(e => {
    if (!porObra.has(e.obraId)) porObra.set(e.obraId, []);
    porObra.get(e.obraId).push(e);
  });
  let minutos = 0;
  const porMes = {};
  eps.forEach(e => {
    const obra = obras.find(o => o.id === e.obraId);
    minutos += e.minutos || (obra ? obra.epDuracaoMin : 0) || 0;
    const mes = (e.data || '').slice(0, 7);
    if (mes) porMes[mes] = (porMes[mes] || 0) + 1;
  });
  const hoje = new Date();
  const mesAtual = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}`;
  const assistindo = obras.filter(o => o.status === 'assistindo').length;
  return {
    obras: obras.length,
    episodios: eps.length,
    horas: Math.round((minutos / 60) * 10) / 10,
    minutos,
    assistindo,
    esteMes: porMes[mesAtual] || 0,
    porMes,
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
    await garantirAbas(sheets, spreadsheetId);

    if (req.method === 'GET') {
      const { obras, eps } = await lerTudo(sheets, spreadsheetId);
      const visiveis = obras.map(o => {
        const meus = eps.filter(e => e.obraId === o.id);
        const { _linha, ...obra } = o;
        return {
          ...obra,
          assistidos: meus.length,
          minutos: minutosDaObra(o, meus),
          episodios: meus.map(({ _linha, ...e }) => e),
        };
      });
      return res.status(200).json({
        status: 'success',
        obras: visiveis.map(({ _linha, ...resto }) => resto),
        resumo: resumoDe(obras, eps),
      });
    }

    if (req.method !== 'POST') {
      return res.status(405).json({ status: 'error', message: 'Método não permitido.' });
    }

    const dados = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const acao = dados.acao;
    const { obras, eps } = await lerTudo(sheets, spreadsheetId);

    // ---- salvar / editar obra ----
    if (acao === 'salvarObra') {
      const entrada = dados.obra || {};
      const titulo = texto(entrada.titulo);
      if (!titulo) return res.status(400).json({ status: 'error', message: 'Informe o título.' });

      const existente = entrada.id ? obras.find(o => o.id === entrada.id) : null;
      const obra = {
        id: existente ? existente.id : novoId('ob_'),
        titulo,
        tipo: TIPOS.includes(entrada.tipo) ? entrada.tipo : (existente ? existente.tipo : 'serie'),
        status: STATUS.includes(entrada.status) ? entrada.status : (existente ? existente.status : 'assistindo'),
        temporada: inteiro(entrada.temporada) || (existente ? existente.temporada : 0),
        epAtual: existente ? existente.epAtual : 0,
        epTotal: entrada.epTotal === null || entrada.epTotal === '' || entrada.epTotal === undefined
          ? null : inteiro(entrada.epTotal),
        epDuracaoMin: inteiro(entrada.epDuracaoMin) || (existente ? existente.epDuracaoMin : 0),
        nota: numeroOuNull(entrada.nota),
        plataforma: texto(entrada.plataforma),
        comentario: texto(entrada.comentario),
        ano: entrada.ano === null || entrada.ano === '' || entrada.ano === undefined ? null : inteiro(entrada.ano),
        criadoEm: existente ? existente.criadoEm : agora(),
        atualizadoEm: agora(),
      };
      if (!obra.temporada) obra.temporada = 1;

      const meus = eps.filter(e => e.obraId === obra.id);
      recalcular(obra, meus);

      if (existente) await gravarLinha(sheets, spreadsheetId, ABA_OBRAS, existente._linha, linhaDeObra(obra));
      else await sheets.spreadsheets.values.append({
        spreadsheetId, range: `${ABA_OBRAS}!A1`, valueInputOption: 'RAW',
        insertDataOption: 'INSERT_ROWS', requestBody: { values: [linhaDeObra(obra)] },
      });

      const { _linha: _l1, ...obraLimpa } = obra;
      return res.status(200).json({ status: 'success', obra: obraLimpa });
    }

    // ---- marcar um episódio como assistido ----
    if (acao === 'marcarEp') {
      const obra = obras.find(o => o.id === dados.obraId);
      if (!obra) return res.status(404).json({ status: 'error', message: 'Obra não encontrada.' });

      const temporada = inteiro(dados.temporada) || obra.temporada || 1;
      const episodio = inteiro(dados.episodio);
      if (episodio <= 0) return res.status(400).json({ status: 'error', message: 'Informe o número do episódio.' });

      const meus = eps.filter(e => e.obraId === obra.id);
      if (meus.some(e => e.temporada === temporada && e.episodio === episodio)) {
        return res.status(400).json({ status: 'error', message: `T${temporada}E${episodio} já está marcado como assistido.` });
      }
      if (obra.epTotal != null && obra.epTotal > 0 && meus.length >= obra.epTotal) {
        return res.status(400).json({ status: 'error', message: 'A obra já está completa.' });
      }

      const ep = {
        id: novoId('ep_'),
        obraId: obra.id,
        temporada,
        episodio,
        data: dataISO(dados.data) || dataISO(new Date().toISOString()),
        minutos: dados.minutos === undefined || dados.minutos === null || dados.minutos === ''
          ? (obra.epDuracaoMin || 0) : inteiro(dados.minutos),
        nota: numeroOuNull(dados.nota),
        comentario: texto(dados.comentario),
      };
      await sheets.spreadsheets.values.append({
        spreadsheetId, range: `${ABA_EPS}!A1`, valueInputOption: 'RAW',
        insertDataOption: 'INSERT_ROWS', requestBody: { values: [linhaDeEp(ep)] },
      });

      // mantém a temporada corrente no ritmo do que foi visto
      obra.temporada = temporada;
      recalcular(obra, [...meus, ep]);
      await gravarLinha(sheets, spreadsheetId, ABA_OBRAS, obra._linha, linhaDeObra(obra));

      const { _linha: _l2, ...obraLimpa } = obra;
      return res.status(200).json({ status: 'success', episodio: ep, obra: obraLimpa });
    }

    // ---- desmarcar um episódio (errou o número / desfazer) ----
    if (acao === 'desmarcarEp') {
      const ep = eps.find(e => e.id === dados.id);
      if (!ep) return res.status(404).json({ status: 'error', message: 'Registro não encontrado.' });
      const obra = obras.find(o => o.id === ep.obraId);

      await apagarLinhas(sheets, spreadsheetId, ABA_EPS, [ep._linha]);
      if (obra) {
        const restantes = eps.filter(e => e.obraId === obra.id && e.id !== ep.id);
        recalcular(obra, restantes);
        if (obra.epTotal != null && obra.epTotal > 0 && restantes.length < obra.epTotal && obra.status === 'completo') {
          obra.status = 'assistindo';
        }
        await gravarLinha(sheets, spreadsheetId, ABA_OBRAS, obra._linha, linhaDeObra(obra));
      }
      return res.status(200).json({ status: 'success' });
    }

    // ---- marcar vários episódios de uma vez (até o episódio X) ----
    if (acao === 'marcarAte') {
      const obra = obras.find(o => o.id === dados.obraId);
      if (!obra) return res.status(404).json({ status: 'error', message: 'Obra não encontrada.' });
      const temporada = inteiro(dados.temporada) || obra.temporada || 1;
      const ate = inteiro(dados.episodio);
      if (ate <= 0) return res.status(400).json({ status: 'error', message: 'Informe o episódio.' });

      const meus = eps.filter(e => e.obraId === obra.id);
      const jaVistos = new Set(meus.filter(e => e.temporada === temporada).map(e => e.episodio));
      const dataBase = dataISO(dados.data) || dataISO(new Date().toISOString());
      const novas = [];
      for (let n = 1; n <= ate; n++) {
        if (jaVistos.has(n)) continue;
        novas.push({
          id: novoId('ep_'), obraId: obra.id, temporada, episodio: n,
          data: dataBase, minutos: obra.epDuracaoMin || 0, nota: null, comentario: '',
        });
      }
      if (!novas.length) {
        return res.status(200).json({ status: 'success', inseridos: 0, message: 'Nada novo: esses episódios já estavam marcados.' });
      }
      await sheets.spreadsheets.values.append({
        spreadsheetId, range: `${ABA_EPS}!A1`, valueInputOption: 'RAW',
        insertDataOption: 'INSERT_ROWS', requestBody: { values: novas.map(linhaDeEp) },
      });
      obra.temporada = temporada;
      recalcular(obra, [...meus, ...novas]);
      await gravarLinha(sheets, spreadsheetId, ABA_OBRAS, obra._linha, linhaDeObra(obra));
      const { _linha: _l3, ...obraLimpa } = obra;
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
