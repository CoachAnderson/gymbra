import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { QrCode as QrIcone, ScanLine } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useSessao } from '../../contexts/Sessao';
import { NOMES_MOTIVO_ACESSO, type Acesso, type MotivoAcesso } from '../../lib/tipos';
import { hojeISO, mensagemErro } from '../../lib/util';
import { Aviso, Botao, Cartao } from '../../components/ui';

function hora(iso: string) {
  return new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

interface Resultado {
  liberado: boolean;
  motivo: MotivoAcesso;
  mensagem: string;
  aluno_id: string | null;
  aluno_nome: string | null;
}

export function Hoje() {
  const { atual, podeGravar } = useSessao();
  const academiaId = atual!.academia.id;
  const atende = ['dono', 'coordenador', 'recepcao'].includes(atual!.papel) && podeGravar;
  const [acessos, setAcessos] = useState<Acesso[] | null>(null);
  const [leitura, setLeitura] = useState('');
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [justificativa, setJustificativa] = useState('');
  const campo = useRef<HTMLInputElement>(null);

  const carregar = useCallback(async () => {
    const { data } = await supabase
      .from('v_acessos')
      .select('*')
      .eq('academia_id', academiaId)
      .gte('momento', `${hojeISO()}T00:00:00`)
      .order('momento', { ascending: false })
      .limit(200);
    setAcessos((data as Acesso[]) ?? []);
  }, [academiaId]);

  useEffect(() => {
    void carregar();
    const t = setInterval(() => void carregar(), 20000);
    return () => clearInterval(t);
  }, [carregar]);

  async function ler(e: FormEvent) {
    e.preventDefault();
    const valor = leitura.trim();
    if (!valor) return;
    setErro('');
    setOcupado(true);
    const { data, error } = await supabase.rpc('acesso_por_credencial', {
      p_academia: academiaId,
      p_valor: valor,
      p_tipo: /^[0-9]{1,12}$/.test(valor) ? 'cartao' : 'qrcode',
      p_origem: 'recepcao',
    });
    setOcupado(false);
    setLeitura('');
    campo.current?.focus();
    if (error) return setErro(mensagemErro(error));
    const r = ((data as Resultado[]) ?? [])[0];
    setResultado(r ?? null);
    setJustificativa('');
    await carregar();
  }

  async function liberar() {
    if (!resultado?.aluno_id) return;
    setOcupado(true);
    const { error } = await supabase.rpc('liberar_acesso_manual', { p_aluno: resultado.aluno_id, p_justificativa: justificativa });
    setOcupado(false);
    if (error) return setErro(mensagemErro(error));
    setResultado({ ...resultado, liberado: true, motivo: 'liberacao_manual', mensagem: 'Entrada liberada pela recepção.' });
    await carregar();
  }

  const entradas = (acessos ?? []).filter((a) => a.liberado && a.sentido === 'entrada').length;
  const barrados = (acessos ?? []).filter((a) => !a.liberado).length;

  return (
    <div className="grid gap-4 lg:grid-cols-[380px_minmax(0,1fr)]">
      {atende && (
        <div className="flex flex-col gap-4">
          <Cartao titulo="Ler credencial">
            <form onSubmit={ler} className="flex flex-col gap-3">
              <p className="text-sm text-grafite-600">
                Passe o cartão ou aponte o leitor para o QR Code do aluno. Também funciona digitando o número do cartão.
              </p>
              <div className="relative">
                <ScanLine className="pointer-events-none absolute left-3 top-3 h-5 w-5 text-grafite-400" aria-hidden="true" />
                <label htmlFor="leitura" className="sr-only">
                  Código lido
                </label>
                <input
                  id="leitura"
                  ref={campo}
                  autoFocus
                  value={leitura}
                  onChange={(e) => setLeitura(e.target.value)}
                  placeholder="Cartão ou QR Code"
                  className="min-h-12 w-full rounded-xl border border-grafite-200 pl-10 pr-3 text-lg outline-none focus:border-brand"
                />
              </div>
              <Botao type="submit" carregando={ocupado}>
                Conferir
              </Botao>
            </form>

            {resultado && (
              <div className={`mt-4 rounded-xl p-4 ${resultado.liberado ? 'bg-green-50 text-green-900' : 'bg-red-50 text-red-900'}`} role="status">
                <p className="text-lg font-extrabold">{resultado.aluno_nome ?? 'Não identificado'}</p>
                <p className="text-sm font-semibold">{resultado.liberado ? 'PODE ENTRAR' : 'NÃO PODE ENTRAR'}</p>
                <p className="mt-1 text-sm">{resultado.mensagem}</p>
                {resultado.aluno_id && (
                  <Link to={`/app/alunos/${resultado.aluno_id}`} className="mt-2 inline-block text-sm font-semibold underline">
                    Abrir a ficha
                  </Link>
                )}
                {!resultado.liberado && resultado.aluno_id && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void liberar();
                    }}
                    className="mt-3 flex flex-col gap-2 border-t border-red-200 pt-3"
                  >
                    <label htmlFor="just" className="text-sm font-semibold">
                      Liberar assim mesmo (fica registrado)
                    </label>
                    <input
                      id="just"
                      required
                      minLength={3}
                      value={justificativa}
                      onChange={(e) => setJustificativa(e.target.value)}
                      placeholder="Motivo da liberação"
                      className="min-h-11 rounded-xl border border-grafite-200 px-3 outline-none focus:border-brand"
                    />
                    <Botao type="submit" variante="secundario" carregando={ocupado}>
                      Liberar entrada
                    </Botao>
                  </form>
                )}
              </div>
            )}
            {erro && (
              <div className="mt-3">
                <Aviso tipo="erro">{erro}</Aviso>
              </div>
            )}
          </Cartao>
        </div>
      )}

      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-2xl border border-grafite-200 bg-white p-4">
            <p className="text-2xl font-extrabold text-green-800">{entradas}</p>
            <p className="text-sm text-grafite-600">Entradas hoje</p>
          </div>
          <div className="rounded-2xl border border-grafite-200 bg-white p-4">
            <p className={`text-2xl font-extrabold ${barrados > 0 ? 'text-red-700' : 'text-grafite'}`}>{barrados}</p>
            <p className="text-sm text-grafite-600">Barrados hoje</p>
          </div>
        </div>

        <Cartao titulo="Movimento de hoje">
          {acessos === null ? (
            <p className="text-sm text-grafite-600">Carregando…</p>
          ) : acessos.length === 0 ? (
            <p className="text-sm text-grafite-600">
              Ninguém passou hoje ainda. Se as catracas já estão ligadas, confira a{' '}
              <Link to="/app/acesso/catracas" className="font-semibold text-brand-dark underline">
                Ponte de Acesso
              </Link>
              .
            </p>
          ) : (
            <ul className="divide-y divide-grafite-200">
              {acessos.map((a) => (
                <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <div className="min-w-0">
                    <p className="font-semibold">
                      {a.aluno_id ? (
                        <Link to={`/app/alunos/${a.aluno_id}`} className="hover:underline">
                          {a.aluno_nome}
                        </Link>
                      ) : (
                        a.aluno_nome
                      )}
                    </p>
                    <p className="text-sm text-grafite-600">
                      {hora(a.momento)} · {a.sentido === 'saida' ? 'saída' : 'entrada'}
                      {a.dispositivo_nome && ` · ${a.dispositivo_nome}`}
                      {a.origem === 'recepcao' && ' · recepção'}
                      {a.observacao && ` · ${a.observacao}`}
                    </p>
                  </div>
                  <span
                    className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                      a.liberado ? (a.motivo === 'liberacao_manual' ? 'bg-amber-50 text-amber-900' : 'bg-green-50 text-green-800') : 'bg-red-50 text-red-800'
                    }`}
                  >
                    {NOMES_MOTIVO_ACESSO[a.motivo]}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Cartao>

        {!atende && (
          <p className="flex items-center gap-2 text-sm text-grafite-600">
            <QrIcone className="h-4 w-4" aria-hidden="true" /> A leitura de credenciais é feita pela recepção.
          </p>
        )}
      </div>
    </div>
  );
}
