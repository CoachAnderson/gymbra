export type Papel = 'dono' | 'coordenador' | 'professor' | 'recepcao';
export type StatusAssinatura = 'teste' | 'ativa' | 'inadimplente' | 'cancelada';

export interface Academia {
  id: string;
  nome: string;
  cnpj: string | null;
  telefone: string | null;
  email: string | null;
  cidade: string | null;
  uf: string | null;
  status: StatusAssinatura;
  teste_ate: string;
  codigo_livro: string | null;
  criado_em: string;
  multa_atraso_pct: number;
  juros_mes_pct: number;
  chave_pix: string | null;
  pago_ate: string | null;
  mp_assinatura_status: string | null;
  bloqueio_dias_atraso: number;
  bloquear_sem_matricula: boolean;
  cobrar_limite_semanal: boolean;
  exigir_liberacao_medica: boolean;
  areas: Area[];
  custo_fixo_mensal: number;
  logo_path: string | null;
  endereco: string | null;
  bairro: string | null;
  cep: string | null;
  site: string | null;
  rodape_documentos: string | null;
  cashback_ativo: boolean;
  cashback_por_treino: number;
  cashback_teto_mes: number;
  cashback_validade_dias: number;
  cashback_minimo_resgate: number;
}

export interface Unidade {
  id: string;
  academia_id: string;
  nome: string;
  endereco: string | null;
  cidade: string | null;
  uf: string | null;
  telefone: string | null;
  ativa: boolean;
}

export interface Perfil {
  id: string;
  nome: string;
  email: string;
  telefone: string | null;
}

export interface Membro {
  academia_id: string;
  usuario_id: string;
  papel: Papel;
  ativo: boolean;
  criado_em: string;
  perfil?: Perfil | null;
}

export interface Convite {
  id: string;
  academia_id: string;
  email: string;
  papel: Papel;
  token: string;
  criado_em: string;
  expira_em: string;
  aceito_em: string | null;
}

export interface MinhaAcademia {
  papel: Papel;
  academia: Academia;
}

export const NOMES_PAPEL: Record<Papel, string> = {
  dono: 'Dono',
  coordenador: 'Coordenador',
  professor: 'Professor',
  recepcao: 'Recepção',
};

export const DESCRICAO_PAPEL: Record<Papel, string> = {
  dono: 'Acesso total, inclusive assinatura e papéis da equipe',
  coordenador: 'Gerencia unidades e convida professores e recepção',
  professor: 'Acompanha alunos, treinos e aulas',
  recepcao: 'Atende visitantes, matrículas e pagamentos',
};

export const UFS = [
  'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA',
  'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO',
];

// ---------------------------------------------------------------- Fase 2
export type Area = 'musculacao' | 'coletivas' | 'aquatica' | 'grupos_especiais' | 'espaco_kids' | 'personal' | 'outros';
export type StatusMatricula = 'ativa' | 'trancada' | 'cancelada';
export type Situacao = 'ativo' | 'vencido' | 'trancado' | 'cancelado' | 'sem_matricula';
export type MotivoCancelamento =
  | 'financeiro' | 'mudanca' | 'saude' | 'falta_tempo' | 'insatisfacao' | 'lesao' | 'outra_academia' | 'viagem' | 'outro';

export const NOMES_AREA: Record<Area, string> = {
  musculacao: 'Musculação',
  coletivas: 'Aulas coletivas',
  aquatica: 'Natação e hidro',
  grupos_especiais: 'Grupos especiais',
  espaco_kids: 'Espaço kids',
  personal: 'Personal',
  outros: 'Outros',
};

export const NOMES_SITUACAO: Record<Situacao, string> = {
  ativo: 'Ativo',
  vencido: 'Vencido',
  trancado: 'Trancado',
  cancelado: 'Cancelado',
  sem_matricula: 'Sem matrícula',
};

export const NOMES_MOTIVO: Record<MotivoCancelamento, string> = {
  financeiro: 'Questão financeira',
  mudanca: 'Mudança de cidade',
  saude: 'Problema de saúde',
  falta_tempo: 'Falta de tempo',
  insatisfacao: 'Insatisfação com a academia',
  lesao: 'Lesão',
  outra_academia: 'Foi para outra academia',
  viagem: 'Viagem',
  outro: 'Outro motivo',
};

/** Alternativas a oferecer antes de cancelar (Cap. 25 do livro). */
export const ALTERNATIVA_MOTIVO: Partial<Record<MotivoCancelamento, string>> = {
  financeiro: 'Ofereça um plano mais longo com mensalidade menor ou um plano com menos áreas.',
  saude: 'Ofereça o trancamento até a liberação médica, ou uma turma de grupos especiais.',
  lesao: 'Ofereça o trancamento durante a recuperação, ou treino adaptado com liberação médica.',
  falta_tempo: 'Mostre treinos de 30 a 40 minutos e horários alternativos da grade.',
  viagem: 'Ofereça o trancamento pelo período da viagem.',
  insatisfacao: 'Pergunte o que aconteceu, registre e chame o coordenador antes de concluir.',
};

export interface Plano {
  id: string;
  academia_id: string;
  nome: string;
  descricao: string | null;
  areas: Area[];
  duracao_meses: number;
  valor_total: number;
  taxa_matricula: number;
  vezes_por_semana: number | null;
  permite_trancamento: boolean;
  dias_max_trancamento: number;
  multa_cancelamento_pct: number;
  ativo: boolean;
}

