import { google } from 'googleapis';

// =====================================================================
// API do painel Stardew Valley
//
// Planilha: process.env.SDV_SPREADSHEET_ID (cai para SPREADSHEET_ID).
// Abas criadas sozinhas na primeira chamada:
//   SDV_Presentes  Data | Dia | Estação | NPC | Item | Categoria | Observação
//   SDV_Config     Chave | Valor
// =====================================================================

const ABA_PRESENTES = 'SDV_Presentes';
const ABA_CONFIG = 'SDV_Config';

const COLS_PRESENTES = ['Data', 'Dia', 'Estação', 'NPC', 'Item', 'Categoria', 'Observação'];

const DIAS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];

// ---------------------------------------------------------------- auth

function getAuth() {
  const json = process.env.SDV_GOOGLE_CREDENTIALS || process.env.GOOGLE_CREDENTIALS;
  if (!json) throw new Error('SDV_GOOGLE_CREDENTIALS/GOOGLE_CREDENTIALS ausente');
  return new google.auth.GoogleAuth({
    credentials: JSON.parse(json),
    scopes: ['https://www.googleapis.com/auth/spreadsheets'],
  });
}

function idPlanilha() {
  const id = process.env.SDV_SPREADSHEET_ID || process.env.SPREADSHEET_ID;
  if (!id) throw new Error('SDV_SPREADSHEET_ID/SPREADSHEET_ID ausente');
  return id;
}

// ---------------------------------------------------------------- util

function hojeStr() {
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric',
  }).format(new Date());
}

function diaDaSemana(dataStr) {
  const m = String(dataStr || '').match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!m) return '';
  const d = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]), 12, 0, 0);
  return DIAS[d.getDay()] || '';
}

function estacaoDeHoje() {
  const mes = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Sao_Paulo', month: 'numeric' }).format(new Date()));
  if (mes >= 3 && mes <= 5) return 'Primavera';
  if (mes >= 6 && mes <= 8) return 'Verão';
  if (mes >= 9 && mes <= 11) return 'Outono';
  return 'Inverno';
}

