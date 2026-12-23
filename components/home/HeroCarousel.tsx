'use client';

import Link from 'next/link';
import Image from 'next/image';
import { Permanent_Marker } from 'next/font/google';
import { Swiper, SwiperSlide } from 'swiper/react';
import { Autoplay, Pagination, Navigation, EffectFade } from 'swiper/modules';

import 'swiper/css';
import 'swiper/css/pagination';
import 'swiper/css/navigation';
import 'swiper/css/effect-fade';

const marker = Permanent_Marker({ subsets: ['latin'], weight: '400' });

function PosterOverlay({ title, cta }: { title: string; cta: string }) {
  return (
    <div className="pointer-events-none absolute left-2 top-2 z-10 -rotate-3 md:left-6 md:top-6">
      <p
        className={`${marker.className} text-xl leading-none text-[#F0DFA8] drop-shadow-[0_3px_6px_rgba(0,0,0,0.6)] md:text-3xl lg:text-4xl`}
      >
        {title}
      </p>
      <p
        className={`${marker.className} mt-1 flex items-center gap-2 text-base leading-none text-[#5EC9C0] drop-shadow-[0_2px_5px_rgba(0,0,0,0.6)] md:text-xl lg:text-2xl`}
      >
        <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 fill-[#C9A227] md:h-6 md:w-6">
          <path d="M3 8l4 3 5-6 5 6 4-3-2 10H5L3 8Zm2.2 12h13.6v1.6H5.2V20Z" />
        </svg>
        {cta}
      </p>
    </div>
  );
}

type Slide = {
  badge: string;
  title: string;
  subtitle: string;
  image: string;
  /** Versao 16:9 pensada pro celular; quando existe, substitui a imagem larga em telas pequenas. */
  imageMobile?: string;
  ctaText: string;
  ctaHref: string;
  fullImage?: boolean;
  poster?: { title: string; cta: string };
  overlayButtonText?: string;
};

// Ordem (Roberto e Felipe, 23/12/2026): as 3 camisas a R$ 149,90 primeiro, depois o Combo
// ("o banner muda com o combão"), e a Beija-Flor com o preço na arte.
const slides: Slide[] = [
  {
    badge: 'Carnaval 2027',
    title: 'Camisas oficiais do Carnaval 2027: Beija-Flor, Grande Rio e Viradouro por R$ 149,90',
    subtitle: '',
    image: '/products/hero-3-camisas-149.jpg',
    imageMobile: '/products/hero-3-camisas-149-mobile.jpg',
    ctaText: 'Escolher a minha',
    ctaHref: '/categoria/carnaval-2027',
    fullImage: true,
  },
  {
    badge: 'Combo',
    title: 'Combo 2027 + Clássica: as duas camisas por R$ 199,90',
    subtitle: '',
    image: '/products/hero-combo-2027-classica.jpg',
    imageMobile: '/products/hero-combo-2027-classica-mobile.jpg',
    ctaText: 'Montar meu combo',
    ctaHref: '/#combo',
    fullImage: true,
  },
  {
    badge: 'Grande Rio 2027',
    title: 'Grande Rio 2027 — Sankofa Tabon, camisa oficial por R$ 149,90',
    subtitle: '',
    image: '/products/hero-grande-rio-2027.jpg',
    imageMobile: '/products/hero-grande-rio-2027-mobile.jpg',
    ctaText: 'Garanta a sua',
    ctaHref: '/produto/camisa-grande-rio-enredo-2027-sankofa-tabon',
    fullImage: true,
  },
  {
    badge: 'Samba Vest',
    title: 'A Paixão que Veste a Sua Escola!',
    subtitle: '',
    image: '/products/hero-paixao-carnaval.webp',
    ctaText: 'Ver Lançamento',
    ctaHref: '/categoria/carnaval-2027',
    fullImage: true,
  },
  {
    badge: 'Beija-Flor 2027',
    title: 'Beija-Flor 2027 — camisa oficial por R$ 149,90',
    subtitle: '',
    image: '/products/hero-beija-flor-2027-preco.jpg',
    ctaText: 'Ver Lançamento',
    ctaHref: '/categoria/carnaval-2027',
    fullImage: true,
    overlayButtonText: 'Clique Aqui',
  },
];

export default function HeroCarousel() {
  return (
    <section className="relative w-full overflow-hidden bg-[#0B1B34]">
      <Swiper
        modules={[Autoplay, Pagination, Navigation, EffectFade]}
        effect="fade"
        fadeEffect={{ crossFade: true }}
        speed={1500}
        autoplay={{ delay: 5000, disableOnInteraction: false }}
        pagination={{ clickable: true }}
        navigation
        loop
        className="samba-hero-swiper"
      >
        {slides.map((slide, i) =>
          slide.fullImage ? (
            <SwiperSlide key={i}>
              <Link
                href={slide.ctaHref}
                aria-label={slide.title}
                // 🚀 USANDO ASPECT RATIO DINÂMICO
                className="relative block aspect-[16/9] w-full md:aspect-[21/9]"
              >
                {slide.imageMobile && (
                  <Image
                    src={slide.imageMobile}
                    alt={slide.title}
                    fill
                    priority={i === 0}
                    fetchPriority={i === 0 ? 'high' : 'auto'}
                    sizes="100vw"
                    className="object-cover bg-[#09090A] md:hidden"
                  />
                )}
                <Image
                  src={slide.image}
                  alt={slide.title}
                  fill
                  priority={i === 0} // Mantém o pré-carregamento do Next.js
                  fetchPriority={i === 0 ? 'high' : 'auto'} // 🚀 MÁGICA AQUI: Força o Google no 4G a baixar essa imagem antes de tudo!
                  sizes="100vw"
                  className={`object-contain bg-[#0B1B34] transition-transform duration-[10000ms] hover:scale-105 ${
                    slide.imageMobile ? 'hidden md:block' : ''
                  }`}
                />

                {slide.poster && <PosterOverlay title={slide.poster.title} cta={slide.poster.cta} />}

                {slide.overlayButtonText && (
                  <div className="absolute bottom-6 right-6 z-20 md:bottom-10 md:right-16">
                    <span className="group inline-flex items-center gap-3 bg-[#C9A227] px-5 py-2.5 text-[9px] font-extrabold uppercase tracking-[0.25em] text-[#0B1B34] shadow-[0_5px_20px_rgba(201,162,39,0.4)] transition-all duration-300 hover:scale-110 hover:bg-white md:px-8 md:py-3.5 md:text-[11px]">
                      {slide.overlayButtonText}
                      <svg
                        className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-2"
                        fill="none"
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                      >
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M17 8l4 4m0 0l-4 4m4-4H3" />
                      </svg>
                    </span>
                  </div>
                )}
              </Link>
            </SwiperSlide>
          ) : (
            <SwiperSlide key={i}>
              <div className="relative flex min-h-[420px] w-full flex-col-reverse items-center justify-center gap-6 px-6 py-12 md:min-h-[500px] md:flex-row md:justify-between md:px-16">
                {/* Conteúdo secundário */}
              </div>
            </SwiperSlide>
          )
        )}
      </Swiper>

      <style jsx global>{`
        .samba-hero-swiper .swiper-pagination-bullet {
          background: #ffffff;
          opacity: 0.4;
          width: 8px;
          height: 8px;
          transition: all 0.3s;
        }
        .samba-hero-swiper .swiper-pagination-bullet-active {
          background: #c9a227;
          opacity: 1;
          width: 25px;
          border-radius: 4px;
        }
        .samba-hero-swiper .swiper-button-next,
        .samba-hero-swiper .swiper-button-prev {
          color: #c9a227;
          background: rgba(11, 27, 52, 0.6);
          width: 40px;
          height: 40px;
          border-radius: 50%;
          transition: all 0.3s;
        }
        .samba-hero-swiper .swiper-button-next:hover,
        .samba-hero-swiper .swiper-button-prev:hover {
          background: #c9a227;
          color: #0b1b34;
        }
        .samba-hero-swiper .swiper-button-next::after,
        .samba-hero-swiper .swiper-button-prev::after {
          font-size: 16px;
          font-weight: bold;
        }
        @media (max-width: 767px) {
          .samba-hero-swiper .swiper-button-next,
          .samba-hero-swiper .swiper-button-prev {
            display: none;
          }
        }
      `}</style>
    </section>
  );
}