export interface Aluno {
  id: string;
  academia_id: string;
  unidade_id: string | null;
  nome: string;
  cpf: string | null;
  data_nascimento: string | null;
  sexo: string | null;
  telefone: string | null;
  email: string | null;
  cep: string | null;
  logradouro: string | null;
  numero: string | null;
  complemento: string | null;
  bairro: string | null;
  cidade: string | null;
  uf: string | null;
  contato_emergencia_nome: string | null;
  contato_emergencia_tel: string | null;
  responsavel_nome: string | null;
  responsavel_cpf: string | null;
  responsavel_telefone: string | null;
  objetivo: string | null;
  como_conheceu: string | null;
  observacoes: string | null;
  etiquetas: string[];
  consentimento_lgpd_em: string | null;
  autoriza_imagem: boolean;
  liberacao_medica_ate: string | null;
  parceria_id: string | null;
  indicado_por: string | null;
  acesso_bloqueado: boolean;
  motivo_bloqueio: string | null;
  criado_em: string;
}

export interface AlunoLista extends Aluno {
  matricula_id: string | null;
  plano_atual: string | null;
  vence_em: string | null;
  situacao: Situacao;
  cobrancas_atrasadas: number;
  valor_em_atraso: number;
}

export interface Matricula {
  id: string;
  aluno_id: string;
  plano_id: string;
  unidade_id: string | null;
  plano_nome: string;
  areas: Area[];
  duracao_meses: number;
  data_inicio: string;
  data_fim: string;
  valor_total: number;
  desconto: number;
  valor_matricula: number;
  dia_vencimento: number;
  status: StatusMatricula;
  contrato_token: string;
  contrato_assinado_em: string | null;
  assinatura_nome: string | null;
  cancelada_em: string | null;
  motivo_cancelamento: MotivoCancelamento | null;
  detalhe_cancelamento: string | null;
  multa_cancelamento: number | null;
  criado_em: string;
  mp_preapproval_id: string | null;
  debito_automatico: 'pendente' | 'ativo' | 'pausado' | 'cancelado' | null;
  debito_link: string | null;
}

export interface Trancamento {
  id: string;
  matricula_id: string;
  inicio: string;
  fim_previsto: string;
  fim_real: string | null;
  motivo: string | null;
}

// ---------------------------------------------------------------------------
// Fase 3 — Financeiro
// ---------------------------------------------------------------------------
export type TipoCobranca = 'mensalidade' | 'matricula' | 'multa' | 'avulsa';
export type StatusCobranca = 'aberta' | 'paga' | 'cancelada';
export type FormaPagamento = 'dinheiro' | 'pix' | 'cartao_credito' | 'cartao_debito' | 'boleto' | 'transferencia' | 'mercado_pago';
export type SituacaoCobranca = 'paga' | 'cancelada' | 'atrasada' | 'vence_hoje' | 'a_vencer';
export type CentroCusto = Area | 'geral';

export const NOMES_FORMA: Record<FormaPagamento, string> = {
  dinheiro: 'Dinheiro',
  pix: 'Pix',
  cartao_credito: 'Cartão de crédito',
  cartao_debito: 'Cartão de débito',
  boleto: 'Boleto',
  transferencia: 'Transferência',
  mercado_pago: 'Mercado Pago',
};

export const NOMES_TIPO_COBRANCA: Record<TipoCobranca, string> = {
  mensalidade: 'Mensalidade',
  matricula: 'Matrícula',
  multa: 'Multa',
  avulsa: 'Avulsa',
};

export const NOMES_SITUACAO_COBRANCA: Record<SituacaoCobranca, string> = {
  paga: 'Paga',
  cancelada: 'Cancelada',
  atrasada: 'Atrasada',
  vence_hoje: 'Vence hoje',
  a_vencer: 'A vencer',
};

export const NOMES_CENTRO: Record<CentroCusto, string> = { ...NOMES_AREA, geral: 'Geral / administrativo' };

export const CATEGORIAS_DESPESA = [
  'Aluguel', 'Salários', 'Comissões', 'Encargos e impostos', 'Energia', 'Água', 'Internet e telefone', 'Manutenção de equipamentos',
  'Produtos de limpeza', 'Tratamento da piscina', 'Marketing', 'Sistemas', 'Contabilidade', 'Material de aula', 'Outros',
];
export const CATEGORIAS_RECEITA = ['Cantina', 'Loja / roupas', 'Suplementos', 'Diária / aula avulsa', 'Avaliação física', 'Eventos', 'Patrocínio / anúncios', 'Outros'];

export interface Cobranca {
  id: string;
  academia_id: string;
  unidade_id: string | null;
  aluno_id: string;
  matricula_id: string | null;
  tipo: TipoCobranca;
  descricao: string;
  parcela: number | null;
  total_parcelas: number | null;
  competencia: string | null;
  vencimento: string;
  valor: number;
  areas: Area[];
  status: StatusCobranca;
  pago_em: string | null;
  valor_pago: number | null;
  forma: FormaPagamento | null;
  observacao: string | null;
  cancelada_em: string | null;
  motivo_cancelamento: string | null;
  mp_payment_id: string | null;
  link_pagamento: string | null;
  pix_copia_cola: string | null;
  pix_qr_base64: string | null;
  pix_expira_em: string | null;
  // da view v_cobrancas
  aluno_nome: string;
  aluno_telefone: string | null;
  aluno_email: string | null;
  responsavel_nome: string | null;
  responsavel_telefone: string | null;
  valor_atualizado: number;
  dias_atraso: number;
  situacao: SituacaoCobranca;
  ultimo_contato: string | null;
}

