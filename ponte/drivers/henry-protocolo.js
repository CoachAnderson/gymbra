'use strict';
// O protocolo das catracas Henry (linha Primme Acesso e Argos), separado do
// driver para poder ser testado sozinho.
//
// Cada mensagem tem este formato:
//   STX | tamanho (2 bytes) | "INDICE+COMANDO+VERSAO+DADOS" | checksum | ETX
// O checksum é o XOR de todos os bytes do tamanho e do corpo.

const STX = 0x02;
const ETX = 0x03;
const MAIS = 0x2b; // o caractere "+"

function checksum(buffer) {
  let cs = 0;
  for (const b of buffer) cs ^= b;
  return cs;
}

/** Monta a mensagem pronta para mandar pelo socket. */
function montar(indice, corpo) {
  const dados = Buffer.from(`${indice}+${corpo}`, 'latin1');
  if (dados.length > 255) throw new Error('mensagem comprida demais para a catraca');
  const tamanho = Buffer.from([dados.length, 0x00]);
  const cs = checksum(Buffer.concat([tamanho, dados]));
  return Buffer.concat([Buffer.from([STX]), tamanho, dados, Buffer.from([cs, ETX])]);
}

/**
 * Lê uma mensagem que a catraca mandou.
 * Devolve null quando o pedaço recebido ainda não é uma mensagem inteira.
 */
function ler(buffer) {
  if (buffer.length < 8) return null;
  if (buffer[0] !== STX) throw new Error('interferência na comunicação com o equipamento');
  const fim = buffer.indexOf(ETX, 1);
  if (fim < 0) return null;

  const bruto = buffer.subarray(0, fim + 1);
  const tamanho = bruto[1];
  const corpo = bruto.subarray(3, bruto.length - 2).toString('latin1');

  // o corpo vem como "II+COMANDO+VERSAO+DADOS"
  const indice = corpo.slice(0, 2);
  const resto = corpo.slice(3);
  const p1 = resto.indexOf('+');
  const comando = p1 < 0 ? resto : resto.slice(0, p1);
  const resto2 = p1 < 0 ? '' : resto.slice(p1 + 1);
  const p2 = resto2.indexOf('+');
  const versao = p2 < 0 ? resto2 : resto2.slice(0, p2);
  const dados = p2 < 0 ? '' : resto2.slice(p2 + 1);

  return {
    mensagem: { indice, comando, versao, dados, tamanho, bruto },
    consumido: fim + 1,
  };
}

/** Separa o corpo da mensagem nos campos, que vêm entre "]". */
function campos(dados) {
  return String(dados ?? '').split(']');
}

// --- Mensagens que o Gymbra manda -----------------------------------------

const SEGUNDOS_LIBERADA = '40';

/** Depois de escutar: deixa a pessoa passar. */
function liberarApos(indice, mensagem = 'ENTRADA LIBERADA') {
  return montar(indice, `REON+00+6]${SEGUNDOS_LIBERADA}]${mensagem}]2`);
}

/** Depois de escutar: barra a pessoa, com o motivo no visor. */
function barrarApos(indice, mensagem = 'PROCURE A RECEPCAO') {
  return montar(indice, `REON+00+30]${SEGUNDOS_LIBERADA}]${mensagem}]1`);
}

/** Sem ninguém ter passado: a recepção abre a catraca pelo sistema. */
function abrirAgora(indice, mensagem = 'SEJA BEM VINDO') {
  return montar(indice, `REON+00+4]${SEGUNDOS_LIBERADA}]${mensagem}]}1`);
}

/** Acerta o relógio da catraca, para a hora da passagem bater com a do sistema. */
function acertarRelogio(indice, quando = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  const texto =
    `${p(quando.getDate())}/${p(quando.getMonth() + 1)}/${quando.getFullYear()} ` +
    `${p(quando.getHours())}:${p(quando.getMinutes())}:${p(quando.getSeconds())}`;
  return montar(indice, `EH+00+${texto}]00/00/00]00/00/00`);
}

function lerConfig(indice, parametro) {
  return montar(indice, `RC+00+${parametro}`);
}

function gravarConfig(indice, parametro, valor) {
  return montar(indice, `EC+00+${parametro}[${valor}`);
}

/** Índice de mensagem: dois dígitos, como o equipamento espera. */
function novoIndice() {
  const n = Math.floor(Math.random() * 10);
  return `${n}${n}`;
}

module.exports = {
  STX, ETX, MAIS, checksum, montar, ler, campos,
  liberarApos, barrarApos, abrirAgora, acertarRelogio, lerConfig, gravarConfig, novoIndice,
  SEGUNDOS_LIBERADA,
};
