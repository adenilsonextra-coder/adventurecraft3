/**
 * Ícones vetoriais ilustrados (32×32) para todos os 23 recursos, 9 ferramentas,
 * 10 estruturas e 7 pontos de interesse do modo de sobrevivência.
 *
 * Usa sombreamento facetado sem IDs de gradiente para permitir múltiplas
 * instâncias simultâneas na mesma tela sem colisão de SVG, com contorno escuro
 * consistente para leitura nítida tanto nos slots escuros quanto sobre latão.
 */

import type { IdEstrutura, IdFerramenta, IdRecurso, TipoPOI } from '../jogo/tiposJogo';

interface PropsIcone {
  className?: string;
}

const INK = '#0b1218';

function SvgBase({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className={className ?? 'h-6 w-6 shrink-0'}
    >
      {children}
    </svg>
  );
}

/** Ícone exclusivo para cada um dos 23 recursos coletáveis/preparáveis. */
export function IconeRecurso({ id, className }: PropsIcone & { id: IdRecurso }) {
  switch (id) {
    case 'graveto':
      return (
        <SvgBase className={className}>
          {/* Galho bifurcado seco */}
          <path
            d="M5 25.5L14.5 16L13.5 9.5L16.5 9L17.5 14L25.5 6.5L27.5 8.5L18.2 17.6L23 19.2L22 22L15.8 20L7.2 27.6L5 25.5Z"
            fill="#9e744b"
            stroke={INK}
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <path d="M7.2 25.2L15 17.5L25.3 7.8" stroke="#c89e72" strokeWidth="1.2" strokeLinecap="round" />
          <path d="M10.5 23.8L12.5 21.8M18 19.2L21.5 20.3" stroke="#6c4b2c" strokeWidth="1.1" strokeLinecap="round" />
          <circle cx="11.5" cy="21" r="1" fill="#604124" />
        </SvgBase>
      );

    case 'fibra':
      return (
        <SvgBase className={className}>
          {/* Feixe amarrado de fibras e folhas de capim */}
          <path
            d="M9 26C8.5 19 10.5 11.5 14 5.5C14.8 11 14 18 14 26H9Z"
            fill="#7b9d47"
            stroke={INK}
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          <path
            d="M17.5 26C18 18 18.5 11.5 22.5 6.5C23.2 12.5 21.8 19 21 26H17.5Z"
            fill="#8fb454"
            stroke={INK}
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          <path
            d="M12.5 26.5C13 18.5 15 10.5 18 4.5C19 11 18.2 19 18.2 26.5H12.5Z"
            fill="#a7c966"
            stroke={INK}
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          <path d="M15.8 25V10.5" stroke="#c9e28c" strokeWidth="1.1" strokeLinecap="round" />
          {/* Amarração central */}
          <rect
            x="9.5"
            y="17"
            width="12.5"
            height="4"
            rx="1.2"
            fill="#d4ad64"
            stroke={INK}
            strokeWidth="1.4"
          />
          <path d="M10.5 19H21" stroke="#9d7734" strokeWidth="1" />
        </SvgBase>
      );

    case 'pedra_solta':
      return (
        <SvgBase className={className}>
          {/* Pedra principal lascada */}
          <polygon
            points="5,21 7,12 15,7.5 23,11 26.5,19 22,25 10,25.5"
            fill="#8c939c"
            stroke={INK}
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <polygon points="7,12 15,7.5 20,12.5 12,16.5" fill="#b7bec7" />
          <polygon points="15,7.5 23,11 26.5,19 20,12.5" fill="#9ea6b0" />
          <polygon points="12,16.5 20,12.5 26.5,19 22,25 10,25.5" fill="#6d747d" />
          {/* Seixo pequeno */}
          <polygon
            points="21,24.5 23.5,21.5 27.5,22.5 27,26 23,26.8"
            fill="#9fa7b1"
            stroke={INK}
            strokeWidth="1.3"
            strokeLinejoin="round"
          />
        </SvgBase>
      );

    case 'concha':
      return (
        <SvgBase className={className}>
          {/* Concha vieira estriada */}
          <path
            d="M16 7C9.5 7 5 12.2 5.8 18.2C6.4 22 10.5 23.5 12 24.8L11.2 26.8H20.8L20 24.8C21.5 23.5 25.6 22 26.2 18.2C27 12.2 22.5 7 16 7Z"
            fill="#e9dac0"
            stroke={INK}
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <path d="M16 24.2L16 8.2" stroke="#b99e77" strokeWidth="1.2" strokeLinecap="round" />
          <path d="M14.5 24.2L11 9.4M17.5 24.2L21 9.4" stroke="#b99e77" strokeWidth="1.2" strokeLinecap="round" />
          <path d="M13 24L7.4 13.8M19 24L24.6 13.8" stroke="#c7ae89" strokeWidth="1.1" strokeLinecap="round" />
          <path d="M10.5 11.5C12.2 9.8 14.5 9 17 9.2" stroke="#fff7e8" strokeWidth="1.2" strokeLinecap="round" />
        </SvgBase>
      );

    case 'fruta':
      return (
        <SvgBase className={className}>
          {/* Folhas verdes */}
          <path
            d="M16 11C13 6.5 8 7 6.5 10.2C9.5 12.2 13 12.2 16 11Z"
            fill="#56a45c"
            stroke={INK}
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          <path
            d="M16 11C19 6.5 24 7 25.5 10.2C22.5 12.2 19 12.2 16 11Z"
            fill="#6ebf6e"
            stroke={INK}
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          {/* Cacho de 3 bagas vermelhas */}
          <circle cx="11.2" cy="17.5" r="5" fill="#c9434a" stroke={INK} strokeWidth="1.5" />
          <circle cx="20.8" cy="17.5" r="5" fill="#b7353c" stroke={INK} strokeWidth="1.5" />
          <circle cx="16" cy="21.5" r="5.3" fill="#e15359" stroke={INK} strokeWidth="1.5" />
          <circle cx="9.6" cy="15.8" r="1.3" fill="#ff9da1" />
          <circle cx="19.3" cy="15.8" r="1.2" fill="#f7898e" />
          <circle cx="14.2" cy="19.6" r="1.5" fill="#ffb0b4" />
        </SvgBase>
      );

    case 'coco':
      return (
        <SvgBase className={className}>
          {/* Coco inteiro */}
          <circle cx="13" cy="15" r="8.2" fill="#7a4f2d" stroke={INK} strokeWidth="1.5" />
          <path d="M8.5 10.5C10.5 8.5 13.5 8 16 9" stroke="#9e6d44" strokeWidth="1.5" strokeLinecap="round" />
          <circle cx="10.2" cy="13.2" r="1" fill="#3c2311" />
          <circle cx="12.8" cy="11.4" r="1" fill="#3c2311" />
          {/* Metade aberta com polpa branca */}
          <circle cx="20.5" cy="19.5" r="6.8" fill="#8b5c36" stroke={INK} strokeWidth="1.5" />
          <circle cx="20.5" cy="19.5" r="4.9" fill="#f4efe4" stroke="#5b371b" strokeWidth="1" />
          <circle cx="20.5" cy="19.5" r="2.6" fill="#d9e6e8" />
        </SvgBase>
      );

    case 'erva':
      return (
        <SvgBase className={className}>
          {/* Caule */}
          <path d="M16 26.5V9.5" stroke="#2d6e4c" strokeWidth="2.2" strokeLinecap="round" />
          {/* Folhas laterais */}
          <path
            d="M15.5 22C9.5 22 6.5 18 6.5 14C11 13.5 14.5 16.5 15.5 22Z"
            fill="#43a673"
            stroke={INK}
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          <path
            d="M16.5 22C22.5 22 25.5 18 25.5 14C21 13.5 17.5 16.5 16.5 22Z"
            fill="#57c28a"
            stroke={INK}
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          <path
            d="M15.5 15.5C11 14.5 9.5 10.8 10.5 7.5C13.8 8.2 15.5 11.2 15.5 15.5Z"
            fill="#5ec991"
            stroke={INK}
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          <path
            d="M16.5 15.5C21 14.5 22.5 10.8 21.5 7.5C18.2 8.2 16.5 11.2 16.5 15.5Z"
            fill="#74d8a3"
            stroke={INK}
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          {/* Broto superior */}
          <circle cx="16" cy="7" r="2.2" fill="#e9f5c9" stroke={INK} strokeWidth="1.3" />
        </SvgBase>
      );

    case 'madeira':
      return (
        <SvgBase className={className}>
          {/* Tora cilíndrica de madeira */}
          <path
            d="M7 11.5H23V22.5H7C4.8 22.5 4.8 11.5 7 11.5Z"
            fill="#8b5a34"
            stroke={INK}
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <path d="M7.5 13.5H20.5" stroke="#b37b4d" strokeWidth="1.4" strokeLinecap="round" />
          <path d="M8 17.5H19M10 20H18" stroke="#5f3b1e" strokeWidth="1.1" strokeLinecap="round" />
          {/* Corte com anéis */}
          <ellipse cx="23" cy="17" rx="4" ry="5.5" fill="#e2be8d" stroke={INK} strokeWidth="1.5" />
          <ellipse cx="23" cy="17" rx="2.1" ry="3.1" stroke="#a67948" strokeWidth="1.1" />
          <circle cx="23" cy="17" r="0.7" fill="#7a512a" />
          {/* Nódulo superior */}
          <path d="M13 11.5L15 8.5H17.5L16.2 11.5Z" fill="#7b4e2b" stroke={INK} strokeWidth="1.3" strokeLinejoin="round" />
        </SvgBase>
      );

    case 'argila':
      return (
        <SvgBase className={className}>
          {/* Bloco moldável de argila terracota */}
          <path
            d="M6.5 21C5 16.8 7.5 11.5 12 10.2C14.5 7.5 20.5 8 22.8 11.2C26.5 12.2 27.5 17.5 25.2 21.8C23.2 24.8 18.5 25.8 14 25.2C10 25.2 7.5 23.6 6.5 21Z"
            fill="#c27450"
            stroke={INK}
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <path
            d="M9.5 14.2C11.2 11.5 15.2 10.4 18.5 11.2"
            stroke="#e49d7a"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          <path
            d="M9.5 21.5C13 23.8 20.5 23.5 23.5 20"
            stroke="#8b4b2e"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          <circle cx="21" cy="15" r="1.2" fill="#e49d7a" />
        </SvgBase>
      );

    case 'peixe_cru':
      return (
        <SvgBase className={className}>
          {/* Cauda e nadadeira */}
          <polygon
            points="21.5,16 28,10.5 26.8,16 28,21.5"
            fill="#4d8da6"
            stroke={INK}
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          <path d="M13 11.5L17 8.2L19 12Z" fill="#4d8da6" stroke={INK} strokeWidth="1.3" strokeLinejoin="round" />
          {/* Corpo */}
          <path
            d="M4.5 16C7.5 10.8 16.5 9.8 23 16C16.5 22.2 7.5 21.2 4.5 16Z"
            fill="#73b9cf"
            stroke={INK}
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <path d="M6.8 17.5C10.5 20 16.5 19.6 20.8 16.8C16 17.8 10.5 17.8 6.8 17.5Z" fill="#cfe9f0" />
          <path d="M11.5 13C12.8 15 12.8 17 11.5 19" stroke="#366c82" strokeWidth="1.2" strokeLinecap="round" />
          <circle cx="8.5" cy="14.8" r="1.1" fill={INK} />
        </SvgBase>
      );

    case 'silex':
      return (
        <SvgBase className={className}>
          {/* Ponta lascada afiada de sílex escuro */}
          <polygon
            points="16,4.5 24,18.5 20.5,25 16,27 11.5,25 8,18.5"
            fill="#565e6b"
            stroke={INK}
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <polygon points="16,4.5 16,27 11.5,25 8,18.5" fill="#778191" />
          <polygon points="16,4.5 13,18 8,18.5" fill="#a2adbe" />
          <polygon points="16,4.5 19,18.5 24,18.5" fill="#3f4651" />
          <path d="M16 5.5V25.5" stroke="#c3cde0" strokeWidth="1" />
        </SvgBase>
      );

    case 'madeira_nobre':
      return (
        <SvgBase className={className}>
          {/* Duas toras pesadas de mogno empilhadas */}
          <path d="M5 17.5H19V25.5H5C3.5 25.5 3.5 17.5 5 17.5Z" fill="#5e3420" stroke={INK} strokeWidth="1.4" />
          <ellipse cx="19" cy="21.5" rx="3" ry="4" fill="#d9a15b" stroke={INK} strokeWidth="1.4" />
          <path d="M10 17.5H24V25.5H10" fill="#6d3d26" stroke={INK} strokeWidth="1.4" />
          <ellipse cx="24" cy="21.5" rx="3" ry="4" fill="#e5b16d" stroke={INK} strokeWidth="1.4" />
          <ellipse cx="24" cy="21.5" rx="1.4" ry="2" stroke="#8c5528" strokeWidth="1" />
          {/* Tora superior */}
          <path d="M7.5 9.5H21.5V17.5H7.5C6 17.5 6 9.5 7.5 9.5Z" fill="#784228" stroke={INK} strokeWidth="1.4" />
          <path d="M8.2 11.4H19" stroke="#a6623f" strokeWidth="1.2" strokeLinecap="round" />
          <ellipse cx="21.5" cy="13.5" rx="3" ry="4" fill="#e8b878" stroke={INK} strokeWidth="1.4" />
          <ellipse cx="21.5" cy="13.5" rx="1.4" ry="2" stroke="#8c5528" strokeWidth="1" />
        </SvgBase>
      );

    case 'couro':
      return (
        <SvgBase className={className}>
          {/* Rolo de couro curtido */}
          <rect
            x="5.5"
            y="10"
            width="21"
            height="12.5"
            rx="5"
            fill="#a9663a"
            stroke={INK}
            strokeWidth="1.5"
          />
          <path d="M8.5 12.2H22" stroke="#d08b59" strokeWidth="1.5" strokeLinecap="round" />
          <path d="M10 20H21" stroke="#74401f" strokeWidth="1.4" strokeLinecap="round" />
          {/* Espiral lateral */}
          <ellipse cx="22.5" cy="16.2" rx="3.4" ry="5.6" fill="#c78352" stroke={INK} strokeWidth="1.4" />
          <path d="M22.5 13C24 13 24.5 15 24 17C23.5 18.6 22 18.8 21.3 17.6C20.8 16.6 21.4 15.2 22.5 15.3" stroke="#5e3216" strokeWidth="1.1" strokeLinecap="round" />
          {/* Cordão de amarração */}
          <rect x="13" y="9.8" width="2.6" height="12.9" fill="#e8d6b2" stroke={INK} strokeWidth="1.1" />
        </SvgBase>
      );

    case 'carne_crua':
      return (
        <SvgBase className={className}>
          {/* Bife cru com osso branco */}
          <path
            d="M6.5 17C5.8 11.5 11.2 7.2 17.8 7.8C23.5 8.4 26.8 12.8 25.8 18C24.8 22.8 19.8 25.2 14.2 24.5C9.2 24 7 21.2 6.5 17Z"
            fill="#e8d9cf"
            stroke={INK}
            strokeWidth="1.5"
          />
          <path
            d="M8.8 16.8C8.3 12.6 12.5 9.5 17.5 10C21.8 10.4 24.2 13.6 23.4 17.5C22.6 21 18.8 22.6 14.5 22.1C10.8 21.7 9.2 19.8 8.8 16.8Z"
            fill="#cc4b4e"
          />
          <path d="M11 19C14 20.5 18.5 20.2 21.2 18" stroke="#992e31" strokeWidth="1.3" strokeLinecap="round" />
          <path d="M18.2 12.8C19.8 13.8 20.6 15.2 20.4 16.6" stroke="#f0a2a4" strokeWidth="1.2" strokeLinecap="round" />
          {/* Osso */}
          <ellipse cx="14" cy="14.5" rx="2.6" ry="2" fill="#f7f4ef" stroke={INK} strokeWidth="1.2" />
        </SvgBase>
      );

    case 'minerio_cobre':
      return (
        <SvgBase className={className}>
          {/* Rocha com veios metálicos de cobre laranja */}
          <polygon
            points="5,20.5 8.5,10 17,6.5 25,11 27,20 21,25.5 9.5,25.5"
            fill="#61666e"
            stroke={INK}
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <polygon points="8.5,10 17,6.5 19,14 11,17" fill="#7c828c" />
          <polygon points="11,17 19,14 27,20 21,25.5 9.5,25.5" fill="#464b52" />
          {/* Pepitas de cobre */}
          <polygon points="12,11 16,9.5 17.5,13 13.5,14.5" fill="#e28444" stroke={INK} strokeWidth="1" />
          <polygon points="19.5,14.5 23.5,13.5 24.5,17.5 20.5,18.5" fill="#d97332" stroke={INK} strokeWidth="1" />
          <polygon points="10,19.5 14,18 15.8,22 11.5,23" fill="#e5894b" stroke={INK} strokeWidth="1" />
          <path d="M13 11.5L15.2 10.6M20.5 15.2L22.5 14.8" stroke="#ffc38f" strokeWidth="1.1" strokeLinecap="round" />
        </SvgBase>
      );

    case 'minerio_ferro':
      return (
        <SvgBase className={className}>
          {/* Rocha escura com pepitas metálicas de ferro prateado */}
          <polygon
            points="5.5,20.5 8.5,10 16.5,6.5 24.5,10.5 26.8,20 21,25.5 9.5,25.5"
            fill="#474d56"
            stroke={INK}
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <polygon points="8.5,10 16.5,6.5 18.5,14 10.5,16.5" fill="#5e6570" />
          {/* Pepitas de ferro */}
          <polygon points="11.5,11 16,9 17.8,13.2 13,14.5" fill="#b7c2d0" stroke={INK} strokeWidth="1" />
          <polygon points="19,14 23.2,12.8 24.5,17.5 20,18.5" fill="#9eaab8" stroke={INK} strokeWidth="1" />
          <polygon points="10.5,19 15,17.8 16.5,22 12,23.2" fill="#c3cedc" stroke={INK} strokeWidth="1" />
          <polygon points="18.5,20.5 21.8,19.8 22.4,22.8 19.2,23.4" fill="#adb8c7" stroke={INK} strokeWidth="0.9" />
          <path d="M12.5 11.4L15.2 10.3M11.6 19.8L14 19" stroke="#eef4fc" strokeWidth="1.1" strokeLinecap="round" />
        </SvgBase>
      );

    case 'cristal_arcano':
      return (
        <SvgBase className={className}>
          {/* Cristal lateral esquerdo */}
          <polygon
            points="6.5,24 8,13.5 12,11 14,24"
            fill="#925ec9"
            stroke={INK}
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          <polygon points="8,13.5 12,11 11,23.5 7,23.5" fill="#b989eb" />
          {/* Cristal lateral direito */}
          <polygon
            points="18,24 20.5,12.5 24.8,15 25.5,24"
            fill="#844ec0"
            stroke={INK}
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          <polygon points="20.5,12.5 22.2,23.5 18.5,23.5" fill="#ad7be2" />
          {/* Cristal central alto */}
          <polygon
            points="11,26 12.2,9.5 16,4.5 19.8,9.5 21,26"
            fill="#a770e0"
            stroke={INK}
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <polygon points="16,4.5 12.2,9.5 11.4,25.5 16,25.5" fill="#cfa6f7" />
          <polygon points="16,4.5 13.8,9.5 16,14" fill="#f0e1ff" />
        </SvgBase>
      );

    case 'peixe_assado':
      return (
        <SvgBase className={className}>
          {/* Vapor suave */}
          <path d="M11 8C10.4 6.6 11.6 5.6 11 4.4M16 7.4C15.4 6 16.6 5 16 3.8" stroke="#f0d9b5" strokeWidth="1.2" strokeLinecap="round" opacity="0.85" />
          <polygon
            points="21.5,18 28,12.5 26.8,18 28,23.5"
            fill="#b86c2f"
            stroke={INK}
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          <path
            d="M4.5 18C7.5 12.8 16.5 11.8 23 18C16.5 24.2 7.5 23.2 4.5 18Z"
            fill="#e29b4a"
            stroke={INK}
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <path d="M7.5 16.2C11.5 13.8 16.5 13.8 20.5 16.4" stroke="#f8c87e" strokeWidth="1.3" strokeLinecap="round" />
          {/* Marcas de grelha */}
          <path d="M13 14.8L11.5 20.8M16.5 14.5L15 21.2M19.8 15.6L18.5 20.5" stroke="#7d4117" strokeWidth="1.2" strokeLinecap="round" />
          <circle cx="8.5" cy="17" r="1" fill="#4f270c" />
        </SvgBase>
      );

    case 'carne_assada':
      return (
        <SvgBase className={className}>
          {/* Vapor */}
          <path d="M12.5 7.2C11.9 5.8 13.1 4.8 12.5 3.6M18 7.5C17.4 6.1 18.6 5.1 18 3.9" stroke="#f0d9b5" strokeWidth="1.2" strokeLinecap="round" opacity="0.85" />
          <path
            d="M6.5 19C5.8 13.5 11.2 9.5 17.8 10C23.5 10.6 26.8 14.8 25.8 19.8C24.8 24.4 19.8 26.5 14.2 26C9.2 25.5 7 22.8 6.5 19Z"
            fill="#8a4423"
            stroke={INK}
            strokeWidth="1.5"
          />
          <path
            d="M8.5 18.5C8 14.4 12.2 11.4 17.4 11.9C21.8 12.3 24 15.2 23.2 19C22.4 22.2 18.6 23.8 14.4 23.4C10.8 23 9 21.2 8.5 18.5Z"
            fill="#c26a37"
          />
          <path d="M12 14.5L19.5 19.5M10.5 18L17.2 22" stroke="#632d14" strokeWidth="1.3" strokeLinecap="round" />
          <ellipse cx="13.8" cy="16.4" rx="2.3" ry="1.7" fill="#efe2c8" stroke={INK} strokeWidth="1.1" />
        </SvgBase>
      );

    case 'mix_frutas':
      return (
        <SvgBase className={className}>
          {/* Folha verde lateral */}
          <path d="M22.5 11.5C25.4 9.6 27.6 11 26.8 13.8C25.4 14.6 23.4 13.8 22.5 11.5Z" fill="#5fb362" stroke={INK} strokeWidth="1.2" strokeLinejoin="round" />
          {/* Bagas e pedaços de coco na tigela */}
          <circle cx="11.8" cy="13.8" r="3" fill="#e63956" stroke={INK} strokeWidth="1.3" />
          <circle cx="16.5" cy="12.2" r="3.1" fill="#ff5c77" stroke={INK} strokeWidth="1.3" />
          <circle cx="20.4" cy="14.2" r="2.7" fill="#6f53b8" stroke={INK} strokeWidth="1.3" />
          <path d="M12.5 15.2C14.2 13.4 18 13.4 19.6 15.2Z" fill="#f7f2e7" stroke={INK} strokeWidth="1.1" strokeLinejoin="round" />
          <circle cx="10.9" cy="12.8" r="0.8" fill="#ffb3c1" />
          <circle cx="15.6" cy="11.2" r="0.85" fill="#ffd1da" />
          <circle cx="19.6" cy="13.3" r="0.7" fill="#c3b4f0" />
          {/* Tigela de casca de coco */}
          <path d="M5.2 16C5.6 22.4 10 26.2 16 26.2C22 26.2 26.4 22.4 26.8 16H5.2Z" fill="#7c4e2a" stroke={INK} strokeWidth="1.5" strokeLinejoin="round" />
          <path d="M6.8 16C7.2 17.6 11 18.2 16 18.2C21 18.2 24.8 17.6 25.2 16" stroke="#f0e7d5" strokeWidth="1.6" strokeLinecap="round" />
          <path d="M9.5 22.2C12 24 16 24.6 19.8 23.6" stroke="#563419" strokeWidth="1.2" strokeLinecap="round" />
        </SvgBase>
      );

    case 'compota_frutas':
      return (
        <SvgBase className={className}>
          {/* Vapor leve */}
          <path d="M13 7C12.5 5.6 13.6 4.7 13 3.5M19 7C18.5 5.6 19.6 4.7 19 3.5" stroke="#f5c6ce" strokeWidth="1.2" strokeLinecap="round" opacity="0.85" />
          {/* Pote de barro/vidro */}
          <rect x="8.5" y="12.2" width="15" height="14.2" rx="4.2" fill="#d48962" stroke={INK} strokeWidth="1.5" />
          {/* Compota rubi no interior */}
          <rect x="10.4" y="15.2" width="11.2" height="9.2" rx="2.8" fill="#c92a49" stroke={INK} strokeWidth="1.1" />
          <circle cx="14.2" cy="19.8" r="1.4" fill="#ff6b86" />
          <circle cx="18" cy="21" r="1.2" fill="#8f1830" />
          {/* Tampa de pano / boca */}
          <path d="M7.5 11.4C7.5 9.6 11.2 8.6 16 8.6C20.8 8.6 24.5 9.6 24.5 11.4L23.4 13.8H8.6L7.5 11.4Z" fill="#e6cfa4" stroke={INK} strokeWidth="1.4" strokeLinejoin="round" />
          <path d="M8.8 13.6H23.2" stroke="#9e2a3f" strokeWidth="1.6" strokeLinecap="round" />
        </SvgBase>
      );

    case 'cha_silvestre':
      return (
        <SvgBase className={className}>
          {/* Vapor aromático */}
          <path d="M11.6 10C10.9 8.4 12.3 7.2 11.6 5.6M15.8 9.2C15.1 7.6 16.5 6.4 15.8 4.8" stroke="#f5e6d3" strokeWidth="1.3" strokeLinecap="round" opacity="0.9" />
          {/* Alça */}
          <path d="M21.8 16.2H24.2C25.8 16.2 26.8 17.3 26.8 18.9C26.8 20.5 25.8 21.6 24.2 21.6H21.4" stroke={INK} strokeWidth="3.2" strokeLinecap="round" />
          <path d="M21.8 16.2H24.2C25.5 16.2 26.3 17.1 26.3 18.9C26.3 20.6 25.5 21.6 24.2 21.6H21.4" stroke="#b97b4c" strokeWidth="1.5" strokeLinecap="round" />
          {/* Caneca de argila */}
          <path d="M6.4 13.8H22L20.8 24C20.6 25.4 18.6 26.4 14.2 26.4C9.8 26.4 7.8 25.4 7.6 24L6.4 13.8Z" fill="#b97b4c" stroke={INK} strokeWidth="1.5" strokeLinejoin="round" />
          {/* Superfície do chá avermelhado */}
          <ellipse cx="14.2" cy="14" rx="7.6" ry="2.2" fill="#d9445f" stroke={INK} strokeWidth="1.3" />
          {/* Folha medicinal e frutinha */}
          <path d="M10.4 13.8C11.6 12.2 13.8 12.4 14.4 13.9C13 14.6 11.4 14.6 10.4 13.8Z" fill="#5cc276" stroke={INK} strokeWidth="0.9" />
          <circle cx="17.2" cy="14" r="1.4" fill="#ff758f" stroke={INK} strokeWidth="0.8" />
        </SvgBase>
      );

    case 'racao_seca':
      return (
        <SvgBase className={className}>
          {/* Pacote de lona amarrado com barbante */}
          <rect
            x="5.5"
            y="8.5"
            width="21"
            height="15.5"
            rx="2.6"
            fill="#cfb078"
            stroke={INK}
            strokeWidth="1.5"
          />
          <path d="M7 10.5H25" stroke="#ebd4a6" strokeWidth="1.4" strokeLinecap="round" />
          <path d="M7 21.5H25" stroke="#9e7f4b" strokeWidth="1.5" strokeLinecap="round" />
          {/* Barbante cruzado */}
          <path d="M16 8.5V24M5.5 16.2H26.5" stroke="#6e4b26" strokeWidth="2" />
          {/* Selo dourado/cera */}
          <circle cx="16" cy="16.2" r="2.8" fill="#c94b3e" stroke={INK} strokeWidth="1.2" />
          <circle cx="15.3" cy="15.5" r="0.8" fill="#f0958b" />
        </SvgBase>
      );

    case 'bandagem':
      return (
        <SvgBase className={className}>
          {/* Faixa estendida */}
          <path
            d="M17 19.5H26.5V24.5H14.5L17 19.5Z"
            fill="#d4dde4"
            stroke={INK}
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          {/* Rolo de atadura */}
          <circle cx="14.2" cy="16" r="8.2" fill="#eef3f7" stroke={INK} strokeWidth="1.5" />
          <circle cx="14.2" cy="16" r="5" fill="#d9e2ea" stroke="#9aaab8" strokeWidth="1.1" />
          {/* Cruz verde herbal */}
          <path d="M14.2 13V19M11.2 16H17.2" stroke="#45a876" strokeWidth="2" strokeLinecap="round" />
        </SvgBase>
      );

    case 'kit_medico':
      return (
        <SvgBase className={className}>
          {/* Alça */}
          <path d="M12 10V7.2C12 6.4 12.6 5.8 13.4 5.8H18.6C19.4 5.8 20 6.4 20 7.2V10" stroke={INK} strokeWidth="2.8" />
          <path d="M12 10V7.2C12 6.4 12.6 5.8 13.4 5.8H18.6C19.4 5.8 20 6.4 20 7.2V10" stroke="#c7d0d9" strokeWidth="1.2" />
          {/* Caixa estanque vermelha */}
          <rect
            x="4.5"
            y="10"
            width="23"
            height="16.5"
            rx="2.6"
            fill="#d44b4b"
            stroke={INK}
            strokeWidth="1.5"
          />
          <rect x="6" y="11.5" width="20" height="2" fill="#ef7c7c" />
          {/* Fechos */}
          <rect x="8" y="9.2" width="2.4" height="3" rx="0.5" fill="#e6b85c" stroke={INK} strokeWidth="0.9" />
          <rect x="21.6" y="9.2" width="2.4" height="3" rx="0.5" fill="#e6b85c" stroke={INK} strokeWidth="0.9" />
          {/* Cruz branca */}
          <path d="M16 14V22.5M11.8 18.2H20.2" stroke="#ffffff" strokeWidth="3.2" strokeLinecap="round" />
        </SvgBase>
      );

    case 'reliquia':
      return (
        <SvgBase className={className}>
          {/* Argola superior */}
          <circle cx="16" cy="5.8" r="2" stroke="#e7b963" strokeWidth="1.8" />
          {/* Bússola / astrolábio de latão */}
          <circle cx="16" cy="17.2" r="9.6" fill="#d9a441" stroke={INK} strokeWidth="1.5" />
          <circle cx="16" cy="17.2" r="7" fill="#172430" stroke="#f5d58c" strokeWidth="1.1" />
          {/* Pontos cardeais */}
          <path d="M16 11V12.5M16 21.9V23.4M9.8 17.2H11.3M20.7 17.2H22.2" stroke="#e7b963" strokeWidth="1.2" strokeLinecap="round" />
          {/* Agulha */}
          <polygon points="16,12.2 18,17.2 16,16.4 14,17.2" fill="#e65c53" />
          <polygon points="16,22.2 18,17.2 16,18 14,17.2" fill="#dce5ed" />
          <circle cx="16" cy="17.2" r="1.2" fill="#f7da94" />
        </SvgBase>
      );

    case 'barraca_portatil':
      return (
        <SvgBase className={className}>
          {/* Pontas das estacas de madeira saindo do rolo */}
          <path d="M4.5 22L8.2 18.8M23.8 13.2L27.5 10" stroke="#7d512d" strokeWidth="2.6" strokeLinecap="round" />
          {/* Rolo dobrado da lona da barraca */}
          <g transform="rotate(-32 16 16)">
            <rect
              x="6"
              y="11.2"
              width="20"
              height="9.6"
              rx="4.5"
              fill="#d8c398"
              stroke={INK}
              strokeWidth="1.5"
            />
            <path d="M8.5 13.5H23.5" stroke="#efe2c2" strokeWidth="1.3" strokeLinecap="round" />
            <path d="M8.5 18.4H23.5" stroke="#ad9467" strokeWidth="1.3" strokeLinecap="round" />
            {/* Cintas de couro amarrando */}
            <rect x="10.2" y="10.9" width="2.4" height="10.2" rx="0.8" fill="#7c4b27" stroke={INK} strokeWidth="1" />
            <rect x="19.4" y="10.9" width="2.4" height="10.2" rx="0.8" fill="#7c4b27" stroke={INK} strokeWidth="1" />
            <circle cx="11.4" cy="16" r="0.8" fill="#e7b963" />
            <circle cx="20.6" cy="16" r="0.8" fill="#e7b963" />
          </g>
        </SvgBase>
      );
  }
}