export interface Lancamento {
  id: string;
  academia_id: string;
  unidade_id: string | null;
  data: string;
  tipo: 'entrada' | 'saida';
  valor: number;
  forma: FormaPagamento;
  centro_custo: Area | null;
  categoria: string;
  descricao: string | null;
  cobranca_id: string | null;
  conta_id: string | null;
  criado_em: string;
  estornado_em: string | null;
}

export interface ContaPagar {
  id: string;
  academia_id: string;
  unidade_id: string | null;
  descricao: string;
  fornecedor: string | null;
  categoria: string;
  centro_custo: Area | null;
  vencimento: string;
  valor: number;
  status: 'aberta' | 'paga' | 'cancelada';
  pago_em: string | null;
  valor_pago: number | null;
  forma: FormaPagamento | null;
  repetir_mensal: boolean;
  observacao: string | null;
}

export interface FechamentoCaixa {
  id: string;
  data: string;
  troco_inicial: number;
  dinheiro_esperado: number;
  dinheiro_contado: number;
  diferenca: number;
  total_entradas: number;
  total_saidas: number;
  observacao: string | null;
  fechado_em: string;
}

export interface RelatorioFinanceiro {
  entradas: number;
  saidas: number;
  previsto: number;
  previsto_recebido: number;
  previsto_atrasado: number;
  atrasado_total: number;
  alunos_em_atraso: number;
  alunos_pagantes: number;
  receita_mensalidades: number;
  centros: { centro: CentroCusto; entradas: number; saidas: number }[];
  categorias: { categoria: string; tipo: 'entrada' | 'saida'; valor: number }[];
  formas: { forma: FormaPagamento; valor: number }[];
}

// ---------------------------------------------------------------------------
// Fase 4 — Loja e estoque
// ---------------------------------------------------------------------------
export type TipoMovimento = 'entrada' | 'venda' | 'ajuste' | 'devolucao' | 'perda';
export type PagamentoVenda = 'paga' | 'a_receber' | 'cancelada';

export const NOMES_MOVIMENTO: Record<TipoMovimento, string> = {
  entrada: 'Entrada',
  venda: 'Venda',
  ajuste: 'Ajuste',
  devolucao: 'Devolução',
  perda: 'Baixa',
};

export const CATEGORIAS_PRODUTO = [
  'Suplementos', 'Bebidas', 'Barras e snacks', 'Roupas', 'Acessórios', 'Higiene', 'Serviços', 'Outros',
];

export const UNIDADES_PRODUTO = ['un', 'kg', 'g', 'L', 'ml', 'cx', 'par', 'dose'];

export interface Produto {
  id: string;
  academia_id: string;
  nome: string;
  descricao: string | null;
  categoria: string;
  codigo_barras: string | null;
  unidade: string;
  preco_venda: number;
  custo_medio: number;
  estoque: number;
  estoque_minimo: number;
  controla_estoque: boolean;
  centro_custo: Area | null;
  ativo: boolean;
  criado_em: string;
}

export interface MovimentoEstoque {
  id: string;
  produto_id: string;
  tipo: TipoMovimento;
  quantidade: number;
  custo_unitario: number | null;
  saldo_depois: number;
  venda_id: string | null;
  motivo: string | null;
  criado_em: string;
}

export interface ItemVenda {
  id: string;
  venda_id: string;
  produto_id: string | null;
  nome: string;
  quantidade: number;
  preco_unitario: number;
  custo_unitario: number;
  centro_custo: Area | null;
  total: number;
}

export interface Venda {
  id: string;
  academia_id: string;
  numero: number;
  aluno_id: string | null;
  cliente_nome: string | null;
  data: string;
  subtotal: number;
  desconto: number;
  total: number;
  custo_total: number;
  forma: FormaPagamento | null;
  cobranca_id: string | null;
  status: 'concluida' | 'cancelada';
  cancelada_em: string | null;
  motivo_cancelamento: string | null;
  observacao: string | null;
  criado_em: string;
  // da view v_vendas
  comprador: string;
  aluno_telefone: string | null;
  lucro: number;
  itens: string | null;
  pagamento: PagamentoVenda;
}

export interface ItemCarrinho {
  produto: Produto;
  quantidade: number;
  preco: number;
}

export interface RelatorioLoja {
  faturamento: number;
  custo: number;
  lucro: number;
  vendas: number;
  ticket_medio: number;
  a_receber: number;
  itens: { nome: string; quantidade: number; valor: number; lucro: number }[];
  categorias: { categoria: string; valor: number }[];
  estoque_valor: number;
  estoque_baixo: number;
}

