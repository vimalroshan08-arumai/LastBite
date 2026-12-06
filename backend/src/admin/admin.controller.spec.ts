import 'reflect-metadata';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { UserRole } from '@prisma/client';
import * as request from 'supertest';
import { PrismaService } from '../prisma/prisma.service';
import { JwtAuthGuard } from '../shared/jwt-auth.guard';
import { RolesGuard } from '../shared/roles.guard';
import { AdminController } from './admin.controller';
import { AdminService } from './admin.service';

const ACCESS_SECRET = 'test-admin-access-secret-not-for-production-123';
const SHOP_ID = '7d1f6ccb-ceb8-4805-86aa-8d0794582037';

describe('AdminController authorization', () => {
  let app: INestApplication;
  let jwt: JwtService;
  const roles = new Map<string, UserRole>();
  const prisma = {
    user: {
      findUnique: jest.fn(async ({ where }: { where: { id: string } }) => {
        const role = roles.get(where.id);
        return role ? {
          id: where.id,
          role,
          email: `${role.toLowerCase()}@example.com`,
          displayName: role,
          status: 'ACTIVE',
        } : null;
      }),
    },
  };
  const admin = {
    analytics: jest.fn().mockResolvedValue({ summary: {} }),
    verificationQueue: jest.fn().mockResolvedValue([]),
    approveShop: jest.fn().mockResolvedValue({ id: SHOP_ID, verificationStatus: 'VERIFIED' }),
    rejectShop: jest.fn().mockResolvedValue({ id: SHOP_ID, verificationStatus: 'REJECTED' }),
    setVerification: jest.fn(),
    reports: jest.fn().mockResolvedValue([]),
    users: jest.fn().mockResolvedValue([]),
  } as unknown as AdminService;

  beforeEach(async () => {
    roles.clear();
    const moduleRef = await Test.createTestingModule({
      imports: [JwtModule.register({ secret: ACCESS_SECRET })],
      controllers: [AdminController],
      providers: [
        JwtAuthGuard,
        RolesGuard,
        { provide: ConfigService, useValue: { getOrThrow: () => ACCESS_SECRET } },
        { provide: PrismaService, useValue: prisma },
        { provide: AdminService, useValue: admin },
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }));
    jwt = moduleRef.get(JwtService);
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  async function token(userId: string, role: UserRole) {
    roles.set(userId, role);
    return jwt.signAsync({ sub: userId, role });
  }

  it('allows admins to view pending shops and make decisions', async () => {
    const authorization = `Bearer ${await token('admin-id', UserRole.ADMIN)}`;
    await request(app.getHttpServer())
      .get('/api/v1/admin/shops/pending')
      .set('Authorization', authorization)
      .expect(200);
    await request(app.getHttpServer())
      .get('/api/v1/admin/analytics?from=2026-12-01&to=2026-12-07')
      .set('Authorization', authorization)
      .expect(200);
    await request(app.getHttpServer())
      .patch(`/api/v1/admin/shops/${SHOP_ID}/approve`)
      .set('Authorization', authorization)
      .expect(200);
    await request(app.getHttpServer())
      .patch(`/api/v1/admin/shops/${SHOP_ID}/reject`)
      .set('Authorization', authorization)
      .send({ reason: 'Missing shop license' })
      .expect(200);
    await request(app.getHttpServer())
      .get('/api/v1/admin/users')
      .set('Authorization', authorization)
      .expect(200);
    await request(app.getHttpServer())
      .get('/api/v1/admin/reports')
      .set('Authorization', authorization)
      .expect(200);
    expect(admin.verificationQueue).toHaveBeenCalled();
    expect(admin.analytics).toHaveBeenCalledWith({ from: '2026-12-01', to: '2026-12-07' });
    expect(admin.approveShop).toHaveBeenCalledWith('admin-id', SHOP_ID);
    expect(admin.rejectShop).toHaveBeenCalledWith('admin-id', SHOP_ID, 'Missing shop license');
  });

  it.each([UserRole.SHOPPER, UserRole.SHOP_OWNER])('denies %s access to admin endpoints', async (role) => {
    const authorization = `Bearer ${await token(`${role}-id`, role)}`;
    await request(app.getHttpServer())
      .get('/api/v1/admin/shops/pending')
      .set('Authorization', authorization)
      .expect(403);
    await request(app.getHttpServer())
      .get('/api/v1/admin/analytics')
      .set('Authorization', authorization)
      .expect(403);
    await request(app.getHttpServer())
      .patch(`/api/v1/admin/shops/${SHOP_ID}/approve`)
      .set('Authorization', authorization)
      .expect(403);
  });

  it('requires authentication and rejects an invalid JWT', async () => {
    await request(app.getHttpServer()).get('/api/v1/admin/analytics').expect(401);
    await request(app.getHttpServer()).get('/api/v1/admin/users').expect(401);
    await request(app.getHttpServer())
      .get('/api/v1/admin/reports')
      .set('Authorization', 'Bearer invalid-token')
      .expect(401);
  });

  it('does not trust an ADMIN role claim that disagrees with the database role', async () => {
    roles.set('shopper-id', UserRole.SHOPPER);
    const forgedRoleToken = await jwt.signAsync({ sub: 'shopper-id', role: UserRole.ADMIN });
    await request(app.getHttpServer())
      .get('/api/v1/admin/shops/pending')
      .set('Authorization', `Bearer ${forgedRoleToken}`)
      .expect(401);
  });

  it('requires a rejection reason in the request body', async () => {
    const authorization = `Bearer ${await token('admin-id', UserRole.ADMIN)}`;
    await request(app.getHttpServer())
      .patch(`/api/v1/admin/shops/${SHOP_ID}/reject`)
      .set('Authorization', authorization)
      .send({})
      .expect(400);
  });
});
