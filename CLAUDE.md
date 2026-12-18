@AGENTS.md

# Samba Vest: decisões do projeto

Controle do Growth: `docs/CONTROLE-GROWTH.md`. Automação e variáveis: `AUTOMACAO.md`.

## Regras do dono (Felipe)
- Nada vai para produção sem o sim dele (merge na main publica na Vercel).
- Sem o sim dele: não alterar preços, cupons, frete grátis, anúncios, campanhas, orçamento, envio em massa, contas de recebimento, permissões, ferramentas pagas.
- Nunca mostrar número inventado. Quando falta integração, escrever "Aguardando integração" e oferecer o caminho manual.
- Faturamento e lucro sempre separados. Lucro é estimado pela margem cadastrada e vem antes dos anúncios, salvo quando dito.
- Prioridade é venda orgânica. Não mexer nas campanhas do Meta a partir do código.
- Não perder nenhuma função que já funciona.

## Painel (Growth, Sprint 1)
- Menu por departamento em `components/painel/menu.tsx` (Comando, Vendas, Atendimento, Marketing, Operação, Financeiro). Recolhível no computador (cookie `sv_menu`), gaveta no celular, modo escuro (cookie `sv_tema`).
- `/painel` é a Central de comando. A antiga página inicial está em `/painel/vendas`.
- Chave `GROWTH_DESLIGADO=true` volta tudo ao painel antigo e pula a rotina no cron (`lib/growth/flag.ts`).
- Regras puras em `lib/growth/*Logica.ts` (testadas com `npm test`, Node `--test` em `.ts`). Banco em `lib/growth/armazem.ts`, chaves `growth:*` no Upstash, gravações com trava.
- Leitura da loja para as telas: `lib/growth/contexto.ts` (`lerEstado`). Falha de fonte entra em `falhas` e a tela avisa.
- Minha rotina: gerada 1x por dia pelo cron (`tarefa=rotina`, depois das 6h de São Paulo, idempotente); fecha a análise do dia anterior. Comando manual: `.claude/commands/rotina.md`.
- Central de aprovações: pedidos com aprovar, recusar, editar, adiar e nova versão, com histórico. Autonomia por módulo tem teto 2 (rotina 3) e só é registrada. Aprovar aplica sozinho apenas os tipos de `lib/growth/execucaoLogica.ts` (hoje só `frete_gratis_limite`, liberado pelo Felipe em 18/12/2026), com o valor anterior guardado, botão Desfazer, histórico no pedido e registro (`growthAplicar`, `growthDesfazer`). Preço, cupom, anúncio, orçamento e envio em massa NÃO entram nessa lista sem novo pedido dele.
- Frete grátis: o limite em vigor fica em KV (`growth:config:loja`, `lib/configLoja.ts`) e só muda por pedido aprovado na Central de aprovações. Sem configuração ou com erro de leitura, vale `FREE_SHIPPING_THRESHOLD` (R$ 198, aprovado em 18/12/2026; era R$ 200). Faixa aceita R$ 100 a R$ 400. O checkout e a cotação do WhatsApp leem o valor fresco; a loja lê por `/api/frete-config` (cache de 30 s) com `useLimiteFrete`/`<LimiteFrete />` (`components/frete/LimiteFrete.tsx`); o atendimento recebe o limite em `instrucoes()`/`regrasComerciais()`. Textos de SEO (metadata) e o painel de margem seguem a constante. Nunca escreva o valor do frete grátis à mão num texto novo.
- Novas ações de auditoria precisam de rótulo em `app/painel/configuracoes/page.tsx`.
