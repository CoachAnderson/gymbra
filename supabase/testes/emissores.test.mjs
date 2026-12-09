// Testa os drivers de emissão com respostas falsas, sem tocar em nenhum provedor
import { execSync } from 'node:child_process';
execSync('npx esbuild supabase/functions/_shared/emissores.ts --bundle --format=esm --outfile=/tmp/nftest/emissores.mjs',
  { cwd: '/home/claude/gymbra', stdio: 'pipe' });
const E = await import('/tmp/nftest/emissores.mjs');

const nota = {
  id: 'n1', serie: '1', numero: 7, competencia: '2026-12-01',
  descricao: 'Mensalidade de prática de atividade física — Mensal',
  codigo_servico: '060400', valor_servico: 120, aliquota_iss: 2.5, valor_iss: 3,
  iss_retido: false, tomador_nome: 'Ana Silva', tomador_doc: '529.982.247-25',
  tomador_email: 'ana@teste.com', tomador_cep: '17604-410', tomador_endereco: 'Rua Grécia',
  tomador_numero: '30', tomador_bairro: 'Vila Europa', tomador_municipio: 'Tupã', tomador_uf: 'SP',
};
const cfg = { codigo_municipio: '3555000', emissor: 'focus', ambiente: 'homologacao',
  credencial: 'chave-de-teste', observacao_nota: 'Academia A LTDA' };

let falhas = 0;
function conferir(nome, certo) { if (!certo) { console.log('  FALHOU:', nome); falhas++; } else console.log('  ok:', nome); }

console.log('== corpo enviado ao Focus NFe');
const cf = E.corpoFocus(nota, cfg, '11222333000181');
console.log(JSON.stringify(cf, null, 1).slice(0, 700));
conferir('CPF de 11 dígitos vai como cpf, não cnpj', cf.tomador.cpf === '52998224725' && !cf.tomador.cnpj);
conferir('código de serviço de 6 dígitos', cf.servico.item_lista_servico === '060400');
conferir('CEP sem traço', cf.tomador.endereco.cep === '17604410');
conferir('a observação entra na discriminação', cf.servico.discriminacao.includes('Academia A LTDA'));

console.log('== CNPJ de empresa');
const cnpjNota = { ...nota, tomador_doc: '11.222.333/0001-81', tomador_nome: 'Prefeitura de Tupã' };
const cc = E.corpoFocus(cnpjNota, cfg, '11222333000181');
conferir('14 dígitos vão como cnpj', cc.tomador.cnpj === '11222333000181' && !cc.tomador.cpf);

console.log('== sem endereço, o bloco não é enviado');
const semEnd = { ...nota, tomador_endereco: null };
conferir('endereço ausente', E.corpoFocus(semEnd, cfg, '11222333000181').tomador.endereco === undefined);

console.log('== corpo do PlugNotas');
const cp = E.corpoPlugNotas(nota, { ...cfg, emissor: 'plugnotas' }, '11222333000181');
conferir('é uma lista', Array.isArray(cp) && cp.length === 1);
conferir('ISS retido falso zera o valor retido', cp[0].servico[0].valor.issRetido === 0);
const retida = E.corpoPlugNotas({ ...nota, iss_retido: true }, { ...cfg, emissor: 'plugnotas' }, '11222333000181');
conferir('ISS retido verdadeiro leva o valor', retida[0].servico[0].valor.issRetido === 3);

console.log('== ambiente');
conferir('homologação do Focus', E.enderecoFocus('homologacao').includes('homologacao'));
conferir('produção do Focus', E.enderecoFocus('producao') === 'https://api.focusnfe.com.br');
conferir('sandbox do PlugNotas', E.enderecoPlugNotas('homologacao').includes('sandbox'));

console.log('== respostas do provedor');
function resposta(status, corpo) {
  return async () => new Response(JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json' } });
}
let r = await E.emitir(nota, cfg, '11222333000181', resposta(200, { numero: '2026000123', url_danfse: 'https://x/n.pdf', ref: 'n1' }));
conferir('autorizada traz o número', r.ok && r.numero === '2026000123' && r.pdf === 'https://x/n.pdf');
r = await E.emitir(nota, cfg, '11222333000181', resposta(422, { mensagem: 'E0237: endereço do tomador obrigatório' }));
conferir('recusada traz o motivo', !r.ok && r.erro.includes('E0237'));
r = await E.emitir(nota, cfg, '11222333000181', resposta(200, { erros: [{ mensagem: 'cTribNac inválido' }] }));
conferir('erro dentro de resposta 200 também é recusa', !r.ok && r.erro === 'cTribNac inválido');
r = await E.emitir(nota, cfg, '11222333000181', resposta(500, {}));
conferir('erro sem corpo vira HTTP 500', !r.ok && r.erro === 'HTTP 500');
r = await E.emitir(nota, { ...cfg, emissor: 'plugnotas' }, '11222333000181',
  resposta(200, { documents: [{ idIntegracao: 'n1' }], protocol: 'p-9' }));
conferir('PlugNotas autorizado', r.ok && r.protocolo === 'p-9');
r = await E.emitir(nota, { ...cfg, emissor: 'outro' }, '11222333000181', resposta(200, {}));
conferir('emissor desconhecido é recusado', !r.ok);

console.log(falhas === 0 ? '\nTODOS OS TESTES PASSARAM' : `\n${falhas} FALHA(S)`);
process.exit(falhas === 0 ? 0 : 1);