// ---------------------------------------------------------------------------
// Fase 5 — Acesso e frequência
// ---------------------------------------------------------------------------
export type Fabricante = 'control_id' | 'henry' | 'topdata' | 'intelbras' | 'hikvision' | 'zkteco' | 'outro';
export type Sentido = 'entrada' | 'saida';
export type OrigemAcesso = 'catraca' | 'qrcode' | 'recepcao' | 'app';
export type TipoCredencial = 'qrcode' | 'cartao' | 'biometria' | 'facial' | 'pin';
export type MotivoAcesso =
  | 'liberado' | 'liberacao_manual' | 'sem_matricula' | 'matricula_trancada' | 'matricula_vencida'
  | 'inadimplente' | 'limite_semanal' | 'liberacao_medica' | 'credencial_invalida' | 'aluno_inativo';

export const NOMES_FABRICANTE: Record<Fabricante, string> = {
  control_id: 'Control iD',
  henry: 'Henry',
  topdata: 'Topdata',
  intelbras: 'Intelbras',
  hikvision: 'Hikvision',
  zkteco: 'ZKTeco',
  outro: 'Outro',
};

// Fabricantes cuja Ponte de Acesso já conversa com o equipamento. Nos outros a
// catraca funciona no modo online (quem decide é a ponte) ou pelo QR Code.
export const FABRICANTES_COM_DRIVER: Fabricante[] = ['control_id', 'hikvision', 'henry', 'topdata'];

export const NOMES_MOTIVO_ACESSO: Record<MotivoAcesso, string> = {
  liberado: 'Liberado',
  liberacao_manual: 'Liberado pela recepção',
  sem_matricula: 'Sem matrícula',
  matricula_trancada: 'Matrícula trancada',
  matricula_vencida: 'Plano vencido',
  inadimplente: 'Pagamento em atraso',
  limite_semanal: 'Limite da semana',
  liberacao_medica: 'Liberação médica',
  credencial_invalida: 'Credencial não reconhecida',
  aluno_inativo: 'Acesso bloqueado',
};

export const NOMES_CREDENCIAL: Record<TipoCredencial, string> = {
  qrcode: 'QR Code',
  cartao: 'Cartão ou chaveiro',
  biometria: 'Digital',
  facial: 'Reconhecimento facial',
  pin: 'Senha numérica',
};

export interface Ponte {
  id: string;
  academia_id: string;
  unidade_id: string | null;
  nome: string;
  versao: string | null;
  ultimo_contato: string | null;
  ultima_sincronizacao: string | null;
  ativa: boolean;
  criada_em: string;
}

export interface Dispositivo {
  id: string;
  academia_id: string;
  ponte_id: string | null;
  unidade_id: string | null;
  nome: string;
  fabricante: Fabricante;
  modelo: string | null;
  endereco: string | null;
  sentido: Sentido | null;
  ativo: boolean;
  ultimo_contato: string | null;
}

export interface Credencial {
  id: string;
  aluno_id: string;
  tipo: TipoCredencial;
  valor: string;
  ativa: boolean;
  criada_em: string;
}

export interface Acesso {
  id: string;
  academia_id: string;
  aluno_id: string | null;
  dispositivo_id: string | null;
  momento: string;
  sentido: Sentido;
  liberado: boolean;
  motivo: MotivoAcesso;
  origem: OrigemAcesso;
  credencial: TipoCredencial | null;
  valor_lido: string | null;
  observacao: string | null;
  // da view v_acessos
  aluno_nome: string;
  aluno_telefone: string | null;
  dispositivo_nome: string | null;
  unidade_nome: string | null;
}

export interface SituacaoAcesso {
  liberado: boolean;
  motivo: MotivoAcesso;
  mensagem: string;
}

export interface FrequenciaResumo {
  entradas: number;
  barrados: number;
  alunos: number;
  media_dia: number;
  por_hora: { hora: number; entradas: number }[];
  por_dia_semana: { dia: number; entradas: number }[];
  por_dia: { data: string; entradas: number }[];
  motivos_barrados: { motivo: MotivoAcesso; vezes: number }[];
  sem_vir: number;
}

// ---------------------------------------------------------------------------
// Fase 6 — CRM e vendas
// ---------------------------------------------------------------------------
export type EtapaFunil = 'novo_contato' | 'visita_agendada' | 'visita_feita' | 'experimental' | 'proposta' | 'negociacao' | 'ganha' | 'perdida';
export type CanalContato = 'whatsapp' | 'ligacao' | 'presencial' | 'email' | 'instagram' | 'outro';
export type MotivoPerda = 'preco' | 'distancia' | 'horario' | 'foi_concorrente' | 'sem_interesse' | 'sem_resposta' | 'sem_tempo' | 'outro';
export type SituacaoOportunidade = 'fechada' | 'sem_retorno' | 'atrasada' | 'hoje' | 'em_dia';

export const ETAPAS: EtapaFunil[] = ['novo_contato', 'visita_agendada', 'visita_feita', 'experimental', 'proposta', 'negociacao'];

export const NOMES_ETAPA: Record<EtapaFunil, string> = {
  novo_contato: 'Novo contato',
  visita_agendada: 'Visita marcada',
  visita_feita: 'Conheceu a academia',
  experimental: 'Aula experimental',
  proposta: 'Proposta feita',
  negociacao: 'Negociando',
  ganha: 'Virou aluno',
  perdida: 'Perdida',
};

