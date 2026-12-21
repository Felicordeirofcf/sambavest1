# Automações da Samba Vest

Tudo gira em torno do **pedido no WooCommerce**. Quando o pedido muda, o WooCommerce avisa o site
(webhook) e o site faz o resto sozinho. A cada 30 minutos uma rotina passa de novo nos pedidos, para
pegar o que tiver falhado e buscar códigos de rastreio.

```
Cliente paga (AppMax) ──► WooCommerce "Processando"
                              │ webhook
                              ▼
                    /api/webhooks/woocommerce
                              │
     ┌───────────────┬────────┴────────┬──────────────────┬──────────────────┐
     ▼               ▼                 ▼                  ▼                  ▼
 Aviso ao cliente  Alerta p/ loja   Bling: pedido      Bling: NF-e     Melhor Envio: envio
 (WhatsApp/e-mail) (e-mail)         de venda           (opcional)      + etiqueta (opcional)
                                                                              │
                         rotina a cada 30 min (/api/cron/automacao) ◄─────────┘
                         • busca o rastreio → avisa o cliente → pedido "Concluído"
                         • lembra quem gerou Pix e não pagou
                         • sincroniza o estoque Bling → WooCommerce (opcional)
```

Cada etapa grava uma marca no pedido (campos `_sv_*`). Por isso nada é feito duas vezes, mesmo que o
webhook chegue repetido. Se alguma etapa der erro, aparece uma nota "⚠️ Automação" no pedido e chega um
e-mail para `EMAIL_ADMIN`. A rotina tenta de novo na próxima passada.

Pedidos com mais de 15 dias não são tocados (evita mandar pedidos antigos para o Bling ou mensagens
para clientes antigos ao ligar a automação).

Todas as variáveis estão em `.env.example`. Cadastre-as na Vercel (Settings → Environment Variables)
e faça um novo deploy.

---

## 1. Base (obrigatório)

1. **CRON_SECRET**: invente uma senha longa e coloque na Vercel.
2. **Upstash Redis**: na Vercel, abra Storage → Upstash (Redis) → conecte ao projeto. Isso cria
   `KV_REST_API_URL` e `KV_REST_API_TOKEN`. É obrigatório para o Bling (guarda o token que o Bling
   troca a cada renovação) e evita processar o mesmo pedido duas vezes ao mesmo tempo.
3. **Webhook do WooCommerce**: WooCommerce → Configurações → Avançado → Webhooks → Adicionar.
   Crie dois, com status **Ativo**:
   - Tópico **Pedido criado**
   - Tópico **Pedido atualizado**

   Para os dois, use a URL `https://SEU-SITE/api/webhooks/woocommerce` e o mesmo **Segredo**. Coloque esse
   segredo em `WC_WEBHOOK_SECRET`.
4. **Rotina a cada 30 min** (o agendamento do GitHub é "melhor esforço" e às vezes passa horas sem rodar;
   para a Black Friday, cadastre também um cron externo grátis, como o cron-job.org, chamando
   `https://sambavest.com/api/cron/automacao?modo=fundo` a cada 15 min (o `modo=fundo` faz o site responder
   na hora e trabalhar em segundo plano, porque o cron-job.org grátis espera no máximo 30 s) com o cabeçalho
   `Authorization: Bearer <CRON_SECRET>`): no GitHub do projeto, abra Settings → Secrets and variables → Actions e
   crie `SITE_URL` (ex.: `https://sambavest.com`) e `CRON_SECRET` (o mesmo da Vercel). O workflow
   `.github/workflows/automacao.yml` passa a rodar sozinho. Ele também pode ser disparado à mão em
   Actions → Automação da loja → Run workflow. O `vercel.json` ainda roda tudo uma vez por dia como
   reserva.

### Conferir a Base

- **Gerar o CRON_SECRET**: no terminal, `openssl rand -hex 32` (ou um gerador de senhas com 40+
  caracteres, só letras e números). Use exatamente o mesmo valor na Vercel e no GitHub.
- **Certificado de `api.sambavest.com`**: o site agora exige HTTPS válido ao falar com o WooCommerce.
  Teste em https://www.ssllabs.com/ssltest/ — nota A/B e **sem "Chain issues"**. Se faltar o
  certificado intermediário, o navegador abre normal mas o servidor da Vercel recusa a conexão
  (checkout e automações param). Na hospedagem, reemita/reinstale o Let's Encrypt com a cadeia completa.
- **Webhooks**: em WooCommerce → Avançado → Webhooks, a coluna de status deve continuar **Ativo**.
  Ao editar um webhook, o fim da página mostra as últimas entregas: o esperado é resposta **200**.
  Resposta **401** = o Segredo do webhook é diferente de `WC_WEBHOOK_SECRET` na Vercel.
- **Rotina**: em GitHub → Actions → Automação da loja → Run workflow. O passo "Chamar
  /api/cron/automacao" deve terminar verde e mostrar `"ok":true`.

## Checkout: preço e frete

O navegador só envia **ID da variação, quantidade, forma de pagamento e serviço de frete**. O servidor
(`app/api/checkout`) busca o preço atual de cada variação no WooCommerce, aplica os 10% do Pix
(o pedido mostra o preço cheio e o desconto) e refaz a cotação no Melhor Envio para cobrar o frete
real (a opção de frete mais barata sai grátis a partir de R$ 300 em produtos, mesma regra da
calculadora; antes era só o PAC, que o Melhor Envio nem sempre oferece para o trecho). Para mudar o desconto
do Pix, altere `METODOS` em `app/api/checkout/route.ts` e o texto do checkout.

## 2. Bling: pedido de venda, NF-e e estoque

### 2.1 Criar o aplicativo e autorizar

1. Antes, configure o Upstash (item 1.2). Sem ele os tokens do Bling não ficam salvos.
2. No Bling, abra Central de Extensões → Área do Integrador → Criar aplicativo (tipo **Aplicativo
   privado / uso próprio**).
   - Link de redirecionamento: `https://SEU-SITE/api/bling/callback` (o domínio que está no ar, com `https`)
   - Escopos: **Contatos**, **Pedidos de Venda**, **Produtos**, **Estoques**, **Notas Fiscais** e
     **Formas de Pagamento**. Para o Financeiro do painel, inclua também **Contas a Receber**, **Contas a
     Pagar** e **Categorias Financeiras**. Se faltar Formas de Pagamento, o pedido vai sem parcela e o Bling usa a
     forma padrão dele.
