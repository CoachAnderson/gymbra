import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useSessao } from '../contexts/Sessao';
import { UFS, type Aluno, type Unidade } from '../lib/tipos';
import { apenasDigitos, cpfValido, idade, mascaraCep, mascaraCpf, mascaraTelefone, mensagemErro } from '../lib/util';
import { Cabecalho } from '../components/Layout';
import { Aviso, Botao, Campo, Cartao, Selecao } from '../components/ui';

type Form = Record<
  | 'nome' | 'cpf' | 'data_nascimento' | 'sexo' | 'telefone' | 'email' | 'cep' | 'logradouro' | 'numero' | 'complemento' | 'bairro'
  | 'cidade' | 'uf' | 'contato_emergencia_nome' | 'contato_emergencia_tel' | 'responsavel_nome' | 'responsavel_cpf'
  | 'responsavel_telefone' | 'objetivo' | 'como_conheceu' | 'observacoes' | 'unidade_id',
  string
> & { autoriza_imagem: boolean; consentimento: boolean };

const VAZIO: Form = {
  nome: '', cpf: '', data_nascimento: '', sexo: '', telefone: '', email: '', cep: '', logradouro: '', numero: '', complemento: '',
  bairro: '', cidade: '', uf: '', contato_emergencia_nome: '', contato_emergencia_tel: '', responsavel_nome: '', responsavel_cpf: '',
  responsavel_telefone: '', objetivo: '', como_conheceu: '', observacoes: '', unidade_id: '', autoriza_imagem: false, consentimento: false,
};

const ORIGENS = ['Indicação de amigo', 'Instagram', 'Google', 'Passou na frente', 'Evento', 'Parceria / convênio', 'Livro / QR code', 'Outro'];