export const DICA_ETAPA: Record<EtapaFunil, string> = {
  novo_contato: 'Responda rápido: quem responde primeiro costuma fechar.',
  visita_agendada: 'Confirme no dia anterior para reduzir o furo.',
  visita_feita: 'Conheceu, mas não fechou: o retorno em 48 horas é o que converte.',
  experimental: 'Ligue no mesmo dia da aula, enquanto a sensação está fresca.',
  proposta: 'Proposta na mão tem prazo. Combine o dia da resposta.',
  negociacao: 'Entenda a objeção real antes de dar desconto.',
  ganha: '',
  perdida: '',
};

export const NOMES_CANAL: Record<CanalContato, string> = {
  whatsapp: 'WhatsApp',
  ligacao: 'Ligação',
  presencial: 'Presencial',
  email: 'E-mail',
  instagram: 'Instagram',
  outro: 'Outro',
};

export const NOMES_MOTIVO_PERDA: Record<MotivoPerda, string> = {
  preco: 'Achou caro',
  distancia: 'Distância',
  horario: 'Horário não bate',
  foi_concorrente: 'Foi para a concorrência',
  sem_interesse: 'Não tinha interesse real',
  sem_resposta: 'Sumiu, não respondeu',
  sem_tempo: 'Falta de tempo',
  outro: 'Outro',
};

export const ORIGENS_OPORTUNIDADE = [
  'Indicação de amigo', 'Instagram', 'Google', 'Passou na frente', 'Evento', 'Parceria / convênio', 'Livro / QR code', 'Outro',
];

export interface Oportunidade {
  id: string;
  academia_id: string;
  unidade_id: string | null;
  nome: string;
  telefone: string | null;
  email: string | null;
  etapa: EtapaFunil;
  origem: string | null;
  objetivo: string | null;
  areas: Area[];
  plano_id: string | null;
  valor_estimado: number | null;
  parceria_id: string | null;
  indicado_por: string | null;
  responsavel_id: string | null;
  proximo_contato: string | null;
  aluno_id: string | null;
  motivo_perda: MotivoPerda | null;
  detalhe_perda: string | null;
  fechada_em: string | null;
  observacoes: string | null;
  criada_em: string;
  // da view v_oportunidades
  plano_nome: string | null;
  parceria_nome: string | null;
  indicador_nome: string | null;
  responsavel_nome: string | null;
  ultimo_contato: string | null;
  contatos: number;
  experimental_marcada: string | null;
  situacao: SituacaoOportunidade;
}

export interface Interacao {
  id: string;
  oportunidade_id: string;
  canal: CanalContato;
  texto: string | null;
  etapa_depois: EtapaFunil | null;
  feito_em: string;
}

export interface Experimental {
  id: string;
  academia_id: string;
  oportunidade_id: string | null;
  aluno_id: string | null;
  nome: string;
  telefone: string | null;
  area: Area | null;
  quando: string;
  professor_id: string | null;
  compareceu: boolean | null;
  observacao: string | null;
}

export interface Parceria {
  id: string;
  academia_id: string;
  nome: string;
  tipo: string;
  contato_nome: string | null;
  contato_telefone: string | null;
  desconto_pct: number;
  validade: string | null;
  observacao: string | null;
  ativa: boolean;
}

export interface ItemRoteiro {
  id: string;
  academia_id: string;
  tipo: 'pergunta' | 'objecao';
  titulo: string;
  texto: string;
  ordem: number;
  ativo: boolean;
}

export interface RelatorioVendas {
  novas: number;
  ganhas: number;
  perdidas: number;
  conversao: number;
  abertas: number;
  atrasadas: number;
  valor_ganho: number;
  dias_para_fechar: number;
  por_etapa: { etapa: EtapaFunil; quantas: number }[];
  por_origem: { origem: string; novas: number; ganhas: number }[];
  por_responsavel: { nome: string; ganhas: number; perdidas: number }[];
  motivos_perda: { motivo: MotivoPerda; quantas: number }[];
  experimentais: number;
  experimentais_compareceu: number;
  indicacoes: number;
  indicacoes_ganhas: number;
}

// ---------------------------------------------------------------------------
// Fase 7 — Avaliação física e treinos
// ---------------------------------------------------------------------------
export type Protocolo = 'pollock3' | 'pollock7' | 'nenhum';
export type NivelTreino = 'iniciante' | 'intermediario' | 'avancado';
export type GrupoMuscular =
  | 'peito' | 'costas' | 'ombros' | 'biceps' | 'triceps' | 'antebraco' | 'abdomen' | 'lombar'
  | 'quadriceps' | 'posterior' | 'gluteos' | 'panturrilha' | 'corpo_todo' | 'cardio' | 'mobilidade';

export const NOMES_GRUPO: Record<GrupoMuscular, string> = {
  peito: 'Peito', costas: 'Costas', ombros: 'Ombros', biceps: 'Bíceps', triceps: 'Tríceps',
  antebraco: 'Antebraço', abdomen: 'Abdômen', lombar: 'Lombar', quadriceps: 'Quadríceps',
  posterior: 'Posterior de coxa', gluteos: 'Glúteos', panturrilha: 'Panturrilha',
  corpo_todo: 'Corpo todo', cardio: 'Cardio', mobilidade: 'Mobilidade',
};

export const NOMES_NIVEL: Record<NivelTreino, string> = {
  iniciante: 'Iniciante', intermediario: 'Intermediário', avancado: 'Avançado',
};

