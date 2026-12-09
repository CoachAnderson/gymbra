// Leitor de planilha sem biblioteca de terceiros.
//
// Lê .csv e .xlsx usando só o que o navegador já tem: DecompressionStream para
// abrir o ZIP do .xlsx e DOMParser para o XML. Evita trazer uma dependência de
// leitura de arquivo enviado por terceiros, que é justamente onde mais aparecem
// falhas de segurança.

export interface Planilha {
  colunas: string[];
  linhas: string[][];
}

// ---------------------------------------------------------------------------
// CSV
// ---------------------------------------------------------------------------

function separador(texto: string) {
  const primeira = texto.split(/\r?\n/)[0] ?? '';
  let dentro = false;
  const conta = { ';': 0, ',': 0, '\t': 0 };
  for (const c of primeira) {
    if (c === '"') dentro = !dentro;
    else if (!dentro && (c === ';' || c === ',' || c === '\t')) conta[c] += 1;
  }
  if (conta[';'] >= conta[','] && conta[';'] >= conta['\t']) return ';';
  if (conta['\t'] > conta[',']) return '\t';
  return ',';
}

export function lerCsv(texto: string): Planilha {
  const limpo = texto.replace(/^﻿/, '');
  const sep = separador(limpo);
  const linhas: string[][] = [];
  let campo = '';
  let atual: string[] = [];
  let dentro = false;

  for (let i = 0; i < limpo.length; i += 1) {
    const c = limpo[i];
    if (dentro) {
      if (c === '"') {
        if (limpo[i + 1] === '"') {
          campo += '"';
          i += 1;
        } else {
          dentro = false;
        }
      } else {
        campo += c;
      }
      continue;
    }
    if (c === '"') {
      dentro = true;
    } else if (c === sep) {
      atual.push(campo);
      campo = '';
    } else if (c === '\n') {
      atual.push(campo);
      linhas.push(atual);
      atual = [];
      campo = '';
    } else if (c !== '\r') {
      campo += c;
    }
  }
  if (campo !== '' || atual.length > 0) {
    atual.push(campo);
    linhas.push(atual);
  }

  return montar(linhas);
}

// ---------------------------------------------------------------------------
// XLSX — um .xlsx é um ZIP com arquivos XML dentro
// ---------------------------------------------------------------------------

