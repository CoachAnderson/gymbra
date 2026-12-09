# Gymbra — Fases 1 a 7

Sistema de gestão de academias da Medeiros Labs Inovação Digital, oferecido junto com o livro
*A Academia que Ninguém Copia*.

## Fase 1 — Base

- Criar conta, entrar, recuperar e redefinir senha (Supabase Auth).
- Cadastro da academia com teste grátis: 14 dias sem código, 30 dias com o código do livro (valores ajustáveis no banco).
- QR code do livro: `https://SEU-DOMINIO/criar-conta?codigo=SEUCODIGO` já aplica o código no cadastro.
- Multiacademia: o mesmo usuário pode participar de várias academias e alternar entre elas.
- Unidades (filiais) de cada academia.
- Equipe com quatro papéis — dono, coordenador, professor, recepção — e convites por link (copiar ou enviar pelo WhatsApp).
- Isolamento total entre academias por regras de segurança do banco (RLS).
- Modo somente leitura quando o teste termina: nada é apagado, só deixa de ser editável.
- Layout responsivo (celular e computador) com a identidade Gymbra.

## Fase 2 — Alunos e planos

- **Planos por área e duração**: musculação, coletivas, natação e hidro, grupos especiais, espaço kids, personal.
  Mais de uma área no mesmo plano vira combo. Mensal, bimestral, trimestral, semestral, anual ou 24 meses,
  com taxa de matrícula, limite de vezes por semana, regra de trancamento e multa de cancelamento.
- **Cadastro de alunos**: CPF validado e único por academia, endereço pelo CEP (ViaCEP), contato de emergência,
  objetivo do aluno, origem (como conheceu), consentimento LGPD e autorização de uso de imagem.
  Aluno menor de 18 anos exige responsável legal, que é quem assina o contrato.
- **Lista de alunos** com busca (nome, CPF, telefone, e-mail) e filtro por situação: ativo, vencido, trancado,
  sem matrícula, cancelado.
- **Matrícula** com data de início, dia de vencimento, desconto e cálculo automático do fim do plano.
- **Contrato digital**: gerado a partir do modelo da academia e congelado no momento da matrícula. O aluno recebe
  o link pelo WhatsApp, lê no celular e assina com nome e CPF (conferido com o cadastro). Pode imprimir.
  O dono edita o modelo de contrato em *Planos* e pode voltar ao modelo padrão.
- **Trancamento** dentro do limite de dias do plano: a data final do contrato é estendida pelo mesmo período.
  Ao reativar antes do previsto, os dias não usados voltam.
- **Cancelamento com motivo** (financeiro, mudança, saúde, falta de tempo, insatisfação, lesão, outra academia,
  viagem, outro). Antes de confirmar, o sistema sugere uma alternativa para reter o aluno — por exemplo, trancar
  em vez de cancelar em caso de viagem ou lesão. A multa vem sugerida pela regra do plano e pode ser ajustada.
- **Início** mostra ativos, vencidos, trancados e sem matrícula, e o checklist inclui planos e primeiro aluno.
- Permissões: dono, coordenador e recepção cadastram e matriculam; dono e coordenador criam planos; só o dono
  edita o modelo de contrato e exclui alunos; professor consulta.

## Fase 3 — Financeiro

- **Mensalidades automáticas**: a matrícula gera as parcelas (ou o pagamento à vista) e a taxa de matrícula. A primeira
  parcela vence no início; as demais, no dia de vencimento escolhido. Matrículas antigas ganham o botão "Gerar mensalidades".
- **Trancamento e cancelamento mexem nas parcelas**: trancou, as parcelas futuras andam junto com a vigência; reativou antes,
  os dias voltam. Cancelou, as parcelas futuras são canceladas, as vencidas continuam devidas e a multa vira uma cobrança.
- **Cobrança pelo Mercado Pago da própria academia** (o dinheiro cai direto na conta dela):
  link de pagamento (o aluno escolhe Pix, cartão ou boleto), Pix copia e cola com QR code e débito automático no cartão.
  A baixa é automática quando o pagamento é aprovado.
- **Baixa no balcão**: dinheiro, Pix, cartão, transferência ou boleto, com multa e juros de atraso calculados
  (multa de até 2% e juros por dia, configuráveis). Estorno e cancelamento com motivo, só pelo dono ou coordenador.
- **Régua de cobrança**: lembrete antes do vencimento, dia do vencimento, 1–7 dias, 8–30 e mais de 30 dias de atraso,
  com a mensagem pronta no WhatsApp e registro de quem já foi contatado.
- **Caixa do dia**: tudo que entra e sai, por forma de pagamento; lançamentos avulsos (cantina, loja, despesas pequenas);
  fechamento com conferência do dinheiro da gaveta e diferença registrada.
- **Contas a pagar**: vencimentos, contas fixas que se repetem todo mês, pagamento e estorno.
- **Centros de custo por área**: musculação, coletivas, natação e hidro, grupos especiais, espaço kids, personal e geral.
  Planos combo dividem a receita igualmente entre as áreas.
- **Relatório do mês**: entradas, saídas, resultado, margem, ticket médio, inadimplência, recebido do previsto,
  em atraso, por centro de custo, categoria e forma de pagamento.
- **Assinatura do Gymbra pelo Mercado Pago** (conta da Medeiros Labs): cobrança mensal no cartão; se o pagamento falhar,
  a academia tem 7 dias de tolerância antes de ficar em modo somente leitura.
- Permissões: recepção recebe, lança entradas e fecha o caixa; dono e coordenador estornam, cancelam, lançam saídas,
  cuidam das contas a pagar e veem o relatório; só o dono conecta o Mercado Pago e muda as regras de cobrança;
  professor não acessa o financeiro.

## Fase 4 — Loja e estoque

- **Produtos**: suplementos, bebidas, barras, roupas, acessórios e serviços avulsos, com categoria, código de
  barras, unidade (un, kg, dose…), preço, centro de custo e aviso de estoque mínimo. Serviços podem ficar sem
  controle de estoque.
- **Venda no balcão (PDV)**: busca por nome, categoria ou código de barras — o leitor de código funciona direto no
  campo de busca. Carrinho com quantidade e desconto, cálculo de troco no dinheiro, e venda para aluno ou para
  cliente avulso.
- **Lançar na conta do aluno**: a venda vira uma cobrança no financeiro, com vencimento, e entra na régua de
  cobrança como qualquer outra. Quando o aluno paga, entra no caixa como "Loja".
- **Estoque com custo médio**: cada entrada de compra recalcula o custo médio do produto, e o sistema mostra a
  margem por unidade. A compra pode sair do caixa na hora, virar uma conta a pagar, ou só somar ao estoque.
- **Ajuste de estoque** com motivo obrigatório (contagem, quebra, vencido) e histórico de toda movimentação:
  quem mexeu, quando e qual era o saldo depois.
- **Venda cancelada** devolve o estoque e estorna o valor do caixa, ou cancela a cobrança se foi lançada na conta.
- **Relatório da loja**: faturamento, custo das mercadorias, lucro, margem, ticket médio, mais vendidos, vendas
  por categoria, dinheiro parado em estoque e quantos produtos precisam de reposição.
- Tudo cai no mesmo caixa e nos mesmos centros de custo da Fase 3: a loja aparece no fechamento do dia, no
  relatório do mês e na margem de cada área.
- Permissões: recepção vende e consulta; dono e coordenador cadastram produtos, dão entrada, ajustam estoque,
  cancelam vendas e veem o relatório; professor não acessa a loja.

## Fase 5 — Acesso e frequência

- **Ponte de Acesso**: programa que roda no computador da recepção e liga as catracas que a academia já tem ao
  Gymbra. Guarda a lista de quem pode entrar, responde às catracas pela rede local e **continua funcionando sem
  internet** — as passagens sobem quando a conexão volta. Instruções na pasta `ponte`.
  Driver pronto para **Control iD**; as demais marcas entram pelo modo online (servidor de validação na rede local).
- **Regras de entrada**, escolhidas pela academia: bloquear quem está em atraso há mais de X dias, bloquear quem
  está sem matrícula, respeitar o limite de vezes por semana do plano e exigir liberação médica em dia.
  A saída nunca é barrada.
- **Carteirinha digital**: cada aluno tem um QR Code e um link que ele guarda no celular. Também dá para
  cadastrar cartão, chaveiro, senha, digital e reconhecimento facial.
- **Leitura na recepção**: a tela "Hoje" lê o cartão ou o QR e mostra na hora quem é o aluno e se pode entrar,
  com o motivo em português. A recepção pode liberar assim mesmo, com justificativa — e isso fica registrado.
