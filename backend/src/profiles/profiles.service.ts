import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { AuthenticatedUser } from '../shared/auth.types';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import {
  ImageUploadDto,
  SaveProfileImageDto,
  UpdateShopProfileDto,
  UpdateShopperProfileDto,
} from './profiles.dto';

@Injectable()
export class ProfilesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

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
      imageUrl: record.imageUrl,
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
      include: { profile: true, user: { select: { email: true, displayName: true, imageUrl: true } } },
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

  async createShopperImageUploadUrl(user: AuthenticatedUser, dto: ImageUploadDto) {
    return this.storage.createUploadUrl('profiles', user.id, dto.contentType, dto.sizeBytes);
  }

  async setShopperImage(user: AuthenticatedUser, dto: SaveProfileImageDto) {
    await this.storage.validateUploadedObject('profiles', user.id, dto.key, dto.contentType, dto.sizeBytes);
    const previous = await this.prisma.user.findUnique({
      where: { id: user.id },
      select: { imageStorageKey: true },
    });
    const updated = await this.prisma.user.update({
      where: { id: user.id },
      data: { imageUrl: this.storage.publicUrl(dto.key), imageStorageKey: dto.key },
      select: { imageStorageKey: true },
    });
    if (previous?.imageStorageKey && previous.imageStorageKey !== updated.imageStorageKey) {
      await this.storage.deleteObject(previous.imageStorageKey);
    }
    return this.getShopper(user);
  }

  async deleteShopperImage(user: AuthenticatedUser) {
    const previous = await this.prisma.user.findUnique({
      where: { id: user.id },
      select: { imageStorageKey: true },
    });
    await this.prisma.user.update({
      where: { id: user.id },
      data: { imageUrl: null, imageStorageKey: null },
    });
    if (previous?.imageStorageKey) await this.storage.deleteObject(previous.imageStorageKey);
    return this.getShopper(user);
  }

  async createShopLogoUploadUrl(user: AuthenticatedUser, dto: ImageUploadDto) {
    const shop = await this.prisma.shop.findUnique({
      where: { userId: user.id },
      select: { id: true },
    });
    if (!shop) throw new NotFoundException('Shop profile was not found.');
    return this.storage.createUploadUrl('shops', shop.id, dto.contentType, dto.sizeBytes);
  }

  async setShopLogo(user: AuthenticatedUser, dto: SaveProfileImageDto) {
    const shop = await this.prisma.shop.findUnique({
      where: { userId: user.id },
      include: { profile: { select: { logoStorageKey: true } } },
    });
    if (!shop) throw new NotFoundException('Shop profile was not found.');
    await this.storage.validateUploadedObject('shops', shop.id, dto.key, dto.contentType, dto.sizeBytes);
    await this.prisma.shopProfile.upsert({
      where: { shopId: shop.id },
      create: {
        shopId: shop.id,
        logoUrl: this.storage.publicUrl(dto.key),
        logoStorageKey: dto.key,
      },
      update: {
        logoUrl: this.storage.publicUrl(dto.key),
        logoStorageKey: dto.key,
      },
    });
    const previousKey = shop.profile?.logoStorageKey;
    if (previousKey && previousKey !== dto.key) await this.storage.deleteObject(previousKey);
    return this.getShop(user);
  }

  async deleteShopLogo(user: AuthenticatedUser) {
    const shop = await this.prisma.shop.findUnique({
      where: { userId: user.id },
      include: { profile: { select: { logoStorageKey: true } } },
    });
    if (!shop) throw new NotFoundException('Shop profile was not found.');
    await this.prisma.shopProfile.upsert({
      where: { shopId: shop.id },
      create: { shopId: shop.id, logoUrl: null, logoStorageKey: null },
      update: { logoUrl: null, logoStorageKey: null },
    });
    if (shop.profile?.logoStorageKey) await this.storage.deleteObject(shop.profile.logoStorageKey);
    return this.getShop(user);
  }
}
