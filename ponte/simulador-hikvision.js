'use strict';
// Simulador de equipamento Hikvision (ISAPI), para testar a Ponte de Acesso sem
// equipamento. Responde como o aparelho responde, exige autenticação Digest de
// verdade e deixa "passar" alguém, para a ponte ler a passagem depois.

const http = require('node:http');
const crypto = require('node:crypto');

function md5(v) {
  return crypto.createHash('md5').update(v).digest('hex');
}

function criarSimulador(porta = 8081, usuario = 'admin', senha = 'Academia123') {
  const estado = { usuarios: new Map(), cartoes: [], eventos: [], serial: 1, fotos: new Map(), aberturas: [] };
  const realm = 'DS-K1T342MFWX';
  const nonce = crypto.randomBytes(16).toString('hex');

  function autorizado(req) {
    const h = req.headers.authorization;
    if (!h || !/^Digest/i.test(h)) return false;
    const c = {};
    for (const par of h.replace(/^Digest\s+/i, '').matchAll(/(\w+)=(?:"([^"]*)"|([^,]*))/g)) {
      c[par[1]] = par[2] !== undefined ? par[2] : (par[3] ?? '').trim();
    }
    if (c.nonce !== nonce || c.username !== usuario) return false;
    const ha1 = md5(`${usuario}:${realm}:${senha}`);
    const ha2 = md5(`${req.method}:${c.uri}`);
    const esperado = c.qop
      ? md5(`${ha1}:${nonce}:${c.nc}:${c.cnonce}:${c.qop}:${ha2}`)
      : md5(`${ha1}:${nonce}:${ha2}`);
    return c.response === esperado;
  }

  const servidor = http.createServer((req, res) => {
    let corpo = '';
    req.on('data', (p) => (corpo += p));
    req.on('end', () => {
      const responder = (o, codigo = 200) => {
        res.writeHead(codigo, { 'Content-Type': 'application/json' });
        res.end(typeof o === 'string' ? o : JSON.stringify(o));
      };
      if (!autorizado(req)) {
        res.writeHead(401, {
          'WWW-Authenticate': `Digest qop="auth", realm="${realm}", nonce="${nonce}", opaque="", algorithm=MD5`,
          'Content-Type': 'application/json',
        });
        return res.end(JSON.stringify({ statusCode: 4, statusString: 'Invalid Operation' }));
      }

      const url = new URL(req.url, 'http://local');
      const caminho = url.pathname;
      let dados = {};
      try {
        dados = corpo && corpo.trim().startsWith('{') ? JSON.parse(corpo) : {};
      } catch {
        dados = {};
      }
      const ok = { statusCode: 1, statusString: 'OK' };

      if (caminho === '/ISAPI/AccessControl/UserInfo/Record') {
        const u = dados.UserInfo ?? {};
        if (estado.usuarios.has(u.employeeNo)) {
          return responder({ statusCode: 6, statusString: 'Invalid Content', subStatusCode: 'employeeNoAlreadyExist' });
        }
        estado.usuarios.set(u.employeeNo, u);
        return responder(ok);
      }
      if (caminho === '/ISAPI/AccessControl/UserInfo/Modify') {
        const u = dados.UserInfo ?? {};
        if (!estado.usuarios.has(u.employeeNo)) {
          return responder({ statusCode: 6, statusString: 'Invalid Content', subStatusCode: 'employeeNoNotExist' });
        }
        estado.usuarios.set(u.employeeNo, u);
        return responder(ok);
      }
      if (caminho === '/ISAPI/AccessControl/UserInfo/Delete') {
        for (const e of dados.UserInfoDelCond?.EmployeeNoList ?? []) estado.usuarios.delete(e.employeeNo);
        return responder(ok);
      }
      if (caminho === '/ISAPI/AccessControl/CardInfo/Record') {
        const c = dados.CardInfo ?? {};
        if (estado.cartoes.some((x) => x.cardNo === c.cardNo)) {
          return responder({ statusCode: 6, statusString: 'Invalid Content', subStatusCode: 'cardNoAlreadyExist' });
        }
        estado.cartoes.push(c);
        return responder(ok);
      }
      if (caminho === '/ISAPI/Intelligent/FDLib/FDSetUp') {
        estado.fotos.set(dados.FPID, (dados.faceData ?? '').length);
        return responder(ok);
      }
      if (caminho === '/ISAPI/AccessControl/AcsEvent') {
        const c = dados.AcsEventCond ?? {};
        const desde = c.startTime ? new Date(c.startTime).getTime() : 0;
        const todos = estado.eventos.filter((e) => new Date(e.time).getTime() >= desde);
        const inicio = Number(c.searchResultPosition ?? 0);
        const quantos = Number(c.maxResults ?? 30);
        const pagina = todos.slice(inicio, inicio + quantos);
        return responder({
          AcsEvent: {
            searchID: c.searchID,
            responseStatusStrg: inicio + pagina.length >= todos.length ? 'OK' : 'MORE',
            numOfMatches: pagina.length,
            totalMatches: todos.length,
            InfoList: pagina,
          },
        });
      }
      if (/^\/ISAPI\/AccessControl\/RemoteControl\/door\/(\d+)$/.test(caminho)) {
        if (!/<cmd>open<\/cmd>/.test(corpo)) return responder({ statusCode: 6, statusString: 'Invalid Content' });
        estado.aberturas.push({ porta: Number(caminho.split('/').pop()), quando: new Date().toISOString() });
        return responder(ok);
      }
      return responder({ statusCode: 4, statusString: 'Invalid Operation' }, 404);
    });
  });

  return {
    servidor,
    estado,
    ouvir: () => new Promise((r) => servidor.listen(porta, '127.0.0.1', r)),
    fechar: () => new Promise((r) => servidor.close(r)),
    /** Alguém passou na catraca. */
    passar(numero, cartao = null, quando = new Date()) {
      estado.eventos.push({
        major: 5,
        minor: 1,
        time: quando.toISOString().replace('Z', '+00:00'),
        serialNo: estado.serial++,
        employeeNoString: numero == null ? undefined : String(numero),
        cardNo: cartao ? String(cartao) : undefined,
        doorNo: 1,
        name: estado.usuarios.get(String(numero))?.name,
      });
    },
  };
}

module.exports = { criarSimulador };