- **Movimento do dia** com quem entrou, quem foi barrado e por quê.
- **Frequência**: entradas, alunos diferentes, horários de pico, dias da semana mais cheios, motivos de bloqueio e
  quantos alunos ativos estão sumidos há mais de 10 dias.
- Permissões: a recepção lê credenciais e libera; dono e coordenador cadastram catracas, criam a ponte e mudam as
  regras; o professor vê o movimento e a frequência.

## Fase 6 — CRM e vendas

- **Funil de vendas** em seis etapas — novo contato, visita marcada, conheceu a academia, aula experimental,
  proposta e negociação — com um cartão por pessoa, o objetivo dela nas próprias palavras e botões de WhatsApp e
  ligação. Cada etapa traz a dica do que fazer ali.
- **Falar hoje**: a lista de quem está esperando retorno abre no topo do funil. Retorno atrasado fica em vermelho.
- **Registro de contato**: cada conversa fica no histórico, move a etapa e marca a data do próximo retorno —
  é o follow-up que não deixa ninguém esfriar.
- **Coach de vendas na tela**: perguntas na ordem da conversa e respostas para as objeções mais comuns
  ("está caro", "vou pensar", "vou ver com meu marido"). Vem pronto com o método do livro e a academia edita.
- **Aula experimental**: agenda com professor, confirmação pelo WhatsApp e marcação de quem veio e quem faltou.
  Quem veio e não fechou aparece para ser chamado no mesmo dia.
- **Fechou**: a oportunidade vira aluno com um clique, levando objetivo, origem, convênio e quem indicou.
  Não fechou: o motivo fica registrado para consertar o processo.
- **Parcerias e convênios** com desconto e validade, e quantos alunos cada parceria já trouxe.
- **Indicação de aluno**: quem indicou fica no cadastro, e o relatório mostra quantos indicados fecharam.
- **Relatório de vendas**: oportunidades novas, conversão, tempo médio até fechar, de onde vêm os alunos,
  por que não fecharam, onde o funil está parado e o resultado de cada pessoa da equipe.
- Permissões: dono, coordenador e recepção trabalham o funil; o professor vê as aulas experimentais dele e o
  roteiro de vendas; só o dono e o coordenador editam o roteiro, as parcerias e reabrem uma oportunidade fechada.

## Fase 7 — Avaliação física e treinos

- **Anamnese com PAR-Q**: as sete perguntas do questionário de prontidão, histórico de lesões, cirurgias,
  medicamentos, sono e disponibilidade. Resposta positiva no PAR-Q avisa na hora que o aluno precisa de liberação
  médica antes de começar — e isso conversa com a regra de entrada da Fase 5.
- **Avaliação física** com peso, altura, doze perímetros, dobras cutâneas (Pollock de 3 ou 7 dobras), pressão,
  frequência cardíaca e testes. O sistema calcula sozinho a **gordura corporal** (fórmula de Siri), a massa magra,
  a massa gorda, o IMC e a classificação, e já marca a reavaliação para 90 dias.
- **Evolução do aluno**: cada avaliação mostra o que mudou desde a anterior — peso, gordura e cintura — com
  histórico e gráficos. É o que se mostra ao aluno na hora da renovação.
- **Biblioteca de exercícios** da academia, com mais de 60 já prontos por grupo muscular e equipamento.
- **Modelos de ficha** (iniciante AB, intermediário ABC) que o professor aplica em um clique e ajusta para o aluno.
- **Ficha de treino** montada dia a dia, com séries, repetições, carga, descanso e observação por exercício.
  Tem validade: ao vencer, o aluno aparece na lista de quem precisa de atenção. A ficha imprime em uma página.
- **Registro de carga** pelo professor ao lado do aluno, com histórico de evolução por exercício.
- **Quem precisa de atenção**: painel com quem está sem ficha, com ficha vencida, sem avaliação, com reavaliação
  atrasada, sem anamnese ou com liberação médica vencida — com o WhatsApp para chamar.
- **Dados de saúde ficam com a equipe técnica.** Anamnese e avaliação são vistas só por professor, coordenador e
  dono; a recepção vê apenas as datas, para saber quem precisa agendar.

### Como o aluno vê a execução do exercício

- **Desenho da execução** em todos os exercícios, feito aqui dentro: 35 movimentos desenhados em duas posições
  (a clara é o começo, a escura é o esforço) com a seta laranja mostrando para onde empurrar ou puxar. Cada
  exercício da biblioteca já nasce com o desenho certo escolhido pelo nome; o professor pode trocar por outro.
  O desenho aparece na biblioteca, no montador de ficha, na ficha do aluno e na ficha impressa.
- **Vídeo da própria academia**: o professor grava um colega fazendo o movimento, de 10 a 20 segundos, com o
  celular na horizontal, e envia pelo próprio sistema. Vale mais que vídeo de internet, porque é o equipamento
  da sua academia que o aluno vê. Até 50 MB por exercício, em MP4, MOV ou WEBM.
- O vídeo fica guardado no espaço da sua academia (`exercicios/<id-da-academia>/`); só a equipe técnica envia,
  troca ou apaga — o aluno só assiste.

## Fase 8 — Aulas e áreas especiais

- **A academia marca o que tem.** Em *Academia → O que a sua academia tem*, o dono liga musculação, aulas
  coletivas, piscina, grupos especiais, espaço kids e personal. O menu e as regras seguem essa escolha: quem não
  tem piscina não vê turmas de natação nem controle da água.
- **Grade da semana** com sala, professor, dia, hora, duração, lugares e nível. Cada aula funciona por **reserva**
  (o aluno marca o dia) ou como **turma fixa** (o aluno tem a vaga toda semana — natação, grupos especiais).
- **Reserva com fila de espera**: lotou, o próximo entra na fila; alguém cancela, o primeiro da fila sobe sozinho
  para a vaga. A reserva abre e fecha nos prazos que a academia definir.
- **A reserva confere o plano do aluno**: quem tem plano só de musculação não ocupa vaga na aula de natação.
- **Chamada do dia**: veio, faltou, cancelar, e ainda o aluno que apareceu sem marcar — se houver vaga.
- **Cancelar a aula de um dia** com o motivo que o aluno vê, e **trocar o professor** daquele dia, sem mexer na
  grade fixa.
- **Ocupação das aulas** com a decisão sugerida: lotada com fila (abra outro horário), cheia, boa, fraca
  (divulgue ou mude o horário) ou vazia (mude o horário, troque o professor ou tire da grade).
- **Piscina**: turmas com nível por aluno e **controle da água** — pH, cloro, alcalinidade, temperatura e
  transparência, com o sistema dizendo se está dentro do padrão (pH de 7,2 a 7,8 e cloro de 1 a 3 mg/L) e o que
  foi feito quando não está.
- **Grupos especiais**: a aula pode exigir **liberação médica em dia** e **aferição antes de entrar**. A pressão é
  registrada pelo professor; pressão alta demais, baixa demais ou frequência acima de 120 não libera — e aí nem a
  reserva nem a presença passam.
- **Espaço kids**: cadastro da criança ligado ao responsável, alergias e cuidados em destaque, entrada e saída com
  hora, e **saída só com quem está na lista de autorizados**.
- **Personais**: quem atende dentro da academia, com CREF, mensalidade do espaço e dia de vencimento; o
  recebimento entra no caixa no centro de custo "Personal".
- **Dados de saúde ficam com a equipe técnica**: a aferição é vista por professor, coordenador e dono; a recepção
  não vê.

## Fase 9 — Aplicativo do aluno e da equipe

### O aluno entra com o login dele

- **Primeiro acesso pelo e-mail**: se o e-mail do cadastro é o mesmo com que ele criou a conta, o sistema liga os
  dois sozinho. Quem não tem e-mail no cadastro pega na recepção um **código de 8 letras**, que vale 7 dias e só
  serve uma vez.
- O aluno enxerga **só o que é dele**: cadastro, plano, pagamentos, ficha, avaliação, reservas e frequência.
  Nenhum aluno vê a lista de alunos, nem dado de outro, nem nada de outra academia.
- Quem treina em duas academias que usam o Gymbra troca de uma para outra dentro do mesmo aplicativo.

### O que o aluno faz pelo celular

- **Início**: treinos no mês, próxima aula, plano, próximo pagamento, aviso de atraso e o mural da academia.
- **Treino**: a ficha com desenho da execução, vídeo da academia, e um campo para anotar a carga de cada dia —
  a anotação do aluno atualiza a carga na ficha, e o professor vê.
