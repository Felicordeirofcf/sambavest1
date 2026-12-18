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

## Painel (Growth, Sprint 2: Social)
- Calendário editorial em `/painel/conteudo` (semana/mês, filtros, peça em `/[id]`, nova em `/novo`, planilha em `/exportar`). Regras puras em `lib/growth/conteudoLogica.ts`, banco em `lib/growth/conteudo.ts` (KV `growth:conteudo`, lista única gravada com trava, até 600 peças).
- Status: rascunho → revisão → aprovado → programado → publicado (ou falha/arquivado). Enviar para revisão cria pedido `conteudo:<id>:v<n>` na Central de aprovações; a decisão volta para a peça ao listar. Editar uma peça em revisão fecha o pedido aberto e volta a rascunho. Publicada não se edita.
- Publicação: sem a Meta conectada, o Felipe agenda no Business Suite e marca como programada/publicada. Conexão pelo painel em `/painel/conteudo/meta` (`lib/growth/metaConexao.ts`, rotas `/api/meta/conectar` e `/api/meta/retorno`): precisa de `META_APP_ID` + `META_APP_SECRET` na Vercel (app criado por ele; criar app e conceder permissões são passos dele). Token da Página fica cifrado no KV (`growth:meta:conexao`), nunca no código. Publicar pela API (`metaPublicar.ts`) exige `SOCIAL_PUBLICAR=true`. Publicar no horário sozinho (`autoPublicar.ts`, passo `social` do cron) exige ainda a chave do painel (`growth:social:auto`, começa desligada): só peça aprovada, horário até 3h atrás, no máximo 3 por rodada; peça programada fica de fora (evita duplicar). Não pedir permissão além das 5 de `PERMISSOES` sem o sim dele.
- Canal do WhatsApp: mensagens mandadas à mão pelo celular. Membros digitados por ele (`growth:canal:membros`, metas 100/500/1000). Links curtos `/ir/canal?o=<origem>` redirecionam (lista fechada em `DESTINOS`) e contam cliques em `growth:cliques:<destino>:<dia>:<origem>` (120 dias, sem robôs, 5 por IP por hora). Clique não é membro.
- Origem das vendas: `/painel/conteudo/links` monta links da loja com UTM (só `https://*.sambavest.com`) e soma vendas pagas por `utm_source` (faturamento, não lucro).
- A semana de 19 a 25/12 do diagnóstico entra pelo botão "Trazer a semana" (`lib/growth/conteudoSemente.ts`, idempotente por `chave`).
- Imagens geradas: carrossel e post viram PNG 1080x1350 a partir das Telas (`lib/growth/telasLogica.ts` lê o texto, `telasDesenho.tsx` desenha com `next/og`, fontes Inter recortadas e logo em `assets/`). Rota pública `/api/midia/conteudo/<id>/<n>?t=<atualizadoEm>&s=<hmac>` (assinatura com a senha do painel em `midiaAssinatura.ts`; editou a peça, o endereço antigo dá 404). O gerador desenha só texto e logo da loja (a licença LIESA cobre escudos de todas as escolas, mas o desenho ainda não usa escudos). Stories viram prévia 1080x1920 a partir da Sequência dos stories (`interpretarStory`, `desenharStory`), só para ver no painel: não vão para a Meta, e enquete/caixinha/link aparecem marcados como adesivo a pôr na hora de postar. Reel e canal não geram imagem.
- Diretriz de marca (Felipe, 18/12): a Samba Vest é marca de carnaval, não loja de camisa. Perfil acompanha a rotina diária do carnaval (cultura, história, notícias, conversa com a comunidade), de todas as escolas (Grupo Especial/LIESA, Série Ouro, Intendente Magalhães), não só Grande Rio; venda vem naturalmente. Marca licenciada: pode usar escudos e matérias de qualquer escola em conteúdo informativo. Vale para a IA e para qualquer triagem de posts.
- "Sugerir com IA" (Nova peça) e "Completar com IA" (rascunho, página da peça): `lib/growth/sugerirLogica.ts` (prompt fixo `SISTEMA`, schema, filtro de fontes) e `sugerirIA.ts` (Anthropic com busca na web opcional, até 4 buscas, entrega pela ferramenta `entregar_peca`). Só preenche o formulário: o dono clica em Criar rascunho/Salvar; nada é aprovado nem publicado. Sugestão fica 1 dia em `growth:conteudo:sugestao:<id>`. Fonte só entra se o link veio no fato colado ou entre as páginas que a busca devolveu. Modelo padrão `claude-opus-5-5` (troca por `SOCIAL_IA_MODELO`), chave `ANTHROPIC_API_KEY`. Auditoria `growthConteudoIA`.

- Mídias sugeridas pela IA (`direitoDaIdeia` em `sugerirLogica.ts`): gravação/arte própria entra como própria, escudo de escola como licenciado (licença LIESA de todas as escolas), foto/vídeo de terceiros como "verificar"; adesivos do Instagram não entram como mídia.
