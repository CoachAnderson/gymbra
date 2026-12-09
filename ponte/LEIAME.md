# Ponte de Acesso do Gymbra

Programa pequeno que roda no computador da recepção e liga as catracas que a academia já tem ao Gymbra.

O que ela faz:

- guarda no computador a lista de quem pode entrar, atualizada a cada 30 segundos;
- responde às catracas na hora, pela rede local da academia;
- **continua funcionando sem internet**: a catraca segue liberando pela última lista, e as passagens sobem
  assim que a conexão volta;
- manda cada passagem para o Gymbra, alimentando a frequência e os avisos de ausência.

## Instalar

1. Instale o Node.js 18 ou mais novo no computador da recepção: <https://nodejs.org> (versão LTS, botão da esquerda).
2. Copie esta pasta `ponte` para o computador, por exemplo em `C:\Gymbra\ponte`.
3. No Gymbra, entre em **Acesso → Catracas e ponte**, crie a ponte e copie o token. Ele aparece uma única vez.
4. Cadastre cada catraca na mesma tela e copie o id de cada uma com o botão **Copiar id**.
5. Copie `config.exemplo.json` para `config.json` e preencha:

   ```json
   {
     "url": "https://SEU-PROJETO.supabase.co",
     "token": "gpa_...",
     "intervaloSegundos": 30,
     "porta": 8787,
     "dispositivos": [
       {
         "id": "id-copiado-do-painel",
         "nome": "Catraca da entrada",
         "fabricante": "control_id",
         "endereco": "192.168.0.50",
         "usuario": "admin",
         "senha": "admin",
         "sentido": "entrada",
         "modo": "lista"
       }
     ]
   }
   ```

6. Abra o Prompt de Comando na pasta e rode:

   ```
   node ponte.js
   ```

   Deve aparecer "conectado ao Gymbra" e o número de alunos liberados.

Para iniciar junto com o Windows, crie um atalho para `node.exe ponte.js` dentro da pasta
`shell:startup` (tecla Windows + R, digite `shell:startup`).

## Os dois modos de trabalho

- **`"modo": "lista"`** — a ponte envia os usuários e os cartões para dentro da catraca, e a catraca decide
  sozinha. É o mais seguro: funciona mesmo com o computador desligado. Hoje implementado para **Control iD**
  (iDBlock, iDBlock Next, iDAccess, iDFace).
- **`"modo": "online"`** — a catraca pergunta à ponte a cada passagem. Serve para qualquer equipamento que
  aceite um "servidor de validação", e para leitores de QR Code ligados ao computador.
  Aponte o equipamento para `http://IP-DO-COMPUTADOR:8787`. A ponte responde em dois formatos:

  | Endereço | Para quem |
  | --- | --- |
  | `POST /acesso` com `{"valor": "...", "tipo": "qrcode", "dispositivo": "id"}` | formato próprio, para leitores e integrações |
  | `POST /new_user_identified.php` | formato que a Control iD usa no modo online |
  | `GET /saude` | mostra se a ponte está conectada, quantos alunos tem na lista e quantas passagens estão na fila |

## Henry, Topdata e outras marcas

Essas marcas fornecem um SDK para integradores. Enquanto o driver não fica pronto, use o modo online:
a maioria dos equipamentos aceita apontar para um servidor de validação na rede local, que é o que a ponte é.

## Testar sem equipamento

A pasta traz um simulador de catraca Control iD. Para rodar o teste completo (catraca simulada,
servidor simulado do Gymbra, queda de internet e volta):

```
node teste.js
```

Para brincar com o simulador separado:

```
node simulador-controlid.js 8080
```

## Arquivos

```
ponte.js                 programa principal: sincronização, fila e servidor local
drivers/controlid.js     conversa com as catracas Control iD
simulador-controlid.js   catraca de mentira, para testes
teste.js                 teste de ponta a ponta
config.exemplo.json      modelo de configuração
estado.json              criado sozinho: lista de alunos e passagens ainda não enviadas
```

Não compartilhe o `config.json` nem o `estado.json`: eles têm o token da academia.

## Quais equipamentos a Ponte conversa

| Fabricante | Como conversa | Situação |
| --- | --- | --- |
| Control iD (iDBlock, iDBlock Next, iDAccess, iDFace) | API REST do equipamento, na rede local | pronta e testada contra simulador |
| Hikvision (catracas, leitoras faciais e controladores de porta) | ISAPI, a API HTTP do equipamento, com autenticação Digest | pronta e testada contra simulador |
| Henry (Primme Acesso 8X e SF, Argos) | protocolo próprio por socket TCP, porta 3000 | pronta e testada contra simulador |
| Intelbras, Topdata, ZKTeco | — | ainda não: dá para usar no modo online ou pelo QR Code |

Cada fabricante é um arquivo em `drivers/`. Para ligar um novo, escreva o driver com os quatro métodos
(`enviarLista`, `lerPassagens`, `liberarGiro` e, quando houver facial, `enviarFoto`) e acrescente ao mapa
`DRIVERS` no alto de `ponte.js`. A tela de catracas avisa quando o fabricante escolhido ainda não tem driver.

### Hikvision

- Use o mesmo usuário e senha com que você entra na página do equipamento. A senha fica **só neste
  computador**, no `config.json`: ela nunca sobe para a nuvem.
- `porta` é o número da porta no equipamento (quase sempre 1). `porta_saida` só é preciso quando a mesma
  leitora controla a saída por outra porta.
- Para testar sem equipamento: `node teste-hikvision.js` sobe um simulador que exige Digest de verdade e
  confere a carga da lista, o bloqueio, os cartões, a foto da facial, a leitura das passagens (inclusive com
  paginação e sem repetir o que já foi lido) e a abertura da porta.

### Henry

A Henry trabalha ao contrário das outras: em vez de receber a lista e decidir sozinha, ela **pergunta ao
sistema a cada leitura** e espera a resposta. Quem responde é esta Ponte, no computador da recepção, com a
última lista sincronizada na memória — por isso a catraca continua funcionando mesmo com a internet fora.

- Não precisa de usuário e senha: a conversa é por socket TCP, normalmente na porta 3000.
- A Ponte mantém a conexão aberta, acerta o relógio da catraca ao conectar e reconecta sozinha se a linha
  cair.
- A mensagem que aparece no visor é a mesma que o painel mostra ("Pagamento em atraso há 9 dias"), sem
  acento e cortada em 32 letras, que é o que cabe no equipamento.
- Para testar sem equipamento: `node teste-henry.js` sobe um simulador que fala o protocolo (com conferência
  de checksum) e confere a montagem e a leitura das mensagens, a decisão na hora, o bloqueio com o motivo no
  visor, o reconhecimento por matrícula e por cartão, as passagens registradas, a troca de lista e a
  reconexão depois de uma queda.
- O protocolo veio do trabalho de engenharia reversa publicado em
  https://github.com/juliolvfilho/henry-php, testado pelo autor nos modelos Primme Acesso 8X e SF.

### Para ligar Intelbras, Topdata ou ZKTeco

Os datasheets da linha Bio-T da Intelbras dizem que a integração é por API/CGI e mandam consultar o manual de
integração da linha, na página do produto. A Topdata trabalha com SDK para integradores. Nos dois casos é
preciso ter o documento em mãos: escrever o driver "no chute" daria um código que parece pronto e falha na
academia. Com o manual — ou com um trabalho de engenharia reversa publicado, como o que serviu para a Henry
— o driver sai no mesmo molde, com simulador e teste.
