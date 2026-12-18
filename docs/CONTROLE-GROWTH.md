# Controle do projeto Samba Vest Growth

Documento de controle pedido na seção 4 do "Projeto Master". Atualizar a cada entrega.
Última atualização: 18/12/2026 (Sprint 1, branch `growth/sprint1-fundacao`).

## Situação geral

| Sprint | Escopo | Situação |
| --- | --- | --- |
| 1 | Auditoria, painel reorganizado, Central de comando, Minha rotina, Metas, Central de aprovações, gargalos de conversão | Pronto na branch, esperando o sim para produção |
| 2 a 6 | Social, News, Club, Instagram → loja, conteúdo, relatórios | Não iniciados |

## Auditoria (o que já existia e continua funcionando)

Nada foi removido. Telas que já existiam e seguem no menu, agora agrupadas por departamento:

- **Vendas:** Desempenho (antiga página inicial, agora em `/painel/vendas`), Pedidos, Clientes, Ranking das mais vendidas.
- **Atendimento:** WhatsApp (`/painel/crm`, também ativo em `/painel/atendimento`).
- **Marketing:** Anúncios (só leitura do Meta Ads).
- **Operação:** Estoque (`/painel/produtos`).
- **Financeiro:** Financeiro, Margem, Gastos.
- **Configurações:** alertas, integrações, WhatsApp, fotos, registro de ações (continuam em Configurações).
- **Automação existente** (`/api/cron/automacao`): pedidos, Pix, saúde, carrinho abandonado, alertas. Inalterada; só ganhou o passo `rotina`.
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
| Crescimento de redes, canal do WhatsApp, vendas orgânicas por canal | Sem integração | Aguardando integração: meta manual em Metas |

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