function normalizarData(v) {
  const b = String(v == null ? '' : v).trim();
  if (!b) return '';
  if (/^\d+(\.\d+)?$/.test(b)) {
    const serial = parseFloat(b);
    if (serial > 0 && serial < 100000) {
      const d = new Date(Math.round((serial - 25559) * 86400000));
      if (!isNaN(d.getTime())) {
        return `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}/${d.getUTCFullYear()}`;
      }
    }
  }
  const iso = b.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[3]}/${iso[2]}/${iso[1]}`;
  const br = b.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (br) return `${String(br[1]).padStart(2, '0')}/${String(br[2]).padStart(2, '0')}/${br[3]}`;
  return b;
}

function columnToLetter(column) {
  let temp, letter = '';
  while (column > 0) {
    temp = (column - 1) % 26;
    letter = String.fromCharCode(temp + 65) + letter;
    column = (column - temp - 1) / 26;
  }
  return letter;
}

// ---------------------------------------------------------------- abas

async function garantirAba(sheets, spreadsheetId, titulo, cabecalho) {
  const meta = await sheets.spreadsheets.get({ spreadsheetId, fields: 'sheets.properties' });
  const existe = (meta.data.sheets || []).some(s => s.properties && s.properties.title === titulo);
  if (!existe) {
    await sheets.spreadsheets.batchUpdate({
      spreadsheetId,
      requestBody: { requests: [{ addSheet: { properties: { title: titulo } } }] },
    });
  }
  const atual = await sheets.spreadsheets.values.get({ spreadsheetId, range: `${titulo}!1:1` });
  const linha = (atual.data.values && atual.data.values[0]) || [];
  if (!linha.length || String(linha[0] || '').trim() === '') {
    await sheets.spreadsheets.values.update({
      spreadsheetId, range: `${titulo}!A1`, valueInputOption: 'RAW',
      requestBody: { values: [cabecalho] },
    });
  }
}

async function lerPresentes(sheets, spreadsheetId) {
  const r = await sheets.spreadsheets.values.get({ spreadsheetId, range: `${ABA_PRESENTES}!A2:G` });
  const rows = r.data.values || [];
  return rows
    .map((row, i) => ({
      linha: i + 2,
      data: normalizarData(row[0]),
      dia: row[1] || '',
      estacao: row[2] || '',
      npc: row[3] || '',
      item: row[4] || '',
      categoria: row[5] || '',
      obs: row[6] || '',
    }))
    .filter(p => p.npc || p.item);
}

async function lerConfig(sheets, spreadsheetId) {
  const r = await sheets.spreadsheets.values.get({ spreadsheetId, range: `${ABA_CONFIG}!A2:B` });
  const cfg = {};
  (r.data.values || []).forEach(row => {
    if (row && row[0]) cfg[String(row[0]).trim()] = row[1] == null ? '' : String(row[1]);
  });
  return cfg;
}

async function salvarConfig(sheets, spreadsheetId, patch) {
  const cfg = await lerConfig(sheets, spreadsheetId);
  const linhas = Object.keys({ ...cfg, ...patch }).map(k => [k, patch[k] !== undefined ? patch[k] : cfg[k]]);
  await sheets.spreadsheets.values.update({
    spreadsheetId, range: `${ABA_CONFIG}!A2`, valueInputOption: 'RAW',
    requestBody: { values: linhas },
  });
  return { ...cfg, ...patch };
}

// ---------------------------------------------------------------- handler

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.setHeader('CDN-Cache-Control', 'no-store');
  res.setHeader('Vercel-CDN-Cache-Control', 'no-store');

  // CORS: mesma origem (site na Vercel) e localhost para teste.
  const ORIGENS = [
    'https://home-limpeza.vercel.app',
    'http://localhost:3000', 'http://127.0.0.1:3000',
    'http://localhost:8080', 'http://127.0.0.1:8080',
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

    await garantirAba(sheets, spreadsheetId, ABA_PRESENTES, COLS_PRESENTES);
    await garantirAba(sheets, spreadsheetId, ABA_CONFIG, ['Chave', 'Valor']);

    // ------------------------------------------------ GET
    if (req.method === 'GET') {
      const presentes = await lerPresentes(sheets, spreadsheetId);
      const config = await lerConfig(sheets, spreadsheetId);
      return res.status(200).json({
        status: 'success',
        hoje: hojeStr(),
        estacao: estacaoDeHoje(),
        presentes,
        config,
      });
    }

    // ------------------------------------------------ POST
    if (req.method === 'POST') {
      const dados = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
      const acao = dados.acao;

      // Grava um lote de lancamentos: [{npc, item, categoria, obs}]
      if (acao === 'lancar') {
        const lista = Array.isArray(dados.lancamentos) ? dados.lancamentos : [];
        if (!lista.length) return res.status(400).json({ status: 'error', message: 'Nenhum lançamento enviado.' });

        const data = normalizarData(dados.data) || hojeStr();
        const dia = diaDaSemana(data);
        const estacao = String(dados.estacao || estacaoDeHoje());

        const presentes = await lerPresentes(sheets, spreadsheetId);
        const porChave = new Map();
        presentes.forEach(p => porChave.set(`${p.npc}|${p.item}`, p));

        const novas = [];
        const updates = [];
        let ignorados = 0;

        lista.forEach(l => {
          const npc = String(l.npc || '').trim();
          const item = String(l.item || '').trim();
          if (!npc || !item) { ignorados++; return; }
          const categoria = String(l.categoria || '').trim();
          const obs = String(l.obs || '').trim();
          const existente = porChave.get(`${npc}|${item}`);
          if (existente) {
            // Ja registrado: so atualiza data/estacao/categoria/observacao
            updates.push({ range: `${ABA_PRESENTES}!A${existente.linha}:G${existente.linha}`, values: [[data, dia, estacao, npc, item, categoria, obs]] });
          } else {
            novas.push([data, dia, estacao, npc, item, categoria, obs]);
          }
        });

        if (updates.length) {
          await sheets.spreadsheets.values.batchUpdate({
            spreadsheetId, requestBody: { valueInputOption: 'RAW', data: updates },
          });
        }
        if (novas.length) {
          await sheets.spreadsheets.values.append({
            spreadsheetId, range: `${ABA_PRESENTES}!A2`, valueInputOption: 'RAW',
            insertDataOption: 'INSERT_ROWS', requestBody: { values: novas },
          });
        }

        return res.status(200).json({
          status: 'success', inseridos: novas.length, atualizados: updates.length, ignorados,
        });
      }

      // Exclui linhas: { linhas: [n, ...] } (numeros de linha reais da aba)
      if (acao === 'excluir') {
        const linhas = (Array.isArray(dados.linhas) ? dados.linhas : [])
          .map(n => parseInt(n, 10)).filter(n => Number.isFinite(n) && n > 1)
          .sort((a, b) => b - a);
        if (!linhas.length) return res.status(400).json({ status: 'error', message: 'Nenhuma linha válida.' });

        const requests = linhas.map(n => ({
          deleteDimension: { range: { sheetId: 0, dimension: 'ROWS', startIndex: n - 1, endIndex: n } },
        }));
        // Precisa do sheetId real da aba de presentes
        const meta = await sheets.spreadsheets.get({ spreadsheetId, fields: 'sheets.properties' });
        const aba = (meta.data.sheets || []).find(s => s.properties && s.properties.title === ABA_PRESENTES);
        if (!aba) return res.status(500).json({ status: 'error', message: 'Aba não encontrada.' });
        const sheetId = aba.properties.sheetId;
        requests.forEach(r => { r.deleteDimension.range.sheetId = sheetId; });

        await sheets.spreadsheets.batchUpdate({ spreadsheetId, requestBody: { requests } });
        return res.status(200).json({ status: 'success', excluidos: linhas.length });
      }

      // Salva configuracao: { config: {chave: valor, ...} }
      if (acao === 'config') {
        const patch = dados.config && typeof dados.config === 'object' ? dados.config : {};
        const limpo = {};
        Object.keys(patch).forEach(k => {
          if (!k) return;
          const v = patch[k];
          limpo[String(k)] = v === true ? 'TRUE' : v === false ? 'FALSE' : String(v == null ? '' : v);
        });
        const cfg = await salvarConfig(sheets, spreadsheetId, limpo);
        return res.status(200).json({ status: 'success', config: cfg });
      }

      return res.status(400).json({ status: 'error', message: 'Ação desconhecida.' });
    }

    return res.status(405).json({ status: 'error', message: 'Método não permitido.' });
  } catch (e) {
    console.error('[stardew]', e);
    return res.status(500).json({ status: 'error', message: e && e.message ? e.message : 'Erro interno.' });
  }
}
