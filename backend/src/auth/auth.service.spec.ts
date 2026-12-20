import 'reflect-metadata';
import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { OAuth2Client } from 'google-auth-library';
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
        get: jest.fn((key: string) => key === 'ACCESS_TOKEN_SECONDS' ? 900 : key === 'GOOGLE_CLIENT_ID' ? 'test-google-client-id' : 30),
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
      user: {
        create: jest.fn().mockResolvedValue(user),
        findUnique: jest.fn().mockResolvedValue(null),
      },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
      refreshToken: { create: jest.fn().mockResolvedValue({}) },
    };
    const { service, close } = await createAuthService(prisma);
    const response = { cookie: jest.fn() } as unknown as Response;

    try {
      const registration = Object.assign({
        fullName: 'A Shopper',
        email: ' Shopper@Example.com ',
        phone: '1234567890',
        city: 'Coimbatore',
        password: 'LocalTestPassword123!',
      }, { role: 'ADMIN' });
      const result = await service.registerShopper(registration, request, response);

      const createData = prisma.user.create.mock.calls[0][0].data;
      expect(createData.role).toBe(UserRole.SHOPPER);
      expect(createData.shopperProfile.create).toEqual({ city: 'Coimbatore', district: 'Coimbatore' });
      expect(await bcrypt.compare('LocalTestPassword123!', createData.passwordHash)).toBe(true);
      expect(result.user).toMatchObject({ id: user.id, role: UserRole.SHOPPER });
      expect(response.cookie).toHaveBeenCalledWith('lastbite_refresh', expect.any(String), expect.objectContaining({ httpOnly: true }));

      await expect(service.login({
        email: 'shopper@example.com',
        password: 'LocalTestPassword123!',
        role: 'ADMIN',
        remember: false,
      }, request, response)).rejects.toThrow('Email, password, or account type is incorrect.');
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
      expect(prisma.user.findUnique).toHaveBeenNthCalledWith(1, {
        where: { email: 'shopper@example.com' },
        select: {
          id: true,
          email: true,
          passwordHash: true,
          role: true,
          status: true,
          deletedAt: true,
          displayName: true,
          phone: true,
        },
      });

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

      const admin = {
        ...user,
        id: 'admin-id',
        email: 'admin@example.com',
        role: UserRole.ADMIN,
        displayName: 'Administrator',
        passwordHash: await bcrypt.hash('LocalTestPassword123!', 4),
      };
      prisma.user.findUnique.mockResolvedValueOnce(admin);
      const adminResult = await service.login({
        email: 'admin@example.com',
        password: 'LocalTestPassword123!',
        role: 'ADMIN',
        remember: false,
      }, request, response);
      expect(adminResult.user).toMatchObject({ id: admin.id, role: UserRole.ADMIN });
    } finally {
      await close();
    }
  });
});

