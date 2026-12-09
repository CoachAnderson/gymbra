import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { SessaoProvider } from './contexts/Sessao';
import { supabaseConfigurado } from './lib/supabase';
import { LayoutApp, RotaComAcademia, RotaPrivada, TelaAuth } from './components/Layout';
import { Aviso } from './components/ui';
import { CriarConta, Entrar, EsqueciSenha, RedefinirSenha } from './pages/Auth';
import { AceitarConvite, Comecar } from './pages/Comecar';
import { Precos } from './pages/Precos';
import { Painel } from './pages/Painel';
import { AcademiaPage } from './pages/AcademiaPage';
import { Importar } from './pages/academia/Importar';
import { Equipe } from './pages/Equipe';
import { EquipeLayout } from './pages/equipe/EquipeLayout';
import { Escala } from './pages/equipe/Escala';
import { Desempenho } from './pages/equipe/Desempenho';
import { Carreira } from './pages/equipe/Carreira';
import { Indicadores } from './pages/Indicadores';
import { Assistente } from './pages/Assistente';
import { Plataforma } from './pages/Plataforma';
import { PlataformaLayout } from './pages/plataforma/PlataformaLayout';
import { Academias } from './pages/plataforma/Academias';
import { Codigos } from './pages/plataforma/Codigos';
import { Ajustes } from './pages/plataforma/Ajustes';
import { Precos as PrecosPlataforma } from './pages/plataforma/Precos';
import { Faturas } from './pages/plataforma/Faturas';
import { Assinatura } from './pages/Assinatura';
import { Planos } from './pages/Planos';
import { Alunos } from './pages/Alunos';
import { AlunoForm } from './pages/AlunoForm';
import { AlunoFicha } from './pages/AlunoFicha';
import { ContratoPublico } from './pages/ContratoPublico';
import { PagamentoConcluido } from './pages/PagamentoConcluido';
import { FinanceiroLayout } from './pages/financeiro/FinanceiroLayout';
import { Cobrancas } from './pages/financeiro/Cobrancas';
import { Regua } from './pages/financeiro/Regua';
import { Caixa } from './pages/financeiro/Caixa';
import { Contas } from './pages/financeiro/Contas';
import { Relatorio } from './pages/financeiro/Relatorio';
import { Configuracoes } from './pages/financeiro/Configuracoes';
import { Cashback } from './pages/financeiro/Cashback';
import { NotaFiscal } from './pages/financeiro/NotaFiscal';
import { LojaLayout } from './pages/loja/LojaLayout';
import { Pdv } from './pages/loja/Pdv';
import { Produtos } from './pages/loja/Produtos';
import { Vendas } from './pages/loja/Vendas';
import { RelatorioLoja } from './pages/loja/RelatorioLoja';
import { AcessoLayout } from './pages/acesso/AcessoLayout';
import { Hoje } from './pages/acesso/Hoje';
import { Frequencia } from './pages/acesso/Frequencia';
import { Catracas } from './pages/acesso/Catracas';
import { Regras } from './pages/acesso/Regras';
import { Parceiros } from './pages/acesso/Parceiros';
import { CheckinParceiro } from './pages/acesso/CheckinParceiro';
import { Carteirinha } from './pages/Carteirinha';
import { CrmLayout } from './pages/crm/CrmLayout';
import { Funil } from './pages/crm/Funil';
import { Oportunidade } from './pages/crm/Oportunidade';
import { Experimentais } from './pages/crm/Experimentais';
import { Parcerias } from './pages/crm/Parcerias';
import { Coach } from './pages/crm/Coach';
import { RelatorioVendas } from './pages/crm/RelatorioVendas';
import { TreinosLayout } from './pages/treinos/TreinosLayout';
import { Pendencias } from './pages/treinos/Pendencias';
import { Exercicios } from './pages/treinos/Exercicios';
import { Modelos } from './pages/treinos/Modelos';
import { AulasLayout } from './pages/aulas/AulasLayout';
import { AulasHoje } from './pages/aulas/AulasHoje';
import { Grade } from './pages/aulas/Grade';
import { Salas } from './pages/aulas/Salas';
import { Ocupacao } from './pages/aulas/Ocupacao';
import { Piscina } from './pages/areas/Piscina';
import { Kids } from './pages/areas/Kids';
import { Personais } from './pages/areas/Personais';
import { MeuDia } from './pages/MeuDia';
import { RetencaoLayout } from './pages/retencao/RetencaoLayout';
import { Radar } from './pages/retencao/Radar';
import { Avisos } from './pages/retencao/Avisos';
import { Noventa } from './pages/retencao/Noventa';
import { Nps } from './pages/retencao/Nps';
import { Mensagens } from './pages/retencao/Mensagens';
import { Desafios } from './pages/retencao/Desafios';
import { Tv } from './pages/Tv';
import { TelaTv } from './pages/TelaTv';
import { LayoutAluno } from './pages/meu/LayoutAluno';
import { Inicio } from './pages/meu/Inicio';
import { MeuTreino } from './pages/meu/MeuTreino';
import { MinhaAgenda } from './pages/meu/MinhaAgenda';
import { MeusPagamentos } from './pages/meu/MeusPagamentos';
import { MeusDesafios } from './pages/meu/MeusDesafios';
import { MeuCheckin } from './pages/meu/MeuCheckin';
import { MeuCashback } from './pages/meu/MeuCashback';
import { TreinoAluno } from './pages/aluno/Treino';
import { AvaliacaoAluno } from './pages/aluno/Avaliacao';
import { AnamneseAluno } from './pages/aluno/Anamnese';

