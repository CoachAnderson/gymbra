import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, Copy, Plus, Trash2 } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useSessao } from '../../contexts/Sessao';
import { NOMES_FABRICANTE, type Dispositivo, type Fabricante, type Ponte, type Sentido, type Unidade, FABRICANTES_COM_DRIVER } from '../../lib/tipos';
import { dataBR, mensagemErro } from '../../lib/util';
import { Aviso, Botao, Campo, Cartao, Selecao } from '../../components/ui';
import { SoGestaoAcesso } from './AcessoLayout';

function quandoFoi(iso: string | null) {
  if (!iso) return 'nunca';
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (min < 2) return 'agora há pouco';
  if (min < 60) return `há ${min} minutos`;
  if (min < 1440) return `há ${Math.round(min / 60)} horas`;
  return dataBR(iso);
}

function online(iso: string | null) {
  return !!iso && Date.now() - new Date(iso).getTime() < 5 * 60000;
}

function NovaPonte({ aoCriar }: { aoCriar: () => void }) {
  const { atual } = useSessao();
  const [nome, setNome] = useState('Recepção');
  const [token, setToken] = useState('');
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [copiado, setCopiado] = useState(false);

  async function criar(e: FormEvent) {
    e.preventDefault();
    setOcupado(true);
    const { data, error } = await supabase.rpc('criar_ponte', { p_academia: atual!.academia.id, p_nome: nome });
    setOcupado(false);
    if (error) return setErro(mensagemErro(error));
    setToken(((data as { token: string }[]) ?? [])[0]?.token ?? '');
    aoCriar();
  }

  if (token) {
    return (
      <Aviso tipo="sucesso">
        <p className="font-semibold">Ponte criada. Copie o token agora: ele não aparece de novo.</p>
        <code className="mt-2 block break-all rounded-lg bg-white p-2 text-xs">{token}</code>
        <Botao
          variante="secundario"
          className="mt-2"
          onClick={() => {
            void navigator.clipboard.writeText(token);
            setCopiado(true);
          }}
        >
          <Copy className="h-4 w-4" aria-hidden="true" /> {copiado ? 'Copiado' : 'Copiar token'}
        </Botao>
      </Aviso>
    );
  }

  return (
    <form onSubmit={criar} className="flex flex-wrap items-end gap-2">
      <div className="w-56">
        <Campo id="ponte-nome" rotulo="Nome do computador" required value={nome} onChange={(e) => setNome(e.target.value)} />
      </div>
      <Botao type="submit" carregando={ocupado}>
        <Plus className="h-4 w-4" aria-hidden="true" /> Criar ponte
      </Botao>
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
    </form>
  );
}

const FABRICANTES = Object.keys(NOMES_FABRICANTE) as Fabricante[];

