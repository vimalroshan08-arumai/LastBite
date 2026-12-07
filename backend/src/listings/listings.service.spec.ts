import { NotFoundException } from '@nestjs/common';
import { ListingStatus } from '@prisma/client';
import { ListingsService } from './listings.service';
import { CreateListingDto, ListingQueryDto } from './listing.dto';

function listingRecord(id: string, latitude: number, longitude: number) {
  const pickupStartAt = new Date(Date.now() + 60 * 60_000);
  const pickupEndAt = new Date(Date.now() + 2 * 60 * 60_000);
  return {
    id,
    category: { name: 'Bakery' },
    shop: {
      id: `shop-${id}`,
      name: `Shop ${id}`,
      address: 'Central, Coimbatore',
      city: 'Coimbatore',
      district: 'Coimbatore',
      latitude,
      longitude,
      profile: null,
    },
    images: [],
    pickupSlots: [],
    originalPrice: 300,
    discountedPrice: 150,
    availableQuantity: 3,
    reservedQuantity: 0,
    expiresAt: new Date(Date.now() + 12 * 60 * 60_000),
    pickupStartAt,
    pickupEndAt,
    description: 'Fresh bakery items',
    ingredients: '',
    allergens: '',
    storageInstructions: '',
    collectionInstructions: '',
    estimatedWeightKg: 0.5,
    status: 'ACTIVE',
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

function createService(prisma: object) {
  return new ListingsService(
    prisma as never,
    { publicUrl: jest.fn() } as never,
    { get: jest.fn() } as never,
  );
}

describe('ListingsService.list', () => {
  it('filters and paginates results by distance from the supplied shopper location', async () => {
    const records = [
      listingRecord('nearby', 11.0005, 76),
      listingRecord('faraway', 11.05, 76),
    ];
    const prisma = {
      foodListing: {
        findMany: jest.fn().mockResolvedValue(records),
        count: jest.fn().mockResolvedValue(2),
      },
      $transaction: jest.fn().mockImplementation((queries: Promise<unknown>[]) => Promise.all(queries)),
    };
    const query = Object.assign(new ListingQueryDto(), {
      latitude: 11,
      longitude: 76,
      distanceKm: 1,
      page: 1,
      limit: 1,
    });

    const result = await createService(prisma).list(query);

    expect(result.items.map((item) => item.id)).toEqual(['nearby']);
    expect(result.items[0].distance).toBeLessThan(1);
    expect(result.pagination).toEqual({ page: 1, limit: 1, total: 1, totalPages: 1 });
    expect(prisma.foodListing.findMany).toHaveBeenCalledWith(expect.objectContaining({ take: 1000, skip: 0 }));
    expect(prisma.foodListing.findMany.mock.calls[0][0].where).toMatchObject({
      status: 'ACTIVE',
      deletedAt: null,
      availableQuantity: { gt: 0 },
      expiresAt: { gt: expect.any(Date) },
      shop: { verificationStatus: 'VERIFIED', deletedAt: null },
    });
  });

  it('hides an active listing when all available quantity is reserved', async () => {
    const unavailable = listingRecord('unavailable', 11, 76);
    unavailable.availableQuantity = 1;
    unavailable.reservedQuantity = 1;
    const prisma = {
      foodListing: { findFirst: jest.fn().mockResolvedValue(unavailable) },
    };

    await expect(createService(prisma).findOne('unavailable'))
      .rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.foodListing.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        status: 'ACTIVE',
        expiresAt: { gt: expect.any(Date) },
        shop: { verificationStatus: 'VERIFIED', deletedAt: null },
      }),
    }));
  });

  it('returns only future active pickup slots belonging to the listing shop', async () => {
    const listing = {
      ...listingRecord('linked-listing', 11, 76),
      pickupSlots: [{
        id: 'foreign-slot',
        shopId: 'another-shop',
        listingId: 'linked-listing',
        startsAt: new Date(Date.now() + 60 * 60_000),
        endsAt: new Date(Date.now() + 2 * 60 * 60_000),
        capacity: 4,
        reservedCount: 0,
      }],
    };
    const prisma = {
      foodListing: { findFirst: jest.fn().mockResolvedValue(listing) },
    };

    const result = await createService(prisma).findOne(listing.id);

    expect(result.pickupSlots).toEqual([]);
    expect(prisma.foodListing.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      include: expect.objectContaining({
        pickupSlots: {
          where: { active: true, startsAt: { gt: expect.any(Date) } },
          orderBy: { startsAt: 'asc' },
        },
      }),
    }));
  });
});