function corMaterialFerramenta(id: IdFerramenta): { base: string; claro: string; escuro: string; cabo: string } {
  switch (id) {
    case 'machado_pedra':
    case 'picareta_pedra':
    case 'lanca_pedra':
      return { base: '#969ea8', claro: '#c5ccd4', escuro: '#616870', cabo: '#9b7048' };
    case 'machado_silex':
    case 'picareta_silex':
    case 'lanca_silex':
      return { base: '#5d6675', claro: '#98a4b8', escuro: '#383e47', cabo: '#7d5030' };
    case 'lanca_madeira':
      return { base: '#cfa06b', claro: '#edd0a4', escuro: '#8f6338', cabo: '#a87849' };
    case 'picareta_cobre':
      return { base: '#df8040', claro: '#ffc089', escuro: '#96491c', cabo: '#633822' };
    case 'picareta_ferro':
    case 'facao':
      return { base: '#c2cddb', claro: '#f2f7fc', escuro: '#737f8f', cabo: '#5a311d' };
    default:
      return { base: '#e5d4b7', claro: '#fff5e3', escuro: '#a68d67', cabo: '#a3774c' };
  }
}

/** Ícone exclusivo para cada uma das ferramentas da árvore de escalonação, pesca e caça. */
export function IconeFerramenta({ id, className }: PropsIcone & { id: IdFerramenta }) {
  const mat = corMaterialFerramenta(id);

  if (id === 'facao') {
    return (
      <SvgBase className={className}>
        {/* Cabo de madeira e couro com guarda */}
        <path
          d="M5.6 24.4L10.8 19.2L13.3 21.7L8.1 26.9C7.4 27.6 6.3 27.6 5.6 26.9C4.9 26.2 4.9 25.1 5.6 24.4Z"
          fill={mat.cabo}
          stroke={INK}
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        <circle cx="8" cy="24.5" r="0.85" fill="#e6b85c" />
        <circle cx="10.2" cy="22.3" r="0.85" fill="#e6b85c" />
        <path d="M9.6 18L14.5 22.9" stroke="#d9a441" strokeWidth="2.1" strokeLinecap="round" />
        <path d="M9.6 18L14.5 22.9" stroke={INK} strokeWidth="0.9" strokeLinecap="round" opacity="0.55" />
        {/* Lâmina larga e levemente curva de aço forjado */}
        <path
          d="M11.6 18.4L21.8 8.2C23.5 6.5 25.9 5.9 27.4 6.7C27.2 9.4 25.7 12.6 23.2 15.1L14.2 21L11.6 18.4Z"
          fill={mat.base}
          stroke={INK}
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        {/* Dorso escuro e fio brilhante */}
        <path d="M12.6 17.7L22.2 8.2C23.4 7 24.9 6.5 26 6.7" stroke={mat.escuro} strokeWidth="1.2" strokeLinecap="round" />
        <path d="M15.1 19.6L22.4 14.3C24.4 12.4 25.8 10 26.4 7.9" stroke={mat.claro} strokeWidth="1.6" strokeLinecap="round" />
      </SvgBase>
    );
  }

  if (id === 'machado_pedra' || id === 'machado_silex') {
    return (
      <SvgBase className={className}>
        {/* Cabo diagonal */}
        <path
          d="M6.5 26L21.5 9.5L24 11.8L9 28.2L6.5 26Z"
          fill={mat.cabo}
          stroke={INK}
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        <path d="M8.5 25.5L21.5 11.2" stroke="#c89b6e" strokeWidth="1.1" strokeLinecap="round" opacity="0.65" />
        {/* Lâmina do machado */}
        <path
          d="M17.5 8.5L25.5 11.5C27.2 15.5 25.2 20.2 21 21.8L15.8 14.2L17.5 8.5Z"
          fill={mat.base}
          stroke={INK}
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        <path d="M23.8 12.2C25 15.2 23.6 18.8 20.8 20.1" stroke={mat.claro} strokeWidth="1.6" strokeLinecap="round" />
        {/* Amarração */}
        <path d="M16 12L21 15M18 10L20.5 16.5" stroke="#d9b46c" strokeWidth="1.3" strokeLinecap="round" />
      </SvgBase>
    );
  }

  if (
    id === 'picareta_pedra' ||
    id === 'picareta_silex' ||
    id === 'picareta_cobre' ||
    id === 'picareta_ferro'
  ) {
    return (
      <SvgBase className={className}>
        {/* Cabo */}
        <path
          d="M6 25.5L20.5 10.5L22.8 12.8L8.3 27.8L6 25.5Z"
          fill={mat.cabo}
          stroke={INK}
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        {/* Cabeça curva de picareta */}
        <path
          d="M11 6.5C17.5 6 24.2 10.5 27 17.5L24.5 20C22.2 14.8 17.5 11.2 11.5 10.5L11 6.5Z"
          fill={mat.base}
          stroke={INK}
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        <path d="M13 8.2C18.2 8.2 23 11.8 25.2 17" stroke={mat.claro} strokeWidth="1.3" strokeLinecap="round" />
        {/* Amarração central */}
        <rect
          x="18.2"
          y="9.2"
          width="4.2"
          height="4.2"
          transform="rotate(45 20.3 11.3)"
          fill="#d9b46c"
          stroke={INK}
          strokeWidth="1.1"
        />
      </SvgBase>
    );
  }

  if (id === 'canico_corda') {
    return (
      <SvgBase className={className}>
        {/* Caniço rústico reto/levemente envergado com nós */}
        <path d="M5.5 26.5C10.5 20 16 12.5 22.8 7" stroke={INK} strokeWidth="4.4" strokeLinecap="round" />
        <path d="M5.5 26.5C10.5 20 16 12.5 22.8 7" stroke="#c9ad6e" strokeWidth="2.3" strokeLinecap="round" />
        <path d="M11 19.6L12.8 21M16.4 13.4L18.1 14.9" stroke="#7c5f2c" strokeWidth="1.3" strokeLinecap="round" />
        {/* Corda simples de fibra trançada pendendo */}
        <path
          d="M22.8 7C25.2 11.2 22.4 15 24.4 19.2C25.4 21.4 23.6 23.6 22 24.6"
          stroke="#d9c084"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
        <circle cx="22.8" cy="7.2" r="1.5" fill="#9d7b3f" stroke={INK} strokeWidth="0.9" />
      </SvgBase>
    );
  }

  if (id === 'vara_pesca') {
    return (
      <SvgBase className={className}>
        {/* Haste curvada */}
        <path
          d="M6 26.5C9.5 18 15 10 23.5 6.5"
          stroke={INK}
          strokeWidth="4.2"
          strokeLinecap="round"
        />
        <path
          d="M6 26.5C9.5 18 15 10 23.5 6.5"
          stroke="#b88a55"
          strokeWidth="2.1"
          strokeLinecap="round"
        />
        {/* Linha */}
        <path d="M23.5 6.5C25.5 11.5 24 16.5 24 21" stroke="#d5e5ec" strokeWidth="1.2" strokeLinecap="round" />
        {/* Boia */}
        <circle cx="24" cy="18.2" r="2.2" fill="#e05246" stroke={INK} strokeWidth="1.1" />
        <path d="M22.2 18.8C23 20 25 20 25.8 18.8Z" fill="#f7f4ee" />
        {/* Concha isca */}
        <circle cx="24" cy="22.6" r="1.7" fill="#efe0c2" stroke={INK} strokeWidth="1" />
      </SvgBase>
    );
  }

  if (id === 'vara_anzol') {
    return (
      <SvgBase className={className}>
        {/* Haste firme de madeira escura */}
        <path d="M5.5 26.5C8.5 17 14 9.5 23.8 5.8" stroke={INK} strokeWidth="4.5" strokeLinecap="round" />
        <path d="M5.5 26.5C8.5 17 14 9.5 23.8 5.8" stroke="#7d4f2c" strokeWidth="2.4" strokeLinecap="round" />
        {/* Empunhadura e carretel simples de latão */}
        <path d="M5.5 26.5L8.2 20.5" stroke="#d9a441" strokeWidth="2.8" strokeLinecap="round" />
        <circle cx="9.8" cy="22.2" r="2.4" fill="#c9d4e0" stroke={INK} strokeWidth="1.2" />
        <circle cx="9.8" cy="22.2" r="0.9" fill="#e7b963" />
        {/* Linha tensa */}
        <path d="M23.8 5.8C25.4 10.5 24.4 15 24.4 19.6" stroke="#9be6f5" strokeWidth="1.3" strokeLinecap="round" />
        {/* Anzol metálico grande com farpa */}
        <path
          d="M24.4 19.2V23.4C24.4 26 20 26.2 19.4 23.6L21.3 22.3"
          stroke={INK}
          strokeWidth="3.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M24.4 19.2V23.4C24.4 26 20 26.2 19.4 23.6L21.3 22.3"
          stroke="#e8f3fa"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </SvgBase>
    );
  }

  if (id === 'arco_simples') {
    return (
      <SvgBase className={className}>
        {/* Corda */}
        <path d="M9 7L24.5 22.5" stroke="#e4d6b5" strokeWidth="1.3" strokeLinecap="round" />
        {/* Arco curvo de madeira simples */}
        <path
          d="M8.8 6.8C17.2 4.8 26.6 14.2 24.6 22.6"
          stroke={INK}
          strokeWidth="4.4"
          strokeLinecap="round"
        />
        <path
          d="M8.8 6.8C17.2 4.8 26.6 14.2 24.6 22.6"
          stroke="#b37f4a"
          strokeWidth="2.3"
          strokeLinecap="round"
        />
        {/* Flecha diagonal simples */}
        <path d="M7.5 24.5L24.2 7.8" stroke={INK} strokeWidth="2.8" strokeLinecap="round" />
        <path d="M7.5 24.5L24.2 7.8" stroke="#d8b07b" strokeWidth="1.3" strokeLinecap="round" />
        <polygon points="26.5,5.5 24.5,10.2 21.8,7.5" fill="#d9c6a3" stroke={INK} strokeWidth="1" strokeLinejoin="round" />
        {/* Penas simples */}
        <path d="M6.8 22.4L10 25.6M8.8 20.4L12 23.6" stroke="#f0e7d5" strokeWidth="1.3" strokeLinecap="round" />
      </SvgBase>
    );
  }

  if (id === 'arco_melhorado') {
    return (
      <SvgBase className={className}>
        {/* Corda tensionada */}
        <path d="M8.2 7.4L24.6 23.8" stroke="#f0e4c6" strokeWidth="1.3" strokeLinecap="round" />
        {/* Arco recurvo de madeira nobre */}
        <path
          d="M7.8 7.2C11.5 5 14.5 7 18.8 11.2C23 15.4 26.8 19.6 24.8 24"
          stroke={INK}
          strokeWidth="4.8"
          strokeLinecap="round"
        />
        <path
          d="M7.8 7.2C11.5 5 14.5 7 18.8 11.2C23 15.4 26.8 19.6 24.8 24"
          stroke="#6d3a20"
          strokeWidth="2.6"
          strokeLinecap="round"
        />
        {/* Pontas reforçadas e empunhadura de couro/latão */}
        <path d="M7.8 7.2L10.6 6.4M24.8 24L25.4 21.2" stroke="#e7b963" strokeWidth="2.1" strokeLinecap="round" />
        <path d="M17.2 9.6L20.4 12.8" stroke="#c88a4b" strokeWidth="2.8" strokeLinecap="round" />
        {/* Flecha com ponta de sílex */}
        <path d="M6.5 25.5L24.8 7.2" stroke={INK} strokeWidth="3" strokeLinecap="round" />
        <path d="M6.5 25.5L24.8 7.2" stroke="#c4945e" strokeWidth="1.4" strokeLinecap="round" />
        <polygon points="27.4,4.6 24.8,10.6 21.4,7.2" fill="#8fa0b5" stroke={INK} strokeWidth="1.1" strokeLinejoin="round" />
        <polygon points="27.4,4.6 23.1,8.9 21.4,7.2" fill="#dce7f5" />
        {/* Penas vermelhas */}
        <polygon points="6,26 5.5,22 9.2,22.8" fill="#d95344" stroke={INK} strokeWidth="0.9" strokeLinejoin="round" />
        <polygon points="6,26 10,26.5 9.2,22.8" fill="#e89a43" stroke={INK} strokeWidth="0.9" strokeLinejoin="round" />
      </SvgBase>
    );
  }

  if (id === 'pa_madeira') {
    return (
      <SvgBase className={className}>
        {/* Cabo */}
        <path
          d="M6.5 25.5L18.5 13.5L20.8 15.8L8.8 27.8L6.5 25.5Z"
          fill="#9d7047"
          stroke={INK}
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        {/* Pá de concha */}
        <path
          d="M17.5 12L23.5 6.2C26 5.5 27.5 7 26.8 9.5L21 15.5L17.5 12Z"
          fill="#e6d6ba"
          stroke={INK}
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        <path d="M20.2 12.2L24.8 7.8" stroke="#b99e77" strokeWidth="1.2" strokeLinecap="round" />
        <path d="M16.5 13L19.8 16.3" stroke="#d4ad64" strokeWidth="2" strokeLinecap="round" />
      </SvgBase>
    );
  }

  if (id === 'lanca_madeira') {
    return (
      <SvgBase className={className}>
        {/* Haste contínua com ponta de madeira entalhada */}
        <path
          d="M5.5 26.5L21.5 10.5L26.8 5.2L23.2 12.2L7.4 28.2L5.5 26.5Z"
          fill={mat.cabo}
          stroke={INK}
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        <polygon points="26.8,5.2 21.6,10.4 23.2,12.2" fill={mat.claro} />
        <path d="M12.5 19.6L14.6 21.7" stroke="#d9b46c" strokeWidth="2" strokeLinecap="round" />
      </SvgBase>
    );
  }

  // lanca_pedra e lanca_silex
  return (
    <SvgBase className={className}>
      {/* Haste longa */}
      <path
        d="M5.5 26.5L20.5 11.5L22.4 13.4L7.4 28.4L5.5 26.5Z"
        fill={mat.cabo}
        stroke={INK}
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      {/* Ponta */}
      <polygon
        points={id === 'lanca_pedra' ? '26.6,5.4 23.8,14.8 18.2,10.8 21.4,7.4' : '27.2,4.8 23.2,14.8 18.8,10.4'}
        fill={mat.base}
        stroke={INK}
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <polygon points="27,5 21,12.6 18.8,10.4" fill={mat.claro} />
      {/* Amarração */}
      <path d="M18.2 11.2L21.8 14.8" stroke="#d9b46c" strokeWidth="2.1" strokeLinecap="round" />
      {id === 'lanca_pedra' && (
        <path d="M19.8 10L22.4 12.6" stroke="#8f6b32" strokeWidth="1.1" strokeLinecap="round" />
      )}
    </SvgBase>
  );
}