- **Aulas**: a grade da semana, com marcar, desmarcar e entrar na fila. Quando alguém desmarca, quem está na
  fila sobe sozinho. Turma fixa (natação, grupos especiais) continua sendo pela recepção.
- **Pagamentos**: o que está aberto e o que já foi pago, com **Pix na hora** (QR e copia e cola) ou link de
  cartão e boleto, pela conta Mercado Pago da própria academia.
- **Desafios**: a academia cria (venha 12 vezes no mês, faça 8 aulas), o aluno entra, acompanha a barra de
  progresso e vê o ranking — que o sistema calcula sozinho a partir da frequência, das aulas ou dos treinos.
- **Entrar na academia**: as duas formas, abaixo.

### Check-in pelo aplicativo, como no Wellhub

- O aluno chega na catraca e aperta **"Estou na catraca — liberar"**. O sistema confere pagamento, plano,
  liberação médica e limite semanal — as mesmas regras da catraca — e, se estiver tudo certo, **a catraca gira**.
- A liberação vale 2 minutos, serve uma vez só e a Ponte de Acesso avisa de volta que já usou. Quem está devendo
  recebe na tela o mesmo aviso que apareceria no visor da catraca.
- Funciona em qualquer catraca que a Ponte comande, mesmo as que só têm biometria.
- Quem tem leitor de QR pode usar o outro caminho: o **QR do aplicativo**, que também serve na recepção.

### O dia da equipe

- A tela **Meu dia** junta o que precisa de atenção hoje: as aulas do professor, quantos alunos já entraram,
  cobranças vencendo e em atraso, alunos sem ficha, fichas vencendo, avaliações atrasadas, experimentais do dia,
  quem contatar no funil e quantas crianças estão no espaço kids.

### Instalar no celular

- O Gymbra é um **PWA**: abre no navegador e pode ser instalado na tela de início, com ícone próprio e sem barra
  de navegador. O convite para instalar aparece na tela inicial do aluno.
- Com o aplicativo instalado, a tela abre mesmo sem internet; os dados (treino, grade, pagamento) sempre vêm do
  servidor, nunca de uma cópia velha.

## Fase 10 — Retenção e comunicação

### Radar de evasão

- Cada aluno matriculado ganha uma **nota de risco de 0 a 100**, somada a partir de sinais reais: dias sem vir,
  quem vinha direto e parou, faltas em aulas marcadas, pagamento atrasado, treino vencido, reavaliação atrasada,
  plano terminando e nota baixa na pesquisa.
- A lista vem ordenada por quem precisa de atenção primeiro, com **os motivos em português** e **a ação sugerida**
  ("Ligue hoje", "Resolva o pagamento primeiro", "Marque a troca de treino").
- Ao lado de cada aluno, o botão abre a mensagem pronta já preenchida e **registra o contato**, para a próxima
  pessoa saber o que já foi falado e no que deu.

### Plano dos primeiros 90 dias

- O plano do livro vem pronto: boas-vindas no dia 1, primeira semana, ajuste de treino no 7, convite para uma
  aula no 15, reavaliação no 30, conversa no 45, troca de treino no 60, renovação no 75 e fechamento no 90.
- **Todo aluno novo recebe as tarefas com data** na hora da primeira matrícula, sem ninguém precisar lembrar.
  A tela mostra o que está atrasado e o que vence nos próximos dias; a academia pode mudar os passos.

### Pesquisa NPS

- A academia abre a pesquisa e todos os alunos com matrícula ativa recebem a pergunta **dentro do aplicativo**.
- O painel mostra o NPS, quantos responderam, promotores e detratores, a média e — o que importa — **quem
  reclamou e ainda não teve retorno**, com o comentário à vista e o botão para falar com a pessoa.
- Nota baixa **pesa no radar de evasão** do aluno automaticamente.

### Avisos e mensagens

- **Quem avisar hoje**: aniversariantes, quem vence hoje ou amanhã, quem sumiu e planos terminando.
- **Mensagens prontas** para boas-vindas, aniversário, sumiço, vencimento, atraso, renovação, treino vencido e
  reavaliação. O sistema troca as chaves (`{{primeiro_nome}}`, `{{valor}}`, `{{dias_sem_vir}}`…) pelos dados do
  aluno e abre o WhatsApp com o texto pronto. A academia edita os textos do jeito dela.

### TV da academia

- A academia cria quantas telas quiser e abre o endereço na smart TV: **grade do dia, aniversariantes, mural,
  ranking dos desafios e os anúncios** passando embaixo, cada um pelo tempo que a academia definir.
- A tela não faz login: abre pelo endereço com um token próprio, e mostra só o que aquela tela está marcada para
  mostrar.
- **Anunciantes** viram receita: o vizinho paga para aparecer, e o recebimento entra no caixa na categoria
  Anúncios.

## Fase 11 — Inteligência e equipe

### Indicadores de ouro

- Os números do capítulo 19 calculados sozinhos: alunos ativos, **evasão**, ticket médio, receita recorrente,
  **custo por aluno novo (CAC)**, **valor do aluno (LTV)**, permanência média, inadimplência, **ponto de
  equilíbrio**, frequência semanal, ocupação das aulas e alunos em risco.
- Cada número vem com **explicação em uma frase** e, quando sai do lugar, **o que fazer**: "acima de 5% ao mês é
  alto, olhe o radar"; "faltam 12 alunos para fechar a conta"; "o aluno precisa valer três vezes o que custou
  trazer".
- Abaixo, a tabela dos **últimos 12 meses** com alunos, entradas, saídas e resultado, para ver a curva.
- O ponto de equilíbrio usa o **custo fixo mensal**, que o dono informa no cadastro da academia.

### Assistente

- Pergunta em português na caixa, resposta com os dados reais da casa: "quem está em risco de cancelar?",
  "quem está devendo?", "quanto entrou este mês?", "quais aulas estão vazias?", "qual é o meu ticket médio?".
- O assistente **não inventa número**: tudo que ele responde sai das mesmas consultas das telas do sistema, e
  quando não entende a pergunta ele diz isso e sugere o que dá para perguntar.

### Equipe

- **Escala da semana**: quem entra, a que horas e onde, repetindo toda semana.
- **Integração de quem chega**: cinco passos do primeiro dia aos 30 dias, com data, abertos automaticamente.
- **Avaliação de desempenho**: notas de 1 a 5 em técnica, atendimento, pontualidade, trabalho em equipe e
  iniciativa, com pontos fortes, o que melhorar e o que ficou combinado. Cada pessoa vê a própria avaliação; a
  recepção não vê a dos outros.
- **Plano de carreira** com os níveis do livro (estagiário, professor, professor sênior, coordenador) e o
  registro das formações de cada um.
- **O que cada um entregou**: aulas dadas, presenças, ocupação, fichas montadas, avaliações feitas e alunos
  atendidos no período.

### Painel da Medeiros Labs

- Em `/plataforma`, quem administra o Gymbra vê quantas academias existem, quantas estão em teste, quantas
  pagam, a receita por mês, quantas vieram pelo livro e a lista com dono, cidade, alunos e último acesso.
- O acesso é por cadastro em `admins_plataforma`: nenhum dono de academia enxerga esse painel.

## Papel timbrado e PDF

### A marca da academia nos documentos

- Em *Academia → Papel timbrado*, o dono envia a **logo** (PNG, JPG, WEBP ou SVG, até 2 MB) e escreve a linha
  do rodapé. O endereço, o bairro, o CEP e o site entram no cadastro, logo acima.
- Esse timbre — logo, nome, CNPJ, endereço e contatos — sai no alto de:
  - **contrato** que o aluno abre pelo link e assina;
  - **ficha de treino** impressa;
  - **recibo de pagamento**;
  - **todos os relatórios em PDF**.
- Quem não enviar logo nenhuma continua com os documentos funcionando, só sem a imagem.

### Relatórios em PDF

- Botão **Baixar PDF** no relatório financeiro, no da loja, no de vendas, na ocupação das aulas, na frequência
  e nos indicadores de ouro. O arquivo baixa na hora, sem passar por servidor nenhum.
- Cada PDF vem no papel timbrado, com os números em destaque no alto, as tabelas embaixo, e **rodapé com a data,
  a hora e a numeração de páginas** em todas as folhas. O cabeçalho se repete quando a tabela vira a página.
- O **recibo** sai com número, o que foi pago, forma, datas e as duas linhas de assinatura. O aluno também baixa
  o recibo dele pelo aplicativo.

## Avisos no celular (notificações push)

