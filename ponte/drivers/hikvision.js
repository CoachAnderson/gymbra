'use strict';
// Driver dos equipamentos Hikvision de controle de acesso (catracas, leitoras
// faciais e controladores de porta), pela ISAPI — a API HTTP do próprio
// equipamento, na rede local da academia.
//
// A ISAPI pede autenticação HTTP Digest, que é feita aqui sem biblioteca.

const http = require('node:http');
const crypto = require('node:crypto');

function md5(v) {
  return crypto.createHash('md5').update(v).digest('hex');
}

/** Monta o cabeçalho de resposta do desafio Digest que o equipamento envia. */
function respostaDigest(desafio, usuario, senha, metodo, caminho, contador) {
  const campos = {};
  for (const par of desafio.replace(/^Digest\s+/i, '').matchAll(/(\w+)=(?:"([^"]*)"|([^,]*))/g)) {
    campos[par[1]] = par[2] !== undefined ? par[2] : (par[3] ?? '').trim();
  }
  const qop = (campos.qop ?? '').split(',')[0].trim();
  const nc = String(contador).padStart(8, '0');
  const cnonce = crypto.randomBytes(8).toString('hex');
  const ha1 = campos.algorithm === 'MD5-sess'
    ? md5(`${md5(`${usuario}:${campos.realm}:${senha}`)}:${campos.nonce}:${cnonce}`)
    : md5(`${usuario}:${campos.realm}:${senha}`);
  const ha2 = md5(`${metodo}:${caminho}`);
  const resposta = qop
    ? md5(`${ha1}:${campos.nonce}:${nc}:${cnonce}:${qop}:${ha2}`)
    : md5(`${ha1}:${campos.nonce}:${ha2}`);

  const partes = [
    `username="${usuario}"`,
    `realm="${campos.realm}"`,
    `nonce="${campos.nonce}"`,
    `uri="${caminho}"`,
    `response="${resposta}"`,
  ];
  if (campos.opaque) partes.push(`opaque="${campos.opaque}"`);
  if (campos.algorithm) partes.push(`algorithm=${campos.algorithm}`);
  if (qop) partes.push(`qop=${qop}`, `nc=${nc}`, `cnonce="${cnonce}"`);
  return `Digest ${partes.join(', ')}`;
}

function uma(endereco, metodo, caminho, corpo, cabecalhos, tempoLimite) {
  return new Promise((resolve, reject) => {
    const dados = corpo == null ? null : Buffer.from(typeof corpo === 'string' ? corpo : JSON.stringify(corpo));
    const [host, porta] = String(endereco).split(':');
    const req = http.request(
      {
        host,
        port: porta ? Number(porta) : 80,
        path: caminho,
        method: metodo,
        timeout: tempoLimite,
        headers: {
          Accept: 'application/json',
          ...(dados ? { 'Content-Type': 'application/json', 'Content-Length': dados.length } : {}),
          ...cabecalhos,
        },
      },
      (res) => {
        let texto = '';
        res.on('data', (p) => (texto += p));
        res.on('end', () => resolve({ codigo: res.statusCode, cabecalhos: res.headers, texto }));
      },
    );
    req.on('timeout', () => req.destroy(new Error('o equipamento não respondeu a tempo')));
    req.on('error', reject);
    if (dados) req.write(dados);
    req.end();
  });
}

class Hikvision {
  constructor(dispositivo, registrar) {
    this.d = dispositivo;
    this.log = registrar;
    this.contador = 0;
    this.ultimoEvento = null;  // hora do evento mais recente já lido
    this.ultimoSerial = 0;     // nº de série do último evento já lido
    this.enviados = new Set();
  }

  async chamar(metodo, caminho, corpo) {
    const tempo = 10000;
    const usuario = this.d.usuario || 'admin';
    const senha = this.d.senha || '';

    let r = await uma(this.d.endereco, metodo, caminho, corpo, {}, tempo);
    if (r.codigo === 401 && r.cabecalhos['www-authenticate']) {
      this.contador += 1;
      const auth = respostaDigest(r.cabecalhos['www-authenticate'], usuario, senha, metodo, caminho, this.contador);
      r = await uma(this.d.endereco, metodo, caminho, corpo, { Authorization: auth }, tempo);
    }
    if (r.codigo === 401) throw new Error('o equipamento não aceitou o usuário e a senha');
    if (r.codigo >= 400) throw new Error(`equipamento respondeu ${r.codigo}: ${r.texto.slice(0, 200)}`);

    let json = {};
    try {
      json = r.texto ? JSON.parse(r.texto) : {};
    } catch {
      json = { texto: r.texto };
    }
    // a ISAPI devolve erro dentro de uma resposta 200
    const st = json.statusCode ?? json.ResponseStatus?.statusCode;
    if (st != null && Number(st) !== 1) {
      const msg = json.statusString ?? json.ResponseStatus?.statusString ?? json.subStatusCode ?? 'recusado';
      throw new Error(`equipamento recusou: ${msg}`);
    }
    return json;
  }

