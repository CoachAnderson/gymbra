'use strict';
// Simulador de catraca Henry, para testar a Ponte sem equipamento.
// Sobe um servidor TCP que fala o protocolo da Henry: quando alguém "passa", ele
// pergunta ao sistema e mostra no visor o que o sistema respondeu.

const net = require('node:net');
const P = require('./drivers/henry-protocolo');

function criarSimulador(porta = 3000) {
  const estado = { visor: [], respostas: [], relogio: null, conexoes: 0, config: {} };
  let conexao = null;
  let buffer = Buffer.alloc(0);
  let indice = 10;

  const servidor = net.createServer((s) => {
    estado.conexoes += 1;
    conexao = s;
    buffer = Buffer.alloc(0);
    s.on('data', (pedaco) => {
      buffer = Buffer.concat([buffer, pedaco]);
      for (;;) {
        let lido;
        try {
          lido = P.ler(buffer);
        } catch {
          buffer = Buffer.alloc(0);
          return;
        }
        if (!lido) return;
        buffer = buffer.subarray(lido.consumido);
        const m = lido.mensagem;

        // confere o checksum, como o equipamento faz
        const corpo = m.bruto.subarray(1, m.bruto.length - 2);
        const cs = P.checksum(corpo);
        if (cs !== m.bruto[m.bruto.length - 2]) {
          estado.respostas.push({ erro: 'checksum' });
          continue;
        }

        if (m.comando === 'REON') {
          const campos = P.campos(m.dados);
          const tipo = campos[0];
          const texto = campos[2] ?? '';
          estado.visor.push(texto);
          estado.respostas.push({ indice: m.indice, tipo, texto });
          // a catraca confirma que girou
          s.write(P.montar(m.indice, `REON+00+${tipo === '30' ? '0' : '1'}]`));
        } else if (m.comando === 'EH') {
          estado.relogio = P.campos(m.dados)[0];
          s.write(P.montar(m.indice, 'EH+00+1]'));
        } else if (m.comando === 'EC') {
          const [par, valor] = String(m.dados).split('[');
          estado.config[par] = valor;
          s.write(P.montar(m.indice, 'EC+00+1]'));
        } else if (m.comando === 'RC') {
          s.write(P.montar(m.indice, `RC+00+${m.dados}[${estado.config[m.dados] ?? ''}`));
        }
      }
    });
    s.on('error', () => {});
  });

  return {
    servidor,
    estado,
    ouvir: () => new Promise((r) => servidor.listen(porta, '127.0.0.1', r)),
    fechar: () =>
      new Promise((r) => {
        if (conexao) conexao.destroy();
        servidor.close(r);
      }),
    /** Alguém encostou o cartão ou digitou a matrícula na catraca. */
    passar(identificador) {
      if (!conexao) throw new Error('o sistema ainda não se conectou à catraca');
      indice = indice >= 99 ? 10 : indice + 1;
      conexao.write(P.montar(String(indice), `REON+00+1]${identificador}]0]`));
    },
    /** Derruba a conexão, como numa queda de rede. */
    derrubar() {
      if (conexao) conexao.destroy();
      conexao = null;
    },
  };
}

module.exports = { criarSimulador };
