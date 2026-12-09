import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, Handshake, XCircle } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { chamarFuncao } from '../../lib/funcoes';
import { useSessao } from '../../contexts/Sessao';
import { horaCurta, mensagemErro, reais } from '../../lib/util';
import { Aviso, Botao, Campo, Cartao, Selecao } from '../../components/ui';

interface Parceiro {
  id: string;
  tipo: string;
  nome: string;
  automatico: boolean;
  tem_chave: boolean;
  ativo: boolean;
}

interface Checkin {
  id: string;
  parceiro: string;
  tipo: string;
  codigo: string;
  visitante: string | null;
  aula: string | null;
  momento: string;
  validado: boolean;
  repasse: number;
}

interface Retorno {
  ok?: boolean;
  erro?: string;
  parceiro?: string;
  visitante?: string | null;
  catraca?: boolean;
  modo?: string;
}

export function CheckinParceiro() {
  const { atual, podeGravar } = useSessao();
  const academiaId = atual!.academia.id;
  const [parceiros, setParceiros] = useState<Parceiro[]>([]);
  const [parceiro, setParceiro] = useState('');
  const [codigo, setCodigo] = useState('');
  const [visitante, setVisitante] = useState('');
  const [hoje, setHoje] = useState<Checkin[]>([]);
  const [msg, setMsg] = useState<{ tipo: 'erro' | 'sucesso' | 'alerta'; texto: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);

  const carregar = useCallback(async () => {
    const [{ data: p }, { data: h }] = await Promise.all([
      supabase.rpc('parceiros_da_academia', { p_academia: academiaId }),
      supabase.rpc('checkins_de_hoje', { p_academia: academiaId }),
    ]);
    const ativos = ((p as Parceiro[]) ?? []).filter((x) => x.ativo);
    setParceiros(ativos);
    setParceiro((atualId) => atualId || ativos[0]?.id || '');
    setHoje((h as Checkin[]) ?? []);
  }, [academiaId]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function validar(e: FormEvent) {
    e.preventDefault();
    setMsg(null);
    if (!parceiro) return setMsg({ tipo: 'erro', texto: 'Cadastre um parceiro antes.' });
    if (codigo.trim().length < 3) {
      return setMsg({ tipo: 'erro', texto: 'Digite o código que aparece no aplicativo da pessoa.' });
    }
    setOcupado(true);
    try {
      const { dados, erro } = await chamarFuncao<Retorno>('parceiro-validar', {
        parceiro_id: parceiro,
        codigo: codigo.trim(),
        visitante: visitante.trim() || null,
      });
      if (erro) {
        setMsg({ tipo: 'erro', texto: erro });
        void carregar();
        return;
      }
      const r = dados ?? {};
      if (r.ok) {
        setMsg({
          tipo: 'sucesso',
          texto: `${r.visitante || 'Visitante'} liberado no ${r.parceiro}${
            r.catraca ? ' — a catraca já girou.' : ' — libere a entrada na mão, nenhuma catraca respondeu.'
          }`,
        });
        setCodigo('');
        setVisitante('');
        document.getElementById('cp-codigo')?.focus();
      } else {
        setMsg({ tipo: 'erro', texto: r.erro ?? 'Não foi possível validar.' });
      }
      void carregar();
    } catch (erro) {
      setMsg({ tipo: 'erro', texto: mensagemErro(erro) });
    } finally {
      setOcupado(false);
    }
  }

  async function recusar() {
    setMsg(null);
    if (!parceiro || codigo.trim().length < 3) {
      return setMsg({ tipo: 'erro', texto: 'Digite o código para registrar a recusa.' });
    }
    const { error } = await supabase.rpc('recusar_checkin_parceiro', {
      p_parceiro: parceiro,
      p_codigo: codigo.trim(),
      p_motivo: 'Recusado na recepção',
    });
    if (error) return setMsg({ tipo: 'erro', texto: mensagemErro(error) });
    setMsg({ tipo: 'alerta', texto: 'Recusa registrada. Fica no histórico para conferir com o parceiro.' });
    setCodigo('');
    void carregar();
  }

  const escolhido = parceiros.find((p) => p.id === parceiro);
  const validados = hoje.filter((c) => c.validado);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-2">
        <Handshake className="h-6 w-6 text-brand" aria-hidden="true" />
        <h2 className="text-xl font-bold">Check-in de parceiro</h2>
      </div>

      {parceiros.length === 0 ? (
        <Aviso tipo="alerta">
          Nenhum parceiro ligado. O dono ou o coordenador cadastra o Wellhub e o TotalPass em Acesso ·
          Parceiros.
        </Aviso>
      ) : (
        <Cartao>
          <form onSubmit={(e) => void validar(e)} className="flex flex-col gap-3">
            <div className="grid gap-3 sm:grid-cols-3">
              <Selecao id="cp-parceiro" rotulo="Parceiro" value={parceiro} onChange={(e) => setParceiro(e.target.value)}>
                {parceiros.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nome}
                  </option>
                ))}
              </Selecao>
              <Campo
                id="cp-codigo"
                rotulo="Código do aplicativo"
                value={codigo}
                onChange={(e) => setCodigo(e.target.value.toUpperCase())}
                autoComplete="off"
                dica="A pessoa mostra na tela do celular"
              />
              <Campo
                id="cp-visitante"
                rotulo="Nome (opcional)"
                value={visitante}
                onChange={(e) => setVisitante(e.target.value)}
                dica="Ajuda a identificar depois"
              />
            </div>

            <p className="text-sm text-grafite-600">
              {escolhido?.automatico && escolhido?.tem_chave
                ? `O Gymbra vai confirmar o check-in com o ${escolhido.nome} antes de liberar.`
                : 'Validação digitada: confira na tela do celular da pessoa se o check-in está feito hoje.'}
            </p>

            <div className="flex flex-wrap gap-2">
              <Botao type="submit" carregando={ocupado} disabled={!podeGravar}>
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> Liberar entrada
              </Botao>
              <Botao type="button" variante="fantasma" onClick={() => void recusar()} disabled={!podeGravar}>
                <XCircle className="h-4 w-4" aria-hidden="true" /> Registrar recusa
              </Botao>
            </div>
          </form>
        </Cartao>
      )}

      {msg && <Aviso tipo={msg.tipo}>{msg.texto}</Aviso>}

      <Cartao
        titulo="Hoje"
        acao={
          <span className="text-sm text-grafite-600">
            {validados.length} liberado{validados.length === 1 ? '' : 's'} ·{' '}
            {reais(validados.reduce((s, c) => s + Number(c.repasse), 0))} a receber
          </span>
        }
      >
        {hoje.length === 0 ? (
          <p className="text-sm text-grafite-600">Nenhum check-in de parceiro hoje.</p>
        ) : (
          <ul className="divide-y divide-grafite-200">
            {hoje.map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-2 py-2">
                <span className="flex items-center gap-2 text-sm">
                  {c.validado ? (
                    <CheckCircle2 className="h-4 w-4 text-green-700" aria-hidden="true" />
                  ) : (
                    <XCircle className="h-4 w-4 text-red-700" aria-hidden="true" />
                  )}
                  <span>
                    {c.visitante || 'Visitante'}
                    <span className="block text-xs text-grafite-400">
                      {c.parceiro} · código {c.codigo}
                      {c.aula && ` · ${c.aula}`}
                    </span>
                  </span>
                </span>
                <span className="text-xs text-grafite-400">{horaCurta(c.momento)}</span>
              </li>
            ))}
          </ul>
        )}
      </Cartao>
    </div>
  );
}
