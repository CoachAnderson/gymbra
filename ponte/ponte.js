'use strict';
// Ponte de Acesso do Gymbra
// Roda no computador da recepção. Liga as catracas que a academia já tem ao Gymbra
// e continua liberando pela última lista quando a internet cai.

const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { ControlId } = require('./drivers/controlid');
const { Hikvision } = require('./drivers/hikvision');
const { Henry } = require('./drivers/henry');

// Cada fabricante é um driver. Para ligar um novo, basta acrescentar aqui.
const DRIVERS = {
  control_id: ControlId,
  hikvision: Hikvision,
  henry: Henry,
};

// A Henry não guarda a lista: ela pergunta ao sistema a cada leitura. Quem
// responde é a Ponte, aqui no computador da recepção, com a última lista
// sincronizada — então ela precisa da lista mesmo no modo online.
const DECIDE_NA_PONTE = new Set(['henry']);

const VERSAO = '1.0.0';
const PASTA = __dirname;
const ARQ_CONFIG = process.env.GYMBRA_CONFIG || path.join(PASTA, 'config.json');
const ARQ_ESTADO = path.join(PASTA, 'estado.json');

const agora = () => new Date().toISOString();
const log = (...m) => console.log(new Date().toLocaleString('pt-BR'), '·', ...m);

function lerJson(arquivo, padrao) {
  try {
    return JSON.parse(fs.readFileSync(arquivo, 'utf8'));
  } catch {
    return padrao;
  }
}

class Ponte {
  constructor(config) {
    this.config = config;
    const estado = lerJson(ARQ_ESTADO, {});
    this.fila = estado.fila ?? [];               // passagens que ainda não subiram
    this.numeros = estado.numeros ?? {};         // aluno (uuid) → número usado na catraca
    this.proximoNumero = estado.proximoNumero ?? 1;
    this.alunos = estado.alunos ?? [];           // última lista recebida do Gymbra
    this.atualizadaEm = estado.atualizadaEm ?? null;
    this.online = null;
    this.liberacoesUsadas = estado.liberacoesUsadas ?? [];  // check-ins de aplicativo já girados
    this.credenciais = new Map();
    this.drivers = new Map();
    this.indexar();
  }

  salvar() {
    const dados = {
      fila: this.fila.slice(-2000),
      numeros: this.numeros,
      proximoNumero: this.proximoNumero,
      alunos: this.alunos,
      liberacoesUsadas: this.liberacoesUsadas.slice(-200),
      atualizadaEm: this.atualizadaEm,
    };
    fs.writeFileSync(ARQ_ESTADO, JSON.stringify(dados, null, 2));
  }

  numeroDe(alunoId) {
    if (!this.numeros[alunoId]) {
      this.numeros[alunoId] = this.proximoNumero++;
    }
    return this.numeros[alunoId];
  }

  /** Mapa credencial → aluno, para responder a uma passagem na hora. */
  indexar() {
    this.credenciais = new Map();
    for (const a of this.alunos) {
      for (const c of a.credenciais ?? []) {
        this.credenciais.set(`${c.tipo}:${String(c.valor).trim()}`, a);
      }
      this.numeroDe(a.aluno_id);
    }
  }

  /** Decide a passagem com a lista que está no computador — funciona sem internet. */
  decidir(valor, tipo = 'cartao') {
    const chave = `${tipo}:${String(valor ?? '').trim()}`;
    const aluno = this.credenciais.get(chave)
      ?? (tipo === 'cartao' ? this.credenciais.get(`qrcode:${String(valor ?? '').trim()}`) : undefined);
    if (!aluno) return { liberado: false, motivo: 'credencial_invalida', mensagem: 'Credencial não reconhecida.', aluno: null };
    return { liberado: !!aluno.liberado, motivo: aluno.motivo, mensagem: aluno.mensagem, aluno };
  }

  registrar(passagem) {
    this.fila.push(passagem);
    this.salvar();
  }

