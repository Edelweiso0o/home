import { google } from 'googleapis';
import { createHash } from 'crypto';

function getAuth() {
  const credentialsJson = process.env.GOOGLE_CREDENTIALS;
  if (!credentialsJson) throw new Error('GOOGLE_CREDENTIALS missing');
  const credentials = JSON.parse(credentialsJson);
  return new google.auth.GoogleAuth({
    credentials,
    scopes: ['https://www.googleapis.com/auth/spreadsheets'],
  });
}

function getDataHojeStr() {
  const d = new Date();
  const options = { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric' };
  return new Intl.DateTimeFormat('pt-BR', options).format(d);
}

function getHoraAtualStr() {
  const d = new Date();
  const options = { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false };
  return new Intl.DateTimeFormat('pt-BR', options).format(d);
}

// A planilha pode devolver a data em tres formatos:
//   "11/11/2026"  (texto)
//   46327         (serial do Sheets, dias desde 30/12/1899)
//   "2026-11-11"  (ISO)
// Esta funcao normaliza qualquer um deles para "DD/MM/AAAA",
// que e o formato usado em todas as comparacoes do sistema.
function normalizarData(valor) {
  if (valor === null || valor === undefined || valor === '') return '';

  const bruto = String(valor).trim();
  if (bruto === '') return '';

  // Serial do Sheets (dias desde 30/12/1899, com o bug do ano bissexto de 1900).
  // 25559 e o numero de dias entre essa epoca e 01/01/1970.
  // Conferido contra a planilha: 46327 = 11/11/2026.
  if (/^\d+(\.\d+)?$/.test(bruto)) {
    const serial = parseFloat(bruto);
    if (serial > 0 && serial < 100000) {
      const ms = Math.round((serial - 25559) * 86400 * 1000);
      const d = new Date(ms);
      if (!isNaN(d.getTime())) {
        return String(d.getUTCDate()).padStart(2, '0') + '/' +
               String(d.getUTCMonth() + 1).padStart(2, '0') + '/' +
               d.getUTCFullYear();
      }
    }
  }

  // ISO "2026-11-11" ou "2026-11-11T00:00:00"
  const iso = bruto.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[3]}/${iso[2]}/${iso[1]}`;

  // Ja em pt-BR: usa so a parte da data, caso venha hora junto
  const ptBr = bruto.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (ptBr) {
    return String(ptBr[1]).padStart(2, '0') + '/' + String(ptBr[2]).padStart(2, '0') + '/' + ptBr[3];
  }

  return bruto;
}

function parseDataPtBrParaMs(dataStr) {
  if (!dataStr) return 0;
  const partes = String(dataStr).trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!partes) return 0;
  return new Date(`${partes[3]}-${partes[2].padStart(2, '0')}-${partes[1].padStart(2, '0')}T00:00:00-03:00`).getTime();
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

// Regra fixa da planilha: a linha 1 e sempre vazia e o cabecalho fica na linha 2.
// O mapeamento de colunas usa o proprio texto do cabecalho, sem lista fixa de nomes,
// entao renomear ou criar colunas nao quebra o codigo.
const LINHA_CABECALHO = 1; // indice 0-based da linha 2

function parseSheetRows(rows) {
  if (!rows || rows.length === 0) {
    return { headerRowIndex: LINHA_CABECALHO, colMap: {}, dataRows: [] };
  }

  const colMap = {};
  const cabecalho = rows[LINHA_CABECALHO] || [];
  cabecalho.forEach((cell, idx) => {
    if (cell !== undefined && cell !== null && String(cell).trim() !== '') {
      colMap[String(cell).trim()] = idx;
    }
  });

  const dataRows = rows.slice(LINHA_CABECALHO + 1);
  return { headerRowIndex: LINHA_CABECALHO, colMap, dataRows };
}

// Abas que o painel de exclusao pode manipular.
// A ordem importa: e a mesma em que aparecem na tela.
const ABAS_PAINEL = ["Missões", "Progresso Diário", "Registro de Ponto", "Conquistas"];

// Titulo amigavel de cada aba, para o front nao precisar traduzir.
const ROTULO_ABA = {
  "Missões": "Missões",
  "Progresso Diário": "Progresso Diário",
  "Registro de Ponto": "Registro de Ponto",
  "Conquistas": "Conquistas"
};

// Colunas que devem aparecer na previa de cada aba.
// Primeiro ID da sequencia reescrita ao salvar a ordem das missoes.
const ID_INICIAL_MISSOES = 1001;

const COLUNAS_PREVIA = {
  "Missões": ["ID", "Título da Missão", "Cômodo", "Tempo Estimado (Minutos)", "Frequência (Dias)", "Prioridade"],
  "Progresso Diário": ["ID", "Data", "Título da Missão", "Cômodo", "Status", "Hora de Início", "Hora de Término"],
  "Registro de Ponto": ["ID Turno", "Data", "Hora Entrada", "Hora Saída", "Tempo Trabalhado", "Status do Turno"],
  "Conquistas": ["ID", "Título", "Raridade", "Tipo de Meta", "Filtro", "Meta", "Progresso Atual", "Status", "Data Conquista"]
};

// Le uma aba e devolve as linhas prontas para a previa, com o numero REAL da linha
// na planilha (1-based), que e o que o deleteDimension precisa.
async function lerAbaParaPainel(sheets, spreadsheetId, nomeAba) {
  const res = await sheets.spreadsheets.values.get({ spreadsheetId, range: `${nomeAba}!A:Z` });
  const rows = res.data.values || [];
  const { colMap, dataRows } = parseSheetRows(rows);

  const colunas = (COLUNAS_PREVIA[nomeAba] || []).filter(c => colMap[c] !== undefined);

  const linhas = dataRows
    .map((row, idx) => {
      const numeroLinha = idx + LINHA_CABECALHO + 2; // 1-based, linha 3 em diante
      const celulas = colunas.map(col => {
        const v = row[colMap[col]];
        return v === undefined || v === null ? "" : String(v);
      });
      // Considera vazia quando TODAS as colunas de previa estao em branco
      const vazia = celulas.every(v => v.trim() === "");
      return { numeroLinha, celulas, vazia };
    })
    .filter(l => !l.vazia); // linhas totalmente em branco nao aparecem

  return { colunas, linhas, colMap };
}

function normalizarStatusMissao(valor) {
  const chave = String(valor || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, '');
  if (['concluido', 'concluida', 'finalizado', 'finalizada'].includes(chave)) return 'Concluído';
  if (['cancelado', 'cancelada'].includes(chave)) return 'Cancelado';
  if (chave === 'emandamento') return 'Em Andamento';
  return 'Pendente';
}

// Linhas cruas da planilha -> objetos (mesmo formato que o front recebe).
function objetosDeLinhas(rows) {
  if (!rows || rows.length === 0) return [];

  const { colMap, dataRows } = parseSheetRows(rows);

  return dataRows.map((row, rIdx) => {
    let obj = { _linha: rIdx + (rows.length - dataRows.length + 1) }; 
    Object.keys(colMap).forEach(key => {
      obj[key] = row[colMap[key]] !== undefined ? row[colMap[key]] : '';
    });
    obj.id = obj["ID"] || obj["ID Turno"] || obj.id || "";
    obj.data = normalizarData(obj["Data"] || "");
    obj.titulo = obj["Título da Missão"] || "";
    obj.comodo = obj["Cômodo"] || "";
    obj.tempoEstimado = obj["Tempo Estimado (Minutos)"] || obj["Tempo Est. (min)"] || "";
    obj.tempoMedio = obj["Tempo Médio (Minutos)"] || "";
    obj.prioridade = obj["Prioridade"] || "";
    obj.frequenciaDias = parseInt(obj["Frequência (Dias)"] || 1, 10) || 1;
    // Ordem de execucao (coluna opcional "Ordem" na aba Missoes). 0 = sem ordem.
    obj.ordem = parseInt(obj["Ordem"], 10) || 0;
    obj.pulada = String(obj["Pulada"] || "").trim();
    obj.repetir = String(obj["Repetir"] || "").trim();
    obj.validade = normalizarData(obj["Validade"] || "");
    obj.missaoUnica = !!obj.validade;
    obj.status = obj["Status"] !== undefined ? normalizarStatusMissao(obj["Status"]) : obj["Status do Turno"] || "";
    if (obj["Status"] !== undefined) obj["Status"] = obj.status;
    return obj;
  });
}

async function getSheetData(sheets, spreadsheetId, rangeName) {
  const res = await sheets.spreadsheets.values.get({ spreadsheetId, range: rangeName });
  return objetosDeLinhas(res.data.values);
}

// Le varias abas numa chamada so (values.batchGet). Antes cada aba era uma
// chamada em fila; no bater ponto isso somava dezenas de idas ao Google.
// Devolve { range: linhas }.
async function lerAbas(sheets, spreadsheetId, ranges) {
  const res = await sheets.spreadsheets.values.batchGet({ spreadsheetId, ranges });
  const saida = {};
  (res.data.valueRanges || []).forEach((vr, i) => {
    saida[ranges[i]] = vr.values || [];
  });
  return saida;
}

// Cor das linhas internas da tabela (cinza claro). Serve tanto nas celulas de fundo
// escuro quanto no corpo: nao briga com nenhuma das duas areas.
// Paleta de bordas (regra do dono da planilha):
//   externa  -> MEDIA, preta
//   interna  -> FINA, laranja
//   cabecalho -> FINA, preta (interna e embaixo)
const COR_PRETA   = { red: 0, green: 0, blue: 0 };
const COR_LARANJA = { red: 1, green: 0.42, blue: 0 };
const BORDA_EXTERNA = { style: "SOLID_MEDIUM", color: COR_PRETA };
const BORDA_INTERNA = { style: "SOLID", color: COR_LARANJA };
const BORDA_CABECALHO = { style: "SOLID", color: COR_PRETA };

// Autoajuste de largura: autofit na coluna INTEIRA -> le a largura que o
// Sheets calculou -> reaplica com 10% de folga.
// Medir texto na mao nunca bateu (o Sheets mede com a fonte e o padding dele);
// quem manda e o autoResizeDimensions. Ele e a mesma coisa que o duplo clique
// no separador de coluna.
const FOLGA_LARGURA_COLUNA = 0.10;

async function autoajustarColunas(sheets, spreadsheetId, sheetId, startColumnIndex, endColumnIndex, colunasDaGrade) {
  const fimGrade = colunasDaGrade || endColumnIndex;
  try {
    // 1) autofit na coluna INTEIRA (a API so aceita recorte de linha no autofit de LINHA)
    await sheets.spreadsheets.batchUpdate({
      spreadsheetId,
      requestBody: {
        requests: [{
          autoResizeDimensions: {
            dimensions: { sheetId, dimension: "COLUMNS", startIndex: startColumnIndex, endIndex: fimGrade }
          }
        }]
      }
    });

    // 2) le a largura que o autofit achou
    const meta = await sheets.spreadsheets.get({
      spreadsheetId,
      includeGridData: true,
      fields: 'sheets(properties(sheetId),data(columnMetadata(pixelSize)))'
    });
    const aba = (meta.data.sheets || []).find(sh => sh.properties && sh.properties.sheetId === sheetId);
    const cols = (aba && aba.data && aba.data[0] && aba.data[0].columnMetadata) || [];

    // 3) reaplica com 10% de folga — uma chamada so para todas as colunas
    const requests = [];
    for (let i = startColumnIndex; i < endColumnIndex; i++) {
      const largura = parseInt(cols[i] && cols[i].pixelSize, 10);
      if (!Number.isFinite(largura) || largura <= 0) continue;
      requests.push({
        updateDimensionProperties: {
          range: { sheetId, dimension: "COLUMNS", startIndex: i, endIndex: i + 1 },
          properties: { pixelSize: Math.round(largura * (1 + FOLGA_LARGURA_COLUNA)) },
          fields: "pixelSize"
        }
      });
    }
    if (requests.length > 0) {
      await sheets.spreadsheets.batchUpdate({ spreadsheetId, requestBody: { requests } });
    }
  } catch (e) {
    console.error("[autoajustarColunas] ERRO:", e && e.message);
  }
}

// Coluna "tem dado" quando existe algum valor abaixo do cabecalho.
function colunaTemDado(rows, headerRowIndex, c) {
  for (let i = headerRowIndex + 1; i < rows.length; i++) {
    const v = rows[i] && rows[i][c];
    if (v !== undefined && v !== null && String(v).trim() !== '') return true;
  }
  return false;
}

// Ultima coluna que tem dado (corta colunas vazias da direita).
function ultimaColunaComDado(rows, headerRowIndex, startColumnIndex, endColumnIndex) {
  for (let c = endColumnIndex - 1; c >= startColumnIndex; c--) {
    if (colunaTemDado(rows, headerRowIndex, c)) return c;
  }
  return -1;
}

async function formatarTabelaCompleta(sheets, spreadsheetId, sheetName) {
  try {
    const meta = await sheets.spreadsheets.get({ spreadsheetId });
    const sheetObj = meta.data.sheets.find(s => s.properties.title === sheetName);
    if (!sheetObj) return;
    const sheetId = sheetObj.properties.sheetId;
    const colunasDaGrade = (sheetObj.properties.gridProperties && sheetObj.properties.gridProperties.columnCount) || 26;

    const resVals = await sheets.spreadsheets.values.get({ spreadsheetId, range: `${sheetName}!A:Z` });
    const rows = resVals.data.values || [];
    if (rows.length === 0) return;

    const { headerRowIndex, colMap } = parseSheetRows(rows);
    const validColIndexes = Object.values(colMap);
    if (validColIndexes.length === 0 || headerRowIndex === -1) return;

    const startRowIndex = headerRowIndex;

    // ULTIMA LINHA COM DADO, de verdade.
    // rows.length e o tamanho do range lido (A:Z), nao dos dados: pode ter
    // centenas de linhas vazias no fim. Formatar por rows.length pinta
    // borda em celula vazia (foi o bug de 763 linhas vazias no Progresso Diario).
    let endRowIndex = headerRowIndex + 1;
    for (let i = rows.length - 1; i > headerRowIndex; i--) {
      const row = rows[i] || [];
      const temDado = validColIndexes.some(cIdx => String(row[cIdx] ?? "").trim() !== "");
      if (temDado) {
        endRowIndex = i + 1;
        break;
      }
    }

    const primeiraCol = Math.min(...validColIndexes);
    const ultimaColDado = ultimaColunaComDado(rows, headerRowIndex, primeiraCol, Math.max(...validColIndexes) + 1);
    // Sem nenhuma linha de dado: formata so o cabecalho (nada de borda no vazio).
    const startColumnIndex = primeiraCol;
    const endColumnIndex = ultimaColDado >= primeiraCol ? ultimaColDado + 1 : Math.max(...validColIndexes) + 1;

    let requests = [
      {
        // Filtro sai ANTES de qualquer largura: filtro ativo faz a API rejeitar
        // autoResizeDimensions. Reinstalado no fim, com o range novo.
        clearBasicFilter: { sheetId }
      },
      {
        // Aba inteira em CLIP: nenhuma celula desta aba quebra linha, nem as
        // que estao fora da tabela (cabecalho de topo, rodape, notas).
        repeatCell: {
          range: { sheetId },
          cell: { userEnteredFormat: { wrapStrategy: "CLIP" } },
          fields: "userEnteredFormat.wrapStrategy"
        }
      },
      {
        repeatCell: {
          range: { sheetId, startRowIndex: startRowIndex + 1, endRowIndex, startColumnIndex, endColumnIndex },
          cell: {
            userEnteredFormat: {
              horizontalAlignment: "CENTER",
              verticalAlignment: "MIDDLE",
              // CLIP: nada de quebra de linha. A largura vem do autofit +10%,
              // entao o texto cabe numa linha so.
              wrapStrategy: "CLIP",
              textFormat: { fontFamily: "Roboto", fontSize: 10 }
            }
          },
          fields: "userEnteredFormat.horizontalAlignment,userEnteredFormat.verticalAlignment,userEnteredFormat.wrapStrategy,userEnteredFormat.textFormat"
        }
      }
    ];

    const tituloColIdx = colMap["Título da Missão"];
    if (tituloColIdx !== undefined) {
      requests.push({
        repeatCell: {
          range: { sheetId, startRowIndex: startRowIndex + 1, endRowIndex, startColumnIndex: tituloColIdx, endColumnIndex: tituloColIdx + 1 },
          cell: { userEnteredFormat: { horizontalAlignment: "LEFT" } },
          fields: "userEnteredFormat.horizontalAlignment"
        }
      });
    }

    requests.push({
      repeatCell: {
        range: { sheetId, startRowIndex, endRowIndex: startRowIndex + 1, startColumnIndex, endColumnIndex },
        cell: {
          userEnteredFormat: {
            backgroundColor: { red: 0.2, green: 0.25, blue: 0.3 },
            textFormat: { fontFamily: "Roboto", fontSize: 10, bold: true, foregroundColor: { red: 1, green: 1, blue: 1 } },
            horizontalAlignment: "CENTER",
            verticalAlignment: "MIDDLE",
            wrapStrategy: "CLIP"
          }
        },
        fields: "userEnteredFormat.backgroundColor,userEnteredFormat.textFormat,userEnteredFormat.horizontalAlignment,userEnteredFormat.verticalAlignment,userEnteredFormat.wrapStrategy"
      }
    });

    // 1) Borda externa da tabela inteira: MEDIA, preta
    requests.push({
      updateBorders: {
        range: { sheetId, startRowIndex, endRowIndex, startColumnIndex, endColumnIndex },
        top:    BORDA_EXTERNA,
        bottom: BORDA_EXTERNA,
        left:   BORDA_EXTERNA,
        right:  BORDA_EXTERNA
      }
    });

    // 2) Bordas internas do corpo: FINA, laranja
    if (endRowIndex > startRowIndex + 1) {
      requests.push({
        updateBorders: {
          range: { sheetId, startRowIndex: startRowIndex + 1, endRowIndex, startColumnIndex, endColumnIndex },
          innerHorizontal: BORDA_INTERNA,
          innerVertical:   BORDA_INTERNA
        }
      });
    }

    // 3) Cabecalho: FINA, preta (interna e embaixo).
    // Vem por ULTIMO para sobrescrever o laranja do passo 2 na faixa do cabecalho.
    requests.push({
      updateBorders: {
        range: { sheetId, startRowIndex, endRowIndex: startRowIndex + 1, startColumnIndex, endColumnIndex },
        bottom: BORDA_CABECALHO,
        innerVertical: BORDA_CABECALHO
      }
    });

    await sheets.spreadsheets.batchUpdate({ spreadsheetId, requestBody: { requests } });

    // 4) Largura das colunas: autofit na coluna INTEIRA + 10% de folga.
    // Da coluna 1 ate a ultima coluna da grade (nao so as com dado): o Sheets
    // mede cada uma pelo conteudo real; coluna vazia fica no minimo dele.
    await autoajustarColunas(sheets, spreadsheetId, sheetId, 0, colunasDaGrade, colunasDaGrade);

    // 5) Filtro em todas as colunas da tabela (seta de filtro no cabecalho).
    // DEPOIS do autofit: filtro ativo faz a API rejeitar autoResizeDimensions.
    try {
      await sheets.spreadsheets.batchUpdate({
        spreadsheetId,
        requestBody: {
          requests: [{
            setBasicFilter: {
              filter: { range: { sheetId, startRowIndex, endRowIndex, startColumnIndex, endColumnIndex } }
            }
          }]
        }
      });
    } catch (eF) {
      console.error("[formatarTabelaCompleta] filtro:", eF && eF.message);
    }

    // 6) Primeira coluna (a faixa em branco antes do ID) com a mesma largura em
    //    todas as abas: valor fixo, para ficar identica em qualquer tabela.
    try {
      if (startColumnIndex > 0) {
        await sheets.spreadsheets.batchUpdate({
          spreadsheetId,
          requestBody: {
            requests: [{
              updateDimensionProperties: {
                range: { sheetId, dimension: "COLUMNS", startIndex: 0, endIndex: startColumnIndex },
                properties: { pixelSize: 44 },
                fields: "pixelSize"
              }
            }]
          }
        });
      }
    } catch (eC) {
      console.error("[formatarTabelaCompleta] largura coluna 1:", eC && eC.message);
    }

    // 7) Autofit+10% DE NOVO, agora com o filtro ja no lugar: e isto que faz
    //    toda coluna ficar maior que o autofit.
    await autoajustarColunas(sheets, spreadsheetId, sheetId, 0, colunasDaGrade, colunasDaGrade);
  } catch (e) {
    console.error(`Erro ao formatar tabela ${sheetName}:`, e);
  }
}

// Formata SO as linhas recem-anexadas: centro/meio/CLIP, fonte, bordas
// internas laranja e a borda externa media preta fechando a tabela na
// ultima linha. Largura de coluna, cabecalho e filtro ja estao formatados
// de antes e nao mudam ao anexar linha — reaplicar a formatacao completa
// (formatarTabelaCompleta, ~11 chamadas) a cada bater ponto era o que
// segurava a resposta. linhaInicio/linhaFim sao 1-based, inclusivas.
async function formatarLinhasNovas(sheets, spreadsheetId, sheetName, linhaInicio, linhaFim, colMap) {
  try {
    const meta = await sheets.spreadsheets.get({ spreadsheetId });
    const sheetObj = meta.data.sheets.find(sh => sh.properties.title === sheetName);
    if (!sheetObj) return;
    const sheetId = sheetObj.properties.sheetId;
    const cols = Object.values(colMap);
    if (cols.length === 0) return;
    const startColumnIndex = Math.min(...cols);
    const endColumnIndex = Math.max(...cols) + 1;
    const startRowIndex = linhaInicio - 1;
    const endRowIndex = linhaFim;
    const requests = [
      {
        repeatCell: {
          range: { sheetId, startRowIndex, endRowIndex, startColumnIndex, endColumnIndex },
          cell: {
            userEnteredFormat: {
              horizontalAlignment: "CENTER",
              verticalAlignment: "MIDDLE",
              wrapStrategy: "CLIP",
              textFormat: { fontFamily: "Roboto", fontSize: 10 }
            }
          },
          fields: "userEnteredFormat.horizontalAlignment,userEnteredFormat.verticalAlignment,userEnteredFormat.wrapStrategy,userEnteredFormat.textFormat"
        }
      },
      {
        updateBorders: {
          range: { sheetId, startRowIndex, endRowIndex, startColumnIndex, endColumnIndex },
          left: BORDA_EXTERNA,
          right: BORDA_EXTERNA,
          bottom: BORDA_EXTERNA,
          innerHorizontal: BORDA_INTERNA,
          innerVertical: BORDA_INTERNA
        }
      }
    ];
    const tituloColIdx = colMap["Título da Missão"];
    if (tituloColIdx !== undefined) {
      requests.push({
        repeatCell: {
          range: { sheetId, startRowIndex, endRowIndex, startColumnIndex: tituloColIdx, endColumnIndex: tituloColIdx + 1 },
          cell: { userEnteredFormat: { horizontalAlignment: "LEFT" } },
          fields: "userEnteredFormat.horizontalAlignment"
        }
      });
    }
    await sheets.spreadsheets.batchUpdate({ spreadsheetId, requestBody: { requests } });
  } catch (e) {
    console.error(`Erro ao formatar linhas novas de ${sheetName}:`, e && e.message);
  }
}

// ===== NOVO FLUXO DE MISSOES (v3.0.0) =====
// A missao pra hoje aparece no site direto do catalogo (aba Missoes), sem
// gravar nada no Progresso Diario. So ao INICIAR (ou concluir pelo ajuste
// de tempo) a linha nasce no Progresso. Colunas no fim da aba Missoes:
//   Pulada   - marca do pulo (sem data; limpa ao bater o ponto)
//   Repetir  - numero romano da repeticao pedida (II, III; limpa no ponto)
//   Validade - data da missao unica (vazia = recorrente)
const COLUNAS_NOVAS_MISSOES = ["Pulada", "Repetir", "Validade"];

const chaveMissao = (t, c) => String(t || "").trim().toLowerCase() + "|" + String(c || "").trim().toLowerCase();

function separarSufixoRomano(titulo) {
  const t = String(titulo || "").trim();
  const m = t.match(/^(.*?)\s+([IVXLC]+)$/i);
  if (!m) return { base: t, romano: 0 };
  const val = { I: 1, V: 5, X: 10, L: 50, C: 100 };
  let total = 0, anterior = 0;
  for (const ch of m[2].toUpperCase().split('').reverse()) {
    const v = val[ch] || 0;
    if (v < anterior) total -= v; else { total += v; anterior = v; }
  }
  if (total < 2) return { base: t, romano: 0 };
  return { base: m[1].trim(), romano: total };
}

function intParaRomano(n) {
  const tabela = [[10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
  let resto = n, saida = '';
  for (const [v, r] of tabela) while (resto >= v) { saida += r; resto -= v; }
  return saida || 'I';
}

// Garante as colunas Pulada/Repetir/Validade no FIM da aba Missoes.
// Devolve as linhas (ja com os cabecalhos novos, se criou).
async function garantirColunasMissoes(sheets, spreadsheetId, rows) {
  rows = rows || [];
  const { colMap } = parseSheetRows(rows);
  const faltando = COLUNAS_NOVAS_MISSOES.filter(c => colMap[c] === undefined);
  if (faltando.length === 0) return rows;
  let proximaCol = Math.max(-1, ...Object.values(colMap)) + 1;
  const updates = faltando.map(nome => {
    const col = proximaCol++;
    return { range: `Missões!${columnToLetter(col + 1)}${LINHA_CABECALHO + 1}`, values: [[nome]], _col: col, _nome: nome };
  });
  await sheets.spreadsheets.values.batchUpdate({
    spreadsheetId,
    requestBody: { valueInputOption: 'RAW', data: updates.map(({ range, values }) => ({ range, values })) }
  });
  const novas = rows.map(r => (r || []).slice());
  while (novas.length <= LINHA_CABECALHO) novas.push([]);
  updates.forEach(u => { novas[LINHA_CABECALHO][u._col] = u._nome; });
  try { await formatarTabelaCompleta(sheets, spreadsheetId, "Missões"); } catch (e) { /* formato nao trava o fluxo */ }
  return novas;
}

// Tempo que a missao mostra na lista: Tempo Medio da planilha, senao o estimado.
function tempoDaMissaoCatalogo(m) {
  const medio = parseFloat(m.tempoMedio);
  if (!isNaN(medio) && medio > 0) return medio;
  return m.tempoEstimado || 15;
}

// Monta a lista de hoje SEM gravar nada: linhas de hoje do Progresso
// (iniciadas/concluidas) + missoes do catalogo pra hoje que ainda nao
// foram iniciadas (origem "catalogo") + repetidas pedidas (origem
// "repetida"). Sem ponto batido hoje, a lista de hoje vem vazia
// (site zerado); o historico de dias anteriores vai junto sempre.
function montarMissoes(progresso, catalogo, hojeStr, tevePontoHoje) {
  const historico = (progresso || []).filter(p => normalizarData(p.data) !== hojeStr);
  if (!tevePontoHoje) return historico;

  const hojeMs = parseDataPtBrParaMs(hojeStr);
  const doProgressoHoje = (progresso || []).filter(p => normalizarData(p.data) === hojeStr);
  const lista = doProgressoHoje.map(p => ({ ...p, origem: 'progresso' }));
  const chavesProgresso = new Set(doProgressoHoje.map(p => chaveMissao(p.titulo, p.comodo)));

  (catalogo || []).forEach(m => {
    if (!m.titulo) return;
    const chave = chaveMissao(m.titulo, m.comodo);
    const validade = normalizarData(m.validade || m["Validade"] || "");
    const pulada = String(m.pulada || m["Pulada"] || "").trim() !== "";

    if (validade) {
      // Unica: so aparece no dia da validade, se nao foi pulada nem iniciada.
      if (validade === hojeStr && !pulada && !chavesProgresso.has(chave)) {
        lista.push({
          ...m, data: hojeStr, status: 'Pendente', origem: 'catalogo',
          missaoUnica: true, tempoEstimado: tempoDaMissaoCatalogo(m)
        });
      }
      return;
    }

    // Recorrente pra hoje: Proxima <= hoje (vazia = pra hoje, como antes).
    const proximaMs = parseDataPtBrParaMs(normalizarData(m["Próxima"] || ""));
    const praHoje = !(proximaMs > 0 && proximaMs > hojeMs);
    if (praHoje && !pulada && !chavesProgresso.has(chave)) {
      lista.push({
        ...m, data: hojeStr, status: 'Pendente', origem: 'catalogo',
        missaoUnica: false, tempoEstimado: tempoDaMissaoCatalogo(m)
      });
    }

    // Repetidas pedidas: coluna Repetir guarda o maior romano pedido.
    // As pendentes sao os romanos acima do maior ja existente hoje no
    // Progresso, ate o pedido (repetir 2x sem iniciar mostra II e III).
    const pedido = separarSufixoRomano("x " + String(m.repetir || m["Repetir"] || "").trim()).romano;
    if (pedido >= 2 && !pulada) {
      let maiorExistente = 1;
      doProgressoHoje.forEach(p => {
        if (String(p.comodo || "").trim().toLowerCase() !== String(m.comodo || "").trim().toLowerCase()) return;
        const s = separarSufixoRomano(p.titulo);
        if (s.base.toLowerCase() !== String(m.titulo).trim().toLowerCase()) return;
        const peso = s.romano === 0 ? 1 : s.romano;
        if (peso > maiorExistente) maiorExistente = peso;
      });
      for (let n = maiorExistente + 1; n <= pedido; n++) {
        const tituloRep = `${m.titulo} ${intParaRomano(n)}`;
        if (chavesProgresso.has(chaveMissao(tituloRep, m.comodo))) continue;
        lista.push({
          ...m, titulo: tituloRep, data: hojeStr, status: 'Pendente',
          origem: 'repetida', missaoUnica: false, tempoEstimado: tempoDaMissaoCatalogo(m)
        });
      }
    }
  });

  return historico.concat(lista);
}

// Rotina do bater ponto (entrada = novo turno): limpa as colunas Pulada e
// Repetir e apaga as unicas vencidas. Devolve as linhas do catalogo ja
// refletindo a limpeza, para montar a lista sem reler a aba.
async function rotinaBaterPonto(sheets, spreadsheetId, missoesValores, hojeStr) {
  let rows = await garantirColunasMissoes(sheets, spreadsheetId, missoesValores || []);
  const { colMap, dataRows } = parseSheetRows(rows);
  const hojeMs = parseDataPtBrParaMs(hojeStr);
  const updates = [];
  const linhasApagar = [];

  dataRows.forEach((row, idx) => {
    const linha = idx + LINHA_CABECALHO + 2;
    const validade = colMap["Validade"] !== undefined ? normalizarData(row[colMap["Validade"]] || "") : "";
    if (validade && parseDataPtBrParaMs(validade) < hojeMs) {
      linhasApagar.push(linha);
      return;
    }
    ["Pulada", "Repetir"].forEach(nome => {
      if (colMap[nome] !== undefined && String(row[colMap[nome]] || "").trim() !== "") {
        updates.push({ range: `Missões!${columnToLetter(colMap[nome] + 1)}${linha}`, values: [[""]] });
      }
    });
  });

  if (updates.length > 0) {
    await sheets.spreadsheets.values.batchUpdate({
      spreadsheetId,
      requestBody: { valueInputOption: 'RAW', data: updates }
    });
  }
  if (linhasApagar.length > 0) {
    const meta = await sheets.spreadsheets.get({ spreadsheetId });
    const aba = (meta.data.sheets || []).find(sh => sh.properties.title === "Missões");
    if (aba) {
      const requests = linhasApagar.sort((a, b) => b - a).map(linha => ({
        deleteDimension: { range: { sheetId: aba.properties.sheetId, dimension: "ROWS", startIndex: linha - 1, endIndex: linha } }
      }));
      await sheets.spreadsheets.batchUpdate({ spreadsheetId, requestBody: { requests } });
    }
  }

  // Reflete a limpeza nas linhas em memoria.
  const apagar = new Set(linhasApagar);
  rows = rows.filter((_, i) => !apagar.has(i + 1)).map(r => (r || []).slice());
  const parsed = parseSheetRows(rows);
  parsed.dataRows.forEach(row => {
    ["Pulada", "Repetir"].forEach(nome => {
      if (parsed.colMap[nome] !== undefined) row[parsed.colMap[nome]] = "";
    });
  });
  return rows;
}

// Acha a linha do catalogo por titulo+cômodo (titulo base, sem romano).
function acharLinhaCatalogo(missoesValores, titulo, comodo) {
  const { colMap, dataRows } = parseSheetRows(missoesValores || []);
  const alvoT = String(titulo || "").trim().toLowerCase();
  const alvoC = String(comodo || "").trim().toLowerCase();
  for (let idx = 0; idx < dataRows.length; idx++) {
    const row = dataRows[idx];
    const t = String(row[colMap["Título da Missão"]] || "").trim().toLowerCase();
    const c = colMap["Cômodo"] !== undefined ? String(row[colMap["Cômodo"]] || "").trim().toLowerCase() : "";
    if (t === alvoT && c === alvoC) return { linha: idx + LINHA_CABECALHO + 2, row, colMap };
  }
  return null;
}

// Cria a linha da missao no Progresso Diario (iniciar/concluir sem linha).
// ID = ultimo ID do Progresso + 1. Devolve o ID novo.
async function criarLinhaProgresso(sheets, spreadsheetId, dados, status, horaInicio, horaFim, hojeStr) {
  const progRes = await sheets.spreadsheets.values.get({ spreadsheetId, range: "Progresso Diário!A:Z" });
  const rows = progRes.data.values || [];
  const { colMap, dataRows } = parseSheetRows(rows);
  let maxId = 999;
  dataRows.forEach(r => {
    const idVal = parseInt(r[colMap["ID"]], 10);
    if (!isNaN(idVal) && idVal > maxId) maxId = idVal;
  });
  const novoId = maxId + 1;
  const nextRow = rows.length + 1;
  const rowArray = new Array(Math.max(...Object.values(colMap), 0) + 1).fill("");
  const por = (nome, valor) => { if (colMap[nome] !== undefined) rowArray[colMap[nome]] = valor; };
  por("ID", novoId);
  por("Data", hojeStr);
  por("Título da Missão", dados.titulo);
  por("Cômodo", dados.comodo);
  if (colMap["Tempo Estimado (Minutos)"] !== undefined) por("Tempo Estimado (Minutos)", dados.tempoEstimado);
  else por("Tempo Est. (min)", dados.tempoEstimado);
  por("Frequência (Dias)", dados.frequenciaDias || 1);
  por("Prioridade", dados.prioridade || "Média");
  por("Status", status);
  por("Hora de Início", horaInicio || "");
  por("Hora de Término", horaFim || "");
  await sheets.spreadsheets.values.append({
    spreadsheetId,
    range: `Progresso Diário!A${nextRow}`,
    valueInputOption: 'USER_ENTERED',
    requestBody: { values: [rowArray] }
  });
  await formatarLinhasNovas(sheets, spreadsheetId, "Progresso Diário", nextRow, nextRow, colMap);
  return novoId;
}

// Apaga a linha da missao unica do catalogo (ao iniciar/concluir).
async function apagarUnicaDoCatalogo(sheets, spreadsheetId, titulo, comodo) {
  const res = await sheets.spreadsheets.values.get({ spreadsheetId, range: "Missões!A:Z" });
  const achada = acharLinhaCatalogo(res.data.values || [], titulo, comodo);
  if (!achada) return false;
  if (achada.colMap["Validade"] === undefined) return false;
  if (!normalizarData(achada.row[achada.colMap["Validade"]] || "")) return false;
  const meta = await sheets.spreadsheets.get({ spreadsheetId });
  const aba = (meta.data.sheets || []).find(sh => sh.properties.title === "Missões");
  if (!aba) return false;
  await sheets.spreadsheets.batchUpdate({
    spreadsheetId,
    requestBody: { requests: [{ deleteDimension: { range: { sheetId: aba.properties.sheetId, dimension: "ROWS", startIndex: achada.linha - 1, endIndex: achada.linha } } }] }
  });
  return true;
}

// ===== CONQUISTAS (TROFEUS) =====
// Aba "Conquistas": linha 1 vazia, cabecalho na linha 2, dados da linha 3, coluna A vazia.
const ABA_CONQUISTAS = "Conquistas";
const COLS_CONQUISTAS = ["ID", "Título", "Descrição", "Ícone", "Raridade", "Tipo de Meta", "Filtro", "Meta", "Progresso Atual", "Status", "Data Conquista"];
const TIPOS_META = {
  missoes_total: "Missões concluídas (total)",
  missoes_comodo: "Missões concluídas em um cômodo",
  missoes_tarefa: "Vezes que concluiu uma tarefa",
  dias_trabalhados: "Dias trabalhados",
  tempo_economizado: "Tempo economizado (min)"
};
const RARIDADES = ["Comum", "Raro", "Épico", "Lendário"];

const CONQUISTAS_INICIAIS = [
  // --- Primeiros passos ---
  ["Primeiro Passo", "Conclua sua primeira missão.", "🧹", "Comum", "missoes_total", "", 1],
  ["Mãos à Obra", "Conclua 10 missões.", "🧽", "Comum", "missoes_total", "", 10],
  ["Faxineiro Dedicado", "Conclua 50 missões.", "🪣", "Raro", "missoes_total", "", 50],
  ["Veterano do Pano", "Conclua 100 missões.", "🧴", "Raro", "missoes_total", "", 100],
  ["Mestre da Limpeza", "Conclua 200 missões.", "💎", "Épico", "missoes_total", "", 200],
  ["Lenda Viva da Casa", "Conclua 500 missões.", "🌟", "Lendário", "missoes_total", "", 500],
  ["Imortal do Esfregão", "Conclua 1000 missões.", "☄️", "Lendário", "missoes_total", "", 1000],

  // --- Dias trabalhados ---
  ["Primeiro Turno", "Trabalhe 1 dia.", "🕐", "Comum", "dias_trabalhados", "", 1],
  ["Ciclo Completo", "Trabalhe 9 dias.", "📅", "Raro", "dias_trabalhados", "", 9],
  ["Meia Maratona", "Trabalhe 25 dias.", "🏃", "Raro", "dias_trabalhados", "", 25],
  ["Cinquentão", "Trabalhe 50 dias.", "🎖️", "Épico", "dias_trabalhados", "", 50],
  ["Centenário", "Trabalhe 100 dias.", "💯", "Lendário", "dias_trabalhados", "", 100],
  ["Ano de Serviço", "Trabalhe 365 dias.", "🗓️", "Lendário", "dias_trabalhados", "", 365],

  // --- Tempo economizado ---
  ["Relâmpago", "Economize 60 minutos no total.", "⚡", "Épico", "tempo_economizado", "", 60],
  ["Cronômetro Quebrado", "Economize 120 minutos no total.", "⏱️", "Raro", "tempo_economizado", "", 120],
  ["Meio Dia Livre", "Economize 480 minutos (8 horas) no total.", "🌤️", "Épico", "tempo_economizado", "", 480],
  ["Férias Antecipadas", "Economize 1440 minutos (24 horas) no total.", "🏖️", "Lendário", "tempo_economizado", "", 1440],
  ["Doador de Tempo", "Economize 2880 minutos (48 horas) no total.", "⌛", "Lendário", "tempo_economizado", "", 2880],

  // --- Por cômodo ---
  ["Cozinheiro de Elite", "Conclua 25 missões na Cozinha.", "🍳", "Raro", "missoes_comodo", "Cozinha", 25],
  ["Chef Estrelado", "Conclua 100 missões na Cozinha.", "👨‍🍳", "Épico", "missoes_comodo", "Cozinha", 100],
  ["Banheiro Brilhando", "Conclua 25 missões no Banheiro.", "🚿", "Raro", "missoes_comodo", "Banheiro", 25],
  ["Sanitário Perfeito", "Conclua 100 missões no Banheiro.", "🧼", "Épico", "missoes_comodo", "Banheiro", 100],
  ["Quarto dos Sonhos", "Conclua 25 missões no Quarto.", "🛏️", "Raro", "missoes_comodo", "Quarto", 25],
  ["Sono dos Justos", "Conclua 100 missões no Quarto.", "😴", "Épico", "missoes_comodo", "Quarto", 100],
  ["Sala de Estar VIP", "Conclua 25 missões na Sala.", "🛋️", "Raro", "missoes_comodo", "Sala", 25],
  ["Cinema em Casa", "Conclua 100 missões na Sala.", "📺", "Épico", "missoes_comodo", "Sala", 100],
  ["Roupa no Varal", "Conclua 25 missões na Lavanderia.", "🧺", "Raro", "missoes_comodo", "Lavanderia", 25],
  ["Lavanderia Industrial", "Conclua 100 missões na Lavanderia.", "🌀", "Épico", "missoes_comodo", "Lavanderia", 100],
  ["Jardineiro Caprichoso", "Conclua 25 missões no Quintal.", "🌱", "Raro", "missoes_comodo", "Quintal", 25],
  ["Guardião do Quintal", "Conclua 100 missões no Quintal.", "🌳", "Épico", "missoes_comodo", "Quintal", 100],
  ["Corredor Impecável", "Conclua 25 missões no Corredor.", "🚪", "Raro", "missoes_comodo", "Corredor", 25],
  ["Passagem Limpa", "Conclua 100 missões no Corredor.", "✨", "Épico", "missoes_comodo", "Corredor", 100]
];


function chaveTipoMeta(valor) {
  const v = String(valor || "").trim();
  if (TIPOS_META[v]) return v;
  const achada = Object.keys(TIPOS_META).find(k => TIPOS_META[k].toLowerCase() === v.toLowerCase());
  return achada || "";
}

function horaParaSeg(h) {
  const m = String(h || "").trim().match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  return m ? (+m[1]) * 3600 + (+m[2]) * 60 + (+(m[3] || 0)) : null;
}

function normTxt(s) {
  return String(s || "").normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

async function garantirAbaConquistas(sheets, spreadsheetId) {
  const meta = await sheets.spreadsheets.get({ spreadsheetId });
  if (meta.data.sheets.some(s => s.properties.title === ABA_CONQUISTAS)) return false;

  await sheets.spreadsheets.batchUpdate({
    spreadsheetId,
    requestBody: { requests: [{ addSheet: { properties: { title: ABA_CONQUISTAS } } }] }
  });

  const linhas = CONQUISTAS_INICIAIS.map((c, i) => [
    1000 + i + 1, c[0], c[1], c[2], c[3], TIPOS_META[c[4]], c[5], c[6], 0, "Bloqueada", ""
  ]);
  await sheets.spreadsheets.values.update({
    spreadsheetId,
    range: `${ABA_CONQUISTAS}!B2`,
    valueInputOption: 'RAW',
    requestBody: { values: [COLS_CONQUISTAS, ...linhas] }
  });
  await formatarTabelaCompleta(sheets, spreadsheetId, ABA_CONQUISTAS);
  return true;
}

async function lerConquistasBrutas(sheets, spreadsheetId) {
  const res = await sheets.spreadsheets.values.get({ spreadsheetId, range: `${ABA_CONQUISTAS}!A:Z` });
  const rows = res.data.values || [];
  const { colMap, dataRows } = parseSheetRows(rows);
  const g = (row, nome) => (colMap[nome] !== undefined && row[colMap[nome]] !== undefined) ? String(row[colMap[nome]]) : "";
  const lista = [];
  dataRows.forEach((row, idx) => {
    if (!g(row, "Título").trim()) return;
    const tipoChave = chaveTipoMeta(g(row, "Tipo de Meta"));
    if (!tipoChave) return; // tipo removido (dias zerados/sequencia): nao mostra nem conta
    lista.push({
      linha: idx + LINHA_CABECALHO + 2,
      id: g(row, "ID"),
      titulo: g(row, "Título"),
      descricao: g(row, "Descrição"),
      icone: g(row, "Ícone") || "🏆",
      raridade: RARIDADES.includes(g(row, "Raridade")) ? g(row, "Raridade") : "Comum",
      tipoChave,
      tipo: TIPOS_META[tipoChave] || g(row, "Tipo de Meta"),
      filtro: g(row, "Filtro"),
      meta: Math.max(1, parseFloat(g(row, "Meta")) || 1),
      progresso: parseFloat(g(row, "Progresso Atual")) || 0,
      status: normTxt(g(row, "Status")).startsWith("desbloq") ? "Desbloqueada" : "Bloqueada",
      dataConquista: g(row, "Data Conquista")
    });
  });
  return { lista, colMap, totalLinhas: rows.length, rows };
}

// Acrescenta na aba Conquistas as conquistas do catalogo (CONQUISTAS_INICIAIS)
// que ainda nao existem la, sem mexer nas que o usuario criou nem no progresso
// das que ja existem. Roda antes de avaliar, entao conquistas novas entram
// desbloqueadas na hora se a meta ja foi batida.
async function garantirConquistasDoCatalogo(sheets, spreadsheetId, lista, colMap) {
  const existentes = new Set((lista || []).map(c => normTxt(c.titulo)));
  const faltando = CONQUISTAS_INICIAIS.filter(c => !existentes.has(normTxt(c[0])));
  if (faltando.length === 0) return 0;
  if (!colMap || Object.keys(colMap).length === 0) return 0;

  let maxId = 1000;
  (lista || []).forEach(c => { const n = parseInt(c.id, 10); if (!isNaN(n) && n > maxId) maxId = n; });

  const ordem = COLS_CONQUISTAS.filter(n => colMap[n] !== undefined);
  const data = [];
  faltando.forEach((c, i) => {
    const linha = LINHA_CABECALHO + 2 + (lista || []).length + i;
    const valores = {
      "ID": maxId + 1 + i,
      "Título": c[0],
      "Descrição": c[1],
      "Ícone": c[2],
      "Raridade": c[3],
      "Tipo de Meta": TIPOS_META[c[4]] || c[4],
      "Filtro": c[5],
      "Meta": c[6],
      "Progresso Atual": 0,
      "Status": "Bloqueada",
      "Data Conquista": ""
    };
    ordem.forEach(nome => {
      data.push({ range: `${ABA_CONQUISTAS}!${columnToLetter(colMap[nome] + 1)}${linha}`, values: [[valores[nome]]] });
    });
  });

  await sheets.spreadsheets.values.batchUpdate({ spreadsheetId, requestBody: { valueInputOption: 'RAW', data } });
  await formatarTabelaCompleta(sheets, spreadsheetId, ABA_CONQUISTAS);
  return faltando.length;
}

function calcularMetricasConquistas(progresso, turnos) {
  const concl = (progresso || []).filter(p => p.status === 'Concluído');
  const diasTurno = new Set();
  (turnos || []).forEach(t => { const d = normalizarData(t.data); if (d) diasTurno.add(d); });

  let economizadoSeg = 0;
  concl.forEach(p => {
    const est = (parseFloat(p.tempoEstimado) || 0) * 60;
    const ini = horaParaSeg(p["Hora de Início"]);
    const fim = horaParaSeg(p["Hora de Término"]);
    if (est > 0 && ini !== null && fim !== null && fim >= ini) {
      const real = fim - ini;
      if (est > real) economizadoSeg += (est - real);
    }
  });

  return { concl, diasTrabalhados: diasTurno.size, economizadoMin: Math.floor(economizadoSeg / 60) };
}

function progressoDaConquista(c, m) {
  switch (c.tipoChave) {
    case 'missoes_total': return m.concl.length;
    case 'missoes_comodo': return m.concl.filter(p => normTxt(p.comodo) === normTxt(c.filtro)).length;
    case 'missoes_tarefa': return m.concl.filter(p => normTxt(p.titulo) === normTxt(c.filtro)).length;
    case 'dias_trabalhados': return m.diasTrabalhados;
    case 'tempo_economizado': return m.economizadoMin;
    default: return 0;
  }
}

// Recalcula o progresso, grava so o que mudou e devolve as conquistas + as recem-desbloqueadas.
async function avaliarConquistas(sheets, spreadsheetId) {
  await garantirAbaConquistas(sheets, spreadsheetId);
  const progresso = await getSheetData(sheets, spreadsheetId, "Progresso Diário!A:Z");
  const turnos = await getSheetData(sheets, spreadsheetId, "Registro de Ponto!A:Z");
  const metricas = calcularMetricasConquistas(progresso, turnos);
  const { lista, colMap } = await lerConquistasBrutas(sheets, spreadsheetId);

  // Conquistas novas do catalogo entram na planilha sozinhas (uma vez cada).
  try {
    const adicionadas = await garantirConquistasDoCatalogo(sheets, spreadsheetId, lista, colMap);
    if (adicionadas > 0) {
      const relido = await lerConquistasBrutas(sheets, spreadsheetId);
      lista.length = 0;
      relido.lista.forEach(c => lista.push(c));
      Object.keys(colMap).forEach(k => delete colMap[k]);
      Object.keys(relido.colMap).forEach(k => { colMap[k] = relido.colMap[k]; });
    }
  } catch (eCat) {
    console.error("[avaliarConquistas] falha ao adicionar conquistas do catalogo:", eCat && eCat.message);
  }

  const agoraStr = `${getDataHojeStr()} ${getHoraAtualStr().slice(0, 5)}`;
  const updates = [];
  const novas = [];
  const col = nome => columnToLetter(colMap[nome] + 1);

  lista.forEach(c => {
    const bruto = progressoDaConquista(c, metricas);
    const prog = Math.min(bruto, c.meta);
    const novoProg = c.status === 'Desbloqueada' ? Math.max(prog, c.meta) : prog;
    if (colMap["Progresso Atual"] !== undefined && novoProg !== c.progresso) {
      updates.push({ range: `${ABA_CONQUISTAS}!${col("Progresso Atual")}${c.linha}`, values: [[novoProg]] });
    }
    c.progresso = novoProg;
    if (c.status !== 'Desbloqueada' && bruto >= c.meta) {
      c.status = 'Desbloqueada';
      c.dataConquista = agoraStr;
      novas.push({ id: c.id, titulo: c.titulo, icone: c.icone, raridade: c.raridade });
      if (colMap["Status"] !== undefined) updates.push({ range: `${ABA_CONQUISTAS}!${col("Status")}${c.linha}`, values: [["Desbloqueada"]] });
      if (colMap["Data Conquista"] !== undefined) updates.push({ range: `${ABA_CONQUISTAS}!${col("Data Conquista")}${c.linha}`, values: [[agoraStr]] });
    }
  });

  if (updates.length > 0) {
    await sheets.spreadsheets.values.batchUpdate({ spreadsheetId, requestBody: { valueInputOption: 'RAW', data: updates } });
  }
  return { conquistas: lista, novas };
}

async function adicionarConquista(sheets, spreadsheetId, d) {
  await garantirAbaConquistas(sheets, spreadsheetId);
  const titulo = String(d.titulo || "").trim();
  const tipoChave = chaveTipoMeta(d.tipoMeta);
  const meta = parseFloat(d.meta);
  if (!titulo) return { erro: "Informe o título." };
  if (!tipoChave) return { erro: "Tipo de meta inválido." };
  if (!Number.isFinite(meta) || meta < 1 || meta > 100000) return { erro: "A meta deve ser um número entre 1 e 100000." };
  const filtro = String(d.filtro || "").trim();
  if ((tipoChave === 'missoes_comodo' || tipoChave === 'missoes_tarefa') && !filtro) return { erro: "Este tipo de meta precisa do cômodo/tarefa." };
  const raridade = RARIDADES.includes(d.raridade) ? d.raridade : "Comum";

  const { lista, colMap, rows } = await lerConquistasBrutas(sheets, spreadsheetId);
  if (lista.some(c => normTxt(c.titulo) === normTxt(titulo))) return { erro: "Já existe uma conquista com esse título." };

  let maxId = 1000;
  lista.forEach(c => { const n = parseInt(c.id, 10); if (!isNaN(n) && n > maxId) maxId = n; });

  // proxima linha livre: depois da ultima linha com dado (nunca append em "Aba!A")
  let ultima = LINHA_CABECALHO + 1;
  for (let i = rows.length - 1; i > LINHA_CABECALHO; i--) {
    if ((rows[i] || []).some(v => String(v || "").trim() !== "")) { ultima = i + 1; break; }
  }
  const proxima = ultima + 1;

  const valores = {
    "ID": maxId + 1, "Título": titulo, "Descrição": String(d.descricao || "").trim(),
    "Ícone": String(d.icone || "🏆").trim() || "🏆", "Raridade": raridade,
    "Tipo de Meta": TIPOS_META[tipoChave], "Filtro": filtro, "Meta": meta,
    "Progresso Atual": 0, "Status": "Bloqueada", "Data Conquista": ""
  };
  const ordem = COLS_CONQUISTAS.filter(n => colMap[n] !== undefined);
  const data = ordem.map(n => ({ range: `${ABA_CONQUISTAS}!${columnToLetter(colMap[n] + 1)}${proxima}`, values: [[valores[n]]] }));
  await sheets.spreadsheets.values.batchUpdate({ spreadsheetId, requestBody: { valueInputOption: 'RAW', data } });
  await formatarTabelaCompleta(sheets, spreadsheetId, ABA_CONQUISTAS);
  return { id: maxId + 1 };
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.setHeader('CDN-Cache-Control', 'no-store');
  res.setHeader('Vercel-CDN-Cache-Control', 'no-store');
  // ---- CORS ----
  // Lista de origens autorizadas a chamar esta API pelo navegador.
  // "Access-Control-Allow-Origin: *" junto com Credentials: true e invalido
  // pela spec, por isso devolvemos a origem exata que pediu (se estiver na lista).
  const ORIGENS_PERMITIDAS = [
    'https://home-limpeza.vercel.app',
    'http://localhost:3000',
    'http://127.0.0.1:3000'
  ];
  const origemReq = req.headers.origin || '';
  if (ORIGENS_PERMITIDAS.includes(origemReq)) {
    res.setHeader('Access-Control-Allow-Origin', origemReq);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS,POST');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Api-Key');

  if (req.method === 'OPTIONS') {
    res.status(200).end();
    return;
  }

  // ---- Login (mesmo do Assistidos) ----
  // Usuario e senha conferidos no servidor: LOGIN_USUARIO / LOGIN_SENHA
  // (as mesmas variaveis do Assistidos, mesmo projeto na Vercel). Sem
  // elas, vale qualquer usuario com a senha = API_KEY (nao tranca
  // ninguem fora). O token de sessao e derivado das credenciais do
  // mesmo jeito que no Assistidos e aceito no lugar da API_KEY, que
  // continua valendo para quem chama a API direto.
  const chaveEsperada = process.env.API_KEY;
  const tokenSessao = () => createHash('sha256')
    .update(String(process.env.LOGIN_USUARIO || '') + ':' + String(process.env.LOGIN_SENHA || chaveEsperada || '') + ':' + String(chaveEsperada || ''))
    .digest('hex');
  if (req.method === 'POST') {
    let corpoLogin = {};
    try {
      corpoLogin = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    } catch (e) { corpoLogin = {}; }
    if (corpoLogin.acao === 'login') {
      const usuarioOk = !process.env.LOGIN_USUARIO || String(corpoLogin.usuario || '').trim() === process.env.LOGIN_USUARIO;
      const senhaEsperada = process.env.LOGIN_SENHA || chaveEsperada;
      if (!usuarioOk || !senhaEsperada || String(corpoLogin.senha || '').trim() !== senhaEsperada) {
        return res.status(401).json({ status: 'error', message: 'Usuário ou senha incorretos.' });
      }
      return res.status(200).json({ status: 'success', token: tokenSessao() });
    }
  }
  if (chaveEsperada) {
    const chaveRecebida = req.headers['x-api-key'];
    if (chaveRecebida !== chaveEsperada && chaveRecebida !== tokenSessao()) {
      return res.status(401).json({ status: 'error', message: 'Não autorizado. Faça login novamente.' });
    }
  }

  try {
    const auth = getAuth();
    const sheets = google.sheets({ version: 'v4', auth });
    const spreadsheetId = process.env.SPREADSHEET_ID;

    if (!spreadsheetId) {
      return res.status(500).json({ status: 'error', message: 'SPREADSHEET_ID is missing' });
    }

    if (req.method === 'GET') {
      if (String(req.query && req.query.conquistas || '') === '1') {
        const r = await avaliarConquistas(sheets, spreadsheetId);
        return res.status(200).json({ status: "success", ...r });
      }

      // Painel de exclusao: lista as linhas de uma aba (ou de todas)
      if (String(req.query && req.query.painel || '') === 'linhas') {
        const abaPedida = req.query.aba;
        const abas = abaPedida ? [abaPedida] : ABAS_PAINEL;

        const resultado = [];
        for (const nomeAba of abas) {
          if (!ABAS_PAINEL.includes(nomeAba)) continue;
          if (nomeAba === ABA_CONQUISTAS) await garantirAbaConquistas(sheets, spreadsheetId);
          const dados = await lerAbaParaPainel(sheets, spreadsheetId, nomeAba);
          resultado.push({
            aba: nomeAba,
            rotulo: ROTULO_ABA[nomeAba] || nomeAba,
            colunas: dados.colunas,
            linhas: dados.linhas
          });
        }

        return res.status(200).json({ status: "success", abas: resultado });
      }

      // Novo fluxo: abrir o site nao grava nada. A lista de hoje e
      // montada do catalogo + Progresso, e so aparece se ja bateu o
      // ponto hoje (sem ponto, site zerado).
      const abasGet = await lerAbas(sheets, spreadsheetId, [
        "Progresso Diário!A:Z", "Registro de Ponto!A:Z", "Missões!A:Z"
      ]);
      const progresso = objetosDeLinhas(abasGet["Progresso Diário!A:Z"]);
      const turnos = objetosDeLinhas(abasGet["Registro de Ponto!A:Z"]);
      const missoesValores = await garantirColunasMissoes(sheets, spreadsheetId, abasGet["Missões!A:Z"]);
      const catalogo = objetosDeLinhas(missoesValores);

      const hojeStr = getDataHojeStr();
      let pontoAtivo = false;
      let tevePontoHoje = false;
      let horaEntradaMs = null;

      for (let i = turnos.length - 1; i >= 0; i--) {
        const t = turnos[i];
        if (normalizarData(t.data) !== hojeStr) continue;
        tevePontoHoje = true;
        const st = (t["Status do Turno"] || "").toUpperCase();
        const hs = t["Hora Saída"] || "";
        if (st === "EM SERVIÇO" || !hs) {
          pontoAtivo = true;
          const horaEnt = t["Hora Entrada"] || "";
          if (horaEnt) {
            const [d, m, y] = hojeStr.split('/');
            const [h, min, seg] = horaEnt.split(':');
            horaEntradaMs = new Date(y, m - 1, d, h, min, seg || 0).getTime();
          }
        }
        break;
      }

      const missoes = montarMissoes(progresso, catalogo, hojeStr, tevePontoHoje);
      const concluidasCount = progresso.filter(p => p.status === "Concluído").length;

      return res.status(200).json({
        status: "success",
        missoes: missoes,
        catalogo: catalogo,
        turnos: turnos,
        pontoAtivo: pontoAtivo,
        tevePontoHoje: tevePontoHoje,
        horaEntradaMs: horaEntradaMs,
        estatisticas: { concluidas: concluidasCount }
      });
    }

    if (req.method === 'POST') {
      const data = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
      const acao = data.acao;
      const hojeStr = getDataHojeStr();

      if (acao === 'adicionarConquista') {
        const r = await adicionarConquista(sheets, spreadsheetId, data);
        if (r.erro) return res.status(400).json({ status: "error", message: r.erro });
        const av = await avaliarConquistas(sheets, spreadsheetId);
        return res.status(200).json({ status: "success", id: r.id, ...av });
      }

      if (acao === 'baterPonto') {
        // Uma leitura so para tudo (batchGet). Na ENTRADA roda a rotina
        // do novo turno: limpa Pulada/Repetir e apaga unicas vencidas.
        // A resposta ja traz os dados novos em `dados` (formato do GET).
        const abasPonto = await lerAbas(sheets, spreadsheetId, [
          "Registro de Ponto!A:Z", "Progresso Diário!A:Z", "Missões!A:Z"
        ]);
        const registroValores = abasPonto["Registro de Ponto!A:Z"] || [];
        const pParsed = parseSheetRows(registroValores);
        const colMap = pParsed.colMap;
        let turnosPonto = objetosDeLinhas(registroValores);
        const progressoPonto = objetosDeLinhas(abasPonto["Progresso Diário!A:Z"]);
        let missoesValores = abasPonto["Missões!A:Z"] || [];

        let pontoAtivoResp = data.status === 'ENTRADA';
        let horaEntradaMsResp = null;

        if (data.status === 'ENTRADA') {
          let maxId = 999;
          pParsed.dataRows.forEach(r => {
            const idVal = parseInt(r[colMap["ID Turno"]], 10);
            if (!isNaN(idVal) && idVal > maxId) maxId = idVal;
          });
          const novoIdTurno = maxId + 1;
          const nextRow = registroValores.length + 1;
          const horaEntradaStr = data.horaExata || getHoraAtualStr();

          let maxColIndex = Math.max(...Object.values(colMap), 0);
          let rowArray = new Array(maxColIndex + 1).fill("");

          if (colMap["ID Turno"] !== undefined) rowArray[colMap["ID Turno"]] = novoIdTurno;
          if (colMap["Data"] !== undefined) rowArray[colMap["Data"]] = hojeStr;
          if (colMap["Hora Entrada"] !== undefined) rowArray[colMap["Hora Entrada"]] = horaEntradaStr;
          if (colMap["Hora Saída"] !== undefined) rowArray[colMap["Hora Saída"]] = "";
          if (colMap["Tempo Trabalhado"] !== undefined) rowArray[colMap["Tempo Trabalhado"]] = "";
          if (colMap["Créditos"] !== undefined) rowArray[colMap["Créditos"]] = "0s";
          if (colMap["Status do Turno"] !== undefined) rowArray[colMap["Status do Turno"]] = "Em Serviço";

          await sheets.spreadsheets.values.append({
            spreadsheetId,
            range: `Registro de Ponto!A${nextRow}`,
            valueInputOption: 'USER_ENTERED',
            requestBody: { values: [rowArray] }
          });
          turnosPonto = objetosDeLinhas(registroValores.concat([rowArray]));
          const [heMs, meMs, seMs] = horaEntradaStr.split(':').map(Number);
          const [dMs, mMs, yMs] = hojeStr.split('/').map(Number);
          horaEntradaMsResp = new Date(yMs, mMs - 1, dMs, heMs || 0, meMs || 0, seMs || 0).getTime();

          const [valoresLimpos] = await Promise.all([
            rotinaBaterPonto(sheets, spreadsheetId, missoesValores, hojeStr),
            formatarLinhasNovas(sheets, spreadsheetId, "Registro de Ponto", nextRow, nextRow, colMap)
          ]);
          missoesValores = valoresLimpos;
        } else if (data.status === 'SAIDA') {
          const dadosPonto = turnosPonto;
          let linhaTurno = -1;
          for (let i = dadosPonto.length - 1; i >= 0; i--) {
            const t = dadosPonto[i];
            const st = (t["Status do Turno"] || "").toUpperCase();
            const hs = t["Hora Saída"] || "";
            if ((normalizarData(t.data) === hojeStr || !t.data) && (st === "EM SERVIÇO" || !hs)) {
              linhaTurno = t._linha;
              break;
            }
          }
          if (linhaTurno === -1 && dadosPonto.length > 0) {
            const ultimo = dadosPonto[dadosPonto.length - 1];
            if (!ultimo["Hora Saída"] || (ultimo["Status do Turno"] || "").toUpperCase() === "EM SERVIÇO") {
              linhaTurno = ultimo._linha;
            }
          }

          if (linhaTurno !== -1) {
            const horaSaidaStr = data.horaExata || getHoraAtualStr();
            const turnoAlvo = dadosPonto.find(t => t._linha === linhaTurno);
            const horaEntradaStr = turnoAlvo ? (turnoAlvo["Hora Entrada"] || "00:00:00") : "00:00:00";

            const [he, me, se] = horaEntradaStr.split(':').map(Number);
            const [hs2, ms2, ss2] = horaSaidaStr.split(':').map(Number);

            const totalSegsTrabalho = (hs2 * 3600 + ms2 * 60 + (ss2 || 0)) - (he * 3600 + me * 60 + (se || 0));
            const segsTrabalhoVal = Math.max(0, totalSegsTrabalho);

            const horasTrab = String(Math.floor(segsTrabalhoVal / 3600)).padStart(2, '0');
            const minsTrab = String(Math.floor((segsTrabalhoVal % 3600) / 60)).padStart(2, '0');
            const segsTrab = String(segsTrabalhoVal % 60).padStart(2, '0');
            const tempoTrabalhadoFormatado = `${horasTrab}:${minsTrab}:${segsTrab}`;

            let dataUpdates = [];
            if (colMap["Hora Saída"] !== undefined) {
              dataUpdates.push({ range: `Registro de Ponto!${columnToLetter(colMap["Hora Saída"] + 1)}${linhaTurno}`, values: [[horaSaidaStr]] });
            }
            if (colMap["Status do Turno"] !== undefined) {
              dataUpdates.push({ range: `Registro de Ponto!${columnToLetter(colMap["Status do Turno"] + 1)}${linhaTurno}`, values: [["Encerrado"]] });
            }
            if (colMap["Tempo Trabalhado"] !== undefined) {
              dataUpdates.push({ range: `Registro de Ponto!${columnToLetter(colMap["Tempo Trabalhado"] + 1)}${linhaTurno}`, values: [[tempoTrabalhadoFormatado]] });
            }

            if (dataUpdates.length > 0) {
              await sheets.spreadsheets.values.batchUpdate({
                spreadsheetId,
                requestBody: { valueInputOption: 'USER_ENTERED', data: dataUpdates }
              });
            }
            if (turnoAlvo) {
              turnoAlvo["Hora Saída"] = horaSaidaStr;
              turnoAlvo["Status do Turno"] = "Encerrado";
              turnoAlvo["Tempo Trabalhado"] = tempoTrabalhadoFormatado;
            }
          }
          missoesValores = await garantirColunasMissoes(sheets, spreadsheetId, missoesValores);
        }

        const catalogoPonto = objetosDeLinhas(missoesValores);
        const tevePontoHoje = turnosPonto.some(t => normalizarData(t.data) === hojeStr);

        return res.status(200).json({
          status: "success",
          dados: {
            status: "success",
            missoes: montarMissoes(progressoPonto, catalogoPonto, hojeStr, tevePontoHoje),
            catalogo: catalogoPonto,
            turnos: turnosPonto,
            pontoAtivo: pontoAtivoResp,
            tevePontoHoje: tevePontoHoje,
            horaEntradaMs: horaEntradaMsResp,
            estatisticas: { concluidas: progressoPonto.filter(p => p.status === "Concluído").length }
          }
        });
      }

      if (acao === 'adicionarMissao') {
        // Recorrente e unica nascem na aba Missoes. A unica leva a coluna
        // Validade = hoje; a recorrente aparece no site se tiver ponto
        // batido (a Proxima dela e hoje). Nada vai pro Progresso aqui.
        const ehUnica = data.missaoUnica === true || data.unica === true;
        let missoesValores = await garantirColunasMissoes(sheets, spreadsheetId,
          (await sheets.spreadsheets.values.get({ spreadsheetId, range: "Missões!A:Z" })).data.values || []);
        const mParsed = parseSheetRows(missoesValores);
        const mColMap = mParsed.colMap;

        const existente = acharLinhaCatalogo(missoesValores, data.titulo, data.comodo);
        if (existente && !ehUnica) {
          const idExistente = existente.row[mColMap["ID"]];
          return res.status(200).json({ status: "success", id: idExistente, jaExistia: true });
        }

        let maxIdMissao = 999;
        mParsed.dataRows.forEach(r => {
          const idVal = parseInt(r[mColMap["ID"]], 10);
          if (!isNaN(idVal) && idVal > maxIdMissao) maxIdMissao = idVal;
        });
        const novoId = maxIdMissao + 1;
        const nextRow = missoesValores.length + 1;

        const rowArray = new Array(Math.max(...Object.values(mColMap), 0) + 1).fill("");
        const por = (nome, valor) => { if (mColMap[nome] !== undefined) rowArray[mColMap[nome]] = valor; };
        por("ID", novoId);
        por("Título da Missão", data.titulo);
        por("Cômodo", data.comodo);
        // "Tempo Médio (Minutos)" tem formula e NAO deve ser escrito.
        if (mColMap["Tempo Estimado (Minutos)"] !== undefined) por("Tempo Estimado (Minutos)", data.tempoEstimado);
        else por("Tempo Est. (min)", data.tempoEstimado);
        por("Frequência (Dias)", ehUnica ? "" : (data.frequenciaDias || 1));
        por("Prioridade", data.prioridade);
        por("Validade", ehUnica ? hojeStr : "");

        await sheets.spreadsheets.values.append({
          spreadsheetId,
          range: `Missões!A${nextRow}`,
          valueInputOption: 'USER_ENTERED',
          requestBody: { values: [rowArray] }
        });
        await formatarLinhasNovas(sheets, spreadsheetId, "Missões", nextRow, nextRow, mColMap);
        return res.status(200).json({ status: "success", id: novoId });
      }

      if (acao === 'repetirMissao') {
        // Grava o proximo numero romano na coluna Repetir do catalogo.
        // A repetida aparece no site como pendente e so grava no
        // Progresso ao iniciar.
        const missoesValores = await garantirColunasMissoes(sheets, spreadsheetId,
          (await sheets.spreadsheets.values.get({ spreadsheetId, range: "Missões!A:Z" })).data.values || []);
        const base = separarSufixoRomano(data.titulo).base;
        const achada = acharLinhaCatalogo(missoesValores, base, data.comodo);
        if (!achada) {
          return res.status(404).json({ status: 'error', message: 'Missão não encontrada na aba Missões.' });
        }
        if (achada.colMap["Validade"] !== undefined && normalizarData(achada.row[achada.colMap["Validade"]] || "")) {
          return res.status(400).json({ status: 'error', message: 'Missão única não repete.' });
        }

        const progresso = await getSheetData(sheets, spreadsheetId, "Progresso Diário!A:Z");
        let maior = 1;
        progresso.forEach(pr => {
          if (normalizarData(pr.data) !== hojeStr) return;
          if (String(pr.comodo || "").trim().toLowerCase() !== String(data.comodo || "").trim().toLowerCase()) return;
          const sep = separarSufixoRomano(pr.titulo);
          if (sep.base.toLowerCase() !== base.toLowerCase()) return;
          const peso = sep.romano === 0 ? 1 : sep.romano;
          if (peso > maior) maior = peso;
        });
        const jaPedido = separarSufixoRomano("x " + String(achada.row[achada.colMap["Repetir"]] || "").trim()).romano;
        const proximo = Math.max(maior, jaPedido) + 1;
        const romano = intParaRomano(proximo);

        await sheets.spreadsheets.values.update({
          spreadsheetId,
          range: `Missões!${columnToLetter(achada.colMap["Repetir"] + 1)}${achada.linha}`,
          valueInputOption: 'RAW',
          requestBody: { values: [[romano]] }
        });
        return res.status(200).json({ status: "success", romano, tituloNovo: `${base} ${romano}` });
      }

      if (acao === 'pularMissao') {
        // Carimba a coluna Pulada do catalogo; a missao sai da lista e
        // nao entra em conta nenhuma. Repetida pendente: reduz um nivel
        // da coluna Repetir (tira uma repeticao pedida).
        const missoesValores = await garantirColunasMissoes(sheets, spreadsheetId,
          (await sheets.spreadsheets.values.get({ spreadsheetId, range: "Missões!A:Z" })).data.values || []);
        const sep = separarSufixoRomano(data.titulo);
        const achada = acharLinhaCatalogo(missoesValores, sep.base, data.comodo);
        if (!achada) {
          return res.status(404).json({ status: 'error', message: 'Missão não encontrada na aba Missões.' });
        }
        if (sep.romano >= 2 && data.origem === 'repetida') {
          const pedido = separarSufixoRomano("x " + String(achada.row[achada.colMap["Repetir"]] || "").trim()).romano;
          const novoPedido = pedido - 1;
          await sheets.spreadsheets.values.update({
            spreadsheetId,
            range: `Missões!${columnToLetter(achada.colMap["Repetir"] + 1)}${achada.linha}`,
            valueInputOption: 'RAW',
            requestBody: { values: [[novoPedido >= 2 ? intParaRomano(novoPedido) : ""]] }
          });
        } else {
          await sheets.spreadsheets.values.update({
            spreadsheetId,
            range: `Missões!${columnToLetter(achada.colMap["Pulada"] + 1)}${achada.linha}`,
            valueInputOption: 'RAW',
            requestBody: { values: [["Sim"]] }
          });
        }
        return res.status(200).json({ status: "success" });
      }

      if (acao === 'editarMissao') {
        // Editar mexe SO na aba Missoes (vale pra sempre). Missao ja
        // iniciada/concluida hoje nao pode ser editada.
        const tituloOriginal = String(data.tituloOriginal || data.titulo || "").trim();
        const comodoOriginal = String(data.comodoOriginal || data.comodo || "").trim();

        const progresso = await getSheetData(sheets, spreadsheetId, "Progresso Diário!A:Z");
        const jaComecou = progresso.some(pr =>
          normalizarData(pr.data) === hojeStr &&
          chaveMissao(pr.titulo, pr.comodo) === chaveMissao(tituloOriginal, comodoOriginal) &&
          (pr.status === 'Em Andamento' || pr.status === 'Concluído'));
        if (jaComecou) {
          return res.status(409).json({ status: 'error', message: 'Missão já iniciada não pode ser editada.' });
        }

        const missoesValores = await garantirColunasMissoes(sheets, spreadsheetId,
          (await sheets.spreadsheets.values.get({ spreadsheetId, range: "Missões!A:Z" })).data.values || []);
        const achada = acharLinhaCatalogo(missoesValores, tituloOriginal, comodoOriginal);
        if (!achada) {
          return res.status(404).json({ status: 'error', message: 'Missão não encontrada na aba Missões.' });
        }
        const { colMap, linha } = achada;
        const updates = [];
        const por = (nome, valor) => {
          if (valor !== undefined && valor !== "" && colMap[nome] !== undefined) {
            updates.push({ range: `Missões!${columnToLetter(colMap[nome] + 1)}${linha}`, values: [[valor]] });
          }
        };
        por("Título da Missão", data.titulo);
        por("Cômodo", data.comodo);
        // "Tempo Médio (Minutos)" tem formula e NAO deve ser escrito.
        if (data.tempoEstimado !== undefined) {
          if (colMap["Tempo Estimado (Minutos)"] !== undefined) por("Tempo Estimado (Minutos)", data.tempoEstimado);
          else por("Tempo Est. (min)", data.tempoEstimado);
        }
        por("Prioridade", data.prioridade);

        if (updates.length > 0) {
          await sheets.spreadsheets.values.batchUpdate({
            spreadsheetId,
            requestBody: { valueInputOption: 'USER_ENTERED', data: updates }
          });
        }
        return res.status(200).json({ status: "success" });
      }

      if (acao === 'editarFrequencia') {
        // Frequencia mora so no catalogo; a lista do dia monta a partir dele.
        const novaFreq = parseInt(data.frequenciaDias, 10) || 1;
        const missoesValores = await garantirColunasMissoes(sheets, spreadsheetId,
          (await sheets.spreadsheets.values.get({ spreadsheetId, range: "Missões!A:Z" })).data.values || []);
        const achada = acharLinhaCatalogo(missoesValores, data.titulo, data.comodo);
        if (!achada) {
          return res.status(409).json({ status: "error", message: "Missão não encontrada na aba Missões." });
        }
        if (achada.colMap["Frequência (Dias)"] !== undefined) {
          await sheets.spreadsheets.values.update({
            spreadsheetId,
            range: `Missões!${columnToLetter(achada.colMap["Frequência (Dias)"] + 1)}${achada.linha}`,
            valueInputOption: 'USER_ENTERED',
            requestBody: { values: [[novaFreq]] }
          });
        }
        return res.status(200).json({ status: "success", atualizou: true, linha: achada.linha });
      }

      if (acao === 'salvarOrdem') {
        // Reordena as linhas da aba "Missões" na ordem enviada, reescrevendo o
        // bloco inteiro de uma vez. Nao cria coluna nenhuma: a ordem E a posicao
        // da linha na planilha.
        // data.itens = [{ titulo, comodo }, ...] na ordem desejada
        const itens = Array.isArray(data.itens) ? data.itens : [];
        if (itens.length === 0) {
          return res.status(400).json({ status: 'error', message: 'Nenhuma missão informada.' });
        }

        const missoesRes = await sheets.spreadsheets.values.get({ spreadsheetId, range: "Missões!A:Z" });
        const mParsed = parseSheetRows(missoesRes.data.values || []);
        const mColMap = mParsed.colMap;
        const colTitulo = mColMap["Título da Missão"];
        const colComodo = mColMap["Cômodo"];
        if (colTitulo === undefined) {
          return res.status(400).json({ status: 'error', message: 'Coluna "Título da Missão" não encontrada.' });
        }

        const largura = Math.max(
          ...mParsed.dataRows.map(r => r.length),
          ...Object.values(mColMap).map(n => n + 1),
          1
        );
        const chave = (t, c) => String(t || '').trim().toLowerCase() + '||' + String(c || '').trim().toLowerCase();

        // Cada item pedido puxa a sua linha da planilha (na ordem em que veio).
        const usadas = new Set();
        const ordenadas = [];
        itens.forEach(item => {
          const k = chave(item.titulo, item.comodo);
          const idx = mParsed.dataRows.findIndex((row, i) => {
            if (usadas.has(i)) return false;
            const mesmoTitulo = String(row[colTitulo] || '').trim().toLowerCase() === String(item.titulo || '').trim().toLowerCase();
            if (!mesmoTitulo) return false;
            if (colComodo === undefined) return true;
            return chave(row[colTitulo], row[colComodo]) === k;
          });
          if (idx === -1) return;
          usadas.add(idx);
          ordenadas.push(mParsed.dataRows[idx]);
        });

        // O que nao veio no pedido (missao criada em outra aba aberta) fica no fim.
        mParsed.dataRows.forEach((row, i) => { if (!usadas.has(i)) ordenadas.push(row); });

        if (ordenadas.length === 0) {
          return res.status(400).json({ status: 'error', message: 'Nenhuma missão encontrada na planilha.' });
        }

        // IDs reescritos na sequencia: 1001, 1002, 1003...
        const colId = mColMap["ID"];
        const linhas = ordenadas.map((row, i) => {
          const arr = Array.from({ length: largura }, (_, c) => row[c] !== undefined ? row[c] : "");
          if (colId !== undefined) arr[colId] = ID_INICIAL_MISSOES + i;
          return arr;
        });

        const primeiraLinha = mParsed.headerRowIndex + 2;
        await sheets.spreadsheets.values.update({
          spreadsheetId,
          range: `Missões!A${primeiraLinha}`,
          valueInputOption: 'RAW',
          requestBody: { values: linhas }
        });

        // Reaplica formato + autoajuste das colunas na aba Missoes
        await formatarTabelaCompleta(sheets, spreadsheetId, "Missões");

        // Devolve titulo/comodo/ID novos para o front atualizar o catalogo local.
        const missoesAtualizadas = ordenadas.map((row, i) => ({
          titulo: colTitulo !== undefined ? String(row[colTitulo] || '') : '',
          comodo: colComodo !== undefined ? String(row[colComodo] || '') : '',
          id: ID_INICIAL_MISSOES + i
        }));

        return res.status(200).json({ status: "success", reordenadas: linhas.length, missoes: missoesAtualizadas });
      }

      // Formata TODAS as abas de uma vez (sem tocar em dado nenhum).
      // Botao "Formatar planilha" no painel de linhas: serve para testar o
      // autofit +10% / CLIP sem precisar lancar ou excluir nada.
      if (acao === 'formatarPlanilha') {
        const metaAbas = await sheets.spreadsheets.get({ spreadsheetId, fields: 'sheets(properties(title))' });
        const nomes = (metaAbas.data.sheets || []).map(sh => sh.properties.title);
        const formatadas = [];
        const falhas = [];
        for (const nome of nomes) {
          try {
            await formatarTabelaCompleta(sheets, spreadsheetId, nome);
            formatadas.push(nome);
          } catch (e) {
            falhas.push({ aba: nome, erro: e && e.message });
          }
        }
        return res.status(200).json({ status: "success", formatadas, falhas });
      }

      if (acao === 'excluirLinhas') {
        // data.itens = [{ aba: "Missões", linha: 12 }, ...]
        const itens = Array.isArray(data.itens) ? data.itens : [];
        if (itens.length === 0) {
          return res.status(400).json({ status: 'error', message: 'Nenhuma linha informada.' });
        }

        const meta = await sheets.spreadsheets.get({ spreadsheetId });

        // Agrupa por aba para montar os ranges de exclusao
        const porAba = {};
        for (const item of itens) {
          const nomeAba = String(item.aba || '').trim();
          const linha = parseInt(item.linha, 10);
          if (!ABAS_PAINEL.includes(nomeAba)) continue;
          if (!Number.isFinite(linha) || linha < 3) continue; // nunca apaga cabecalho
          if (!porAba[nomeAba]) porAba[nomeAba] = new Set();
          porAba[nomeAba].add(linha);
        }

        const requests = [];
        const resumo = [];

        for (const nomeAba of Object.keys(porAba)) {
          const sheet = meta.data.sheets.find(s => s.properties.title === nomeAba);
          if (!sheet) continue;
          const sheetId = sheet.properties.sheetId;

          // Ordena do MAIOR para o MENOR: apagar de baixo para cima
          // evita que uma exclusao desloque a linha seguinte.
          const linhas = Array.from(porAba[nomeAba]).sort((a, b) => b - a);

          // Junta linhas consecutivas num unico range, para gastar menos requests
          const ranges = [];
          let atual = null;
          for (const linha of linhas) {
            if (atual && atual.startIndex === linha) {
              atual.startIndex = linha - 1;
            } else {
              if (atual) ranges.push(atual);
              atual = { startIndex: linha - 1, endIndex: linha };
            }
          }
          if (atual) ranges.push(atual);

          for (const r of ranges) {
            requests.push({
              deleteDimension: {
                range: { sheetId, dimension: "ROWS", startIndex: r.startIndex, endIndex: r.endIndex }
              }
            });
          }

          resumo.push({ aba: nomeAba, linhasRemovidas: linhas.length });
        }

        if (requests.length === 0) {
          return res.status(400).json({ status: 'error', message: 'Nenhuma linha válida para excluir.' });
        }

        await sheets.spreadsheets.batchUpdate({ spreadsheetId, requestBody: { requests } });

        // Reaplica o formato nas abas afetadas
        for (const nomeAba of Object.keys(porAba)) {
          try { await formatarTabelaCompleta(sheets, spreadsheetId, nomeAba); } catch (e) { /* segue */ }
        }

        return res.status(200).json({ status: "success", resumo });
      }

      if (acao === 'excluirMissao') {
        // Excluir apaga o cadastro da aba Missoes. Se a missao de hoje
        // ainda esta Pendente no Progresso (linha do modelo antigo),
        // apaga ela tambem; iniciada/concluida fica no historico.
        const meta = await sheets.spreadsheets.get({ spreadsheetId });
        const sheetMissoes = (meta.data.sheets || []).find(sh => sh.properties.title === "Missões");
        const sheetProgresso = (meta.data.sheets || []).find(sh => sh.properties.title === "Progresso Diário");

        const missoesValores = await garantirColunasMissoes(sheets, spreadsheetId,
          (await sheets.spreadsheets.values.get({ spreadsheetId, range: "Missões!A:Z" })).data.values || []);
        const base = separarSufixoRomano(data.titulo).base;
        const achada = acharLinhaCatalogo(missoesValores, base, data.comodo);

        const progresso = await getSheetData(sheets, spreadsheetId, "Progresso Diário!A:Z");
        const pendenteHoje = progresso.find(pr =>
          normalizarData(pr.data) === hojeStr &&
          chaveMissao(pr.titulo, pr.comodo) === chaveMissao(data.titulo, data.comodo) &&
          pr.status === 'Pendente');

        if (!achada && !pendenteHoje) {
          return res.status(404).json({ status: 'error', message: 'Missão não encontrada.' });
        }

        const requests = [];
        if (achada && sheetMissoes) {
          requests.push({ deleteDimension: { range: { sheetId: sheetMissoes.properties.sheetId, dimension: "ROWS", startIndex: achada.linha - 1, endIndex: achada.linha } } });
        }
        if (pendenteHoje && sheetProgresso) {
          requests.push({ deleteDimension: { range: { sheetId: sheetProgresso.properties.sheetId, dimension: "ROWS", startIndex: pendenteHoje._linha - 1, endIndex: pendenteHoje._linha } } });
        }
        await sheets.spreadsheets.batchUpdate({ spreadsheetId, requestBody: { requests } });
        return res.status(200).json({
          status: "success",
          removidoDoCadastro: !!achada,
          removidoDoProgresso: !!pendenteHoje
        });
      }

      // Ajuste manual de tempo. modo 'concluir': grava inicio+termino e
      // conclui. modo 'inicio': grava so o inicio e a missao fica Em
      // Andamento (ja inicia). Sem linha no Progresso, cria a linha.
      if (acao === 'ajustarTempoMissao') {
        const modo = data.modo === 'inicio' ? 'inicio' : 'concluir';
        const horaInicioStr = String(data.horaInicio || '').trim();
        const horaFimStr = String(data.horaFim || '').trim();
        const segIni = horaParaSeg(horaInicioStr);
        const segFim = horaParaSeg(horaFimStr);
        if (segIni === null || (modo === 'concluir' && (segFim === null || segFim <= segIni))) {
          return res.status(400).json({ status: 'error', message: 'Horários inválidos: o término precisa ser depois do início.' });
        }

        const progresso = await getSheetData(sheets, spreadsheetId, "Progresso Diário!A:Z");
        const existente = progresso.find(pr =>
          normalizarData(pr.data) === hojeStr &&
          chaveMissao(pr.titulo, pr.comodo) === chaveMissao(data.titulo, data.comodo));

        let idMissao = existente ? existente.id : null;
        if (existente) {
          const progRes = await sheets.spreadsheets.values.get({ spreadsheetId, range: "Progresso Diário!A:Z" });
          const { colMap } = parseSheetRows(progRes.data.values || []);
          const linha = existente._linha;
          const updates = [];
          const por = (nome, valor) => {
            if (colMap[nome] !== undefined) updates.push({ range: `Progresso Diário!${columnToLetter(colMap[nome] + 1)}${linha}`, values: [[valor]] });
          };
          por("Status", modo === 'inicio' ? "Em Andamento" : "Concluído");
          por("Hora de Início", horaInicioStr);
          if (modo === 'concluir') por("Hora de Término", horaFimStr);
          if (updates.length > 0) {
            await sheets.spreadsheets.values.batchUpdate({
              spreadsheetId,
              requestBody: { valueInputOption: 'RAW', data: updates }
            });
          }
        } else {
          idMissao = await criarLinhaProgresso(sheets, spreadsheetId, data,
            modo === 'inicio' ? "Em Andamento" : "Concluído",
            horaInicioStr, modo === 'concluir' ? horaFimStr : "", hojeStr);
          if (data.missaoUnica) await apagarUnicaDoCatalogo(sheets, spreadsheetId, data.titulo, data.comodo);
        }

        return res.status(200).json({
          status: "success",
          id: idMissao,
          duracaoSeg: modo === 'concluir' ? segFim - segIni : null
        });
      }

      if (acao === 'atualizarEstadoMissao' || acao === 'concluirMissao') {
        // Iniciar/concluir: se a missao ainda nao tem linha no Progresso
        // hoje, cria a linha agora (e devolve o ID novo). Unica sai do
        // catalogo ao iniciar/concluir.
        const progresso = await getSheetData(sheets, spreadsheetId, "Progresso Diário!A:Z");
        const existente = progresso.find(pr =>
          normalizarData(pr.data) === hojeStr &&
          chaveMissao(pr.titulo, pr.comodo) === chaveMissao(data.titulo, data.comodo));

        if (existente && existente.status === 'Concluído') {
          return res.status(200).json({ status: 'success', jaConcluida: true, id: existente.id });
        }

        const ehInicio = data.estadoMissao === 'EmAndamento';
        const horaInicio = ehInicio ? (data.horaExata || getHoraAtualStr()) : (data.horaInicio || "");
        const horaFim = ehInicio ? "" : (data.horaExata || getHoraAtualStr());
        const statusNovo = ehInicio ? "Em Andamento" : "Concluído";

        let idMissao = existente ? existente.id : null;
        if (existente) {
          const progRes = await sheets.spreadsheets.values.get({ spreadsheetId, range: "Progresso Diário!A:Z" });
          const { colMap } = parseSheetRows(progRes.data.values || []);
          const linha = existente._linha;
          const updates = [];
          const por = (nome, valor) => {
            if (colMap[nome] !== undefined) updates.push({ range: `Progresso Diário!${columnToLetter(colMap[nome] + 1)}${linha}`, values: [[valor]] });
          };
          por("Status", statusNovo);
          if (ehInicio) por("Hora de Início", horaInicio);
          else {
            por("Hora de Término", horaFim);
            if (horaInicio && !existente["Hora de Início"]) por("Hora de Início", horaInicio);
          }
          if (updates.length > 0) {
            await sheets.spreadsheets.values.batchUpdate({
              spreadsheetId,
              requestBody: { valueInputOption: 'RAW', data: updates }
            });
          }
        } else {
          if (!data.titulo) {
            return res.status(400).json({ status: 'error', message: 'Dados da missão não informados.' });
          }
          idMissao = await criarLinhaProgresso(sheets, spreadsheetId, data, statusNovo, horaInicio, horaFim, hojeStr);
          if (data.missaoUnica) await apagarUnicaDoCatalogo(sheets, spreadsheetId, data.titulo, data.comodo);
        }

        return res.status(200).json({ status: "success", id: idMissao });
      }

      return res.status(400).json({ status: "error", message: "Ação desconhecida" });
    }

    res.status(405).json({ status: "error", message: "Method not allowed" });
  } catch (error) {
    console.error("ERRO CRITICO API:", error);
    res.status(500).json({ status: "error", message: error.toString() });
  }
}