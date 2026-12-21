// Instruções de exclusão de dados (URL pedida pela Meta na revisão do app "Samba Vest Painel").
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Exclusão de dados | Samba Vest',
  description: 'Como pedir a exclusão dos dados que a Samba Vest lê do Instagram e do Facebook.',
};

export default function ExclusaoDeDadosPage() {
  return (
    <div className="w-full min-h-screen bg-white pb-20">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <h1 className="font-heading text-3xl font-extrabold uppercase tracking-widest text-[#0B1B34] mb-10 text-center">Exclusão de dados</h1>

        <div className="prose prose-sm max-w-none text-gray-600 space-y-8 leading-relaxed">
          <section>
            <h2 className="text-lg font-bold text-[#0B1B34] uppercase tracking-wide mb-4">O que guardamos</h2>
            <p>A Samba Vest lê pela plataforma da Meta os comentários e as mensagens que você envia ao Instagram @sambavest e à nossa Página do Facebook, só para responder você. Esse conteúdo é lido quando a nossa equipe abre a tela de atendimento e não fica guardado.</p>
            <p>Guardamos apenas: a resposta sugerida para um comentário, por até 7 dias, e o registro das respostas que enviamos (seu nome de usuário e o texto da nossa resposta), por até 90 dias. Depois desses prazos, tudo é apagado automaticamente.</p>
          </section>

          <section>
            <h2 className="text-lg font-bold text-[#0B1B34] uppercase tracking-wide mb-4">Como pedir a exclusão</h2>
            <ol className="list-decimal pl-5 space-y-2">
              <li>Envie um e-mail para <a href="mailto:adm@sambavest.com" className="underline">adm@sambavest.com</a> com o assunto &quot;Exclusão de dados&quot;.</li>
              <li>Informe o seu nome de usuário no Instagram ou o nome do seu perfil no Facebook.</li>
              <li>Apagamos os dados ligados a esse perfil em até 30 dias e confirmamos por e-mail.</li>
            </ol>
          </section>

          <section>
            <h2 className="text-lg font-bold text-[#0B1B34] uppercase tracking-wide mb-4">Remover o acesso pela Meta</h2>
            <p>Você também pode apagar seus comentários e mensagens diretamente no Instagram ou no Facebook. O que for apagado lá deixa de aparecer para nós.</p>
          </section>

          <section className="pt-10 border-t border-gray-100 italic text-xs">
            Última atualização: Dezembro de 2026. Samba Vest. Veja também a <a href="/politica-de-privacidade" className="underline">Política de Privacidade</a>.
          </section>
        </div>
      </div>
    </div>
  );
}
