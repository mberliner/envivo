/**
 * EventService
 *
 * Servicio de dominio que orquesta la lógica de negocio para eventos:
 * - Validación de eventos entrantes
 * - Normalización de datos
 * - Deduplicación con fuzzy matching
 * - Decisión de insertar vs actualizar
 *
 * @module Domain/Services
 */

import { Event, RawEvent } from '../entities/Event';
import { IEventRepository, EventFilters } from '../interfaces/IEventRepository';
import { IBlacklistRepository } from '../interfaces/IBlacklistRepository';
import { EventBusinessRules } from './EventBusinessRules';

export interface ProcessEventsResult {
  accepted: number;
  rejected: number;
  duplicates: number;
  updated: number;
  errors: Array<{ event: RawEvent; reason: string }>;
}

/**
 * Servicio principal para gestión de eventos
 */
export class EventService {
  constructor(
    private readonly repository: IEventRepository,
    private readonly blacklistRepository: IBlacklistRepository,
    private readonly businessRules: EventBusinessRules
  ) {}

  /**
   * Procesa eventos entrantes aplicando reglas de negocio:
   * 0. Filtrar eventos blacklisted (ocultos por usuario)
   * 1. Validación (campos requeridos, fechas, ubicación)
   * 2. Normalización (ciudad, país, categoría)
   * 3. Deduplicación (fuzzy matching con eventos existentes)
   * 4. Inserción o actualización
   *
   * @param rawEvents - Eventos crudos de fuentes externas
   * @returns Resumen del procesamiento
   */
  async processEvents(rawEvents: RawEvent[]): Promise<ProcessEventsResult> {
    console.log(`[EventService] 📥 Processing ${rawEvents.length} raw events...`);

    const result: ProcessEventsResult = {
      accepted: 0,
      rejected: 0,
      duplicates: 0,
      updated: 0,
      errors: [],
    };

    const eventsToUpsert: Event[] = [];

    for (const rawEvent of rawEvents) {
      // GenericWebScraper adds _source property (allowed by RawEvent's index signature)
      const source =
        '_source' in rawEvent
          ? (rawEvent as unknown as { _source: string })._source
          : rawEvent.source || 'unknown';
      console.log(
        `[EventService] 🔄 Processing: "${rawEvent.title.substring(0, 40)}" from ${source}`
      );

      try {
        // 0. Verificar blacklist (US3.2)
        // IMPORTANTE: GenericWebScraper usa _source (no source)
        if (rawEvent.externalId) {
          const isBlacklisted = await this.blacklistRepository.isBlacklisted(
            source,
            rawEvent.externalId
          );
          if (isBlacklisted) {
            console.log(
              `[EventService] ⛔ REJECTED (blacklist): "${rawEvent.title.substring(0, 40)}"`
            );
            result.rejected++;
            result.errors.push({
              event: rawEvent,
              reason: 'Evento en blacklist (oculto por usuario)',
            });
            continue;
          }
        }
      } catch (error) {
        // Si falla la consulta de blacklist, continuar sin bloquear
        console.warn('[EventService] Error checking blacklist:', error);
      }

      // Continuar con validación normal

      try {
        // Convertir RawEvent a Event para validación
        const event = this.rawEventToEvent(rawEvent);

        // 1. Validar con business rules
        const validation = await this.businessRules.isAcceptable(event);
        if (!validation.valid) {
          console.log(
            `[EventService] ⛔ REJECTED (business rules): "${rawEvent.title.substring(0, 40)}" - ${validation.reason}`
          );
          result.rejected++;
          result.errors.push({
            event: rawEvent,
            reason: validation.reason || 'Validación fallida',
          });
          continue;
        }

        // 2. Normalizar datos
        const normalizedEvent = this.businessRules.normalize(event);

        // 3. Buscar duplicados en BD (fuzzy matching)
        const duplicate = await this.findDuplicate(normalizedEvent);

        if (duplicate) {
          console.log(`[EventService] 🔁 DUPLICATE: "${rawEvent.title.substring(0, 40)}"`);
          result.duplicates++;

          // Decidir si actualizar
          if (this.businessRules.shouldUpdate(normalizedEvent, duplicate)) {
            // IMPORTANT: Propagar el ID del duplicado encontrado para que el repositorio sepa que es un UPDATE
            normalizedEvent.id = duplicate.id;

            eventsToUpsert.push(normalizedEvent);
            result.updated++;
          }
          // Si no debe actualizar, ignorar
        } else {
          // Evento nuevo, agregar para inserción
          console.log(`[EventService] ✅ ACCEPTED: "${rawEvent.title.substring(0, 40)}"`);
          eventsToUpsert.push(normalizedEvent);
          result.accepted++;
        }
      } catch (error) {
        console.log(
          `[EventService] ❌ ERROR: "${rawEvent.title.substring(0, 40)}" - ${error instanceof Error ? error.message : 'Unknown error'}`
        );
        result.errors.push({
          event: rawEvent,
          reason: error instanceof Error ? error.message : 'Error desconocido',
        });
      }
    }

    // 4. Guardar en BD (batch)
    if (eventsToUpsert.length > 0) {
      await this.repository.upsertMany(eventsToUpsert);
    }

    return result;
  }