export default function App() {
  if (!supabaseConfigurado) {
    return (
      <TelaAuth titulo="Configuração pendente">
        <Aviso tipo="erro">
          Defina VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY no arquivo .env.local (veja .env.example) e reinicie o servidor.
        </Aviso>
      </TelaAuth>
    );
  }

  return (
    <BrowserRouter>
      <SessaoProvider>
        <Routes>
          <Route path="/" element={<Navigate to="/app" replace />} />
          <Route path="/entrar" element={<Entrar />} />
          <Route path="/precos" element={<Precos />} />
          <Route path="/criar-conta" element={<CriarConta />} />
          <Route path="/esqueci-senha" element={<EsqueciSenha />} />
          <Route path="/redefinir-senha" element={<RedefinirSenha />} />
          <Route path="/convite/:token" element={<AceitarConvite />} />
          <Route path="/contrato/:token" element={<ContratoPublico />} />
          <Route path="/pagamento-concluido" element={<PagamentoConcluido />} />
          <Route path="/carteirinha/:token" element={<Carteirinha />} />
          <Route path="/tv/:token" element={<TelaTv />} />
          <Route element={<RotaPrivada />}>
            <Route path="/comecar" element={<Comecar />} />
            <Route path="/plataforma" element={<PlataformaLayout />}>
              <Route index element={<Plataforma />} />
              <Route path="academias" element={<Academias />} />
              <Route path="codigos" element={<Codigos />} />
              <Route path="ajustes" element={<Ajustes />} />
              <Route path="precos" element={<PrecosPlataforma />} />
              <Route path="faturas" element={<Faturas />} />
            </Route>
            <Route path="/meu" element={<LayoutAluno />}>
              <Route index element={<Inicio />} />
              <Route path="treino" element={<MeuTreino />} />
              <Route path="agenda" element={<MinhaAgenda />} />
              <Route path="pagamentos" element={<MeusPagamentos />} />
              <Route path="desafios" element={<MeusDesafios />} />
              <Route path="carteirinha" element={<MeuCheckin />} />
              <Route path="cashback" element={<MeuCashback />} />
            </Route>
            <Route element={<RotaComAcademia />}>
              <Route path="/app" element={<LayoutApp />}>
                <Route index element={<Painel />} />
                <Route path="meu-dia" element={<MeuDia />} />
                <Route path="indicadores" element={<Indicadores />} />
                <Route path="assistente" element={<Assistente />} />
                <Route path="retencao" element={<RetencaoLayout />}>
                  <Route index element={<Radar />} />
                  <Route path="avisos" element={<Avisos />} />
                  <Route path="90dias" element={<Noventa />} />
                  <Route path="nps" element={<Nps />} />
                  <Route path="mensagens" element={<Mensagens />} />
                  <Route path="desafios" element={<Desafios />} />
                </Route>
                <Route path="tv" element={<Tv />} />
                <Route path="alunos" element={<Alunos />} />
                <Route path="alunos/novo" element={<AlunoForm />} />
                <Route path="alunos/:id" element={<AlunoFicha />} />
                <Route path="alunos/:id/editar" element={<AlunoForm />} />
                <Route path="alunos/:id/treino" element={<TreinoAluno />} />
                <Route path="alunos/:id/avaliacao" element={<AvaliacaoAluno />} />
                <Route path="alunos/:id/anamnese" element={<AnamneseAluno />} />
                <Route path="treinos" element={<TreinosLayout />}>
                  <Route index element={<Pendencias />} />
                  <Route path="exercicios" element={<Exercicios />} />
                  <Route path="modelos" element={<Modelos />} />
                </Route>
                <Route path="aulas" element={<AulasLayout />}>
                  <Route index element={<AulasHoje />} />
                  <Route path="grade" element={<Grade />} />
                  <Route path="salas" element={<Salas />} />
                  <Route path="ocupacao" element={<Ocupacao />} />
                </Route>
                <Route path="piscina" element={<Piscina />} />
                <Route path="kids" element={<Kids />} />
                <Route path="personais" element={<Personais />} />
                <Route path="planos" element={<Planos />} />
                <Route path="vendas" element={<CrmLayout />}>
                  <Route index element={<Funil />} />
                  <Route path="experimentais" element={<Experimentais />} />
                  <Route path="coach" element={<Coach />} />
                  <Route path="parcerias" element={<Parcerias />} />
                  <Route path="relatorio" element={<RelatorioVendas />} />
                  <Route path=":id" element={<Oportunidade />} />
                </Route>
                <Route path="acesso" element={<AcessoLayout />}>
                  <Route index element={<Hoje />} />
                  <Route path="frequencia" element={<Frequencia />} />
                  <Route path="catracas" element={<Catracas />} />
                  <Route path="regras" element={<Regras />} />
                  <Route path="parceiros" element={<Parceiros />} />
                  <Route path="parceiro-checkin" element={<CheckinParceiro />} />
                </Route>
                <Route path="loja" element={<LojaLayout />}>
                  <Route index element={<Pdv />} />
                  <Route path="produtos" element={<Produtos />} />
                  <Route path="vendas" element={<Vendas />} />
                  <Route path="relatorio" element={<RelatorioLoja />} />
                </Route>
                <Route path="financeiro" element={<FinanceiroLayout />}>
                  <Route index element={<Cobrancas />} />
                  <Route path="regua" element={<Regua />} />
                  <Route path="caixa" element={<Caixa />} />
                  <Route path="contas" element={<Contas />} />
                  <Route path="relatorio" element={<Relatorio />} />
                  <Route path="configuracoes" element={<Configuracoes />} />
                  <Route path="cashback" element={<Cashback />} />
                  <Route path="nota-fiscal" element={<NotaFiscal />} />
                </Route>
                <Route path="academia" element={<AcademiaPage />} />
                <Route path="importar" element={<Importar />} />
                <Route path="equipe" element={<EquipeLayout />}>
                  <Route index element={<Equipe />} />
                  <Route path="escala" element={<Escala />} />
                  <Route path="desempenho" element={<Desempenho />} />
                  <Route path="carreira" element={<Carreira />} />
                </Route>
                <Route path="assinatura" element={<Assinatura />} />
              </Route>
            </Route>
          </Route>
          <Route path="*" element={<Navigate to="/app" replace />} />
        </Routes>
      </SessaoProvider>
    </BrowserRouter>
  );
}
