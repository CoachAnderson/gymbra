import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Plus } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useSessao } from '../../contexts/Sessao';
import { PERGUNTAS_PARQ, type Anamnese as An } from '../../lib/tipos';
import { dataCurta, hojeISO, mensagemErro } from '../../lib/util';
import { Cabecalho } from '../../components/Layout';
import { Aviso, Botao, Campo, Cartao } from '../../components/ui';

const CAMPOS: [keyof An, string, string][] = [
  ['objetivo', 'Objetivo', 'O que o aluno quer, nas palavras dele'],
  ['pratica_atividade', 'Já pratica atividade física?', 'O que faz hoje'],
  ['tempo_parado', 'Há quanto tempo está parado', ''],
  ['lesoes', 'Lesões', 'Onde, quando, como aconteceu'],
  ['cirurgias', 'Cirurgias', ''],
  ['condicoes', 'Condições de saúde relatadas', 'O que o aluno informa'],
  ['medicamentos', 'Medicamentos em uso', ''],
  ['alimentacao', 'Alimentação', 'Rotina de refeições'],
  ['disponibilidade', 'Dias e horários disponíveis', 'Combine a frequência possível, não a ideal'],
  ['observacoes', 'Observações', ''],
];

export function AnamneseAluno() {
  const { id = '' } = useParams();
  const { atual, podeGravar } = useSessao();
  const tecnico = ['dono', 'coordenador', 'professor'].includes(atual!.papel) && podeGravar;
  const [lista, setLista] = useState<An[] | null>(null);
  const [aluno, setAluno] = useState<{ nome: string; liberacao_medica_ate: string | null } | null>(null);
  const [nova, setNova] = useState(false);
  const [f, setF] = useState<Record<string, string | boolean>>({ data: hojeISO() });
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);

  const carregar = useCallback(async () => {
    const [an, al] = await Promise.all([
      supabase.from('anamneses').select('*').eq('aluno_id', id).order('data', { ascending: false }),
      supabase.from('alunos').select('nome, liberacao_medica_ate').eq('id', id).maybeSingle(),
    ]);
    setLista((an.data as An[]) ?? []);
    setAluno(al.data as { nome: string; liberacao_medica_ate: string | null });
    setNova(false);
  }, [id]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  const parqSim = PERGUNTAS_PARQ.some((p) => f[p.campo] === true);

  async function salvar(e: FormEvent) {
    e.preventDefault();
    setSalvando(true);
    const { error } = await supabase.from('anamneses').insert({
      academia_id: atual!.academia.id,
      aluno_id: id,
      data: (f.data as string) || hojeISO(),
      ...Object.fromEntries(PERGUNTAS_PARQ.map((p) => [p.campo, f[p.campo] === true])),
      parq_detalhe: (f.parq_detalhe as string) || null,
      fumante: f.fumante === true,
      sono_horas: f.sono_horas ? Number(f.sono_horas) : null,
      ...Object.fromEntries(CAMPOS.map(([k]) => [k, (f[k as string] as string) || null])),
    });
    setSalvando(false);
    if (error) return setErro(mensagemErro(error));
    setF({ data: hojeISO() });
    await carregar();
  }

  const ultima = lista?.[0];
  const parqPositivo = ultima && PERGUNTAS_PARQ.some((p) => ultima[p.campo as keyof An] === true);

  if (!tecnico && lista === null) return <p className="text-sm text-grafite-600">Carregando…</p>;

  return (
    <>
      <Link to={`/app/alunos/${id}`} className="mb-3 inline-flex items-center gap-1 text-sm font-semibold text-grafite-600 hover:text-grafite">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Voltar para a ficha do aluno
      </Link>
      <Cabecalho
        titulo={`Anamnese de ${aluno?.nome ?? ''}`}
        descricao="Questionário de prontidão (PAR-Q) e histórico. Fica só com a equipe técnica."
        acao={
          tecnico && !nova ? (
            <Botao onClick={() => setNova(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" /> Nova anamnese
            </Botao>
          ) : undefined
        }
      />

      <div className="flex flex-col gap-4">
        {erro && <Aviso tipo="erro">{erro}</Aviso>}

        {nova && (
          <form onSubmit={salvar} className="flex flex-col gap-4 rounded-2xl border border-brand/40 bg-white p-5">
            <div className="max-w-xs">
              <Campo id="an-data" rotulo="Data" type="date" required value={f.data as string} onChange={(e) => setF({ ...f, data: e.target.value })} />
            </div>

            <fieldset>
              <legend className="mb-2 text-sm font-bold">PAR-Q — questionário de prontidão</legend>
              <ul className="flex flex-col gap-2">
                {PERGUNTAS_PARQ.map((p) => (
                  <li key={p.campo} className="flex items-start gap-3 rounded-xl bg-grafite-100 p-3">
                    <input
                      type="checkbox"
                      id={p.campo}
                      className="mt-0.5 h-5 w-5 shrink-0 accent-brand"
                      checked={f[p.campo] === true}
                      onChange={(e) => setF({ ...f, [p.campo]: e.target.checked })}
                    />
                    <label htmlFor={p.campo} className="text-sm">
                      {p.texto}
                    </label>
                  </li>
                ))}
              </ul>
              {parqSim && (
                <div className="mt-3">
                  <Aviso tipo="alerta">
                    Alguma resposta foi "sim": o aluno precisa de liberação médica antes de iniciar. Depois de receber o
                    atestado, registre a validade no cadastro do aluno.
                  </Aviso>
                  <div className="mt-2">
                    <Campo id="an-det" rotulo="Detalhar as respostas positivas" value={(f.parq_detalhe as string) ?? ''} onChange={(e) => setF({ ...f, parq_detalhe: e.target.value })} />
                  </div>
                </div>
              )}
            </fieldset>

            <fieldset>
              <legend className="mb-2 text-sm font-bold">Histórico</legend>
              <div className="grid gap-3 sm:grid-cols-2">
                {CAMPOS.map(([k, rot, dica]) => (
                  <Campo key={k as string} id={`an-${k as string}`} rotulo={rot} dica={dica || undefined} value={(f[k as string] as string) ?? ''} onChange={(e) => setF({ ...f, [k as string]: e.target.value })} />
                ))}
                <Campo id="an-sono" rotulo="Horas de sono por noite" inputMode="decimal" value={(f.sono_horas as string) ?? ''} onChange={(e) => setF({ ...f, sono_horas: e.target.value })} />
                <label className="flex min-h-11 items-center gap-3 text-sm font-semibold">
                  <input type="checkbox" className="h-5 w-5 accent-brand" checked={f.fumante === true} onChange={(e) => setF({ ...f, fumante: e.target.checked })} />
                  Fumante
                </label>
              </div>
            </fieldset>

            <div className="flex flex-wrap gap-2">
              <Botao type="submit" carregando={salvando}>
                Salvar anamnese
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
              Nenhuma anamnese registrada. É o primeiro passo antes de montar qualquer treino — e a proteção da academia
              se algo acontecer.
            </p>
          </Cartao>
        ) : (
          <>
            {parqPositivo && (
              <Aviso tipo="alerta">
                O PAR-Q tem resposta positiva.
                {aluno?.liberacao_medica_ate
                  ? ` Liberação médica registrada até ${dataCurta(aluno.liberacao_medica_ate)}.`
                  : ' Nenhuma liberação médica registrada no cadastro do aluno.'}
              </Aviso>
            )}
            {lista.map((a) => {
              const positivas = PERGUNTAS_PARQ.filter((p) => a[p.campo as keyof An] === true);
              return (
                <Cartao key={a.id} titulo={`Anamnese de ${dataCurta(a.data)}`}>
                  <p className="text-sm">
                    <strong>PAR-Q:</strong>{' '}
                    {positivas.length === 0 ? (
                      <span className="text-green-800">todas as respostas negativas</span>
                    ) : (
                      <span className="text-amber-900">{positivas.length} resposta(s) positiva(s)</span>
                    )}
                  </p>
                  {positivas.length > 0 && (
                    <ul className="mt-2 list-disc pl-5 text-sm text-grafite-600">
                      {positivas.map((p) => (
                        <li key={p.campo}>{p.texto}</li>
                      ))}
                    </ul>
                  )}
                  {a.parq_detalhe && <p className="mt-2 text-sm">{a.parq_detalhe}</p>}
                  <dl className="mt-4 grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
                    {CAMPOS.filter(([k]) => a[k]).map(([k, rot]) => (
                      <div key={k as string}>
                        <dt className="text-grafite-600">{rot}</dt>
                        <dd className="font-semibold">{String(a[k])}</dd>
                      </div>
                    ))}
                    {a.sono_horas && (
                      <div>
                        <dt className="text-grafite-600">Sono</dt>
                        <dd className="font-semibold">{a.sono_horas} h por noite</dd>
                      </div>
                    )}
                    {a.fumante && (
                      <div>
                        <dt className="text-grafite-600">Fumante</dt>
                        <dd className="font-semibold">Sim</dd>
                      </div>
                    )}
                  </dl>
                </Cartao>
              );
            })}
          </>
        )}
      </div>
    </>
  );
}
