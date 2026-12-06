import 'reflect-metadata';
import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ShopVerificationStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AdminService } from './admin.service';

describe('AdminService shop verification', () => {
  const adminId = '20d1186a-7284-46da-9c2a-aec791f4db10';
  const shopId = '7d1f6ccb-ceb8-4805-86aa-8d0794582037';

  it('aggregates admin metrics and limits date-sensitive totals to the selected period', async () => {
    const day = new Date('2026-12-02T00:00:00.000Z');
    const prisma = {
      user: { count: jest.fn().mockResolvedValueOnce(12).mockResolvedValueOnce(4) },
      foodListing: {
        count: jest.fn().mockResolvedValueOnce(8).mockResolvedValueOnce(2).mockResolvedValueOnce(4),
        groupBy: jest.fn().mockResolvedValue([{ status: 'ACTIVE', _count: { _all: 5 } }]),
      },
      shop: {
        count: jest.fn().mockResolvedValue(3),
        findMany: jest.fn().mockResolvedValue([]),
      },
      reservation: {
        groupBy: jest.fn(),
        count: jest.fn()
          .mockResolvedValueOnce(8)
          .mockResolvedValueOnce(2)
          .mockResolvedValueOnce(1)
          .mockResolvedValueOnce(1),
        aggregate: jest.fn().mockResolvedValue({ _sum: { totalPrice: 1250 } }),
        findMany: jest.fn().mockResolvedValue([]),
      },
      impactRecord: {
        aggregate: jest.fn().mockResolvedValue({ _sum: { foodWeightKg: 4.5, co2eAvoidedKg: 2.79 } }),
      },
      favorite: { count: jest.fn().mockResolvedValue(6) },
      auditLog: { findMany: jest.fn().mockResolvedValue([]) },
      $queryRaw: jest.fn()
        .mockResolvedValueOnce([{ day, count: 8 }])
        .mockResolvedValueOnce([{ day, count: 2 }])
        .mockResolvedValueOnce([{ day, total: 1250 }]),
    };
    const moduleRef = await Test.createTestingModule({
      providers: [AdminService, { provide: PrismaService, useValue: prisma }],
    }).compile();

    try {
      const result = await moduleRef.get(AdminService).analytics({
        from: '2026-12-01',
        to: '2026-12-03',
        shop: ' Central ',
        listing: ' Bread ',
        status: 'COLLECTED',
      });
      expect(result.period).toEqual({ from: '2026-12-01', to: '2026-12-03' });
      expect(result.summary).toMatchObject({
        shoppers: 12,
        shopAccounts: 4,
        activeListings: 8,
        listingsNearingExpiry: 2,
        shopsAwaitingVerification: 3,
        reservations: { created: 8, completed: 2, cancelled: 1, expired: 1 },
        completedPickups: 2,
        foodRescuedKg: 4.5,
        co2eAvoidedKg: 2.79,
        estimatedOrderValue: 1250,
        favoritesAdded: 6,
      });
      expect(result.listingOperations).toMatchObject({
        createdInPeriod: 5,
        lastUpdatedInPeriod: 4,
        currentStatuses: { ACTIVE: 5 },
      });
      expect(result.trends).toHaveLength(3);
      expect(result.trends[1]).toMatchObject({
        date: '2026-12-02',
        reservations: 8,
        completedPickups: 2,
        estimatedOrderValue: 1250,
      });
      expect(result.shopperActivity.listingViews).toBeNull();
      expect(prisma.impactRecord.aggregate).toHaveBeenCalledWith(expect.objectContaining({
        where: { createdAt: { gte: new Date('2026-12-01T00:00:00.000Z'), lt: new Date('2026-12-04T00:00:00.000Z') } },
      }));
      expect(prisma.reservation.findMany).toHaveBeenCalledWith(expect.objectContaining({
        where: expect.objectContaining({
          status: 'COLLECTED',
          shop: { is: { name: { contains: 'Central', mode: 'insensitive' } } },
          items: { some: { listingName: { contains: 'Bread', mode: 'insensitive' } } },
        }),
      }));
    } finally {
      await moduleRef.close();
    }
  });

  it('rejects incomplete or excessively large analytics date ranges', async () => {
    const moduleRef = await Test.createTestingModule({
      providers: [AdminService, { provide: PrismaService, useValue: {} }],
    }).compile();
    try {
      const service = moduleRef.get(AdminService);
      await expect(service.analytics({ from: '2026-12-01' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.analytics({ from: '2025-01-01', to: '2026-12-31' })).rejects.toBeInstanceOf(BadRequestException);
    } finally {
      await moduleRef.close();
    }
  });

  it('returns pending shops with owner email, logo and opening hours', async () => {
    const prisma = {
      shop: {
        findMany: jest.fn().mockResolvedValue([{
          id: shopId,
          name: 'Local Bakery',
          ownerName: 'Owner',
          phone: '1234567890',
          address: 'Central',
          city: 'Coimbatore',
          district: 'Coimbatore',
          category: 'Bakery',
          verificationStatus: ShopVerificationStatus.PENDING,
          createdAt: new Date('2026-12-01T10:00:00Z'),
          profile: { logoUrl: 'https://storage.example/logo.png', openingHours: { daily: '9:00-17:00' } },
          user: { email: 'owner@example.com' },
        }]),
      },
    };
    const moduleRef = await Test.createTestingModule({
      providers: [AdminService, { provide: PrismaService, useValue: prisma }],
    }).compile();

    try {
      await expect(moduleRef.get(AdminService).verificationQueue()).resolves.toMatchObject([{
        id: shopId,
        email: 'owner@example.com',
        logoUrl: 'https://storage.example/logo.png',
        openingHours: { daily: '9:00-17:00' },
        verificationStatus: ShopVerificationStatus.PENDING,
      }]);
      expect(prisma.shop.findMany).toHaveBeenCalledWith(expect.objectContaining({
        where: { verificationStatus: ShopVerificationStatus.PENDING, deletedAt: null },
      }));
    } finally {
      await moduleRef.close();
    }
  });

  it('approves a pending shop and audits the decision atomically', async () => {
    const tx = {
      shop: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        findFirst: jest.fn(),
      },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
    };
    const prisma = {
      $transaction: jest.fn((callback: (transaction: typeof tx) => Promise<unknown>) => callback(tx)),
    };
    const moduleRef = await Test.createTestingModule({
      providers: [AdminService, { provide: PrismaService, useValue: prisma }],
    }).compile();

    try {
      await expect(moduleRef.get(AdminService).approveShop(adminId, shopId)).resolves.toEqual({
        id: shopId,
        verificationStatus: ShopVerificationStatus.VERIFIED,
        rejectionReason: null,
      });
      expect(tx.shop.updateMany).toHaveBeenCalledWith({
        where: { id: shopId, deletedAt: null, verificationStatus: ShopVerificationStatus.PENDING },
        data: { verificationStatus: ShopVerificationStatus.VERIFIED, rejectionReason: null },
      });
      expect(tx.auditLog.create).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.objectContaining({ actorId: adminId, action: 'admin.shop_approved', targetId: shopId }),
      }));
    } finally {
      await moduleRef.close();
    }
  });

  it('rejects a pending shop with a trimmed reason and audits the decision', async () => {
    const tx = {
      shop: { updateMany: jest.fn().mockResolvedValue({ count: 1 }), findFirst: jest.fn() },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
    };
    const prisma = {
      $transaction: jest.fn((callback: (transaction: typeof tx) => Promise<unknown>) => callback(tx)),
    };
    const moduleRef = await Test.createTestingModule({
      providers: [AdminService, { provide: PrismaService, useValue: prisma }],
    }).compile();

    try {
      await expect(moduleRef.get(AdminService).rejectShop(adminId, shopId, '  Missing shop license  ')).resolves.toEqual({
        id: shopId,
        verificationStatus: ShopVerificationStatus.REJECTED,
        rejectionReason: 'Missing shop license',
      });
      expect(tx.shop.updateMany).toHaveBeenCalledWith(expect.objectContaining({
        data: { verificationStatus: ShopVerificationStatus.REJECTED, rejectionReason: 'Missing shop license' },
      }));
      expect(tx.auditLog.create).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.objectContaining({ action: 'admin.shop_rejected', targetId: shopId }),
      }));
    } finally {
      await moduleRef.close();
    }
  });

  it('requires a non-empty rejection reason', async () => {
    const moduleRef = await Test.createTestingModule({
      providers: [AdminService, { provide: PrismaService, useValue: {} }],
    }).compile();
    try {
      await expect(moduleRef.get(AdminService).rejectShop(adminId, shopId, '  '))
        .rejects.toBeInstanceOf(BadRequestException);
    } finally {
      await moduleRef.close();
    }
  });

  it('returns not found for a nonexistent shop', async () => {
    const tx = {
      shop: {
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
        findFirst: jest.fn().mockResolvedValue(null),
      },
      auditLog: { create: jest.fn() },
    };
    const prisma = {
      $transaction: jest.fn((callback: (transaction: typeof tx) => Promise<unknown>) => callback(tx)),
    };
    const moduleRef = await Test.createTestingModule({
      providers: [AdminService, { provide: PrismaService, useValue: prisma }],
    }).compile();

    try {
      await expect(moduleRef.get(AdminService).approveShop(adminId, shopId))
        .rejects.toBeInstanceOf(NotFoundException);
      expect(tx.auditLog.create).not.toHaveBeenCalled();
    } finally {
      await moduleRef.close();
    }
  });

  it('returns conflict for a duplicate approval', async () => {
    const tx = {
      shop: {
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
        findFirst: jest.fn().mockResolvedValue({ verificationStatus: ShopVerificationStatus.VERIFIED }),
      },
      auditLog: { create: jest.fn() },
    };
    const prisma = {
      $transaction: jest.fn((callback: (transaction: typeof tx) => Promise<unknown>) => callback(tx)),
    };
    const moduleRef = await Test.createTestingModule({
      providers: [AdminService, { provide: PrismaService, useValue: prisma }],
    }).compile();

    try {
      await expect(moduleRef.get(AdminService).approveShop(adminId, shopId))
        .rejects.toBeInstanceOf(ConflictException);
      expect(tx.auditLog.create).not.toHaveBeenCalled();
    } finally {
      await moduleRef.close();
    }
  });
});
