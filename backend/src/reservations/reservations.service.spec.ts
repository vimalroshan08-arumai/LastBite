import 'reflect-metadata';
import { BadRequestException } from '@nestjs/common';
import { ReservationsService } from './reservations.service';

function reservationFixture(overrides: {
  slotShopId?: string;
  slotStart?: Date;
  slotEnd?: Date;
  capacity?: number;
  reservedCount?: number;
  slotActive?: boolean;
  listingStatus?: string;
  availableQuantity?: number;
  reservedQuantity?: number;
} = {}) {
  const listingId = 'listing-id';
  const shopId = 'shop-id';
  const pickupSlotId = 'pickup-slot-id';
  const shopperId = 'shopper-id';
  const startsAt = overrides.slotStart ?? new Date(Date.now() + 60 * 60_000);
  const endsAt = overrides.slotEnd ?? new Date(startsAt.getTime() + 60 * 60_000);
  const listing = {
    id: listingId,
    shopId,
    deletedAt: null,
    status: overrides.listingStatus ?? 'ACTIVE',
    expiresAt: new Date(Date.now() + 4 * 60 * 60_000),
    availableQuantity: overrides.availableQuantity ?? 4,
    reservedQuantity: overrides.reservedQuantity ?? 0,
    originalPrice: {
      sub: jest.fn().mockReturnValue({ mul: jest.fn().mockReturnValue(150) }),
    },
    discountedPrice: { mul: jest.fn().mockReturnValue(150) },
    estimatedWeightKg: 0.5,
    name: 'Fresh bread',
    shop: { id: shopId, userId: 'owner-id', verificationStatus: 'VERIFIED' },
    category: { name: 'Bakery' },
  };
  const slot = {
    id: pickupSlotId,
    listingId,
    shopId: overrides.slotShopId ?? shopId,
    startsAt,
    endsAt,
    active: overrides.slotActive ?? true,
    capacity: overrides.capacity ?? 4,
    reservedCount: overrides.reservedCount ?? 0,
  };
  const createdAt = new Date();
  const reservationRecord = {
    id: 'reservation-id',
    publicId: 'reservation-public-id',
    shopperId,
    shopId,
    pickupSlotId,
    status: 'RESERVED',
    totalPrice: 150,
    totalSavings: 150,
    codeLast4: '1234',
    expiresAt: new Date(Math.min(Date.now() + 20 * 60_000, endsAt.getTime())),
    createdAt,
    collectedAt: null,
    readyAt: null,
    cancelledAt: null,
    shopper: { id: shopperId, displayName: 'Shopper', email: 'shopper@example.test', phone: null },
    shop: { id: shopId, name: 'Local Bakery', address: 'Central, Coimbatore', district: 'Coimbatore', city: 'Coimbatore' },
    pickupSlot: slot,
    items: [{
      listingId,
      listingName: listing.name,
      quantity: 1,
      originalUnitPrice: 300,
      discountedUnitPrice: 150,
      listing: { images: [] },
    }],
  };
  const tx = {
    $queryRaw: jest.fn().mockResolvedValue([]),
    foodListing: {
      findUnique: jest.fn().mockResolvedValue(listing),
      update: jest.fn().mockResolvedValue({}),
    },
    pickupSlot: {
      findUnique: jest.fn().mockResolvedValue(slot),
      update: jest.fn().mockResolvedValue({}),
    },
    reservation: {
      create: jest.fn().mockResolvedValue({ id: reservationRecord.id }),
      findUniqueOrThrow: jest.fn().mockResolvedValue(reservationRecord),
    },
    notification: { create: jest.fn().mockResolvedValue({}) },
    auditLog: { create: jest.fn().mockResolvedValue({}) },
  };
  const prisma = {
    $transaction: jest.fn((callback: (transaction: typeof tx) => unknown) => callback(tx)),
  };
  const config = {
    get: jest.fn().mockReturnValue(20),
    getOrThrow: jest.fn().mockReturnValue('unit-test-key'),
  };
  return {
    service: new ReservationsService(prisma as never, config as never),
    tx,
    listingId,
    pickupSlotId,
    shopperId,
  };
}

