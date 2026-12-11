import 'reflect-metadata';
import { BadRequestException, NotFoundException } from '@nestjs/common';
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
  status?: string;
  expiresAt?: Date;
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
    status: overrides.status ?? 'RESERVED',
    collectionCodeHash: 'stored-hash',
    collectionCodeEncrypted: null,
    totalPrice: 150,
    totalSavings: 150,
    codeLast4: '1234',
    expiresAt: overrides.expiresAt ?? new Date(Math.min(Date.now() + 20 * 60_000, endsAt.getTime())),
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
      create: jest.fn().mockImplementation(({ data }) => {
        Object.assign(reservationRecord, {
          shopperId: data.shopperId,
          shopId: data.shopId,
          pickupSlotId: data.pickupSlotId,
          status: data.status,
          collectionCodeHash: data.collectionCodeHash,
          collectionCodeEncrypted: data.collectionCodeEncrypted,
          codeLast4: data.codeLast4,
          expiresAt: data.expiresAt,
        });
        return Promise.resolve({ id: reservationRecord.id });
      }),
      findUniqueOrThrow: jest.fn().mockResolvedValue(reservationRecord),
      findUnique: jest.fn().mockResolvedValue(reservationRecord),
      findMany: jest.fn().mockResolvedValue([reservationRecord]),
      count: jest.fn().mockResolvedValue(1),
    },
    notification: { create: jest.fn().mockResolvedValue({}) },
    auditLog: { create: jest.fn().mockResolvedValue({}) },
  };
  const prisma = {
    $transaction: jest.fn((callback: ((transaction: typeof tx) => unknown) | unknown[]) =>
      Array.isArray(callback) ? Promise.all(callback) : callback(tx)),
    shop: {
      findFirst: jest.fn(({ where }) =>
        where.userId === 'owner-id' ? Promise.resolve({ id: shopId }) : Promise.resolve(null)),
    },
    reservation: tx.reservation,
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
    reservationRecord,
    prisma,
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
    expect(tx.reservation.create.mock.calls[0][0].data.collectionCodeEncrypted).not.toBe(result.code);
    expect(result.code).toMatch(/^\d{6}$/);
    expect(tx.pickupSlot.update).toHaveBeenCalledWith({
      where: { id: pickupSlotId },
      data: { reservedCount: { increment: 1 } },
    });
  });

  it('returns the same stored code when the owning shopper reopens reservation details', async () => {
    const { service, listingId, pickupSlotId, shopperId } = reservationFixture();
    const shopper = { id: shopperId, role: 'SHOPPER' } as never;
    const created = await service.create(shopper, listingId, pickupSlotId, 1);

    const reopened = await service.getOne(shopper, created.id);

    expect(reopened.code).toBe(created.code);
  });

  it('does not disclose reservation details to another shopper', async () => {
    const { service, listingId, pickupSlotId, shopperId } = reservationFixture();
    const created = await service.create(
      { id: shopperId, role: 'SHOPPER' } as never,
      listingId,
      pickupSlotId,
      1,
    );

    await expect(service.getOne(
      { id: 'another-shopper', role: 'SHOPPER' } as never,
      created.id,
    )).rejects.toBeInstanceOf(NotFoundException);
  });

  it.each(['COLLECTED', 'CANCELLED', 'EXPIRED'])(
    'hides the full code after a reservation becomes %s',
    async (status) => {
      const { service, reservationRecord, shopperId } = reservationFixture({ status });

      const result = await service.getOne(
        { id: shopperId, role: 'SHOPPER' } as never,
        reservationRecord.publicId,
      );

      expect(result.code).toBeUndefined();
    },
  );

  it('hides the code for an expired hold even before the expiry job updates its status', async () => {
    const { service, reservationRecord, shopperId } = reservationFixture({
      expiresAt: new Date(Date.now() - 1),
    });

    const result = await service.getOne(
      { id: shopperId, role: 'SHOPPER' } as never,
      reservationRecord.publicId,
    );

    expect(result.code).toBeUndefined();
  });

  it('omits full codes from reservation list responses', async () => {
    const { service, shopperId } = reservationFixture();

    const result = await service.listForShopper(
      { id: shopperId, role: 'SHOPPER' } as never,
      { page: 1, limit: 20 } as never,
    );

    expect(result.items[0].code).toBeUndefined();
  });

  it('returns only the code suffix to the reservation’s authorized shop owner', async () => {
    const { service, reservationRecord } = reservationFixture();

    const result = await service.getOne(
      { id: 'owner-id', role: 'SHOP_OWNER' } as never,
      reservationRecord.publicId,
    );

    expect(result.code).toBe('••1234');
  });

  it('does not disclose reservation details to another shop owner', async () => {
    const { service, reservationRecord } = reservationFixture();

    await expect(service.getOne(
      { id: 'another-owner', role: 'SHOP_OWNER' } as never,
      reservationRecord.publicId,
    )).rejects.toBeInstanceOf(NotFoundException);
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