3. Copie o Client ID e o Client Secret para `BLING_CLIENT_ID` e `BLING_CLIENT_SECRET` na Vercel e faça o deploy.
4. Entre no painel do site (`/painel/integracoes`) e clique em **Conectar Bling** (logado no Bling como
   administrador) e depois em Autorizar. Por segurança, o site só aceita autorizações iniciadas por esse
   botão: o link de convite do Bling e links montados à mão são recusados.
5. O Bling volta para `/api/bling/callback`. Se aparecer **"Bling conectado!"**, terminou. O token vale 6 h
   e é renovado sozinho. Se o refresh token ficar 30 dias sem uso, ou se você mudar os escopos, autorize de novo.
6. (Opcional) Se você tem uma loja "Site" cadastrada no Bling (Preferências → Integrações → Lojas virtuais),
   coloque o ID dela em `BLING_LOJA_ID`. Os relatórios do Bling separam as vendas do site.

### 2.2 SKU: o código que liga tudo

O **código do produto no Bling** tem que ser igual, letra por letra, ao **SKU da variação no
WooCommerce**. Exemplo para uma camisa com tamanhos:

| WooCommerce (variação)          | Bling (variação do produto)    |
|---------------------------------|--------------------------------|
| Camisa Beija-Flor 2027 — P      | código `BF27-BASICA-P`         |
| Camisa Beija-Flor 2027 — M      | código `BF27-BASICA-M`         |
| Camisa Beija-Flor 2027 — G      | código `BF27-BASICA-G`         |

- Padrão sugerido: `ESCOLA+ANO-MODELO-TAMANHO`, só letras maiúsculas, números e hífen. Sem espaço nem acento.
- No Bling, cadastre o produto como **"Com variações"** e dê um código a cada variação. O código do
  produto pai (ex. `BF27-BASICA`) não é usado pela automação.
- Cada SKU tem que ser único nos dois sistemas.
- Para conferir: rode `?tarefa=estoque` (abaixo). A lista `semSkuNoBling` mostra os SKUs do
  WooCommerce que não existem no Bling.

O que acontece se um SKU não existir no Bling:
- com a NF-e desligada, o pedido de venda é criado mesmo assim, com um aviso na nota do pedido;
- com a NF-e ligada, o pedido **não** vai para o Bling, porque a nota sairia sem NCM e seria rejeitada.
  Chega um alerta por e-mail. Cadastre o produto e a rotina envia o pedido na próxima passada.

### 2.3 Liga/desliga

- `BLING_ENVIAR_PEDIDOS=true`: cria o pedido de venda quando o pagamento é aprovado. O cliente é
  procurado pelo CPF/CNPJ (e tem o endereço atualizado) ou criado como consumidor final
  não contribuinte. O total no Bling fecha com o total pago no site.
- `BLING_EMITIR_NFE=true`: gera a NF-e a partir do pedido, envia para a SEFAZ e guarda a chave quando
  ela é autorizada. Se a SEFAZ rejeitar, chega um alerta. Corrija a nota no Bling e envie por lá; a
  automação pega a chave sozinha. **Leia o item 2.4 antes de ligar.**
- `BLING_SINCRONIZAR_ESTOQUE=true`: copia o saldo do Bling (saldo virtual, já sem as reservas) para o
  WooCommerce. Só altera variações que estão com **Gerenciar estoque** ligado no WooCommerce, então
  peças sob encomenda continuam sempre disponíveis. Produto zerado no Bling também é zerado no site.
  Para não vender o que já saiu, configure o Bling para **baixar o estoque pela NF-e** (na natureza
  de operação) **ou** pelo pedido de venda. Escolha só um dos dois, senão a baixa sai em dobro.

  **Cuidado com SKU repetido.** A sincronização casa pelo SKU, e o Bling tem um saldo por código.
  Se duas ou mais variações do WooCommerce dividem o mesmo SKU, todas recebem aquele mesmo número e
  o estoque disponível no site passa a ser um múltiplo do real. Em 08/12/2026, quando a
  sincronização foi ligada, havia 8 variações nessa situação: `BF25` em três variações do Salgueiro
  2025, `SV-16705006189` em quatro do Viradouro 2025 e `SV-16705006216` em duas do Salgueiro 2025.
  Provavelmente é daí que vem a Beija-Flor UNISEX/XGG com saldo **negativo (-4)**: SKU mal amarrado,
  baixa de estoque caindo na variação errada. Confira em Painel → Estoque → "SKU faltando/duplicado"
  e dê um código único a cada variação antes de confiar no saldo delas.

### Diagnóstico (só leitura)

Para conferir a configuração sem entrar no WooCommerce nem no Bling: GitHub → Actions → **Automação da
loja** → Run workflow → tarefa `diagnostico`. O log do passo "Chamar /api/cron/automacao" mostra, com
`ok` / `atenção` / `erro` em cada item:

- se as chaves estão na Vercel e se os tokens do Bling estão salvos no Upstash;
- a natureza de operação padrão de venda e as formas de pagamento Pix e cartão no Bling;
- os SKUs do site que não existem no Bling, e os produtos sem SKU;
- os produtos sem NCM no Bling (confere até 15);
- os pedidos pagos dos últimos 15 dias, com o ID no Bling, a NF-e e o erro de cada um.

Nada é alterado. Também funciona com
`curl -H "Authorization: Bearer $CRON_SECRET" "https://SEU-SITE/api/cron/automacao?tarefa=diagnostico"`.

### 2.4 Antes de ligar a NF-e: dados fiscais

Confira isto com o seu contador. Um erro aqui gera nota rejeitada ou imposto errado.

1. **Certificado digital A1** enviado ao Bling (Preferências → Certificado digital). Configure também
   a série e o próximo número da NF-e.
2. **Dados da empresa** (Preferências → Dados da empresa): CNPJ, inscrição estadual, endereço e
   **regime tributário**. Para Simples Nacional, use CRT 1. Se a receita passar do sublimite, o CRT é 2.
   Para Lucro Presumido ou Real, o CRT é 3.
