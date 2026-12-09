'use strict';
// Teste de ponta a ponta da Ponte de Acesso, sem equipamento e sem internet:
// sobe um simulador de catraca Control iD e um servidor que responde como o Gymbra.

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { criarSimulador } = require('./simulador-controlid');

const ESTADO = path.join(__dirname, 'estado.json');
let falhas = 0;
function conferir(descricao, condicao, detalhe = '') {
  console.log(`${condicao ? '  ok  ' : 'FALHOU'} ${descricao}${condicao ? '' : ` — ${detalhe}`}`);
  if (!condicao) falhas++;
}
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

const ALUNOS = [
  { aluno_id: 'a1', nome: 'Ana Paula', liberado: true, motivo: 'liberado', mensagem: 'Bem-vindo(a), Ana!', credenciais: [{ tipo: 'cartao', valor: '1001' }, { tipo: 'qrcode', valor: 'qr-da-ana' }] },
  { aluno_id: 'a2', nome: 'Bruno Dias', liberado: false, motivo: 'inadimplente', mensagem: 'Pagamento em atraso há 9 dias. Procure a recepção.', credenciais: [{ tipo: 'cartao', valor: '1002' }] },
];

function servidorGymbra(porta) {
  const recebidas = [];
  const usadas = [];
  let fora = false;
  let liberacoes = [];
  const s = http.createServer((req, res) => {
    let corpo = '';
    req.on('data', (p) => (corpo += p));
    req.on('end', () => {
      if (fora) {
        res.destroy();
        return;
      }
      const dados = JSON.parse(corpo || '{}');
      const token = req.headers.authorization ?? '';
      if (!token.startsWith('Bearer gpa_')) {
        res.writeHead(401, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ erro: 'Token da ponte ausente ou inválido.' }));
      }
      recebidas.push(...(dados.passagens ?? []));
      usadas.push(...(dados.liberacoes_usadas ?? []));
      const mandar = liberacoes.filter((l) => !usadas.includes(l.id));
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        agora: new Date().toISOString(),
        recebidas: (dados.passagens ?? []).length,
        academia: { id: 'ac1', nome: 'Academia de Teste' },
        ponte: { id: 'p1', nome: 'Recepção' },
        dispositivos: [{ id: 'd1', nome: 'Catraca da entrada', ativo: true }],
        alunos: ALUNOS,
        liberacoes: mandar,
      }));
    });
  });
  return { recebidas, usadas, pedirCheckin: (l) => liberacoes.push(l),
    desligar: () => (fora = true), religar: () => (fora = false),
    ouvir: () => new Promise((r) => s.listen(porta, r)), fechar: () => new Promise((r) => s.close(r)) };
}