describe('ReservationsService.create pickup availability', () => {
  it.each([0, -1, 1.5, 101, Number.NaN])('rejects invalid reservation quantity %s before starting a transaction', async (quantity) => {
    const { service, tx, listingId, pickupSlotId, shopperId } = reservationFixture();

    await expect(service.create(
      { id: shopperId, role: 'SHOPPER' } as never,
      listingId,
      pickupSlotId,
      quantity,
    )).rejects.toBeInstanceOf(BadRequestException);

    expect(tx.reservation.create).not.toHaveBeenCalled();
  });

  it('creates a reservation only for an active future slot linked to the listing’s shop', async () => {
    const { service, tx, listingId, pickupSlotId, shopperId } = reservationFixture();

    const result = await service.create(
      { id: shopperId, role: 'SHOPPER' } as never,
      listingId,
      pickupSlotId,
      1,
    );

    expect(result.pickupSlotId).toBe(pickupSlotId);
    expect(tx.reservation.create.mock.calls[0][0].data).toMatchObject({
      shopperId,
      shopId: 'shop-id',
      pickupSlotId,
      items: { create: { listingId, quantity: 1 } },
    });
    expect(tx.pickupSlot.update).toHaveBeenCalledWith({
      where: { id: pickupSlotId },
      data: { reservedCount: { increment: 1 } },
    });
  });

  it('rejects a slot whose shop does not own the requested listing', async () => {
    const { service, tx, listingId, pickupSlotId, shopperId } = reservationFixture({
      slotShopId: 'another-shop-id',
    });

    await expect(service.create(
      { id: shopperId, role: 'SHOPPER' } as never,
      listingId,
      pickupSlotId,
      1,
    )).rejects.toBeInstanceOf(BadRequestException);

    expect(tx.reservation.create).not.toHaveBeenCalled();
  });

  it('rejects a pickup slot whose start time has passed', async () => {
    const { service, tx, listingId, pickupSlotId, shopperId } = reservationFixture({
      slotStart: new Date(Date.now() - 60_000),
    });

    await expect(service.create(
      { id: shopperId, role: 'SHOPPER' } as never,
      listingId,
      pickupSlotId,
      1,
    )).rejects.toBeInstanceOf(BadRequestException);

    expect(tx.reservation.create).not.toHaveBeenCalled();
  });

  it('rejects an invalid pickup window whose end precedes its start', async () => {
    const startsAt = new Date(Date.now() + 60 * 60_000);
    const { service, tx, listingId, pickupSlotId, shopperId } = reservationFixture({
      slotStart: startsAt,
      slotEnd: new Date(startsAt.getTime() - 60_000),
    });

    await expect(service.create(
      { id: shopperId, role: 'SHOPPER' } as never,
      listingId,
      pickupSlotId,
      1,
    )).rejects.toBeInstanceOf(BadRequestException);

    expect(tx.reservation.create).not.toHaveBeenCalled();
  });

  it('rejects a listing that is no longer active', async () => {
    const { service, tx, listingId, pickupSlotId, shopperId } = reservationFixture({
      listingStatus: 'PAUSED',
    });

    await expect(service.create(
      { id: shopperId, role: 'SHOPPER' } as never,
      listingId,
      pickupSlotId,
      1,
    )).rejects.toBeInstanceOf(BadRequestException);

    expect(tx.reservation.create).not.toHaveBeenCalled();
  });

  it('rejects a quantity that exceeds the listing stock remaining', async () => {
    const { service, tx, listingId, pickupSlotId, shopperId } = reservationFixture({
      availableQuantity: 4,
      reservedQuantity: 3,
    });

    await expect(service.create(
      { id: shopperId, role: 'SHOPPER' } as never,
      listingId,
      pickupSlotId,
      2,
    )).rejects.toBeInstanceOf(BadRequestException);

    expect(tx.reservation.create).not.toHaveBeenCalled();
  });

  it.each([
    ['inactive', { slotActive: false }],
    ['full', { capacity: 1, reservedCount: 1 }],
  ])('rejects a %s pickup window', (_description, overrides) => {
    const { service, tx, listingId, pickupSlotId, shopperId } = reservationFixture(overrides);

    return expect(service.create(
      { id: shopperId, role: 'SHOPPER' } as never,
      listingId,
      pickupSlotId,
      1,
    )).rejects.toBeInstanceOf(BadRequestException).then(() => {
      expect(tx.reservation.create).not.toHaveBeenCalled();
    });
  });
});