3. **Natureza de operação** (Preferências → Naturezas de operação). Deixe uma "Venda de mercadoria"
   marcada como **padrão de venda**, porque é essa que o Bling usa ao gerar a nota a partir do pedido.
   Dentro dela:
   - CFOP dentro do estado: **5102** (revenda de mercadoria comprada de terceiros) ou **5101** (produção
     própria).
   - CFOP para outro estado, consumidor final pessoa física: **6108** (revenda) ou **6107** (produção
     própria). Use 6102/6101 só para clientes contribuintes de ICMS.
   - No Simples Nacional, o ICMS costuma ser **CSOSN 102**. PIS e COFINS dependem do regime; o contador define.
   - Marque se essa natureza **lança estoque** (veja o item 2.3).
   - Marque **consumidor final** e indicador de presença **2 (operação pela internet)**.
     Intermediador: **sem intermediador**, porque a venda é no site próprio e a AppMax só processa o
     pagamento.
4. **Cadastro de cada produto** (ou do produto pai das variações):
   - **NCM**. Para camiseta de malha: **6109.10.00** se for de algodão, **6109.90.00** se for de poliéster
     ou outra fibra (o caso das camisas sublimadas). Camisa de malha com gola e botões pode ser 6105.
     Confirme com o contador.
   - **Origem**: 0 (nacional), a menos que a peça seja importada.
   - Unidade `UN`, peso, e GTIN/EAN (ou "SEM GTIN").
   - CEST: em geral não se aplica a vestuário.
5. **Teste**: emita uma NF-e à mão no Bling, a partir de um pedido, e veja se é autorizada. Só depois
   ligue `BLING_EMITIR_NFE=true`.
6. Com a NF-e ligada, o Melhor Envio espera a autorização da nota e manda a chave junto com a etiqueta.

## 3. Melhor Envio: etiqueta e rastreio

1. No Melhor Envio, abra Configurações → Tokens → Gerar token, com permissões de carrinho, envio e
   compra. Coloque em `MELHOR_ENVIO_TOKEN` (é o mesmo token já usado na cotação de frete).
2. Preencha os dados do remetente (`REMETENTE_*` e `CEP_ORIGEM`).
3. Com `MELHOR_ENVIO_CRIAR_ENVIOS=true`, cada pedido pago entra no **carrinho** do Melhor Envio já
   com o serviço escolhido pelo cliente no checkout. Você só confere e paga lá.
4. Com `MELHOR_ENVIO_COMPRAR_ETIQUETA=true`, a etiqueta é paga com o saldo da carteira e gerada
   sozinha. O link para imprimir aparece numa nota do pedido e chega por e-mail.
5. Quando a encomenda é postada, o código de rastreio é buscado, o cliente é avisado e o pedido é
   concluído. Isso acontece pela rotina de 30 minutos ou, se o webhook estiver ligado (abaixo), na hora.

**Pacote (frete do checkout = etiqueta):** a cotação e a etiqueta usam a mesma caixa e o mesmo peso:
`CAIXA_LARGURA_CM` × `CAIXA_ALTURA_CM` × `CAIXA_COMPRIMENTO_CM` e
`PESO_POR_PECA_KG` × peças + `PESO_CAIXA_KG`. Se o peso declarado for menor que o real, os Correios
cobram a diferença depois.

**Serviços na cotação:** `MELHOR_ENVIO_SERVICOS` (padrão `1,2,17,3,4,31,27`: PAC, SEDEX, Mini Envios, Jadlog
.Package e .Com, Loggi Express e Jadlog .Package Centralizado). Transportadoras que exigem agência de postagem (Jadlog, Azul, Latam...) precisam da
agência em `MELHOR_ENVIO_AGENCIAS` (ex.: `3:12345,4:12345`). Sem ela, o envio não entra no carrinho e
chega um alerta.

**Webhook (rastreio na hora, opcional):**
1. No Melhor Envio, abra Integrações → Área Dev e crie um aplicativo (se ainda não tiver).
2. Gere o token **por esse aplicativo** e use-o em `MELHOR_ENVIO_TOKEN`. O Melhor Envio só manda
   webhooks de envios criados pelo mesmo aplicativo; um token criado em Configurações → Tokens não
   dispara webhooks.
3. No aplicativo, clique em **Novo webhook** com a URL `https://SEU-SITE/api/webhooks/melhorenvio`.
4. Coloque o **client secret** do aplicativo em `MELHOR_ENVIO_WEBHOOK_SECRET`.

Com o webhook, a postagem avisa o cliente na hora. Cancelamentos e problemas na entrega viram nota no
pedido e alerta por e-mail. A rotina de 30 minutos continua como reserva.

**Testar no sandbox:** crie uma conta em sandbox.melhorenvio.com.br, gere um token lá e use
`MELHOR_ENVIO_SANDBOX=true`. A cotação e os envios passam a ir para o sandbox, que só tem Correios e
Jadlog. A carteira do sandbox pode ser carregada com saldo fictício. Lá, a etiqueta muda de status sozinha
a cada 15 minutos até "entregue", o que permite testar o rastreio e o webhook.

Se a NF-e estiver ligada, o envio espera a NF-e ser autorizada e usa a chave dela. Sem NF-e, vai como
declaração de conteúdo.

**Envio sem Melhor Envio:** no pedido do WooCommerce, adicione o campo personalizado `_sv_rastreio`
com o código. O cliente é avisado na hora. O campo do plugin "Correios for WooCommerce"
(`_correios_tracking_code`) também funciona.

## 4. Avisos ao cliente (WhatsApp e e-mail)

### WhatsApp pela Evolution (sem a API oficial)
Sem `WHATSAPP_TOKEN`, com a Evolution conectada, os avisos de **pagamento aprovado** e **pedido enviado**
(com o rastreio) saem como mensagem normal pelo WhatsApp da loja, só para números que têm WhatsApp, e
aparecem na conversa do cliente no painel. O lembrete de Pix pela Evolution é o de `WHATSAPP_LEMBRETES`.
Para mandar o rastreio pelo WhatsApp a pedidos já enviados que só foram avisados por e-mail (últimos
10 dias), rode a tarefa `rastreio-whatsapp` algumas vezes (6 por rodada, até `restantes` chegar a 0).

