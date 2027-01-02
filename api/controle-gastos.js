import { google } from 'googleapis';

// =====================================================================
// API do projeto "Controle de Gastos"
//
// Planilha base compartilhada dos projetos pessoais:
//   "Dados - Meus Projetos"
//   variável: SPREADSHEET_ID_MEUS_PROJETOS (exatamente esse nome;
//             sem fallback para nenhuma outra variável)
// Credencial: GOOGLE_CREDENTIALS (conta de serviço, a mesma dos
//             outros projetos pessoais)
//
// Abas usadas por este projeto (já existentes — esta API NÃO cria
// aba nenhuma):
//   Rendas            Data | Valor | Descrição | Categoria
//   Despesas          Data | Valor | Descrição | Categoria |
//                     Forma de Pagamento
//   Cartão de Crédito ID | Data | Mês Fatura | Estabelecimento |
//                     Categoria | Parcela | Valor
//   Itens do Cartão   ID | Tipo Sub | Descrição Item | Valor Item
//
// Layout padrão das planilhas do dono: linha 1 e coluna A vazias,
// cabeçalho em B2, dados a partir da linha 3.
//
// Substitui o backend antigo em Apps Script (apagado em 2027-01-02
// junto com a planilha original). As ações e os parâmetros são os
// mesmos que o site já chamava, para o frontend mudar só a URL:
//   ler, inserir, editar, deletar, deletarSubItem,
//   atualizarIdSubItemIndividual, vincularManualLote
// O parâmetro `tipo` continua vindo como Rendas / Despesas /
// CartaoDeCredito e é traduzido aqui para o nome real da aba.
// =====================================================================

const ABA_RENDAS = 'Rendas';
const ABA_DESPESAS = 'Despesas';
const ABA_CARTAO = 'Cartão de Crédito';
const ABA_ITENS = 'Itens do Cartão';

const ABA_POR_TIPO = {
  Rendas: ABA_RENDAS,
  Despesas: ABA_DESPESAS,
  CartaoDeCredito: ABA_CARTAO,
};

function getAuth() {
  const json = process.env.GOOGLE_CREDENTIALS;
  if (!json) throw new Error('GOOGLE_CREDENTIALS ausente');
  return new google.auth.GoogleAuth({
    credentials: JSON.parse(json),
    scopes: ['https://www.googleapis.com/auth/spreadsheets'],
  });
}

function idPlanilha() {
  const id = process.env.SPREADSHEET_ID_MEUS_PROJETOS;
  if (!id) throw new Error('SPREADSHEET_ID_MEUS_PROJETOS ausente no Vercel (planilha "Dados - Meus Projetos").');
  return id;
}

const texto = v => String(v == null ? '' : v).trim();
const inteiro = v => {
  const n = parseInt(String(v == null ? '' : v), 10);
  return Number.isFinite(n) ? n : 0;
};
const numero = v => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  // Valor formatado da planilha vem como "R$ 1.234,56".
  const s = String(v == null ? '' : v).replace(/[^\d,.-]/g, '');
  const normalizado = s.includes(',')
    ? s.replace(/\./g, '').replace(',', '.')
    : s;
  const n = parseFloat(normalizado);
  return Number.isFinite(n) ? n : 0;
};