- O aluno liga os avisos na tela inicial do aplicativo; a equipe, em *Meu dia*. Cada pessoa escolhe o que quer
  receber e pode desligar em um celular sem desligar no outro.
- O que o sistema avisa sozinho:
  - **sua aula começa em uma hora** (para quem reservou);
  - **abriu vaga** na aula em que a pessoa estava na fila;
  - **aula cancelada**, com o motivo que a academia escreveu;
  - **pagamento vence amanhã** e **pagamento em aberto**;
  - **treino novo** montado pelo professor;
  - **recado novo no mural**.
- O aviso chega com o aplicativo fechado. No iPhone, é preciso instalar o Gymbra na tela de início antes —
  é assim que a Apple trabalha; o sistema explica isso na própria tela.
- Quem não inscreveu nenhum celular, ou desligou aquele tipo de aviso, não entra na fila de envio.

### Como ligar na sua instalação

1. Gere as chaves uma única vez: `node scripts/gerar-chaves-push.js`.
2. Guarde as duas no Supabase:
   `supabase secrets set VAPID_PUBLICA=... VAPID_PRIVADA=... VAPID_CONTATO=mailto:seu@email.com`
3. Ponha a pública também no `.env.local` do site, em `VITE_VAPID_PUBLICA`.
4. Publique a função de envio: `supabase functions deploy push-enviar`.
5. Agende a função para rodar a cada 5 ou 10 minutos (pg_cron no Supabase ou um agendador externo):
   `POST /functions/v1/push-enviar` com o cabeçalho `x-chave-rotina` (defina em `CHAVE_ROTINA`).
   É essa chamada que monta os avisos de hora (aula chegando, cobrança) e esvazia a fila.
- Sem as chaves configuradas, o botão de avisos simplesmente não aparece — o resto do sistema segue igual.

## Painel da Medeiros Labs

A tela em `/plataforma` é de quem vende o Gymbra, não das academias. Nenhum dono de academia enxerga nada dela.

- **Primeiro acesso**: enquanto não existe nenhum administrador, a primeira pessoa que abrir a tela e clicar em
  *Assumir a plataforma* vira administradora. Depois disso, só quem já é pode liberar outra pessoa pelo e-mail.
- **Visão geral**: academias no total, pagantes, em teste, teste vencido, receita por mês, quantas vieram pelo
  livro e quantos alunos existem no sistema inteiro.
- **Academias**: a lista com dono, cidade, situação, alunos e último acesso, com busca. Em cada uma dá para
  **estender o teste**, **marcar como pagante** ou **cancelar**, e abrir a ficha com o quanto ela usa o sistema
  (aulas na grade, fichas de treino, catracas ligadas, alunos no aplicativo, entradas e recebimento em 30 dias).
  É o que mostra quem está mesmo usando e quem vai cancelar.
- **Códigos do livro**: criar o código impresso, com dias de teste e limite de usos próprios, acompanhar quantas
  academias entraram por ele, desativar quando a tiragem acabar — e **gerar o QR Code pronto para a gráfica**,
  que leva direto à tela de criar conta com o código já preenchido.
- **Preço e teste**: o valor da assinatura e os dias de teste com e sem o código do livro, que valem para as
  academias novas.

## Dinheiro de volta por treino (cashback)

A academia devolve um valor cada vez que o aluno treina, e o aluno usa esse crédito para abater a
mensalidade. Premia quem aparece, que é o que segura a matrícula.

- **Financeiro · Dinheiro de volta** (dono e coordenador): liga o programa, define quanto vale cada
  treino, o teto por mês, o mínimo para resgatar e em quantos dias o crédito vence. A tela mostra o que
  foi distribuído, o que já foi usado e quanto de crédito está na mão dos alunos — esse saldo vai sair da
  receita quando eles usarem, então entra no fluxo de caixa.
- **O crédito entra sozinho** na primeira entrada liberada de cada dia, pela passagem na catraca. Entrar e
  sair várias vezes no mesmo dia conta uma vez só, e o teto do mês trava o resto.
- **App do aluno · Crédito**: saldo, quanto ganhou no mês, quanto vence em 30 dias e o extrato.
- **App do aluno · Pagar**: o botão de usar o crédito aparece na mensalidade em aberto. Se o crédito cobre
  tudo, a cobrança é quitada na hora.
- A gestão também lança crédito na mão (cortesia, estorno), sempre com motivo — a recepção não lança.

## Disputas em time (empresas e grupos de amigos)

O desafio deixa de ser só individual: a turma do trabalho, o grupo de amigos ou a empresa conveniada
montam um time e a soma do time disputa com os outros.

- **Retenção · Desafios** (dono e coordenador): cria o desafio individual ou em time, define o que conta
  (dias treinados, aulas feitas ou exercícios registrados), a meta por pessoa, quantos cabem no time, o
  prêmio e o prêmio em crédito. O botão "Premiar quem bateu" lança o crédito para quem alcançou a meta, e
  não premia duas vezes a mesma pessoa.
- **App do aluno · Desafios**: monta o time, recebe um código curto para mandar no grupo do WhatsApp, ou
  entra num time com o código que recebeu. Vê quem está no time, quanto cada um fez e a tabela geral.
- Um aluno joga por um time só em cada desafio. Time que fica vazio sai da disputa.
- O time pode ser ligado a uma empresa do cadastro de parcerias, e o nome da empresa aparece na tabela.

## Wellhub, TotalPass e convênios

A pessoa faz o check-in no aplicativo do parceiro, a academia valida e a catraca gira. Tudo fica
registrado para conferir o repasse no fim do mês.

- **Acesso · Parceiros** (dono e coordenador): cadastra o Wellhub, o TotalPass ou outro convênio, com o
  código da unidade, quanto a academia recebe por check-in e se o visitante ocupa vaga nas aulas. A chave
  de API fica guardada no banco e nunca chega ao navegador — nem o dono consegue lê-la de volta; o painel
  só mostra que ela existe.
- **Acesso · Check-in de parceiro** (recepção também): digita o código que aparece no celular da pessoa e
  libera. O mesmo código não entra duas vezes no mesmo dia. A recusa também fica registrada, com o motivo.
- **Validação digitada ou automática.** Sem chave de API, a recepção confere na tela do celular e libera —
  é o que a academia já faz no portal do parceiro. Com a chave cadastrada, o Gymbra pergunta ao parceiro se
  aquele check-in existe antes de liberar, e recusa sozinho quando não existe.
- **A vaga da aula é a mesma.** Se o parceiro estiver marcado para ocupar vaga, o visitante entra na mesma
  conta dos alunos da casa e a recepção não vende vaga que não existe.
- **Conferir o repasse**: quantos check-ins validados e recusados por parceiro, quantas pessoas distintas e
  quanto há a receber no período. Confira contra o extrato do parceiro antes do pagamento.
- **O que depende de você:** a chave de API do Wellhub sai pela equipe técnica deles
  (integrations@gympass.com) depois que a academia indica o Gymbra como seu sistema de gestão no Portal do
  Parceiro. Sem isso, a validação digitada funciona desde o primeiro dia.

## Trazer os dados do sistema atual (importador)

Nenhuma academia com 400 alunos vai redigitar tudo. **Importar dados** (dono e coordenador) lê a planilha
exportada do sistema que a academia usa hoje e traz planos, alunos, matrículas e cobranças em aberto.

- **Aceita .csv e .xlsx.** O leitor é próprio do Gymbra, sem biblioteca de terceiros: usa o descompactador e o
  leitor de XML que o próprio navegador já tem. Detecta o separador (`;`, `,` ou tabulação), entende aspas e
  acentos, e converte as datas que o Excel guarda como número.
- **Adivinha as colunas** pelo nome do cabeçalho ("Nome completo" → Nome, "Dia venc." → Dia do vencimento) e
  mostra as três primeiras linhas já interpretadas, para a conferência ser visual.
- **Confere antes de gravar.** O botão é "Conferir sem gravar nada": o Gymbra valida linha por linha e devolve
  quantas estão prontas, quantas já existem e quantas têm problema, com o motivo de cada uma — nome em branco,
  CPF inválido, e-mail torto, data que não existe (31/13/1990), nascimento no futuro, a mesma pessoa duas vezes
  na planilha, plano desconhecido sem valor.
- **Quem já está cadastrado não vira duplicata.** A comparação é por CPF, depois e-mail, depois nome com
  nascimento. A academia escolhe pular ou completar só o que está em branco no Gymbra — nunca passa por cima
  do que já existe lá.