describe('ListingsService.create pickup schedule', () => {
  it('does not publish a listing by inventing a default pickup window', async () => {
    const prisma = {
      shop: { findUnique: jest.fn().mockResolvedValue({ id: 'shop-id', verificationStatus: 'VERIFIED' }) },
    };
    const service = createService(prisma);

    await expect(service.create(
      { id: 'owner-id', role: 'SHOP_OWNER' } as never,
      Object.assign(new CreateListingDto(), {
        name: 'Fresh bread',
        description: 'Today’s bread',
        category: 'Bakery',
        originalPrice: 300,
        discountedPrice: 150,
        quantity: 3,
        status: ListingStatus.ACTIVE,
      }),
    )).rejects.toThrow('Pickup date, start, and end are required to publish a listing.');
  });
});

function updateFixture() {
  const userId = 'owner-id';
  const shopId = 'shop-id';
  const listingId = 'listing-id';
  const pickupStartAt = new Date(Date.now() + 2 * 60 * 60_000);
  const pickupEndAt = new Date(Date.now() + 3 * 60 * 60_000);
  const dateParts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(pickupStartAt);
  const localDate = `${dateParts.find((part) => part.type === 'year')?.value}-${dateParts.find((part) => part.type === 'month')?.value}-${dateParts.find((part) => part.type === 'day')?.value}`;
  const pickupDate = new Date(`${localDate}T00:00:00+05:30`);
  const existing = {
    id: listingId,
    shopId,
    name: 'Fresh bread',
    description: 'Today’s bread',
    originalPrice: 300,
    discountedPrice: 150,
    availableQuantity: 3,
    reservedQuantity: 0,
    expiresAt: new Date(Date.now() + 8 * 60 * 60_000),
    pickupDate,
    pickupStartAt,
    pickupEndAt,
    ingredients: '',
    allergens: '',
    storageInstructions: '',
    collectionInstructions: '',
    estimatedWeightKg: 0.5,
    status: 'ACTIVE',
    category: { id: 'category-id', name: 'Bakery' },
    images: [],
  };
  const dto = Object.assign(new CreateListingDto(), {
    name: existing.name,
    description: existing.description,
    category: existing.category.name,
    originalPrice: existing.originalPrice,
    discountedPrice: existing.discountedPrice,
    quantity: existing.availableQuantity,
    expiresAt: existing.expiresAt.toISOString(),
    pickupDate: pickupDate.toISOString(),
    pickupStartAt: pickupStartAt.toISOString(),
    pickupEndAt: pickupEndAt.toISOString(),
    status: 'ACTIVE',
  });
  const serializedRecord = {
    ...existing,
    shop: {
      id: shopId,
      userId,
      name: 'Local Bakery',
      address: 'Central, Coimbatore',
      city: 'Coimbatore',
      district: 'Coimbatore',
      latitude: null,
      longitude: null,
      profile: null,
    },
    pickupSlots: [],
    images: [],
  };
  const pickupSlot = {
    findMany: jest.fn().mockResolvedValue([{ startsAt: pickupStartAt, endsAt: pickupEndAt }]),
    updateMany: jest.fn().mockResolvedValue({ count: 0 }),
    create: jest.fn().mockResolvedValue({ id: 'new-slot-id' }),
  };
  const tx = {
    foodListing: { update: jest.fn().mockResolvedValue({}) },
    pickupSlot,
  };
  const prisma = {
    shop: { findUnique: jest.fn().mockResolvedValue({ id: shopId, verificationStatus: 'VERIFIED' }) },
    foodListing: {
      findFirst: jest.fn()
        .mockResolvedValueOnce(existing)
        .mockResolvedValueOnce(serializedRecord),
    },
    listingCategory: { upsert: jest.fn().mockResolvedValue({ id: 'category-id' }) },
    $transaction: jest.fn((callback: (transaction: typeof tx) => unknown) => callback(tx)),
  };
  return { service: createService(prisma), prisma, tx, pickupSlot, userId, listingId, existing, dto };
}

