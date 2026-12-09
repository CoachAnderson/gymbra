import { useCallback, useEffect, useState, type ChangeEvent } from 'react';
import { AlertTriangle, CheckCircle2, Download, FileSpreadsheet, Undo2, Upload } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useSessao } from '../../contexts/Sessao';
import { lerPlanilha, type Planilha } from '../../lib/planilha';
import { dataBR, mensagemErro } from '../../lib/util';
import { Aviso, Botao, Campo as CampoTexto, Cartao, Selecao } from '../../components/ui';

type Tipo = 'alunos' | 'cobrancas' | 'planos';

interface Campo {
  chave: string;
  rotulo: string;
  obrigatorio?: boolean;
  pistas: string[];
}

const CAMPOS: Record<Tipo, Campo[]> = {
  alunos: [
    { chave: 'nome', rotulo: 'Nome', obrigatorio: true, pistas: ['nome', 'aluno', 'cliente'] },
    { chave: 'cpf', rotulo: 'CPF', pistas: ['cpf', 'documento'] },
    { chave: 'nascimento', rotulo: 'Nascimento', pistas: ['nasc', 'aniversario', 'data de nasc'] },
    { chave: 'telefone', rotulo: 'Telefone', pistas: ['telefone', 'celular', 'fone', 'whats'] },
    { chave: 'email', rotulo: 'E-mail', pistas: ['email', 'e-mail'] },
    { chave: 'sexo', rotulo: 'Sexo', pistas: ['sexo', 'genero'] },
    { chave: 'cep', rotulo: 'CEP', pistas: ['cep'] },
    { chave: 'logradouro', rotulo: 'Rua', pistas: ['logradouro', 'rua', 'endereco'] },
    { chave: 'numero', rotulo: 'Número', pistas: ['numero', 'nº'] },
    { chave: 'bairro', rotulo: 'Bairro', pistas: ['bairro'] },
    { chave: 'cidade', rotulo: 'Cidade', pistas: ['cidade', 'municipio'] },
    { chave: 'uf', rotulo: 'UF', pistas: ['uf', 'estado'] },
    { chave: 'observacoes', rotulo: 'Observações', pistas: ['obs', 'observa'] },
    { chave: 'plano', rotulo: 'Plano', pistas: ['plano', 'contrato', 'modalidade'] },
    { chave: 'valor', rotulo: 'Valor', pistas: ['valor', 'mensalidade', 'preco'] },
    { chave: 'meses', rotulo: 'Meses do plano', pistas: ['meses', 'duracao', 'periodo'] },
    { chave: 'inicio', rotulo: 'Início', pistas: ['inicio', 'adesao', 'matricula'] },
    { chave: 'fim', rotulo: 'Fim', pistas: ['fim', 'termino', 'validade'] },
    { chave: 'dia_vencimento', rotulo: 'Dia do vencimento', pistas: ['dia venc', 'dia de venc', 'dia_venc'] },
  ],
  cobrancas: [
    { chave: 'cpf', rotulo: 'CPF do aluno', pistas: ['cpf', 'documento'] },
    { chave: 'nome', rotulo: 'Nome do aluno', pistas: ['nome', 'aluno', 'cliente'] },
    { chave: 'descricao', rotulo: 'Descrição', pistas: ['descri', 'referencia', 'historico'] },
    { chave: 'vencimento', rotulo: 'Vencimento', obrigatorio: true, pistas: ['venc'] },
    { chave: 'valor', rotulo: 'Valor', obrigatorio: true, pistas: ['valor', 'total'] },
  ],
  planos: [
    { chave: 'nome', rotulo: 'Nome do plano', obrigatorio: true, pistas: ['nome', 'plano', 'descri'] },
    { chave: 'valor', rotulo: 'Valor', obrigatorio: true, pistas: ['valor', 'preco', 'mensalidade'] },
    { chave: 'meses', rotulo: 'Meses', pistas: ['meses', 'duracao', 'periodo'] },
    { chave: 'taxa', rotulo: 'Taxa de matrícula', pistas: ['taxa', 'adesao'] },
    { chave: 'descricao', rotulo: 'Observação', pistas: ['obs', 'observa'] },
  ],
};

const NOME_TIPO: Record<Tipo, string> = {
  alunos: 'Alunos (com o plano, se tiver)',
  cobrancas: 'Cobranças em aberto',
  planos: 'Planos',
};

