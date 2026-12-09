import { useCallback, useEffect, useRef, useState } from 'react';
import { ImageUp, Trash2 } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useSessao } from '../contexts/Sessao';
import { limparTimbre, urlDaLogo } from '../lib/pdf';
import { mensagemErro } from '../lib/util';
import { Aviso, Botao } from './ui';

const TIPOS = ['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'];
const LIMITE_MB = 2;

/** A logo que sai no cabeçalho do contrato, da ficha, do recibo e dos relatórios. */
export function LogoAcademia() {
  const { atual, podeGravar, recarregar } = useSessao();
  const academiaId = atual!.academia.id;
  const souDono = ['dono', 'coordenador'].includes(atual!.papel) && podeGravar;
  const [path, setPath] = useState<string | null>(atual!.academia.logo_path ?? null);
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);
  const campo = useRef<HTMLInputElement>(null);

  const sincronizar = useCallback(() => setPath(atual!.academia.logo_path ?? null), [atual]);
  useEffect(() => sincronizar(), [sincronizar]);

  async function enviar(arquivo: File) {
    setErro('');
    if (!TIPOS.includes(arquivo.type)) return setErro('Envie um PNG, JPG, WEBP ou SVG.');
    if (arquivo.size > LIMITE_MB * 1024 * 1024) return setErro(`A imagem tem que ter até ${LIMITE_MB} MB.`);
    setEnviando(true);
    const extensao = arquivo.name.split('.').pop()?.toLowerCase() || 'png';
    const caminho = `${academiaId}/logo.${extensao}`;
    const { error } = await supabase.storage.from('marca').upload(caminho, arquivo, {
      upsert: true,
      contentType: arquivo.type,
      cacheControl: '60',
    });
    if (error) {
      setEnviando(false);
      return setErro(/bucket/i.test(error.message) ? 'O espaço da marca ainda não foi criado no Supabase. Rode a migração 0013.' : error.message);
    }
    const { error: e2 } = await supabase.from('academias').update({ logo_path: caminho }).eq('id', academiaId);
    setEnviando(false);
    if (e2) return setErro(mensagemErro(e2));
    limparTimbre(academiaId);
    setPath(caminho);
    await recarregar();
  }

  async function remover() {
    if (!path || !window.confirm('Tirar a logo dos documentos?')) return;
    await supabase.storage.from('marca').remove([path]);
    await supabase.from('academias').update({ logo_path: null }).eq('id', academiaId);
    limparTimbre(academiaId);
    setPath(null);
    await recarregar();
  }

  const url = urlDaLogo(path);

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-grafite-600">
        Ela aparece no alto do contrato, da ficha de treino, do recibo e de todos os relatórios em PDF. Use uma
        imagem com fundo transparente, deitada, de uns 400 por 150 pontos.
      </p>
      {url ? (
        <div className="flex flex-wrap items-center gap-4">
          <div className="rounded-xl border border-grafite-200 bg-white p-3">
            <img src={url} alt={`Logo de ${atual!.academia.nome}`} className="h-16 w-auto max-w-56 object-contain" />
          </div>
          {souDono && (
            <div className="flex gap-2">
              <Botao variante="secundario" carregando={enviando} onClick={() => campo.current?.click()}>
                <ImageUp className="h-4 w-4" aria-hidden="true" /> Trocar
              </Botao>
              <Botao variante="fantasma" onClick={() => void remover()}>
                <Trash2 className="h-4 w-4" aria-hidden="true" /> Tirar
              </Botao>
            </div>
          )}
        </div>
      ) : souDono ? (
        <div>
          <Botao variante="secundario" carregando={enviando} onClick={() => campo.current?.click()}>
            <ImageUp className="h-4 w-4" aria-hidden="true" /> Enviar a logo
          </Botao>
        </div>
      ) : (
        <p className="text-sm text-grafite-600">Nenhuma logo enviada.</p>
      )}
      <input
        ref={campo}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/svg+xml"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) void enviar(f);
        }}
      />
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
    </div>
  );
}