export const PERGUNTAS_PARQ: { campo: string; texto: string }[] = [
  { campo: 'parq1_coracao', texto: 'Algum médico já disse que você tem problema de coração e que só deve fazer atividade física sob orientação médica?' },
  { campo: 'parq2_dor_peito', texto: 'Você sente dor no peito quando faz atividade física?' },
  { campo: 'parq3_tontura', texto: 'Você já sentiu tontura, desmaio ou perda de consciência?' },
  { campo: 'parq4_osso_articulacao', texto: 'Você tem algum problema de osso ou articulação que possa piorar com a atividade física?' },
  { campo: 'parq5_remedio_pressao', texto: 'Você toma remédio para pressão ou para o coração?' },
  { campo: 'parq6_motivo_medico', texto: 'Algum médico já recomendou que você evitasse atividade física por outro motivo?' },
  { campo: 'parq7_outro', texto: 'Você sabe de algum outro motivo pelo qual não deva praticar atividade física?' },
];

export interface Anamnese {
  id: string;
  aluno_id: string;
  data: string;
  parq1_coracao: boolean;
  parq2_dor_peito: boolean;
  parq3_tontura: boolean;
  parq4_osso_articulacao: boolean;
  parq5_remedio_pressao: boolean;
  parq6_motivo_medico: boolean;
  parq7_outro: boolean;
  parq_detalhe: string | null;
  pratica_atividade: string | null;
  tempo_parado: string | null;
  lesoes: string | null;
  cirurgias: string | null;
  condicoes: string | null;
  medicamentos: string | null;
  fumante: boolean | null;
  sono_horas: number | null;
  alimentacao: string | null;
  objetivo: string | null;
  disponibilidade: string | null;
  observacoes: string | null;
}

export interface Avaliacao {
  id: string;
  academia_id: string;
  aluno_id: string;
  data: string;
  peso: number | null;
  altura_cm: number | null;
  p_pescoco: number | null; p_ombro: number | null; p_torax: number | null; p_cintura: number | null;
  p_abdomen: number | null; p_quadril: number | null; p_braco_d: number | null; p_braco_e: number | null;
  p_coxa_d: number | null; p_coxa_e: number | null; p_pant_d: number | null; p_pant_e: number | null;
  protocolo: Protocolo;
  d_triceps: number | null; d_subescapular: number | null; d_peitoral: number | null; d_axilar: number | null;
  d_suprailiaca: number | null; d_abdominal: number | null; d_coxa: number | null;
  gordura_pct: number | null;
  pa_sistolica: number | null; pa_diastolica: number | null; fc_repouso: number | null;
  flexoes: number | null; abdominais: number | null; flexibilidade_cm: number | null; vo2: number | null;
  observacoes: string | null;
  proxima_em: string | null;
  // da view
  aluno_nome: string;
  avaliador_nome: string | null;
  imc: number | null;
  imc_classificacao: string | null;
  massa_gorda: number | null;
  massa_magra: number | null;
  anterior_data: string | null;
  dif_peso: number | null;
  dif_gordura: number | null;
  dif_cintura: number | null;
}

export interface Exercicio {
  id: string;
  academia_id: string;
  nome: string;
  grupo: GrupoMuscular;
  equipamento: string | null;
  instrucoes: string | null;
  video_url: string | null;
  ilustracao: string | null;
  video_path: string | null;
  video_seg: number | null;
  foto_path: string | null;
  ativo: boolean;
}

export interface ModeloTreino {
  id: string;
  academia_id: string;
  nome: string;
  objetivo: string | null;
  nivel: NivelTreino;
  dias: string[];
  observacoes: string | null;
  ativo: boolean;
}

export interface ItemFicha {
  id: string;
  ficha_id: string | null;
  modelo_id: string | null;
  dia: string;
  ordem: number;
  exercicio_id: string | null;
  nome: string;
  series: number;
  repeticoes: string;
  carga: string | null;
  descanso_seg: number | null;
  metodo: string | null;
  observacao: string | null;
}

export interface Ficha {
  id: string;
  academia_id: string;
  aluno_id: string;
  nome: string;
  objetivo: string | null;
  nivel: NivelTreino;
  dias: string[];
  inicio: string;
  validade: string;
  observacoes: string | null;
  ativa: boolean;
  // da view
  aluno_nome: string;
  professor_nome: string | null;
  exercicios: number;
  vencida: boolean;
  dias_para_vencer: number;
}

export interface PendenciaTecnica {
  aluno_id: string;
  academia_id: string;
  nome: string;
  telefone: string | null;
  objetivo: string | null;
  plano_ate: string;
  ultima_avaliacao: string | null;
  avaliacao_prevista: string | null;
  sem_avaliacao: boolean;
  avaliacao_vencida: boolean;
  ficha_ate: string | null;
  sem_ficha: boolean;
  ficha_vencida: boolean;
  ultima_anamnese: string | null;
  sem_anamnese: boolean;
  liberacao_vencida: boolean;
}

export interface ResumoTecnico {
  alunos_ativos: number;
  sem_avaliacao: number;
  avaliacao_vencida: number;
  sem_ficha: number;
  ficha_vencida: number;
  sem_anamnese: number;
  liberacao_vencida: number;
}

