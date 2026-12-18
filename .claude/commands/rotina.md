---
description: Gera (ou refaz) a Minha rotina de hoje no Growth da Samba Vest e mostra o resumo
---

Gere a rotina de hoje no servidor da loja e me mostre o resultado.

1. Confira se as variáveis `SITE_URL` e `CRON_SECRET` estão no ambiente (`test -n "$SITE_URL" && test -n "$CRON_SECRET"`). Nunca escreva o valor do segredo no código, no chat ou em arquivo. Se faltar alguma, diga qual falta e pare.
2. Chame a rotina, forçando gerar de novo (mantém o que já foi marcado como feito):
   `curl -fsS -H "Authorization: Bearer $CRON_SECRET" "$SITE_URL/api/cron/automacao?tarefa=rotina&forcar=1"`
3. Leia o JSON de resposta (`resultado.rotina`): dia, quantas tarefas, se a análise de ontem foi salva e quantas fontes falharam.
4. Responda em pt-BR, curto: quantas tarefas tem hoje e onde ver (`$SITE_URL/painel/rotina`). Se houver falhas, diga quais fontes não responderam.

A rotina também é gerada sozinha todo dia depois das 6h pelo cron da loja. Este comando é só para pedir na hora; não depende de o Claude Code estar aberto para funcionar no dia a dia.