function FormDispositivo({ inicial, pontes, unidades, aoSalvar, aoCancelar }: {
  inicial: Partial<Dispositivo>;
  pontes: Ponte[];
  unidades: Unidade[];
  aoSalvar: () => void;
  aoCancelar: () => void;
}) {
  const { atual } = useSessao();
  const [d, setD] = useState({
    nome: inicial.nome ?? '',
    fabricante: (inicial.fabricante ?? 'control_id') as Fabricante,
    modelo: inicial.modelo ?? '',
    endereco: inicial.endereco ?? '',
    sentido: (inicial.sentido ?? '') as Sentido | '',
    ponte_id: inicial.ponte_id ?? (pontes[0]?.id ?? ''),
    unidade_id: inicial.unidade_id ?? (unidades.length === 1 ? unidades[0].id : ''),
    ativo: inicial.ativo ?? true,
  });
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);

  async function salvar(e: FormEvent) {
    e.preventDefault();
    setSalvando(true);
    const campos = {
      nome: d.nome.trim(),
      fabricante: d.fabricante,
      modelo: d.modelo.trim() || null,
      endereco: d.endereco.trim() || null,
      sentido: d.sentido || null,
      ponte_id: d.ponte_id || null,
      unidade_id: d.unidade_id || null,
      ativo: d.ativo,
    };
    const { error } = inicial.id
      ? await supabase.from('dispositivos').update(campos).eq('id', inicial.id)
      : await supabase.from('dispositivos').insert({ ...campos, academia_id: atual!.academia.id });
    setSalvando(false);
    if (error) return setErro(mensagemErro(error));
    aoSalvar();
  }

  return (
    <form onSubmit={salvar} className="grid gap-3 rounded-2xl border border-brand/40 bg-white p-5 sm:grid-cols-2">
      <Campo id="d-nome" rotulo="Nome" required minLength={2} placeholder="Catraca da entrada" value={d.nome} onChange={(e) => setD({ ...d, nome: e.target.value })} />
      <Selecao id="d-fab" rotulo="Fabricante" value={d.fabricante} onChange={(e) => setD({ ...d, fabricante: e.target.value as Fabricante })}>
        {FABRICANTES.map((f) => (
          <option key={f} value={f}>
            {NOMES_FABRICANTE[f]}
          </option>
        ))}
      </Selecao>
      <Campo id="d-modelo" rotulo="Modelo" placeholder="iDBlock Next" value={d.modelo} onChange={(e) => setD({ ...d, modelo: e.target.value })} />
      {d.fabricante === 'topdata' && (
        <div className="sm:col-span-2">
          <Aviso tipo="info">
            A Topdata conversa por uma biblioteca do Windows, então além da Ponte é preciso rodar o programa
            auxiliar que vem na pasta <code>topdata-auxiliar</code>, no mesmo computador da recepção. O passo
            a passo está no LEIAME da Ponte.
          </Aviso>
        </div>
      )}
      {!FABRICANTES_COM_DRIVER.includes(d.fabricante) && (
        <div className="sm:col-span-2">
          <Aviso tipo="alerta">
            A Ponte ainda não conversa direto com equipamento {NOMES_FABRICANTE[d.fabricante]}. Dá para usar
            assim mesmo no modo online, em que quem decide a liberação é o Gymbra, ou pelo QR Code do
            aplicativo. Hoje a Ponte fala com Control iD, Hikvision, Henry e Topdata.
          </Aviso>
        </div>
      )}
      <Campo
        id="d-end"
        rotulo="Endereço na rede da academia"
        placeholder="192.168.0.50"
        dica="O IP que a catraca tem na rede local."
        value={d.endereco}
        onChange={(e) => setD({ ...d, endereco: e.target.value })}
      />
      <Selecao id="d-sent" rotulo="Sentido" value={d.sentido} onChange={(e) => setD({ ...d, sentido: e.target.value as Sentido | '' })}>
        <option value="">Entrada e saída</option>
        <option value="entrada">Só entrada</option>
        <option value="saida">Só saída</option>
      </Selecao>
      {pontes.length > 0 && (
        <Selecao id="d-ponte" rotulo="Ponte" value={d.ponte_id} onChange={(e) => setD({ ...d, ponte_id: e.target.value })}>
          <option value="">—</option>
          {pontes.map((p) => (
            <option key={p.id} value={p.id}>
              {p.nome}
            </option>
          ))}
        </Selecao>
      )}
      {unidades.length > 1 && (
        <Selecao id="d-unid" rotulo="Unidade" value={d.unidade_id} onChange={(e) => setD({ ...d, unidade_id: e.target.value })}>
          <option value="">—</option>
          {unidades.map((u) => (
            <option key={u.id} value={u.id}>
              {u.nome}
            </option>
          ))}
        </Selecao>
      )}
      <label className="flex min-h-11 items-center gap-3 text-sm font-semibold">
        <input type="checkbox" className="h-5 w-5 accent-brand" checked={d.ativo} onChange={(e) => setD({ ...d, ativo: e.target.checked })} />
        Catraca em uso
      </label>
      {erro && (
        <div className="sm:col-span-2">
          <Aviso tipo="erro">{erro}</Aviso>
        </div>
      )}
      <div className="flex flex-wrap gap-2 sm:col-span-2">
        <Botao type="submit" carregando={salvando}>
          Salvar
        </Botao>
        <Botao type="button" variante="fantasma" onClick={aoCancelar}>
          Cancelar
        </Botao>
      </div>
    </form>
  );
}

