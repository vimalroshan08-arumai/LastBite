import 'reflect-metadata';
import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { AccountStatus, UserRole } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import type { Request, Response } from 'express';
import { PrismaService } from '../prisma/prisma.service';
import { AuthService } from './auth.service';

async function createAuthService(prisma: Record<string, unknown>) {
  const moduleRef = await Test.createTestingModule({
    providers: [
      AuthService,
      { provide: PrismaService, useValue: prisma },
      { provide: JwtService, useValue: { signAsync: jest.fn().mockResolvedValue('access-token') } },
      { provide: ConfigService, useValue: {
        get: jest.fn((key: string) => key === 'ACCESS_TOKEN_SECONDS' ? 900 : 30),
        getOrThrow: jest.fn().mockReturnValue('test-access-secret'),
      } },
    ],
  }).compile();
  return { service: moduleRef.get(AuthService), close: () => moduleRef.close() };
}

describe('AuthService.resetPassword', () => {
  it('does not change credentials when another request already consumed the reset token', async () => {
    const tx = {
      passwordResetToken: {
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
      user: { update: jest.fn() },
      refreshToken: { updateMany: jest.fn() },
    };
    const prisma = {
      passwordResetToken: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'reset-id',
          userId: 'user-id',
          usedAt: null,
          expiresAt: new Date(Date.now() + 60_000),
        }),
      },
      $transaction: jest.fn((callback: (transaction: typeof tx) => Promise<unknown>) => callback(tx)),
    };
    const moduleRef = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: PrismaService, useValue: prisma },
        { provide: JwtService, useValue: {} },
        { provide: ConfigService, useValue: {} },
      ],
    }).compile();
    const service = moduleRef.get(AuthService);

    await expect(service.resetPassword({
      token: 'r'.repeat(43),
      password: 'LocalTestPassword123!',
    })).rejects.toThrow('The password reset link is invalid or expired.');

    expect(tx.user.update).not.toHaveBeenCalled();
    expect(tx.refreshToken.updateMany).not.toHaveBeenCalled();
    await moduleRef.close();
  });
});

describe('AuthService registration and login', () => {
  const request = { headers: {}, ip: '127.0.0.1' } as unknown as Request;

  it('creates a shopper, hashes the password, and starts an HttpOnly refresh session', async () => {
    const user = {
      id: 'shopper-id',
      email: 'shopper@example.com',
      role: UserRole.SHOPPER,
      displayName: 'A Shopper',
    };
    const prisma = {
      user: { create: jest.fn().mockResolvedValue(user) },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
      refreshToken: { create: jest.fn().mockResolvedValue({}) },
    };
    const { service, close } = await createAuthService(prisma);
    const response = { cookie: jest.fn() } as unknown as Response;

    try {
      const result = await service.registerShopper({
        fullName: 'A Shopper',
        email: ' Shopper@Example.com ',
        phone: '1234567890',
        city: 'Coimbatore',
        password: 'LocalTestPassword123!',
      }, request, response);

      const createData = prisma.user.create.mock.calls[0][0].data;
      expect(createData.role).toBe(UserRole.SHOPPER);
      expect(createData.shopperProfile.create).toEqual({ city: 'Coimbatore', district: 'Coimbatore' });
      expect(await bcrypt.compare('LocalTestPassword123!', createData.passwordHash)).toBe(true);
      expect(result.user).toMatchObject({ id: user.id, role: UserRole.SHOPPER });
      expect(response.cookie).toHaveBeenCalledWith('lastbite_refresh', expect.any(String), expect.objectContaining({ httpOnly: true }));
    } finally {
      await close();
    }
  });

  it('creates a pending shop-owner account with its profile', async () => {
    const user = {
      id: 'shop-owner-id',
      email: 'owner@example.com',
      role: UserRole.SHOP_OWNER,
      displayName: 'Shop Owner',
    };
    const prisma = {
      user: { create: jest.fn().mockResolvedValue(user) },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
      refreshToken: { create: jest.fn().mockResolvedValue({}) },
    };
    const { service, close } = await createAuthService(prisma);
    const response = { cookie: jest.fn() } as unknown as Response;

    try {
      await service.registerShop({
        shopName: 'Local Bakery',
        ownerName: 'Shop Owner',
        email: 'owner@example.com',
        phone: '1234567890',
        address: '1 Market Street',
        city: 'Coimbatore',
        category: 'Bakery',
        password: 'LocalTestPassword123!',
      }, request, response);

      const createData = prisma.user.create.mock.calls[0][0].data;
      expect(createData.role).toBe(UserRole.SHOP_OWNER);
      expect(createData.shop.create.verificationStatus).toBe('PENDING');
      expect(createData.shop.create.profile.create.foodCategories).toEqual(['Bakery']);
    } finally {
      await close();
    }
  });

  it('reports an existing email as a registration conflict', async () => {
    const prisma = {
      user: { create: jest.fn().mockRejectedValue({ code: 'P2002' }) },
      auditLog: { create: jest.fn() },
      refreshToken: { create: jest.fn() },
    };
    const { service, close } = await createAuthService(prisma);
    const response = { cookie: jest.fn() } as unknown as Response;

    try {
      await expect(service.registerShopper({
        fullName: 'A Shopper',
        email: 'shopper@example.com',
        phone: '1234567890',
        city: 'Coimbatore',
        password: 'LocalTestPassword123!',
      }, request, response)).rejects.toThrow('An account already uses this email address.');
      expect(prisma.auditLog.create).not.toHaveBeenCalled();
    } finally {
      await close();
    }
  });

  it('authenticates a matching role and rejects invalid credentials', async () => {
    const passwordHash = await bcrypt.hash('LocalTestPassword123!', 4);
    const user = {
      id: 'shopper-id',
      email: 'shopper@example.com',
      role: UserRole.SHOPPER,
      status: AccountStatus.ACTIVE,
      deletedAt: null,
      displayName: 'A Shopper',
      passwordHash,
    };
    const prisma = {
      user: { findUnique: jest.fn().mockResolvedValue(user) },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
      refreshToken: { create: jest.fn().mockResolvedValue({}) },
    };
    const { service, close } = await createAuthService(prisma);
    const response = { cookie: jest.fn() } as unknown as Response;

    try {
      const result = await service.login({
        email: ' SHOPPER@example.com ',
        password: 'LocalTestPassword123!',
        role: 'SHOPPER',
        remember: false,
      }, request, response);
      expect(result.user).toMatchObject({ id: user.id, role: UserRole.SHOPPER });

      await expect(service.login({
        email: 'shopper@example.com',
        password: 'WrongPassword123!',
        role: 'SHOP_OWNER',
        remember: false,
      }, request, response)).rejects.toThrow('Email, password, or account type is incorrect.');

      const owner = {
        ...user,
        id: 'shop-owner-id',
        email: 'owner@example.com',
        role: UserRole.SHOP_OWNER,
        displayName: 'Shop Owner',
        passwordHash: await bcrypt.hash('LocalTestPassword123!', 4),
      };
      prisma.user.findUnique.mockResolvedValueOnce(owner);
      const ownerResult = await service.login({
        email: 'owner@example.com',
        password: 'LocalTestPassword123!',
        role: 'SHOP_OWNER',
        remember: false,
      }, request, response);
      expect(ownerResult.user).toMatchObject({ id: owner.id, role: UserRole.SHOP_OWNER });
    } finally {
      await close();
    }
  });
});