describe('AuthService Google OAuth', () => {
  const request = { headers: {}, ip: '127.0.0.1' } as unknown as Request;
  const identity = {
    email: 'google@example.com',
    email_verified: true,
    name: 'Google User',
    sub: 'google-subject-id',
    iss: 'https://accounts.google.com',
    aud: 'test-google-client-id',
    exp: String(Math.floor(Date.now() / 1000) + 3600),
  };

  afterEach(() => jest.restoreAllMocks());

  it('validates the Google audience and creates a verified shopper account', async () => {
    const verify = jest.spyOn(OAuth2Client.prototype, 'verifyIdToken').mockResolvedValue({
      getPayload: () => identity,
    } as never);
    const user = {
      id: 'google-shopper-id', email: identity.email, role: UserRole.SHOPPER,
      displayName: identity.name, phone: null,
    };
    const prisma = {
      user: { findUnique: jest.fn().mockResolvedValue(null), create: jest.fn().mockResolvedValue(user) },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
      refreshToken: { create: jest.fn().mockResolvedValue({}) },
    };
    const { service, close } = await createAuthService(prisma);
    const response = { cookie: jest.fn() } as unknown as Response;
    try {
      const result = await service.googleLogin('signed-google-id-token', UserRole.SHOPPER, request, response);
      expect(verify).toHaveBeenCalledWith({ idToken: 'signed-google-id-token', audience: 'test-google-client-id' });
      expect(prisma.user.create).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.objectContaining({
          email: identity.email,
          role: UserRole.SHOPPER,
          emailVerifiedAt: expect.any(Date),
          shopperProfile: { create: { city: 'Coimbatore', district: 'Coimbatore' } },
        }),
      }));
      expect(result.user).toMatchObject({ email: identity.email, role: UserRole.SHOPPER });
    } finally {
      await close();
    }
  });

  it('rejects an unverified Google email before creating an account', async () => {
    jest.spyOn(OAuth2Client.prototype, 'verifyIdToken').mockResolvedValue({
      getPayload: () => ({ ...identity, email_verified: false }),
    } as never);
    const prisma = { user: { findUnique: jest.fn(), create: jest.fn() } };
    const { service, close } = await createAuthService(prisma);
    try {
      await expect(service.googleLogin('invalid-token', UserRole.SHOPPER, request, {} as Response))
        .rejects.toThrow('Google must provide a verified email address and profile name.');
      expect(prisma.user.create).not.toHaveBeenCalled();
    } finally {
      await close();
    }
  });

  it('requires shop details before creating a new shop-owner account', async () => {
    jest.spyOn(OAuth2Client.prototype, 'verifyIdToken').mockResolvedValue({
      getPayload: () => identity,
    } as never);
    const prisma = { user: { findUnique: jest.fn().mockResolvedValue(null), create: jest.fn() } };
    const { service, close } = await createAuthService(prisma);
    try {
      await expect(service.googleLogin('signed-google-id-token', UserRole.SHOP_OWNER, request, {} as Response))
        .rejects.toThrow('Complete shop details to create your LastBite shop account.');
      expect(prisma.user.create).not.toHaveBeenCalled();
    } finally {
      await close();
    }
  });

  it('creates a verified pending shop owner from Google after collecting shop details', async () => {
    jest.spyOn(OAuth2Client.prototype, 'verifyIdToken').mockResolvedValue({
      getPayload: () => identity,
    } as never);
    const user = {
      id: 'google-shop-id', email: identity.email, role: UserRole.SHOP_OWNER,
      displayName: 'Shop Owner', phone: '9876543210',
    };
    const prisma = {
      user: { findUnique: jest.fn().mockResolvedValue(null), create: jest.fn().mockResolvedValue(user) },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
      refreshToken: { create: jest.fn().mockResolvedValue({}) },
    };
    const { service, close } = await createAuthService(prisma);
    const response = { cookie: jest.fn() } as unknown as Response;
    try {
      const result = await service.registerGoogleShop('signed-google-id-token', {
        shopName: 'Green Basket', ownerName: 'Shop Owner', phone: '9876543210',
        address: 'Main Road', city: 'Coimbatore', category: 'Grocery',
      }, request, response);
      const createData = prisma.user.create.mock.calls[0][0].data;
      expect(createData).toMatchObject({ email: identity.email, role: UserRole.SHOP_OWNER, emailVerifiedAt: expect.any(Date) });
      expect(createData.shop.create).toMatchObject({
        name: 'Green Basket', verificationStatus: 'PENDING',
        profile: { create: { foodCategories: ['Grocery'] } },
      });
      expect(result.user).toMatchObject({ email: identity.email, role: UserRole.SHOP_OWNER });
    } finally {
      await close();
    }
  });

  it('signs in an existing active shop-owner account without changing its role', async () => {
    jest.spyOn(OAuth2Client.prototype, 'verifyIdToken').mockResolvedValue({
      getPayload: () => identity,
    } as never);
    const user = {
      id: 'existing-google-shop-id', email: identity.email, role: UserRole.SHOP_OWNER,
      status: AccountStatus.ACTIVE, deletedAt: null, displayName: 'Shop Owner',
      phone: '9876543210', emailVerifiedAt: new Date(),
    };
    const prisma = {
      user: { findUnique: jest.fn().mockResolvedValue(user), create: jest.fn(), update: jest.fn() },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
      refreshToken: { create: jest.fn().mockResolvedValue({}) },
    };
    const { service, close } = await createAuthService(prisma);
    const response = { cookie: jest.fn() } as unknown as Response;
    try {
      const result = await service.googleLogin('signed-google-id-token', UserRole.SHOP_OWNER, request, response);
      expect(prisma.user.create).not.toHaveBeenCalled();
      expect(prisma.user.update).not.toHaveBeenCalled();
      expect(result.user).toMatchObject({ id: user.id, role: UserRole.SHOP_OWNER });
    } finally {
      await close();
    }
  });
});

