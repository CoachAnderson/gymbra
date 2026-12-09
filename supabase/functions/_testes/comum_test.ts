// deno test --allow-env supabase/functions/_testes
import { assinaturaValida, cifrar, dataBrasil, decifrar, formaDoMercadoPago, hmacHex } from '../_shared/comum.ts';

function igual(a: unknown, b: unknown, msg: string) {
  if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${msg}: esperado ${JSON.stringify(b)}, veio ${JSON.stringify(a)}`);
}

Deno.test('token do Mercado Pago: cifra e decifra; cifras diferentes a cada vez', async () => {
  Deno.env.set('GYMBRA_CHAVE_CRIPTO', btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))));
  const t = 'APP_USR-1234567890123456-120826-abcdef';
  const a = await cifrar(t);
  const b = await cifrar(t);
  igual(a === b, false, 'iv aleatório');
  igual(await decifrar(a), t, 'volta ao original');
  igual(a.includes('APP_USR'), false, 'não vaza o token');
});

Deno.test('assinatura do webhook: aceita a correta, recusa a alterada', async () => {
  const segredo = 'segredo-teste';
  const ts = '1704908010';
  const manifesto = `id:123456;request-id:abc-1;ts:${ts};`;
  const v1 = await hmacHex(segredo, manifesto);
  const url = new URL('https://x.supabase.co/functions/v1/mp-webhook?conta=gymbra&data.id=123456&type=payment');
  const ok = new Request(url, { method: 'POST', headers: { 'x-signature': `ts=${ts},v1=${v1}`, 'x-request-id': 'abc-1' } });
  const ruim = new Request(url, { method: 'POST', headers: { 'x-signature': `ts=${ts},v1=${v1.replace(/.$/, '0')}`, 'x-request-id': 'abc-1' } });
  const sem = new Request(url, { method: 'POST' });
  igual(await assinaturaValida(ok, url, segredo), true, 'correta');
  igual(await assinaturaValida(ruim, url, segredo), v1.endsWith('0'), 'alterada');
  igual(await assinaturaValida(sem, url, segredo), false, 'sem cabeçalho');
});

Deno.test('forma de pagamento e data em Brasília', () => {
  igual(formaDoMercadoPago('bank_transfer', 'pix'), 'pix', 'pix');
  igual(formaDoMercadoPago('credit_card', 'visa'), 'cartao_credito', 'crédito');
  igual(formaDoMercadoPago('ticket', 'bolbradesco'), 'boleto', 'boleto');
  igual(formaDoMercadoPago('account_money', 'account_money'), 'mercado_pago', 'saldo');
  igual(dataBrasil('2026-12-09T01:30:00Z'), '2026-12-08', 'madrugada UTC ainda é dia 8 em Brasília');
});