### WhatsApp (API oficial da Meta)
1. Em developers.facebook.com, crie um app do tipo Business e adicione o WhatsApp. Use um número que
   **não** esteja no app WhatsApp comum.
2. Gere um token permanente (Usuário do sistema no Gerenciador de Negócios) e pegue o
   *Phone number ID*. Coloque em `WHATSAPP_TOKEN` e `WHATSAPP_PHONE_NUMBER_ID`.
3. Crie e aprove os **templates** (categoria **Utilidade**, idioma **Português (BR)**). Os nomes e a
   ordem das variáveis precisam ser exatamente estes. Textos sugeridos na seção 5.4.

| Template              | Quando                         | Variáveis                                          |
|-----------------------|--------------------------------|----------------------------------------------------|
| `pagamento_aprovado`  | pagamento aprovado             | {{1}} nome, {{2}} nº do pedido                     |
| `pedido_enviado`      | rastreio disponível            | {{1}} nome, {{2}} pedido, {{3}} código, {{4}} link |
| `lembrete_pix`        | Pix gerado e não pago (1h)     | {{1}} nome, {{2}} pedido, {{3}} valor, {{4}} link  |
| (opcional) recebido   | pedido criado, antes de pagar  | {{1}} nome, {{2}} pedido, {{3}} valor              |
| (opcional) alerta     | alerta de mensagem para você   | {{1}} cliente, {{2}} trecho da mensagem            |

### E-mail (Resend)
1. Crie uma conta em resend.com e verifique o domínio `sambavest.com`.
2. Preencha `RESEND_API_KEY`, `EMAIL_REMETENTE` e `EMAIL_ADMIN` (recebe os alertas da loja).
3. `AVISOS_EMAIL_EVENTOS` define o que também vai por e-mail. O padrão é `enviado,pixLembrete`,
   porque o WooCommerce já manda os e-mails de pagamento aprovado e de pedido concluído.

## 5. Atendimento pelo WhatsApp (mensagens recebidas)

Quando um cliente escreve para o número da loja, a Meta avisa o site (`/api/webhooks/whatsapp`). O site:

1. **Guarda a conversa** no Upstash (últimas 60 mensagens por cliente, por 30 dias).
2. **Avisa você** por e-mail (`EMAIL_ADMIN`) e/ou WhatsApp (`WHATSAPP_NUMERO_DONO`). No máximo um alerta
   por conversa a cada 15 min (`WHATSAPP_ALERTA_INTERVALO_MIN`); quando a dúvida precisa de uma pessoa,
   o alerta vai sempre.
3. **Responde sozinho** as dúvidas simples, se `WHATSAPP_RESPOSTAS_AUTOMATICAS=true`:
   - *Status do pedido* ("cadê meu pedido", "pedido 1234", "rastreio"): procura no WooCommerce pelo
     telefone de quem escreveu ou pelo número do pedido. Só responde se o telefone do pedido for o mesmo
     de quem perguntou. Mostra até 3 pedidos dos últimos 180 dias, com o rastreio.
   - *Prazo* ("quanto tempo demora", "quando chega", "prazo"): responde "O prazo de envio é de 3 a 7
     dias úteis." Para mudar, preencha `WHATSAPP_RESPOSTA_PRAZO`.
   - *Tabela de tamanhos* e *boas-vindas*: só se o texto estiver preenchido em
     `WHATSAPP_RESPOSTA_TAMANHOS` e `WHATSAPP_RESPOSTA_BOAS_VINDAS`.
   - Qualquer outra coisa (ou áudio, foto etc.): **passa para você**. A conversa fica marcada como
     "humano" e o robô não responde mais nela por 12 h (`WHATSAPP_HUMANO_SILENCIO_HORAS`). Se
     `WHATSAPP_RESPOSTA_HUMANO` estiver preenchido, o cliente recebe esse texto.

### 5.1 Ligar o webhook na Meta
1. Invente um texto qualquer e coloque em `WHATSAPP_VERIFY_TOKEN`.
2. Em developers.facebook.com → seu app → Configurações do app → Básico, copie a **Chave secreta do
   aplicativo** para `WHATSAPP_APP_SECRET`. Faça o deploy.
3. Em WhatsApp → Configuração → Webhook → Editar:
   - URL de retorno: `https://SEU-SITE/api/webhooks/whatsapp`
   - Token de verificação: o mesmo `WHATSAPP_VERIFY_TOKEN`
   - Depois de salvar, em **Campos do webhook**, assine `messages`.
4. Se o app ainda estiver em modo de desenvolvimento, só chegam mensagens de números cadastrados como
   teste. Para receber de qualquer cliente, publique o app (modo Ativo).

### 5.2 Alertas no seu WhatsApp
A Meta só deixa a loja mandar texto livre para quem falou com ela nas últimas 24 h. Por isso:
- Mande qualquer mensagem do seu celular (`WHATSAPP_NUMERO_DONO`) para o número da loja. Isso abre a
  janela por 24 h e os alertas chegam no seu WhatsApp. Suas mensagens não aparecem como cliente.
- Fora da janela, o alerta vai pelo template `WHATSAPP_TEMPLATE_ALERTA_DONO` (se você criar um) e
  sempre por e-mail.
- Para testar como cliente, use **outro** celular.

### 5.3 Painel `/atendimento`
Abra `https://SEU-SITE/atendimento` (ou o item "Atendimento WhatsApp" do painel). A senha é a mesma do painel (`PAINEL_SENHA`); se quiser uma senha só para o atendimento, crie `ATENDIMENTO_SENHA`. O botão "Voltar ao painel" leva de volta ao `/painel`. Mostra as conversas dos últimos 30 dias,
as mensagens não lidas, os avisos automáticos enviados (com status entregue/lida/falhou) e permite
**responder** enquanto a janela de 24 h estiver aberta. "Devolver ao robô" tira a marca de "humano".

O **Simulador do robô** (`/atendimento/simulador`) mostra o que o robô responderia a uma mensagem,
sem enviar nada. Funciona antes de conectar a Meta (o status do pedido usa o WooCommerce de verdade).

Sem coexistência (5.5), o número ligado à API não funciona no app WhatsApp. Nesse caso, responda pelo
painel.