- **A coluna de valor você explica.** Dizer se o valor é a mensalidade ou o total do plano evita o erro de
  multiplicar um plano anual por 12. A conferência mostra o total que vai ficar, em reais, antes de aplicar.
- **Dá para desfazer.** Tudo que entrou leva a marca do lote. Desfazer tira alunos, matrículas, cobranças e
  planos daquela importação — e recusa quando alguma cobrança já foi recebida ou algum aluno já treinou, pagou,
  fez avaliação ou ganhou ficha. Nesse caso o aluno já é da casa, e o sistema diz isso em vez de apagar.
- **Modelo de planilha** para baixar em cada tipo, com uma linha de exemplo preenchida.
- A ordem que funciona: planos, depois alunos (com plano), por último as cobranças em aberto.

## Nota fiscal de serviço (NFS-e)

A nota sai da cobrança recebida, uma a uma ou em lote no fechamento do mês. Fica em **Financeiro · Nota
fiscal**, para o dono e o coordenador.

- **Dados fiscais** uma vez só: razão social, inscrição municipal, regime, código IBGE do município (7
  dígitos), código de tributação nacional (6 dígitos — a academia costuma ser 060400, o item 6.04 da LC 116),
  alíquota do ISS, série e a observação que vai na nota.
- **ISS retido** é uma escolha com consequência, e o sistema cobra o que ela exige: CPF e endereço do aluno
  no cadastro, e alíquota de pelo menos 1,8%. Sem isso a nota nem é gerada, em vez de ser recusada pelo
  município depois.
- **Em lote**: "Gerar as notas do mês" pega toda cobrança recebida no mês que ainda não tem nota, e diz nome
  por nome quem ficou de fora e por quê. A nota também pode entrar na fila sozinha quando a cobrança é
  recebida.
- **Transmitir**: a fila vai para o emissor configurado. Cada nota recusada guarda o motivo que o município
  devolveu, e dá para corrigir o cadastro e tentar de novo. Cancelar exige motivo escrito.
- **A numeração é do Gymbra** (série e número sequencial por academia), e uma cobrança não gera duas notas
  válidas — cancelar libera a cobrança para uma nota nova.
- **O aluno baixa a nota no aplicativo**, em Pagar, junto com o histórico.

**Por onde a nota é transmitida.** Desde 2026 a NFS-e tem leiaute único no país: o sistema monta a DPS
(Declaração de Prestação de Serviço), ela é assinada com o certificado digital A1 da empresa e vai ao
ambiente nacional, que devolve a nota autorizada. Quem guarda o certificado e assina é o emissor que a
academia escolhe — hoje estão prontos o Focus NFe e o PlugNotas, cada um como um driver em
`supabase/functions/_shared/emissores.ts`. A academia cola a credencial no painel e ela fica no banco, sem
nunca chegar ao navegador.

**O que falta, dito claramente.** O envio direto ao ambiente nacional, sem provedor, está marcado no código
e desligado: ele depende do certificado A1 de cada academia para assinar a DPS, e eu não tenho como testar
assinatura digital sem um certificado de verdade e acesso ao ambiente de homologação. Quando houver um
certificado de teste, é ligar o driver e testar. Enquanto isso, o caminho pelo emissor funciona do primeiro
dia.

## Catracas: quais equipamentos a Ponte conversa

A Ponte de Acesso fala direto com três fabricantes:

- **Control iD** (iDBlock, iDBlock Next, iDAccess, iDFace), pela API REST do equipamento.
- **Hikvision** (catracas, leitoras faciais e controladores de porta), pela ISAPI com autenticação Digest.
  Para a leitora facial, a foto do aluno é enviada ao equipamento.
- **Henry** (Primme Acesso 8X e SF, Argos), pelo protocolo próprio por socket TCP.
- **Topdata** (linha Inner: Inner Acesso, Inner Bio), pela EasyInner.dll, através de um programa auxiliar
  que roda ao lado da Ponte — a biblioteca da Topdata é do Windows e de 32 bits, e o Node não a carrega
  direto. O lado da Ponte está pronto e testado; o auxiliar precisa ser compilado em x86 e testado no
  Windows com a SDK instalada, o que não dá para fazer aqui.

Nos dois primeiros, o equipamento recebe a lista de quem pode entrar e continua liberando sozinho se a
internet cair; a Ponte lê depois as passagens que ficaram guardadas lá dentro. A Henry trabalha ao
contrário: ela pergunta ao sistema a cada leitura, e quem responde é a Ponte, com a última lista
sincronizada na memória do computador da recepção — então a academia também continua funcionando sem
internet. No visor da Henry aparece a mesma mensagem do painel ("Pagamento em atraso há 9 dias"), sem
acento e cortada no tamanho que cabe.

Intelbras e ZKTeco ainda não têm driver: a tela de catracas avisa isso ao escolher o fabricante, e
nesses casos a catraca funciona no modo online (quem decide a liberação é o Gymbra) ou pelo QR Code do
aplicativo. Ligar cada um é escrever um arquivo em `ponte/drivers/` — o molde está no LEIAME da Ponte, junto
com o que falta para cada fabricante.

A senha das catracas fica só no `config.json` do computador da recepção e nunca sobe para a nuvem.

## Preço: faixas por aluno, publicadas

A assinatura do Gymbra segue a faixa de alunos da academia, e o preço fica numa página aberta — `/precos` —
que qualquer um abre sem falar com consultor. Os concorrentes de peso não publicam preço, e isso é um
diferencial de confiança com o dono de academia pequena.

| Faixa | Por mês | No anual |
| --- | --- | --- |
| Até 100 alunos | R$ 179 | R$ 1.790 (2 meses grátis) |
| De 101 a 300 | R$ 279 | R$ 2.790 |
| De 301 a 600 | R$ 429 | R$ 4.290 |
| Acima de 600 | sob consulta | — |

Teste grátis de 14 dias para qualquer academia e de 30 dias para quem tem o código do livro, que ainda ganha
30% de desconto nos primeiros 12 meses. Tudo isso é editável em **Plataforma · Preços**, e o que muda lá
aparece na hora na página pública.

**A faixa segue a média de alunos ativos dos últimos 30 dias, não o número de um dia.** Isso resolve dois
problemas de uma vez: um pico no mês não joga a academia para a faixa de cima, e o dono não ganha nada
descadastrando aluno no fim do mês — o que estragaria o radar de evasão e os indicadores dele mesmo. A
medição é anotada todo dia pela função `medir_alunos`, agendada no banco (ou pela função `medir-alunos`,
quando o projeto preferir chamar de fora).

## O painel da Medeiros Labs

A plataforma é a sua parte do sistema: as academias clientes, o dinheiro delas e o suporte.

- **Sair e voltar.** O cabeçalho tem "Minhas academias", que volta para o Gymbra como academia, e "Sair".
- **Faturas**: emite a fatura do mês para todas as academias ativas de uma vez, pelo valor da faixa de cada
  uma e já com o desconto de leitor. Quem está na faixa sob consulta é pulada e aparece na lista de motivos,
  para você emitir com o valor combinado. A fatura aceita boleto, Pix, cartão ou transferência, e a baixa
  pode ser dada na mão quando o dinheiro cair fora do sistema. Pagamento em dia devolve ao ar a academia que
  estava suspensa. O dono vê a fatura dele, com boleto e linha digitável, na tela de assinatura.
- **Entrar para ajudar.** Na lista de academias, "Entrar para ajudar" abre a conta do cliente para você ver
  o que ele está vendo.

### Como o modo suporte funciona, e por que ele é assim

Entrar na conta de um cliente não pode ser silencioso. Então:

- **Pede o motivo por escrito**, com pelo menos 10 letras, e ele fica registrado.
- **Começa somente leitura.** Para poder alterar, você escolhe isso na hora de entrar, e a diferença fica
  registrada também.
- **Vale por 2 horas** e acaba sozinho; no máximo 8.
- **Uma sessão por vez**: entrar numa academia encerra a anterior.
- **Uma faixa cor de âmbar fica no alto da tela** o tempo todo, dizendo em qual academia você está, com que
  motivo e até quando. Ninguém esquece que está na conta de outra pessoa.
- **O dono vê quem entrou.** A função `entradas_do_suporte` lista cada entrada, com nome, motivo, se foi só
  leitura e quando acabou — e só o dono da academia enxerga essa lista.

Por dentro, nada disso precisou de regra nova espalhada pelo banco: a `papel_em`, por onde todas as regras
de acesso já passavam, passou a reconhecer a sessão de suporte e devolver "dono". Um ponto só, e o sistema
inteiro reconhece junto.