  async sincronizar() {
    const envio = this.fila.slice(0, 500);
    let resposta;
    try {
      const r = await fetch(`${this.config.url}/functions/v1/ponte-sincronizar`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${this.config.token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ versao: VERSAO, passagens: envio, liberacoes_usadas: this.liberacoesUsadas }),
      });
      resposta = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(resposta.erro || `servidor respondeu ${r.status}`);
    } catch (e) {
      if (this.online !== false) log('sem conexão com o Gymbra:', e.message, '— a catraca continua funcionando pela última lista');
      this.online = false;
      return null;
    }
    if (this.online !== true) log('conectado ao Gymbra:', resposta.academia?.nome ?? '');
    this.online = true;
    this.fila = this.fila.slice(envio.length);
    this.liberacoesUsadas = [];
    this.alunos = resposta.alunos ?? [];
    this.atualizadaEm = resposta.agora;
    this.indexar();
    this.salvar();
    if (envio.length) log(`${envio.length} passagem(ns) enviada(s); ${resposta.recebidas} gravada(s)`);
    log(`lista atualizada: ${this.alunos.length} aluno(s), ${this.alunos.filter((a) => a.liberado).length} liberado(s)`);
    await this.atualizarCatracas(resposta.dispositivos ?? []);
    await this.atenderCheckinsDoApp(resposta.liberacoes ?? []);
    return resposta;
  }

  /**
   * Quem apertou "entrar" no aplicativo: a catraca gira sozinha, como no Wellhub.
   * Cada liberação vale por poucos minutos e só gira uma vez.
   */
  async atenderCheckinsDoApp(liberacoes) {
    if (!liberacoes.length) return;
    const entradas = (this.config.dispositivos ?? []).filter((d) => (d.sentido ?? 'entrada') !== 'saida');
    if (!entradas.length) {
      log('check-in pelo aplicativo recebido, mas nenhuma catraca de entrada está configurada');
      return;
    }
    for (const l of liberacoes) {
      if (this.liberacoesUsadas.includes(l.id)) continue;
      if (l.vale_ate && new Date(l.vale_ate) < new Date()) continue;
      let girou = false;
      for (const d of entradas) {
        try {
          const driver = this.driverDe(d);
          if (!driver) continue;
          await driver.liberarGiro('entrada');
          girou = true;
          log(`check-in ${l.origem === 'aluno' ? 'pelo aplicativo' : 'do ' + l.origem}: ${l.aluno} — catraca ${d.nome} liberada`);
          break;
        } catch (e) {
          log(`catraca ${d.nome} não girou para ${l.aluno}:`, e.message);
        }
      }
      if (girou) this.liberacoesUsadas.push(l.id);
    }
    this.salvar();
  }

  /** Empurra a lista para dentro das catracas que trabalham com lista local. */
  async atualizarCatracas(dispositivosDoPainel) {
    for (const d of this.config.dispositivos ?? []) {
      if (d.modo === 'online' && !DECIDE_NA_PONTE.has(d.fabricante)) continue;
      const noPainel = dispositivosDoPainel.find((x) => x.id === d.id);
      if (noPainel && noPainel.ativo === false) continue;
      try {
        const driver = this.driverDe(d);
        if (!driver) continue;
        const pessoas = this.alunos.map((a) => ({
          numero: this.numeroDe(a.aluno_id),
          nome: a.nome,
          liberado: a.liberado,
          // a mensagem já vem pronta do servidor, em português, para o visor
          mensagem: a.mensagem,
          cartoes: (a.credenciais ?? []).filter((c) => c.tipo === 'cartao').map((c) => c.valor),
        }));
        const r = await driver.enviarLista(pessoas);
        log(`catraca ${d.nome}: ${r.liberados} liberado(s) de ${r.usuarios}`);
      } catch (e) {
        log(`catraca ${d.nome}: ${e.message}`);
      }
    }
    this.salvar();
  }

  driverDe(d) {
    if (!d.endereco) return null;
    if (!this.drivers.has(d.id)) {
      const Driver = DRIVERS[d.fabricante];
      if (!Driver) {
        log(`catraca ${d.nome}: o driver de ${d.fabricante} ainda não está pronto; use o modo online`);
        return null;
      }
      this.drivers.set(d.id, new Driver(d, log));
    }
    return this.drivers.get(d.id);
  }

  /** Lê as passagens que ficaram guardadas dentro das catracas. */
  async lerCatracas() {
    for (const d of this.config.dispositivos ?? []) {
      if (d.modo === 'online' && !DECIDE_NA_PONTE.has(d.fabricante)) continue;
      const driver = this.driverDe(d);
      if (!driver) continue;
      try {
        for (const p of await driver.lerPassagens()) {
          const alunoId = Object.keys(this.numeros).find((k) => this.numeros[k] === p.numero);
          this.registrar({
            chave: p.idExterno,
            aluno: alunoId ?? null,
            valor: p.cartao ?? undefined,
            tipo: 'cartao',
            dispositivo: d.id,
            sentido: p.sentido,
            momento: p.momento,
          });
        }
      } catch (e) {
        log(`catraca ${d.nome}: ${e.message}`);
      }
    }
  }

  /** Servidor local: é aqui que a catraca em modo online pergunta se pode liberar. */
  servidor() {
    const s = http.createServer((req, res) => {
      const responder = (codigo, corpo) => {
        res.writeHead(codigo, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify(corpo));
      };
      let corpo = '';
      req.on('data', (p) => (corpo += p));
      req.on('end', () => {
        const url = new URL(req.url, 'http://local');
        let dados = {};
        try {
          dados = corpo ? JSON.parse(corpo) : Object.fromEntries(url.searchParams);
        } catch {
          dados = Object.fromEntries(url.searchParams);
        }

        if (url.pathname === '/saude') {
          return responder(200, {
            versao: VERSAO,
            online: this.online,
            alunos: this.alunos.length,
            liberados: this.alunos.filter((a) => a.liberado).length,
            fila: this.fila.length,
            lista_de: this.atualizadaEm,
          });
        }

        // Passagem: formato próprio (/acesso) e o da Control iD em modo online
        if (['/acesso', '/new_user_identified.php', '/new_cards.php'].includes(url.pathname)) {
          const valor = String(dados.valor ?? dados.card_value ?? dados.identifier_id ?? dados.pin ?? '').trim();
          const tipo = dados.tipo ?? (dados.card_value || dados.identifier_id ? 'cartao' : 'qrcode');
          const dispositivo = dados.dispositivo ?? dados.device_id ?? (this.config.dispositivos ?? [])[0]?.id ?? null;
          const sentido = dados.sentido === 'saida' ? 'saida' : 'entrada';
          const r = this.decidir(valor, tipo);
          this.registrar({
            chave: `${dispositivo ?? 'local'}:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`,
            aluno: r.aluno?.aluno_id ?? null,
            valor,
            tipo,
            dispositivo,
            sentido,
            momento: agora(),
          });
          log(`${r.liberado ? 'LIBERADO' : 'BARRADO '} ${r.aluno?.nome ?? valor} — ${r.mensagem}`);
          // formato que a Control iD espera no modo online
          if (url.pathname !== '/acesso') {
            return responder(200, { result: { event: 7, user_name: r.aluno?.nome ?? '', message: r.mensagem, actions: r.liberado ? [{ action: 'catra', parameters: `allow=${sentido === 'saida' ? 'anticlockwise' : 'clockwise'}` }] : [] } });
          }
          return responder(200, { liberado: r.liberado, motivo: r.motivo, mensagem: r.mensagem, aluno: r.aluno?.nome ?? null });
        }

        if (url.pathname === '/device_is_alive.php') return responder(200, {});
        responder(404, { erro: 'não encontrado' });
      });
    });
    s.listen(this.config.porta ?? 8787, () => log(`ponte ouvindo na porta ${this.config.porta ?? 8787}`));
    return s;
  }

  async iniciar() {
    this.servidor();
    const ciclo = async () => {
      await this.lerCatracas();
      await this.sincronizar();
    };
    await ciclo();
    this.timer = setInterval(() => void ciclo(), Math.max(10, this.config.intervaloSegundos ?? 30) * 1000);
  }

  parar() {
    clearInterval(this.timer);
  }
}

if (require.main === module) {
  const config = lerJson(ARQ_CONFIG, null);
  if (!config || !config.token || !config.url) {
    console.error(`Configuração não encontrada. Copie config.exemplo.json para ${ARQ_CONFIG} e preencha o endereço e o token.`);
    process.exit(1);
  }
  log(`Ponte de Acesso do Gymbra ${VERSAO}`);
  const ponte = new Ponte(config);
  void ponte.iniciar();
  process.on('SIGINT', () => {
    ponte.parar();
    ponte.salvar();
    log('ponte encerrada');
    process.exit(0);
  });
}

module.exports = { Ponte, VERSAO };