### 5.4 Templates: como criar e aprovar
Em business.facebook.com → WhatsApp Manager → Modelos de mensagem → Criar modelo:
- Categoria **Utilidade** (aviso sobre um pedido do cliente). Se a Meta reclassificar como Marketing,
  tire palavras de venda ("promoção", "aproveite").
- Idioma **Português (BR)** → `pt_BR` (`WHATSAPP_TEMPLATE_IDIOMA`).
- Nome exatamente como na tabela da seção 4, em minúsculas.
- Regras que mais reprovam: o texto **não pode começar nem terminar com uma variável**; não pode ter
  duas variáveis coladas; precisa ter mais texto fixo que variáveis; preencha os **exemplos** de cada
  variável no formulário.

Textos sugeridos (ajuste à vontade, mantendo a ordem das variáveis):

`pagamento_aprovado`
> Oi, {{1}}! O pagamento do seu pedido #{{2}} na Samba Vest foi aprovado. Agora vamos separar e enviar, e você recebe o código de rastreio por aqui.

`pedido_enviado`
> Oi, {{1}}! Seu pedido #{{2}} da Samba Vest foi enviado. Código de rastreio: {{3}}. Acompanhe a entrega em {{4}} . Qualquer dúvida, é só responder esta mensagem.

`lembrete_pix`
> Oi, {{1}}! O Pix do seu pedido #{{2}} ({{3}}) ainda não foi pago. Para concluir, acesse {{4}} . Se já pagou, pode ignorar esta mensagem.

`alerta_atendimento` (opcional, para você)
> Nova mensagem no WhatsApp da loja de {{1}}: "{{2}}". Responda pelo painel de atendimento.

Teste cada template, depois de aprovado, gerando um pedido de teste com o seu telefone. Se a mensagem
não chegar, o site manda um e-mail "WhatsApp não entregue" com o motivo dado pela Meta
(ex.: 132001 = template não existe nesse idioma; 131026 = número sem WhatsApp; 132000 = número
de variáveis diferente do template).

### 5.5 Coexistência: continuar usando o app WhatsApp Business

Com a coexistência, o número da loja **continua no app WhatsApp Business** (celular e PC) e também fica
ligado à API. Você atende pelo app como sempre, e o site recebe tudo: guarda no painel, manda os avisos
automáticos (templates) e responde as dúvidas simples.

**Conectar (feito uma vez, pelo celular que tem o WhatsApp Business):**
1. Atualize o app WhatsApp Business no celular.
2. Em developers.facebook.com → seu app → WhatsApp → Configuração da API → **Adicionar número de
   telefone**, escolha a opção de **conectar um número que já está no app WhatsApp Business**. A Meta
   mostra um QR code ou manda um aviso para o app; confirme no celular. Aceite compartilhar o histórico
   de conversas, se perguntar.
   - Se essa opção não aparecer, a Meta ainda não liberou a coexistência por este caminho para a sua
     conta. Ela também é oferecida pelos parceiros oficiais da Meta (BSPs). **Não** use a opção de
     cadastrar o número do zero: isso tira o número do app.
3. Pegue o **Phone number ID** do número conectado → `WHATSAPP_PHONE_NUMBER_ID`. Gere o token
   permanente (seção 4) → `WHATSAPP_TOKEN`.
4. No webhook (5.1), assine os campos **`messages`** e **`smb_message_echoes`**.
5. Na Vercel: `WHATSAPP_COEXISTENCIA=true`. Faça o deploy.

**Como fica no dia a dia:**
- Mensagem de cliente: aparece no app, como sempre, e também no painel. Se as respostas automáticas
  estiverem ligadas, o robô responde o que reconhecer (a resposta aparece no app também).
- Quando **você** responde pelo app (celular ou PC), o site recebe a cópia ("pelo app" no painel) e o
  robô fica quieto naquela conversa por 12 h. Assim ele não fala por cima de você.
- Alertas: por padrão (`WHATSAPP_ALERTAS` vazio) só chegam quando a dúvida precisa de você, porque o
  resto você já vê no app.
- Os avisos de pedido (pagamento aprovado, enviado, Pix) saem do mesmo número da loja e aparecem no app.

**Cuidados:**
- Abra o app WhatsApp Business no celular de vez em quando (a Meta exige uso regular do app, em torno
  de pelo menos uma vez a cada 14 dias, para manter a coexistência ativa).
- Alguns recursos do app ficam limitados com a API ligada (ex.: mensagens temporárias, ver uma vez,
  listas de transmissão). Os grupos continuam só no app e não passam pelo site.
- Confira, depois de conectar, se o WhatsApp do PC continua conectado. Se cair, conecte de novo pelo QR
  code no PC.

### 5.1 Alternativa: WhatsApp pela Evolution API (QR Code)

Para ver e responder as conversas no painel sem a API oficial da Meta. **Não há robô**: nada é enviado
sozinho, só o que você escreve no painel.

