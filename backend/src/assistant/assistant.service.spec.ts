import { ForbiddenException, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import type { AiProvider } from './ai-provider';
import { AssistantService } from './assistant.service';

function createService(provider: AiProvider, configOverrides: Record<string, string> = {}) {
  const prisma = {
    assistantConversation: {
      create: jest.fn().mockResolvedValue({ id: 'conversation-id' }),
      findFirst: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
      update: jest.fn().mockResolvedValue({}),
      delete: jest.fn(),
    },
    assistantMessage: {
      create: jest.fn().mockResolvedValue({}),
      createMany: jest.fn(),
      updateMany: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
    },
    assistantPendingAction: {
      create: jest.fn().mockResolvedValue({ id: 'action-id' }),
      findFirst: jest.fn(),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    auditLog: { create: jest.fn() },
  };
  const configValues: Record<string, string> = {
    AI_PROVIDER: 'gemini',
    AI_MAX_REQUESTS_PER_USER: '20',
    ...configOverrides,
  };
  const config = {
    get: jest.fn((key: string, fallback?: string) => configValues[key] ?? fallback),
  };
  const listings = { list: jest.fn(), findOne: jest.fn(), mine: jest.fn(), create: jest.fn(), setStatus: jest.fn() };
  const reservations = { listForShopper: jest.fn(), create: jest.fn(), reportIssue: jest.fn() };
  const impact = { summary: jest.fn() };
  const redis = { incrementWithExpiry: jest.fn().mockResolvedValue(1) };
  const service = new AssistantService(
    prisma as never,
    config as never,
    listings as never,
    reservations as never,
    impact as never,
    redis as never,
    provider,
  );
  return { service, prisma, listings, reservations, redis, configValues };
}

describe('AssistantService', () => {
  it('returns a provider reply and stores an authenticated conversation', async () => {
    const provider = {
      generate: jest.fn().mockResolvedValue({
        candidates: [{ content: { parts: [{ text: 'Browse the active listings.' }] } }],
      }),
    };
    const { service, prisma } = createService(provider);
    const shopper = {
      id: 'shopper-id',
      role: UserRole.SHOPPER,
      email: 'shopper@example.test',
      displayName: 'Shopper',
    };

    await expect(service.chat(shopper, { message: 'How does LastBite work?' }))
      .resolves.toEqual({
        conversationId: 'conversation-id',
        reply: 'Browse the active listings.',
        pendingAction: undefined,
      });
    expect(prisma.assistantConversation.create).toHaveBeenCalledWith({ data: { userId: shopper.id } });
    expect(prisma.assistantMessage.create).toHaveBeenCalledTimes(2);
  });

  it('requires authentication before rate limiting, saving, or calling the provider', async () => {
    const provider = {
      generate: jest.fn(),
    };
    const { service, prisma, redis } = createService(provider);

    await expect(service.chat(undefined, { message: 'How does LastBite work?' }))
      .rejects.toBeInstanceOf(UnauthorizedException);
    expect(redis.incrementWithExpiry).not.toHaveBeenCalled();
    expect(provider.generate).not.toHaveBeenCalled();
    expect(prisma.assistantConversation.create).not.toHaveBeenCalled();
  });

  it('rejects removed or unsupported provider selections before calling the provider', async () => {
    const provider = { generate: jest.fn() };
    const { service, prisma } = createService(provider, { AI_PROVIDER: 'unsupported-provider' });
    const shopper = {
      id: 'shopper-id',
      role: UserRole.SHOPPER,
      email: 'shopper@example.test',
      displayName: 'Shopper',
    };

    await expect(service.chat(shopper, { message: 'Help' }))
      .rejects.toMatchObject({ status: 503 });
    expect(provider.generate).not.toHaveBeenCalled();
    expect(prisma.assistantConversation.create).not.toHaveBeenCalled();
  });

  it('limits chat requests by authenticated user in Redis', async () => {
    const provider = {
      generate: jest.fn().mockResolvedValue({
        candidates: [{ content: { parts: [{ text: 'Browse the active listings.' }] } }],
      }),
    };
    const { service, redis } = createService(provider, { AI_MAX_REQUESTS_PER_USER: '1' });
    const shopper = {
      id: 'shopper-id',
      role: UserRole.SHOPPER,
      email: 'shopper@example.test',
      displayName: 'Shopper',
    };
    redis.incrementWithExpiry.mockResolvedValueOnce(1).mockResolvedValueOnce(2);

    await service.chat(shopper, { message: 'How does LastBite work?' });
    await expect(service.chat(shopper, { message: 'How do I collect an order?' }))
      .rejects.toMatchObject({ status: 429 });

    expect(redis.incrementWithExpiry).toHaveBeenNthCalledWith(
      1,
      `assistant:rate:user:${shopper.id}`,
      60,
    );
    expect(redis.incrementWithExpiry).toHaveBeenNthCalledWith(
      2,
      `assistant:rate:user:${shopper.id}`,
      60,
    );
    expect(provider.generate).toHaveBeenCalledTimes(1);
  });

  it('rejects shopper-only account data for a shop owner', async () => {
    const provider = {
      generate: jest.fn().mockResolvedValue({
        candidates: [{
          content: {
            parts: [{ functionCall: { name: 'get_my_reservations', args: {} } }],
          },
        }],
      }),
    };
    const { service, reservations } = createService(provider);
    const shopOwner = {
      id: 'owner-id',
      role: UserRole.SHOP_OWNER,
      email: 'owner@example.test',
      displayName: 'Owner',
    };

    await expect(service.chat(shopOwner, { message: 'Show my reservations' }))
      .rejects.toBeInstanceOf(ForbiddenException);
    expect(reservations.listForShopper).not.toHaveBeenCalled();
  });

  it('does not return another user’s conversation', async () => {
    const provider = { generate: jest.fn() };
    const { service, prisma } = createService(provider);
    prisma.assistantConversation.findFirst.mockResolvedValue(null);
    const shopper = {
      id: 'shopper-id',
      role: UserRole.SHOPPER,
      email: 'shopper@example.test',
      displayName: 'Shopper',
    };

    await expect(service.getConversation(shopper, 'c8c0bbda-1000-4000-8000-000000000003'))
      .rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.assistantConversation.findFirst).toHaveBeenCalledWith({
      where: { id: 'c8c0bbda-1000-4000-8000-000000000003', userId: shopper.id },
    });
    expect(prisma.assistantMessage.findMany).not.toHaveBeenCalled();
  });

  it('does not create a reservation until the pending action is confirmed', async () => {
    const listingId = 'c8c0bbda-1000-4000-8000-000000000001';
    const pickupSlotId = 'c8c0bbda-1000-4000-8000-000000000002';
    const provider = {
      generate: jest.fn()
        .mockResolvedValueOnce({
          candidates: [{
            content: {
              parts: [{
                functionCall: {
                  name: 'prepare_reservation',
                  args: { listingId, pickupSlotId, quantity: 2 },
                },
              }],
            },
          }],
        })
        .mockResolvedValueOnce({
          candidates: [{ content: { parts: [{ text: 'Review the details and confirm to reserve.' }] } }],
        }),
    };
    const { service, listings, reservations, prisma } = createService(provider);
    listings.findOne.mockResolvedValue({
      id: listingId,
      name: 'Bread box',
      shopName: 'Local bakery',
      price: 50,
      originalPrice: 80,
      expiresAt: '2026-12-02T18:00:00.000Z',
      pickupSlots: [{ id: pickupSlotId, label: 'Today 5–6 PM', available: 4 }],
    });
    const shopper = {
      id: 'shopper-id',
      role: UserRole.SHOPPER,
      email: 'shopper@example.test',
      displayName: 'Shopper',
    };

    const response = await service.chat(shopper, { message: 'Reserve two bread boxes' });
    expect(response.pendingAction?.id).toBe('action-id');
    expect(reservations.create).not.toHaveBeenCalled();

    reservations.create.mockResolvedValue({
      id: 'LB-123',
      status: 'Reserved',
      itemName: 'Bread box',
      price: 100,
    });
    prisma.assistantPendingAction.findFirst.mockResolvedValue({
      id: 'action-id',
      userId: shopper.id,
      conversationId: 'conversation-id',
      kind: 'reservation',
      payload: { listingId, pickupSlotId, quantity: 2 },
      expiresAt: new Date(Date.now() + 60_000),
      confirmedAt: null,
    });
    await service.confirmAction(shopper, 'action-id');
    expect(reservations.create).toHaveBeenCalledWith(shopper, listingId, pickupSlotId, 2);
  });
});
