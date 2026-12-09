import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Plus } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useSessao } from '../../contexts/Sessao';
import type { Avaliacao as Av, Protocolo } from '../../lib/tipos';
import { dataCurta, hojeISO, lerValor, mensagemErro } from '../../lib/util';
import { Cabecalho } from '../../components/Layout';
import { Aviso, Botao, Campo, Cartao, Selecao } from '../../components/ui';

const PERIMETROS: [string, string][] = [
  ['p_pescoco', 'Pescoço'], ['p_ombro', 'Ombro'], ['p_torax', 'Tórax'], ['p_cintura', 'Cintura'],
  ['p_abdomen', 'Abdômen'], ['p_quadril', 'Quadril'], ['p_braco_d', 'Braço D'], ['p_braco_e', 'Braço E'],
  ['p_coxa_d', 'Coxa D'], ['p_coxa_e', 'Coxa E'], ['p_pant_d', 'Panturrilha D'], ['p_pant_e', 'Panturrilha E'],
];
const DOBRAS: Record<Protocolo, [string, string][]> = {
  nenhum: [],
  pollock3: [['d_peitoral', 'Peitoral'], ['d_abdominal', 'Abdominal'], ['d_coxa', 'Coxa'], ['d_triceps', 'Tríceps'], ['d_suprailiaca', 'Supra-ilíaca']],
  pollock7: [
    ['d_peitoral', 'Peitoral'], ['d_axilar', 'Axilar média'], ['d_triceps', 'Tríceps'], ['d_subescapular', 'Subescapular'],
    ['d_abdominal', 'Abdominal'], ['d_suprailiaca', 'Supra-ilíaca'], ['d_coxa', 'Coxa'],
  ],
};

function Barra({ rotulo, valor, max, cor }: { rotulo: string; valor: number; max: number; cor: string }) {
  return (
    <li>
      <div className="flex justify-between gap-2 text-sm">
        <span>{rotulo}</span>
        <span className="font-semibold">{valor.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}</span>
      </div>
      <div className="mt-1 h-2.5 rounded-full" style={{ width: `${Math.max(4, (valor / max) * 100)}%`, backgroundColor: cor }} aria-hidden="true" />
    </li>
  );
}