async function chamar(porta, caminho, corpo) {
  const r = await fetch(`http://127.0.0.1:${porta}${caminho}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo),
  });
  return r.json();
}

(async () => {
  fs.rmSync(ESTADO, { force: true });
  const catraca = criarSimulador(8090);
  const gymbra = servidorGymbra(8091);
  await catraca.ouvir();
  await gymbra.ouvir();

  const { Ponte } = require('./ponte');
  const ponte = new Ponte({
    url: 'http://127.0.0.1:8091',
    token: 'gpa_teste',
    intervaloSegundos: 10,
    porta: 8092,
    dispositivos: [
      { id: 'd1', nome: 'Catraca da entrada', fabricante: 'control_id', endereco: '127.0.0.1:8090', usuario: 'admin', senha: 'admin', sentido: 'entrada' },
      { id: 'd2', nome: 'Leitor de QR da recepção', fabricante: 'outro', modo: 'online' },
    ],
  });

  console.log('\n1. Primeira sincronização e carga da catraca');
  const servidorLocal = ponte.servidor();
  await ponte.sincronizar();
  conferir('a ponte recebeu a lista de alunos', ponte.alunos.length === 2, `veio ${ponte.alunos.length}`);
  conferir('a catraca recebeu os dois usuários', catraca.estado.users.length === 2, JSON.stringify(catraca.estado.users));
  conferir('a catraca recebeu os dois cartões', catraca.estado.cards.length === 2);
  conferir('só a Ana entrou na lista de liberados da catraca', catraca.estado.user_access_rules.length === 1);

  console.log('\n2. Passagem pelo leitor de QR (quem decide é a ponte)');
  const ok = await chamar(8092, '/acesso', { valor: 'qr-da-ana', tipo: 'qrcode', dispositivo: 'd2' });
  conferir('a Ana é liberada', ok.liberado === true && ok.aluno === 'Ana Paula', JSON.stringify(ok));
  const barrado = await chamar(8092, '/acesso', { valor: '1002', tipo: 'cartao', dispositivo: 'd2' });
  conferir('o Bruno é barrado com o motivo certo', barrado.liberado === false && barrado.motivo === 'inadimplente', JSON.stringify(barrado));
  const desconhecido = await chamar(8092, '/acesso', { valor: '9999', tipo: 'cartao', dispositivo: 'd2' });
  conferir('cartão desconhecido é barrado', desconhecido.liberado === false && desconhecido.motivo === 'credencial_invalida');

  console.log('\n3. Catraca Control iD em modo online');
  const controlid = await chamar(8092, '/new_user_identified.php', { card_value: '1001', device_id: 'd1' });
  conferir('a resposta manda a catraca girar', controlid.result?.actions?.[0]?.action === 'catra', JSON.stringify(controlid));

  console.log('\n4. Passagem guardada dentro da catraca');
  catraca.passar('1001');
  await ponte.lerCatracas();
  conferir('a ponte leu a passagem da catraca', ponte.fila.some((p) => p.chave.startsWith('d1:')), JSON.stringify(ponte.fila.map((p) => p.chave)));
  conferir('a passagem saiu com o aluno identificado', ponte.fila.some((p) => p.aluno === 'a1'));

  console.log('\n5. Sem internet: a catraca continua funcionando e a ponte guarda as passagens');
  gymbra.desligar();
  const naFila = ponte.fila.length;
  await ponte.sincronizar();
  conferir('a ponte percebeu que está sem conexão', ponte.online === false);
  const semInternet = await chamar(8092, '/acesso', { valor: 'qr-da-ana', tipo: 'qrcode', dispositivo: 'd2' });
  conferir('a Ana entra mesmo sem internet', semInternet.liberado === true);
  conferir('nada se perdeu da fila', ponte.fila.length > naFila, `${naFila} → ${ponte.fila.length}`);
  const guardadas = ponte.fila.length;

  console.log('\n6. A internet volta: tudo que ficou guardado sobe');
  gymbra.religar();
  await ponte.sincronizar();
  conferir('a fila foi enviada', ponte.fila.length === 0, `sobraram ${ponte.fila.length}`);
  conferir('o servidor recebeu todas as passagens', gymbra.recebidas.length === guardadas, `${gymbra.recebidas.length} de ${guardadas}`);
  conferir('cada passagem tem uma chave única', new Set(gymbra.recebidas.map((p) => p.chave)).size === gymbra.recebidas.length);
  conferir('a ponte voltou a ficar online', ponte.online === true);

  console.log('\n7. O estado sobrevive a um reinício do computador');
  catraca.passar('1002');
  await ponte.lerCatracas();
  ponte.salvar();
  const outra = new Ponte({ url: 'http://127.0.0.1:8091', token: 'gpa_teste', porta: 8093, dispositivos: [] });
  conferir('a nova ponte leu a lista guardada no disco', outra.alunos.length === 2);
  conferir('a nova ponte leu a fila guardada no disco', outra.fila.length === ponte.fila.length && outra.fila.length > 0);
  const aindaDecide = outra.decidir('qr-da-ana', 'qrcode');
  conferir('e decide sozinha logo ao abrir', aindaDecide.liberado === true);

  console.log('\n8. Check-in pelo aplicativo gira a catraca');
  const giros = catraca.estado.giros ?? 0;
  gymbra.pedirCheckin({ id: 'lib1', aluno_id: 'a1', aluno: 'Ana', vale_ate: new Date(Date.now() + 120000).toISOString() });
  await ponte.sincronizar();
  conferir('a catraca girou para quem pediu pelo aplicativo', (catraca.estado.giros ?? 0) > giros, `giros: ${catraca.estado.giros}`);
  await ponte.sincronizar();
  conferir('a ponte avisa que já usou a liberação', gymbra.usadas.includes('lib1'));
  conferir('e não gira duas vezes pelo mesmo pedido', (catraca.estado.giros ?? 0) === giros + 1, `giros: ${catraca.estado.giros}`);
  gymbra.pedirCheckin({ id: 'lib2', aluno_id: 'a1', aluno: 'Ana', vale_ate: new Date(Date.now() - 1000).toISOString() });
  await ponte.sincronizar();
  conferir('liberação vencida não gira a catraca', (catraca.estado.giros ?? 0) === giros + 1, `giros: ${catraca.estado.giros}`);

  console.log('\n9. Saúde da ponte');
  const saude = await (await fetch('http://127.0.0.1:8092/saude')).json();
  conferir('a página de saúde responde', saude.alunos === 2 && saude.liberados === 1, JSON.stringify(saude));

  await new Promise((r) => servidorLocal.close(r));
  await catraca.fechar();
  await gymbra.fechar();
  fs.rmSync(ESTADO, { force: true });
  console.log(falhas === 0 ? '\nTudo certo na Ponte de Acesso.' : `\n${falhas} verificação(ões) falharam.`);
  process.exit(falhas === 0 ? 0 : 1);
})();
