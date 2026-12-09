import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Pencil, Plus } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useSessao } from '../contexts/Sessao';
import { NOMES_AREA, UFS, type Area, type Unidade } from '../lib/tipos';
import { apenasDigitos, cnpjValido, mascaraCnpj, mascaraTelefone, mensagemErro } from '../lib/util';
import { Cabecalho } from '../components/Layout';
import { LogoAcademia } from '../components/LogoAcademia';
import { Aviso, Botao, Campo, Cartao, Selecao } from '../components/ui';

function DadosAcademia() {
  const { atual, podeGravar, recarregar } = useSessao();
  const a = atual!.academia;
  const souDono = atual!.papel === 'dono';
  const editavel = souDono && podeGravar;
  const [nome, setNome] = useState(a.nome);
  const [cnpj, setCnpj] = useState(a.cnpj ? mascaraCnpj(a.cnpj) : '');
  const [telefone, setTelefone] = useState(a.telefone ?? '');
  const [email, setEmail] = useState(a.email ?? '');
  const [cidade, setCidade] = useState(a.cidade ?? '');
  const [uf, setUf] = useState(a.uf ?? '');
  const [custoFixo, setCustoFixo] = useState(String(a.custo_fixo_mensal ?? 0));
  const [endereco, setEndereco] = useState(a.endereco ?? '');
  const [bairro, setBairro] = useState(a.bairro ?? '');
  const [cep, setCep] = useState(a.cep ?? '');
  const [site, setSite] = useState(a.site ?? '');
  const [rodape, setRodape] = useState(a.rodape_documentos ?? '');
  const [msg, setMsg] = useState<{ tipo: 'erro' | 'sucesso'; texto: string } | null>(null);
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    setNome(a.nome);
    setCnpj(a.cnpj ? mascaraCnpj(a.cnpj) : '');
    setTelefone(a.telefone ?? '');
    setEmail(a.email ?? '');
    setCidade(a.cidade ?? '');
    setUf(a.uf ?? '');
    setCustoFixo(String(a.custo_fixo_mensal ?? 0));
    setEndereco(a.endereco ?? '');
    setBairro(a.bairro ?? '');
    setCep(a.cep ?? '');
    setSite(a.site ?? '');
    setRodape(a.rodape_documentos ?? '');
  }, [a]);

  const cnpjErro = cnpj && !cnpjValido(cnpj) ? 'CNPJ inválido.' : '';

  async function salvar(e: FormEvent) {
    e.preventDefault();
    if (cnpjErro) return;
    setMsg(null);
    setSalvando(true);
    const { error } = await supabase
      .from('academias')
      .update({
        nome: nome.trim(),
        cnpj: cnpj ? apenasDigitos(cnpj) : null,
        telefone: telefone || null,
        email: email.trim() || null,
        cidade: cidade.trim() || null,
        uf: uf || null,
        custo_fixo_mensal: Number(custoFixo.replace(',', '.')) || 0,
        endereco: endereco.trim() || null,
        bairro: bairro.trim() || null,
        cep: cep.trim() || null,
        site: site.trim() || null,
        rodape_documentos: rodape.trim() || null,
      })
      .eq('id', a.id);
    setSalvando(false);
    if (error) return setMsg({ tipo: 'erro', texto: mensagemErro(error) });
    await recarregar();
    setMsg({ tipo: 'sucesso', texto: 'Dados salvos.' });
  }

  return (
    <Cartao titulo="Dados da academia">
      {!souDono && <div className="mb-4"><Aviso>Só o dono pode alterar estes dados.</Aviso></div>}
      <form onSubmit={salvar} className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Campo id="a-nome" rotulo="Nome" required minLength={2} disabled={!editavel} value={nome} onChange={(e) => setNome(e.target.value)} />
        </div>
        <Campo id="a-cnpj" rotulo="CNPJ" inputMode="numeric" disabled={!editavel} value={cnpj} erro={cnpjErro} onChange={(e) => setCnpj(mascaraCnpj(e.target.value))} />
        <Campo id="a-tel" rotulo="Telefone / WhatsApp" inputMode="tel" disabled={!editavel} value={telefone} onChange={(e) => setTelefone(mascaraTelefone(e.target.value))} />
        <Campo id="a-email" rotulo="E-mail da academia" type="email" disabled={!editavel} value={email} onChange={(e) => setEmail(e.target.value)} />
        <div className="grid grid-cols-[minmax(0,1fr)_96px] gap-3">
          <Campo id="a-cidade" rotulo="Cidade" disabled={!editavel} value={cidade} onChange={(e) => setCidade(e.target.value)} />
          <Selecao id="a-uf" rotulo="UF" disabled={!editavel} value={uf} onChange={(e) => setUf(e.target.value)}>
            <option value="">—</option>
            {UFS.map((u) => (
              <option key={u} value={u}>
                {u}
              </option>
            ))}
          </Selecao>
        </div>
        {msg && (
          <div className="sm:col-span-2">
            <Aviso tipo={msg.tipo}>{msg.texto}</Aviso>
          </div>
        )}
        {editavel && (
          <div className="sm:col-span-2">
            <Botao type="submit" carregando={salvando}>
              Salvar dados
            </Botao>
          </div>
        )}
      </form>
    </Cartao>
  );
}