interface Lote {
  id: string;
  tipo: Tipo;
  arquivo: string | null;
  origem: string | null;
  status: 'rascunho' | 'conferida' | 'aplicada' | 'desfeita';
  total: number;
  prontas: number;
  com_erro: number;
  repetidas: number;
  criadas: number;
  completadas: number;
  repetidos: string;
  quem: string | null;
  criado_em: string;
  aplicada_em: string | null;
}

interface LinhaConferida {
  linha: number;
  situacao: string;
  aviso: string | null;
  dados: Record<string, string>;
}

function semAcento(v: string) {
  return v.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/** Tenta adivinhar qual coluna da planilha é cada campo. */
function adivinhar(colunas: string[], tipo: Tipo) {
  const mapa: Record<string, string> = {};
  const usadas = new Set<string>();
  for (const campo of CAMPOS[tipo]) {
    const achou = colunas.find(
      (c) => !usadas.has(c) && campo.pistas.some((p) => semAcento(c).includes(semAcento(p))),
    );
    if (achou) {
      mapa[campo.chave] = achou;
      usadas.add(achou);
    }
  }
  return mapa;
}

export function Importar() {
  const { atual, podeGravar } = useSessao();
  const academiaId = atual!.academia.id;
  const [tipo, setTipo] = useState<Tipo>('alunos');
  const [planilha, setPlanilha] = useState<Planilha | null>(null);
  const [arquivo, setArquivo] = useState('');
  const [origem, setOrigem] = useState('');
  const [mapa, setMapa] = useState<Record<string, string>>({});
  const [repetidos, setRepetidos] = useState<'ignorar' | 'completar'>('completar');
  const [valorMensal, setValorMensal] = useState(true);
  const [criarPlanos, setCriarPlanos] = useState(true);
  const [gerarCobrancas, setGerarCobrancas] = useState(false);
  const [lote, setLote] = useState<string | null>(null);
  const [conferido, setConferido] = useState<{ prontas: number; com_erro: number; repetidas: number } | null>(null);
  const [linhas, setLinhas] = useState<LinhaConferida[]>([]);
  const [historico, setHistorico] = useState<Lote[]>([]);
  const [msg, setMsg] = useState<{ tipo: 'erro' | 'sucesso' | 'alerta' | 'info'; texto: string } | null>(null);
  const [ocupado, setOcupado] = useState('');

  const carregar = useCallback(async () => {
    const { data } = await supabase.rpc('importacoes_da_academia', { p_academia: academiaId });
    setHistorico((data as Lote[]) ?? []);
  }, [academiaId]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  function recomecar() {
    setPlanilha(null);
    setArquivo('');
    setMapa({});
    setLote(null);
    setConferido(null);
    setLinhas([]);
  }

  async function escolherArquivo(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f) return;
    setMsg(null);
    recomecar();
    try {
      const p = await lerPlanilha(f);
      if (p.linhas.length === 0) {
        setMsg({ tipo: 'erro', texto: 'A planilha está vazia ou só tem o cabeçalho.' });
        return;
      }
      if (p.linhas.length > 20000) {
        setMsg({ tipo: 'erro', texto: 'Planilha muito grande. Divida em arquivos de até 20 mil linhas.' });
        return;
      }
      setPlanilha(p);
      setArquivo(f.name);
      setMapa(adivinhar(p.colunas, tipo));
      setMsg({
        tipo: 'info',
        texto: `Li ${p.linhas.length} linha${p.linhas.length === 1 ? '' : 's'}. Confira as colunas antes de seguir.`,
      });
    } catch (erro) {
      setMsg({ tipo: 'erro', texto: mensagemErro(erro) });
    }
  }

  function faltando() {
    return CAMPOS[tipo].filter((c) => c.obrigatorio && !mapa[c.chave]).map((c) => c.rotulo);
  }

  async function conferir() {
    if (!planilha) return;
    const falta = faltando();
    if (falta.length > 0) {
      setMsg({ tipo: 'erro', texto: `Diga qual coluna é ${falta.join(', ')}.` });
      return;
    }
    setMsg(null);
    setOcupado('conferir');
    try {
      const { data: aberto, error: e1 } = await supabase.rpc('abrir_importacao', {
        p_academia: academiaId,
        p_tipo: tipo,
        p_arquivo: arquivo,
        p_origem: origem.trim() || null,
        p_mapeamento: mapa,
        p_repetidos: repetidos,
        p_criar_planos: criarPlanos,
        p_gerar_cobrancas: gerarCobrancas,
        p_valor_mensal: valorMensal,
      });
      if (e1) throw e1;
      const id = (aberto as { id: string }).id;

      const indices = Object.fromEntries(
        Object.entries(mapa).map(([chave, coluna]) => [chave, planilha.colunas.indexOf(coluna)]),
      );
      const todas = planilha.linhas.map((l, i) => {
        const obj: Record<string, string | number> = { _linha: i + 2 };
        for (const [chave, idx] of Object.entries(indices)) {
          if (idx >= 0) obj[chave] = l[idx] ?? '';
        }
        return obj;
      });
      // em blocos, para a planilha grande não estourar o pedido
      for (let i = 0; i < todas.length; i += 500) {
        const { error } = await supabase.rpc('enviar_linhas', {
          p_importacao: id,
          p_linhas: todas.slice(i, i + 500),
        });
        if (error) throw error;
      }

      const { data: r, error: e2 } = await supabase.rpc('conferir_importacao', { p_importacao: id });
      if (e2) throw e2;
      setLote(id);
      setConferido(r as { prontas: number; com_erro: number; repetidas: number });

      const { data: ls } = await supabase.rpc('linhas_da_importacao', { p_importacao: id, p_limite: 300 });
      setLinhas((ls as LinhaConferida[]) ?? []);
      void carregar();
    } catch (erro) {
      setMsg({ tipo: 'erro', texto: mensagemErro(erro) });
    } finally {
      setOcupado('');
    }
  }

  async function importar() {
    if (!lote) return;
    setMsg(null);
    setOcupado('importar');
    const { data, error } = await supabase.rpc('aplicar_importacao', { p_importacao: lote });
    setOcupado('');
    if (error) {
      setMsg({ tipo: 'erro', texto: mensagemErro(error) });
      return;
    }
    const r = data as { criadas: number; completadas: number };
    setMsg({
      tipo: 'sucesso',
      texto: `Pronto: ${r.criadas} cadastrado${r.criadas === 1 ? '' : 's'}${
        r.completadas > 0 ? ` e ${r.completadas} completado${r.completadas === 1 ? '' : 's'}` : ''
      }. Se algo saiu errado, dá para desfazer no histórico.`,
    });
    recomecar();
    void carregar();
  }

  async function desfazer(l: Lote) {
    setMsg(null);
    setOcupado(l.id);
    const { data, error } = await supabase.rpc('desfazer_importacao', { p_importacao: l.id });
    setOcupado('');
    if (error) {
      setMsg({ tipo: 'erro', texto: mensagemErro(error) });
      return;
    }
    const r = data as { alunos: number; matriculas: number; cobrancas: number; planos: number };
    setMsg({
      tipo: 'alerta',
      texto: `Desfeito: ${r.alunos} aluno(s), ${r.matriculas} matrícula(s), ${r.cobrancas} cobrança(s) e ${r.planos} plano(s) saíram do sistema.`,
    });
    void carregar();
  }

  function baixarModelo() {
    const linha1 = CAMPOS[tipo].map((c) => c.rotulo).join(';');
    const exemplo =
      tipo === 'alunos'
        ? 'Maria da Silva;529.982.247-25;10/05/1990;(14) 99999-0000;maria@email.com;feminino;17604-410;Rua Grécia;30;Vila Europa;Tupã;SP;;Musculação Mensal;119,90;1;01/02/2026;;5'
        : tipo === 'cobrancas'
          ? '529.982.247-25;Maria da Silva;Mensalidade de dezembro;10/12/2026;119,90'
          : 'Musculação Mensal;119,90;1;50,00;Plano de musculação livre';
    const csv = `﻿${linha1}\n${exemplo}\n`;
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `modelo-${tipo}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const comErro = linhas.filter((l) => l.situacao === 'erro');
  const jaTem = linhas.filter((l) => l.situacao === 'repetida');

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-2">
        <FileSpreadsheet className="h-6 w-6 text-brand" aria-hidden="true" />
        <h2 className="text-xl font-bold">Trazer os dados do sistema atual</h2>
      </div>

      <Aviso tipo="info">
        Exporte a planilha do sistema que você usa hoje e mande aqui, em .csv ou .xlsx. O Gymbra mostra o que
        entendeu de cada linha antes de gravar qualquer coisa, e depois de importar você ainda pode desfazer.
        Comece pelos planos, depois os alunos e por último as cobranças em aberto.
      </Aviso>

      {msg && <Aviso tipo={msg.tipo}>{msg.texto}</Aviso>}

      <Cartao titulo="1. O que você vai trazer">
        <div className="grid gap-3 sm:grid-cols-2">
          <Selecao
            id="imp-tipo"
            rotulo="Tipo de planilha"
            value={tipo}
            onChange={(e) => {
              setTipo(e.target.value as Tipo);
              recomecar();
            }}
          >
            {(Object.keys(NOME_TIPO) as Tipo[]).map((t) => (
              <option key={t} value={t}>
                {NOME_TIPO[t]}
              </option>
            ))}
          </Selecao>
          <CampoTexto
            id="imp-origem"
            rotulo="De qual sistema veio (opcional)"
            value={origem}
            onChange={(e) => setOrigem(e.target.value)}
            dica="Fica no histórico, para você lembrar depois"
          />
        </div>

        <div className="mt-3">
          <Botao variante="fantasma" onClick={baixarModelo}>
            <Download className="h-4 w-4" aria-hidden="true" /> Baixar um modelo de planilha
          </Botao>
        </div>

        <div className="mt-4">
          <label
            htmlFor="imp-arquivo"
            className="inline-flex cursor-pointer items-center gap-2 rounded-lg border-2 border-dashed border-grafite-200 px-4 py-6 text-sm hover:border-brand"
          >
            <Upload className="h-5 w-5 text-brand" aria-hidden="true" />
            {arquivo || 'Escolher a planilha (.csv ou .xlsx)'}
          </label>
          <input
            id="imp-arquivo"
            type="file"
            accept=".csv,.xlsx,.xlsm,.tsv,.txt"
            className="sr-only"
            onChange={(e) => void escolherArquivo(e)}
          />
        </div>
      </Cartao>

      {planilha && !conferido && (
        <>
          <Cartao titulo="2. Qual coluna é o quê">
            <p className="text-sm text-grafite-600">
              O Gymbra já tentou adivinhar. Corrija o que estiver errado e deixe em branco o que não existe na
              sua planilha.
            </p>
            <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {CAMPOS[tipo].map((campo) => (
                <Selecao
                  key={campo.chave}
                  id={`map-${campo.chave}`}
                  rotulo={campo.obrigatorio ? `${campo.rotulo} *` : campo.rotulo}
                  value={mapa[campo.chave] ?? ''}
                  onChange={(e) => setMapa({ ...mapa, [campo.chave]: e.target.value })}
                >
                  <option value="">— não tenho —</option>
                  {planilha.colunas.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </Selecao>
              ))}
            </div>

            <div className="mt-4 overflow-x-auto">
              <p className="mb-2 text-sm font-semibold">As três primeiras linhas, como o Gymbra leu:</p>
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-grafite-200 text-left text-grafite-600">
                    {CAMPOS[tipo]
                      .filter((c) => mapa[c.chave])
                      .map((c) => (
                        <th key={c.chave} className="whitespace-nowrap py-1 pr-3">
                          {c.rotulo}
                        </th>
                      ))}
                  </tr>
                </thead>
                <tbody>
                  {planilha.linhas.slice(0, 3).map((l, i) => (
                    <tr key={i} className="border-b border-grafite-100">
                      {CAMPOS[tipo]
                        .filter((c) => mapa[c.chave])
                        .map((c) => (
                          <td key={c.chave} className="whitespace-nowrap py-1 pr-3">
                            {l[planilha.colunas.indexOf(mapa[c.chave])] || '—'}
                          </td>
                        ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Cartao>

          <Cartao titulo="3. Como tratar o que vier">
            <div className="flex flex-col gap-3">
              {tipo === 'alunos' && (
                <Selecao
                  id="imp-rep"
                  rotulo="Quando o aluno já estiver cadastrado"
                  value={repetidos}
                  onChange={(e) => setRepetidos(e.target.value as 'ignorar' | 'completar')}
                >
                  <option value="completar">Completar só o que está em branco no Gymbra</option>
                  <option value="ignorar">Pular a linha e não mexer</option>
                </Selecao>
              )}
              {tipo !== 'cobrancas' && (
                <>
                  <Selecao
                    id="imp-valor"
                    rotulo="A coluna de valor é"
                    value={valorMensal ? 'mensal' : 'total'}
                    onChange={(e) => setValorMensal(e.target.value === 'mensal')}
                  >
                    <option value="mensal">A mensalidade (o Gymbra multiplica pelos meses)</option>
                    <option value="total">O valor total do plano</option>
                  </Selecao>
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={criarPlanos}
                      onChange={(e) => setCriarPlanos(e.target.checked)}
                      className="h-4 w-4 accent-brand"
                    />
                    Criar os planos que ainda não existem no Gymbra
                  </label>
                </>
              )}
              {tipo === 'alunos' && (
                <label className="flex items-start gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={gerarCobrancas}
                    onChange={(e) => setGerarCobrancas(e.target.checked)}
                    className="mt-1 h-4 w-4 accent-brand"
                  />
                  <span>
                    Gerar as mensalidades das matrículas trazidas
                    <span className="block text-grafite-400">
                      Deixe desmarcado se você vai importar a planilha de cobranças depois.
                    </span>
                  </span>
                </label>
              )}
            </div>

            <div className="mt-4">
              <Botao onClick={() => void conferir()} carregando={ocupado === 'conferir'} disabled={!podeGravar}>
                Conferir sem gravar nada
              </Botao>
            </div>
          </Cartao>
        </>
      )}

      {conferido && (
        <Cartao titulo="Confira antes de importar">
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <p className="text-sm text-grafite-600">Prontas para entrar</p>
              <p className="text-2xl font-bold text-green-700">{conferido.prontas}</p>
            </div>
            <div>
              <p className="text-sm text-grafite-600">Já cadastradas</p>
              <p className="text-2xl font-bold">{conferido.repetidas}</p>
            </div>
            <div>
              <p className="text-sm text-grafite-600">Com problema</p>
              <p className="text-2xl font-bold text-red-700">{conferido.com_erro}</p>
            </div>
          </div>

          {comErro.length > 0 && (
            <div className="mt-4">
              <p className="flex items-center gap-2 text-sm font-semibold">
                <AlertTriangle className="h-4 w-4 text-red-700" aria-hidden="true" />
                Estas linhas ficam de fora — corrija na planilha e mande de novo, ou siga sem elas
              </p>
              <ul className="mt-2 max-h-64 divide-y divide-grafite-200 overflow-y-auto text-sm">
                {comErro.map((l) => (
                  <li key={l.linha} className="py-1">
                    <span className="font-semibold">Linha {l.linha}</span>
                    {l.dados.nome ? ` · ${l.dados.nome}` : ''} — {l.aviso}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {jaTem.length > 0 && (
            <div className="mt-4">
              <p className="text-sm font-semibold">Já estão no Gymbra</p>
              <ul className="mt-1 max-h-40 divide-y divide-grafite-200 overflow-y-auto text-sm">
                {jaTem.slice(0, 30).map((l) => (
                  <li key={l.linha} className="py-1">
                    Linha {l.linha}
                    {l.dados.nome ? ` · ${l.dados.nome}` : ''} — {l.aviso}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="mt-4 flex flex-wrap gap-2">
            <Botao
              onClick={() => void importar()}
              carregando={ocupado === 'importar'}
              disabled={
                !podeGravar ||
                conferido.prontas + (repetidos === 'completar' ? conferido.repetidas : 0) === 0
              }
            >
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> Importar agora
            </Botao>
            <Botao variante="fantasma" onClick={recomecar}>
              Cancelar e escolher outra planilha
            </Botao>
          </div>
        </Cartao>
      )}

      <Cartao titulo="Importações anteriores">
        {historico.length === 0 ? (
          <p className="text-sm text-grafite-600">Nenhuma importação ainda.</p>
        ) : (
          <ul className="divide-y divide-grafite-200">
            {historico.map((l) => (
              <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <div>
                  <p className="font-semibold">
                    {NOME_TIPO[l.tipo]}
                    {l.arquivo && <span className="font-normal text-grafite-600"> · {l.arquivo}</span>}
                  </p>
                  <p className="text-sm text-grafite-600">
                    {dataBR(l.criado_em)}
                    {l.quem ? ` · ${l.quem}` : ''} ·{' '}
                    {l.status === 'aplicada'
                      ? `${l.criadas} cadastrado${l.criadas === 1 ? '' : 's'}${
                          l.completadas > 0
                            ? `, ${l.completadas} completado${l.completadas === 1 ? '' : 's'}`
                            : ''
                        }`
                      : l.status === 'desfeita'
                        ? 'desfeita'
                        : l.status === 'conferida'
                          ? `conferida: ${l.prontas} prontas, ${l.com_erro} com problema`
                          : 'não terminada'}
                  </p>
                </div>
                {l.status === 'aplicada' && (
                  <Botao
                    variante="fantasma"
                    onClick={() => void desfazer(l)}
                    carregando={ocupado === l.id}
                    disabled={!podeGravar}
                  >
                    <Undo2 className="h-4 w-4" aria-hidden="true" /> Desfazer
                  </Botao>
                )}
              </li>
            ))}
          </ul>
        )}
      </Cartao>
    </div>
  );
}