1. Suba um servidor da [Evolution API](https://doc.evolution-api.com) (v2), por exemplo um template
   pronto no Railway ou Docker numa VPS (com Postgres e Redis). Defina nele a chave global
   `AUTHENTICATION_API_KEY`.
2. Na Vercel cadastre `EVOLUTION_URL`, `EVOLUTION_API_KEY` (a mesma chave global),
   `EVOLUTION_WEBHOOK_TOKEN` (senha longa qualquer) e, se quiser, `EVOLUTION_INSTANCIA`. Redeploy.
3. Painel → **Conexão WhatsApp** → "Criar conexão e gerar QR Code". No celular: WhatsApp Business →
   Dispositivos conectados → Conectar um dispositivo → ler o QR.
4. As mensagens chegam em `/api/webhooks/evolution?token=...` e aparecem no CRM (inclusive as que você
   manda pelo celular). Grupos e status ficam de fora. Sem a janela de 24 h da Meta.

**Cuidados:** não é oficial. Atenda 1 a 1 e não use para disparos em massa, o WhatsApp pode bloquear o
número. Se a API oficial (`WHATSAPP_TOKEN`) também estiver ligada, as respostas saem pela oficial.

### 5.2 Alertas no celular do dono

Painel → **Alertas no celular**. Cada alerta pode ser ligado ou pausado (o de **venda paga começa
pausado**):

| Alerta | Quando |
|---|---|
| Venda paga | cada pedido pago (itens, cidade e total do dia) |
| Pagamento recusado | pedido com status "Falhou" |
| Erro em pedido | falha ao mandar para o Bling, criar envio, etiqueta etc. (1 vez por dia por erro) |
| Pix parado | Pix gerado e não pago há mais de 30 min (`ALERTA_PIX_MINUTOS`), com link para chamar o cliente |
| Tamanho acabando | menos de 3 unidades (`ALERTA_ESTOQUE_MINIMO`); na Black, só das camisas da Black |
| Resumo do dia | às 21h (`ALERTA_HORA_RESUMO`): vendas, ticket médio, mais vendida e placar da Black |

Canais: **Telegram** (`TELEGRAM_BOT_TOKEN`; crie o robô no @BotFather e conecte pelo botão do
painel) e **WhatsApp pessoal** (`ALERTA_WHATSAPP_NUMERO`, enviado pela Evolution). Pix parado,
estoque e resumo rodam na rotina do cron (a cada 15 min no cron-job.org); venda, recusa e erro
chegam na hora pelo webhook do WooCommerce. Nenhum alerta se repete.

O vigia da entrega dos anúncios (`tarefa=entrega`, também em `todas`) usa os mesmos canais: avisa quando
o anúncio fica 2 h sem exibição, a entrega cai 80% ou mais em relação a ontem no mesmo horário, a Meta
aponta problema num conjunto ou o saldo pré-pago não cobre 2 dias. A auditoria mostra em
`rotinas.alertasNoCelular` se os canais estão ligados. Variável nova na Vercel só vale depois de um deploy.

### 5.3 Funil e monitoramento

A visão geral do painel mostra o funil (visitou → abriu camisa → sacola → checkout → pagou) com
contagem anônima (`/api/evento`, 1 por navegador por etapa por dia, sem dados pessoais) e o
monitoramento das integrações: última execução do cron, último webhook do WooCommerce, último
pagamento aprovado, pendências de Bling/Melhor Envio e último alerta enviado.

### 5.4 Painel de anúncios (Meta)

Painel → **Anúncios**: gasto, exibições, alcance, cliques, CTR, custo por clique e adições ao carrinho
(números da Meta, atualizados a cada ~5 min), por anúncio e por dia, mais o que aconteceu no site com
quem veio do anúncio: visitas, sacola, checkout, **pedidos pagos, faturamento e retorno (ROAS)**.

- **Origem do pedido:** o site guarda por 7 dias a origem da visita (UTM do link ou `fbclid`) e grava no
  pedido (`_sv_origem_source`, `_campaign`, `_content`). Sem UTM, usa o cookie de clique da Meta (`_fbc`).
  Para saber qual anúncio vendeu, use nos anúncios os parâmetros de URL
  `utm_source=meta&utm_medium=pago&utm_campaign=black_duelo&utm_content={{ad.name}}`.
- **Números da Meta:** precisam de `META_ADS_TOKEN` (usuário do sistema com `ads_read` na conta
  `META_AD_ACCOUNT_ID`). Sem o token, a tela mostra só a parte do site.
- **Alerta:** "Anúncio reprovado ou conta parada" (Painel → Alertas no celular).

### 5.5 Carrinho abandonado

Quem digita o e-mail no checkout e não finaliza recebe um lembrete por e-mail em **1 h** e outro em
**24 h** (Resend), com o botão "Finalizar minha compra" que **remonta a sacola**
(`/checkout?recuperar=…`). Guarda e-mail, nome, telefone (se digitado) e itens por 4 dias; o e-mail tem
o link "não quero mais receber". Ao finalizar a compra, o carrinho vira "recuperado". O painel (visão
geral) lista os carrinhos das últimas 72 h com botão de WhatsApp. Rotina: cron (`tarefa=abandono`).

### 5.6 Saúde da loja e diagnóstico de vendas

- **Saúde** (cron, a cada 15 min, `tarefa=saude`): testa a loja, o WooCommerce, o **cálculo de frete**
  (CEP do Rio) e o Upstash. Falhou 2 vezes seguidas → alerta 🔴 no celular; voltou → 🟢. Se a Vercel
  inteira cair, este teste também não roda: ligue no cron-job.org o aviso de falha por e-mail.
- **Falhas que impedem a compra** (contadas por dia): erro de frete, frete sem opção para o CEP, checkout
  recusado e erro ao criar o pedido. Aparecem no monitoramento e no relatório semanal.
- **Diagnóstico** (Painel → Anúncios): olha o caminho anúncio → clique → site → camisa → sacola →
  checkout → pedido → pagamento e as falhas, e diz onde as pessoas desistem e o que fazer.
- **Relatório da semana**: segunda às 9h no celular (vendas × semana anterior, mais vendidas, anúncios,
  carrinhos e falhas).

### Atendente com IA (Claude)

Em vez das regras fixas, a IA entende a mensagem, consulta o que precisa e responde em linguagem natural.
Ferramentas que ela pode usar: `consultar_pedidos` (só os pedidos do telefone da própria conversa),
`buscar_produtos` (catálogo do WooCommerce, com o preço cobrado no site) e `transferir_para_humano`
(troca, devolução, defeito, cliente irritado, desconto, ou quando não sabe a resposta).
Se a IA falhar, a mensagem cai no robô de regras. Código: `lib/automacao/agente.ts`.

| Variável | Exemplo | Para quê |
|---|---|---|
| `ANTHROPIC_API_KEY` | `sk-ant-...` | Chave da API (console.anthropic.com). Só com ela o simulador já funciona |
| `WHATSAPP_IA` | `true` | Liga a IA no WhatsApp de verdade |
| `WHATSAPP_IA_MODELO` | `claude-haiku-5-5` | Modelo (padrão: Haiku, barato e rápido) |
| `WHATSAPP_IA_CONHECIMENTO` | `Medidas: P 50x70cm...\nPix ou cartão em até 3x` | O que a IA pode afirmar além das ferramentas. Use `\n` para quebrar linha |
| `WHATSAPP_IA_HISTORICO` | `12` | Quantas mensagens anteriores ela lê |
| `WHATSAPP_LEMBRETES` | **`false`** | Lembretes automáticos pelo WhatsApp (Evolution): Pix não pago (30 min), cartão recusado (10 min) e carrinho abandonado com telefone (1 h). Um por pedido/carrinho, um por telefone a cada 24 h, pula número sem WhatsApp e quem respondeu SAIR. **Desligada em 08/12/2026 — leia o aviso abaixo antes de ligar de novo** |
| `WHATSAPP_LEMBRETES_DIA` | `20` | Máximo de lembretes por dia (2 por rodada do cron, a cada 30 min) |

> **Por que `WHATSAPP_LEMBRETES` está desligada.** Esta é a única função em que a **loja inicia
> conversa** pela Evolution, que não é a API oficial. Em 07/12/2026 o número foi restringido pelo
> WhatsApp depois de um disparo em massa pelo droplet, e reconectou em 08/12. Número já restringido
> uma vez tem tolerância menor, e a segunda ocorrência costuma ser definitiva.
>
> Antes de ligar de novo:
> 1. deixe o número algumas semanas só **respondendo** quem escreve primeiro, para reaquecer;
> 2. quando ligar, comece com `WHATSAPP_LEMBRETES_DIA=3`, não com os 20 do padrão;
> 3. melhor ainda: configure `WHATSAPP_TOKEN` e `WHATSAPP_PHONE_NUMBER_ID`. Com a API oficial no ar,
>    `semJanela24h()` vira falso, estes lembretes **se desligam sozinhos** e a recuperação passa a
>    sair por template aprovado, sem risco de banimento.
>
> O estado atual aparece em Painel → Integrações, na linha da Evolution.

Teste antes em `/atendimento/simulador` (modo "IA"): dá para conversar várias mensagens seguidas e ver
quais ferramentas ela usou, o que voltou de cada uma e quantos tokens gastou. Nada é enviado.

**O que a IA resolve sozinha e o que vai para uma pessoa.** Ela responde tamanho e medidas, preço e
disponibilidade, pagamento, frete, prazo, status do pedido e rastreio, e a Black Friday. Passa para uma pessoa
(avisando o cliente) troca, defeito, pedido de desconto, cliente irritado, parcelamento e áudio/foto.
Quando você responde pelo celular, ela fica quieta naquela conversa por `WHATSAPP_HUMANO_SILENCIO_HORAS`
(padrão 12 h); no painel, "Devolver para a IA" libera antes.

### Agente de anúncios com IA

No painel de anúncios, o cartão "Análise da IA" lê os números da Meta e do site e sugere o que fazer
(pausar, escalar, trocar arte, ajustar o site). Ele só sugere: você marca "Fiz" ou "Ignorar" e executa no
Gerenciador. Roda sozinho 1x por dia (a partir das 9h) pelo workflow e no botão "Analisar agora".
Código: `lib/automacao/agenteAnuncios.ts`.

| Variável | Exemplo | Para quê |
|---|---|---|
| `ANTHROPIC_API_KEY` | `sk-ant-...` | A mesma chave do atendente do WhatsApp |
| `ANUNCIOS_IA_MODELO` | `claude-sonnet-5-5` | Opcional. Padrão `claude-opus-5-5`; use o Sonnet se a análise passar do tempo |

## 6. Meta Ads: rastreamento de compras e catálogo

**Por quê:** o pagamento acontece na página da AppMax, fora do site, então o Pixel do navegador nunca
via a compra. Sem a compra, o Meta Ads não sabe para quem mostrar o anúncio.

**O que é enviado:**
- **No navegador (Pixel):** `PageView`, `ViewContent` (página de produto), `AddToCart` e
  `InitiateCheckout` (botão "Ir para o Checkout").
- **Pelo servidor (API de Conversões):** `Purchase`, no momento em que o pagamento é aprovado, com o
  valor real do pedido. E-mail, telefone, nome, cidade, CEP e CPF vão **com hash SHA-256**, como a
  Meta exige. Também vão os cookies do Pixel (`_fbp`/`_fbc`), o IP e o navegador capturados no
  checkout, para a venda ser atribuída ao anúncio que a trouxe.
- **Catálogo:** `https://SEU-SITE/api/feed/meta` (CSV, atualizado a cada 1h). Cada modelo/tamanho é um
  item, e os IDs batem com os eventos acima. Isso habilita os anúncios de catálogo e o remarketing
  dinâmico. Vai junto: preço cheio e promocional com o **período da promoção** (`sale_price_effective_date`,
  das datas agendadas no WooCommerce), link que já abre o modelo (`?modelo=`), gênero (a partir do modelo:
  Masculino/Feminino/Unissex), faixa etária e `custom_label_0 = black_friday` nos itens em promoção da
  Black (para um conjunto de produtos só deles). Itens sem preço, sem foto ou ocultos ficam de fora.

**Configurar:**
1. Gerenciador de Eventos → seu Pixel → Configurações → **API de Conversões → Gerar token de
   acesso**. Coloque em `META_CAPI_TOKEN` na Vercel. `META_PIXEL_ID` é opcional: o padrão é o Pixel
   que já está no site.
2. **Teste:** em Gerenciador de Eventos → Testar eventos, copie o código (ex.: `TEST12345`), coloque
   em `META_TEST_EVENT_CODE`, faça uma compra de teste e confira o `Purchase` aparecendo. **Depois
   apague** `META_TEST_EVENT_CODE`, senão as compras não contam para os anúncios.
3. Gerenciador de Comércio → Catálogo → Fontes de dados → Feed de dados → **URL agendada** →
   `https://SEU-SITE/api/feed/meta`, de hora em hora. Depois, ligue o catálogo ao Pixel em
   Catálogo → Eventos.
4. Em Configurações do Pixel, ative a **correspondência avançada automática**.

## Testar

```bash
curl -H "Authorization: Bearer $CRON_SECRET" "https://SEU-SITE/api/cron/automacao?tarefa=pedidos"
curl -H "Authorization: Bearer $CRON_SECRET" "https://SEU-SITE/api/cron/automacao?tarefa=estoque"
```

A tarefa `estoque` só roda com `BLING_SINCRONIZAR_ESTOQUE=true`.

A resposta lista cada pedido com o que foi feito e os erros. Os logs também ficam na Vercel
(Logs → buscar `[automacao]`).

Webhook do WhatsApp (deve devolver `ok`):

```bash
curl "https://SEU-SITE/api/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=$WHATSAPP_VERIFY_TOKEN&hub.challenge=ok"
```

Os logs do atendimento ficam na Vercel (Logs → buscar `[atendimento]`).

## Painel de gestão (`/painel`)

Abra `https://sambavest.com/painel` e entre com a senha de `PAINEL_SENHA` (ou `ATENDIMENTO_SENHA`, se a
primeira não existir). O mesmo login libera o atendimento do WhatsApp (`/atendimento`).

- **Visão geral:** faturamento, pedidos pagos, ticket médio e peças vendidas em 7, 30 ou 90 dias, comparando
  com o período anterior. Também mostra quantos pedidos foram pagos, Pix pagos x gerados, clientes novos x
  recorrentes, gráfico por dia, produtos mais vendidos, forma de pagamento, estados e conversas do WhatsApp.
- **Precisa de atenção:** pedidos com erro na automação, pagos há mais de 2 dias sem rastreio, Pix não pago
  nas últimas 48h, pagos sem pedido no Bling e pagos sem envio no Melhor Envio.
- **Pedidos:** busca por número, nome, e-mail, CPF, telefone ou produto, com a situação de cada automação
  (Bling, NF-e, envio, rastreio). No pedido dá para rodar as automações de novo, informar o rastreio (o
  cliente é avisado), mudar o status, escrever notas e responder o cliente no WhatsApp.
- **Clientes (CRM):** base montada com os pedidos dos últimos 12 meses, agrupada por CPF, e-mail ou telefone.
  Os segmentos são VIP, Recorrente, Novo, Inativo e Não comprou. Cada cliente tem o histórico de pedidos, o
  que costuma comprar e a conversa do WhatsApp.
- **Produtos e estoque:** estoque de cada variação, vendas no período, por quantos dias o estoque dura, itens
  esgotados ou com estoque baixo e SKU faltando ou repetido (o Bling liga os produtos pelo SKU).
- **CRM WhatsApp:** todo contato que conversa com a loja vira um cadastro permanente, criado sozinho na
  primeira mensagem e atualizado a cada nova. Ele é ligado aos pedidos do WooCommerce pelo telefone (com
  ou sem o 9 extra). Cada contato tem etapa do funil (Novo contato, Em atendimento, Aguardando pagamento,
  Comprou, Pós-venda, Não fechou), etiquetas, notas internas, a conversa completa com resposta (dentro da
  janela de 24h da Meta) e o histórico de pedidos. A lista filtra por não lidas, esperando resposta,
  ainda não compraram, já compraram e com pedido não pago. As mensagens ficam guardadas por 12 meses e o
  contato não expira. O botão **Quadro (48h)** mostra as conversas com movimento nas últimas 24, 48 ou 72
  horas em colunas por etapa; arraste o cartão para mudar a etapa (no celular, escolha a etapa no cartão).
- **Financeiro (Bling):** contas a receber e a pagar. Mostra o que entra e sai nos próximos 30 dias, o saldo
  previsto, o realizado no mês, contas vencidas, fluxo de caixa semana a semana (8 semanas) com saldo
  acumulado e despesas do mês por categoria. Só lê: baixas e lançamentos continuam no Bling. Precisa dos
  escopos de financeiro no aplicativo do Bling (veja a seção 2) e de uma nova autorização. Os dados ficam
  15 minutos em cache, e o botão "Atualizar do Bling" busca de novo.
- **Integrações:** o que está configurado e ligado em cada sistema.

Os números vêm direto do WooCommerce (a AppMax entra pelo plugin de pagamento) e ficam em cache por 2
minutos. O botão "Atualizar" busca de novo na hora.

## Pix dentro do site (tela própria)

Com `PIX_NO_SITE=true` na Vercel, quem escolhe **Pix** no checkout não vai para a página de pagamento do
WordPress: fica em `/pagamento/pix/<pedido>?k=<chave do pedido>` no sambavest.com.

- `POST /api/pix` abre a página de pagamento do pedido no WordPress, pega o código de segurança e envia a
  escolha do Pix (o mesmo que o clique em "Pagar pedido"). O plugin da AppMax gera o Pix e grava
  `_pagamentos_para_woocommerce_com_appmax_payment_code` (copia e cola) e `..._media` (QR Code) no pedido.
- Uma geração por pedido (trava no KV): recarregar a página ou abrir duas abas não cria dois Pix na AppMax.
- `GET /api/pix` só consulta; a tela chama a cada 4 s e muda para "Pagamento confirmado" quando o pedido fica
  pago (a confirmação continua vindo do webhook da AppMax no WooCommerce).
- Qualquer falha cai na página de pagamento do WordPress (plano B) e conta em "Falha ao gerar o Pix na tela
  do site" no monitoramento. Sem `PIX_NO_SITE`, nada muda.
- A chave do pedido vai na URL: a página tem `noindex` e `Referrer-Policy: no-referrer`.

## Growth: Minha rotina (Sprint 1)

- `GET /api/cron/automacao?tarefa=rotina` (também dentro de `todas`) gera a rotina do dia uma vez, depois das 6h
  de São Paulo, e guarda a análise do dia anterior. Rodar de novo no mesmo dia não duplica nada; `&forcar=1`
  gera de novo mantendo o que já foi marcado.
- Depois da rotina, o sistema abre na Central de aprovações os pedidos que ele mesmo sugere (hoje só o do frete
  grátis para 2 camisas, uma vez). Nenhuma ação é executada sem o sim do dono.
- Dados em chaves `growth:*` do mesmo Upstash. Nada novo para configurar.
- `GROWTH_DESLIGADO=true` pula esse passo e devolve o painel antigo.

## Resumo para os agentes do Claude

Os agentes fixos (Anúncios, Atendimento, Pedidos, Conteúdo) leem um resumo só de leitura que o site manda
por e-mail, sem dados pessoais de clientes. Para ligar: na Vercel, crie `AGENTES_EMAIL` com o e-mail que
os agentes leem e faça um novo deploy. Horários: 7h20, 8h20, 9h20, 11h20, 14h20, 17h20 e 20h20 (São Paulo),
pelo passo "Resumo para os agentes" do GitHub Actions. Para mandar um na hora: Actions → Automação da loja →
Run workflow → tarefa `agentes-agora`.