export function AlunoForm() {
  const { id } = useParams();
  const editando = Boolean(id);
  const navegar = useNavigate();
  const { atual } = useSessao();
  const academiaId = atual!.academia.id;
  const [f, setF] = useState<Form>(VAZIO);
  const [unidades, setUnidades] = useState<Unidade[]>([]);
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [buscandoCep, setBuscandoCep] = useState(false);

  useEffect(() => {
    supabase
      .from('unidades')
      .select('*')
      .eq('academia_id', academiaId)
      .eq('ativa', true)
      .order('criado_em')
      .then(({ data }) => {
        const u = (data as Unidade[]) ?? [];
        setUnidades(u);
        if (!editando && u.length === 1) setF((x) => ({ ...x, unidade_id: u[0].id }));
      });
    if (!id) return;
    supabase
      .from('alunos')
      .select('*')
      .eq('id', id)
      .maybeSingle()
      .then(({ data }) => {
        if (!data) return;
        const a = data as Aluno;
        setF({
          nome: a.nome, cpf: a.cpf ? mascaraCpf(a.cpf) : '', data_nascimento: a.data_nascimento ?? '', sexo: a.sexo ?? '',
          telefone: a.telefone ?? '', email: a.email ?? '', cep: a.cep ? mascaraCep(a.cep) : '', logradouro: a.logradouro ?? '',
          numero: a.numero ?? '', complemento: a.complemento ?? '', bairro: a.bairro ?? '', cidade: a.cidade ?? '', uf: a.uf ?? '',
          contato_emergencia_nome: a.contato_emergencia_nome ?? '', contato_emergencia_tel: a.contato_emergencia_tel ?? '',
          responsavel_nome: a.responsavel_nome ?? '', responsavel_cpf: a.responsavel_cpf ? mascaraCpf(a.responsavel_cpf) : '',
          responsavel_telefone: a.responsavel_telefone ?? '', objetivo: a.objetivo ?? '', como_conheceu: a.como_conheceu ?? '',
          observacoes: a.observacoes ?? '', unidade_id: a.unidade_id ?? '', autoriza_imagem: a.autoriza_imagem,
          consentimento: Boolean(a.consentimento_lgpd_em),
        });
      });
  }, [academiaId, id, editando]);

  const set = (campo: keyof Form) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [campo]: e.target.value }));
  const anos = idade(f.data_nascimento || null);
  const menor = anos !== null && anos < 18;
  const erroCpf = f.cpf && !cpfValido(f.cpf) ? 'CPF inválido.' : '';
  const erroCpfResp = f.responsavel_cpf && !cpfValido(f.responsavel_cpf) ? 'CPF inválido.' : '';

  async function buscarCep() {
    const cep = apenasDigitos(f.cep);
    if (cep.length !== 8) return;
    setBuscandoCep(true);
    try {
      const r = await fetch(`https://viacep.com.br/ws/${cep}/json/`);
      const d = await r.json();
      if (!d.erro) setF((x) => ({ ...x, logradouro: d.logradouro || x.logradouro, bairro: d.bairro || x.bairro, cidade: d.localidade || x.cidade, uf: d.uf || x.uf }));
    } catch {
      // sem conexão com o ViaCEP: o endereço é digitado à mão
    }
    setBuscandoCep(false);
  }

  async function salvar(e: FormEvent) {
    e.preventDefault();
    setErro('');
    if (erroCpf || erroCpfResp) return;
    if (menor && !f.responsavel_nome.trim()) return setErro('Aluno menor de 18 anos: informe o responsável legal.');
    setSalvando(true);
    const nulo = (v: string) => v.trim() || null;
    const dados = {
      nome: f.nome.trim(),
      cpf: f.cpf ? apenasDigitos(f.cpf) : null,
      data_nascimento: f.data_nascimento || null,
      sexo: f.sexo || null,
      telefone: nulo(f.telefone),
      email: nulo(f.email)?.toLowerCase() ?? null,
      cep: f.cep ? apenasDigitos(f.cep) : null,
      logradouro: nulo(f.logradouro),
      numero: nulo(f.numero),
      complemento: nulo(f.complemento),
      bairro: nulo(f.bairro),
      cidade: nulo(f.cidade),
      uf: f.uf || null,
      contato_emergencia_nome: nulo(f.contato_emergencia_nome),
      contato_emergencia_tel: nulo(f.contato_emergencia_tel),
      responsavel_nome: nulo(f.responsavel_nome),
      responsavel_cpf: f.responsavel_cpf ? apenasDigitos(f.responsavel_cpf) : null,
      responsavel_telefone: nulo(f.responsavel_telefone),
      objetivo: nulo(f.objetivo),
      como_conheceu: f.como_conheceu || null,
      observacoes: nulo(f.observacoes),
      unidade_id: f.unidade_id || null,
      autoriza_imagem: f.autoriza_imagem,
    };
    const resp = editando
      ? await supabase.from('alunos').update(dados).eq('id', id!).select('id').single()
      : await supabase.from('alunos').insert({ ...dados, academia_id: academiaId, consentimento_lgpd_em: new Date().toISOString() }).select('id').single();
    setSalvando(false);
    if (resp.error) {
      const dup = /alunos_cpf_unico/.test(resp.error.message);
      return setErro(dup ? 'Já existe um aluno com este CPF nesta academia.' : mensagemErro(resp.error));
    }
    navegar(`/app/alunos/${resp.data.id}`, { replace: true });
  }

  return (
    <>
      <Cabecalho titulo={editando ? 'Editar aluno' : 'Novo aluno'} />
      <form onSubmit={salvar} className="flex flex-col gap-4">
        <Cartao titulo="Dados pessoais">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Campo id="al-nome" rotulo="Nome completo" required minLength={2} value={f.nome} onChange={set('nome')} />
            </div>
            <Campo id="al-cpf" rotulo="CPF" inputMode="numeric" value={f.cpf} erro={erroCpf} dica="Necessário para assinar o contrato." onChange={(e) => setF({ ...f, cpf: mascaraCpf(e.target.value) })} />
            <Campo id="al-nasc" rotulo="Data de nascimento" type="date" value={f.data_nascimento} onChange={set('data_nascimento')} dica={anos !== null ? `${anos} anos` : undefined} />
            <Selecao id="al-sexo" rotulo="Sexo" value={f.sexo} onChange={set('sexo')}>
              <option value="">—</option>
              <option value="feminino">Feminino</option>
              <option value="masculino">Masculino</option>
              <option value="outro">Outro</option>
              <option value="nao_informado">Prefere não informar</option>
            </Selecao>
            {unidades.length > 1 && (
              <Selecao id="al-unid" rotulo="Unidade" value={f.unidade_id} onChange={set('unidade_id')}>
                <option value="">—</option>
                {unidades.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.nome}
                  </option>
                ))}
              </Selecao>
            )}
          </div>
        </Cartao>

        {menor && (
          <Cartao titulo="Responsável legal">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <Campo id="al-resp" rotulo="Nome do responsável" required value={f.responsavel_nome} onChange={set('responsavel_nome')} />
              </div>
              <Campo id="al-resp-cpf" rotulo="CPF do responsável" inputMode="numeric" value={f.responsavel_cpf} erro={erroCpfResp} dica="O responsável assina o contrato." onChange={(e) => setF({ ...f, responsavel_cpf: mascaraCpf(e.target.value) })} />
              <Campo id="al-resp-tel" rotulo="Telefone do responsável" inputMode="tel" value={f.responsavel_telefone} onChange={(e) => setF({ ...f, responsavel_telefone: mascaraTelefone(e.target.value) })} />
            </div>
          </Cartao>
        )}

        <Cartao titulo="Contato e endereço">
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo id="al-tel" rotulo="Telefone / WhatsApp" inputMode="tel" value={f.telefone} onChange={(e) => setF({ ...f, telefone: mascaraTelefone(e.target.value) })} />
            <Campo id="al-email" rotulo="E-mail" type="email" value={f.email} onChange={set('email')} />
            <Campo
              id="al-cep"
              rotulo="CEP"
              inputMode="numeric"
              value={f.cep}
              dica={buscandoCep ? 'Buscando endereço…' : 'O endereço é preenchido pelo CEP.'}
              onChange={(e) => setF({ ...f, cep: mascaraCep(e.target.value) })}
              onBlur={() => void buscarCep()}
            />
            <Campo id="al-log" rotulo="Rua" value={f.logradouro} onChange={set('logradouro')} />
            <Campo id="al-num" rotulo="Número" value={f.numero} onChange={set('numero')} />
            <Campo id="al-comp" rotulo="Complemento" value={f.complemento} onChange={set('complemento')} />
            <Campo id="al-bairro" rotulo="Bairro" value={f.bairro} onChange={set('bairro')} />
            <div className="grid grid-cols-[minmax(0,1fr)_96px] gap-3">
              <Campo id="al-cidade" rotulo="Cidade" value={f.cidade} onChange={set('cidade')} />
              <Selecao id="al-uf" rotulo="UF" value={f.uf} onChange={set('uf')}>
                <option value="">—</option>
                {UFS.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </Selecao>
            </div>
            <Campo id="al-emerg" rotulo="Contato de emergência" value={f.contato_emergencia_nome} onChange={set('contato_emergencia_nome')} />
            <Campo id="al-emerg-tel" rotulo="Telefone de emergência" inputMode="tel" value={f.contato_emergencia_tel} onChange={(e) => setF({ ...f, contato_emergencia_tel: mascaraTelefone(e.target.value) })} />
          </div>
        </Cartao>

        <Cartao titulo="Objetivo e origem">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Campo id="al-obj" rotulo="Objetivo do aluno" dica="Nas palavras dele: é o que vai guiar a venda, o treino e a renovação." value={f.objetivo} onChange={set('objetivo')} />
            </div>
            <Selecao id="al-origem" rotulo="Como conheceu a academia" value={f.como_conheceu} onChange={set('como_conheceu')}>
              <option value="">—</option>
              {ORIGENS.map((o) => (
                <option key={o} value={o}>
                  {o}
                </option>
              ))}
            </Selecao>
            <div className="flex flex-col gap-1.5 sm:col-span-2">
              <label htmlFor="al-obs" className="text-sm font-semibold">
                Observações
              </label>
              <textarea id="al-obs" rows={3} value={f.observacoes} onChange={set('observacoes')} className="rounded-xl border border-grafite-200 p-3 outline-none focus:border-brand" />
            </div>
          </div>
        </Cartao>

        <Cartao titulo="Autorizações">
          <div className="flex flex-col gap-3">
            {!editando && (
              <label className="flex items-start gap-3 text-sm">
                <input type="checkbox" required checked={f.consentimento} onChange={(e) => setF({ ...f, consentimento: e.target.checked })} className="mt-0.5 h-5 w-5 accent-brand" />
                O aluno (ou responsável) autoriza o uso dos dados para a prestação dos serviços da academia, conforme a LGPD.
              </label>
            )}
            <label className="flex items-start gap-3 text-sm">
              <input type="checkbox" checked={f.autoriza_imagem} onChange={(e) => setF({ ...f, autoriza_imagem: e.target.checked })} className="mt-0.5 h-5 w-5 accent-brand" />
              Autoriza o uso de imagem em redes sociais, TV e materiais da academia.
            </label>
          </div>
        </Cartao>

        {erro && <Aviso tipo="erro">{erro}</Aviso>}
        <div className="flex flex-wrap gap-2">
          <Botao type="submit" carregando={salvando}>
            {editando ? 'Salvar alterações' : 'Cadastrar aluno'}
          </Botao>
          <Botao type="button" variante="fantasma" onClick={() => navegar(-1)}>
            Cancelar
          </Botao>
        </div>
      </form>
    </>
  );
}
