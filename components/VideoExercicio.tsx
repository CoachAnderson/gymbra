import { useRef, useState } from 'react';
import { Trash2, Upload, Video } from 'lucide-react';
import { supabase } from '../lib/supabase';
import type { Exercicio } from '../lib/tipos';
import { Aviso, Botao } from './ui';

const LIMITE_MB = 50;
const TIPOS = ['video/mp4', 'video/quicktime', 'video/webm'];

export function urlDoVideo(path: string | null) {
  if (!path) return null;
  return supabase.storage.from('exercicios').getPublicUrl(path).data.publicUrl;
}

/** Vídeo da execução gravado pela própria academia. */
export function VideoExercicio({ exercicio, podeEnviar, aoMudar }: { exercicio: Exercicio; podeEnviar: boolean; aoMudar: () => void }) {
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);
  const campo = useRef<HTMLInputElement>(null);
  const url = urlDoVideo(exercicio.video_path);

  async function enviar(arquivo: File) {
    setErro('');
    if (!TIPOS.includes(arquivo.type)) return setErro('Envie um vídeo em MP4, MOV ou WEBM.');
    if (arquivo.size > LIMITE_MB * 1024 * 1024) return setErro(`O vídeo tem ${(arquivo.size / 1048576).toFixed(0)} MB. O limite é ${LIMITE_MB} MB — grave uns 15 segundos.`);
    setEnviando(true);
    const extensao = arquivo.name.split('.').pop()?.toLowerCase() || 'mp4';
    const caminho = `${exercicio.academia_id}/${exercicio.id}.${extensao}`;
    const { error } = await supabase.storage.from('exercicios').upload(caminho, arquivo, { upsert: true, contentType: arquivo.type });
    if (error) {
      setEnviando(false);
      return setErro(/bucket/i.test(error.message) ? 'O espaço de vídeos ainda não foi criado no Supabase. Rode a migração 0008.' : error.message);
    }
    const { error: erroBanco } = await supabase.from('exercicios').update({ video_path: caminho }).eq('id', exercicio.id);
    setEnviando(false);
    if (erroBanco) return setErro(erroBanco.message);
    aoMudar();
  }

  async function remover() {
    if (!exercicio.video_path || !window.confirm('Apagar o vídeo deste exercício?')) return;
    await supabase.storage.from('exercicios').remove([exercicio.video_path]);
    await supabase.from('exercicios').update({ video_path: null }).eq('id', exercicio.id);
    aoMudar();
  }

  return (
    <div className="flex flex-col gap-2">
      {url ? (
        <>
          <video src={url} controls playsInline className="w-full max-w-sm rounded-xl bg-black" />
          {podeEnviar && (
            <div className="flex flex-wrap gap-2">
              <Botao variante="secundario" carregando={enviando} onClick={() => campo.current?.click()}>
                <Upload className="h-4 w-4" aria-hidden="true" /> Trocar vídeo
              </Botao>
              <Botao variante="fantasma" onClick={() => void remover()}>
                <Trash2 className="h-4 w-4" aria-hidden="true" /> Apagar
              </Botao>
            </div>
          )}
        </>
      ) : podeEnviar ? (
        <>
          <Botao variante="secundario" carregando={enviando} onClick={() => campo.current?.click()}>
            <Video className="h-4 w-4" aria-hidden="true" /> Enviar vídeo da execução
          </Botao>
          <p className="text-xs text-grafite-600">
            Grave um professor fazendo o movimento, de 10 a 20 segundos, celular na horizontal. Até {LIMITE_MB} MB.
          </p>
        </>
      ) : null}
      <input
        ref={campo}
        type="file"
        accept="video/mp4,video/quicktime,video/webm"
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