describe('ListingsService.update pickup windows', () => {
  it('preserves the owner’s existing future window when the schedule is unchanged', async () => {
    const { service, prisma, pickupSlot, userId, listingId, dto } = updateFixture();

    await service.update({ id: userId, role: 'SHOP_OWNER' } as never, listingId, dto);

    expect(prisma.foodListing.findFirst).toHaveBeenNthCalledWith(1, expect.objectContaining({
      where: { id: listingId, shopId: 'shop-id', deletedAt: null },
    }));
    expect(pickupSlot.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        shopId: 'shop-id',
        listingId,
        active: true,
        startsAt: { gt: expect.any(Date) },
      }),
    }));
    expect(pickupSlot.updateMany).not.toHaveBeenCalled();
    expect(pickupSlot.create).not.toHaveBeenCalled();
  });

  it('replaces its future window when the owner changes the pickup schedule', async () => {
    const { service, pickupSlot, userId, listingId, dto, existing } = updateFixture();
    dto.pickupStartAt = new Date(existing.pickupStartAt.getTime() + 30 * 60_000).toISOString();
    dto.pickupEndAt = new Date(existing.pickupEndAt.getTime() + 30 * 60_000).toISOString();

    await service.update({ id: userId, role: 'SHOP_OWNER' } as never, listingId, dto);

    expect(pickupSlot.updateMany).toHaveBeenCalledWith({
      where: { shopId: 'shop-id', listingId, active: true },
      data: { active: false },
    });
    expect(pickupSlot.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        shopId: 'shop-id',
        listingId,
        startsAt: new Date(dto.pickupStartAt),
        endsAt: new Date(dto.pickupEndAt),
      }),
    });
  });

  it('recreates a missing future window for an unchanged active listing', async () => {
    const { service, pickupSlot, userId, listingId, dto } = updateFixture();
    pickupSlot.findMany.mockResolvedValue([]);

    await service.update({ id: userId, role: 'SHOP_OWNER' } as never, listingId, dto);

    expect(pickupSlot.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ shopId: 'shop-id', listingId }),
    });
    expect(pickupSlot.updateMany).not.toHaveBeenCalled();
  });

  it('does not edit a listing owned by another shop', async () => {
    const { service, prisma, tx, userId, listingId, dto } = updateFixture();
    prisma.shop.findUnique.mockResolvedValue({ id: 'different-shop-id', verificationStatus: 'VERIFIED' });
    prisma.foodListing.findFirst.mockReset().mockResolvedValue(null);

    await expect(service.update({ id: userId, role: 'SHOP_OWNER' } as never, listingId, dto))
      .rejects.toBeInstanceOf(NotFoundException);
    expect(tx.foodListing.update).not.toHaveBeenCalled();
    expect(tx.pickupSlot.create).not.toHaveBeenCalled();
  });

  it('rejects publishing a pickup window that has already started', async () => {
    const { service, userId, listingId, dto } = updateFixture();
    dto.pickupStartAt = new Date(Date.now() - 60_000).toISOString();
    dto.pickupEndAt = new Date(Date.now() + 60 * 60_000).toISOString();
    dto.expiresAt = new Date(Date.now() + 2 * 60 * 60_000).toISOString();

    await expect(service.update({ id: userId, role: 'SHOP_OWNER' } as never, listingId, dto))
      .rejects.toThrow('This listing’s pickup window has started or passed.');
  });

  it('rejects saving a draft with an already-started pickup window', async () => {
    const { service, userId, listingId, dto } = updateFixture();
    dto.status = ListingStatus.DRAFT;
    dto.pickupStartAt = new Date(Date.now() - 60_000).toISOString();

    await expect(service.update({ id: userId, role: 'SHOP_OWNER' } as never, listingId, dto))
      .rejects.toThrow('Update the pickup date and times to a future window');
  });

  it('rejects a pickup date that does not match the window in shop local time', async () => {
    const { service, userId, listingId, dto, existing } = updateFixture();
    dto.pickupDate = new Date(existing.pickupDate.getTime() - 86_400_000).toISOString();

    await expect(service.update({ id: userId, role: 'SHOP_OWNER' } as never, listingId, dto))
      .rejects.toThrow('Pickup date must match the pickup window');
  });

  it('rejects a pickup window that ends after the listing expiry', async () => {
    const { service, userId, listingId, dto, existing } = updateFixture();
    dto.expiresAt = new Date(existing.pickupEndAt.getTime() - 60_000).toISOString();

    await expect(service.update({ id: userId, role: 'SHOP_OWNER' } as never, listingId, dto))
      .rejects.toThrow('The pickup window must end before the listing expires.');
  });
});
