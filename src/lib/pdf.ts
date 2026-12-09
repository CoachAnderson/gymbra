import { jsPDF } from 'jspdf';
import { autoTable } from 'jspdf-autotable';
import { supabase } from './supabase';

export interface Timbre {
  nome: string;
  cnpj: string | null;
  telefone: string | null;
  email: string | null;
  endereco: string | null;
  bairro: string | null;
  cidade: string | null;
  uf: string | null;
  cep: string | null;
  site: string | null;
  logo_path: string | null;
  rodape: string | null;
}

const LARANJA: [number, number, number] = [255, 107, 26];
const GRAFITE: [number, number, number] = [18, 20, 23];
const CINZA: [number, number, number] = [110, 116, 124];

export function urlDaLogo(path: string | null) {
  if (!path) return null;
  return supabase.storage.from('marca').getPublicUrl(path).data.publicUrl;
}

/** Busca a logo e devolve em base64, do jeito que o PDF precisa. */
async function carregarLogo(path: string | null) {
  const url = urlDaLogo(path);
  if (!url) return null;
  try {
    const r = await fetch(url);
    if (!r.ok) return null;
    const blob = await r.blob();
    if (blob.type === 'image/svg+xml') return null; // o PDF não desenha SVG
    const base64 = await new Promise<string>((resolve, reject) => {
      const leitor = new FileReader();
      leitor.onload = () => resolve(String(leitor.result));
      leitor.onerror = reject;
      leitor.readAsDataURL(blob);
    });
    const img = await new Promise<HTMLImageElement | null>((resolve) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => resolve(null);
      i.src = base64;
    });
    if (!img) return null;
    return { base64, largura: img.naturalWidth, altura: img.naturalHeight };
  } catch {
    return null;
  }
}

function enderecoEmUmaLinha(t: Timbre) {
  const partes = [
    [t.endereco, t.bairro].filter(Boolean).join(', '),
    [t.cidade, t.uf].filter(Boolean).join('/'),
    t.cep,
  ].filter(Boolean);
  return partes.join(' · ');
}

function contatoEmUmaLinha(t: Timbre) {
  return [t.telefone, t.email, t.site].filter(Boolean).join(' · ');
}

export interface Secao {
  titulo?: string;
  colunas: string[];
  linhas: (string | number)[][];
  alinharDireita?: number[];
}

export interface Documento {
  timbre: Timbre;
  titulo: string;
  subtitulo?: string;
  resumo?: { rotulo: string; valor: string }[];
  secoes?: Secao[];
  paragrafos?: string[];
  assinaturas?: string[];
  paisagem?: boolean;
  arquivo: string;
}

/**
 * Monta o PDF no papel timbrado da academia: logo e dados no alto de toda
 * página, rodapé com a data e a numeração.
 */
