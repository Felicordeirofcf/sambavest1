export default function PrivacyPolicyPage() {
  return (
    <div className="w-full min-h-screen bg-white pb-20">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <h1 className="font-heading text-3xl font-extrabold uppercase tracking-widest text-[#0B1B34] mb-10 text-center">Política de Privacidade</h1>

        <div className="prose prose-sm max-w-none text-gray-600 space-y-8 leading-relaxed">
          <section>
            <h2 className="text-lg font-bold text-[#0B1B34] uppercase tracking-wide mb-4">1. Coleta de Informações</h2>
            <p>Na Samba Vest, a privacidade dos nossos clientes é prioridade. Coletamos informações como nome, e-mail, CPF e endereço apenas para o processamento de pedidos e melhoria da sua experiência de compra.</p>
          </section>

          <section>
            <h2 className="text-lg font-bold text-[#0B1B34] uppercase tracking-wide mb-4">2. Uso de Dados</h2>
            <p>Seus dados são utilizados exclusivamente para emitir notas fiscais, realizar entregas e, caso você autorize, enviar novidades e promoções exclusivas da Samba Vest. Nunca compartilhamos seus dados com terceiros para fins publicitários.</p>
          </section>

          <section>
            <h2 className="text-lg font-bold text-[#0B1B34] uppercase tracking-wide mb-4">3. Segurança</h2>
            <p>Nosso site utiliza certificados de segurança (SSL) para garantir que toda transação e troca de dados seja criptografada e protegida contra acessos não autorizados.</p>
          </section>

          <section>
            <h2 className="text-lg font-bold text-[#0B1B34] uppercase tracking-wide mb-4">4. Cookies</h2>
            <p>Utilizamos cookies para lembrar as peças que você adicionou ao carrinho e entender como você navega no site, permitindo que possamos oferecer uma experiência cada vez mais personalizada.</p>
          </section>

          <section>
            <h2 className="text-lg font-bold text-[#0B1B34] uppercase tracking-wide mb-4">5. Instagram e Facebook</h2>
            <p>Quando você comenta nos posts ou manda mensagem para a Samba Vest no Instagram (@sambavest) ou na nossa Página do Facebook, lemos esse conteúdo pela plataforma da Meta para responder você. Lemos o seu nome de usuário, o texto do comentário ou da mensagem e a data. Não usamos esses dados para anúncios nem os vendemos.</p>
            <p>Para sugerir uma resposta, o texto do comentário pode ser enviado a um serviço de inteligência artificial (Anthropic), que não o usa para outros fins. A resposta só é enviada depois que uma pessoa da nossa equipe a revisa. Guardamos a sugestão por até 7 dias e o registro da resposta enviada por até 90 dias.</p>
            <p>Para pedir a exclusão desses dados, veja a página <a href="/exclusao-de-dados" className="underline">Exclusão de dados</a>.</p>
          </section>

          <section>
            <h2 className="text-lg font-bold text-[#0B1B34] uppercase tracking-wide mb-4">6. Contato</h2>
            <p>Dúvidas sobre os seus dados: <a href="mailto:adm@sambavest.com" className="underline">adm@sambavest.com</a>.</p>
          </section>

          <section className="pt-10 border-t border-gray-100 italic text-xs">
            Última atualização: Dezembro de 2026. Samba Vest.
          </section>
        </div>
      </div>
    </div>
  );
}
