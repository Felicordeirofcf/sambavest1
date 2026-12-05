<div align="center">

# 🪩 Samba Vest — E-commerce Oficial

> *"Onde o amor pelo samba vira camisa."*

[![Next.js](https://img.shields.io/badge/Next.js-14+-black?style=for-the-badge&logo=next.js&logoColor=white)](https://nextjs.org/)
[![React](https://img.shields.io/badge/React-18+-61DAFB?style=for-the-badge&logo=react&logoColor=black)](https://react.dev/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-3.8+-38B2AC?style=for-the-badge&logo=tailwind-css&logoColor=white)](https://tailwindcss.com/)
[![Meta Pixel](https://img.shields.io/badge/Meta_Pixel-Active-1877F2?style=for-the-badge&logo=meta&logoColor=white)](https://developers.facebook.com/)

Plataforma de e-commerce moderna e de alta performance desenvolvida para a **Samba Vest**, especializada em camisas oficiais e exclusivas de enredo das escolas de samba.

</div>

---

## ✨ Sobre o Projeto

A **Samba Vest** nasceu da paixão pelo carnaval e pela cultura das escolas de samba do Rio de Janeiro. O projeto foi arquitetado para oferecer uma experiência de compra fluida, elegante e altamente otimizada para conversão de vendas, contando com seletores dinâmicos de modelos e tamanhos, integração completa com meios de pagamento, cálculo automatizado de frete e rastreamento de campanhas via Meta Pixel.

---

## 🚀 Principais Funcionalidades

* **Arquitetura Moderna (App Router):** Desenvolvido em Next.js para máxima velocidade de carregamento e excelente otimização para motores de busca (SEO).
* **Seletor de Variações Inteligente:** Navegação fluida entre diferentes modelos (*Unissex, Regata, Baby Look, Vestido*) e grades de tamanhos (*P ao EXG*).
* **Galeria Interativa:** Visualização detalhada de fotos do produto com sincronização dinâmica e guia de medidas acessível.
* **Conversão e Marketing:** Meta Pixel integrado nativamente para rastreamento de conversões (`PageView`) em todas as páginas da loja.
* **Atendimento Humanizado:** Botão flutuante de WhatsApp otimizado com mensagens customizadas por produto para tirar dúvidas de forma ágil.
* **Cálculo de Frete e Pix:** Ferramentas integradas de frete e destaque visual para pagamentos via Pix com desconto.

---

## 🛠️ Tecnologias Utilizadas

* **Front-end:** React, Next.js (App Router), TypeScript
* **Estilização:** Tailwind CSS
* **Gerenciamento de Estado:** Zustand (Carrinho de compras)
* **Marketing & Analytics:** Meta Pixel (Facebook Ads)
* **Hospedagem & Deploy:** Vercel

---

## 📂 Estrutura do Repositório

```text
├── app/                  # Rotas e páginas da aplicação (Next.js App Router)
│   ├── layout.tsx        # Layout global, SEO, metadados e Meta Pixel
│   └── produto/          # Páginas dinâmicas de produtos e variantes
├── components/           # Componentes reutilizáveis da interface
│   ├── layout/           # Header, Footer, Minicart e WhatsAppButton
│   └── product/          # Calculadora de frete e seções de produto
├── store/                # Gerenciamento de estado global (Zustand)
└── lib/                  # Utilitários, regras de negócio e constantes

---

## 💰 Regras comerciais

As três regras abaixo valem em um lugar só no código, e são usadas tanto pelas telas
quanto pelo servidor que cobra (`app/api/checkout/route.ts`). Mudar aqui muda em todo lugar.

| Regra | Onde fica | Valor atual |
| --- | --- | --- |
| Frete grátis | `lib/shipping.ts` → `FREE_SHIPPING_THRESHOLD` | R$ 200 em produtos, ou qualquer sacola com a camisa Retrô |
| Combo 2027 + camisa antiga | `lib/combo.ts` → `PRECO_COMBO_ANTIGA` | R$ 59,90 por camisa de 2025/2026, uma por camisa de 2027 |
| Combo 2027 + perfume | `lib/combo.ts` → `PRECO_COMBO_PERFUME` | R$ 79,90, ocupando a mesma vaga do combo |

Pontos que costumam pegar quem mexe nisso pela primeira vez:

* **Quem dá o desconto é `calcularCombo`, não a vitrine.** Os cards e o bump adicionam o
  produto pelo preço cheio; o abatimento acontece na sacola e no servidor. É o que impede a
  loja de anunciar um valor e cobrar outro.
* **Unidade em combo não acumula desconto do Pix.** O checkout aplica o Pix só sobre
  `quantidade - unidades em combo`, então todo item que entra em combo já fica de fora do Pix
  sem precisar de regra nova em `lib/pix.ts`.
* **Com camisa antiga e perfume na mesma sacola, a vaga vai para a antiga**, que dá o maior
  desconto ao cliente (R$ 40 contra R$ 19,10).

## 🚚 Transportadoras

A cotação do Melhor Envio é filtrada pela variável de ambiente `MELHOR_ENVIO_SERVICOS`,
uma lista de IDs separados por vírgula. Vazia, mostra tudo o que o Melhor Envio devolver.

| ID | Serviço |
| --- | --- |
| 1 | Correios PAC |
| 2 | Correios SEDEX |
| 3 | Jadlog .Package |
| 4 | Jadlog .Com |
| 17 | Correios Mini Envios |
| 27 | Jadlog .Package Centralizado |
| 31 | Loggi Express |

Em produção hoje: `31` (só Loggi Express). O padrão do código, quando a variável não existe,
é `1,2,17,3,4,31,27`.