/** Ícone exclusivo para cada uma das 10 estruturas construíveis. */
export function IconeEstrutura({ id, className }: PropsIcone & { id: IdEstrutura }) {
  switch (id) {
    case 'fogueira':
      return (
        <SvgBase className={className}>
          {/* Chama */}
          <path
            d="M16 5.5C19.5 10 22.5 13 22 17.5C21.6 20.8 19.2 22.5 16 22.5C12.8 22.5 10.4 20.8 10 17.5C9.5 13.5 12 10.5 16 5.5Z"
            fill="#ef7b2d"
            stroke={INK}
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <path
            d="M16 11C18 13.8 19.2 15.8 18.8 18.2C18.5 20 17.4 21 16 21C14.6 21 13.5 20 13.2 18.2C12.8 15.8 14 13.8 16 11Z"
            fill="#ffd25a"
          />
          {/* Lenha cruzada */}
          <path d="M6.5 25L25.5 20.5" stroke="#6f4322" strokeWidth="3.2" strokeLinecap="round" />
          <path d="M6.5 20.5L25.5 25" stroke="#8f5930" strokeWidth="3.2" strokeLinecap="round" />
          <circle cx="8" cy="25.5" r="2" fill="#8b929c" stroke={INK} strokeWidth="1.1" />
          <circle cx="24" cy="25.5" r="2" fill="#8b929c" stroke={INK} strokeWidth="1.1" />
          <circle cx="16" cy="26" r="2" fill="#9ea6b0" stroke={INK} strokeWidth="1.1" />
        </SvgBase>
      );

    case 'cama':
      return (
        <SvgBase className={className}>
          {/* Pernas e moldura de madeira */}
          <rect x="4.5" y="13.5" width="2.8" height="12.5" rx="0.9" fill="#7c502d" stroke={INK} strokeWidth="1.3" />
          <rect x="24.7" y="16" width="2.8" height="10" rx="0.9" fill="#7c502d" stroke={INK} strokeWidth="1.3" />
          <rect x="6.5" y="20" width="19" height="3.6" fill="#8f5d35" stroke={INK} strokeWidth="1.3" />
          {/* Colchão espesso de palha dourada */}
          <rect x="6.8" y="15.5" width="18.6" height="5.2" rx="1.6" fill="#dfc06b" stroke={INK} strokeWidth="1.4" />
          <path d="M8.5 18.2H23.5M10.5 19.6H21" stroke="#b6913f" strokeWidth="1.1" strokeLinecap="round" />
          {/* Travesseiro de palha trançada */}
          <rect x="7.4" y="12.6" width="5.6" height="3.6" rx="1.4" fill="#ecd38a" stroke={INK} strokeWidth="1.2" />
          {/* Grande folha de bananeira cobrindo a cama de palha */}
          <path
            d="M11.6 15.2C15.5 13.4 22.8 13.8 26.8 16.4C24.8 19.2 18.2 19.8 11.4 18.4C10.8 17.2 10.8 16 11.6 15.2Z"
            fill="#489e43"
            stroke={INK}
            strokeWidth="1.3"
            strokeLinejoin="round"
          />
          <path d="M12.2 16.6L25.4 16.5" stroke="#8ad96f" strokeWidth="1.3" strokeLinecap="round" />
          <path d="M15.4 14.8L17.2 16.5M19 14.6L20.8 16.5M15.2 18.1L17 16.6M19.2 18.2L20.8 16.6" stroke="#75c75c" strokeWidth="1" strokeLinecap="round" />
        </SvgBase>
      );

    case 'barraca':
      return (
        <SvgBase className={className}>
          {/* Lona em A */}
          <polygon
            points="16,6 4.5,25 27.5,25"
            fill="#d4be92"
            stroke={INK}
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <polygon points="16,6 16,25 4.5,25" fill="#e6d3ad" />
          <polygon points="16,6 27.5,25 16,25" fill="#b79f72" />
          {/* Entrada escura */}
          <polygon points="16,13.5 11.2,25 20.8,25" fill="#23303d" stroke={INK} strokeWidth="1.3" strokeLinejoin="round" />
          {/* Mastro superior */}
          <path d="M16 4V8" stroke="#6c4524" strokeWidth="2" strokeLinecap="round" />
        </SvgBase>
      );

    case 'escada':
      return (
        <SvgBase className={className}>
          {/* Trilhos */}
          <path d="M9.5 27L13 5" stroke={INK} strokeWidth="4.4" strokeLinecap="round" />
          <path d="M19 27L22.5 5" stroke={INK} strokeWidth="4.4" strokeLinecap="round" />
          <path d="M9.5 27L13 5" stroke="#9d6d40" strokeWidth="2.4" strokeLinecap="round" />
          <path d="M19 27L22.5 5" stroke="#9d6d40" strokeWidth="2.4" strokeLinecap="round" />
          {/* Degraus */}
          <path d="M12.2 9.5H21.8M11.5 14.2H21.1M10.8 18.9H20.4M10.1 23.6H19.7" stroke="#d5a672" strokeWidth="2.2" strokeLinecap="round" />
        </SvgBase>
      );

    case 'ponte':
      return (
        <SvgBase className={className}>
          {/* Água abaixo */}
          <path d="M4.5 23.5C8 21.8 11.5 25 16 23.2C20.5 21.5 24 24.8 27.5 23" stroke="#53a4be" strokeWidth="2" strokeLinecap="round" />
          <path d="M7 26.8C11 25.5 15 28 19 26.6C22 25.6 24.5 26.8 26 26.8" stroke="#3c7e96" strokeWidth="1.5" strokeLinecap="round" />
          {/* Estacas */}
          <rect x="6.5" y="15.5" width="3" height="8" fill="#6b4222" stroke={INK} strokeWidth="1.2" />
          <rect x="22.5" y="15.5" width="3" height="8" fill="#6b4222" stroke={INK} strokeWidth="1.2" />
          {/* Tábuas da passarela */}
          <rect x="4" y="12.5" width="24" height="4.8" rx="1" fill="#c28f59" stroke={INK} strokeWidth="1.4" />
          <path d="M9.5 12.8V17M14.5 12.8V17M19.5 12.8V17M24 12.8V17" stroke="#6f4624" strokeWidth="1.1" />
          {/* Corrimão leve */}
          <path d="M6.5 9.5H25.5M8 9.5V12.5M16 9.5V12.5M24 9.5V12.5" stroke="#8f5d34" strokeWidth="1.6" strokeLinecap="round" />
        </SvgBase>
      );

    case 'gaiola_pesca':
      return (
        <SvgBase className={className}>
          {/* Gaiola cilíndrica de vime */}
          <rect x="5" y="12.5" width="19" height="12" rx="4.5" fill="#b48a58" stroke={INK} strokeWidth="1.5" />
          <path d="M10 12.8V24.2M14.5 12.8V24.2M19 12.8V24.2" stroke="#5e3d1d" strokeWidth="1.4" />
          <path d="M6.2 16.5H22.8M6.2 20.5H22.8" stroke="#7a532a" strokeWidth="1.1" />
          {/* Boia flutuante */}
          <path d="M22.5 14L25 9.5" stroke="#e4d6b7" strokeWidth="1.2" />
          <circle cx="25.2" cy="8.2" r="3" fill="#e25447" stroke={INK} strokeWidth="1.3" />
          <path d="M22.8 9C23.8 10.6 26.6 10.6 27.6 9Z" fill="#f7f4ee" />
        </SvgBase>
      );

    case 'armadilha':
      return (
        <SvgBase className={className}>
          {/* Caixa inclinada apoiada por graveto */}
          <g transform="rotate(-14 14 17)">
            <rect x="6" y="11" width="15" height="10" rx="1.2" fill="#9c6c40" stroke={INK} strokeWidth="1.5" />
            <path d="M10.5 11.2V20.8M16.5 11.2V20.8M6.2 16H20.8" stroke="#5f3b1e" strokeWidth="1.2" />
          </g>
          {/* Gatilho */}
          <path d="M22 14.5L23.5 25" stroke="#d8ad75" strokeWidth="2" strokeLinecap="round" />
          {/* Solo e isca */}
          <path d="M4.5 25.5H27.5" stroke="#5b6f47" strokeWidth="2" strokeLinecap="round" />
          <circle cx="17.5" cy="23.5" r="1.6" fill="#d9534f" stroke={INK} strokeWidth="0.9" />
        </SvgBase>
      );

    case 'bau_storage':
      return (
        <SvgBase className={className}>
          {/* Baú de madeira com faixas de ferro e fecho dourado */}
          <rect x="5" y="10" width="22" height="15.5" rx="2.4" fill="#9a6434" stroke={INK} strokeWidth="1.5" />
          <rect x="5" y="10" width="22" height="6.2" rx="2.2" fill="#b77b43" stroke={INK} strokeWidth="1.5" />
          {/* Faixas */}
          <rect x="8.5" y="10.2" width="2.4" height="15" fill="#4f5966" stroke={INK} strokeWidth="0.9" />
          <rect x="21.1" y="10.2" width="2.4" height="15" fill="#4f5966" stroke={INK} strokeWidth="0.9" />
          {/* Fecho latão */}
          <rect x="13.8" y="14" width="4.4" height="4.8" rx="0.8" fill="#e7b963" stroke={INK} strokeWidth="1.2" />
          <circle cx="16" cy="16.4" r="0.8" fill={INK} />
        </SvgBase>
      );

    case 'fornalha':
      return (
        <SvgBase className={className}>
          {/* Chaminé */}
          <rect x="12.5" y="5" width="7" height="4.5" rx="1" fill="#a85c3d" stroke={INK} strokeWidth="1.4" />
          {/* Domo de argila */}
          <path
            d="M6.5 25.5V16C6.5 11.2 10.6 8.2 16 8.2C21.4 8.2 25.5 11.2 25.5 16V25.5H6.5Z"
            fill="#c5704a"
            stroke={INK}
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <path d="M9.5 13C11 10.6 13.8 9.8 16.5 10" stroke="#e49a76" strokeWidth="1.4" strokeLinecap="round" />
          {/* Boca com fogo */}
          <path d="M11.5 25.5V19.5C11.5 17 13.5 15.2 16 15.2C18.5 15.2 20.5 17 20.5 19.5V25.5H11.5Z" fill="#2a1610" stroke={INK} strokeWidth="1.3" />
          <path d="M16 17.8C17.8 19.8 18.2 22.8 16 24.5C13.8 22.8 14.2 19.8 16 17.8Z" fill="#ff9e36" />
          <path d="M16 20.2C16.8 21.4 17 23 16 24C15 23 15.2 21.4 16 20.2Z" fill="#ffe074" />
        </SvgBase>
      );

    case 'sinalizador':
      return (
        <SvgBase className={className}>
          {/* Raios de luz */}
          <path d="M16 2.5V5M7 8.5L9.5 10M25 8.5L22.5 10" stroke="#f6d57a" strokeWidth="1.6" strokeLinecap="round" />
          {/* Torre de madeira/ferro */}
          <polygon points="10.5,26.5 13,13 19,13 21.5,26.5" fill="#7c5234" stroke={INK} strokeWidth="1.5" strokeLinejoin="round" />
          <path d="M12.2 18H19.8M11.4 22.5H20.6" stroke="#d9a441" strokeWidth="1.4" />
          {/* Plataforma */}
          <rect x="10.5" y="12" width="11" height="2.4" rx="0.8" fill="#a8b4c2" stroke={INK} strokeWidth="1.2" />
          {/* Cristal luminoso */}
          <polygon points="16,5.8 19,9.5 16,12.2 13,9.5" fill="#d3a6fa" stroke={INK} strokeWidth="1.2" />
          <polygon points="16,6.8 17.6,9.5 16,11.2 14.4,9.5" fill="#fff0a8" />
        </SvgBase>
      );

    case 'jangada':
      return (
        <SvgBase className={className}>
          {/* Água ondulada sob a jangada */}
          <path d="M4 23.8C7.8 22.2 11.4 25.2 16 23.5C20.6 21.8 24.2 24.8 28 23.2" stroke="#53a4be" strokeWidth="2" strokeLinecap="round" />
          <path d="M6.5 27C10.8 25.8 15 28 19.2 26.6C22.4 25.6 24.8 26.6 26.2 26.6" stroke="#3c7e96" strokeWidth="1.5" strokeLinecap="round" />
          {/* Remo diagonal apoiado */}
          <path d="M9.5 13L21.5 6.8" stroke="#7d4f2c" strokeWidth="2.3" strokeLinecap="round" />
          <ellipse cx="22.8" cy="6.2" rx="3.2" ry="1.6" transform="rotate(-26 22.8 6.2)" fill="#cfa06b" stroke={INK} strokeWidth="1.1" />
          {/* Toras amarradas */}
          <rect x="5.2" y="15.2" width="21.6" height="6.2" rx="2.4" fill="#a87444" stroke={INK} strokeWidth="1.5" />
          <path d="M10.2 15.4V21.2M16 15.4V21.2M21.8 15.4V21.2" stroke="#6f4624" strokeWidth="1.2" />
          {/* Travessas e cordas de amarração */}
          <rect x="7" y="13.5" width="18" height="2.4" rx="0.8" fill="#c9955e" stroke={INK} strokeWidth="1.2" />
          <path d="M9.5 13.4V21.4M22.5 13.4V21.4" stroke="#e4cfa0" strokeWidth="1.5" strokeLinecap="round" />
        </SvgBase>
      );
  }
}