  /**
   * Busca un evento duplicado en la base de datos usando fuzzy matching
   *
   * Estrategia:
   * 1. Buscar eventos cercanos en fecha (±24 horas)
   * 2. Aplicar fuzzy matching en título y venue
   *
   * @param event - Evento a buscar
   * @returns Evento duplicado si existe, null si no
   */
  private async findDuplicate(event: Event): Promise<Event | null> {
    let candidates: Event[];

    if (event.date) {
      // Buscar eventos en rango de fecha (±24 horas)
      const dateFrom = new Date(event.date);
      dateFrom.setHours(dateFrom.getHours() - 24);

      const dateTo = new Date(event.date);
      dateTo.setHours(dateTo.getHours() + 24);

      candidates = await this.repository.findByFilters({
        dateFrom,
        dateTo,
      });
    } else {
      // Sin fecha: buscar entre todos los eventos existentes para deduplicar por externalId / título+venue
      candidates = await this.repository.findAll();
    }

    // Aplicar fuzzy matching a candidatos
    for (const candidate of candidates) {
      if (this.businessRules.isDuplicate(event, candidate)) {
        return candidate;
      }
    }

    return null;
  }

  /**
   * Convierte RawEvent a Event (agrega campos faltantes)
   */
  private rawEventToEvent(rawEvent: RawEvent): Event {
    // Convertir fecha si viene como string; si falta o está vacía, dejar undefined
    const date =
      rawEvent.date === undefined || rawEvent.date === null || rawEvent.date === ''
        ? undefined
        : typeof rawEvent.date === 'string'
          ? new Date(rawEvent.date)
          : rawEvent.date;
    const endDate = rawEvent.endDate
      ? typeof rawEvent.endDate === 'string'
        ? new Date(rawEvent.endDate)
        : rawEvent.endDate
      : undefined;

    return {
      id: rawEvent.externalId || `temp-${Date.now()}`,
      title: rawEvent.title,
      description: rawEvent.description,
      date: date,
      endDate: endDate,
      venueName: rawEvent.venue,
      city: rawEvent.city || '', // Será validado por business rules
      country: rawEvent.country || '', // Será validado por business rules
      category: (rawEvent.category as Event['category']) || 'Otro',
      genre: rawEvent.genre,
      artists: rawEvent.artists,
      imageUrl: rawEvent.imageUrl,
      ticketUrl: rawEvent.ticketUrl,
      price: rawEvent.price,
      priceMax: rawEvent.priceMax,
      currency: rawEvent.currency || 'ARS',
      venueCapacity: rawEvent.venueCapacity,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      source: (rawEvent as any)._source || rawEvent.source || 'unknown', // Fix: usar _source del scraper
      externalId: rawEvent.externalId,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
  }

  /**
   * Busca eventos aplicando filtros (pasa directo al repository)
   */
  async findByFilters(filters: EventFilters): Promise<Event[]> {
    return this.repository.findByFilters(filters);
  }

  /**
   * Busca todos los eventos (pasa directo al repository)
   */
  async findAll(): Promise<Event[]> {
    return this.repository.findAll();
  }

  /**
   * Busca un evento por ID (pasa directo al repository)
   */
  async findById(id: string): Promise<Event | null> {
    return this.repository.findById(id);
  }
}
