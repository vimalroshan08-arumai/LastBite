import {
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { OAuth2Client } from 'google-auth-library';
import { AccountStatus, Prisma, UserRole } from '@prisma/client';
import { randomBytes, randomUUID, createHash } from 'node:crypto';
import * as bcrypt from 'bcryptjs';
import type { Request, Response } from 'express';
import { PrismaService } from '../prisma/prisma.service';
import type { AuthenticatedUser } from '../shared/auth.types';
import {
  ChangePasswordDto,
  ForgotPasswordDto,
  LoginDto,
  ResetPasswordDto,
  ShopRegistrationDto,
  ShopperRegistrationDto,
} from './auth.dto';

const REFRESH_COOKIE = 'lastbite_refresh';
const RESET_RESPONSE = { message: 'If that account exists, password reset instructions will be sent.' };

function hashOpaqueToken(token: string) {
  return createHash('sha256').update(token).digest('hex');
}

function getCookie(request: Request, name: string) {
  const prefix = `${name}=`;
  const cookie = request.headers.cookie?.split(';').map((part) => part.trim()).find((part) => part.startsWith(prefix));
  if (!cookie) return undefined;
  try {
    return decodeURIComponent(cookie.slice(prefix.length));
  } catch {
    return undefined;
  }
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
  ) {}

  async registerShopper(dto: ShopperRegistrationDto, request: Request, response: Response) {
    const email = dto.email.trim().toLowerCase();
    const passwordHash = await bcrypt.hash(dto.password, 12);
    try {
      const user = await this.prisma.user.create({
        data: {
          email,
          passwordHash,
          role: UserRole.SHOPPER,
          displayName: dto.fullName.trim(),
          phone: dto.phone.trim(),
          shopperProfile: { create: { city: dto.city.trim(), district: dto.city.trim() } },
        },
        select: { id: true, email: true, role: true, displayName: true },
      });
      await this.audit(user.id, 'auth.register', 'User', user.id, request);
      return this.startSession(user, response, true);
    } catch (error) {
      if (this.isEmailConflict(error)) throw new ConflictException('An account already uses this email address.');
      throw error;
    }
  }

  async registerShop(dto: ShopRegistrationDto, request: Request, response: Response) {
    const email = dto.email.trim().toLowerCase();
    const passwordHash = await bcrypt.hash(dto.password, 12);
    try {
      const user = await this.prisma.user.create({
        data: {
          email,
          passwordHash,
          role: UserRole.SHOP_OWNER,
          displayName: dto.ownerName.trim(),
          phone: dto.phone.trim(),
          shop: {
            create: {
              name: dto.shopName.trim(),
              ownerName: dto.ownerName.trim(),
              phone: dto.phone.trim(),
              address: dto.address.trim(),
              city: dto.city.trim(),
              district: dto.city.trim(),
              category: dto.category.trim(),
              verificationStatus: 'PENDING',
              profile: { create: { foodCategories: [dto.category.trim()] } },
            },
          },
        },
        select: { id: true, email: true, role: true, displayName: true },
      });
      await this.audit(user.id, 'auth.register_shop', 'User', user.id, request);
      return this.startSession(user, response, true);
    } catch (error) {
      if (this.isEmailConflict(error)) throw new ConflictException('An account already uses this email address.');
      throw error;
    }
  }

  async login(dto: LoginDto, request: Request, response: Response) {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email.trim().toLowerCase() },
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
    const valid = user
      ? await bcrypt.compare(dto.password, user.passwordHash)
      : await bcrypt.compare(dto.password, '$2b$12$C6UzMDM.H6dfI/f/IKcEe.1OUrZdo2oC6A7Yl4C3Vj8v4bM2a5xjG');
    const roleMatches = user?.role === dto.role;
    if (!user || !valid || !roleMatches || user.status !== AccountStatus.ACTIVE || user.deletedAt) {
      throw new UnauthorizedException('Email, password, or account type is incorrect.');
    }
    await this.audit(user.id, 'auth.login', 'User', user.id, request);
    return this.startSession(user, response, dto.remember);
  }

  async googleLogin(
    credential: string,
    role: 'SHOPPER' | 'SHOP_OWNER',
    request: Request,
    response: Response,
  ) {
    const identity = await this.verifyGoogleCredential(credential);
    const existing = await this.prisma.user.findUnique({
      where: { email: identity.email },
      select: {
        id: true, email: true, role: true, status: true, deletedAt: true,
        displayName: true, phone: true, emailVerifiedAt: true,
      },
    });
    if (existing) {
      if (existing.role !== role || existing.status !== AccountStatus.ACTIVE || existing.deletedAt) {
        throw new UnauthorizedException('This Google email cannot sign in with the selected account type.');
      }
      if (!existing.emailVerifiedAt) {
        await this.prisma.user.update({ where: { id: existing.id }, data: { emailVerifiedAt: identity.emailVerifiedAt } });
      }
      await this.audit(existing.id, 'auth.google_login', 'User', existing.id, request);
      return this.startSession(existing, response, true);
    }

    if (role === UserRole.SHOP_OWNER) {
      throw new ConflictException('Complete shop details to create your LastBite shop account.');
    }

    const user = await this.prisma.user.create({
      data: {
        email: identity.email,
        passwordHash: await bcrypt.hash(randomBytes(48).toString('base64url'), 12),
        role: UserRole.SHOPPER,
        displayName: identity.name,
        emailVerifiedAt: identity.emailVerifiedAt,
        shopperProfile: { create: { city: 'Coimbatore', district: 'Coimbatore' } },
      },
      select: { id: true, email: true, role: true, displayName: true, phone: true },
    });
    await this.audit(user.id, 'auth.google_register', 'User', user.id, request);
    return this.startSession(user, response, true);
  }

  async registerGoogleShop(
    credential: string,
    details: Pick<ShopRegistrationDto, 'shopName' | 'ownerName' | 'phone' | 'address' | 'city' | 'category'>,
    request: Request,
    response: Response,
  ) {
    const identity = await this.verifyGoogleCredential(credential);
    const existing = await this.prisma.user.findUnique({
      where: { email: identity.email },
      select: { id: true, role: true, status: true, deletedAt: true },
    });
    if (existing) {
      if (existing.role !== UserRole.SHOP_OWNER || existing.status !== AccountStatus.ACTIVE || existing.deletedAt) {
        throw new ConflictException('This Google email already belongs to another LastBite account type.');
      }
      throw new ConflictException('A LastBite account already uses this Google email. Sign in instead.');
    }

    try {
      const user = await this.prisma.user.create({
        data: {
          email: identity.email,
          passwordHash: await bcrypt.hash(randomBytes(48).toString('base64url'), 12),
          role: UserRole.SHOP_OWNER,
          displayName: details.ownerName.trim() || identity.name,
          phone: details.phone.trim(),
          emailVerifiedAt: identity.emailVerifiedAt,
          shop: {
            create: {
              name: details.shopName.trim(),
              ownerName: details.ownerName.trim() || identity.name,
              phone: details.phone.trim(),
              address: details.address.trim(),
              city: details.city.trim(),
              district: details.city.trim(),
              category: details.category.trim(),
              verificationStatus: 'PENDING',
              profile: { create: { foodCategories: [details.category.trim()] } },
            },
          },
        },
        select: { id: true, email: true, role: true, displayName: true, phone: true },
      });
      await this.audit(user.id, 'auth.google_register_shop', 'User', user.id, request);
      return this.startSession(user, response, true);
    } catch (error) {
      if (this.isEmailConflict(error)) throw new ConflictException('A LastBite account already uses this Google email. Sign in instead.');
      throw error;
    }
  }

  private async verifyGoogleCredential(credential: string) {
    const clientId = this.config.get<string>('GOOGLE_CLIENT_ID')?.trim();
    if (!clientId) throw new UnauthorizedException('Google sign-in is not configured for LastBite.');
    try {
      const ticket = await new OAuth2Client(clientId).verifyIdToken({ idToken: credential, audience: clientId });
      const payload = ticket.getPayload();
      if (!payload?.email || payload.email_verified !== true || !payload.name) {
        throw new UnauthorizedException('Google must provide a verified email address and profile name.');
      }
      return {
        email: payload.email.trim().toLowerCase(),
        name: payload.name.trim().slice(0, 120),
        emailVerifiedAt: new Date(),
      };
    } catch (error) {
      if (error instanceof UnauthorizedException) throw error;
      throw new UnauthorizedException('Google sign-in could not verify this account. Please try again.');
    }
  }

  async demoLogin(accountType: 'shopper' | 'shop', request: Request, response: Response) {
    const isShop = accountType === 'shop';
    const email = isShop ? 'demo.shop@localhost.test' : 'demo.shopper@localhost.test';
    const displayName = isShop ? 'Demo Shop' : 'Demo Shopper';
    const role = isShop ? UserRole.SHOP_OWNER : UserRole.SHOPPER;
    const passwordHash = await bcrypt.hash(randomBytes(32).toString('base64url'), 12);
    const user = await this.prisma.user.upsert({
      where: { email },
      create: {
        email,
        passwordHash,
        role,
        displayName,
      },
      update: {},
      select: {
        id: true,
        email: true,
        role: true,
        displayName: true,
        phone: true,
        status: true,
        deletedAt: true,
      },
    });

    if (
      user.role !== role
      || user.displayName !== displayName
      || user.status !== AccountStatus.ACTIVE
      || user.deletedAt
    ) {
      throw new ConflictException('The reserved local demo account is unavailable.');
    }

    if (isShop) {
      const shop = await this.prisma.shop.upsert({
        where: { userId: user.id },
        create: {
          userId: user.id,
          name: 'Demo Shop',
          ownerName: 'Demo Shop',
          phone: '0000000000',
          address: 'Local development demo account',
          city: 'Coimbatore',
          district: 'Coimbatore',
          category: 'Grocery',
        },
        update: {},
        select: { id: true, name: true, ownerName: true, deletedAt: true },
      });
      if (shop.name !== 'Demo Shop' || shop.ownerName !== 'Demo Shop' || shop.deletedAt) {
        throw new ConflictException('The reserved local demo shop is unavailable.');
      }
      await this.prisma.shopProfile.upsert({
        where: { shopId: shop.id },
        create: { shopId: shop.id, foodCategories: ['Grocery'] },
        update: {},
      });
    } else {
      await this.prisma.shopperProfile.upsert({
        where: { userId: user.id },
        create: { userId: user.id, city: 'Coimbatore', district: 'Coimbatore' },
        update: {},
      });
    }

    await this.audit(user.id, 'auth.demo_login', 'User', user.id, request);
    return this.startSession(user, response, true);
  }

  async refresh(request: Request, response: Response) {
    const rawToken = getCookie(request, REFRESH_COOKIE);
    if (!rawToken) throw new UnauthorizedException('A refresh session is required.');
    const tokenHash = hashOpaqueToken(rawToken);
    const stored = await this.prisma.refreshToken.findUnique({
      where: { tokenHash },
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
    if (!stored) {
      response.clearCookie(REFRESH_COOKIE, this.cookieOptions());
      throw new UnauthorizedException('The refresh session is invalid or expired.');
    }
    if (stored.revokedAt) {
      await this.prisma.refreshToken.updateMany({
        where: { familyId: stored.familyId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      response.clearCookie(REFRESH_COOKIE, this.cookieOptions());
      throw new UnauthorizedException('The refresh session has already been used.');
    }
    if (stored.expiresAt <= new Date() || stored.user.status !== AccountStatus.ACTIVE) {
      await this.prisma.refreshToken.update({ where: { id: stored.id }, data: { revokedAt: new Date() } });
      response.clearCookie(REFRESH_COOKIE, this.cookieOptions());
      throw new UnauthorizedException('The refresh session is invalid or expired.');
    }

    const replacement = randomBytes(48).toString('base64url');
    const replacementId = randomUUID();
    const remember = stored.expiresAt.getTime() - stored.createdAt.getTime() > 2 * 24 * 60 * 60 * 1000;
    const expiry = this.refreshExpiry(remember);
    try {
      await this.prisma.$transaction(async (tx) => {
        const result = await tx.refreshToken.updateMany({
          where: { id: stored.id, revokedAt: null },
          data: { revokedAt: new Date(), replacedBy: replacementId },
        });
        if (result.count !== 1) throw new UnauthorizedException('The refresh session has already been used.');
        await tx.refreshToken.create({
          data: {
            id: replacementId,
            userId: stored.userId,
            familyId: stored.familyId,
            tokenHash: hashOpaqueToken(replacement),
            expiresAt: expiry,
            userAgent: request.headers['user-agent']?.slice(0, 500),
          },
        });
      });
    } catch (error) {
      if (error instanceof UnauthorizedException) {
        response.clearCookie(REFRESH_COOKIE, this.cookieOptions());
      }
      throw error;
    }
    this.setRefreshCookie(response, replacement, expiry);
    return { ...(await this.accessResponse(stored.user)), user: this.publicUser(stored.user) };
  }

  async logout(request: Request, response: Response, user?: AuthenticatedUser) {
    const token = getCookie(request, REFRESH_COOKIE);
    response.clearCookie(REFRESH_COOKIE, this.cookieOptions());
    if (token) {
      await this.prisma.refreshToken.updateMany({
        where: { tokenHash: hashOpaqueToken(token), revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
    if (user) await this.audit(user.id, 'auth.logout', 'User', user.id, request);
    return { message: 'Signed out.' };
  }

  async forgotPassword(dto: ForgotPasswordDto) {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email.trim().toLowerCase() },
      select: { id: true, status: true },
    });
    if (!user || user.status !== AccountStatus.ACTIVE) return RESET_RESPONSE;

    const rawToken = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + Number(this.config.get('PASSWORD_RESET_MINUTES') || 30) * 60_000);
    await this.prisma.passwordResetToken.create({
      data: { userId: user.id, tokenHash: hashOpaqueToken(rawToken), expiresAt },
    });
    return process.env.NODE_ENV === 'production'
      ? RESET_RESPONSE
      : { ...RESET_RESPONSE, developmentResetToken: rawToken };
  }

  async resetPassword(dto: ResetPasswordDto) {
    const tokenHash = hashOpaqueToken(dto.token);
    const reset = await this.prisma.passwordResetToken.findUnique({ where: { tokenHash } });
    if (!reset || reset.usedAt || reset.expiresAt <= new Date()) {
      throw new UnauthorizedException('The password reset link is invalid or expired.');
    }
    const passwordHash = await bcrypt.hash(dto.password, 12);
    await this.prisma.$transaction(async (tx) => {
      const now = new Date();
      const claimed = await tx.passwordResetToken.updateMany({
        where: { id: reset.id, usedAt: null, expiresAt: { gt: now } },
        data: { usedAt: now },
      });
      if (claimed.count !== 1) {
        throw new UnauthorizedException('The password reset link is invalid or expired.');
      }
      await tx.user.update({ where: { id: reset.userId }, data: { passwordHash } });
      await tx.refreshToken.updateMany({
        where: { userId: reset.userId, revokedAt: null },
        data: { revokedAt: now },
      });
    });
    return { message: 'Password updated. Sign in with your new password.' };
  }

  async changePassword(user: AuthenticatedUser, dto: ChangePasswordDto) {
    const record = await this.prisma.user.findUnique({ where: { id: user.id } });
    if (!record || !(await bcrypt.compare(dto.currentPassword, record.passwordHash))) {
      throw new UnauthorizedException('Current password is incorrect.');
    }
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: user.id },
        data: { passwordHash: await bcrypt.hash(dto.newPassword, 12) },
      }),
      this.prisma.refreshToken.updateMany({
        where: { userId: user.id, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);
    return { message: 'Password changed. Sign in again on your other devices.' };
  }

  private async startSession(
    user: { id: string; email: string; role: UserRole; displayName: string },
    response: Response,
    remember: boolean,
  ) {
    const token = randomBytes(48).toString('base64url');
    const familyId = randomUUID();
    const expiresAt = this.refreshExpiry(remember);
    await this.prisma.refreshToken.create({
      data: {
        userId: user.id,
        familyId,
        tokenHash: hashOpaqueToken(token),
        expiresAt,
      },
    });
    this.setRefreshCookie(response, token, expiresAt);
    return { ...(await this.accessResponse(user)), user: this.publicUser(user) };
  }

  private async accessResponse(user: { id: string; role: UserRole }) {
    const accessToken = await this.jwt.signAsync(
      { sub: user.id, role: user.role },
      {
        secret: this.config.getOrThrow<string>('JWT_ACCESS_SECRET'),
        expiresIn: Number(this.config.get('ACCESS_TOKEN_SECONDS') || 900),
      },
    );
    return { accessToken, expiresIn: Number(this.config.get('ACCESS_TOKEN_SECONDS') || 900) };
  }

  private publicUser(user: {
    id: string;
    email: string;
    role: UserRole;
    displayName: string;
    phone?: string | null;
  }) {
    return {
      id: user.id,
      email: user.email,
      role: user.role,
      name: user.displayName,
      phone: user.phone ?? null,
    };
  }

  private refreshExpiry(remember: boolean) {
    const days = remember ? Number(this.config.get('REFRESH_TOKEN_DAYS') || 30) : 1;
    return new Date(Date.now() + days * 24 * 60 * 60_000);
  }

  private setRefreshCookie(response: Response, value: string, expires: Date) {
    response.cookie(REFRESH_COOKIE, value, {
      ...this.cookieOptions(),
      expires,
    });
  }

  private cookieOptions() {
    const sameSite = this.config.get<'none' | 'lax' | 'strict'>('COOKIE_SAME_SITE')
      || (process.env.NODE_ENV === 'production' ? 'none' : 'lax');
    return {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production' || sameSite === 'none',
      sameSite,
      path: '/api/v1/auth',
    };
  }

  private async audit(
    actorId: string,
    action: string,
    targetType: string,
    targetId: string,
    request: Request,
  ) {
    const requestId = request.headers['x-request-id'];
    await this.prisma.auditLog.create({
      data: {
        actorId,
        action,
        targetType,
        targetId,
        requestId: Array.isArray(requestId) ? requestId[0] : requestId,
        metadata: { ip: request.ip || 'unknown' } satisfies Prisma.InputJsonValue,
      },
    });
  }

  private isEmailConflict(error: unknown) {
    return typeof error === 'object'
      && error !== null
      && 'code' in error
      && (error as { code?: string }).code === 'P2002';
  }
}
