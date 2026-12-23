'use client';

import ContagemCurta from '../../../components/blackfriday/ContagemCurta';
import { useState, useMemo, useEffect, useRef } from 'react';
import { useCartStore } from '../../../store/cartStore';
import ShippingCalculator from '../../../components/product/ShippingCalculator';
import { rastrear, dadosItens } from '../../../lib/pixel';
import { descontoPixItem } from '../../../lib/pix';
import { marcarEtapa } from '../../../components/analytics/Etapa';
import Image from 'next/image';
import { podeOtimizar } from '../../../lib/imagem';
import { WHATSAPP_NUMBER } from '../../../lib/whatsapp';
import { ehRetro } from '../../../lib/shipping';
import { LimiteFrete, TextoFreteGratis } from '../../../components/frete/LimiteFrete';
import { ehAntiga, ehAtual, ehCamisa, ehNova } from '../../../lib/combo';
import ComboCard from '../../../components/produto/ComboCard';
import type { CartItem } from '../../../store/cartStore';
import EscadaAviso from '../../../components/checkout/EscadaAviso';
import BumpCombo from '../../../components/checkout/BumpCombo';
import { medidaDoProduto, escadaDaEscola } from '../../../lib/medidasCamisas';

// ViewContent uma vez por produto por carregamento (a página pode remontar ao ler o ?modelo=)
const jaRastreados = new Set<number>();

/** Camisa da Black durante a campanha: página no tema escuro, igual à página da Black. */
export type TemaBlack = { fim: string; escola: 'beija-flor' | 'viradouro'; enredo: string };

