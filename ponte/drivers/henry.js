'use strict';
// Driver das catracas Henry (Primme Acesso e Argos).
//
// A Henry trabalha ao contrário das outras: em vez de receber a lista e decidir
// sozinha, ela pergunta ao sistema a cada leitura e espera a resposta. Por isso
// o driver mantém uma conexão aberta com o equipamento e responde na hora.
//
// Isso não impede a academia de funcionar sem internet: quem responde é a Ponte,
// que roda no computador da recepção com a última lista sincronizada na memória.

const net = require('node:net');
const P = require('./henry-protocolo');

const RECONECTAR_MS = 5000;
const LETRAS_NO_VISOR = 32;

/** O visor da catraca não tem acento nem cabe frase comprida. */
function paraVisor(texto) {
  return String(texto ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .slice(0, LETRAS_NO_VISOR)
    .trim();
}

class Henry {
  constructor(dispositivo, registrar) {
    this.d = dispositivo;
    this.log = registrar;
    this.socket = null;
    this.buffer = Buffer.alloc(0);
    this.porNumero = new Map();   // matrícula -> pessoa
    this.porCartao = new Map();   // cartão -> pessoa
    this.passagens = [];
    this.sequencia = 0;
    this.ligado = false;
    this.reconexao = null;
  }

  /**
   * Guarda quem pode entrar. A Henry não armazena a lista: quem decide é a
   * Ponte, aqui mesmo, no computador da recepção.
   */
  async enviarLista(pessoas) {
    this.porNumero = new Map();
    this.porCartao = new Map();
    for (const p of pessoas) {
      this.porNumero.set(String(p.numero), p);
      for (const c of p.cartoes ?? []) this.porCartao.set(String(Number(c) || c), p);
    }
    if (!this.ligado) this.escutar();
    return {
      usuarios: pessoas.length,
      cartoes: this.porCartao.size,
      liberados: pessoas.filter((p) => p.liberado).length,
    };
  }

  /** Decide se a pessoa passa, com a lista que está na memória. */
  decidir(identificador) {
    const chave = String(identificador ?? '').replace(/^0+/, '') || String(identificador ?? '');
    const pessoa =
      this.porNumero.get(String(identificador)) ??
      this.porNumero.get(chave) ??
      this.porCartao.get(String(identificador)) ??
      this.porCartao.get(chave) ??
      null;
    if (!pessoa) return { libera: false, aviso: 'NAO CADASTRADO', pessoa: null };
    if (!pessoa.liberado) {
      // o visor da catraca é curto: a mensagem que o servidor manda é cortada
      return { libera: false, aviso: paraVisor(pessoa.mensagem || 'PROCURE A RECEPCAO'), pessoa };
    }
    const nome = String(pessoa.nome ?? '').split(' ')[0];
    return { libera: true, aviso: paraVisor(pessoa.mensagem || `Ola ${nome}`), pessoa };
  }

  conectar() {
    return new Promise((resolve, reject) => {
      const [host, porta] = String(this.d.endereco).split(':');
      const s = net.createConnection({ host, port: porta ? Number(porta) : 3000 });
      s.setKeepAlive(true, 30000);
      s.once('connect', () => resolve(s));
      s.once('error', reject);
    });
  }

  /** Mantém a conversa aberta com a catraca, reconectando se cair. */
  escutar() {
    if (this.ligado) return;
    this.ligado = true;

    const abrir = async () => {
      if (!this.ligado) return;
      try {
        this.socket = await this.conectar();
        this.buffer = Buffer.alloc(0);
        this.log(`catraca ${this.d.nome}: conversa aberta`);
        // acerta o relógio para a hora da passagem bater com a do sistema
        try {
          this.socket.write(P.acertarRelogio(P.novoIndice()));
        } catch {
          /* se não aceitar, segue assim mesmo */
        }

        this.socket.on('data', (pedaco) => {
          this.buffer = Buffer.concat([this.buffer, pedaco]);
          this.processar();
        });
        const cair = () => {
          if (this.socket) {
            this.socket.destroy();
            this.socket = null;
          }
          if (this.ligado && !this.reconexao) {
            this.reconexao = setTimeout(() => {
              this.reconexao = null;
              void abrir();
            }, RECONECTAR_MS);
          }
        };
        this.socket.on('close', cair);
        this.socket.on('error', (e) => {
          this.log(`catraca ${this.d.nome}: ${e.message}`);
          cair();
        });
      } catch (e) {
        this.log(`catraca ${this.d.nome} não respondeu: ${e.message}`);
        if (this.ligado && !this.reconexao) {
          this.reconexao = setTimeout(() => {
            this.reconexao = null;
            void abrir();
          }, RECONECTAR_MS);
        }
      }
    };
    void abrir();
  }

  /** Lê tudo que chegou e responde cada pedido da catraca. */
  processar() {
    for (;;) {
      let lido;
      try {
        lido = P.ler(this.buffer);
      } catch (e) {
        this.log(`catraca ${this.d.nome}: ${e.message}`);
        this.buffer = Buffer.alloc(0);
        return;
      }
      if (!lido) return;
      this.buffer = this.buffer.subarray(lido.consumido);
      this.atender(lido.mensagem);
    }
  }

  atender(m) {
    if (m.comando !== 'REON') return;
    const partes = P.campos(m.dados);
    // a catraca manda o que foi lido no segundo campo
    const identificador = (partes[1] ?? '').trim();
    if (!identificador) return;

    const { libera, aviso, pessoa } = this.decidir(identificador);
    try {
      this.socket.write(libera ? P.liberarApos(m.indice, aviso) : P.barrarApos(m.indice, aviso));
    } catch (e) {
      this.log(`catraca ${this.d.nome}: não consegui responder — ${e.message}`);
      return;
    }

    this.sequencia += 1;
    this.passagens.push({
      idExterno: `${this.d.id}:${Date.now()}-${this.sequencia}`,
      numero: pessoa ? Number(pessoa.numero) || null : null,
      cartao: pessoa ? null : identificador,
      momento: new Date().toISOString(),
      sentido: this.d.sentido || 'entrada',
      liberado: libera,
      motivo: libera ? null : aviso,
    });
    this.log(`catraca ${this.d.nome}: ${pessoa?.nome ?? identificador} — ${libera ? 'liberado' : aviso}`);
  }

  /** Entrega as passagens acumuladas e limpa a lista. */
  async lerPassagens() {
    const todas = this.passagens;
    this.passagens = [];
    return todas;
  }

  /** A recepção abre a catraca pelo sistema. */
  async liberarGiro(sentido = 'entrada') {
    if (!this.socket) {
      this.socket = await this.conectar();
      this.buffer = Buffer.alloc(0);
      this.socket.on('data', (p) => {
        this.buffer = Buffer.concat([this.buffer, p]);
        this.processar();
      });
    }
    const msg = P.abrirAgora(P.novoIndice(), sentido === 'saida' ? 'ATE A PROXIMA' : 'SEJA BEM VINDO');
    return new Promise((resolve, reject) => {
      this.socket.write(msg, (e) => (e ? reject(e) : resolve({ ok: true })));
    });
  }

  parar() {
    this.ligado = false;
    if (this.reconexao) clearTimeout(this.reconexao);
    this.reconexao = null;
    if (this.socket) {
      this.socket.destroy();
      this.socket = null;
    }
  }
}

module.exports = { Henry };