/** Ícone exclusivo para cada um dos 7 tipos de ponto de interesse. */
export function IconePoi({ tipo, className }: PropsIcone & { tipo: TipoPOI }) {
  switch (tipo) {
    case 'destrocos':
      return (
        <SvgBase className={className}>
          {/* Caixote */}
          <rect x="5" y="12" width="14" height="13.5" rx="1.5" fill="#b48048" stroke={INK} strokeWidth="1.5" />
          <path d="M5.5 12.5L18.5 25M18.5 12.5L5.5 25" stroke="#784f26" strokeWidth="1.2" />
          {/* Barril */}
          <rect x="16.5" y="10" width="10.5" height="15.5" rx="4" fill="#9a6434" stroke={INK} strokeWidth="1.5" />
          <path d="M17 14H26.5M17 21.5H26.5" stroke="#4f5966" strokeWidth="1.6" />
        </SvgBase>
      );
    case 'bau_escondido':
      return <IconeEstrutura id="bau_storage" className={className} />;
    case 'veio_raro':
      return <IconeRecurso id="minerio_cobre" className={className} />;
    case 'cristal_raro':
      return <IconeRecurso id="cristal_arcano" className={className} />;
    case 'ruina_antiga':
      return (
        <SvgBase className={className}>
          {/* Pilar antigo com musgo */}
          <rect x="9.5" y="7" width="13" height="18.5" rx="1.5" fill="#8f9b98" stroke={INK} strokeWidth="1.5" />
          <rect x="7.5" y="23" width="17" height="3.5" rx="1" fill="#707b79" stroke={INK} strokeWidth="1.3" />
          <path d="M12.5 11.5H19.5M12.5 15H17.5M12.5 18.5H19" stroke="#53605d" strokeWidth="1.3" strokeLinecap="round" />
          <path d="M10 7.5C13 9 15 7.8 17.5 9.2" stroke="#62a86b" strokeWidth="2.2" strokeLinecap="round" />
        </SvgBase>
      );
    case 'arvore_antiga':
      return (
        <SvgBase className={className}>
          <rect x="13.8" y="18.5" width="4.4" height="8" fill="#784b2a" stroke={INK} strokeWidth="1.4" />
          <circle cx="16" cy="12" r="6.8" fill="#5aa854" stroke={INK} strokeWidth="1.5" />
          <circle cx="10.8" cy="16.2" r="4.8" fill="#4c9448" stroke={INK} strokeWidth="1.4" />
          <circle cx="21.2" cy="16.2" r="4.8" fill="#68b861" stroke={INK} strokeWidth="1.4" />
          <circle cx="13.5" cy="11.5" r="1.4" fill="#e65353" />
          <circle cx="18.8" cy="14.5" r="1.4" fill="#e65353" />
          <circle cx="15.5" cy="16.8" r="1.3" fill="#f0c85a" />
        </SvgBase>
      );
    case 'acampamento_abandonado':
      return <IconeEstrutura id="barraca" className={className} />;
  }
}
