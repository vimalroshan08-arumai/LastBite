import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { AuthenticatedUser } from '../shared/auth.types';
import { PrismaService } from '../prisma/prisma.service';
import { UpdateShopProfileDto, UpdateShopperProfileDto } from './profiles.dto';

@Injectable()
export class ProfilesService {
  constructor(private readonly prisma: PrismaService) {}

  async getShopper(user: AuthenticatedUser) {
    const record = await this.prisma.user.findUnique({
      where: { id: user.id },
      include: { shopperProfile: true },
    });
    if (!record?.shopperProfile) throw new NotFoundException('Shopper profile was not found.');
    return {
      id: record.id,
      name: record.displayName,
      email: record.email,
      phone: record.phone,
      role: record.role,
      ...record.shopperProfile,
    };
  }

  async updateShopper(user: AuthenticatedUser, dto: UpdateShopperProfileDto) {
    const { name, phone, ...profile } = dto;
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: user.id },
        data: {
          ...(name !== undefined ? { displayName: name.trim() } : {}),
          ...(phone !== undefined ? { phone: phone.trim() } : {}),
        },
      });
      await tx.shopperProfile.update({
        where: { userId: user.id },
        data: {
          ...(profile.city !== undefined ? { city: profile.city.trim() } : {}),
          ...(profile.district !== undefined ? { district: profile.district.trim() } : {}),
          ...(profile.latitude !== undefined ? { latitude: profile.latitude } : {}),
          ...(profile.longitude !== undefined ? { longitude: profile.longitude } : {}),
          ...(profile.maximumDistanceKm !== undefined ? { maximumDistanceKm: profile.maximumDistanceKm } : {}),
          ...(profile.foodPreferences !== undefined ? { foodPreferences: profile.foodPreferences } : {}),
          ...(profile.notificationPreferences !== undefined
            ? { notificationPreferences: profile.notificationPreferences as Prisma.InputJsonValue }
            : {}),
          ...(profile.pickupPreferences !== undefined
            ? { pickupPreferences: profile.pickupPreferences as Prisma.InputJsonValue }
            : {}),
          ...(profile.language !== undefined ? { language: profile.language } : {}),
          ...(profile.privacySettings !== undefined
            ? { privacySettings: profile.privacySettings as Prisma.InputJsonValue }
            : {}),
        },
      });
    });
    return this.getShopper(user);
  }

  async getShop(user: AuthenticatedUser) {
    const shop = await this.prisma.shop.findUnique({
      where: { userId: user.id },
      include: { profile: true, user: { select: { email: true, displayName: true } } },
    });
    if (!shop) throw new NotFoundException('Shop profile was not found.');
    return shop;
  }

  async updateShop(user: AuthenticatedUser, dto: UpdateShopProfileDto) {
    const shop = await this.prisma.shop.findUnique({ where: { userId: user.id }, select: { id: true } });
    if (!shop) throw new NotFoundException('Shop profile was not found.');
    const {
      shopName,
      ownerName,
      phone,
      address,
      city,
      openingHours,
      pickupInstructions,
      foodCategories,
      notificationPreferences,
    } = dto;
    await this.prisma.$transaction(async (tx) => {
      await tx.shop.update({
        where: { id: shop.id },
        data: {
          ...(shopName !== undefined ? { name: shopName.trim() } : {}),
          ...(ownerName !== undefined ? { ownerName: ownerName.trim() } : {}),
          ...(phone !== undefined ? { phone: phone.trim() } : {}),
          ...(address !== undefined ? { address: address.trim() } : {}),
          ...(city !== undefined ? { city: city.trim() } : {}),
        },
      });
      await tx.shopProfile.upsert({
        where: { shopId: shop.id },
        create: {
          shopId: shop.id,
          ...(openingHours ? { openingHours: openingHours as Prisma.InputJsonValue } : {}),
          ...(pickupInstructions ? { pickupInstructions } : {}),
          ...(foodCategories ? { foodCategories } : {}),
          ...(notificationPreferences
            ? { notificationPreferences: notificationPreferences as Prisma.InputJsonValue }
            : {}),
        },
        update: {
          ...(openingHours ? { openingHours: openingHours as Prisma.InputJsonValue } : {}),
          ...(pickupInstructions ? { pickupInstructions } : {}),
          ...(foodCategories ? { foodCategories } : {}),
          ...(notificationPreferences
            ? { notificationPreferences: notificationPreferences as Prisma.InputJsonValue }
            : {}),
        },
      });
    });
    return this.getShop(user);
  }
}
