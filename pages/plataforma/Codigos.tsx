import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Plus, QrCode } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { dataCurta, mensagemErro } from '../../lib/util';
import { QrCode as QrDesenho } from '../../components/QrCode';
import { Aviso, Botao, Campo, Cartao } from '../../components/ui';

interface Codigo {
  codigo: string;
  descricao: string | null;
  dias_teste: number | null;
  usos_max: number | null;
  usos: number;
  ativo: boolean;
  criado_em: string;
  academias: number;
}

export function Codigos() {
  const [lista, setLista] = useState<Codigo[] | null>(null);
  const [novo, setNovo] = useState({ codigo: '', descricao: '', dias: '', usos: '' });
  const [qr, setQr] = useState<string | null>(null);
  const [erro, setErro] = useState('');

  const carregar = useCallback(async () => {
    const { data, error } = await supabase.rpc('listar_codigos_livro');
    if (error) setErro(mensagemErro(error));
    setLista((data as Codigo[]) ?? []);
  }, []);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function criar(e: FormEvent) {
    e.preventDefault();
    setErro('');
    const { error } = await supabase.rpc('criar_codigo_livro', {
      p_codigo: novo.codigo.trim(),
      p_descricao: novo.descricao.trim() || null,
      p_dias: novo.dias ? Number(novo.dias) : null,
      p_usos_max: novo.usos ? Number(novo.usos) : null,
    });
    if (error) return setErro(mensagemErro(error));
    setNovo({ codigo: '', descricao: '', dias: '', usos: '' });
    void carregar();
  }

  async function virar(c: Codigo) {
    const { error } = await supabase.rpc('mudar_codigo_livro', { p_codigo: c.codigo, p_ativo: !c.ativo });
    if (error) return setErro(mensagemErro(error));
    void carregar();
  }

  const linkDe = (codigo: string) => `${window.location.origin}/criar-conta?codigo=${encodeURIComponent(codigo)}`;

  return (
    <div className="flex flex-col gap-4">
      {erro && <Aviso tipo="erro">{erro}</Aviso>}

      <Cartao titulo="Novo código">
        <p className="mb-3 text-sm text-grafite-600">
          É o código impresso no livro. Quem cria a academia com ele ganha o teste estendido. Deixe os dias em
          branco para usar o padrão do livro, e o limite em branco para não ter limite.
        </p>
        <form onSubmit={criar} className="grid gap-3 sm:grid-cols-4">
          <Campo
            id="c-codigo"
            rotulo="Código"
            value={novo.codigo}
            onChange={(e) => setNovo({ ...novo, codigo: e.target.value.toUpperCase() })}
            required
            minLength={4}
          />
          <Campo id="c-desc" rotulo="Para que é" value={novo.descricao} onChange={(e) => setNovo({ ...novo, descricao: e.target.value })} />
          <Campo id="c-dias" rotulo="Dias de teste" type="number" min={1} value={novo.dias} onChange={(e) => setNovo({ ...novo, dias: e.target.value })} />
          <Campo id="c-usos" rotulo="Limite de usos" type="number" min={1} value={novo.usos} onChange={(e) => setNovo({ ...novo, usos: e.target.value })} />
          <div className="sm:col-span-4">
            <Botao type="submit">
              <Plus className="h-4 w-4" aria-hidden="true" /> Criar código
            </Botao>
          </div>
        </form>
      </Cartao>

      <Cartao titulo={`Códigos (${lista?.length ?? 0})`}>
        {lista === null ? (
          <p className="text-sm text-grafite-600">Carregando…</p>
        ) : lista.length === 0 ? (
          <p className="text-sm text-grafite-600">Nenhum código ainda.</p>
        ) : (
          <ul className="divide-y divide-grafite-200">
            {lista.map((c) => (
              <li key={c.codigo} className="py-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="font-mono text-lg font-bold">{c.codigo}</p>
                    <p className="text-sm text-grafite-600">
                      {c.descricao ?? 'Sem descrição'} · {c.dias_teste ? `${c.dias_teste} dias` : 'dias padrão'} ·{' '}
                      {c.usos} uso(s)
                      {c.usos_max ? ` de ${c.usos_max}` : ''} · {c.academias} academia(s) · criado em{' '}
                      {dataCurta(c.criado_em)}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <Botao variante="fantasma" onClick={() => setQr(qr === c.codigo ? null : c.codigo)}>
                      <QrCode className="h-4 w-4" aria-hidden="true" /> QR para o livro
                    </Botao>
                    <Botao variante={c.ativo ? 'fantasma' : 'secundario'} onClick={() => void virar(c)}>
                      {c.ativo ? 'Desativar' : 'Reativar'}
                    </Botao>
                  </div>
                </div>
                {qr === c.codigo && (
                  <div className="mt-3 flex flex-wrap items-center gap-4 rounded-xl bg-grafite-50 p-4">
                    <QrDesenho valor={linkDe(c.codigo)} tamanho={180} />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold">Este é o QR que vai impresso no livro.</p>
                      <p className="break-all text-xs text-grafite-600">{linkDe(c.codigo)}</p>
                      <p className="mt-2 text-sm text-grafite-600">
                        O leitor aponta a câmera, cai na tela de criar conta com o código já preenchido e ganha{' '}
                        {c.dias_teste ? `${c.dias_teste} dias de teste` : 'os dias padrão de teste'}.
                      </p>
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Cartao>
    </div>
  );
}
