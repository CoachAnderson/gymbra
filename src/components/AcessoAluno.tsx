import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Copy, MessageCircle, QrCode as QrIcone, Trash2 } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useSessao } from '../contexts/Sessao';
import {
  NOMES_CREDENCIAL, NOMES_MOTIVO_ACESSO,
  type Acesso, type AlunoLista, type Credencial, type SituacaoAcesso, type TipoCredencial,
} from '../lib/tipos';
import { dataCurta, linkWhatsApp, mensagemErro } from '../lib/util';
import { Aviso, Botao, Campo, Cartao, Selecao } from './ui';
import { QrCode } from './QrCode';

function horaData(iso: string) {
  return new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}

/** Carteirinha, credenciais e últimas entradas do aluno. */
export function AcessoAluno({ aluno }: { aluno: AlunoLista }) {
  const { atual, podeGravar } = useSessao();
  const atende = ['dono', 'coordenador', 'recepcao'].includes(atual!.papel) && podeGravar;
  const [credenciais, setCredenciais] = useState<Credencial[]>([]);
  const [situacao, setSituacao] = useState<SituacaoAcesso | null>(null);
  const [acessos, setAcessos] = useState<Acesso[]>([]);
  const [novoTipo, setNovoTipo] = useState<TipoCredencial>('cartao');
  const [novoValor, setNovoValor] = useState('');
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [copiado, setCopiado] = useState('');

  const carregar = useCallback(async () => {
    const [c, s, a] = await Promise.all([
      supabase.from('credenciais').select('*').eq('aluno_id', aluno.id).eq('ativa', true).order('tipo'),
      supabase.rpc('avaliar_acesso', { p_aluno: aluno.id }),
      supabase.from('v_acessos').select('*').eq('aluno_id', aluno.id).order('momento', { ascending: false }).limit(8),
    ]);
    setCredenciais((c.data as Credencial[]) ?? []);
    setSituacao(((s.data as SituacaoAcesso[]) ?? [])[0] ?? null);
    setAcessos((a.data as Acesso[]) ?? []);
  }, [aluno.id]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function gerarQr() {
    setErro('');
    setOcupado(true);
    const { error } = await supabase.rpc('gerar_credencial', { p_aluno: aluno.id, p_tipo: 'qrcode' });
    setOcupado(false);
    if (error) return setErro(mensagemErro(error));
    await carregar();
  }

  async function adicionar(e: FormEvent) {
    e.preventDefault();
    setErro('');
    setOcupado(true);
    const { error } = await supabase.rpc('gerar_credencial', { p_aluno: aluno.id, p_tipo: novoTipo, p_valor: novoValor.trim() });
    setOcupado(false);
    if (error) return setErro(mensagemErro(error));
    setNovoValor('');
    await carregar();
  }

  async function remover(c: Credencial) {
    if (!window.confirm(`Remover ${NOMES_CREDENCIAL[c.tipo].toLowerCase()} do aluno?`)) return;
    const { error } = await supabase.rpc('remover_credencial', { p_credencial: c.id });
    if (error) return setErro(mensagemErro(error));
    await carregar();
  }

  const qr = credenciais.find((c) => c.tipo === 'qrcode');
  const link = qr ? `${window.location.origin}/carteirinha/${qr.valor}` : '';
  const telefone = aluno.responsavel_telefone || aluno.telefone;

  return (
    <Cartao titulo="Acesso">
      {situacao && (
        <div className={`mb-4 rounded-xl p-3 text-sm ${situacao.liberado ? 'bg-green-50 text-green-800' : 'bg-amber-50 text-amber-900'}`}>
          <strong>{situacao.liberado ? 'Pode entrar' : NOMES_MOTIVO_ACESSO[situacao.motivo]}:</strong> {situacao.mensagem}
        </div>
      )}

      <div className="grid gap-5 sm:grid-cols-[auto_minmax(0,1fr)]">
        <div className="flex flex-col items-center gap-2">
          {qr ? (
            <>
              <QrCode valor={qr.valor} tamanho={180} rotulo={`QR Code de ${aluno.nome}`} />
              <p className="text-xs text-grafite-600">Carteirinha digital</p>
            </>
          ) : (
            <div className="flex h-[180px] w-[180px] flex-col items-center justify-center gap-2 rounded-xl bg-grafite-100 p-4 text-center">
              <QrIcone className="h-8 w-8 text-grafite-400" aria-hidden="true" />
              <p className="text-xs text-grafite-600">Sem carteirinha digital</p>
            </div>
          )}
        </div>

        <div className="flex flex-col gap-3">
          {atende && (
            <div className="flex flex-wrap gap-2">
              <Botao variante={qr ? 'secundario' : 'primario'} carregando={ocupado} onClick={() => void gerarQr()}>
                {qr ? 'Gerar novo QR' : 'Criar carteirinha'}
              </Botao>
              {qr && (
                <>
                  <Botao
                    variante="secundario"
                    onClick={() => {
                      void navigator.clipboard.writeText(link);
                      setCopiado('link');
                      setTimeout(() => setCopiado(''), 2000);
                    }}
                  >
                    <Copy className="h-4 w-4" aria-hidden="true" /> {copiado === 'link' ? 'Copiado' : 'Copiar link'}
                  </Botao>
                  {telefone && (
                    <a
                      href={linkWhatsApp(telefone, `Oi, ${aluno.nome.split(' ')[0]}! Esta é a sua carteirinha digital da ${atual!.academia.nome}. Mostre o QR na catraca: ${link}`)}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-grafite-200 px-3 text-sm font-semibold hover:bg-grafite-100"
                    >
                      <MessageCircle className="h-4 w-4" aria-hidden="true" /> Enviar no WhatsApp
                    </a>
                  )}
                </>
              )}
            </div>
          )}

          {credenciais.length > 0 && (
            <ul className="divide-y divide-grafite-200 text-sm">
              {credenciais.map((c) => (
                <li key={c.id} className="flex items-center justify-between gap-2 py-2">
                  <span>
                    <strong>{NOMES_CREDENCIAL[c.tipo]}</strong>
                    {c.tipo !== 'qrcode' && <span className="text-grafite-600"> · {c.valor}</span>}
                    <span className="block text-xs text-grafite-600">desde {dataCurta(c.criada_em.slice(0, 10))}</span>
                  </span>
                  {atende && (
                    <Botao variante="fantasma" aria-label={`Remover ${NOMES_CREDENCIAL[c.tipo]}`} onClick={() => void remover(c)}>
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </Botao>
                  )}
                </li>
              ))}
            </ul>
          )}

          {atende && (
            <form onSubmit={adicionar} className="flex flex-wrap items-end gap-2">
              <div className="w-44">
                <Selecao id="cred-tipo" rotulo="Outra credencial" value={novoTipo} onChange={(e) => setNovoTipo(e.target.value as TipoCredencial)}>
                  <option value="cartao">Cartão ou chaveiro</option>
                  <option value="pin">Senha numérica</option>
                  <option value="biometria">Digital</option>
                  <option value="facial">Reconhecimento facial</option>
                </Selecao>
              </div>
              <div className="w-40">
                <Campo id="cred-valor" rotulo="Número" required value={novoValor} onChange={(e) => setNovoValor(e.target.value)} />
              </div>
              <Botao type="submit" variante="secundario" carregando={ocupado}>
                Adicionar
              </Botao>
            </form>
          )}
          {erro && <Aviso tipo="erro">{erro}</Aviso>}
        </div>
      </div>

      {acessos.length > 0 && (
        <div className="mt-5 border-t border-grafite-200 pt-4">
          <p className="mb-2 text-sm font-semibold">Últimas passagens</p>
          <ul className="divide-y divide-grafite-200 text-sm">
            {acessos.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span>
                  {horaData(a.momento)} · {a.sentido === 'saida' ? 'saída' : 'entrada'}
                  {a.dispositivo_nome && <span className="text-grafite-600"> · {a.dispositivo_nome}</span>}
                </span>
                <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${a.liberado ? 'bg-green-50 text-green-800' : 'bg-red-50 text-red-800'}`}>
                  {NOMES_MOTIVO_ACESSO[a.motivo]}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Cartao>
  );
}
