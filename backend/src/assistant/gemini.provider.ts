import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AiProvider, AiProviderContent, AiProviderResponse } from './ai-provider';

const UNAVAILABLE_MESSAGE = 'The LastBite assistant is temporarily unavailable. Please try again.';

function sanitizeProviderDiagnostic(message: string, apiKey: string): string {
  return message
    .replaceAll(apiKey, '[redacted]')
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, '[redacted]')
    .replace(/sb_secret_[0-9A-Za-z_-]+/g, '[redacted]')
    .replace(/Bearer\s+\S+/gi, 'Bearer [redacted]')
    .replace(/([?&]key=)[^&\s]+/gi, '$1[redacted]')
    .slice(0, 400);
}

export const TOOL_DECLARATIONS = [{
  functionDeclarations: [
    {
      name: 'search_public_listings',
      description: 'Search current publicly available food listings. Use live results only.',
      parameters: {
        type: 'OBJECT',
        properties: {
          query: { type: 'STRING', description: 'Food, shop, or category search phrase.' },
          category: { type: 'STRING' },
          district: { type: 'STRING' },
          maxPrice: { type: 'NUMBER' },
        },
      },
    },
    {
      name: 'get_public_listing_details',
      description: 'Get verified details and available pickup slots for one active public listing.',
      parameters: { type: 'OBJECT', properties: { listingId: { type: 'STRING' } }, required: ['listingId'] },
    },
    {
      name: 'search_help_articles',
      description: 'Search the curated LastBite help articles. Use this for product guidance; no unpublished policy is implied.',
      parameters: { type: 'OBJECT', properties: { query: { type: 'STRING' } }, required: ['query'] },
    },
    {
      name: 'get_my_reservations',
      description: 'List the authenticated shopper’s own reservations.',
      parameters: { type: 'OBJECT', properties: {} },
    },
    {
      name: 'get_my_impact',
      description: 'Get the authenticated shopper or shop owner’s own impact summary.',
      parameters: { type: 'OBJECT', properties: {} },
    },
    {
      name: 'get_shop_listings',
      description: 'List the authenticated shop owner’s own listings.',
      parameters: { type: 'OBJECT', properties: {} },
    },
    {
      name: 'get_shop_reservations',
      description: 'List reservations for the authenticated shop owner’s own shop.',
      parameters: { type: 'OBJECT', properties: {} },
    },
    {
      name: 'prepare_reservation',
      description: 'Prepare a reservation for explicit user confirmation. Never claim the reservation exists until confirmed.',
      parameters: {
        type: 'OBJECT',
        properties: {
          listingId: { type: 'STRING' },
          pickupSlotId: { type: 'STRING' },
          quantity: { type: 'INTEGER' },
        },
        required: ['listingId', 'pickupSlotId', 'quantity'],
      },
    },
    {
      name: 'report_order_issue',
      description: 'Prepare an issue report on one of the authenticated shopper’s own reservations. Requires explicit confirmation.',
      parameters: {
        type: 'OBJECT',
        properties: {
          reservationId: { type: 'STRING', description: 'Reservation public ID.' },
          reason: { type: 'STRING' },
          description: { type: 'STRING' },
        },
        required: ['reservationId', 'reason'],
      },
    },
    {
      name: 'prepare_reservation_cancellation',
      description: 'Prepare cancellation of the authenticated shopper’s own eligible reservation. Requires explicit confirmation.',
      parameters: {
        type: 'OBJECT',
        properties: { reservationId: { type: 'STRING', description: 'Reservation public ID.' } },
        required: ['reservationId'],
      },
    },
    {
      name: 'create_listing_draft',
      description: 'Prepare a draft food listing for an authenticated shop owner. Requires explicit confirmation before creating the draft.',
      parameters: {
        type: 'OBJECT',
        properties: {
          name: { type: 'STRING' },
          category: { type: 'STRING' },
          description: { type: 'STRING' },
          originalPrice: { type: 'NUMBER' },
          discountedPrice: { type: 'NUMBER' },
          quantity: { type: 'INTEGER' },
          expiresAt: { type: 'STRING' },
          pickupDate: { type: 'STRING' },
          pickupStartAt: { type: 'STRING' },
          pickupEndAt: { type: 'STRING' },
          ingredients: { type: 'STRING' },
          allergens: { type: 'STRING' },
        },
        required: ['name', 'category', 'description'],
      },
    },
    {
      name: 'prepare_listing_status',
      description: 'Prepare an owned listing status change for confirmation. Allowed target statuses: PAUSED, ACTIVE, SOLD_OUT.',
      parameters: {
        type: 'OBJECT',
        properties: {
          listingId: { type: 'STRING' },
          status: { type: 'STRING', enum: ['PAUSED', 'ACTIVE', 'SOLD_OUT'] },
        },
        required: ['listingId', 'status'],
      },
    },
  ],
}];

@Injectable()
export class GeminiProvider implements AiProvider {
  private readonly logger = new Logger(GeminiProvider.name);

  constructor(private readonly config: ConfigService) {}

  async generate(contents: AiProviderContent[], systemInstruction: string): Promise<AiProviderResponse> {
    const apiKey = this.config.get<string>('GEMINI_API_KEY')?.trim();
    if (!apiKey) throw new ServiceUnavailableException('The LastBite assistant is not configured yet.');
    const model = this.config.get<string>('AI_MODEL', 'gemini-3.5-flash-lite');
    const maxOutputTokens = Math.max(64, Math.min(2048, Number(this.config.get('AI_MAX_TOKENS') || 512)));
    try {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemInstruction }] },
            contents,
            tools: TOOL_DECLARATIONS,
            generationConfig: { maxOutputTokens },
          }),
          signal: AbortSignal.timeout(25_000),
        },
      );
      if (!response.ok) {
        const payload: unknown = await response.json().catch(() => undefined);
        const providerError = typeof payload === 'object' && payload !== null && 'error' in payload
          ? payload.error
          : undefined;
        const providerStatus = typeof providerError === 'object'
          && providerError !== null
          && 'status' in providerError
          && typeof providerError.status === 'string'
          && /^[A-Z0-9_]{1,48}$/.test(providerError.status)
          ? providerError.status
          : undefined;
        const providerMessage = typeof providerError === 'object'
          && providerError !== null
          && 'message' in providerError
          && typeof providerError.message === 'string'
          ? sanitizeProviderDiagnostic(providerError.message, apiKey)
          : undefined;

        this.logger.warn(
          `Gemini API returned HTTP ${response.status}`
          + (providerStatus ? ` (${providerStatus})` : '')
          + (providerMessage ? `: ${providerMessage}` : ''),
        );
        throw new ServiceUnavailableException(UNAVAILABLE_MESSAGE);
      }
      return await response.json() as AiProviderResponse;
    } catch (error) {
      if (error instanceof ServiceUnavailableException) throw error;
      const errorName = error instanceof Error && /^[A-Za-z][A-Za-z0-9]{0,40}$/.test(error.name)
        ? error.name
        : 'UnknownError';
      const causeCode = error instanceof Error
        && typeof error.cause === 'object'
        && error.cause !== null
        && 'code' in error.cause
        && typeof error.cause.code === 'string'
        && /^[A-Za-z0-9_-]{1,48}$/.test(error.cause.code)
        ? error.cause.code
        : undefined;
      this.logger.error(`Gemini request failed (${errorName}${causeCode ? `, code=${causeCode}` : ''}).`);
      throw new ServiceUnavailableException(UNAVAILABLE_MESSAGE);
    }
  }
}
