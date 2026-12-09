'use strict';
// Driver das catracas Control iD (iDBlock, iDBlock Next, iDAccess, iDFace).
// Fala com o equipamento pela rede local da academia, pela API REST dele.

const http = require('node:http');

function pedir(endereco, caminho, corpo, tempoLimite = 8000) {
  return new Promise((resolve, reject) => {
    const dados = Buffer.from(JSON.stringify(corpo ?? {}));
    const [host, porta] = String(endereco).split(':');
    const req = http.request(
      { host, port: porta ? Number(porta) : 80, path: caminho, method: 'POST', timeout: tempoLimite,
        headers: { 'Content-Type': 'application/json', 'Content-Length': dados.length } },
      (res) => {
        let texto = '';
        res.on('data', (p) => (texto += p));
        res.on('end', () => {
          if (res.statusCode >= 400) return reject(new Error(`catraca respondeu ${res.statusCode}: ${texto.slice(0, 200)}`));
          try {
            resolve(texto ? JSON.parse(texto) : {});
          } catch {
            reject(new Error('resposta da catraca não é JSON'));
          }
        });
      },
    );
    req.on('timeout', () => req.destroy(new Error('catraca não respondeu a tempo')));
    req.on('error', reject);
    req.end(dados);
  });
}

class ControlId {
  constructor(dispositivo, registrar) {
    this.d = dispositivo;
    this.log = registrar;
    this.sessao = null;
    this.ultimoLog = 0;
  }

  async entrar() {
    const r = await pedir(this.d.endereco, '/login.fcgi', { login: this.d.usuario || 'admin', password: this.d.senha || 'admin' });
    if (!r.session) throw new Error('a catraca não aceitou o usuário e a senha');
    this.sessao = r.session;
    return this.sessao;
  }

  async chamar(caminho, corpo) {
    if (!this.sessao) await this.entrar();
    try {
      return await pedir(this.d.endereco, `${caminho}?session=${this.sessao}`, corpo);
    } catch (e) {
      // sessão expirada: entra de novo e tenta uma vez
      if (/40[13]/.test(e.message)) {
        this.sessao = null;
        await this.entrar();
        return pedir(this.d.endereco, `${caminho}?session=${this.sessao}`, corpo);
      }
      throw e;
    }
  }

  /** Manda para dentro da catraca quem pode entrar, para ela decidir sozinha se a internet cair. */
  async enviarLista(pessoas) {
    const usuarios = pessoas.map((p) => ({ id: p.numero, name: p.nome.slice(0, 60), registration: String(p.numero) }));
    const cartoes = pessoas.flatMap((p) => p.cartoes.map((c) => ({ user_id: p.numero, value: Number(c) })).filter((c) => Number.isFinite(c.value)));
    const liberados = pessoas.filter((p) => p.liberado).map((p) => ({ user_id: p.numero, access_rule_id: 1 }));

    await this.chamar('/destroy_objects.fcgi', { object: 'user_access_rules' });
    await this.chamar('/destroy_objects.fcgi', { object: 'cards' });
    await this.chamar('/destroy_objects.fcgi', { object: 'users' });
    if (usuarios.length) await this.chamar('/create_objects.fcgi', { object: 'users', values: usuarios });
    if (cartoes.length) await this.chamar('/create_objects.fcgi', { object: 'cards', values: cartoes });
    if (liberados.length) await this.chamar('/create_objects.fcgi', { object: 'user_access_rules', values: liberados });
    return { usuarios: usuarios.length, cartoes: cartoes.length, liberados: liberados.length };
  }

  /** Passagens que a catraca registrou desde a última leitura. */
  async lerPassagens() {
    const r = await this.chamar('/load_objects.fcgi', {
      object: 'access_logs',
      where: { access_logs: { id: { '>': this.ultimoLog } } },
      limit: 200,
      order: ['id'],
    });
    const logs = r.access_logs ?? [];
    for (const l of logs) this.ultimoLog = Math.max(this.ultimoLog, Number(l.id) || 0);
    return logs.map((l) => ({
      idExterno: `${this.d.id}:${l.id}`,
      numero: Number(l.user_id) || null,
      cartao: l.identifier_id != null ? String(l.identifier_id) : null,
      momento: new Date((Number(l.time) || Math.floor(Date.now() / 1000)) * 1000).toISOString(),
      sentido: Number(l.event) === 8 ? 'saida' : this.d.sentido || 'entrada',
    }));
  }

  /** Gira a catraca (usado quando quem decide é a ponte, no modo online). */
  async liberarGiro(sentido = 'entrada') {
    return this.chamar('/execute_actions.fcgi', {
      actions: [{ action: 'catra', parameters: `allow=${sentido === 'saida' ? 'anticlockwise' : 'clockwise'}` }],
    });
  }
}

module.exports = { ControlId, pedir };