describe('AuthService.refresh', () => {
  it('returns the refreshed user while selecting only session-required account fields', async () => {
    const stored = {
      id: 'refresh-id',
      familyId: 'family-id',
      userId: 'shopper-id',
      createdAt: new Date(Date.now() - 60_000),
      expiresAt: new Date(Date.now() + 60_000),
      revokedAt: null,
      user: {
        id: 'shopper-id',
        email: 'shopper@example.com',
        role: UserRole.SHOPPER,
        displayName: 'A Shopper',
        phone: '1234567890',
        status: AccountStatus.ACTIVE,
      },
    };
    const transaction = {
      refreshToken: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        create: jest.fn().mockResolvedValue({}),
      },
    };
    const prisma = {
      refreshToken: { findUnique: jest.fn().mockResolvedValue(stored) },
      $transaction: jest.fn((callback: (tx: typeof transaction) => Promise<unknown>) => callback(transaction)),
    };
    const { service, close } = await createAuthService(prisma);
    const request = {
      headers: { cookie: 'lastbite_refresh=opaque-refresh-token' },
    } as unknown as Request;
    const response = {
      cookie: jest.fn(),
      clearCookie: jest.fn(),
    } as unknown as Response;

    try {
      const result = await service.refresh(request, response);

      expect(result.user).toMatchObject({ id: stored.user.id, email: stored.user.email });
      expect(prisma.refreshToken.findUnique).toHaveBeenCalledWith({
        where: { tokenHash: expect.any(String) },
        include: {
          user: {
            select: {
              id: true,
              email: true,
              role: true,
              displayName: true,
              phone: true,
              status: true,
            },
          },
        },
      });
      expect(response.cookie).toHaveBeenCalledWith(
        'lastbite_refresh',
        expect.any(String),
        expect.objectContaining({ httpOnly: true }),
      );
    } finally {
      await close();
    }
  });
});

describe('AuthService.logout', () => {
  it('clears the refresh cookie, revokes the stored token, and records the logout', async () => {
    const prisma = {
      refreshToken: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
    };
    const { service, close } = await createAuthService(prisma);
    const request = {
      headers: { cookie: 'lastbite_refresh=opaque-refresh-token' },
      ip: '127.0.0.1',
    } as unknown as Request;
    const response = { clearCookie: jest.fn() } as unknown as Response;

    try {
      await service.logout(request, response, {
        id: 'shopper-id',
        role: UserRole.SHOPPER,
        email: 'shopper@example.com',
        displayName: 'A Shopper',
      });

      expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith({
        where: { tokenHash: expect.any(String), revokedAt: null },
        data: { revokedAt: expect.any(Date) },
      });
      expect(response.clearCookie).toHaveBeenCalledWith(
        'lastbite_refresh',
        expect.objectContaining({ httpOnly: true, path: '/api/v1/auth' }),
      );
      expect(prisma.auditLog.create).toHaveBeenCalledTimes(1);
    } finally {
      await close();
    }
  });
});