async function inflar(dados: Uint8Array, comprimido: boolean) {
  if (!comprimido) return dados;
  const fluxo = new Blob([dados as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(fluxo).arrayBuffer());
}

/** Lê o diretório central do ZIP e devolve os arquivos pedidos, já descompactados. */
async function abrirZip(buffer: ArrayBuffer, queroCaminho: (nome: string) => boolean) {
  const v = new DataView(buffer);
  const bytes = new Uint8Array(buffer);

  // o fim do diretório central fica nos últimos 65 557 bytes
  let fim = -1;
  const limite = Math.max(0, buffer.byteLength - 65_557);
  for (let i = buffer.byteLength - 22; i >= limite; i -= 1) {
    if (v.getUint32(i, true) === 0x06054b50) {
      fim = i;
      break;
    }
  }
  if (fim < 0) throw new Error('Este arquivo não parece ser uma planilha do Excel.');

  const quantos = v.getUint16(fim + 10, true);
  let p = v.getUint32(fim + 16, true);
  const achados: Record<string, Uint8Array> = {};
  const utf8 = new TextDecoder('utf-8');

  for (let n = 0; n < quantos; n += 1) {
    if (v.getUint32(p, true) !== 0x02014b50) break;
    const metodo = v.getUint16(p + 10, true);
    const tamanho = v.getUint32(p + 20, true);
    const tamNome = v.getUint16(p + 28, true);
    const tamExtra = v.getUint16(p + 30, true);
    const tamComent = v.getUint16(p + 32, true);
    const inicio = v.getUint32(p + 42, true);
    const nome = utf8.decode(bytes.subarray(p + 46, p + 46 + tamNome));
    p += 46 + tamNome + tamExtra + tamComent;

    if (!queroCaminho(nome)) continue;

    // cabeçalho local: o tamanho do nome e do extra podem ser outros
    const locNome = v.getUint16(inicio + 26, true);
    const locExtra = v.getUint16(inicio + 28, true);
    const dadoInicio = inicio + 30 + locNome + locExtra;
    achados[nome] = await inflar(bytes.subarray(dadoInicio, dadoInicio + tamanho), metodo === 8);
  }
  return achados;
}

function xml(dados: Uint8Array | undefined) {
  if (!dados) return null;
  const doc = new DOMParser().parseFromString(new TextDecoder('utf-8').decode(dados), 'application/xml');
  if (doc.querySelector('parsererror')) return null;
  return doc;
}

/** A1 → 0, B1 → 1, AA1 → 26 */
function coluna(ref: string) {
  let n = 0;
  for (const c of ref) {
    const code = c.charCodeAt(0);
    if (code < 65 || code > 90) break;
    n = n * 26 + (code - 64);
  }
  return n - 1;
}

/** O Excel guarda data como número de dias desde 1900. */
function dataDoExcel(n: number) {
  const ms = Math.round((n - 25569) * 86_400 * 1000);
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return String(n);
  const dia = String(d.getUTCDate()).padStart(2, '0');
  const mes = String(d.getUTCMonth() + 1).padStart(2, '0');
  return `${dia}/${mes}/${d.getUTCFullYear()}`;
}

export async function lerXlsx(arquivo: File): Promise<Planilha> {
  const buffer = await arquivo.arrayBuffer();
  const partes = await abrirZip(
    buffer,
    (nome) =>
      nome === 'xl/workbook.xml' ||
      nome === 'xl/sharedStrings.xml' ||
      nome === 'xl/styles.xml' ||
      nome.startsWith('xl/worksheets/sheet'),
  );

  // textos repetidos ficam numa tabela à parte
  const textos: string[] = [];
  const docTextos = xml(partes['xl/sharedStrings.xml']);
  if (docTextos) {
    for (const si of Array.from(docTextos.getElementsByTagName('si'))) {
      textos.push(Array.from(si.getElementsByTagName('t')).map((t) => t.textContent ?? '').join(''));
    }
  }

  // quais formatos são de data, para não devolver "45678" no lugar de "31/12/2026"
  const formatoData = new Set<number>();
  const docEstilos = xml(partes['xl/styles.xml']);
  if (docEstilos) {
    const personalizados = new Set<number>();
    for (const f of Array.from(docEstilos.getElementsByTagName('numFmt'))) {
      const codigo = f.getAttribute('formatCode') ?? '';
      if (/[dmyhs]/i.test(codigo) && !/^[#0.,%\s]+$/.test(codigo)) {
        personalizados.add(Number(f.getAttribute('numFmtId')));
      }
    }
    const xfs = docEstilos.getElementsByTagName('cellXfs')[0];
    if (xfs) {
      Array.from(xfs.getElementsByTagName('xf')).forEach((xf, i) => {
        const id = Number(xf.getAttribute('numFmtId') ?? 0);
        // 14 a 22 e 45 a 47 são os formatos de data e hora que o Excel já traz
        if ((id >= 14 && id <= 22) || (id >= 45 && id <= 47) || personalizados.has(id)) {
          formatoData.add(i);
        }
      });
    }
  }

  const nomeAba = Object.keys(partes)
    .filter((n) => n.startsWith('xl/worksheets/sheet'))
    .sort()[0];
  const docAba = xml(partes[nomeAba]);
  if (!docAba) throw new Error('Não consegui ler a primeira aba desta planilha.');

  const linhas: string[][] = [];
  for (const row of Array.from(docAba.getElementsByTagName('row'))) {
    const linha: string[] = [];
    for (const c of Array.from(row.getElementsByTagName('c'))) {
      const onde = coluna(c.getAttribute('r') ?? '');
      const tipo = c.getAttribute('t');
      let valor = '';
      if (tipo === 'inlineStr') {
        valor = Array.from(c.getElementsByTagName('t')).map((t) => t.textContent ?? '').join('');
      } else {
        const v = c.getElementsByTagName('v')[0]?.textContent ?? '';
        if (tipo === 's') valor = textos[Number(v)] ?? '';
        else if (tipo === 'b') valor = v === '1' ? 'sim' : 'não';
        else if (v !== '' && formatoData.has(Number(c.getAttribute('s') ?? -1))) valor = dataDoExcel(Number(v));
        else valor = v;
      }
      if (onde >= 0) {
        while (linha.length < onde) linha.push('');
        linha[onde] = valor;
      } else {
        linha.push(valor);
      }
    }
    linhas.push(linha);
  }
  return montar(linhas);
}

function montar(linhas: string[][]): Planilha {
  const uteis = linhas.filter((l) => l.some((c) => btrim(c) !== ''));
  if (uteis.length === 0) return { colunas: [], linhas: [] };
  const cabecalho = uteis[0].map((c, i) => btrim(c) || `Coluna ${i + 1}`);
  const corpo = uteis.slice(1).map((l) => {
    const completa = [...l];
    while (completa.length < cabecalho.length) completa.push('');
    return completa.slice(0, cabecalho.length).map(btrim);
  });
  return { colunas: cabecalho, linhas: corpo };
}

function btrim(v: string | undefined) {
  return (v ?? '').replace(/\s+/g, ' ').trim();
}

export async function lerPlanilha(arquivo: File): Promise<Planilha> {
  const nome = arquivo.name.toLowerCase();
  if (nome.endsWith('.xlsx') || nome.endsWith('.xlsm')) return lerXlsx(arquivo);
  if (nome.endsWith('.csv') || nome.endsWith('.txt') || nome.endsWith('.tsv')) {
    return lerCsv(await arquivo.text());
  }
  if (nome.endsWith('.xls')) {
    throw new Error(
      'Este é um Excel antigo (.xls). Abra no Excel e salve como .xlsx ou .csv, depois envie de novo.',
    );
  }
  throw new Error('Mande um arquivo .csv ou .xlsx.');
}