type Rascunho = { id?: string; nome: string; endereco: string; cidade: string; uf: string; telefone: string; ativa: boolean };
const VAZIO: Rascunho = { nome: '', endereco: '', cidade: '', uf: '', telefone: '', ativa: true };

function Unidades() {
  const { atual, podeGravar } = useSessao();
  const academiaId = atual!.academia.id;
  const podeGerir = (atual!.papel === 'dono' || atual!.papel === 'coordenador') && podeGravar;
  const [lista, setLista] = useState<Unidade[]>([]);
  const [rascunho, setRascunho] = useState<Rascunho | null>(null);
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);

  const carregar = useCallback(async () => {
    const { data } = await supabase.from('unidades').select('*').eq('academia_id', academiaId).order('criado_em');
    setLista((data as Unidade[]) ?? []);
  }, [academiaId]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function salvar(e: FormEvent) {
    e.preventDefault();
    if (!rascunho) return;
    setErro('');
    setSalvando(true);
    const campos = {
      nome: rascunho.nome.trim(),
      endereco: rascunho.endereco.trim() || null,
      cidade: rascunho.cidade.trim() || null,
      uf: rascunho.uf || null,
      telefone: rascunho.telefone || null,
      ativa: rascunho.ativa,
    };
    const { error } = rascunho.id
      ? await supabase.from('unidades').update(campos).eq('id', rascunho.id)
      : await supabase.from('unidades').insert({ ...campos, academia_id: academiaId });
    setSalvando(false);
    if (error) return setErro(mensagemErro(error));
    setRascunho(null);
    await carregar();
  }

  return (
    <Cartao
      titulo="Unidades"
      acao={
        podeGerir && !rascunho ? (
          <Botao variante="secundario" onClick={() => setRascunho(VAZIO)}>
            <Plus className="h-4 w-4" aria-hidden="true" /> Nova unidade
          </Botao>
        ) : undefined
      }
    >
      {rascunho && (
        <form onSubmit={salvar} className="mb-6 grid gap-4 rounded-xl bg-grafite-100 p-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Campo id="u-nome" rotulo="Nome da unidade" required minLength={2} value={rascunho.nome} onChange={(e) => setRascunho({ ...rascunho, nome: e.target.value })} />
          </div>
          <div className="sm:col-span-2">
            <Campo id="u-end" rotulo="Endereço" value={rascunho.endereco} onChange={(e) => setRascunho({ ...rascunho, endereco: e.target.value })} />
          </div>
          <div className="grid grid-cols-[minmax(0,1fr)_96px] gap-3">
            <Campo id="u-cidade" rotulo="Cidade" value={rascunho.cidade} onChange={(e) => setRascunho({ ...rascunho, cidade: e.target.value })} />
            <Selecao id="u-uf" rotulo="UF" value={rascunho.uf} onChange={(e) => setRascunho({ ...rascunho, uf: e.target.value })}>
              <option value="">—</option>
              {UFS.map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
            </Selecao>
          </div>
          <Campo id="u-tel" rotulo="Telefone" inputMode="tel" value={rascunho.telefone} onChange={(e) => setRascunho({ ...rascunho, telefone: mascaraTelefone(e.target.value) })} />
          <label className="flex items-center gap-3 text-sm font-semibold sm:col-span-2">
            <input type="checkbox" className="h-5 w-5 accent-brand" checked={rascunho.ativa} onChange={(e) => setRascunho({ ...rascunho, ativa: e.target.checked })} />
            Unidade ativa
          </label>
          {erro && (
            <div className="sm:col-span-2">
              <Aviso tipo="erro">{erro}</Aviso>
            </div>
          )}
          <div className="flex flex-wrap gap-2 sm:col-span-2">
            <Botao type="submit" carregando={salvando}>
              Salvar unidade
            </Botao>
            <Botao type="button" variante="fantasma" onClick={() => setRascunho(null)}>
              Cancelar
            </Botao>
          </div>
        </form>
      )}

      <ul className="divide-y divide-grafite-200">
        {lista.map((u) => (
          <li key={u.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div className="min-w-0">
              <p className="font-semibold">
                {u.nome} {!u.ativa && <span className="ml-2 rounded-full bg-grafite-100 px-2 py-0.5 text-xs text-grafite-600">Inativa</span>}
              </p>
              <p className="text-sm text-grafite-600">{[u.endereco, u.cidade && `${u.cidade}${u.uf ? `/${u.uf}` : ''}`, u.telefone].filter(Boolean).join(' · ') || 'Sem endereço cadastrado'}</p>
            </div>
            {podeGerir && (
              <Botao
                variante="fantasma"
                aria-label={`Editar ${u.nome}`}
                onClick={() =>
                  setRascunho({
                    id: u.id,
                    nome: u.nome,
                    endereco: u.endereco ?? '',
                    cidade: u.cidade ?? '',
                    uf: u.uf ?? '',
                    telefone: u.telefone ?? '',
                    ativa: u.ativa,
                  })
                }
              >
                <Pencil className="h-4 w-4" aria-hidden="true" /> Editar
              </Botao>
            )}
          </li>
        ))}
      </ul>
    </Cartao>
  );
}

function Marca() {
  const { atual, podeGravar } = useSessao();
  const souDono = ['dono', 'coordenador'].includes(atual!.papel) && podeGravar;
  const [rodape, setRodape] = useState(atual!.academia.rodape_documentos ?? '');
  const [msg, setMsg] = useState('');

  async function salvarRodape() {
    setMsg('');
    const { error } = await supabase
      .from('academias')
      .update({ rodape_documentos: rodape.trim() || null })
      .eq('id', atual!.academia.id);
    setMsg(error ? mensagemErro(error) : 'Salvo.');
  }

  return (
    <Cartao titulo="Papel timbrado">
      <LogoAcademia />
      <div className="mt-4">
        <Campo
          id="rodape-doc"
          rotulo="Linha do rodapé"
          dica="Aparece no pé de cada página. Ex.: CNPJ, endereço e telefone, ou uma frase da academia."
          value={rodape}
          onChange={(e) => setRodape(e.target.value)}
          disabled={!souDono}
        />
        {souDono && (
          <div className="mt-2 flex items-center gap-3">
            <Botao variante="secundario" onClick={() => void salvarRodape()}>
              Salvar rodapé
            </Botao>
            {msg && <span className="text-sm text-grafite-600">{msg}</span>}
          </div>
        )}
      </div>
    </Cartao>
  );
}

const TODAS: { area: Area; explica: string }[] = [
  { area: 'musculacao', explica: 'Sala de musculação e peso livre' },
  { area: 'coletivas', explica: 'Aulas em grupo com grade e reserva' },
  { area: 'aquatica', explica: 'Piscina: turmas por nível e controle da água' },
  { area: 'grupos_especiais', explica: 'Turmas com liberação médica e aferição antes da aula' },
  { area: 'espaco_kids', explica: 'Entrada e saída de crianças com responsável autorizado' },
  { area: 'personal', explica: 'Personais de fora que atendem na academia' },
];

function Areas() {
  const { atual, podeGravar, recarregar } = useSessao();
  const gestao = ['dono', 'coordenador'].includes(atual!.papel) && podeGravar;
  const [areas, setAreas] = useState<Area[]>(atual!.academia.areas ?? []);
  const [erro, setErro] = useState('');
  const [salvo, setSalvo] = useState(false);
  const [ocupado, setOcupado] = useState(false);

  async function salvar() {
    setErro('');
    setSalvo(false);
    setOcupado(true);
    const { error } = await supabase.rpc('definir_areas', { p_academia: atual!.academia.id, p_areas: areas });
    setOcupado(false);
    if (error) return setErro(mensagemErro(error));
    setSalvo(true);
    await recarregar();
  }

  return (
    <Cartao titulo="O que a sua academia tem">
      <p className="mb-3 text-sm text-grafite-600">
        O sistema só mostra o que você marcar aqui. Quem não tem piscina não vê turmas de natação nem controle da água.
      </p>
      <ul className="flex flex-col gap-2">
        {TODAS.map(({ area, explica }) => (
          <li key={area}>
            <label className="flex items-start gap-3 rounded-xl p-2 hover:bg-grafite-50">
              <input
                type="checkbox"
                className="mt-1 h-4 w-4"
                disabled={!gestao}
                checked={areas.includes(area)}
                onChange={(e) => setAreas(e.target.checked ? [...areas, area] : areas.filter((a) => a !== area))}
              />
              <span>
                <span className="font-semibold">{NOMES_AREA[area]}</span>
                <span className="block text-sm text-grafite-600">{explica}</span>
              </span>
            </label>
          </li>
        ))}
      </ul>
      {erro && (
        <div className="mt-3">
          <Aviso tipo="erro">{erro}</Aviso>
        </div>
      )}
      {salvo && (
        <div className="mt-3">
          <Aviso tipo="sucesso">Pronto. O menu já mudou.</Aviso>
        </div>
      )}
      {gestao && (
        <div className="mt-3">
          <Botao carregando={ocupado} onClick={() => void salvar()}>
            Salvar as áreas
          </Botao>
        </div>
      )}
    </Cartao>
  );
}

export function AcademiaPage() {
  return (
    <>
      <Cabecalho titulo="Academia" descricao="Dados cadastrais, áreas e unidades." />
      <div className="flex flex-col gap-4">
        <DadosAcademia />
        <Marca />
        <Areas />
        <Unidades />
      </div>
    </>
  );
}
