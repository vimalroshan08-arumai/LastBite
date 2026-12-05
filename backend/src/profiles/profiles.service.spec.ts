import 'reflect-metadata';
import { Test } from '@nestjs/testing';
import { UserRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import { ProfilesService } from './profiles.service';

describe('ProfilesService.getShop', () => {
  it('returns the authenticated shop owner’s current verification status and rejection reason', async () => {
    const shop = {
      id: 'shop-id',
      userId: 'owner-id',
      verificationStatus: 'REJECTED',
      rejectionReason: 'Provide a current shop license.',
      profile: { openingHours: { daily: '9:00-17:00' } },
      user: { email: 'owner@example.com', displayName: 'Owner', imageUrl: null },
    };
    const prisma = { shop: { findUnique: jest.fn().mockResolvedValue(shop) } };
    const moduleRef = await Test.createTestingModule({
      providers: [
        ProfilesService,
        { provide: PrismaService, useValue: prisma },
        { provide: StorageService, useValue: {} },
      ],
    }).compile();

    try {
      await expect(moduleRef.get(ProfilesService).getShop({
        id: 'owner-id',
        role: UserRole.SHOP_OWNER,
        email: 'owner@example.com',
        displayName: 'Owner',
      })).resolves.toMatchObject({
        verificationStatus: 'REJECTED',
        rejectionReason: 'Provide a current shop license.',
      });
      expect(prisma.shop.findUnique).toHaveBeenCalledWith(expect.objectContaining({
        where: { userId: 'owner-id' },
      }));
    } finally {
      await moduleRef.close();
    }
  });
});