### Ver o aplicativo do aluno sem entrar na conta dele

Na ficha do aluno, "Ver o app deste aluno" mostra o que ele vê no celular: plano, treino, o que está em
aberto, as próximas aulas e o crédito. Serve para treinar a equipe e conferir o que foi montado, sem pedir
a senha de ninguém. É só leitura, e avisa quando o aluno ainda não criou a conta — nesse caso ele não vê
nada disso no celular até receber o convite.

## Como colocar no ar

1. Crie um projeto em <https://supabase.com>.
2. No painel do Supabase, abra **SQL Editor** e execute, nesta ordem:
   - `supabase/migrations/0001_fase1_base.sql`
   - `supabase/migrations/0002_fase2_alunos_planos.sql`
   - `supabase/migrations/0003_fase3_financeiro.sql`
   - `supabase/migrations/0004_fase4_loja.sql`
   - `supabase/migrations/0005_fase5_acesso.sql`
   - `supabase/migrations/0006_fase6_crm.sql`
   - `supabase/migrations/0007_fase7_treinos.sql`
   - `supabase/migrations/0008_midia_exercicios.sql`
   - `supabase/migrations/0009_fase8_aulas.sql`
   - `supabase/migrations/0010_fase9_apps.sql`
   - `supabase/migrations/0011_fase10_retencao.sql`
   - `supabase/migrations/0012_fase11_inteligencia.sql`
   - `supabase/migrations/0013_papel_timbrado.sql`
   - `supabase/migrations/0014_push.sql`
   - `supabase/migrations/0015_admin_plataforma.sql`

   Se as fases anteriores já estão no ar, execute só os arquivos que faltam.
3. Em **Authentication → URL Configuration**, coloque o endereço do sistema em *Site URL* e adicione
   `https://SEU-DOMINIO/**` em *Redirect URLs* (para confirmação de e-mail, convites e recuperação de senha).
4. Copie `.env.example` para `.env.local` e preencha `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY`
   (em **Project Settings → API**).
5. Rode localmente:

   ```bash
   npm install
   npm run dev
   ```

6. Funções de pagamento (Supabase CLI):

   ```bash
   supabase login
   supabase link --project-ref SEU_PROJETO
   supabase secrets set GYMBRA_CHAVE_CRIPTO=$(openssl rand -base64 32) APP_URL=https://SEU-DOMINIO
   supabase secrets set MP_ACCESS_TOKEN_GYMBRA=APP_USR-...   # conta Mercado Pago da Medeiros Labs
   supabase secrets set MP_WEBHOOK_SECRET_GYMBRA=...         # "Assinatura secreta" do webhook dessa conta
   supabase functions deploy mp-conectar mp-cobranca mp-debito gymbra-assinatura
   supabase functions deploy mp-webhook ponte-sincronizar --no-verify-jwt
   ```

   Guarde a `GYMBRA_CHAVE_CRIPTO` num lugar seguro: sem ela, os tokens do Mercado Pago das academias precisam ser
   conectados de novo. No painel do Mercado Pago da Medeiros Labs, em Webhooks, cadastre
   `https://SEU_PROJETO.supabase.co/functions/v1/mp-webhook?conta=gymbra` com os eventos de Planos e assinaturas.

7. Preço da assinatura do Gymbra (enquanto estiver vazio, a tela mostra o WhatsApp comercial):

   ```sql
   update public.configuracoes_plataforma set preco_assinatura = 149.90;
   ```

8. Para publicar: `npm run build` gera a pasta `dist/`, que pode ir para Vercel, Netlify ou a hospedagem da Hostinger.
   Em hospedagem comum, configure o redirecionamento de todas as rotas para `index.html`
   (inclusive `/contrato/...` e `/pagamento-concluido`, que são páginas públicas).

## Códigos do livro

Crie um código no SQL Editor:

```sql
insert into public.codigos_livro (codigo, descricao)
values ('ACADEMIA2026', 'Livro A Academia que Ninguém Copia — 1ª edição');
```

Opcional: `dias_teste` (sobrepõe o padrão do livro) e `usos_max` (limite de academias por código).

Para mudar os prazos de teste de todo o sistema:

```sql
update public.configuracoes_plataforma set dias_teste_padrao = 14, dias_teste_livro = 30;
```

## Estrutura

```
supabase/migrations/0001_fase1_base.sql          base: academias, unidades, equipe, convites, teste grátis
supabase/migrations/0002_fase2_alunos_planos.sql planos, alunos, matrículas, contrato, trancamento, cancelamento
supabase/migrations/0003_fase3_financeiro.sql    cobranças, caixa, contas a pagar, relatório, Mercado Pago
supabase/migrations/0004_fase4_loja.sql          produtos, estoque, vendas, relatório da loja
supabase/migrations/0005_fase5_acesso.sql        catracas, credenciais, regras de entrada, frequência
supabase/migrations/0006_fase6_crm.sql           funil, interações, experimentais, parcerias, coach de vendas
supabase/migrations/0007_fase7_treinos.sql       anamnese, avaliação física, exercícios, fichas de treino
ponte/                                           Ponte de Acesso: programa da recepção, driver e simulador
supabase/functions/                              funções do servidor: Mercado Pago e assinatura do Gymbra
supabase/testes_fase1.sql … testes_fase7.sql     roteiros de teste do banco
src/pages/financeiro/                            telas do financeiro
src/pages/loja/                                  telas da loja (PDV, produtos, vendas, relatório)
src/pages/acesso/                                telas do acesso (hoje, frequência, catracas, regras)
src/pages/crm/                                   telas de vendas (funil, oportunidade, coach, parcerias)
src/pages/treinos/                               pendências técnicas, exercícios e modelos de ficha
src/pages/aluno/                                 anamnese, avaliação física e treino de cada aluno
src/contexts/Sessao.tsx                          login, perfil e academia atual
src/components/                                  layout, logotipo e componentes de interface
src/pages/                                       telas
src/pages/ContratoPublico.tsx                    página pública de leitura e assinatura do contrato
```

## Testado

- Migrações aplicadas em PostgreSQL 16 com o esquema `auth` do Supabase simulado.
- Fase 1: cada academia só vê os próprios dados; professor não cria unidade; convite não pode ser reutilizado;
  o último dono não pode ser removido nem rebaixado; após o teste, a conta fica somente leitura; status e prazo
  de teste não podem ser alterados pelo aplicativo.
- Fase 2: CPF duplicado bloqueado; aluno não pode ter duas matrículas vigentes; contrato sai sem nenhum campo
  `{{...}}` pendente; professor não matricula, não tranca e não cancela; outra academia não enxerga os alunos;
  trancamento de 10 dias estende o contrato em 10 dias; reativação devolve os dias não usados; multa calculada pela
  regra do plano; contrato público só é assinado com o CPF do cadastro (ou do responsável); contrato cancelado
  deixa de ser acessível pelo link.
- Fase 3: 3 parcelas de R$ 200 + taxa geradas na matrícula; R$ 100 em 3 vezes fica 33,33 + 33,33 + 33,34;
  recebimento dividido entre as áreas do combo; multa de 2% + juros de 1% ao mês por dia corretos; professor e outra
  academia não veem nada; trancar 10 dias empurra as parcelas e reativar devolve; estorno reabre e tira do caixa;
  cancelar matrícula cancela só as futuras e cria a multa; recepção não lança saída nem vê contas a pagar; conta fixa
  gera a do mês seguinte; fechamento de caixa confere o dinheiro e não fecha duas vezes; o token do Mercado Pago não
  pode ser lido pelo aplicativo; aviso repetido do Mercado Pago não baixa duas vezes; débito automático quita a parcela
  mais antiga; assinatura do Gymbra libera, tolera 7 dias e bloqueia depois; a academia não consegue alterar a própria
  data de pagamento.
- Fase 4: produto não nasce com estoque nem tem código de barras repetido; recepção não cadastra produto nem mexe
  no estoque direto; custo médio ponderado correto (10 a R$ 90 + 10 a R$ 110 = R$ 100); venda dividida pelos centros
  de custo com a soma batendo com o total; estoque insuficiente barra a venda inteira; venda na conta do aluno vira
  cobrança e, ao ser paga, entra no caixa como "Loja"; cancelar venda estorna o caixa e devolve o estoque; venda com
  cobrança já paga não pode ser cancelada antes do estorno; ajuste exige motivo; outra academia não vê nem vende nada;
  lançamento manual não consegue se passar por venda.