describe('AuthService local demo login', () => {
  const request = { headers: {}, ip: '127.0.0.1' } as unknown as Request;

  it('creates or reuses the reserved shopper and starts a normal refresh session', async () => {
    const user = {
      id: 'demo-shopper-id',
      email: 'demo.shopper@localhost.test',
      role: UserRole.SHOPPER,
      displayName: 'Demo Shopper',
      phone: null,
      status: AccountStatus.ACTIVE,
      deletedAt: null,
    };
    const prisma = {
      user: { upsert: jest.fn().mockResolvedValue(user) },
      shopperProfile: { upsert: jest.fn().mockResolvedValue({}) },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
      refreshToken: { create: jest.fn().mockResolvedValue({}) },
    };
    const { service, close } = await createAuthService(prisma);
    const response = { cookie: jest.fn() } as unknown as Response;

    try {
      const result = await service.demoLogin('shopper', request, response);
      const userUpsert = prisma.user.upsert.mock.calls[0][0];

      expect(userUpsert.where).toEqual({ email: 'demo.shopper@localhost.test' });
      expect(userUpsert.create).toMatchObject({
        role: UserRole.SHOPPER,
        displayName: 'Demo Shopper',
      });
      expect(userUpsert.update).toEqual({});
      expect(prisma.shopperProfile.upsert).toHaveBeenCalledWith({
        where: { userId: user.id },
        create: { userId: user.id, city: 'Coimbatore', district: 'Coimbatore' },
        update: {},
      });
      expect(result.user).toMatchObject({ id: user.id, role: UserRole.SHOPPER });
      expect(response.cookie).toHaveBeenCalledWith('lastbite_refresh', expect.any(String), expect.objectContaining({ httpOnly: true }));
    } finally {
      await close();
    }
  });

  it('creates the shop profile for the reserved owner account', async () => {
    const user = {
      id: 'demo-shop-id',
      email: 'demo.shop@localhost.test',
      role: UserRole.SHOP_OWNER,
      displayName: 'Demo Shop',
      phone: null,
      status: AccountStatus.ACTIVE,
      deletedAt: null,
    };
    const prisma = {
      user: { upsert: jest.fn().mockResolvedValue(user) },
      shop: { upsert: jest.fn().mockResolvedValue({
        id: 'demo-shop-profile-id',
        name: 'Demo Shop',
        ownerName: 'Demo Shop',
        deletedAt: null,
      }) },
      shopProfile: { upsert: jest.fn().mockResolvedValue({}) },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
      refreshToken: { create: jest.fn().mockResolvedValue({}) },
    };
    const { service, close } = await createAuthService(prisma);
    const response = { cookie: jest.fn() } as unknown as Response;

    try {
      const result = await service.demoLogin('shop', request, response);
      expect(prisma.shopProfile.upsert).toHaveBeenCalledWith({
        where: { shopId: 'demo-shop-profile-id' },
        create: { shopId: 'demo-shop-profile-id', foodCategories: ['Grocery'] },
        update: {},
      });
      expect(result.user).toMatchObject({ id: user.id, role: UserRole.SHOP_OWNER });
    } finally {
      await close();
    }
  });

  it('does not issue a session if a reserved demo email belongs to another account', async () => {
    const prisma = {
      user: { upsert: jest.fn().mockResolvedValue({
        id: 'conflicting-id',
        email: 'demo.shopper@localhost.test',
        role: UserRole.SHOP_OWNER,
        displayName: 'Someone Else',
        phone: null,
        status: AccountStatus.ACTIVE,
        deletedAt: null,
      }) },
      refreshToken: { create: jest.fn() },
    };
    const { service, close } = await createAuthService(prisma);
    const response = { cookie: jest.fn() } as unknown as Response;

    try {
      await expect(service.demoLogin('shopper', request, response))
        .rejects.toThrow('The reserved local demo account is unavailable.');
      expect(prisma.refreshToken.create).not.toHaveBeenCalled();
      expect(response.cookie).not.toHaveBeenCalled();
    } finally {
      await close();
    }
  });
});