export default function ProductClient({
  product,
  modeloUrl = null,
  black,
  // Prazo de postagem mostrado junto do preco. Vem do servidor para nao divergir do que a
  // atendente do WhatsApp responde (WHATSAPP_RESPOSTA_PRAZO).
  prazoEnvio = 'O prazo de envio é de 3 a 7 dias úteis.',
}: { product: any; modeloUrl?: string | null; black?: TemaBlack; prazoEnvio?: string }) {
  const bk = Boolean(black);
  const azul = black?.escola === 'beija-flor';
  // Classes de cada tema (claro: loja normal; escuro: camisas da Black)
  const T = bk
    ? {
        pagina: azul
          ? 'text-white bg-[#0B1B34] bg-[radial-gradient(ellipse_90%_55%_at_50%_0%,rgba(56,189,248,0.28)_0%,rgba(11,27,52,0)_70%)]'
          : 'text-white bg-[#0B1B34] bg-[radial-gradient(ellipse_90%_55%_at_50%_0%,rgba(239,68,68,0.30)_0%,rgba(11,27,52,0)_70%)]',
        // -mb-20/pb-20: o rodapé tem mt-20; assim o fundo escuro encosta nele sem faixa clara
        fundo: '-mb-20 pb-20',
        coluna: 'rounded-3xl border border-white/10 bg-white/[0.06] p-5 sm:p-8 backdrop-blur-sm shadow-[0_20px_60px_-30px_rgba(0,0,0,0.8)]',
        descricao: 'mx-auto max-w-3xl rounded-3xl bg-white p-6 sm:p-10 text-[#0B1B34] shadow-xl',
        palco: 'rounded-3xl border border-white/10 bg-[radial-gradient(circle_at_50%_35%,#ffffff_0%,#eceef3_55%,#d9dce4_100%)] shadow-[0_30px_80px_-30px_rgba(0,0,0,0.9)]',
        // mix-blend-multiply: o fundo branco da foto some no fundo de estúdio (sem o "retângulo branco")
        foto: 'object-contain p-2 sm:p-4 mix-blend-multiply',
        miniatura: 'bg-white border-white/20 opacity-80 hover:opacity-100',
        miniaturaAtiva: azul ? 'border-sky-400 ring-2 ring-sky-400/60' : 'border-red-400 ring-2 ring-red-400/60',
        titulo: 'text-white',
        preco: 'text-white',
        texto: 'text-white/80',
        rotulo: 'text-white/80',
        opcao: 'border-white/25 bg-white/10 text-white hover:border-white/70 hover:bg-white/15',
        opcaoSel: azul ? 'border-sky-400 bg-sky-500 text-white shadow-md scale-105' : 'border-red-400 bg-red-600 text-white shadow-md scale-105',
        opcaoOff: 'border-white/10 bg-white/5 text-white/25 line-through cursor-not-allowed',
        link: 'text-white/80 hover:text-[#C9A227]',
        whats: 'bg-white/5 border border-white/20 text-white hover:bg-white/10',
        selos: 'border-white/10 text-white/80',
        cardInfo: 'bg-white/[0.07] border border-white/15 hover:border-white/40 hover:bg-white/10',
        cardTitulo: 'text-white',
        cardTexto: 'text-white/75',
        divisor: 'border-white/15',
        prose: 'text-[#0B1B34]',
        frete: 'rounded-2xl bg-white p-4 text-[#0B1B34] shadow-lg',
      }
    : {
        pagina: 'bg-[#FAF7EF] text-[#0B1B34]',
        fundo: '',
        coluna: '',
        descricao: '',
        palco: 'rounded-lg border border-gray-200 bg-white shadow-sm',
        foto: 'object-contain p-6',
        miniatura: 'bg-white border-gray-200 hover:border-gray-400',
        miniaturaAtiva: 'border-[#0B1B34] ring-2 ring-[#0B1B34]/30',
        titulo: 'text-[#0B1B34]',
        preco: 'text-[#1E2233]',
        texto: 'text-gray-600',
        rotulo: 'text-[#0B1B34]',
        opcao: 'border-gray-300 bg-white text-gray-700 hover:border-[#0B1B34] hover:text-[#0B1B34]',
        opcaoSel: 'border-[#0B1B34] bg-[#0B1B34] text-[#C9A227] shadow-md scale-105',
        opcaoOff: 'border-gray-200 bg-gray-100 text-gray-300 line-through cursor-not-allowed',
        link: 'text-[#0B1B34] hover:text-[#C9A227]',
        whats: 'bg-[#0B1B34] border border-[#0B1B34] text-white hover:bg-[#132a4e]',
        selos: 'border-gray-300 text-gray-700',
        cardInfo: 'bg-white border-2 border-gray-200 hover:border-[#0B1B34]',
        cardTitulo: 'text-[#0B1B34]',
        cardTexto: 'text-gray-600',
        divisor: 'border-gray-300',
        prose: 'text-gray-700',
        frete: '',
      };

  const { addItem } = useCartStore();

  // Tipagem explícita para o TypeScript do Vercel
  const fallbackAssets: string[] = [
    // 'URL_DA_SUA_ARTE_DE_MODELOS_E_MEDIDAS.jpg',
  ];

  // Meta Pixel: visualização do produto (o ID do produto pai casa com item_group_id do catálogo)
  useEffect(() => {
    if (!product?.id || jaRastreados.has(product.id)) return;
    jaRastreados.add(product.id);
    marcarEtapa('produto');
    rastrear('ViewContent', {
      content_type: 'product_group',
      content_ids: [String(product.id)],
      content_name: product.name,
      currency: 'BRL',
      value: Number(product.price) || 0,
    });
  }, [product?.id, product?.name, product?.price]);

  const variantsList = useMemo(() => {
    return Array.isArray(product?.variants) ? product.variants : [];
  }, [product?.variants]);

  const rawGallery: string[] = useMemo(() => {
    if (product?.images && product.images.length > 0) {
      return product.images.map((img: any) => (typeof img === 'string' ? img : img?.src || ''));
    }
    return [typeof product?.image === 'string' ? product.image : (product?.image?.src || '')].filter(Boolean);
  }, [product]);

  const gallery = useMemo(() => {
    if (rawGallery.length === 0 && fallbackAssets.length > 0) {
      return fallbackAssets;
    }
    return Array.from(new Set([...rawGallery, ...fallbackAssets])).filter(Boolean);
  }, [rawGallery, fallbackAssets]);

  const sizeGuideIndex = gallery.findIndex((img: string) => 
    img?.toLowerCase().includes('tabela') || img?.toLowerCase().includes('guia') || img?.toLowerCase().includes('medidas')
  );

  // Tabela de medidas: imagem da galeria com "tabela/guia/medidas" no nome, ou imagens da descrição
  // (marcadas assim, ou as que vêm depois do texto "guia de medidas")
  const imagensGuia = useMemo(() => {
    const lista: string[] = [];
    if (sizeGuideIndex >= 0) lista.push(gallery[sizeGuideIndex]);
    const html: string = product?.description || '';
    const chave = /tabela|guia|medida|tamanho|size/i;
    const marcoTexto = html.search(/guia de medidas|tabela de medidas/i);
    for (const m of html.matchAll(/<img[^>]*>/gi)) {
      const tag = m[0];
      const src = tag.match(/src=["']([^"']+)["']/i)?.[1];
      if (!src) continue;
      if (chave.test(tag) || (marcoTexto >= 0 && (m.index ?? 0) > marcoTexto)) lista.push(src);
    }
    return Array.from(new Set(lista)).slice(0, 4);
  }, [sizeGuideIndex, gallery, product?.description]);
  const [guiaAberto, setGuiaAberto] = useState(false);

  // Medidas conferidas com fita na peça desta escola. Vêm do código, não da descrição do
  // produto: a tabela antiga da descrição dava 69 cm no GG da Grande Rio, e a peça tem 53.
  const medida = useMemo(() => medidaDoProduto(product?.name || ''), [product?.name]);
  const escada = useMemo(() => (medida ? escadaDaEscola(medida) : []), [medida]);

  const irParaFrete = () => {
    const alvo = document.getElementById('calcular-frete');
    alvo?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    window.setTimeout(() => alvo?.querySelector<HTMLInputElement>('input')?.focus({ preventScroll: true }), 450);
  };

  const extractModelFromVariant = (v: any): string => {
    if (v.model && v.model !== 'Geral') return v.model;
    if (v.attributes && Array.isArray(v.attributes)) {
      const found = v.attributes.find((a: any) => {
        const name = (a.name || a.slug || '').toLowerCase();
        return name.includes('modelo') || name.includes('style') || name.includes('model');
      });
      if (found?.option) return found.option;
    }
    return '';
  };

  const extractSizeFromVariant = (v: any): string => {
    if (v.size && v.size !== 'Único') return v.size;
    if (v.attributes && Array.isArray(v.attributes)) {
      const found = v.attributes.find((a: any) => {
        const name = (a.name || a.slug || '').toLowerCase();
        return name.includes('tamanho') || name.includes('size');
      });
      if (found?.option) return found.option;
    }
    return '';
  };

  const availableModels = useMemo(() => {
    const modelsSet = new Set<string>();
    variantsList.forEach((v: any) => {
      const m = extractModelFromVariant(v);
      if (m) modelsSet.add(m);
    });

    const ordemDesejada = ['unissex', 'regata', 'baby look', 'vestido', 'infantil'];
    return Array.from(modelsSet).sort((a, b) => {
      const idxA = ordemDesejada.indexOf(a.toLowerCase());
      const idxB = ordemDesejada.indexOf(b.toLowerCase());
      if (idxA !== -1 && idxB !== -1) return idxA - idxB;
      if (idxA !== -1) return -1;
      if (idxB !== -1) return 1;
      return a.localeCompare(b);
    });
  }, [variantsList]);

  const matchedUrlModel = useMemo(() => {
    if (!modeloUrl) return null;
    return availableModels.find(m => m.toLowerCase() === modeloUrl.toLowerCase()) || null;
  }, [modeloUrl, availableModels]);

  // Na Black, sem modelo na URL, abre no modelo que está em promoção (ex.: Unisex, não a Regata)
  const modeloEmPromocao = useMemo(() => {
    if (!black) return null;
    const v = variantsList.find((x: any) => {
      const reg = Number(x?.regular_price || 0);
      const pr = Number(x?.price || 0);
      return reg > 0 && pr > 0 && pr < reg && extractModelFromVariant(x);
    });
    const m = v ? extractModelFromVariant(v) : '';
    return availableModels.find((a) => a.toLowerCase() === m.toLowerCase()) || null;
  }, [black, variantsList, availableModels]);

  const [selectedModel, setSelectedModel] = useState<string>(
    matchedUrlModel || modeloEmPromocao || (availableModels[0] || '')
  );
  const [selectedSize, setSelectedSize] = useState<string>('');
  const [activeImage, setActiveImage] = useState(0);
  const toqueX = useRef(0);
  // Barra fixa "Comprar" no celular: aparece quando o botão principal sai da tela
  const botaoRef = useRef<HTMLButtonElement | null>(null);
  const [botaoVisivel, setBotaoVisivel] = useState(true);
  useEffect(() => {
    const el = botaoRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const obs = new IntersectionObserver(([e]) => setBotaoVisivel(e.isIntersecting || e.boundingClientRect.top < 0));
    obs.observe(el);
    return () => obs.disconnect();
  }, []);
  const [avisoTamanho, setAvisoTamanho] = useState(false);
  // Trava dos botões de compra: um toque só, até sair da página. Sem ela, dois toques rápidos
  // em "Comprar agora" punham 2 camisas na sacola (pedido #1252).
  const adicionandoRef = useRef(false);
  const [adicionando, setAdicionando] = useState(false);
  useEffect(() => {
    // Voltar para esta página pelo botão do navegador pode reabrir a página guardada, ainda travada
    const destravar = () => {
      adicionandoRef.current = false;
      setAdicionando(false);
    };
    window.addEventListener('pageshow', destravar);
    return () => window.removeEventListener('pageshow', destravar);
  }, []);

  const imagemDaVariante = (v: any): string =>
    typeof v?.image === 'object' ? v?.image?.src || '' : v?.image || '';

  // Foto do modelo escolhido (ex.: Regata mostra a foto da regata)
  const imagemDoModelo = (modelo: string): string => {
    const v = variantsList.find(
      (x: any) => extractModelFromVariant(x).toLowerCase() === modelo.toLowerCase() && imagemDaVariante(x)
    );
    return v ? imagemDaVariante(v) : '';
  };

  const mostrarFotoDoModelo = (modelo: string) => {
    const img = imagemDoModelo(modelo);
    const idx = img ? gallery.indexOf(img) : -1;
    if (idx >= 0) setActiveImage(idx);
  };

  // Veio da vitrine com ?modelo=Regata: já abre na foto desse modelo
  useEffect(() => {
    if (matchedUrlModel) mostrarFotoDoModelo(matchedUrlModel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matchedUrlModel]);

  // Tamanho esgotado no WooCommerce (não deixa o cliente escolher e só descobrir no pagamento)
  const tamanhoEsgotado = (size: string): boolean => {
    const v = variantsList.find((x: any) => {
      const mesmoModelo = selectedModel ? extractModelFromVariant(x).toLowerCase() === selectedModel.toLowerCase() : true;
      return mesmoModelo && extractSizeFromVariant(x).toLowerCase() === size.toLowerCase();
    });
    return v?.stock_status === 'outofstock';
  };

  const availableSizes = useMemo(() => {
    const sizesSet = new Set<string>();
    variantsList.forEach((v: any) => {
      const varModel = extractModelFromVariant(v);
      const matchModel = selectedModel ? varModel.toLowerCase() === selectedModel.toLowerCase() : true;
      if (!matchModel) return;

      const sz = extractSizeFromVariant(v);
      if (sz) sizesSet.add(sz);
    });

    const ordemTamanhos = ['pp', 'p', 'm', 'g', 'gg', 'xg', 'exg', 'xgg', 'g1', 'g2', 'g3', 'único'];
    return Array.from(sizesSet).sort((a, b) => {
      const idxA = ordemTamanhos.indexOf(a.toLowerCase());
      const idxB = ordemTamanhos.indexOf(b.toLowerCase());
      if (idxA !== -1 && idxB !== -1) return idxA - idxB;
      if (idxA !== -1) return -1;
      if (idxB !== -1) return 1;
      return a.localeCompare(b);
    });
  }, [variantsList, selectedModel]);

  const matchedVariant = useMemo(() => {
    if (availableModels.length > 0 && !selectedModel) return null;
    // Produto sem tamanho (simples ou "tamanho único"): a variante é a do modelo escolhido
    if (availableSizes.length === 0) {
      const doModelo = variantsList.filter((v: any) =>
        availableModels.length > 0 ? extractModelFromVariant(v).toLowerCase() === selectedModel.toLowerCase() : true
      );
      return doModelo.length === 1 ? doModelo[0] : variantsList.length === 1 ? variantsList[0] : null;
    }
    if (!selectedSize) return null;

    return variantsList.find((v: any) => {
      const varModel = extractModelFromVariant(v);
      const varSize = extractSizeFromVariant(v);

      const matchModel = availableModels.length > 0 
        ? varModel.toLowerCase() === selectedModel.toLowerCase() 
        : true;
      const matchSize = varSize.toLowerCase() === selectedSize.toLowerCase();

      return matchModel && matchSize;
    }) || null;
  }, [variantsList, selectedModel, selectedSize, availableModels, availableSizes]);

  // Antes de escolher o tamanho, mostra o preço do modelo escolhido
  const varianteDoModelo = useMemo(() => variantsList.find((x: any) =>
    Number(x?.price) > 0 &&
    (availableModels.length === 0 || extractModelFromVariant(x).toLowerCase() === selectedModel.toLowerCase())
  ) || null, [variantsList, availableModels, selectedModel]);
  const baseProductPrice = Number(varianteDoModelo?.price || product?.price || 0);
  const currentPrice = matchedVariant && Number(matchedVariant.price) > 0 ? Number(matchedVariant.price) : baseProductPrice;
  const pctPix = descontoPixItem({ sku: (product as any)?.sku, name: product?.name });
  const precoPix = currentPrice * (1 - pctPix);
  // Preço "de" (riscado): o da variação escolhida; antes da escolha, o do produto
  const precoCheio = Number(matchedVariant?.regular_price || varianteDoModelo?.regular_price || product?.regular_price || 0);

  const handleAddToCart = (irParaPagamento = false) => {
    if (adicionandoRef.current) return;
    if (matchedVariant && !(currentPrice > 0)) {
      alert('Este item está sem preço no momento. Fale com a gente pelo WhatsApp.');
      return;
    }
    if (!matchedVariant) {
      // Avisa o cliente em vez de deixar o botão "morto"
      setAvisoTamanho(true);
      document.getElementById('escolha-tamanho')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    if (matchedVariant.stock_status === 'outofstock') {
      alert('Este tamanho está esgotado. Escolha outro tamanho.');
      return;
    }

    // TRAVA DE SEGURANÇA: Garante que o modelo da variação bate com o modelo selecionado na tela
    const variantModelCheck = extractModelFromVariant(matchedVariant);
    if (variantModelCheck && variantModelCheck.toLowerCase() !== selectedModel.toLowerCase()) {
      alert("Erro de sincronização de modelo. Por favor, selecione o tamanho novamente.");
      return;
    }

    // Foto da sacola: a do modelo escolhido (nunca a tabela de medidas que estiver aberta na galeria)
    const finalCartImage =
      imagemDaVariante(matchedVariant) ||
      imagemDoModelo(selectedModel) ||
      gallery.find((_: string, i: number) => i !== sizeGuideIndex) ||
      gallery[0] ||
      '';

    adicionandoRef.current = true;
    setAdicionando(true);

    const tamanhoNaSacola = selectedModel ? `${selectedModel} / ${selectedSize}` : selectedSize;
    // "Comprar agora" com a mesma camisa já na sacola (de uma visita anterior) não soma mais uma:
    // o cliente queria comprar esta, não duas. "Adicionar e escolher outra" continua somando.
    const jaNaSacola = useCartStore
      .getState()
      .items.some((i) => i.id === matchedVariant.id && i.size === tamanhoNaSacola);

    // CORREÇÃO: Envia SEMPRE o preço base (cheio) para a sacola.
    // O desconto do Pix será calculado apenas na tela de checkout se a forma de pagamento for Pix.
    if (!(irParaPagamento && jaNaSacola)) {
      addItem({
        id: matchedVariant.id,
        name: `${product.name} ${selectedModel ? `(${selectedModel} - ${selectedSize})` : `(${selectedSize})`}`,
        price: currentPrice,
        image: finalCartImage,
        size: tamanhoNaSacola,
        quantity: 1,
      });
    }

    marcarEtapa('sacola');
    rastrear('AddToCart', {
      ...dadosItens([{ id: matchedVariant.id, quantidade: 1, preco: currentPrice }]),
      content_name: product.name,
    });

    // "Comprar agora": vai direto para o pagamento (no celular, a sacola lateral era um passo a mais)
    // Espera um instante antes de sair da página: sem isso o evento "Adicionar ao carrinho" do pixel da
    // Meta pode se perder na troca de página (a campanha original otimiza justamente esse evento).
    // "Escolher mais": volta para a vitrine (na Black, /categoria/todos leva para a página da Black)
    // Em "escolher outra", a sacola abre já na vitrine (o estado aberto fica guardado): sem isso a
    // página só pulava para a vitrine e parecia que a camisa não tinha entrado (Felipe, 22/12/2026).
    if (!irParaPagamento) useCartStore.getState().openCart();
    setTimeout(() => window.location.assign(irParaPagamento ? '/checkout' : '/categoria/todos'), 450);
  };

  // "Levar as duas" do card do Combo: põe a camisa escolhida no card e a desta página na sacola e
  // vai para o pagamento. Sem tamanho escolhido aqui, cai no aviso de tamanho e nada entra.
  const levarCombo = (outra: CartItem) => {
    if (adicionandoRef.current) return;
    const pronta =
      matchedVariant &&
      currentPrice > 0 &&
      matchedVariant.stock_status !== 'outofstock' &&
      (!extractModelFromVariant(matchedVariant) ||
        extractModelFromVariant(matchedVariant).toLowerCase() === selectedModel.toLowerCase());
    if (!pronta) {
      handleAddToCart(true); // mostra o aviso certo (tamanho, esgotado...) e não adiciona nada
      return;
    }
    const jaTem = useCartStore.getState().items.some((i) => i.id === outra.id && i.size === outra.size);
    if (!jaTem) {
      addItem(outra);
      rastrear('AddToCart', {
        ...dadosItens([{ id: outra.id, quantidade: 1, preco: outra.price }]),
        content_name: outra.name,
      });
    }
    handleAddToCart(true);
  };

  const displayedImage = gallery[activeImage] || '';
  
  const whatsappMessage = encodeURIComponent(`Olá! Tenho dúvida sobre o produto: ${product?.name} (${selectedModel ? selectedModel : 'Modelo padrão'})`);
  const whatsappTamanhoUrl = `https://api.whatsapp.com/send/?phone=${WHATSAPP_NUMBER}&text=${encodeURIComponent(
    `Olá! Quero a ${product?.name}${selectedModel ? ` (${selectedModel})` : ''}. Qual tamanho você me indica? Minhas medidas: altura __ cm, peso __ kg.`
  )}&type=phone_number&app_absent=0`;
  const whatsappUrl = `https://api.whatsapp.com/send/?phone=${WHATSAPP_NUMBER}&text=${whatsappMessage}&type=phone_number&app_absent=0`;

  return (
    <div className={`w-full min-h-screen ${T.pagina} ${T.fundo}`}>
      {!botaoVisivel && currentPrice > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-black/10 bg-white/95 px-3 py-2.5 shadow-[0_-4px_16px_rgba(0,0,0,0.12)] backdrop-blur md:hidden">
          <button
            type="button"
            disabled={adicionando}
            onClick={() => {
              if (matchedVariant) handleAddToCart(true);
              else document.getElementById('escolha-tamanho')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }}
            className="flex w-full items-center justify-between rounded-xl bg-[#C9A227] px-4 py-3 text-sm font-extrabold uppercase tracking-wider text-[#0B1B34]"
          >
            <span>{matchedVariant ? '⚡ Comprar agora' : 'Escolher tamanho'}</span>
            <span>
              {pctPix > 0 ? (
                <>
                  {precoPix.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })} <span className="text-[10px] font-bold normal-case">no Pix</span>
                </>
              ) : (
                currentPrice.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
              )}
            </span>
          </button>
        </div>
      )}
      {guiaAberto && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Tabela de medidas"
          className="fixed inset-0 z-[80] flex items-end justify-center bg-black/70 p-0 sm:items-center sm:p-6"
          onClick={() => setGuiaAberto(false)}
          onKeyDown={(e) => e.key === 'Escape' && setGuiaAberto(false)}
        >
          <div
            className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-t-3xl bg-white p-4 text-[#0B1B34] shadow-2xl sm:rounded-3xl sm:p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-base font-black uppercase tracking-widest">📏 Tabela de medidas</h2>
              <button type="button" autoFocus onClick={() => setGuiaAberto(false)} className="rounded-full px-3 py-1 text-xl leading-none hover:bg-gray-100" aria-label="Fechar">
                ×
              </button>
            </div>
            <p className="mb-3 text-xs text-gray-600">Meça uma camisa sua que veste bem, deitada na mesa, e compare com a tabela.</p>
            {escada.length > 0 && (
              <div className="mb-4 overflow-hidden rounded-xl border border-gray-200">
                <table className="w-full text-sm">
                  <thead className="bg-gray-50 text-[11px] uppercase tracking-wide text-gray-500">
                    <tr>
                      <th className="px-3 py-2 text-left">Tam</th>
                      <th className="px-3 py-2 text-right">Barra</th>
                      <th className="px-3 py-2 text-right">Manga a manga</th>
                      <th className="px-3 py-2 text-right">Altura</th>
                    </tr>
                  </thead>
                  <tbody>
                    {escada.map((l) => (
                      <tr key={l.tamanho} className={l.medido ? 'bg-amber-50 font-bold' : 'border-t border-gray-100'}>
                        <td className="px-3 py-2 text-left">{l.tamanho}</td>
                        <td className="px-3 py-2 text-right">{l.barra} cm</td>
                        <td className="px-3 py-2 text-right">{l.manga} cm</td>
                        <td className="px-3 py-2 text-right">{l.altura} cm</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="bg-gray-50 px-3 py-2 text-[11px] leading-snug text-gray-600">
                  <strong>Barra:</strong> largura reta na barra. <strong>Manga a manga:</strong> de uma ponta à outra.
                  <strong> Altura:</strong> do ombro à barra. O {medida?.tamanho} foi medido com fita na peça; os demais são aproximados.
                  A modelagem muda de uma escola para outra, então não use a tabela de outra camisa.
                </p>
              </div>
            )}
            <div className="space-y-3">
              {imagensGuia.map((src) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={src} src={src} alt="Tabela de medidas" className="w-full rounded-xl border border-gray-200" />
              ))}
            </div>
            <a
              href={whatsappTamanhoUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-4 flex items-center justify-center gap-2 rounded-xl bg-[#25D366] py-3 text-sm font-black uppercase tracking-wide text-black"
            >
              💬 Ainda em dúvida? Pergunte no WhatsApp
            </a>
          </div>
        </div>
      )}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 md:py-16">
        <div className="flex flex-col md:flex-row gap-10 md:gap-16">
          
          <div className="w-full md:w-1/2">
            <div
              className={`group/foto relative aspect-[4/5] overflow-hidden ${T.palco}`}
              onTouchStart={(e) => (toqueX.current = e.touches[0].clientX)}
              onTouchEnd={(e) => {
                const dx = e.changedTouches[0].clientX - toqueX.current;
                if (Math.abs(dx) > 40 && gallery.length > 1) setActiveImage((i) => (i + (dx < 0 ? 1 : -1) + gallery.length) % gallery.length);
              }}
            >
              {product?.badge && (
                <span className="absolute left-3 top-3 z-10 bg-[#0B1B34] px-3 py-1.5 text-[10px] font-bold uppercase tracking-widest text-[#C9A227] shadow-sm">
                  {product.badge}
                </span>
              )}
              {displayedImage && (
                <Image
                  src={displayedImage}
                  alt={product?.name || 'Produto'}
                  fill
                  priority
                  sizes="(max-width: 768px) 100vw, 50vw"
                  unoptimized={!podeOtimizar(displayedImage)}
                  className={`h-full w-full transition-all duration-300 ease-in-out ${T.foto}`}
                />
              )}
              {gallery.length > 1 && (
                <>
                  <button
                    type="button"
                    aria-label="Foto anterior"
                    onClick={() => setActiveImage((i) => (i - 1 + gallery.length) % gallery.length)}
                    className="absolute left-2 top-1/2 z-10 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/55 text-xl text-white opacity-90 backdrop-blur transition hover:bg-black/75 md:opacity-0 md:group-hover/foto:opacity-100"
                  >
                    ‹
                  </button>
                  <button
                    type="button"
                    aria-label="Próxima foto"
                    onClick={() => setActiveImage((i) => (i + 1) % gallery.length)}
                    className="absolute right-2 top-1/2 z-10 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/55 text-xl text-white opacity-90 backdrop-blur transition hover:bg-black/75 md:opacity-0 md:group-hover/foto:opacity-100"
                  >
                    ›
                  </button>
                  {gallery.length > 8 ? (
                    // Muitas fotos: contador no lugar de uma fileira enorme de bolinhas
                    <span className="absolute bottom-3 left-1/2 z-10 -translate-x-1/2 rounded-full bg-black/60 px-3 py-1 text-xs font-semibold text-white backdrop-blur">
                      {activeImage + 1} / {gallery.length}
                    </span>
                  ) : (
                    <div className="absolute inset-x-0 bottom-3 z-10 flex justify-center gap-1.5">
                      {gallery.map((_: string, i: number) => (
                        <span key={i} className={`h-1.5 rounded-full transition-all ${activeImage === i ? 'w-5 bg-black/70' : 'w-1.5 bg-black/25'}`} />
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>

            {gallery.length > 1 && (
              <div className="mt-4 flex gap-3 overflow-x-auto px-1 py-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:flex-wrap md:overflow-visible">
                {gallery.map((img: string, i: number) => (
                  <button
                    key={`${img}-${i}`}
                    type="button"
                    onClick={() => setActiveImage(i)}
                    className={`relative h-20 w-16 shrink-0 cursor-pointer overflow-hidden rounded-xl border transition-all ${
                      activeImage === i ? `${T.miniaturaAtiva} scale-105` : T.miniatura
                    }`}
                    aria-label={`Ver imagem ${i + 1}`}
                  >
                    <Image src={img} alt="" fill sizes="64px" unoptimized={!podeOtimizar(img)} className="h-full w-full object-contain p-1 mix-blend-multiply" />
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className={`w-full md:w-1/2 flex flex-col justify-center ${T.coluna}`}>
            {black && (
              <p className="mb-3 flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-[#C9A227] px-3 py-1 text-[10px] font-black uppercase tracking-[0.25em] text-black">Black Friday</span>
                <span className="text-xs text-white/60">até {new Date(black.fim).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'America/Sao_Paulo' })} · enredo: {black.enredo}</span>
              </p>
            )}
            {black && (
              <p className="mb-3 inline-flex w-fit items-center gap-2 rounded-lg border border-red-400/40 bg-red-500/15 px-3 py-1.5 text-xs font-bold text-red-200">
                ⏰ Preço Black acaba em <ContagemCurta alvo={black.fim} className="font-black text-white" />
              </p>
            )}
            <h1 className={`font-heading text-2xl md:text-3xl font-extrabold uppercase tracking-widest mb-2 ${T.titulo}`}>
              {product?.name}
            </h1>
            {/* Prova social com números reais do WooCommerce (lib/provaSocial.ts). Diagnóstico de
                23/12/2026: a página não tinha nenhum sinal de que outras pessoas já compraram. */}
            {(product?.nota || product?.vendidas) && (
              <div className={`mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold ${bk ? 'text-white/80' : 'text-gray-700'}`}>
                {product?.nota && (
                  <a href="#avaliacoes" className="inline-flex items-center gap-1 hover:underline">
                    <span className="text-[#C9A227]" aria-hidden>★★★★★</span>
                    <span>{product.nota}</span>
                    <span className={bk ? 'text-white/50' : 'text-gray-500'}>
                      ({product.quantidadeAvaliacoes} {product.quantidadeAvaliacoes === 1 ? 'avaliação' : 'avaliações'})
                    </span>
                  </a>
                )}
                {product?.vendidas && (
                  <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 ${bk ? 'bg-white/10' : 'bg-amber-50 text-amber-900 border border-amber-200/70'}`}>
                    🔥 {product.vendidas}
                  </span>
                )}
              </div>
            )}

            <div className="mb-6">
              {/* Loja normal com desconto no Pix: o número grande é o do Pix (é o que a maioria paga)
                  e o do cartão vem logo abaixo. Diagnóstico de 23/12/2026. */}
              {!bk && pctPix > 0 && (
                <div>
                  <div className="flex flex-wrap items-end gap-2">
                    <span className={`text-3xl font-black tracking-tight ${T.preco}`}>
                      R$ {precoPix.toFixed(2).replace('.', ',')}
                    </span>
                    <span className="mb-1 text-sm font-extrabold text-emerald-700">no Pix</span>
                    <span className="mb-1.5 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-black text-emerald-900">
                      {Math.round(pctPix * 100)}% OFF
                    </span>
                  </div>
                  <p className="mt-1 text-sm text-gray-600">
                    ou <b className="font-bold text-gray-800">R$ {Number(currentPrice || 0).toFixed(2).replace('.', ',')}</b> no cartão
                    {precoCheio > Number(currentPrice) && (
                      <span className="ml-2 text-gray-400 line-through">R$ {precoCheio.toFixed(2).replace('.', ',')}</span>
                    )}
                  </p>
                </div>
              )}
              <div className={`flex flex-wrap items-end gap-3 ${!bk && pctPix > 0 ? 'hidden' : ''}`}>
                <span className={`font-black ${bk ? 'text-5xl tracking-tight' : 'text-2xl'} ${T.preco}`}>
                  R$ {Number(currentPrice || 0).toFixed(2).replace('.', ',')}
                </span>
                {precoCheio > Number(currentPrice) && (
                  <span className={`mb-1 line-through ${bk ? 'text-lg font-bold text-white/50 decoration-red-500 decoration-2' : 'text-sm text-gray-400'}`}>
                    R$ {precoCheio.toFixed(2).replace('.', ',')}
                  </span>
                )}
                {bk && precoCheio > Number(currentPrice) && (
                  <span className="mb-1.5 rotate-[-4deg] rounded-lg bg-[#C9A227] px-2 py-0.5 text-sm font-black text-black">
                    -{Math.round((1 - Number(currentPrice) / precoCheio) * 100)}%
                  </span>
                )}
              </div>
              {bk && precoCheio > Number(currentPrice) && (
                <p className="mt-2 inline-block rounded-full bg-emerald-500/15 px-3 py-1 text-sm font-black text-emerald-300">
                  Economize R$ {(precoCheio - Number(currentPrice)).toFixed(2).replace('.', ',')}
                </p>
              )}

              {bk && pctPix > 0 && <div className="mt-2 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200/60 shadow-2xs">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                <span className="text-xs font-bold tracking-wide text-emerald-700">
                  R$ {precoPix.toFixed(2).replace('.', ',')} <span className="font-extrabold text-emerald-800">no Pix</span> <span className="text-[10px] bg-emerald-200/70 text-emerald-900 px-1.5 py-0.2 rounded font-black">{Math.round(pctPix * 100)}% OFF</span>
                </span>
              </div>}
              {pctPix === 0 && !bk && (
                <p className="mt-2 text-xs font-semibold text-gray-600">Mesmo valor no Pix e no cartão</p>
              )}

              <p className={`mt-2 text-xs ${bk ? 'text-white/50' : 'text-gray-500'}`}>Camisa oficial/licenciada</p>

              {/* Frete visível logo no preço: tira a dúvida "quanto fica pra minha cidade?" */}
              <button
                type="button"
                onClick={irParaFrete}
                className={`mt-3 flex w-full items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
                  bk ? 'border-emerald-400/30 bg-emerald-400/10 hover:bg-emerald-400/15' : 'border-emerald-200 bg-emerald-50 hover:bg-emerald-100'
                }`}
              >
                <span className="text-xl" aria-hidden>🚚</span>
                <span className="flex-1 leading-tight">
                  <span className={`block text-sm font-extrabold ${bk ? 'text-emerald-300' : 'text-emerald-800'}`}>Enviamos para todo o Brasil</span>
                  <span className={`block text-xs ${bk ? 'text-white/70' : 'text-emerald-900/80'}`}>
                    <u className="underline-offset-2">Calcule o frete com seu CEP</u> · <b>frete grátis a partir de R$ <LimiteFrete /></b>
                  </span>
                  {/* Prazo no topo: a dúvida "chega quando?" fazia o cliente sair antes de ver o tamanho. */}
                  <span className={`mt-0.5 block text-xs ${bk ? 'text-white/55' : 'text-emerald-900/70'}`}>
                    ⏱️ {prazoEnvio}
                  </span>
                </span>
              </button>
            </div>

            {availableModels.length > 0 && (
              <div className="mb-5">
                <label className={`block text-xs font-bold uppercase tracking-widest mb-2 ${T.rotulo}`}>
                  Escolha o modelo
                </label>
                <div className="flex flex-wrap gap-2.5">
                  {availableModels.map((model: string) => {
                    const isSelected = selectedModel.toLowerCase() === model.toLowerCase();
                    return (
                      <button
                        key={model}
                        type="button"
                        onClick={() => {
                          setSelectedModel(model);
                          setSelectedSize('');
                          mostrarFotoDoModelo(model);
                        }}
                        className={`px-5 py-2.5 rounded-xl border text-xs font-bold uppercase tracking-wider transition-all duration-300 ${
                          isSelected ? T.opcaoSel : T.opcao
                        }`}
                      >
                        {model}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {availableSizes.length > 0 && (
              <div className="mb-6" id="escolha-tamanho">
                <div className="mb-2 flex items-center justify-between gap-3">
                  <label className={`block text-xs font-bold uppercase tracking-widest ${T.rotulo}`}>
                    Escolha o tamanho
                  </label>
                  <button
                    type="button"
                    onClick={() => (imagensGuia.length || escada.length ? setGuiaAberto(true) : window.open(whatsappTamanhoUrl, '_blank', 'noopener'))}
                    className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1.5 text-xs font-bold transition-colors ${
                      bk ? 'border-[#C9A227]/60 text-[#E8C547] hover:bg-[#C9A227]/10' : 'border-[#0B1B34]/30 text-[#0B1B34] hover:bg-[#0B1B34]/5'
                    }`}
                  >
                    <span aria-hidden>📏</span> {imagensGuia.length || escada.length ? 'Tabela de medidas' : 'Qual meu tamanho?'}
                  </button>
                </div>
                <div className="flex flex-wrap gap-2.5">
                  {availableSizes.map((size: string) => {
                    const isSelected = selectedSize.toLowerCase() === size.toLowerCase();
                    const esgotado = tamanhoEsgotado(size);
                    return (
                      <button
                        key={size}
                        type="button"
                        disabled={esgotado}
                        aria-pressed={isSelected}
                        title={esgotado ? 'Esgotado' : undefined}
                        onClick={() => {
                          setSelectedSize(size);
                          setAvisoTamanho(false);
                        }}
                        className={`h-11 min-w-[48px] px-4 rounded-xl border text-xs font-bold uppercase tracking-wider transition-all duration-300 ${
                          esgotado ? T.opcaoOff : isSelected ? T.opcaoSel : T.opcao
                        }`}
                      >
                        {size}
                      </button>
                    );
                  })}
                </div>

                {avisoTamanho && !selectedSize && (
                  <p role="alert" className="mt-2 text-xs font-bold text-red-600">
                    Escolha um tamanho para adicionar à sacola.
                  </p>
                )}

                <p className={`mt-2.5 text-xs ${bk ? 'text-white/70' : 'text-gray-600'}`}>
                  🔄 Não serviu? Fazemos a troca de tamanho.{' '}
                  <a href={whatsappTamanhoUrl} target="_blank" rel="noopener noreferrer" className="font-semibold underline underline-offset-2">
                    Na dúvida, pergunte no WhatsApp
                  </a>
                </p>
              </div>
            )}

            {/* Escada das atuais acima do botão de comprar, empurrando o pacote de 3 (Felipe, 22/12/2026:
                "Tem que mostrar tentar empurrar 3 camisas"). O maior vazamento do funil é esta página
                (3,3% vão para a sacola em 7 dias). */}
            {ehAtual({ name: product?.name }) && <EscadaAviso modo="produto" escuro={bk} />}

            <button
              ref={botaoRef}
              disabled={adicionando}
              onClick={() => handleAddToCart(true)}
              className={`w-full py-4 uppercase tracking-widest text-sm font-extrabold rounded-xl transition-colors shadow-md ${
                matchedVariant
                  ? bk
                    ? azul
                      ? 'bg-sky-600 text-white hover:bg-sky-500'
                      : 'bg-red-600 text-white hover:bg-red-500'
                    : 'bg-[#C9A227] text-[#0B1B34] hover:bg-[#b08d1e]'
                  : bk
                    ? 'bg-white/10 text-white/50'
                    : 'bg-gray-200 text-gray-400'
              } flex items-center justify-center gap-2 mb-3 cursor-pointer disabled:cursor-wait disabled:opacity-70`}
            >
              <span>⚡</span> {matchedVariant ? 'Comprar agora' : 'Escolha o tamanho'}
            </button>

            {/* Combo 2027 + Clássica logo abaixo do botão, já com as camisas para escolher
                (Roberto e Felipe, 23/12/2026: "Tem que ter card do combo e já puxar as camisas"). */}
            {(ehNova({ name: product?.name }) || ehAntiga({ name: product?.name })) && (
              <ComboCard
                paginaDe2027={ehNova({ name: product?.name })}
                tamanhoPreferido={selectedSize}
                escuro={bk}
                onLevar={levarCombo}
              />
            )}

            <button
              disabled={adicionando}
              onClick={() => handleAddToCart(false)}
              className={`w-full py-3 uppercase tracking-widest text-xs font-bold rounded-xl border transition-colors flex items-center justify-center gap-2 mb-2 cursor-pointer disabled:cursor-wait disabled:opacity-70 ${
                bk ? 'border-white/25 text-white/85 hover:bg-white/5' : 'border-[#0B1B34]/25 text-[#0B1B34] hover:bg-gray-50'
              }`}
            >
              <span>🛒</span> Adicionar e escolher outra camisa
            </button>
            <p className={`mb-4 text-center text-xs font-bold ${bk ? 'text-emerald-300' : 'text-emerald-700'}`}>
              🚚 {ehRetro(product?.name) ? 'Frete grátis nesta camisa' : <TextoFreteGratis />}
            </p>

            {/* Oferta do combo aqui, e não só no checkout: quem desiste antes nunca via. */}
            {ehCamisa({ name: product?.name }) && (
              <BumpCombo
                itens={[]}
                modo="produto"
                // As Clássicas agora ficam no card do Combo, acima; aqui fica só o perfume.
                paginaDe2027={false}
                tamanhoPreferido={selectedSize}
              />
            )}

            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={`w-full py-3.5 uppercase tracking-widest text-xs font-bold rounded-xl transition-colors flex items-center justify-center gap-2 mb-6 shadow-sm ${T.whats}`}
            >
              <span className="text-emerald-400 text-sm font-black">💬</span> Tirar dúvidas no WhatsApp
            </a>

            <div className={`grid grid-cols-3 gap-2 py-4 border-t border-b text-center text-xs mb-6 ${T.selos}`}>
              <div className="flex flex-col items-center gap-1">
                <span className="text-lg">🔒</span>
                <span className="font-semibold">Pagamento seguro</span>
              </div>
              <div className="flex flex-col items-center gap-1">
                <span className="text-lg">🔄</span>
                <span className="font-semibold">Troca por tamanho</span>
              </div>
              <div className="flex flex-col items-center gap-1">
                <span className="text-lg">📦</span>
                <span className="font-semibold">Envio para todo o Brasil</span>
              </div>
            </div>

            {/* A descrição vinha entre o preço e a escolha de tamanho e empurrava o botão de comprar
                para fora da tela no celular: 1.521 viram o produto e só 106 foram à sacola. Agora ela
                fica depois da compra, para quem quiser ler. */}
            {!bk && (
              <p className="-mt-4 mb-6 text-center text-[11px] text-gray-500">
                Loja do Rio de Janeiro · Samba Vest Comércio Ltda · CNPJ 54.923.089/0001-97
              </p>
            )}

            {product?.short_description && (
              <div className={`text-sm mb-6 font-light ${T.texto}`} dangerouslySetInnerHTML={{ __html: product.short_description }} />
            )}

            {Array.isArray(product?.avaliacoes) && product.avaliacoes.length > 0 && (
              <section id="avaliacoes" className="mb-6 scroll-mt-28">
                <h2 className={`mb-3 text-sm font-extrabold uppercase tracking-widest ${T.titulo}`}>
                  O que diz quem comprou {product?.nota && <span className="text-[#C9A227]">★ {product.nota}</span>}
                </h2>
                <ul className="space-y-3">
                  {product.avaliacoes.map((a: { id: number; nome: string; nota: number; texto: string; compraConfirmada: boolean }) => (
                    <li key={a.id} className={`rounded-xl border p-3 text-sm ${bk ? 'border-white/15 bg-white/5' : 'border-gray-200 bg-white'}`}>
                      <div className="mb-1 flex items-center gap-2 text-xs">
                        <span className="text-[#C9A227]" aria-label={`${a.nota} de 5 estrelas`}>
                          {'★'.repeat(a.nota)}
                          <span className="opacity-30">{'★'.repeat(5 - a.nota)}</span>
                        </span>
                        <b className="font-bold">{a.nome}</b>
                        {a.compraConfirmada && <span className="text-emerald-700">· compra confirmada</span>}
                      </div>
                      <p className={bk ? 'text-white/85' : 'text-gray-700'}>{a.texto}</p>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <div id="calcular-frete" className={`mt-2 scroll-mt-28 ${T.frete}`}>
              <p className="mb-2 text-sm font-extrabold text-[#0B1B34]">🚚 Quanto fica o frete para você?</p>
              <ShippingCalculator 
                subtotal={currentPrice} 
                onQuote={() => {}} 
                productContext={matchedVariant ? {
                  id: matchedVariant.id,
                  name: `${product?.name} (${selectedModel} - ${selectedSize})`,
                  price: currentPrice * 0.90,
                  image: displayedImage,
                  size: `${selectedModel} / ${selectedSize}`
                } : undefined}
              />
            </div>
          </div>

        </div>

        <div className={`mt-20 pt-12 border-t ${T.divisor}`}>
          <h2 className={`font-heading text-xl font-extrabold uppercase tracking-widest mb-8 text-center ${T.cardTitulo}`}>
            Por que vestir a sua paixão?
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-12">
            <div className={`p-6 rounded-xl text-center shadow-sm transition-all ${T.cardInfo}`}>
              <span className="text-2xl mb-3 block">✨</span>
              <h3 className={`text-sm font-extrabold uppercase mb-2 ${T.cardTitulo}`}>Exclusividade</h3>
              <p className={`text-xs leading-relaxed ${T.cardTexto}`}>Vista a história, a arte e a emoção de cada enredo e torcida na avenida.</p>
            </div>
            <div className={`p-6 rounded-xl text-center shadow-sm transition-all ${T.cardInfo}`}>
              <span className="text-2xl mb-3 block">👕</span>
              <h3 className={`text-sm font-extrabold uppercase mb-2 ${T.cardTitulo}`}>Modelos para você</h3>
              <p className={`text-xs leading-relaxed ${T.cardTexto}`}>Regata, baby look, vestido ou unissex. Escolha o que mais combina com seu estilo.</p>
            </div>
            <div className={`p-6 rounded-xl text-center shadow-sm transition-all ${T.cardInfo}`}>
              <span className="text-2xl mb-3 block">📏</span>
              <h3 className={`text-sm font-extrabold uppercase mb-2 ${T.cardTitulo}`}>Guia de Tamanhos</h3>
              <p className={`text-xs leading-relaxed ${T.cardTexto}`}>Consulte as medidas e encontre o caimento ideal para o seu máximo conforto.</p>
            </div>
          </div>

          {product?.description && (
            <div className={`mt-10 pt-10 border-t ${T.divisor}`}>
              <div 
                className={`${T.descricao} prose max-w-none text-sm leading-relaxed ${T.prose} flex flex-col items-center justify-center [&_img]:max-w-full [&_img]:h-auto [&_img]:rounded-lg [&_img]:shadow-md`}
                dangerouslySetInnerHTML={{ __html: product.description }}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}