- Fase 5: cada regra de entrada testada uma a uma (sem matrícula, trancado, vencido, atraso dentro e fora da
  tolerância, limite de 2x por semana, liberação médica, aluno bloqueado); a saída nunca é barrada; QR renovado
  invalida o anterior; cartão não pode ficar com dois alunos; credencial de outra academia não abre nada; o dono de
  outra academia não consegue consultar a situação de um aluno; a recepção não cria ponte nem cadastra catraca; o
  token da ponte é guardado só como resumo (SHA-256); a mesma passagem enviada duas vezes grava uma vez só;
  a carteirinha abre sem login e não expõe mais nada do aluno.
- Fase 6: roteiro de vendas semeado uma vez só; oportunidade não nasce ganha nem perdida; a interação move a etapa e
  marca o retorno, mas não fecha a venda por atalho; experimental não pode ficar no passado nem com professor de fora
  da equipe; ao fechar, o aluno nasce com objetivo, origem, convênio e indicação, e a oportunidade fica travada;
  perder exige motivo e só a gestão reabre; a recepção não cadastra parceria; o professor vê as experimentais e o
  roteiro, mas não o funil; outra academia não vê nada.
- Fase 7: cálculo de gordura conferido para homem e para mulher no Pollock de 3 dobras, com a evolução entre duas
  avaliações; sem dobras, o IMC continua valendo e a gordura fica em branco; a reavaliação é marcada sozinha para
  90 dias; a recepção não vê anamnese nem avaliação (dados de saúde), mas vê as datas das pendências; aplicar um
  modelo desativa a ficha anterior; validade fora de 7 a 365 dias é recusada; renovar mantém os exercícios; a carga
  registrada volta para a ficha; e nenhuma função técnica aceita aluno de outra academia.
- Painel da plataforma: o primeiro administrador assume sozinho, o segundo não — precisa ser liberado por quem
  já está dentro; ninguém tira o próprio acesso; código do livro vira maiúsculo, recusa repetido e recusa menos
  de quatro letras; o uso do código é contado quando a academia nasce; preço negativo é recusado; estender o
  teste aceita de 1 a 365 dias; e dono de academia recebe erro em tudo: lista de códigos, criação de código,
  preço, estender teste, mudar situação, ficha da academia e lista de administradores.
- Avisos: o mesmo celular não se inscreve duas vezes (a chave nova substitui a antiga); inscrição sem endereço é
  recusada; cada pessoa vê só os aparelhos e os avisos dela; a vaga que abre na fila avisa quem esperava e não
  avisa quem cancelou; a aula cancelada avisa todos os que tinham marcado, com o motivo; treino novo e recado do
  mural avisam sozinhos; quem desliga um tipo de aviso para de recebê-lo; quem não tem celular inscrito não
  entra na fila; a rotina não duplica aviso quando roda de novo; e nem aluno nem funcionário consegue disparar
  aviso para outra pessoa ou rodar a rotina.
- Fase 11: os indicadores e o desempenho da equipe só abrem para dono e coordenador — recepção, professor e
  academia de fora recebem erro; a inadimplência conta só quem tem matrícula ativa, então nunca passa de 100%;
  o assistente responde o número certo para cada pergunta, recusa quem não atende e, quando não entende, diz
  que não sabe em vez de inventar; a escala recusa horário de fim antes do início e só a gestão monta; cada
  pessoa vê e conclui as próprias tarefas de integração e a própria avaliação, e não avalia ninguém; o painel
  da Medeiros Labs recusa dono de academia e só abre para quem está em `admins_plataforma`.
- Fase 10: o plano dos 90 dias abre sozinho na primeira matrícula e não duplica quando semeado de novo; só a
  equipe vê as tarefas e o radar — aluno e academia de fora recebem erro; o contato exige motivo; a mensagem
  pronta troca nome, valor, vencimento e dias sem vir pelos dados certos, e recusa chave que não existe; a
  pesquisa não aceita nota fora de 0 a 10 nem resposta repetida, e some da tela do aluno depois de respondida;
  o aluno enxerga só a própria resposta; nota baixa entra no radar; a TV da parede lê pelo token sem login,
  esconde anúncio vencido e recusa token inventado; a recepção não cria tela; nenhuma academia vê os
  anunciantes ou as telas da outra.
- Fase 9: o aluno só vê o que é dele (cadastro, cobranças, ficha, reservas) e não alcança nada de outro aluno
  nem de outra academia; o código de primeiro acesso não serve duas vezes nem depois de vencido; ninguém anota
  carga na ficha dos outros; ninguém cancela a reserva dos outros; aluno não abre a tela da equipe, o relatório
  de ocupação, a fila da catraca nem as funções internas; o ranking só aparece para quem é da casa; o aluno não
  publica no mural; o check-in pelo aplicativo barra quem está devendo e libera quem está em dia, devolve a mesma
  liberação se apertar de novo, e a catraca gira uma vez só — liberação vencida não gira.
- Fase 8: a reserva barra plano sem a área, dia da semana errado, data fora da grade, janela fechada, aula
  cancelada no dia e reserva repetida; lotou, o aluno vai para a fila e sobe sozinho quando alguém cancela; turma
  fixa recusa aluno além da capacidade e não aceita aula que trabalha por reserva; cancelar o dia derruba as
  reservas daquele dia e exige motivo; substituto precisa ser professor da casa; presença só depois que a aula
  aconteceu; a aula de grupo especial não aceita reserva nem presença sem liberação médica em dia e sem aferição
  aprovada no dia — nem pela presença avulsa; a água fora do padrão é marcada sozinha; academia sem a área não
  registra água; criança não entra duas vezes, não sai sem dizer quem levou, não sai com quem não está autorizado
  e não sai duas vezes; a recepção não vê aferição nem abre o relatório de ocupação; e nenhuma academia alcança
  aulas, reservas, crianças, personais ou medições da outra.
- Mídia dos exercícios: os 65 exercícios da biblioteca receberam desenho (nenhum ficou sem); o espaço de vídeos
  só aceita MP4, MOV e WEBM até 50 MB e só a equipe técnica envia, troca ou apaga — o aluno e a recepção apenas
  assistem, e nenhuma academia alcança a pasta da outra.
- Corrigido na Fase 1: a checagem de quem pode remover um membro da equipe devolvia nulo em vez de falso para quem
  não é da academia, e não barrava. O arquivo `0007` já aplica a correção em quem instalou antes.
- Ponte de Acesso testada de ponta a ponta contra um simulador de catraca Control iD (`node teste.js`): carga da
  lista no equipamento, liberação e bloqueio na hora, leitura das passagens guardadas na catraca, queda de internet
  com a catraca ainda funcionando, envio da fila quando a conexão volta, sem duplicar, e o estado sobrevivendo ao
  reinício do computador. Com equipamento real ainda é preciso testar na academia piloto.
- Funções do servidor conferidas com o Deno (tipos) e testes da criptografia do token, da assinatura dos avisos do
  Mercado Pago, das formas de pagamento e do fuso de Brasília. A conversa com a API do Mercado Pago só pode ser
  testada de verdade com uma conta conectada (use primeiro as credenciais de teste).
- Telas percorridas no navegador (computador e celular) sem erros: início, alunos, ficha, nova matrícula,
  cancelamento, novo aluno menor de idade, planos, contrato e assinatura; financeiro (cobranças, recebimento, link, régua,
  caixa, contas a pagar, relatório, configurações), ficha do aluno com financeiro, parcelamento e assinatura do Gymbra; loja (venda com troco, venda na conta, produtos
  e estoque, entrada de compra, histórico, vendas e relatório); acesso (leitura de credencial com bloqueio e
  liberação, movimento do dia, frequência, catracas, regras, carteirinha com QR); vendas (funil, ficha da oportunidade
  com o coach aberto, experimentais, parcerias e relatório); treinos (pendências, biblioteca, montagem da ficha,
  avaliação com evolução e anamnese), no computador e no celular.
- Cashback e times: o crédito não entra com o programa desligado nem em entrada barrada; conta uma vez por
  dia mesmo com várias passagens; o teto do mês trava no valor certo; o aluno não enxerga o crédito dos
  outros; usar o crédito abaixo do mínimo é recusado; usar duas vezes sem saldo é recusado; ninguém usa o
  crédito na cobrança de outro aluno; o ajuste na mão exige motivo e é só da gestão; criar time em desafio
  individual é recusado; código de time inventado é recusado; o mesmo aluno não entra em dois times do
  mesmo desafio; o time cheio recusa; e premiar duas vezes não repete o crédito.
