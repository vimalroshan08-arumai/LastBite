import 'reflect-metadata';
import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import { ListingsService } from './listings.service';
import { ListingQueryDto } from './listing.dto';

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
    const moduleRef = await Test.createTestingModule({
      providers: [
        ListingsService,
        { provide: PrismaService, useValue: prisma },
        { provide: StorageService, useValue: { publicUrl: jest.fn() } },
        { provide: ConfigService, useValue: { get: jest.fn() } },
      ],
    }).compile();
    const service = moduleRef.get(ListingsService);
    const query = Object.assign(new ListingQueryDto(), {
      latitude: 11,
      longitude: 76,
      distanceKm: 1,
      page: 1,
      limit: 1,
    });

    const result = await service.list(query);

    expect(result.items.map((item) => item.id)).toEqual(['nearby']);
    expect(result.items[0].distance).toBeLessThan(1);
    expect(result.pagination).toEqual({ page: 1, limit: 1, total: 1, totalPages: 1 });
    expect(prisma.foodListing.findMany).toHaveBeenCalledWith(expect.objectContaining({ take: 1000, skip: 0 }));
    await moduleRef.close();
  });
});
