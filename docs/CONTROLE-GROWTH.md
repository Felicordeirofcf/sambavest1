# Controle do projeto Samba Vest Growth

Documento de controle pedido na seção 4 do "Projeto Master". Atualizar a cada entrega.
Última atualização: 18/12/2026 (Sprint 2, branch `growth/sprint2-social`).

## Situação geral

| Sprint | Escopo | Situação |
| --- | --- | --- |
| 1 | Auditoria, painel reorganizado, Central de comando, Minha rotina, Metas, Central de aprovações, gargalos de conversão | Em produção (PR 188) |
| 2 | Social: calendário editorial, Instagram Studio sem API, canal do WhatsApp, origem das vendas, Central social | Pronto na branch, esperando o sim para produção |
| 3 a 6 | News, Club, Instagram → loja, relatórios | Não iniciados |

## Auditoria (o que já existia e continua funcionando)

Nada foi removido. Telas que já existiam e seguem no menu, agora agrupadas por departamento:

- **Vendas:** Desempenho (antiga página inicial, agora em `/painel/vendas`), Pedidos, Clientes, Ranking das mais vendidas.
- **Atendimento:** WhatsApp (`/painel/crm`, também ativo em `/painel/atendimento`).
- **Marketing:** Anúncios (só leitura do Meta Ads).
- **Operação:** Estoque (`/painel/produtos`).
- **Financeiro:** Financeiro, Margem, Gastos.
- **Configurações:** alertas, integrações, WhatsApp, fotos, registro de ações (continuam em Configurações).
- **Automação existente** (`/api/cron/automacao`): pedidos, Pix, saúde, carrinho abandonado, alertas. Inalterada; só ganhou os passos `rotina` e `social`.
- **Loja:** página de produto, checkout, Pix no site, frete. Não foram alterados nesta sprint.

Achados da auditoria:
- O funil (visita → produto → sacola → checkout → pago) é contado de forma anônima por navegador e por dia, e a contagem está correta.
- A página de produto já tem frete ao lado do preço, aviso de frete grátis acima de R$ 200, botão fixo "Comprar agora" no celular e trava contra item duplicado. Mexer nela sem teste A/B arriscaria a loja, por isso a correção desta sprint é de diagnóstico e decisão (abaixo).
- Gargalo medido no diagnóstico: 7% das visitas à página de produto põem no carrinho; 2 camisas Grande Rio dão R$ 198, abaixo do frete grátis de R$ 200.
- Lint: há erros antigos em arquivos que já existiam (vitrine, rodapé, minicarrinho, calculadora de frete). Nenhum nos arquivos novos.

## Módulos novos (Sprint 1)

| Módulo | Tela | Backend / dados | Testes | Situação |
| --- | --- | --- | --- | --- |
| Menu por departamento | todas | `components/painel/menu.tsx`, cookie `sv_menu` | tsc + lint | Pronto |
| Central de comando | `/painel` | `lib/growth/contexto.ts`, `painel.ts`, `comandoLogica.ts` | `tests/comando.test.ts` | Pronto |
| Minha rotina | `/painel/rotina` | `rotinaLogica.ts`, `rotina.ts`, cron `rotina` | `tests/rotina.test.ts` | Pronto |
| Metas | `/painel/metas` | `metasLogica.ts`, KV `growth:metas` | `tests/metas.test.ts` | Pronto |
| Central de aprovações | `/painel/aprovacoes` | `aprovacoesLogica.ts`, KV `growth:aprovacoes`, `growth:autonomia` | `tests/aprovacoes.test.ts` | Pronto |
| Aprovar aplica a mudança (frete grátis) | `/painel/aprovacoes` (cartão Frete grátis, Aprovar e aplicar, Desfazer) | `execucaoLogica.ts`, `execucao.ts`, `lib/configLoja.ts`, KV `growth:config:loja`, `/api/frete-config` | `tests/execucao.test.ts` | Na prévia, esperando o sim para produção |
| Gargalos de conversão | Central de comando + Aprovações | `comandoLogica.ts` (`gargaloPrincipal`, `simularLimiarFrete`), `sugestoes.ts` | `tests/comando.test.ts` | Pronto (decisão do frete é do Felipe) |

Cada tela exige login (`exigirLogin`), grava no registro de ações (`auditar`) e mostra um aviso quando uma fonte falha, sem inventar número.

## Módulos novos (Sprint 2: Social)