- Parceiros de check-in: a chave de API não sai da tabela nem para o dono (só a função diz se existe); ligar
  a validação automática sem chave é recusado; o mesmo código não entra duas vezes no mesmo dia; código
  curto é recusado; o professor não valida check-in de parceiro; uma academia não valida no parceiro da
  outra nem vê os check-ins dela; a terceira pessoa numa aula de duas vagas é barrada; parceiro desligado
  não valida; e a recepção não abre a conciliação do repasse.
- Frequência corrigida: a contagem de dias treinados passou a usar o momento da passagem, e não a hora em
  que o registro chegou ao servidor. Fazia diferença quando a Ponte sobe as passagens guardadas depois de
  uma queda de internet — o dia contado podia ser o errado.
- Telas novas percorridas no navegador sem erros de console: dinheiro de volta (configuração e relatório),
  desafios da gestão com a tabela dos times, parceiros com a conciliação, check-in de parceiro com liberação
  e com recusa, crédito do aluno no celular e disputa em time no celular.
- Importador: a planilha suja de propósito foi conferida linha a linha (nome curto, CPF inválido, e-mail torto,
  31/13/1990, nascimento no futuro, pessoa repetida na planilha, plano sem valor) e só as linhas boas entraram;
  conferir não grava nada; aplicar duas vezes é recusado; a aluna que já existia foi completada e não duplicada;
  o plano que faltava foi criado na hora; a cobrança repetida é reconhecida na segunda planilha; desfazer apagou
  o lote inteiro; desfazer é recusado depois que um aluno do lote registrou entrada; a recepção não abre
  importação; e uma academia não enxerga nem aplica o lote da outra.
- Leitor de planilha testado no navegador com arquivos de verdade (.xlsx gerado pelo Excel e .csv com `;`, BOM,
  aspas e vírgula dentro do campo): datas, acentos e nomes com vírgula saíram certos nos dois.
- Corrigido no importador: UF em branco virava texto vazio e o cadastro recusava a linha; e o valor anual era
  multiplicado pelos meses. Agora a academia diz se a coluna é mensalidade ou total, e a conferência mostra o
  total antes de aplicar.
- Nota fiscal: ligar sem CNPJ, com código IBGE de menos de 7 dígitos, com código de serviço fora do formato,
  sem escolher emissor, sem credencial ou com ISS retido abaixo de 1,8% é recusado; a credencial não sai da
  tabela nem para o dono (nem com select direto); a nota não sai de cobrança em aberto; a mesma cobrança não
  gera duas notas; com ISS retido a nota exige CPF e endereço e o líquido desconta o imposto; cancelar exige
  motivo de pelo menos 10 letras e libera a cobrança para uma nota nova; reenviar só vale para nota recusada;
  o lote do mês diz nome por nome quem ficou de fora; o aluno vê só as notas dele; e a academia B não lista
  nem cancela nota da A.
- Corrigido um furo de segurança encontrado nesses testes: `marcar_nota_autorizada` e as outras funções de
  servidor estavam revogadas de `authenticated`, mas o Postgres concede execução a `public` por padrão — então
  qualquer pessoa logada podia marcar uma nota como autorizada. Agora a revogação é de `public, anon,
  authenticated`. Na mesma varredura, `feito_no_desafio` deixava um aluno consultar a frequência de qualquer
  outro e também foi revogada; as funções de gatilho ficaram como estavam, porque o Postgres já recusa
  chamá-las fora de um gatilho (conferido).
- Drivers de emissão testados sem tocar em provedor nenhum, com respostas falsas: CPF de 11 dígitos vai como
  cpf e CNPJ de 14 como cnpj, CEP sem traço, a observação entra na discriminação, o bloco de endereço some
  quando não há endereço, o valor retido só aparece com ISS retido, homologação e produção apontam para
  endereços diferentes, e a recusa é reconhecida tanto no código HTTP quanto num erro dentro de uma resposta
  200.
- Driver Hikvision (ISAPI) testado contra um simulador que exige autenticação Digest de verdade: o cabeçalho
  Digest é montado com nc, cnonce e qop; senha errada é recusada; só quem está liberado é gravado no
  equipamento; quem foi bloqueado é apagado dele na carga seguinte; cartões sobem junto; nome comprido é
  cortado no limite de 32 letras do aparelho; a foto chega à leitora facial; as passagens são lidas com
  paginação (75 de uma vez, em várias páginas); a porta abre, e a porta de saída é respeitada quando
  configurada; e equipamento fora do ar dá erro claro em vez de travar.
- Corrigido no driver Hikvision, achado pelo próprio teste: a leitura das passagens buscava por hora, que tem
  precisão de segundo, e trazia de novo tudo que tinha acontecido no mesmo segundo da última leitura — em
  produção isso duplicaria passagens. Agora quem decide o que já foi lido é o número de série do evento, e a
  janela de busca recua um segundo para não perder nada no limite.
- Driver Henry testado contra um simulador que fala o protocolo e confere o checksum: a mensagem é montada
  com STX, tamanho, checksum XOR e ETX e lida de volta; mensagem pela metade espera o resto e duas coladas
  são separadas; lixo na linha é recusado; o relógio da catraca é acertado ao conectar; o aluno em dia passa
  e vê o nome no visor; o inadimplente é barrado com o motivo no visor, sem acento e cortado em 32 letras;
  reconhece por matrícula e por cartão; quem não está na lista é barrado; cada passagem fica registrada com
  id próprio e a segunda leitura não repete; trocar a lista muda a decisão na hora; a recepção abre a
  catraca pelo sistema; e, derrubada a conexão, a Ponte reconecta sozinha e volta a decidir.
- Driver Topdata testado contra um simulador do auxiliar que fala o mesmo JSON: a porta de escuta é aberta,
  o relógio é acertado, só o cartão liberado é gravado dentro da catraca, a decisão sai na hora com o nome
  ou o motivo no visor, quem não está na lista é negado, o sentido de saída vem do complemento do evento, as
  passagens guardadas na catraca ("bilhetes") são puxadas e reconhecem o aluno pelo cartão, trocar a lista
  muda a decisão na mesma hora, a recepção abre a catraca pelo sistema, a Ponte reconecta sozinha quando o
  auxiliar cai e grava a lista de novo, e auxiliar fora do ar dá erro claro em vez de travar.
- O corte da mensagem para o visor virou um módulo só (`ponte/drivers/visor.js`), usado pela Henry (32
  letras) e pela Topdata (16): tira o acento, põe em maiúsculas e não corta palavra no meio — "Pagamento em
  atraso há 9 dias" vira "PAGAMENTO EM" no visor da Inner, e não "PAGAMENTO EM ATR".
- Preços: a tabela e as condições do teste são abertas a quem não entrou, mas a faixa de uma academia não —
  nem para a recepção dela; academia sem aluno cai na primeira faixa e com 150 sobe para a segunda; a
  academia que teve 400 alunos por 25 dias e descadastrou tudo ontem continua na faixa de 301 a 600, porque
  a média é 385; a medição diária não pode ser disparada do navegador; o desconto do leitor só vale com o
  código do livro e só dentro do prazo; o dono de academia não mexe na tabela nem nas condições; e faixa sem
  nome, faixa com preço zero fora de "sob consulta" e desconto acima de 100% são recusados.
- Mais um furo da mesma família do anterior, achado nesses testes: `faixa_da_academia` ficou acessível a
  `anon` porque o Postgres concede execução a `public` por padrão. Revogado de `public` e `anon`, junto com
  `alunos_ativos`, `media_alunos`, `salvar_faixa` e `salvar_condicoes_do_teste`.
- Modo suporte: só a Medeiros Labs entra; motivo curto é recusado; academia que não existe é recusada; antes
  de entrar, o admin não enxerga nada da academia; depois de entrar, enxerga tudo mas não grava em modo
  leitura; a academia vizinha continua fora do alcance; entrar numa encerra a sessão da outra; sair devolve
  tudo ao que era; o dono vê a lista de entradas e a recepção não.
- Faturas: emitir duas vezes na mesma competência atualiza em vez de duplicar; o boleto só é guardado pelo
  servidor; o navegador não dá baixa automática; baixar duas vezes é recusado; o dono vê só a fatura da
  própria academia, nem por select direto vê a dos outros, e não emite fatura para ninguém; o lote do mês
  pula quem está na faixa sob consulta dizendo o motivo; e o vencimento marca sozinho o que passou do prazo.
- Espelho do aluno: mostra plano, treino, cobranças em aberto, próximas aulas e crédito a quem atende na
  academia, e some para quem não está mais em suporte.
- `npm run build` sem erros de TypeScript.