export function Catracas() {
  const { atual, podeGravar } = useSessao();
  const academiaId = atual!.academia.id;
  const [pontes, setPontes] = useState<Ponte[]>([]);
  const [dispositivos, setDispositivos] = useState<Dispositivo[]>([]);
  const [unidades, setUnidades] = useState<Unidade[]>([]);
  const [novo, setNovo] = useState<Partial<Dispositivo> | null>(null);
  const [erro, setErro] = useState('');
  const [copiado, setCopiado] = useState('');

  async function copiarId(d: Dispositivo) {
    await navigator.clipboard.writeText(d.id);
    setCopiado(d.id);
    setTimeout(() => setCopiado(''), 2000);
  }

  const carregar = useCallback(async () => {
    const [p, d, u] = await Promise.all([
      supabase.from('pontes').select('*').eq('academia_id', academiaId).order('criada_em'),
      supabase.from('dispositivos').select('*').eq('academia_id', academiaId).order('nome'),
      supabase.from('unidades').select('*').eq('academia_id', academiaId).eq('ativa', true),
    ]);
    setPontes((p.data as Ponte[]) ?? []);
    setDispositivos((d.data as Dispositivo[]) ?? []);
    setUnidades((u.data as Unidade[]) ?? []);
    setNovo(null);
  }, [academiaId]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function removerPonte(p: Ponte) {
    if (!window.confirm(`Remover a ponte ${p.nome}? O programa instalado na recepção para de funcionar.`)) return;
    const { error } = await supabase.rpc('remover_ponte', { p_ponte: p.id });
    if (error) return setErro(mensagemErro(error));
    await carregar();
  }

  async function removerDispositivo(d: Dispositivo) {
    if (!window.confirm(`Remover ${d.nome}?`)) return;
    const { error } = await supabase.from('dispositivos').delete().eq('id', d.id);
    if (error) return setErro(mensagemErro(error));
    await carregar();
  }

  return (
    <SoGestaoAcesso>
      <div className="flex flex-col gap-4">
        {erro && <Aviso tipo="erro">{erro}</Aviso>}

        <Cartao titulo="Ponte de Acesso">
          <p className="-mt-2 mb-4 text-sm text-grafite-600">
            A Ponte é um programa pequeno que roda no computador da recepção e conversa com as catracas pela rede da academia.
            Ela guarda a lista de quem pode entrar, então a catraca continua funcionando mesmo se a internet cair.
            O passo a passo da instalação está na pasta <code className="rounded bg-grafite-100 px-1">ponte</code> do sistema.
          </p>
          {pontes.length === 0 ? (
            podeGravar ? (
              <NovaPonte aoCriar={() => void carregar()} />
            ) : (
              <p className="text-sm text-grafite-600">Nenhuma ponte configurada.</p>
            )
          ) : (
            <ul className="divide-y divide-grafite-200">
              {pontes.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div>
                    <p className="font-semibold">{p.nome}</p>
                    <p className="text-sm text-grafite-600">
                      Última conversa: {quandoFoi(p.ultimo_contato)}
                      {p.versao && ` · versão ${p.versao}`}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${online(p.ultimo_contato) ? 'bg-green-50 text-green-800' : 'bg-grafite-100 text-grafite-600'}`}>
                      {online(p.ultimo_contato) ? 'Conectada' : 'Sem contato'}
                    </span>
                    {podeGravar && (
                      <Botao variante="fantasma" aria-label={`Remover ${p.nome}`} onClick={() => void removerPonte(p)}>
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </Botao>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
          {pontes.length > 0 && podeGravar && (
            <div className="mt-4 border-t border-grafite-200 pt-4">
              <NovaPonte aoCriar={() => void carregar()} />
            </div>
          )}
        </Cartao>

        <Cartao
          titulo={`Catracas e leitores (${dispositivos.length})`}
          acao={
            podeGravar && !novo ? (
              <Botao onClick={() => setNovo({})}>
                <Plus className="h-4 w-4" aria-hidden="true" /> Nova catraca
              </Botao>
            ) : undefined
          }
        >
          {novo && (
            <div className="mb-4">
              <FormDispositivo inicial={novo} pontes={pontes} unidades={unidades} aoCancelar={() => setNovo(null)} aoSalvar={() => void carregar()} />
            </div>
          )}
          {dispositivos.length === 0 ? (
            <p className="text-sm text-grafite-600">
              Nenhuma catraca cadastrada. Você pode usar o sistema sem catraca: a recepção lê o QR Code do aluno na aba Hoje.
            </p>
          ) : (
            <ul className="divide-y divide-grafite-200">
              {dispositivos.map((d) => (
                <li key={d.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="font-semibold">
                      {d.nome}
                      {!d.ativo && <span className="ml-2 rounded-full bg-grafite-100 px-2 py-0.5 text-xs text-grafite-600">Desligada</span>}
                    </p>
                    <p className="text-sm text-grafite-600">
                      {NOMES_FABRICANTE[d.fabricante]}
                      {d.modelo && ` ${d.modelo}`}
                      {d.endereco && ` · ${d.endereco}`}
                      {d.sentido && ` · só ${d.sentido}`}
                      {' · '}
                      {online(d.ultimo_contato) ? 'conversou agora há pouco' : `última passagem ${quandoFoi(d.ultimo_contato)}`}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Botao variante="secundario" onClick={() => void copiarId(d)}>
                      <Copy className="h-4 w-4" aria-hidden="true" /> {copiado === d.id ? 'Id copiado' : 'Copiar id'}
                    </Botao>
                    {podeGravar && (
                      <>
                        <Botao variante="fantasma" onClick={() => setNovo(d)}>
                          Editar
                        </Botao>
                        <Botao variante="fantasma" aria-label={`Remover ${d.nome}`} onClick={() => void removerDispositivo(d)}>
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </Botao>
                      </>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
          {dispositivos.length > 0 && (
            <p className="mt-4 flex items-start gap-2 text-sm text-grafite-600">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              Copie o id de cada catraca para o arquivo <code className="rounded bg-grafite-100 px-1">config.json</code> da Ponte, no campo
              <code className="rounded bg-grafite-100 px-1">dispositivos</code>.
            </p>
          )}
        </Cartao>
      </div>
    </SoGestaoAcesso>
  );
}
