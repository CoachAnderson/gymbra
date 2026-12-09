'use strict';
// Testa o driver Hikvision contra o simulador: autenticação Digest, carga da
// lista, bloqueio, cartões, foto, leitura das passagens e abertura da porta.

const { Hikvision, respostaDigest } = require('./drivers/hikvision');
const { criarSimulador } = require('./simulador-hikvision');

let falhas = 0;
function conferir(nome, certo, detalhe) {
  if (certo) {
    console.log('  ok:', nome);
  } else {
    console.log('  FALHOU:', nome, detalhe == null ? '' : `→ ${JSON.stringify(detalhe)}`);
    falhas += 1;
  }
}

async function principal() {
  const sim = criarSimulador(8081, 'admin', 'Academia123');
  await sim.ouvir();
  const log = () => {};
  const d = {
    id: 'disp1', nome: 'Catraca da entrada', endereco: '127.0.0.1:8081',
    usuario: 'admin', senha: 'Academia123', sentido: 'entrada', porta: 1,
  };
  const cat = new Hikvision(d, log);

  console.log('== autenticação Digest');
  const desafio = 'Digest qop="auth", realm="TESTE", nonce="abc123", opaque="", algorithm=MD5';
  const cab = respostaDigest(desafio, 'admin', 'senha', 'GET', '/x', 1);
  conferir('monta o cabeçalho com nc, cnonce e qop',
    /nc=00000001/.test(cab) && /cnonce="/.test(cab) && /qop=auth/.test(cab) && /response="[0-9a-f]{32}"/.test(cab));

  const errada = new Hikvision({ ...d, senha: 'errada' }, log);
  try {
    await errada.chamar('POST', '/ISAPI/AccessControl/UserInfo/Record?format=json', { UserInfo: { employeeNo: 'x' } });
    conferir('senha errada é recusada', false);
  } catch (e) {
    conferir('senha errada é recusada', /usuário e a senha/.test(e.message), e.message);
  }

  console.log('== carga da lista');
  const pessoas = [
    { numero: 101, nome: 'Carla Mendes', liberado: true, cartoes: ['1234567'] },
    { numero: 102, nome: 'João Pedro Lima', liberado: true, cartoes: [] },
    { numero: 103, nome: 'Roberto Alves', liberado: false, cartoes: ['7654321'] },
  ];
  let r = await cat.enviarLista(pessoas);
  conferir('gravou só quem está liberado', r.usuarios === 2, r);
  conferir('o bloqueado não entrou no equipamento', !sim.estado.usuarios.has('103'));
  conferir('o cartão foi junto', sim.estado.cartoes.length === 1 && sim.estado.cartoes[0].cardNo === '1234567');
  conferir('o nome foi gravado', sim.estado.usuarios.get('101').name === 'Carla Mendes');
  conferir('a validade foi preenchida', sim.estado.usuarios.get('101').Valid.enable === true);

  console.log('== segunda carga: quem foi bloqueado sai do equipamento');
  pessoas[0].liberado = false; // a Carla ficou inadimplente
  pessoas[2].liberado = true; // o Roberto pagou
  r = await cat.enviarLista(pessoas);
  conferir('a Carla saiu', !sim.estado.usuarios.has('101'), [...sim.estado.usuarios.keys()]);
  conferir('o Roberto entrou', sim.estado.usuarios.has('103'));
  conferir('o João continua', sim.estado.usuarios.has('102'));
  conferir('cadastrar duas vezes não quebra', r.usuarios === 2, r);

  console.log('== nome comprido é cortado no limite do equipamento');
  await cat.enviarLista([{ numero: 104, nome: 'Maria Aparecida dos Santos Oliveira e Silva Junior', liberado: true, cartoes: [] }]);
  conferir('cortado em 32 letras', (sim.estado.usuarios.get('104')?.name ?? '').length === 32,
    sim.estado.usuarios.get('104')?.name);

  console.log('== foto para a leitora facial');
  await cat.enviarFoto(102, 'ZmFrZS1mb3RvLWRlLXRlc3Rl');
  conferir('a foto chegou', sim.estado.fotos.get('102') > 0);

  console.log('== passagens');
  conferir('antes de qualquer passagem, nada', (await cat.lerPassagens()).length === 0);
  sim.passar(102, null);
  sim.passar(null, '1234567');
  let passagens = await cat.lerPassagens();
  conferir('leu as duas passagens', passagens.length === 2, passagens);
  conferir('a passagem pelo número traz o número', passagens[0].numero === 102);
  conferir('a passagem pelo cartão traz o cartão', passagens[1].cartao === '1234567');
  conferir('o sentido vem do dispositivo', passagens.every((p) => p.sentido === 'entrada'));
  conferir('o id externo é único', new Set(passagens.map((p) => p.idExterno)).size === 2);

  console.log('== não repete o que já foi lido');
  conferir('segunda leitura não traz nada', (await cat.lerPassagens()).length === 0);
  sim.passar(103, null, new Date(Date.now() + 2000));
  passagens = await cat.lerPassagens();
  conferir('só a passagem nova', passagens.length === 1 && passagens[0].numero === 103, passagens);

  console.log('== muitas passagens de uma vez (paginação)');
  for (let i = 0; i < 75; i += 1) sim.passar(102, null, new Date(Date.now() + 10000 + i * 1000));
  passagens = await cat.lerPassagens();
  conferir('leu as 75 em várias páginas', passagens.length === 75, passagens.length);

  console.log('== abrir a porta');
  await cat.liberarGiro('entrada');
  conferir('a porta 1 abriu', sim.estado.aberturas.length === 1 && sim.estado.aberturas[0].porta === 1);
  await cat.liberarGiro('saida');
  conferir('sem porta de saída configurada, usa a mesma', sim.estado.aberturas[1].porta === 1);
  const dois = new Hikvision({ ...d, porta_saida: 2 }, log);
  await dois.liberarGiro('saida');
  conferir('com porta de saída configurada, usa a 2', sim.estado.aberturas[2].porta === 2);

  console.log('== equipamento fora do ar');
  const morto = new Hikvision({ ...d, endereco: '127.0.0.1:8099' }, log);
  try {
    await morto.liberarGiro();
    conferir('equipamento fora do ar dá erro claro', false);
  } catch (e) {
    conferir('equipamento fora do ar dá erro claro', /ECONNREFUSED|não respondeu/.test(e.message), e.message);
  }

  await sim.fechar();
  console.log(falhas === 0 ? '\nTODOS OS TESTES PASSARAM' : `\n${falhas} FALHA(S)`);
  process.exit(falhas === 0 ? 0 : 1);
}

principal().catch((e) => {
  console.error('erro no teste:', e);
  process.exit(1);
});