// Data guardada como texto dd/mm/aaaa (como já estava na planilha).
function dataTexto(v) {
  const s = texto(v);
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[3]}/${iso[2]}/${iso[1]}`;
  return s.slice(0, 10);
}

function timestampData(s) {
  const p = texto(s).split('/');
  if (p.length === 3) {
    const d = new Date(Number(p[2]), Number(p[1]) - 1, Number(p[0]));
    return Number.isNaN(d.getTime()) ? 0 : d.getTime();
  }
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? 0 : d.getTime();
}

const faixa = (aba, range) => `'${aba}'!${range}`;

async function lerValores(sheets, spreadsheetId, aba, range) {
  const r = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: faixa(aba, range),
  });
  return r.data.values || [];
}

async function idsDasAbas(sheets, spreadsheetId) {
  const meta = await sheets.spreadsheets.get({
    spreadsheetId,
    fields: 'sheets.properties',
  });
  const ids = {};
  (meta.data.sheets || []).forEach(sh => {
    if (sh.properties) ids[sh.properties.title] = sh.properties.sheetId;
  });
  return ids;
}

// Apaga linhas (1-based, sem o cabeçalho) de uma aba, de baixo pra
// cima para os índices não andarem durante a exclusão.
async function apagarLinhas(sheets, spreadsheetId, sheetId, linhas) {
  const ordenadas = [...new Set(linhas.filter(n => n >= 3))].sort((a, b) => b - a);
  if (!ordenadas.length) return;
  await sheets.spreadsheets.batchUpdate({
    spreadsheetId,
    requestBody: {
      requests: ordenadas.map(n => ({
        deleteDimension: {
          range: { sheetId, dimension: 'ROWS', startIndex: n - 1, endIndex: n },
        },
      })),
    },
  });
}

async function acrescentar(sheets, spreadsheetId, aba, linhas) {
  if (!linhas.length) return;
  await sheets.spreadsheets.values.append({
    spreadsheetId,
    range: faixa(aba, 'B2'),
    valueInputOption: 'RAW',
    insertDataOption: 'INSERT_ROWS',
    requestBody: { values: linhas },
  });
}

async function gravarCelula(sheets, spreadsheetId, aba, celula, valor) {
  await sheets.spreadsheets.values.update({
    spreadsheetId,
    range: faixa(aba, celula),
    valueInputOption: 'RAW',
    requestBody: { values: [[valor]] },
  });
}

// ---------------------------------------------------------------- ler

async function lerTudo(sheets, spreadsheetId) {
  const [rendas, despesas, cartao, itens] = await Promise.all([
    lerValores(sheets, spreadsheetId, ABA_RENDAS, 'B3:E'),
    lerValores(sheets, spreadsheetId, ABA_DESPESAS, 'B3:F'),
    lerValores(sheets, spreadsheetId, ABA_CARTAO, 'B3:H'),
    lerValores(sheets, spreadsheetId, ABA_ITENS, 'B3:E'),
  ]);

  const transacoes = [];

  rendas.forEach((r, i) => {
    if (!texto(r[0])) return;
    transacoes.push({
      rowIndex: i + 3,
      tipo: 'Rendas',
      data: dataTexto(r[0]),
      valor: numero(r[1]),
      descricao: texto(r[2]),
      categoria: texto(r[3]),
      forma: '',
      faturaMes: '',
      parcela: '1/1',
    });
  });

  despesas.forEach((r, i) => {
    if (!texto(r[0])) return;
    transacoes.push({
      rowIndex: i + 3,
      tipo: 'Despesas',
      data: dataTexto(r[0]),
      valor: numero(r[1]),
      descricao: texto(r[2]),
      categoria: texto(r[3]),
      forma: texto(r[4]),
      faturaMes: '',
      parcela: '1/1',
    });
  });

  cartao.forEach((r, i) => {
    if (!texto(r[1])) return;
    transacoes.push({
      rowIndex: i + 3,
      tipo: 'CartaoDeCredito',
      idCompra: inteiro(r[0]),
      data: dataTexto(r[1]),
      faturaMes: texto(r[2]).padStart(2, '0'),
      descricao: texto(r[3]),
      categoria: texto(r[4]),
      parcela: texto(r[5]).replace(/^'/, '') || '1/1',
      valor: numero(r[6]),
      forma: '',
    });
  });

  transacoes.sort((a, b) => timestampData(b.data) - timestampData(a.data));

  const itensCartao = [];
  itens.forEach((r, i) => {
    if (!texto(r[0])) return;
    itensCartao.push({
      rowItem: i + 3,
      idCompra: inteiro(r[0]),
      tipoSub: texto(r[1]) || 'debito',
      descricao: texto(r[2]),
      valor: numero(r[3]),
    });
  });

  return { transacoes, itensCartao };
}

// ------------------------------------------------------------- cartão

function totalParcelas(parcela) {
  const partes = texto(parcela).split('/');
  const total = parseInt(partes[1], 10);
  return Number.isFinite(total) && total > 0 ? total : 1;
}

function linhasDaCompra(idCompra, params) {
  const total = totalParcelas(params.parcela);
  const faturaInicial = inteiro(params.faturaMes) || 1;
  const linhas = [];
  for (let i = 0; i < total; i++) {
    let mes = faturaInicial + i;
    while (mes > 12) mes -= 12;
    linhas.push([
      idCompra,
      dataTexto(params.data),
      String(mes).padStart(2, '0'),
      texto(params.descricao),
      texto(params.categoria),
      `${i + 1}/${total}`,
      numero(params.valor),
    ]);
  }
  return linhas;
}

function itensDoParams(params) {
  if (!params.itensJson) return [];
  try {
    const itens = JSON.parse(params.itensJson);
    return Array.isArray(itens) ? itens : [];
  } catch (e) {
    return [];
  }
}

async function salvarItens(sheets, spreadsheetId, idCompra, itens) {
  const linhas = itens
    .filter(item => texto(item.descricao))
    .map(item => [
      idCompra,
      texto(item.tipoSub) || 'debito',
      texto(item.descricao),
      numero(item.valor),
    ]);
  await acrescentar(sheets, spreadsheetId, ABA_ITENS, linhas);
}

async function removerItensDaCompra(sheets, spreadsheetId, ids, idCompra) {
  const valores = await lerValores(sheets, spreadsheetId, ABA_ITENS, 'B3:B');
  const linhas = [];
  valores.forEach((r, i) => {
    if (inteiro(r[0]) === idCompra) linhas.push(i + 3);
  });
  await apagarLinhas(sheets, spreadsheetId, ids[ABA_ITENS], linhas);
}

async function proximoIdCompra(sheets, spreadsheetId) {
  const valores = await lerValores(sheets, spreadsheetId, ABA_CARTAO, 'B3:B');
  let maior = 0;
  valores.forEach(r => {
    const id = inteiro(r[0]);
    if (id > maior) maior = id;
  });
  return maior + 1;
}

async function linhasDaCompraNaPlanilha(sheets, spreadsheetId, idCompra) {
  const valores = await lerValores(sheets, spreadsheetId, ABA_CARTAO, 'B3:B');
  const linhas = [];
  valores.forEach((r, i) => {
    if (inteiro(r[0]) === idCompra) linhas.push(i + 3);
  });
  return linhas;
}


// Formatação padrão das planilhas do dono, reaplicada depois de
// cada escrita que muda a quantidade de linhas: borda externa
// média preta, bordas internas finas laranja, cabeçalho #33404d
// com texto branco em negrito, corpo centralizado e coluna de
// descrição/estabelecimento à esquerda.
const TABELAS = [
  { aba: ABA_RENDAS, colunas: 4, titulo: 2, moeda: 1 },
  { aba: ABA_DESPESAS, colunas: 5, titulo: 2, moeda: 1 },
  { aba: ABA_CARTAO, colunas: 7, titulo: 3, moeda: 6 },
  { aba: ABA_ITENS, colunas: 4, titulo: 2, moeda: 3 },
];

async function formatarTabelas(sheets, spreadsheetId, ids) {
  const externa = { style: 'SOLID_MEDIUM', color: { red: 0, green: 0, blue: 0 } };
  const interna = { style: 'SOLID', color: { red: 1, green: 0.42, blue: 0 } };
  const cab = { style: 'SOLID', color: { red: 0, green: 0, blue: 0 } };
  const requests = [];
  for (const tabela of TABELAS) {
    const sheetId = ids[tabela.aba];
    if (sheetId === undefined) continue;
    const valores = await lerValores(sheets, spreadsheetId, tabela.aba, 'B3:B');
    const linhas = valores.filter(r => texto(r[0])).length;
    const faixaTabela = {
      sheetId,
      startRowIndex: 1,
      endRowIndex: linhas + 2,
      startColumnIndex: 1,
      endColumnIndex: tabela.colunas + 1,
    };
    requests.push({ updateBorders: { range: faixaTabela, top: externa, bottom: externa, left: externa, right: externa } });
    requests.push({ updateBorders: { range: { ...faixaTabela, endRowIndex: 2 }, bottom: cab, innerVertical: cab } });
    requests.push({ repeatCell: {
      range: { ...faixaTabela, endRowIndex: 2 },
      cell: { userEnteredFormat: {
        backgroundColor: { red: 0.2, green: 0.25, blue: 0.3 },
        textFormat: { foregroundColor: { red: 1, green: 1, blue: 1 }, bold: true },
        horizontalAlignment: 'CENTER', verticalAlignment: 'MIDDLE',
      } },
      fields: 'userEnteredFormat.backgroundColor,userEnteredFormat.textFormat.foregroundColor,userEnteredFormat.textFormat.bold,userEnteredFormat.horizontalAlignment,userEnteredFormat.verticalAlignment',
    } });
    if (linhas > 0) {
      requests.push({ updateBorders: { range: { ...faixaTabela, startRowIndex: 2 }, innerHorizontal: interna, innerVertical: interna } });
      requests.push({ repeatCell: {
        range: { ...faixaTabela, startRowIndex: 2 },
        cell: { userEnteredFormat: { horizontalAlignment: 'CENTER', verticalAlignment: 'MIDDLE' } },
        fields: 'userEnteredFormat.horizontalAlignment,userEnteredFormat.verticalAlignment',
      } });
      requests.push({ repeatCell: {
        range: { sheetId, startRowIndex: 2, endRowIndex: linhas + 2, startColumnIndex: tabela.titulo + 1, endColumnIndex: tabela.titulo + 2 },
        cell: { userEnteredFormat: { horizontalAlignment: 'LEFT' } },
        fields: 'userEnteredFormat.horizontalAlignment',
      } });
      requests.push({ repeatCell: {
        range: { sheetId, startRowIndex: 2, endRowIndex: linhas + 2, startColumnIndex: tabela.moeda + 1, endColumnIndex: tabela.moeda + 2 },
        cell: { userEnteredFormat: { numberFormat: { type: 'CURRENCY', pattern: 'R$ #,##0.00' } } },
        fields: 'userEnteredFormat.numberFormat',
      } });
    }
  }
  if (requests.length) {
    await sheets.spreadsheets.batchUpdate({ spreadsheetId, requestBody: { requests } });
  }
}

// ------------------------------------------------------------ handler

export default async function handler(req, res) {
  try {
    const params = { ...(req.query || {}), ...(req.body || {}) };
    const action = texto(params.action);

    const auth = getAuth();
    const sheets = google.sheets({ version: 'v4', auth });
    const spreadsheetId = idPlanilha();

    if (action === 'ler') {
      return res.status(200).json(await lerTudo(sheets, spreadsheetId));
    }

    if (action === 'inserir' || action === 'editar' || action === 'deletar') {
      const aba = ABA_POR_TIPO[texto(params.tipo)];
      if (!aba) {
        return res.status(400).json({ result: 'error', message: `Tipo inválido: ${texto(params.tipo)}` });
      }
      const ids = await idsDasAbas(sheets, spreadsheetId);

      if (aba === ABA_CARTAO) {
        if (action === 'inserir') {
          const idCompra = await proximoIdCompra(sheets, spreadsheetId);
          await acrescentar(sheets, spreadsheetId, ABA_CARTAO, linhasDaCompra(idCompra, params));
          // Itens uma vez só, fora do laço das parcelas (o backend
          // antigo salvava os itens repetidos a cada parcela).
          await salvarItens(sheets, spreadsheetId, idCompra, itensDoParams(params));
          await formatarTabelas(sheets, spreadsheetId, ids);
          return res.status(200).json({ result: 'success', acao: 'inserir', idCompra });
        }

        let idCompra = inteiro(params.idCompra);
        if (!idCompra && inteiro(params.rowIndex) >= 3) {
          const celula = await lerValores(
            sheets, spreadsheetId, ABA_CARTAO, `B${inteiro(params.rowIndex)}:B${inteiro(params.rowIndex)}`,
          );
          idCompra = inteiro(celula[0] && celula[0][0]);
        }

        if (action === 'deletar') {
          if (idCompra) {
            await removerItensDaCompra(sheets, spreadsheetId, ids, idCompra);
            const linhas = await linhasDaCompraNaPlanilha(sheets, spreadsheetId, idCompra);
            await apagarLinhas(sheets, spreadsheetId, ids[ABA_CARTAO], linhas);
          } else if (inteiro(params.rowIndex) >= 3) {
            await apagarLinhas(sheets, spreadsheetId, ids[ABA_CARTAO], [inteiro(params.rowIndex)]);
          }
          await formatarTabelas(sheets, spreadsheetId, ids);
          return res.status(200).json({ result: 'success', acao: 'deletar' });
        }

        // editar: apaga as parcelas e os itens da compra e regrava.
        if (!idCompra) idCompra = await proximoIdCompra(sheets, spreadsheetId);
        await removerItensDaCompra(sheets, spreadsheetId, ids, idCompra);
        const linhas = await linhasDaCompraNaPlanilha(sheets, spreadsheetId, idCompra);
        if (inteiro(params.rowIndex) >= 3) linhas.push(inteiro(params.rowIndex));
        await apagarLinhas(sheets, spreadsheetId, ids[ABA_CARTAO], linhas);
        await acrescentar(sheets, spreadsheetId, ABA_CARTAO, linhasDaCompra(idCompra, params));
        await salvarItens(sheets, spreadsheetId, idCompra, itensDoParams(params));
        await formatarTabelas(sheets, spreadsheetId, ids);
        return res.status(200).json({ result: 'success', acao: 'editar', idCompra });
      }

      // Rendas / Despesas
      const linha = aba === ABA_RENDAS
        ? [dataTexto(params.data), numero(params.valor), texto(params.descricao), texto(params.categoria)]
        : [dataTexto(params.data), numero(params.valor), texto(params.descricao), texto(params.categoria), texto(params.forma)];

      if (action === 'inserir') {
        await acrescentar(sheets, spreadsheetId, aba, [linha]);
        await formatarTabelas(sheets, spreadsheetId, ids);
        return res.status(200).json({ result: 'success', acao: 'inserir' });
      }
      if (inteiro(params.rowIndex) < 3) {
        return res.status(400).json({ result: 'error', message: 'Linha inválida' });
      }
      if (action === 'editar') {
        const ultimaColuna = aba === ABA_RENDAS ? 'E' : 'F';
        await sheets.spreadsheets.values.update({
          spreadsheetId,
          range: faixa(aba, `B${inteiro(params.rowIndex)}:${ultimaColuna}${inteiro(params.rowIndex)}`),
          valueInputOption: 'RAW',
          requestBody: { values: [linha] },
        });
        return res.status(200).json({ result: 'success', acao: 'editar' });
      }
      await apagarLinhas(sheets, spreadsheetId, ids[aba], [inteiro(params.rowIndex)]);
      await formatarTabelas(sheets, spreadsheetId, ids);
      return res.status(200).json({ result: 'success', acao: 'deletar' });
    }

    if (action === 'deletarSubItem') {
      if (inteiro(params.rowItem) < 3) {
        return res.status(400).json({ result: 'error', message: 'Linha inválida' });
      }
      const ids = await idsDasAbas(sheets, spreadsheetId);
      await apagarLinhas(sheets, spreadsheetId, ids[ABA_ITENS], [inteiro(params.rowItem)]);
      await formatarTabelas(sheets, spreadsheetId, ids);
      return res.status(200).json({ result: 'success', acao: 'deletarSubItem' });
    }

    if (action === 'atualizarIdSubItemIndividual') {
      if (inteiro(params.rowItem) < 3 || !inteiro(params.novoId)) {
        return res.status(400).json({ result: 'error', message: 'Parâmetros inválidos' });
      }
      await gravarCelula(sheets, spreadsheetId, ABA_ITENS, `B${inteiro(params.rowItem)}`, inteiro(params.novoId));
      return res.status(200).json({ result: 'success', acao: 'atualizarIdSubItemIndividual' });
    }

    if (action === 'vincularManualLote') {
      const idAntigo = inteiro(params.idAntigo);
      const novoIdCompra = inteiro(params.novoIdCompra);
      const valores = await lerValores(sheets, spreadsheetId, ABA_ITENS, 'B3:B');
      let alterados = 0;
      for (let i = 0; i < valores.length; i++) {
        if (inteiro(valores[i][0]) === idAntigo) {
          await gravarCelula(sheets, spreadsheetId, ABA_ITENS, `B${i + 3}`, novoIdCompra);
          alterados++;
        }
      }
      return res.status(200).json({ result: 'success', acao: 'vincularManualLote', alterados });
    }

    return res.status(400).json({ result: 'error', message: 'Ação desconhecida.' });
  } catch (e) {
    console.error('[controle-gastos]', e);
    return res.status(500).json({
      result: 'error',
      message: e && e.message ? e.message : 'Erro interno.',
    });
  }
}
