// Publica sozinho, no horário, as peças aprovadas (chamado pelo cron a cada 30 min).
// Três travas: SOCIAL_PUBLICAR=true na Vercel, a chave "Publicar no horário" ligada no painel e a
// conta da Meta conectada. Antes de publicar a peça vira "programada" sob a trava da lista, então
// duas rodadas ao mesmo tempo não publicam a mesma peça duas vezes.
import { auditar } from '../painel/registroAcoes';
import { textoParaCopiar } from './conteudoLogica';
import { listarConteudo, mudarStatus } from './conteudo';
import { autoLigado } from './metaConexao';
import { avisoStoriesManuais, estadoPublicacao, podePublicarPelaApi, publicarAgora } from './metaPublicar';
import { pecasNaHora } from './autoPublicarLogica';

export async function publicarNaHora(agora = Date.now()) {
  if (process.env.SOCIAL_PUBLICAR !== 'true') return { pulada: 'SOCIAL_PUBLICAR desligada' };
  if (!(await autoLigado())) return { pulada: 'publicar no horário desligado no painel' };
  const estado = await estadoPublicacao();
  if (!estado.ligada) return { pulada: `falta ${estado.faltando.join(' e ')}` };

  const daVez = pecasNaHora(await listarConteudo(), agora);
  const feitas: { titulo: string; resultado: string }[] = [];
  for (const c of daVez) {
    const bloqueio = podePublicarPelaApi(c);
    if (bloqueio) {
      feitas.push({ titulo: c.titulo, resultado: `não publicada: ${bloqueio}` });
      continue;
    }
    // Reserva a peça: se outra rodada já pegou, ela não está mais "aprovada" e este passo falha.
    const reserva = await mudarStatus(c.id, 'programar', { nota: 'publicação automática no horário' });
    if (!reserva.ok) continue;
    const peca = reserva.conteudo;
    const r = await publicarAgora(peca, textoParaCopiar(peca)).catch((e: unknown) => ({
      ok: [] as typeof peca.plataformas,
      falhas: [{ plataforma: peca.plataformas[0], erro: e instanceof Error ? e.message : 'erro desconhecido' }],
    }));
    if (r.ok.length) {
      const aviso = avisoStoriesManuais(peca);
      const falhou = r.falhas.length ? `Falhou em ${r.falhas.map((x) => `${x.plataforma} (${x.erro})`).join(', ')}` : '';
      await mudarStatus(c.id, 'publicado', { nota: [falhou, aviso].filter(Boolean).join('. ') || undefined, faltou: r.falhas });
      const extra = (r.falhas.length ? `; falhou ${r.falhas.map((x) => `${x.plataforma} (${x.erro})`).join(', ')}` : '') + (aviso ? `; ${aviso}` : '');
      await auditar('growthConteudoAuto', `${c.titulo}: ${r.ok.join(', ')}${extra}`);
      feitas.push({ titulo: c.titulo, resultado: `publicada em ${r.ok.join(', ')}${extra}` });
    } else {
      await mudarStatus(c.id, 'falhou', { nota: r.falhas[0]?.erro });
      await auditar('growthConteudoAutoFalha', `${c.titulo}: ${r.falhas[0]?.erro ?? 'sem detalhe'}`);
      feitas.push({ titulo: c.titulo, resultado: `falhou: ${r.falhas[0]?.erro ?? 'sem detalhe'}` });
    }
  }
  return { avaliadas: daVez.length, feitas };
}
