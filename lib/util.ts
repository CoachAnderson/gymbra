import type { Academia } from './tipos';

export function apenasDigitos(v: string) {
  return v.replace(/\D/g, '');
}

export function mascaraCnpj(v: string) {
  const d = apenasDigitos(v).slice(0, 14);
  return d
    .replace(/^(\d{2})(\d)/, '$1.$2')
    .replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3')
    .replace(/\.(\d{3})(\d)/, '.$1/$2')
    .replace(/(\d{4})(\d)/, '$1-$2');
}

export function mascaraTelefone(v: string) {
  const d = apenasDigitos(v).slice(0, 11);
  if (d.length <= 10) return d.replace(/^(\d{2})(\d)/, '($1) $2').replace(/(\d{4})(\d)/, '$1-$2');
  return d.replace(/^(\d{2})(\d)/, '($1) $2').replace(/(\d{5})(\d)/, '$1-$2');
}

export function cnpjValido(v: string) {
  const c = apenasDigitos(v);
  if (c.length !== 14 || /^(\d)\1+$/.test(c)) return false;
  const calc = (base: string, pesos: number[]) => {
    const soma = base.split('').reduce((s, n, i) => s + Number(n) * pesos[i], 0);
    const r = soma % 11;
    return r < 2 ? 0 : 11 - r;
  };
  const d1 = calc(c.slice(0, 12), [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  const d2 = calc(c.slice(0, 12) + d1, [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  return c.endsWith(`${d1}${d2}`);
}

export function diasRestantes(academia: Academia) {
  const ms = new Date(academia.teste_ate).getTime() - Date.now();
  return Math.max(0, Math.ceil(ms / 86_400_000));
}

export function academiaAtiva(academia: Academia) {
  if (academia.status === 'ativa') {
    // mesma regra do banco: 7 dias de tolerância depois da data paga
    return !academia.pago_ate || new Date(academia.pago_ate).getTime() + 7 * 86_400_000 > Date.now();
  }
  return academia.status === 'teste' && diasRestantes(academia) > 0;
}

export function dataBR(iso: string) {
  return new Date(iso).toLocaleDateString('pt-BR');
}

const TRADUCOES: [RegExp, string][] = [
  [/invalid login credentials/i, 'E-mail ou senha incorretos.'],
  [/email not confirmed/i, 'Confirme seu e-mail antes de entrar. Verifique sua caixa de entrada.'],
  [/user already registered/i, 'Já existe uma conta com este e-mail.'],
  [/password should be at least/i, 'A senha precisa ter pelo menos 8 caracteres.'],
  [/row-level security/i, 'Você não tem permissão para esta ação, ou o período de teste terminou.'],
  [/rate limit/i, 'Muitas tentativas. Aguarde alguns minutos e tente de novo.'],
  [/failed to fetch|network/i, 'Sem conexão com o servidor. Verifique sua internet.'],
];

export function mensagemErro(erro: unknown) {
  const msg = erro instanceof Error ? erro.message : typeof erro === 'object' && erro && 'message' in erro ? String((erro as { message: unknown }).message) : String(erro);
  for (const [padrao, texto] of TRADUCOES) if (padrao.test(msg)) return texto;
  return msg;
}

export function mascaraCpf(v: string) {
  return apenasDigitos(v)
    .slice(0, 11)
    .replace(/(\d{3})(\d)/, '$1.$2')
    .replace(/(\d{3})(\d)/, '$1.$2')
    .replace(/(\d{3})(\d{1,2})$/, '$1-$2');
}

export function cpfValido(v: string) {
  const c = apenasDigitos(v);
  if (c.length !== 11 || /^(\d)\1+$/.test(c)) return false;
  const dv = (n: number) => {
    let soma = 0;
    for (let i = 0; i < n; i++) soma += Number(c[i]) * (n + 1 - i);
    const r = (soma * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return dv(9) === Number(c[9]) && dv(10) === Number(c[10]);
}

export function mascaraCep(v: string) {
  return apenasDigitos(v).slice(0, 8).replace(/(\d{5})(\d)/, '$1-$2');
}

export function reais(v: number | null | undefined) {
  return (v ?? 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

/** Data ISO (aaaa-mm-dd) sem cair no fuso: 2026-12-08 → 08/12/2026 */
export function dataCurta(iso: string | null | undefined) {
  if (!iso) return '—';
  const [a, m, d] = iso.slice(0, 10).split('-');
  return `${d}/${m}/${a}`;
}

export function hojeISO() {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

export function somarDiasISO(iso: string, dias: number) {
  const [a, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(a, m - 1, d + dias));
  return dt.toISOString().slice(0, 10);
}

export function fimDoPlano(inicio: string, meses: number) {
  // mesmo cálculo do banco: (início + n meses) - 1 dia, com o dia limitado ao fim do mês
  const [a, m, d] = inicio.split('-').map(Number);
  const alvoMes = m - 1 + meses;
  const ultimoDia = new Date(Date.UTC(a, alvoMes + 1, 0)).getUTCDate();
  const dt = new Date(Date.UTC(a, alvoMes, Math.min(d, ultimoDia) - 1));
  return dt.toISOString().slice(0, 10);
}

export function idade(nascimento: string | null) {
  if (!nascimento) return null;
  const [a, m, d] = nascimento.split('-').map(Number);
  const hoje = new Date();
  let anos = hoje.getFullYear() - a;
  if (hoje.getMonth() + 1 < m || (hoje.getMonth() + 1 === m && hoje.getDate() < d)) anos--;
  return anos;
}

export function linkWhatsApp(telefone: string | null, texto: string) {
  const d = apenasDigitos(telefone ?? '');
  const numero = d.length >= 10 && d.length <= 11 ? `55${d}` : d;
  return `https://wa.me/${numero}?text=${encodeURIComponent(texto)}`;
}

/** Converte "1.234,56" ou "1234.56" em número (NaN se inválido). */
export function lerValor(v: string) {
  const t = v.trim().replace(/\s|R\$/g, '');
  if (!t) return NaN;
  const normal = t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t;
  return /^\d+(\.\d{1,2})?$/.test(normal) ? Number(normal) : NaN;
}

export function valorParaCampo(n: number) {
  return n.toFixed(2).replace('.', ',');
}

export function primeiroDiaDoMes(iso = hojeISO()) {
  return `${iso.slice(0, 7)}-01`;
}

export function ultimoDiaDoMes(iso = hojeISO()) {
  const [a, m] = iso.split('-').map(Number);
  return new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10);
}

export function nomeDoMes(iso: string) {
  const [a, m] = iso.split('-').map(Number);
  const nome = new Date(Date.UTC(a, m - 1, 15)).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  return nome.charAt(0).toUpperCase() + nome.slice(1);
}

export function somarMesesISO(iso: string, meses: number) {
  const [a, m] = iso.split('-').map(Number);
  return new Date(Date.UTC(a, m - 1 + meses, 1)).toISOString().slice(0, 10);
}

/** 24 vira "24"; 1.5 vira "1,5" — igual ao banco. */
export function quantidade(n: number) {
  return Number(n).toFixed(3).replace(/\.?0+$/, '').replace('.', ',');
}

// A hora no formato que a recepção lê de relance: 07:35
export function horaCurta(iso: string | null | undefined) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}