export async function gerarPdf(doc: Documento) {
  const pdf = new jsPDF({ orientation: doc.paisagem ? 'landscape' : 'portrait', unit: 'mm', format: 'a4' });
  const largura = pdf.internal.pageSize.getWidth();
  const margem = 15;
  const logo = await carregarLogo(doc.timbre.logo_path);
  const t = doc.timbre;

  const alturaCabecalho = 32;

  function cabecalho() {
    let x = margem;
    if (logo) {
      const altura = 16;
      const larg = Math.min(45, (logo.largura / logo.altura) * altura);
      pdf.addImage(logo.base64, x, 12, larg, altura);
      x += larg + 6;
    }
    pdf.setTextColor(...GRAFITE);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(14);
    pdf.text(t.nome, x, 18);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8);
    pdf.setTextColor(...CINZA);
    const linha1 = [t.cnpj ? `CNPJ ${t.cnpj}` : null, enderecoEmUmaLinha(t)].filter(Boolean).join(' · ');
    if (linha1) pdf.text(linha1, x, 23);
    const linha2 = contatoEmUmaLinha(t);
    if (linha2) pdf.text(linha2, x, 27);
    pdf.setDrawColor(...LARANJA);
    pdf.setLineWidth(0.8);
    pdf.line(margem, alturaCabecalho, largura - margem, alturaCabecalho);
  }

  function rodape() {
    const altura = pdf.internal.pageSize.getHeight();
    pdf.setDrawColor(225, 227, 230);
    pdf.setLineWidth(0.2);
    pdf.line(margem, altura - 14, largura - margem, altura - 14);
    pdf.setFontSize(7.5);
    pdf.setTextColor(...CINZA);
    const quando = new Date().toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
    pdf.text(t.rodape || `${t.nome} · documento gerado pelo Gymbra`, margem, altura - 9);
    const pagina = `${quando} · página ${pdf.getNumberOfPages()}`;
    pdf.text(pagina, largura - margem, altura - 9, { align: 'right' });
  }

  cabecalho();
  let y = alturaCabecalho + 10;

  pdf.setTextColor(...GRAFITE);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(16);
  pdf.text(doc.titulo, margem, y);
  y += 6;
  if (doc.subtitulo) {
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(10);
    pdf.setTextColor(...CINZA);
    pdf.text(doc.subtitulo, margem, y);
    y += 6;
  }

  if (doc.resumo?.length) {
    y += 2;
    const porLinha = doc.paisagem ? 5 : 3;
    const larguraCaixa = (largura - margem * 2 - (porLinha - 1) * 4) / porLinha;
    doc.resumo.forEach((r, i) => {
      const coluna = i % porLinha;
      const linha = Math.floor(i / porLinha);
      const x = margem + coluna * (larguraCaixa + 4);
      const topo = y + linha * 20;
      pdf.setFillColor(246, 247, 248);
      pdf.roundedRect(x, topo, larguraCaixa, 16, 2, 2, 'F');
      pdf.setFontSize(7.5);
      pdf.setTextColor(...CINZA);
      pdf.text(r.rotulo, x + 3, topo + 6);
      pdf.setFontSize(11);
      pdf.setFont('helvetica', 'bold');
      pdf.setTextColor(...GRAFITE);
      pdf.text(r.valor, x + 3, topo + 12.5);
      pdf.setFont('helvetica', 'normal');
    });
    y += Math.ceil(doc.resumo.length / porLinha) * 20 + 4;
  }

  for (const p of doc.paragrafos ?? []) {
    pdf.setFontSize(10);
    pdf.setTextColor(...GRAFITE);
    const linhas = pdf.splitTextToSize(p, largura - margem * 2) as string[];
    for (const l of linhas) {
      if (y > pdf.internal.pageSize.getHeight() - 24) {
        rodape();
        pdf.addPage();
        cabecalho();
        y = alturaCabecalho + 10;
      }
      pdf.text(l, margem, y);
      y += 5;
    }
    y += 3;
  }

  for (const s of doc.secoes ?? []) {
    if (s.titulo) {
      if (y > pdf.internal.pageSize.getHeight() - 40) {
        rodape();
        pdf.addPage();
        cabecalho();
        y = alturaCabecalho + 10;
      }
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(11);
      pdf.setTextColor(...GRAFITE);
      pdf.text(s.titulo, margem, y);
      y += 5;
    }
    autoTable(pdf, {
      head: [s.colunas],
      body: s.linhas.map((l) => l.map((c) => String(c ?? ''))),
      startY: y,
      margin: { left: margem, right: margem, top: alturaCabecalho + 8, bottom: 20 },
      styles: { font: 'helvetica', fontSize: 9, cellPadding: 2.2, textColor: GRAFITE },
      headStyles: { fillColor: GRAFITE, textColor: [255, 255, 255], fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [246, 247, 248] },
      columnStyles: Object.fromEntries((s.alinharDireita ?? []).map((i) => [i, { halign: 'right' as const }])),
      didDrawPage: () => {
        if (pdf.getNumberOfPages() > 1) cabecalho();
      },
    });
    const depois = (pdf as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable;
    y = (depois?.finalY ?? y) + 8;
  }

  if (doc.assinaturas?.length) {
    const altura = pdf.internal.pageSize.getHeight();
    if (y > altura - 45) {
      rodape();
      pdf.addPage();
      cabecalho();
      y = alturaCabecalho + 20;
    } else {
      y = Math.max(y + 15, altura - 45);
    }
    const larguraLinha = (largura - margem * 2 - 10) / doc.assinaturas.length;
    doc.assinaturas.forEach((a, i) => {
      const x = margem + i * (larguraLinha + 10);
      pdf.setDrawColor(...GRAFITE);
      pdf.setLineWidth(0.3);
      pdf.line(x, y, x + larguraLinha, y);
      pdf.setFontSize(8.5);
      pdf.setTextColor(...CINZA);
      pdf.text(a, x + larguraLinha / 2, y + 5, { align: 'center' });
    });
  }

  // o rodapé vai em todas as páginas
  const total = pdf.getNumberOfPages();
  for (let i = 1; i <= total; i++) {
    pdf.setPage(i);
    const altura = pdf.internal.pageSize.getHeight();
    pdf.setDrawColor(225, 227, 230);
    pdf.setLineWidth(0.2);
    pdf.line(margem, altura - 14, largura - margem, altura - 14);
    pdf.setFontSize(7.5);
    pdf.setTextColor(...CINZA);
    const quando = new Date().toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
    pdf.text(t.rodape || `${t.nome} · documento gerado pelo Gymbra`, margem, altura - 9);
    pdf.text(`${quando} · página ${i} de ${total}`, largura - margem, altura - 9, { align: 'right' });
  }

  pdf.save(doc.arquivo.endsWith('.pdf') ? doc.arquivo : `${doc.arquivo}.pdf`);
}

/** Busca o timbre da academia uma vez e guarda para os próximos documentos. */
const cache = new Map<string, Timbre>();

export async function buscarTimbre(academiaId: string) {
  const guardado = cache.get(academiaId);
  if (guardado) return guardado;
  const { data } = await supabase.rpc('timbre', { p_academia: academiaId });
  const t = data as Timbre;
  if (t) cache.set(academiaId, t);
  return t;
}

export function limparTimbre(academiaId: string) {
  cache.delete(academiaId);
}