export function AvaliacaoAluno() {
  const { id = '' } = useParams();
  const { atual, podeGravar } = useSessao();
  const tecnico = ['dono', 'coordenador', 'professor'].includes(atual!.papel) && podeGravar;
  const [lista, setLista] = useState<Av[] | null>(null);
  const [aluno, setAluno] = useState<{ nome: string; sexo: string | null } | null>(null);
  const [nova, setNova] = useState(false);
  const [f, setF] = useState<Record<string, string>>({ data: hojeISO(), protocolo: 'pollock3' });
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);

  const carregar = useCallback(async () => {
    const [av, al] = await Promise.all([
      supabase.from('v_avaliacoes').select('*').eq('aluno_id', id).order('data', { ascending: false }),
      supabase.from('alunos').select('nome, sexo').eq('id', id).maybeSingle(),
    ]);
    setLista((av.data as Av[]) ?? []);
    setAluno(al.data as { nome: string; sexo: string | null });
    setNova(false);
  }, [id]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function salvar(e: FormEvent) {
    e.preventDefault();
    setErro('');
    setSalvando(true);
    const num = (k: string) => (f[k] ? lerValor(f[k]) : null);
    const int = (k: string) => (f[k] ? Number(f[k]) : null);
    const { error } = await supabase.from('avaliacoes').insert({
      academia_id: atual!.academia.id,
      aluno_id: id,
      data: f.data || hojeISO(),
      peso: num('peso'),
      altura_cm: num('altura_cm'),
      protocolo: f.protocolo,
      ...Object.fromEntries(PERIMETROS.map(([k]) => [k, num(k)])),
      ...Object.fromEntries(Object.values(DOBRAS).flat().map(([k]) => [k, num(k)])),
      pa_sistolica: int('pa_sistolica'),
      pa_diastolica: int('pa_diastolica'),
      fc_repouso: int('fc_repouso'),
      flexoes: int('flexoes'),
      abdominais: int('abdominais'),
      flexibilidade_cm: num('flexibilidade_cm'),
      observacoes: f.observacoes || null,
    });
    setSalvando(false);
    if (error) return setErro(mensagemErro(error));
    setF({ data: hojeISO(), protocolo: 'pollock3' });
    await carregar();
  }

  const ultima = lista?.[0];
  const historico = (lista ?? []).slice().reverse();
  const maxPeso = Math.max(1, ...historico.map((a) => Number(a.peso ?? 0)));
  const maxGord = Math.max(1, ...historico.map((a) => Number(a.gordura_pct ?? 0)));

  if (!tecnico && lista === null) return <p className="text-sm text-grafite-600">Carregando…</p>;

  return (
    <>
      <Link to={`/app/alunos/${id}`} className="mb-3 inline-flex items-center gap-1 text-sm font-semibold text-grafite-600 hover:text-grafite">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Voltar para a ficha do aluno
      </Link>
      <Cabecalho
        titulo={`Avaliação de ${aluno?.nome ?? ''}`}
        acao={
          tecnico && !nova ? (
            <Botao onClick={() => setNova(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" /> Nova avaliação
            </Botao>
          ) : undefined
        }
      />

      <div className="flex flex-col gap-4">
        {erro && <Aviso tipo="erro">{erro}</Aviso>}

        {nova && (
          <form onSubmit={salvar} className="flex flex-col gap-4 rounded-2xl border border-brand/40 bg-white p-5">
            <div className="grid gap-3 sm:grid-cols-4">
              <Campo id="a-data" rotulo="Data" type="date" required value={f.data} onChange={(e) => setF({ ...f, data: e.target.value })} />
              <Campo id="a-peso" rotulo="Peso (kg)" inputMode="decimal" value={f.peso ?? ''} onChange={(e) => setF({ ...f, peso: e.target.value })} />
              <Campo id="a-alt" rotulo="Altura (cm)" inputMode="decimal" value={f.altura_cm ?? ''} onChange={(e) => setF({ ...f, altura_cm: e.target.value })} />
              <Selecao id="a-prot" rotulo="Protocolo de dobras" value={f.protocolo} onChange={(e) => setF({ ...f, protocolo: e.target.value })}>
                <option value="nenhum">Sem dobras</option>
                <option value="pollock3">Pollock 3 dobras</option>
                <option value="pollock7">Pollock 7 dobras</option>
              </Selecao>
            </div>

            {f.protocolo !== 'nenhum' && (
              <fieldset>
                <legend className="mb-2 text-sm font-bold">Dobras cutâneas (mm)</legend>
                <p className="mb-2 text-xs text-grafite-600">
                  {f.protocolo === 'pollock3'
                    ? 'Homens: peitoral, abdominal e coxa. Mulheres: tríceps, supra-ilíaca e coxa. O sistema calcula a gordura pela fórmula de Pollock e Siri.'
                    : 'As sete dobras. O cálculo usa Pollock de 7 dobras com a equação de Siri.'}
                </p>
                <div className="grid gap-3 sm:grid-cols-4">
                  {DOBRAS[f.protocolo as Protocolo].map(([k, rot]) => (
                    <Campo key={k} id={`a-${k}`} rotulo={rot} inputMode="decimal" value={f[k] ?? ''} onChange={(e) => setF({ ...f, [k]: e.target.value })} />
                  ))}
                </div>
              </fieldset>
            )}

            <fieldset>
              <legend className="mb-2 text-sm font-bold">Perímetros (cm)</legend>
              <div className="grid gap-3 sm:grid-cols-4">
                {PERIMETROS.map(([k, rot]) => (
                  <Campo key={k} id={`a-${k}`} rotulo={rot} inputMode="decimal" value={f[k] ?? ''} onChange={(e) => setF({ ...f, [k]: e.target.value })} />
                ))}
              </div>
            </fieldset>

            <fieldset>
              <legend className="mb-2 text-sm font-bold">Saúde e testes</legend>
              <div className="grid gap-3 sm:grid-cols-4">
                <Campo id="a-pas" rotulo="PA sistólica" type="number" value={f.pa_sistolica ?? ''} onChange={(e) => setF({ ...f, pa_sistolica: e.target.value })} />
                <Campo id="a-pad" rotulo="PA diastólica" type="number" value={f.pa_diastolica ?? ''} onChange={(e) => setF({ ...f, pa_diastolica: e.target.value })} />
                <Campo id="a-fc" rotulo="FC repouso" type="number" value={f.fc_repouso ?? ''} onChange={(e) => setF({ ...f, fc_repouso: e.target.value })} />
                <Campo id="a-flex" rotulo="Flexibilidade (cm)" inputMode="decimal" value={f.flexibilidade_cm ?? ''} onChange={(e) => setF({ ...f, flexibilidade_cm: e.target.value })} />
                <Campo id="a-flexoes" rotulo="Flexões" type="number" value={f.flexoes ?? ''} onChange={(e) => setF({ ...f, flexoes: e.target.value })} />
                <Campo id="a-abd" rotulo="Abdominais" type="number" value={f.abdominais ?? ''} onChange={(e) => setF({ ...f, abdominais: e.target.value })} />
              </div>
            </fieldset>

            <Campo id="a-obs" rotulo="Observações" value={f.observacoes ?? ''} onChange={(e) => setF({ ...f, observacoes: e.target.value })} />

            <div className="flex flex-wrap gap-2">
              <Botao type="submit" carregando={salvando}>
                Salvar avaliação
              </Botao>
              <Botao type="button" variante="fantasma" onClick={() => setNova(false)}>
                Cancelar
              </Botao>
            </div>
          </form>
        )}

        {lista === null ? (
          <p className="text-sm text-grafite-600">Carregando…</p>
        ) : lista.length === 0 ? (
          <Cartao>
            <p className="text-sm text-grafite-600">
              Nenhuma avaliação ainda. A primeira é o ponto de partida: sem ela, não há como mostrar evolução ao aluno
              daqui a 90 dias — e é a evolução que segura a renovação.
            </p>
          </Cartao>
        ) : (
          <>
            {ultima && (
              <Cartao titulo={`Última avaliação · ${dataCurta(ultima.data)}`}>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {[
                    ['Peso', ultima.peso ? `${ultima.peso} kg` : '—', ultima.dif_peso],
                    ['Gordura', ultima.gordura_pct ? `${ultima.gordura_pct}%` : '—', ultima.dif_gordura],
                    ['Cintura', ultima.p_cintura ? `${ultima.p_cintura} cm` : '—', ultima.dif_cintura],
                    ['IMC', ultima.imc ? String(ultima.imc) : '—', null],
                  ].map(([rot, val, dif]) => (
                    <div key={rot as string} className="rounded-xl bg-grafite-100 p-3">
                      <p className="text-xl font-extrabold">{val as string}</p>
                      <p className="text-sm text-grafite-600">{rot as string}</p>
                      {dif != null && (
                        <p className={`text-xs font-semibold ${Number(dif) < 0 ? 'text-green-800' : Number(dif) > 0 ? 'text-amber-800' : 'text-grafite-600'}`}>
                          {Number(dif) > 0 ? '+' : ''}
                          {Number(dif).toLocaleString('pt-BR')} desde a anterior
                        </p>
                      )}
                    </div>
                  ))}
                </div>
                <dl className="mt-4 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-3">
                  {[
                    ['Classificação do IMC', ultima.imc_classificacao ?? '—'],
                    ['Massa magra', ultima.massa_magra ? `${ultima.massa_magra} kg` : '—'],
                    ['Massa gorda', ultima.massa_gorda ? `${ultima.massa_gorda} kg` : '—'],
                    ['Pressão', ultima.pa_sistolica ? `${ultima.pa_sistolica}/${ultima.pa_diastolica} mmHg` : '—'],
                    ['FC repouso', ultima.fc_repouso ? `${ultima.fc_repouso} bpm` : '—'],
                    ['Próxima avaliação', ultima.proxima_em ? dataCurta(ultima.proxima_em) : '—'],
                  ].map(([k, v]) => (
                    <div key={k}>
                      <dt className="text-grafite-600">{k}</dt>
                      <dd className="font-semibold">{v}</dd>
                    </div>
                  ))}
                </dl>
                {ultima.observacoes && <p className="mt-3 rounded-xl bg-grafite-100 p-3 text-sm">{ultima.observacoes}</p>}
              </Cartao>
            )}

            {historico.length > 1 && (
              <div className="grid gap-4 md:grid-cols-2">
                <Cartao titulo="Peso ao longo do tempo">
                  <ul className="flex flex-col gap-2">
                    {historico.filter((a) => a.peso).map((a) => (
                      <Barra key={a.id} rotulo={dataCurta(a.data)} valor={Number(a.peso)} max={maxPeso} cor="#121417" />
                    ))}
                  </ul>
                </Cartao>
                <Cartao titulo="Gordura corporal (%)">
                  <ul className="flex flex-col gap-2">
                    {historico.filter((a) => a.gordura_pct).map((a) => (
                      <Barra key={a.id} rotulo={dataCurta(a.data)} valor={Number(a.gordura_pct)} max={maxGord} cor="#FF6B1A" />
                    ))}
                  </ul>
                </Cartao>
              </div>
            )}

            <Cartao titulo={`Histórico (${lista.length})`}>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-grafite-200 text-left">
                      {['Data', 'Peso', 'Gordura', 'IMC', 'Cintura', 'Avaliador'].map((h) => (
                        <th key={h} className="py-2 pr-4 font-semibold">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {lista.map((a) => (
                      <tr key={a.id} className="border-b border-grafite-200">
                        <td className="py-2 pr-4">{dataCurta(a.data)}</td>
                        <td className="py-2 pr-4">{a.peso ? `${a.peso} kg` : '—'}</td>
                        <td className="py-2 pr-4">{a.gordura_pct ? `${a.gordura_pct}%` : '—'}</td>
                        <td className="py-2 pr-4">{a.imc ?? '—'}</td>
                        <td className="py-2 pr-4">{a.p_cintura ? `${a.p_cintura} cm` : '—'}</td>
                        <td className="py-2 pr-4 text-grafite-600">{a.avaliador_nome ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Cartao>
          </>
        )}
      </div>
    </>
  );
}