// ---------------------------------------------------------------------------
// Fase 8 — aulas e áreas especiais
// ---------------------------------------------------------------------------
export type ModoAula = 'reserva' | 'turma_fixa';
export type StatusReserva = 'reservada' | 'fila' | 'presente' | 'falta' | 'cancelada';
export type StatusOcorrencia = 'prevista' | 'realizada' | 'cancelada';

export const NOMES_STATUS_RESERVA: Record<StatusReserva, string> = {
  reservada: 'Reservada',
  fila: 'Na fila',
  presente: 'Presente',
  falta: 'Faltou',
  cancelada: 'Cancelada',
};

export const DIAS_SEMANA = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];

export interface Sala {
  id: string;
  academia_id: string;
  nome: string;
  area: Area;
  capacidade: number;
  ativa: boolean;
}

export interface Aula {
  id: string;
  academia_id: string;
  nome: string;
  area: Area;
  sala_id: string | null;
  professor_id: string | null;
  dia_semana: number;
  hora: string;
  duracao_min: number;
  capacidade: number;
  modo: ModoAula;
  nivel: string | null;
  descricao: string | null;
  exige_liberacao: boolean;
  exige_afericao: boolean;
  abre_horas: number;
  fecha_min: number;
  inicio: string;
  fim: string | null;
  ativa: boolean;
}

export interface LinhaGrade {
  aula_id: string;
  data: string;
  nome: string;
  area: Area;
  sala: string | null;
  professor_id: string | null;
  professor: string | null;
  hora: string;
  duracao_min: number;
  modo: ModoAula;
  capacidade: number;
  ocupadas: number;
  fila: number;
  vagas: number;
  status: StatusOcorrencia;
  motivo: string | null;
  nivel: string | null;
  exige_liberacao: boolean;
  exige_afericao: boolean;
}

export interface Reserva {
  id: string;
  academia_id: string;
  aula_id: string;
  aluno_id: string;
  data: string;
  status: StatusReserva;
  posicao_fila: number | null;
  observacao: string | null;
  aula?: string;
  hora?: string;
  aluno?: string;
  telefone?: string | null;
  sala?: string | null;
  professor?: string | null;
}

export interface MatriculaTurma {
  id: string;
  academia_id: string;
  aula_id: string;
  aluno_id: string;
  nivel: string | null;
  desde: string;
  ate: string | null;
  ativa: boolean;
  observacao: string | null;
  aula?: string;
  hora?: string;
  dia_semana?: number;
  aluno?: string;
  telefone?: string | null;
}

export interface RegistroAgua {
  id: string;
  academia_id: string;
  sala_id: string | null;
  medido_em: string;
  ph: number | null;
  cloro: number | null;
  alcalinidade: number | null;
  temperatura: number | null;
  transparencia: string | null;
  dentro_do_padrao: boolean | null;
  acao: string | null;
}

export interface Crianca {
  id: string;
  academia_id: string;
  responsavel_id: string;
  nome: string;
  data_nascimento: string | null;
  alergias: string | null;
  cuidados: string | null;
  ativa: boolean;
}

export interface Autorizado {
  id: string;
  academia_id: string;
  crianca_id: string;
  nome: string;
  parentesco: string | null;
  documento: string | null;
  telefone: string | null;
}

export interface EstadaKids {
  id: string;
  academia_id: string;
  crianca_id: string;
  entrada: string;
  saida: string | null;
  deixada_por: string | null;
  retirada_por: string | null;
  observacao: string | null;
  crianca?: string;
  alergias?: string | null;
  cuidados?: string | null;
  responsavel?: string;
  responsavel_telefone?: string | null;
}

export interface Personal {
  id: string;
  academia_id: string;
  nome: string;
  cref: string | null;
  telefone: string | null;
  email: string | null;
  mensalidade: number;
  dia_vencimento: number | null;
  desde: string;
  ativo: boolean;
  observacao: string | null;
}

export interface LinhaOcupacao {
  aula_id: string;
  aula: string;
  area: Area;
  dia_semana: number;
  hora: string;
  professor: string | null;
  capacidade: number;
  encontros: number;
  cancelados: number;
  presencas: number;
  faltas: number;
  fila: number;
  ocupacao: number;
  decisao: string;
}

// ---------------------------------------------------------------------------
// Fase 10 — retenção e comunicação
// ---------------------------------------------------------------------------
export type ResultadoContato = 'falou' | 'sem_resposta' | 'voltou' | 'vai_voltar' | 'cancelou' | 'outro';

export const NOMES_RESULTADO: Record<ResultadoContato, string> = {
  falou: 'Falou com o aluno',
  sem_resposta: 'Não respondeu',
  voltou: 'Voltou a treinar',
  vai_voltar: 'Disse que volta',
  cancelou: 'Vai cancelar',
  outro: 'Outro',
};

export interface LinhaRadar {
  aluno_id: string;
  nome: string;
  telefone: string | null;
  risco: number;
  nivel: 'alto' | 'medio' | 'baixo';
  dias_sem_vir: number;
  media_semanal: number;
  faltas_marcadas: number;
  dias_em_atraso: number | null;
  ficha_vencida: boolean;
  avaliacao_vencida: boolean;
  plano_termina_em: number;
  nota_nps: number | null;
  ultimo_contato: string | null;
  motivos: string[];
  acao: string;
}