  /**
   * Manda para dentro do equipamento quem pode entrar, para ele decidir
   * sozinho quando a internet cai.
   */
  async enviarLista(pessoas) {
    let gravados = 0;
    let cartoes = 0;
    const agora = new Date();
    const fim = new Date(agora.getFullYear() + 1, agora.getMonth(), agora.getDate());

    // quem saiu da lista (ou foi bloqueado) é apagado do equipamento
    const devem = new Set(pessoas.filter((p) => p.liberado).map((p) => String(p.numero)));
    for (const numero of this.enviados) {
      if (!devem.has(numero)) {
        try {
          await this.chamar('PUT', '/ISAPI/AccessControl/UserInfo/Delete?format=json', {
            UserInfoDelCond: { EmployeeNoList: [{ employeeNo: numero }] },
          });
        } catch (e) {
          this.log(`não consegui tirar ${numero} do equipamento: ${e.message}`);
        }
        this.enviados.delete(numero);
      }
    }

    for (const p of pessoas) {
      if (!p.liberado) continue;
      const numero = String(p.numero);
      const pessoa = {
        UserInfo: {
          employeeNo: numero,
          name: String(p.nome).slice(0, 32),
          userType: 'normal',
          Valid: {
            enable: true,
            beginTime: agora.toISOString().slice(0, 19),
            endTime: fim.toISOString().slice(0, 19),
            timeType: 'local',
          },
          doorRight: '1',
          RightPlan: [{ doorNo: 1, planTemplateNo: '1' }],
        },
      };
      try {
        if (this.enviados.has(numero)) {
          await this.chamar('PUT', '/ISAPI/AccessControl/UserInfo/Modify?format=json', pessoa);
        } else {
          await this.chamar('POST', '/ISAPI/AccessControl/UserInfo/Record?format=json', pessoa);
          this.enviados.add(numero);
        }
        gravados += 1;
      } catch (e) {
        // já existe: troca o cadastro em vez de desistir
        if (/exist/i.test(e.message)) {
          await this.chamar('PUT', '/ISAPI/AccessControl/UserInfo/Modify?format=json', pessoa);
          this.enviados.add(numero);
          gravados += 1;
        } else {
          this.log(`não consegui gravar ${p.nome} no equipamento: ${e.message}`);
          continue;
        }
      }

      for (const c of p.cartoes ?? []) {
        try {
          await this.chamar('POST', '/ISAPI/AccessControl/CardInfo/Record?format=json', {
            CardInfo: { employeeNo: numero, cardNo: String(c), cardType: 'normalCard' },
          });
          cartoes += 1;
        } catch (e) {
          if (!/exist/i.test(e.message)) this.log(`cartão ${c} de ${p.nome}: ${e.message}`);
        }
      }
    }
    return { usuarios: gravados, cartoes, liberados: gravados };
  }

  /** Manda a foto do aluno, para a leitora facial reconhecer. */
  async enviarFoto(numero, fotoBase64) {
    return this.chamar('POST', '/ISAPI/Intelligent/FDLib/FDSetUp?format=json', {
      FaceInfo: { employeeNo: String(numero) },
      faceLibType: 'blackFD',
      FDID: '1',
      FPID: String(numero),
      faceData: fotoBase64,
    });
  }

  /** Passagens que o equipamento registrou desde a última leitura. */
  async lerPassagens() {
    const busca = crypto.randomUUID();
    // A busca é por hora, mas a hora tem precisão de segundo: duas pessoas que
    // passam no mesmo segundo cairiam na mesma janela e a seguinte traria as
    // duas de novo. Por isso a janela recua um segundo e quem decide o que já
    // foi lido é o número de série do evento, que só cresce.
    const desde = this.ultimoEvento
      ? new Date(new Date(this.ultimoEvento).getTime() - 1000).toISOString().slice(0, 19) + 'Z'
      : new Date(Date.now() - 24 * 3600 * 1000).toISOString().slice(0, 19) + 'Z';
    const achadas = [];
    let posicao = 0;
    let maiorSerial = this.ultimoSerial;
    let maiorMomento = this.ultimoEvento;

    for (let volta = 0; volta < 40; volta += 1) {
      const r = await this.chamar('POST', '/ISAPI/AccessControl/AcsEvent?format=json', {
        AcsEventCond: {
          searchID: busca,
          searchResultPosition: posicao,
          maxResults: 30,
          major: 5, // eventos de acesso
          minor: 0,
          startTime: desde,
        },
      });
      const lista = r.AcsEvent?.InfoList ?? [];
      for (const e of lista) {
        if (!e.employeeNoString && !e.cardNo) continue;
        const serial = Number(e.serialNo) || 0;
        if (serial > 0 && serial <= this.ultimoSerial) continue;  // já foi lido
        const momento = e.time ? new Date(e.time).toISOString() : new Date().toISOString();
        achadas.push({
          idExterno: `${this.d.id}:${e.serialNo ?? `${e.time}-${e.employeeNoString ?? e.cardNo}`}`,
          numero: Number(e.employeeNoString) || null,
          cartao: e.cardNo ? String(e.cardNo) : null,
          momento,
          // o equipamento diz o sentido quando tem leitora dos dois lados
          sentido: Number(e.attendanceStatus) === 2 || e.doorNo === 2 ? 'saida' : this.d.sentido || 'entrada',
        });
        if (serial > maiorSerial) maiorSerial = serial;
        if (!maiorMomento || momento > maiorMomento) maiorMomento = momento;
      }
      posicao += lista.length;
      const total = Number(r.AcsEvent?.totalMatches ?? 0);
      if (lista.length === 0 || posicao >= total) break;
    }
    this.ultimoSerial = maiorSerial;
    this.ultimoEvento = maiorMomento;
    return achadas;
  }

  /** Abre a porta ou gira a catraca (quando quem decide é a ponte, no modo online). */
  async liberarGiro(sentido = 'entrada') {
    const porta = sentido === 'saida' && this.d.porta_saida ? this.d.porta_saida : this.d.porta || 1;
    return this.chamar(
      'PUT',
      `/ISAPI/AccessControl/RemoteControl/door/${porta}`,
      '<RemoteControlDoor><cmd>open</cmd></RemoteControlDoor>',
    );
  }
}

module.exports = { Hikvision, respostaDigest };