| Módulo | Tela | Backend / dados | Testes | Situação |
| --- | --- | --- | --- | --- |
| Calendário editorial | `/painel/conteudo` (semana, mês, filtros por plataforma, formato, pilar, escola e status) | `conteudoLogica.ts`, `conteudo.ts`, KV `growth:conteudo` | `tests/conteudo.test.ts` | Pronto |
| Instagram Studio (sem API) | `/painel/conteudo/[id]` e `/novo`: legenda, hashtags, roteiro, telas do carrossel, mídias com direitos, fontes, texto para copiar, avisos | `conteudoLogica.ts` (`pendenciasParaRevisao`, `avisos`) | idem | Pronto |
| Aprovação editorial | peça + Central de aprovações | pedido `conteudo:<id>:v<n>`, sincronização ao listar | idem | Pronto |
| Planilha para agendar | `/painel/conteudo/exportar` (CSV) | `paraCsv` | idem | Pronto |
| Semana 19 a 25/12 | botão na tela de Conteúdo | `conteudoSemente.ts` (31 peças, idempotente) | idem | Pronto (o Felipe decide quando trazer) |
| Canal do WhatsApp | `/painel/conteudo/links` | membros manuais `growth:canal:membros`, cliques `/ir/canal` em `growth:cliques:*` | idem | Pronto (envio manual) |
| Rastreamento de origem | `/painel/conteudo/links` | links com UTM, vendas pagas por origem (pedidos do WooCommerce) | idem | Pronto |
| Conteúdo de hoje na Minha Rotina | `/painel/rotina` | `resumoDoDia`, regra `conteudo-hoje` | `tests/rotina.test.ts` | Pronto |
| Imagens geradas (carrossel e post) | prévia e download na peça | `telasLogica.ts`, `telasDesenho.tsx` (next/og), rota assinada `/api/midia/conteudo/<id>/<n>` | `tests/telas.test.ts` | Pronto (no ar só com o sim dele) |
| Conectar Meta | `/painel/conteudo/meta` | `metaConexao.ts`, `metaLogica.ts`, `/api/meta/conectar`, `/api/meta/retorno` | `tests/metaAuto.test.ts` | Pronto; espera o app da Meta (META_APP_ID/SECRET) |
| Publicação no horário | chave na tela Conectar Meta + botão "Publicar agora" | `autoPublicar.ts`, `autoPublicarLogica.ts`, cron `social`, chave `SOCIAL_PUBLICAR` | `tests/metaAuto.test.ts` | Desligada até ele conectar e ligar |
| Central social (comentários e mensagens) | `/painel/social` | Graph API (conexão Conectar Meta) | ao abrir a tela | Comentários: depois das permissões de comentários na configuração do login e de conectar de novo. Mensagens de clientes: depois do Acesso avançado da Meta (alternativa: caixa de entrada do Business Suite) |

## Indicadores (seção 7)

| Indicador | De onde vem | Situação |
| --- | --- | --- |
| Faturamento, pedidos pagos, ticket médio | WooCommerce | Real |
| Lucro estimado | Margem cadastrada por produto, antes dos anúncios | Real (estimado), sempre separado do faturamento |
| Conversão da loja | Funil do site (pago ÷ visitas, 7 dias) | Real |
| ROAS, gasto, lucro depois dos anúncios | Meta Ads (só leitura) | Real quando o Meta responde; senão "Aguardando integração" |
| CAC | Gasto ÷ todos os pedidos pagos (inclui orgânicos) | Aproximado, marcado assim na tela |
| Estoque | Bling / WooCommerce | Real |
| Vendas recuperadas | Carrinho abandonado existente | Real |
| Membros do canal do WhatsApp | Número digitado pelo Felipe | Manual, com data |
| Cliques nos links do canal | `/ir/canal` por origem | Real (clique, não membro) |
| Vendas por origem | UTM guardada no pedido | Real para pedidos com link marcado; o resto aparece como "sem origem" |
| Alcance, curtidas, seguidores por post | Sem integração | Digitado pelo Felipe na peça publicada; API aguardando app da Meta |

## Dependências e pendências

- **Aguardando integração:** seguidores do Instagram/Facebook, canal do WhatsApp, vendas por origem (orgânico x anúncio). Alternativa manual: metas do tipo "manual", em que o Felipe atualiza o número.
- **Rotina automática:** roda no cron da própria loja (GitHub Action de 30 em 30 min + cron diário da Vercel). Funciona com o Claude Code fechado. Só depende de `CRON_SECRET` e do Upstash, que já existem.
- Nenhuma ferramenta paga nova, nenhuma variável de ambiente nova obrigatória.

## Decisões que exigem autorização do Felipe

1. **Publicar a Sprint 1 em produção** (merge na main → Vercel).
2. **Frete grátis para 2 camisas (R$ 198):** aprovado pelo Felipe em 18/12 ("Pode trocar para 198") e publicado.
3. **Aprovar aplica a mudança:** pedido do Felipe em 18/12 ("quero que faca com que ele mude automatico"). Só o limite do frete grátis; publicar depende de um novo sim dele.
3. **Níveis de autonomia:** a tela guarda o nível escolhido por módulo (teto 2, rotina até 3), mas nenhuma ação automática nova foi ligada. Ligar qualquer execução automática é uma entrega futura com autorização.
4. Nada desta sprint altera preço, cupom, anúncio, campanha, orçamento ou envio em massa.

## Decisões da Sprint 2 que exigem autorização do Felipe

1. **Publicar a Sprint 2 em produção** (merge na main → Vercel).
2. **Criar o app da Meta e pedir as permissões** `instagram_basic`, `instagram_content_publish`, `pages_manage_posts`, `pages_read_engagement` (publicar) e `instagram_manage_comments`, `instagram_manage_messages`, `pages_messaging` (Central social). Inclui App Review e um token de página guardado como variável de ambiente.
3. **Ligar `SOCIAL_PUBLICAR`** depois disso. Mesmo ligada, só peça aprovada e só pelo botão.
4. Achado: o documento de diagnóstico chama 19/12/2026 de sexta, mas é sábado (todos os dias da semana estão um dia adiantados). As peças ficaram nas datas do documento.

## Segurança e reversão

- Branch separada, commits por módulo, PR em rascunho com preview da Vercel.
- Chave `GROWTH_DESLIGADO=true` na Vercel volta a página inicial antiga, esconde o grupo Comando e pula o passo `rotina` do cron, sem novo deploy de código.
- Dados novos ficam só em chaves `growth:*` do Upstash; nenhuma migração destrutiva, nada apagado.
- Reversão completa: reverter o merge na main.

## Testes e evidências

- `npm test`: testes das regras de aprovações, execução automática, frete, metas, rotina e comando.
- `npx tsc --noEmit`: sem erros.
- `npx eslint` nos arquivos novos: sem erros.
- `npm run build`: ver o PR.
- Preview da Vercel: link no PR.
