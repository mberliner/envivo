/**
 * Teatro Vorterix Scraper Configuration
 *
 * Configuración para scraping de eventos del Teatro Vorterix
 * https://www.allaccess.com.ar/venue/teatro-vorterix
 *
 * El sitio usa la plataforma Crowder (mismo backend que AllAccess).
 * Estructura HTML simple y consistente.
 *
 * Actualizado: Diciembre 2026
 */

import { ScraperConfig } from '@/features/events/data/sources/web/types/ScraperConfig';

export const teatroVorterixConfig: ScraperConfig = {
  name: 'teatrovorterix',
  type: 'web',
  baseUrl: 'https://www.allaccess.com.ar',

  listing: {
    // URL del venue en AllAccess
    url: '/venue/teatro-vorterix',

    // Contenedor de la grilla de eventos
    containerSelector: '.events_grid',

    // Cada evento es un div.grid_element dentro de div.events_grid
    itemSelector: '.grid_element',

    // No hay paginación (todos los eventos en una página)
    pagination: {
      type: 'none',
    },
  },

  selectors: {
    // Título: <h3 class="item_title"> dentro de .details
    title: 'h3.item_title',

    // Fecha: no se muestra en la tarjeta del listado (span.grid-date contiene el venue).
    // Se extrae desde el JSON-LD de la página de detalles (detailPage.enabled = true).
    date: undefined,

    // Imagen: <img> dentro de .image (src directo de cdn.getcrowder.com)
    image: '.image img@src',

    // Link: el href del <a> dentro de div.grid_element
    link: 'a@href',

    // Campos sin selector (usamos defaultValues)
    venue: undefined,
    city: undefined,
    country: undefined,
    address: undefined,
    price: undefined,
    category: undefined,
    description: undefined,
  },

  // Valores hardcodeados para campos sin selector
  defaultValues: {
    venue: 'Teatro Vorterix',
    city: 'Buenos Aires',
    country: 'AR',
    address: 'Av. Federico Lacroze 3455, C1427 CABA',
    category: 'Concierto',
  },

  transforms: {
    // Convertir URLs relativas a absolutas
    // /event/nombre → https://www.allaccess.com.ar/event/nombre
    image: 'toAbsoluteUrl',
    link: 'toAbsoluteUrl',

    // Limpiar título: normalizar espacios y caracteres especiales
    title: 'cleanWhitespace',
  },

  rateLimit: {
    requestsPerSecond: 1, // Conservador: 1 request/segundo
    timeout: 15000, // 15 segundos
  },

  errorHandling: {
    skipFailedEvents: true, // Continuar si un evento falla
    skipFailedPages: false, // Fallar si la página principal falla
    retry: {
      maxRetries: 3,
      initialDelay: 1000, // 1 segundo
      backoffMultiplier: 2, // 1s, 2s, 4s
    },
    timeout: 15000,
  },

  userAgent: 'EnVivoBot/1.0 (+https://envivo.ar/bot)',

  headers: {
    Accept: 'text/html,application/xhtml+xml',
    'Accept-Language': 'es-AR,es;q=0.9',
  },

  // Configuración para scraping de página de detalles
  // HABILITADO: Necesario para obtener precio, hora exacta y link de compra
  detailPage: {
    enabled: true, // Habilitado para extraer datos completos desde JSON-LD
    delayBetweenRequests: 500, // 500ms entre requests de detalles

    selectors: {
      // Fecha con hora: botón del picker muestra "10/12/2025 21:00"
      date: '#show-button strong',

      // Precio: hay múltiples tarifas, tomamos la primera (más barata)
      // Formato: "$ 42.000,00"
      price: '.rate .price',

      // Venue y address siempre son fijos
      venue: undefined,
      address: undefined,

      // Descripción del evento (si existe)
      description: '.event-description, .event-info, .container p',

      // Título e imagen
      title: 'h1',
      image: 'meta[property="og:image"]@content',

      // Categoría
      category: undefined,
    },

    defaultValues: {
      venue: 'Teatro Vorterix',
      city: 'Buenos Aires',
      country: 'AR',
      address: 'Av. Federico Lacroze 3455, C1427 CABA',
      category: 'Concierto',
    },

    transforms: {
      // Parsear fecha con hora: "10/12/2025 21:00" → Date
      date: 'parseSpanishDate', // Maneja formato DD/MM/YYYY HH:mm

      // Extraer precio: "$ 42.000,00" → 42000
      price: 'extractPrice',

      // Sanitizar descripción HTML
      description: 'sanitizeHtml',

      // URLs absolutas
      image: 'toAbsoluteUrl',

      // Limpiar título
      title: 'cleanWhitespace',
    },
  },
};

/**
 * NOTAS SOBRE TEATRO VORTERIX:
 *
 * 1. PLATAFORMA:
 *    - Usa Crowder/GetCrowder (mismo backend que AllAccess)
 *    - El listado renderiza tarjetas div.grid_element dentro de div.events_grid
 *    - Imágenes servidas desde cdn.getcrowder.com
 *
 * 2. FECHAS:
 *    - El listado NO muestra fecha (span.grid-date contiene el nombre del venue)
 *    - La fecha/hora real se obtiene desde el JSON-LD (startDate) en cada página de detalle
 *    - Eventos sin startDate publicado en JSON-LD (ej: preventa sin función cargada) se omiten
 *
 * 3. LINKS:
 *    - URLs relativas: /event/nombre-evento
 *    - Se convierten a absolutas con toAbsoluteUrl transform
 *
 * 4. CATEGORÍA:
 *    - Teatro Vorterix es principalmente venue de conciertos
 *    - Categoría por defecto: "Concierto"
 *    - Puede haber eventos de otros tipos (festivales, fiestas)
 *
 * 5. VENUE:
 *    - Siempre es "Teatro Vorterix"
 *    - Ubicación: Colegiales, Buenos Aires (CABA)
 *
 * 6. PAGINACIÓN:
 *    - No hay paginación visible
 *    - Todos los eventos se cargan en una sola página
 *
 * 7. DETAIL PAGE:
 *    - Habilitado (necesario para fecha/hora, precio y dirección desde JSON-LD)
 *    - El sitio expone datos estructurados schema.org Event en <script type="application/ld+json">
 *
 * 8. VALIDACIÓN:
 *    - Ejecutar: npx tsx scripts/test-teatrovorterix.ts
 *    - Verificar que los selectores funcionan correctamente
 *    - Ajustar si el sitio cambia su estructura
 */
