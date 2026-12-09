'use strict';
// Testa o driver Henry contra o simulador: protocolo, decisão na hora,
// bloqueio com motivo no visor, passagens registradas e reconexão.

const P = require('./drivers/henry-protocolo');
const { Henry } = require('./drivers/henry');
const { criarSimulador } = require('./simulador-henry');

let falhas = 0;
function conferir(nome, certo, detalhe) {
  if (certo) console.log('  ok:', nome);
  else {
    console.log('  FALHOU:', nome, detalhe === undefined ? '' : `→ ${JSON.stringify(detalhe)}`);
    falhas += 1;
  }
}
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

async function principal() {
  console.log('== o protocolo');
  const m = P.liberarApos('11');
  conferir('começa com STX e termina com ETX', m[0] === 0x02 && m[m.length - 1] === 0x03);
  conferir('o tamanho bate com o corpo', m[1] === m.length - 5, { tamanho: m[1], total: m.length });
  const corpo = m.subarray(1, m.length - 2);
  conferir('o checksum confere', P.checksum(corpo) === m[m.length - 2]);
  const volta = P.ler(m);
  conferir('lê de volta o que montou',
    volta.mensagem.indice === '11' && volta.mensagem.comando === 'REON' && volta.mensagem.versao === '00',
    volta.mensagem);
  conferir('separa os campos por ]', P.campos(volta.mensagem.dados)[2] === 'ENTRADA LIBERADA');
  conferir('mensagem pela metade espera o resto', P.ler(m.subarray(0, 6)) === null);
  const duas = Buffer.concat([m, P.barrarApos('22', 'X')]);
  const primeira = P.ler(duas);
  conferir('duas mensagens coladas: lê a primeira e diz onde acaba', primeira.consumido === m.length);
  conferir('e a segunda vem depois', P.ler(duas.subarray(primeira.consumido)).mensagem.indice === '22');
  try {
    P.ler(Buffer.from([0x09, 0x01, 0x00, 0x31, 0x31, 0x2b, 0x41, 0x03]));
    conferir('lixo na linha é recusado', false);
  } catch (e) {
    conferir('lixo na linha é recusado', /interferência/.test(e.message));
  }

  console.log('== a catraca pergunta e o sistema responde');
  const sim = criarSimulador(3010);
  await sim.ouvir();
  const linhas = [];
  const cat = new Henry(
    { id: 'disp9', nome: 'Catraca Henry', endereco: '127.0.0.1:3010', sentido: 'entrada' },
    (t) => linhas.push(t),
  );
  await cat.enviarLista([
    { numero: 101, nome: 'Carla Mendes', liberado: true, cartoes: ['1234567'] },
    { numero: 102, nome: 'Roberto Alves', liberado: false, mensagem: 'Pagamento em atraso há 9 dias', cartoes: ['7654321'] },
  ]);
  await esperar(300);
  conferir('o sistema se conectou à catraca', sim.estado.conexoes === 1);
  conferir('o relógio da catraca foi acertado', typeof sim.estado.relogio === 'string', sim.estado.relogio);

  sim.passar('101');
  await esperar(250);
  conferir('aluno em dia: liberado', sim.estado.respostas.at(-1)?.tipo === '6', sim.estado.respostas.at(-1));
  conferir('o visor mostra o nome', sim.estado.visor.at(-1) === 'OLA CARLA', sim.estado.visor.at(-1));

  sim.passar('102');
  await esperar(250);
  conferir('inadimplente: barrado', sim.estado.respostas.at(-1)?.tipo === '30');
  conferir('o visor mostra o motivo, sem acento', sim.estado.visor.at(-1) === 'PAGAMENTO EM ATRASO HA 9 DIAS',
    sim.estado.visor.at(-1));

  sim.passar('1234567');
  await esperar(250);
  conferir('reconhece pelo cartão também', sim.estado.visor.at(-1) === 'OLA CARLA');

  sim.passar('9999999');
  await esperar(250);
  conferir('quem não está na lista é barrado', sim.estado.visor.at(-1) === 'NAO CADASTRADO');

  console.log('== as passagens ficam registradas');
  let passagens = await cat.lerPassagens();
  conferir('quatro passagens', passagens.length === 4, passagens.length);
  conferir('a liberada aponta o aluno', passagens[0].numero === 101 && passagens[0].liberado === true);
  conferir('a barrada guarda o motivo', passagens[1].liberado === false &&
    passagens[1].motivo === 'PAGAMENTO EM ATRASO HA 9 DIAS', passagens[1].motivo);
  conferir('a desconhecida guarda o que foi lido', passagens[3].cartao === '9999999');
  conferir('cada uma tem id próprio', new Set(passagens.map((p) => p.idExterno)).size === 4);
  conferir('a segunda leitura não repete', (await cat.lerPassagens()).length === 0);

  console.log('== a lista muda e a decisão muda junto');
  await cat.enviarLista([{ numero: 102, nome: 'Roberto Alves', liberado: true, cartoes: ['7654321'] }]);
  sim.passar('102');
  await esperar(250);
  conferir('o Roberto pagou e agora passa', sim.estado.visor.at(-1) === 'OLA ROBERTO', sim.estado.visor.at(-1));
  sim.passar('101');
  await esperar(250);
  conferir('a Carla saiu da lista e é barrada', sim.estado.visor.at(-1) === 'NAO CADASTRADO');

  console.log('== mensagem comprida é cortada no tamanho do visor');
  await cat.enviarLista([{ numero: 103, nome: 'Maria', liberado: false,
    mensagem: 'Sua liberação médica venceu em 30/11 e precisa ser renovada na recepção', cartoes: [] }]);
  sim.passar('103');
  await esperar(250);
  conferir('cabe no visor', (sim.estado.visor.at(-1) ?? '').length <= 32, sim.estado.visor.at(-1));
  conferir('começa com o começo da mensagem', (sim.estado.visor.at(-1) ?? '').startsWith('SUA LIBERACAO MEDICA'));
  await cat.enviarLista([{ numero: 102, nome: 'Roberto Alves', liberado: true, cartoes: ['7654321'] }]);

  console.log('== abrir pela recepção');
  await cat.liberarGiro('entrada');
  await esperar(200);
  conferir('a catraca abriu', sim.estado.respostas.at(-1)?.tipo === '4', sim.estado.respostas.at(-1));

  console.log('== a rede caiu');
  const antes = sim.estado.conexoes;
  sim.derrubar();
  await esperar(6000);
  conferir('o sistema se reconectou sozinho', sim.estado.conexoes > antes, { antes, agora: sim.estado.conexoes });
  sim.passar('102');
  await esperar(250);
  conferir('e volta a decidir normalmente', sim.estado.visor.at(-1) === 'OLA ROBERTO', sim.estado.visor.at(-1));

  cat.parar();
  await sim.fechar();
  console.log(falhas === 0 ? '\nTODOS OS TESTES PASSARAM' : `\n${falhas} FALHA(S)`);
  process.exit(falhas === 0 ? 0 : 1);
}

principal().catch((e) => {
  console.error('erro no teste:', e);
  process.exit(1);
});