export interface TarefaAluno {
  id: string;
  academia_id: string;
  aluno_id: string;
  titulo: string;
  descricao: string | null;
  canal: CanalContato;
  prevista_para: string;
  feita_em: string | null;
  observacao: string | null;
  aluno?: string;
  telefone?: string | null;
  atrasada?: boolean;
  entrou_em?: string | null;
}

export interface ItemModelo90 {
  id: string;
  academia_id: string;
  dia: number;
  titulo: string;
  descricao: string | null;
  canal: CanalContato;
  ativo: boolean;
}

export interface Aviso {
  tipo: 'aniversario' | 'vencimento' | 'ausencia' | 'renovacao';
  aluno_id: string;
  aluno: string;
  telefone: string | null;
  detalhe: string;
  chave: string;
}

export interface Pesquisa {
  id: string;
  academia_id: string;
  nome: string;
  pergunta: string;
  inicio: string;
  fim: string | null;
  ativa: boolean;
}

export interface RespostaNps {
  id: string;
  academia_id: string;
  pesquisa_id: string;
  aluno_id: string;
  nota: number | null;
  comentario: string | null;
  respondida_em: string | null;
  tratada_em: string | null;
  aluno?: string;
  telefone?: string | null;
  pesquisa?: string;
  grupo?: 'promotor' | 'neutro' | 'detrator' | null;
}

export interface ResumoNps {
  convidados: number;
  responderam: number;
  promotores: number;
  neutros: number;
  detratores: number;
  nps: number | null;
  media: number | null;
  detratores_sem_retorno: number;
}

export interface ModeloMensagem {
  id: string;
  academia_id: string;
  chave: string;
  titulo: string;
  texto: string;
  ativo: boolean;
}

export interface Anunciante {
  id: string;
  academia_id: string;
  nome: string;
  contato: string | null;
  telefone: string | null;
  valor_mensal: number;
  dia_vencimento: number | null;
  desde: string;
  ate: string | null;
  ativo: boolean;
  observacao: string | null;
}

export interface Anuncio {
  id: string;
  academia_id: string;
  anunciante_id: string | null;
  titulo: string;
  texto: string | null;
  imagem_path: string | null;
  inicio: string;
  fim: string | null;
  segundos: number;
  ativo: boolean;
}

export interface Tela {
  id: string;
  academia_id: string;
  nome: string;
  token: string;
  mostrar_grade: boolean;
  mostrar_aniversarios: boolean;
  mostrar_mural: boolean;
  mostrar_ranking: boolean;
  ativa: boolean;
  ultimo_contato: string | null;
}

// ---------------------------------------------------------------------------
// Fase 11 — inteligência e equipe
// ---------------------------------------------------------------------------
export interface Indicadores {
  de: string;
  ate: string;
  alunos_ativos: number;
  alunos_novos: number;
  cancelamentos: number;
  evasao_pct: number | null;
  retencao_pct: number | null;
  ticket_medio: number;
  receita: number;
  despesa: number;
  resultado: number;
  mrr: number;
  investimento_marketing: number;
  cac: number | null;
  permanencia_meses: number;
  ltv: number | null;
  ltv_cac: number | null;
  inadimplentes: number;
  valor_em_atraso: number;
  inadimplencia_pct: number;
  custo_fixo: number;
  ponto_equilibrio_alunos: number | null;
  frequencia_media_semanal: number;
  ocupacao_aulas_pct: number;
  alunos_em_risco: number;
}

export interface MesIndicador {
  mes: string;
  alunos_ativos: number;
  novos: number;
  cancelamentos: number;
  receita: number;
  despesa: number;
  resultado: number;
}

export interface RespostaAssistente {
  titulo: string;
  resposta: string;
  lista: Record<string, unknown>[];
  sugestoes: string[];
}

export interface MembroEquipe {
  academia_id: string;
  usuario_id: string;
  papel: Papel;
  ativo: boolean;
  entrou_em: string | null;
  funcao: string | null;
  nome: string | null;
  email: string | null;
  telefone: string | null;
  nivel: string | null;
  nivel_ordem: number | null;
  nota_media: number | null;
  ultima_avaliacao: string | null;
  tarefas_abertas: number;
  formacoes: number;
}

export interface Escala {
  id: string;
  academia_id: string;
  usuario_id: string;
  dia_semana: number;
  inicio: string;
  fim: string;
  funcao: string | null;
  ativa: boolean;
}

export interface NivelCarreira {
  id: string;
  academia_id: string;
  ordem: number;
  nome: string;
  requisitos: string | null;
  salario_ref: number | null;
}

export interface AvaliacaoEquipe {
  id: string;
  academia_id: string;
  usuario_id: string;
  periodo: string;
  tecnica: number | null;
  atendimento: number | null;
  pontualidade: number | null;
  equipe: number | null;
  iniciativa: number | null;
  pontos_fortes: string | null;
  a_melhorar: string | null;
  combinado: string | null;
  criada_em: string;
}

export interface TarefaEquipe {
  id: string;
  academia_id: string;
  usuario_id: string;
  titulo: string;
  descricao: string | null;
  prevista_para: string;
  feita_em: string | null;
}

export interface LinhaDesempenho {
  usuario_id: string;
  nome: string | null;
  papel: Papel;
  aulas_dadas: number;
  presencas: number;
  ocupacao_pct: number;
  fichas_montadas: number;
  avaliacoes_feitas: number;
  alunos_atendidos: number;
  nota_media: number | null;
}
