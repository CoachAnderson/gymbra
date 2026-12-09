'use strict';
// Simulador de catraca Control iD, para testar a Ponte de Acesso sem equipamento.
// Sobe um servidor que responde como o equipamento responde, guarda a lista que a
// ponte envia e permite "passar" alguém pela catraca.

const http = require('node:http');

function criarSimulador(porta = 8080) {
  const estado = { sessao: 'sessao-teste', users: [], cards: [], user_access_rules: [], access_logs: [], proximoLog: 1 };

  const servidor = http.createServer((req, res) => {
    let corpo = '';
    req.on('data', (p) => (corpo += p));
    req.on('end', () => {
      const url = new URL(req.url, 'http://local');
      const caminho = url.pathname.replace('.fcgi', '');
      let dados = {};
      try {
        dados = corpo ? JSON.parse(corpo) : {};
      } catch {
        dados = {};
      }
      const responder = (o, codigo = 200) => {
        res.writeHead(codigo, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(o));
      };

      if (caminho === '/login') {
        if (dados.login !== 'admin' || dados.password !== 'admin') return responder({ error: 'senha' }, 401);
        return responder({ session: estado.sessao });
      }
      if (url.searchParams.get('session') !== estado.sessao) return responder({ error: 'sessão inválida' }, 401);

      if (caminho === '/create_objects') {
        estado[dados.object] = (estado[dados.object] ?? []).concat(dados.values ?? []);
        return responder({ ids: (dados.values ?? []).map((_, i) => i + 1) });
      }
      if (caminho === '/destroy_objects') {
        estado[dados.object] = [];
        return responder({ changes: 1 });
      }
      if (caminho === '/load_objects') {
        let lista = estado[dados.object] ?? [];
        const maior = dados.where?.access_logs?.id?.['>'];
        if (maior != null) lista = lista.filter((l) => Number(l.id) > Number(maior));
        return responder({ [dados.object]: lista.slice(0, dados.limit ?? 100) });
      }
      if (caminho === '/execute_actions') {
        estado.ultimaAcao = dados.actions?.[0] ?? null;
        if (estado.ultimaAcao?.action === 'catra') estado.giros = (estado.giros ?? 0) + 1;
        return responder({});
      }
      responder({ error: 'rota desconhecida' }, 404);
    });
  });

  return {
    estado,
    ouvir: () => new Promise((r) => servidor.listen(porta, () => r(servidor))),
    fechar: () => new Promise((r) => servidor.close(r)),
    /** Alguém passou o cartão na catraca: vira um registro que a ponte vai buscar. */
    passar(cartao, sentido = 'entrada') {
      const user = estado.cards.find((c) => String(c.value) === String(cartao));
      estado.access_logs.push({
        id: estado.proximoLog++,
        time: Math.floor(Date.now() / 1000),
        event: sentido === 'saida' ? 8 : 7,
        user_id: user ? user.user_id : 0,
        identifier_id: String(cartao),
      });
      const liberado = !!estado.user_access_rules.find((r) => user && r.user_id === user.user_id);
      return { reconhecido: !!user, liberado };
    },
  };
}

if (require.main === module) {
  const s = criarSimulador(Number(process.argv[2]) || 8080);
  void s.ouvir().then(() => console.log('Simulador de catraca Control iD na porta', Number(process.argv[2]) || 8080));
}

module.exports = { criarSimulador };
