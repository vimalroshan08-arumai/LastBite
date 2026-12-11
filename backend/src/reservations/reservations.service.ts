import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ListingStatus,
  Prisma,
  ReservationStatus,
  ShopVerificationStatus,
  UserRole,
} from '@prisma/client';
import { createCipheriv, createDecipheriv, createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import type { AuthenticatedUser } from '../shared/auth.types';
import { PrismaService } from '../prisma/prisma.service';
import { OrderIssueDto, ReservationQueryDto } from './reservation.dto';

const RESERVATION_INCLUDE = {
  shopper: { select: { id: true, displayName: true, email: true, phone: true } },
  shop: { include: { user: { select: { id: true } }, profile: true } },
  pickupSlot: true,
  items: { include: { listing: { include: { images: { orderBy: { sortOrder: 'asc' as const } } } } } },
} satisfies Prisma.ReservationInclude;

type ReservationRecord = Prisma.ReservationGetPayload<{ include: typeof RESERVATION_INCLUDE }>;

@Injectable()
export class ReservationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  async create(user: AuthenticatedUser, listingId: string, pickupSlotId: string, quantity: number) {
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100) {
      throw new BadRequestException('Quantity must be between 1 and 100.');
    }
    const code = String(randomInt(100_000, 1_000_000));
    const codeHash = this.hashCode(code);
    const now = new Date();
    const holdMinutes = Number(this.config.get('RESERVATION_HOLD_MINUTES') || 20);
    const encryptionKey = this.encryptionKey();
    const reservation = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "FoodListing" WHERE id = ${listingId}::uuid FOR UPDATE`;
      await tx.$queryRaw`SELECT id FROM "PickupSlot" WHERE id = ${pickupSlotId}::uuid FOR UPDATE`;

      const listing = await tx.foodListing.findUnique({
        where: { id: listingId },
        include: { shop: true, category: true },
      });
      const slot = await tx.pickupSlot.findUnique({ where: { id: pickupSlotId } });
      if (!listing || listing.deletedAt || listing.status !== ListingStatus.ACTIVE) {
        throw new BadRequestException('This listing is not available for reservation.');
      }
      if (listing.expiresAt <= now || listing.availableQuantity - listing.reservedQuantity < quantity) {
        throw new BadRequestException('The requested quantity is no longer available.');
      }
      if (
        listing.shop.verificationStatus !== ShopVerificationStatus.VERIFIED
        || !slot
        || !slot.active
        || slot.shopId !== listing.shopId
        || slot.listingId !== listing.id
        || slot.startsAt <= now
        || slot.endsAt <= slot.startsAt
        || slot.endsAt > listing.expiresAt
        || slot.capacity <= slot.reservedCount
      ) {
        throw new BadRequestException('The selected pickup slot is not available.');
      }
      const expiresAt = new Date(Math.min(
        now.getTime() + holdMinutes * 60_000,
        slot.endsAt.getTime(),
      ));

      const originalUnitPrice = listing.originalPrice;
      const discountedUnitPrice = listing.discountedPrice;
      const totalPrice = discountedUnitPrice.mul(quantity);
      const totalSavings = originalUnitPrice.sub(discountedUnitPrice).mul(quantity);
      const created = await tx.reservation.create({
        data: {
          shopperId: user.id,
          shopId: listing.shopId,
          pickupSlotId: slot.id,
          status: ReservationStatus.RESERVED,
          collectionCodeHash: codeHash,
          collectionCodeEncrypted: this.encryptCode(code, encryptionKey),
          codeLast4: code.slice(-4),
          expiresAt,
          totalPrice,
          totalSavings,
          items: {
            create: {
              listingId: listing.id,
              listingName: listing.name,
              quantity,
              originalUnitPrice,
              discountedUnitPrice,
              estimatedWeightKg: listing.estimatedWeightKg,
            },
          },
        },
      });
      await tx.foodListing.update({
        where: { id: listing.id },
        data: { reservedQuantity: { increment: quantity } },
      });
      await tx.pickupSlot.update({
        where: { id: slot.id },
        data: { reservedCount: { increment: 1 } },
      });
      await tx.notification.create({
        data: {
          userId: user.id,
          type: 'RESERVATION_CONFIRMED',
          title: 'Reservation confirmed',
          message: `${listing.name} is held for your pickup.`,
          data: { reservationId: created.publicId },
        },
      });
      await tx.notification.create({
        data: {
          userId: listing.shop.userId,
          type: 'RESERVATION_CONFIRMED',
          title: 'New reservation',
          message: `${quantity} item${quantity === 1 ? '' : 's'} reserved from ${listing.name}.`,
          data: { reservationId: created.publicId },
        },
      });
      await tx.auditLog.create({
        data: {
          actorId: user.id,
          action: 'reservation.created',
          targetType: 'Reservation',
          targetId: created.publicId,
          metadata: { listingId, quantity },
        },
      });
      return tx.reservation.findUniqueOrThrow({
        where: { id: created.id },
        include: RESERVATION_INCLUDE,
      });
    });
    return this.serialize(reservation, code);
  }

  async listForShopper(user: AuthenticatedUser, query: ReservationQueryDto) {
    const where: Prisma.ReservationWhereInput = {
      shopperId: user.id,
      ...(query.status ? { status: query.status } : {}),
      ...(query.q
        ? {
            OR: [
              { publicId: { contains: query.q, mode: 'insensitive' } },
              { shop: { name: { contains: query.q, mode: 'insensitive' } } },
              { items: { some: { listingName: { contains: query.q, mode: 'insensitive' } } } },
            ],
          }
        : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.reservation.findMany({
        where,
        include: RESERVATION_INCLUDE,
        orderBy: { createdAt: 'desc' },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.reservation.count({ where }),
    ]);
    return {
      items: items.map((item) => this.serialize(item)),
      pagination: { page: query.page, limit: query.limit, total, totalPages: Math.ceil(total / query.limit) },
    };
  }

  async listForShop(user: AuthenticatedUser, query: ReservationQueryDto) {
    const shop = await this.prisma.shop.findUnique({ where: { userId: user.id }, select: { id: true } });
    if (!shop) throw new NotFoundException('Shop profile was not found.');
    const q = query.q?.trim();
    const codeSuffix = q?.replace(/\D/g, '').slice(-4);
    const where: Prisma.ReservationWhereInput = {
      shopId: shop.id,
      ...(query.status ? { status: query.status } : {}),
      ...(q
        ? {
            OR: [
              { publicId: { contains: q, mode: 'insensitive' } },
              ...(codeSuffix ? [{ codeLast4: { endsWith: codeSuffix } }] : []),
              { shopper: { displayName: { contains: q, mode: 'insensitive' } } },
              { shopper: { email: { contains: q, mode: 'insensitive' } } },
              { items: { some: { listingName: { contains: q, mode: 'insensitive' } } } },
            ],
          }
        : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.reservation.findMany({
        where,
        include: RESERVATION_INCLUDE,
        orderBy: { createdAt: 'desc' },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.reservation.count({ where }),
    ]);
    return {
      items: items.map((item) => this.serialize(item, undefined, true)),
      pagination: { page: query.page, limit: query.limit, total, totalPages: Math.ceil(total / query.limit) },
    };
  }

  async getOne(user: AuthenticatedUser, publicId: string) {
    const reservation = await this.prisma.reservation.findUnique({
      where: { publicId },
      include: RESERVATION_INCLUDE,
    });
    if (!reservation) throw new NotFoundException('Reservation was not found.');
    await this.assertOwner(reservation, user);
    const canBeCollected = (
      reservation.status === ReservationStatus.RESERVED
      || reservation.status === ReservationStatus.READY_FOR_PICKUP
    ) && reservation.expiresAt > new Date();
    const collectionCode = user.role === UserRole.SHOPPER && canBeCollected
      ? this.decryptCode(reservation.collectionCodeEncrypted)
      : undefined;
    return this.serialize(reservation, collectionCode, user.role === UserRole.SHOP_OWNER);
  }

  async cancel(user: AuthenticatedUser, publicId: string) {
    return this.transitionToCancelled(user, publicId, false);
  }

  async cancelByShop(user: AuthenticatedUser, publicId: string) {
    return this.transitionToCancelled(user, publicId, true);
  }

  async markReady(user: AuthenticatedUser, publicId: string) {
    const shop = await this.ownedShop(user.id);
    const reservation = await this.prisma.reservation.findUnique({
      where: { publicId },
      include: RESERVATION_INCLUDE,
    });
    if (!reservation || reservation.shopId !== shop.id) throw new NotFoundException('Reservation was not found.');
    if (reservation.status !== ReservationStatus.RESERVED || reservation.expiresAt <= new Date()) {
      throw new BadRequestException('Only a current reserved order can be marked ready.');
    }
    const updated = await this.prisma.$transaction(async (tx) => {
      const transitioned = await tx.reservation.updateMany({
        where: {
          id: reservation.id,
          status: ReservationStatus.RESERVED,
          expiresAt: { gt: new Date() },
        },
        data: {
          status: ReservationStatus.READY_FOR_PICKUP,
          readyAt: new Date(),
          ...(reservation.pickupSlot?.endsAt ? { expiresAt: reservation.pickupSlot.endsAt } : {}),
        },
      });
      if (!transitioned.count) throw new BadRequestException('This reservation is no longer ready to update.');
      await tx.notification.create({
        data: {
          userId: reservation.shopperId,
          type: 'ORDER_STATUS',
          title: 'Ready for pickup',
          message: `${reservation.items[0]?.listingName || 'Your order'} is ready at ${reservation.shop.name}.`,
          data: { reservationId: publicId },
        },
      });
      await tx.auditLog.create({
        data: {
          actorId: user.id,
          action: 'reservation.ready',
          targetType: 'Reservation',
          targetId: publicId,
        },
      });
      return tx.reservation.findUniqueOrThrow({
        where: { id: reservation.id },
        include: RESERVATION_INCLUDE,
      });
    });
    return this.serialize(updated, undefined, true);
  }

  async collect(user: AuthenticatedUser, publicId: string, code: string) {
    const shop = await this.ownedShop(user.id);
    const result = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Reservation" WHERE "publicId" = ${publicId} FOR UPDATE`;
      const reservation = await tx.reservation.findUnique({
        where: { publicId },
        include: RESERVATION_INCLUDE,
      });
      if (!reservation || reservation.shopId !== shop.id) throw new NotFoundException('Reservation was not found.');
      if (reservation.status !== ReservationStatus.READY_FOR_PICKUP || reservation.expiresAt <= new Date()) {
        throw new BadRequestException('Order must be marked ready before collection.');
      }
      const suppliedHash = this.hashCode(code);
      if (!this.safeEqual(suppliedHash, reservation.collectionCodeHash)) {
        throw new BadRequestException('Collection code is not valid.');
      }
      for (const item of [...reservation.items].sort((a, b) => a.listingId.localeCompare(b.listingId))) {
        await tx.$queryRaw`SELECT id FROM "FoodListing" WHERE id = ${item.listingId}::uuid FOR UPDATE`;
        await tx.foodListing.update({
          where: { id: item.listingId },
          data: {
            availableQuantity: { decrement: item.quantity },
            reservedQuantity: { decrement: item.quantity },
          },
        });
      }
      if (reservation.pickupSlotId) {
        await tx.pickupSlot.update({
          where: { id: reservation.pickupSlotId },
          data: { reservedCount: { decrement: 1 } },
        });
      }
      const collectedAt = new Date();
      const updated = await tx.reservation.update({
        where: { id: reservation.id },
        data: { status: ReservationStatus.COLLECTED, collectedAt },
        include: RESERVATION_INCLUDE,
      });
      const weight = reservation.items.reduce(
        (sum, item) => sum.add(item.estimatedWeightKg.mul(item.quantity)),
        new Prisma.Decimal(0),
      );
      const factor = new Prisma.Decimal(Number(this.config.get('IMPACT_CO2E_KG_PER_KG') || 0.62));
      await tx.impactRecord.create({
        data: {
          reservationId: reservation.id,
          userId: reservation.shopperId,
          shopId: reservation.shopId,
          foodWeightKg: weight,
          moneySaved: reservation.totalSavings,
          co2eAvoidedKg: weight.mul(factor),
          co2eFactorKgPerKg: factor,
        },
      });
      await tx.notification.create({
        data: {
          userId: reservation.shopperId,
          type: 'ORDER_STATUS',
          title: 'Collection confirmed',
          message: 'Your order has been collected. Your estimated impact was updated.',
          data: { reservationId: publicId },
        },
      });
      await tx.auditLog.create({
        data: {
          actorId: user.id,
          action: 'reservation.collected',
          targetType: 'Reservation',
          targetId: publicId,
        },
      });
      return updated;
    });
    return this.serialize(result, undefined, true);
  }

  async reportIssue(user: AuthenticatedUser, publicId: string, dto: OrderIssueDto) {
    const reservation = await this.prisma.reservation.findUnique({
      where: { publicId },
      select: { id: true, shopperId: true, shopId: true },
    });
    if (!reservation) throw new NotFoundException('Reservation was not found.');
    await this.assertOwner(reservation, user);
    return this.prisma.report.create({
      data: {
        reporterId: user.id,
        reservationId: reservation.id,
        reason: dto.reason.trim(),
        description: dto.description?.trim() || '',
      },
      select: { id: true, status: true, createdAt: true },
    });
  }

  async expireDueReservations() {
    const expired = await this.prisma.reservation.findMany({
      where: {
        status: { in: [ReservationStatus.RESERVED, ReservationStatus.READY_FOR_PICKUP] },
        expiresAt: { lte: new Date() },
      },
      select: { publicId: true },
      take: 100,
      orderBy: { expiresAt: 'asc' },
    });
    for (const item of expired) {
      await this.transitionExpired(item.publicId);
    }
    return expired.length;
  }

  async sendPickupReminders() {
    const now = new Date();
    const until = new Date(now.getTime() + 15 * 60_000);
    const reservations = await this.prisma.reservation.findMany({
      where: {
        status: { in: [ReservationStatus.RESERVED, ReservationStatus.READY_FOR_PICKUP] },
        pickupSlot: { startsAt: { gte: now, lte: until } },
      },
      include: {
        shopper: { select: { id: true } },
        shop: { select: { name: true, userId: true } },
        items: { select: { listingName: true } },
      },
      take: 500,
    });
    if (!reservations.length) return 0;
    const created = await this.prisma.notification.createMany({
      data: reservations.flatMap((reservation) => {
        const label = reservation.items[0]?.listingName || 'Your pickup';
        return [
          {
            userId: reservation.shopper.id,
            type: 'PICKUP_REMINDER' as const,
            title: 'Pickup window coming up',
            message: `${label} is ready to collect soon from ${reservation.shop.name}.`,
            data: { reservationId: reservation.publicId },
            idempotencyKey: `pickup-reminder:${reservation.id}:shopper`,
          },
          {
            userId: reservation.shop.userId,
            type: 'PICKUP_REMINDER' as const,
            title: 'Pickup window coming up',
            message: `A LastBite collection is scheduled soon for ${label}.`,
            data: { reservationId: reservation.publicId },
            idempotencyKey: `pickup-reminder:${reservation.id}:shop`,
          },
        ];
      }),
      skipDuplicates: true,
    });
    return created.count;
  }

  private async transitionToCancelled(user: AuthenticatedUser, publicId: string, byShop: boolean) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Reservation" WHERE "publicId" = ${publicId} FOR UPDATE`;
      const reservation = await tx.reservation.findUnique({
        where: { publicId },
        include: RESERVATION_INCLUDE,
      });
      if (!reservation) throw new NotFoundException('Reservation was not found.');
      await this.assertOwner(reservation, user);
      if (byShop && user.role !== UserRole.SHOP_OWNER) throw new ForbiddenException('Shop access is required.');
      if (!byShop && user.role !== UserRole.SHOPPER) throw new ForbiddenException('Shopper access is required.');
      if (
        reservation.status !== ReservationStatus.RESERVED
        || (reservation.pickupSlot?.startsAt && reservation.pickupSlot.startsAt <= new Date())
      ) {
        throw new BadRequestException('This reservation can no longer be cancelled.');
      }
      for (const item of [...reservation.items].sort((a, b) => a.listingId.localeCompare(b.listingId))) {
        await tx.$queryRaw`SELECT id FROM "FoodListing" WHERE id = ${item.listingId}::uuid FOR UPDATE`;
        await tx.foodListing.update({
          where: { id: item.listingId },
          data: { reservedQuantity: { decrement: item.quantity } },
        });
      }
      if (reservation.pickupSlotId) {
        await tx.pickupSlot.update({
          where: { id: reservation.pickupSlotId },
          data: { reservedCount: { decrement: 1 } },
        });
      }
      const updated = await tx.reservation.update({
        where: { id: reservation.id },
        data: { status: ReservationStatus.CANCELLED, cancelledAt: new Date() },
        include: RESERVATION_INCLUDE,
      });
      await tx.notification.create({
        data: {
          userId: byShop ? reservation.shopperId : reservation.shop.user.id,
          type: 'RESERVATION_CANCELLED',
          title: 'Reservation cancelled',
          message: `${reservation.items[0]?.listingName || 'A reservation'} was cancelled.`,
          data: { reservationId: publicId },
        },
      });
      await tx.auditLog.create({
        data: {
          actorId: user.id,
          action: 'reservation.cancelled',
          targetType: 'Reservation',
          targetId: publicId,
        },
      });
      return this.serialize(updated, undefined, byShop);
    });
  }

  private async transitionExpired(publicId: string) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Reservation" WHERE "publicId" = ${publicId} FOR UPDATE`;
      const reservation = await tx.reservation.findUnique({
        where: { publicId },
        include: RESERVATION_INCLUDE,
      });
      if (
        !reservation
        || (
          reservation.status !== ReservationStatus.RESERVED
          && reservation.status !== ReservationStatus.READY_FOR_PICKUP
        )
        || reservation.expiresAt > new Date()
      ) return false;
      for (const item of [...reservation.items].sort((a, b) => a.listingId.localeCompare(b.listingId))) {
        await tx.$queryRaw`SELECT id FROM "FoodListing" WHERE id = ${item.listingId}::uuid FOR UPDATE`;
        await tx.foodListing.update({
          where: { id: item.listingId },
          data: { reservedQuantity: { decrement: item.quantity } },
        });
      }
      if (reservation.pickupSlotId) {
        await tx.pickupSlot.update({
          where: { id: reservation.pickupSlotId },
          data: { reservedCount: { decrement: 1 } },
        });
      }
      await tx.reservation.update({
        where: { id: reservation.id },
        data: { status: ReservationStatus.EXPIRED },
      });
      await tx.notification.create({
        data: {
          userId: reservation.shopperId,
          type: 'RESERVATION_EXPIRED',
          title: 'Reservation expired',
          message: 'The hold on your reserved food has expired.',
          data: { reservationId: publicId },
        },
      });
      return true;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  private serialize(
    reservation: ReservationRecord,
    collectionCode?: string,
    shopView = false,
  ) {
    const firstItem = reservation.items[0];
    const firstImage = firstItem?.listing.images[0]?.publicUrl || '';
    const slot = reservation.pickupSlot;
    return {
      id: reservation.publicId,
      listingId: firstItem?.listingId,
      itemName: firstItem?.listingName ?? '',
      items: reservation.items.map((item) => ({
        listingId: item.listingId,
        itemName: item.listingName,
        quantity: item.quantity,
        originalPrice: Number(item.originalUnitPrice),
        price: Number(item.discountedUnitPrice),
        image: item.listing.images[0]?.publicUrl || '',
      })),
      shopId: reservation.shopId,
      shopName: reservation.shop.name,
      shopArea: reservation.shop.address.split(',')[0].trim(),
      district: reservation.shop.district || reservation.shop.city,
      shopperName: reservation.shopper.displayName,
      image: firstImage,
      quantity: reservation.items.reduce((sum, item) => sum + item.quantity, 0),
      price: Number(reservation.totalPrice),
      savings: Number(reservation.totalSavings),
      pickupWindow: slot
        ? `${formatDate(slot.startsAt)}, ${formatTime(slot.startsAt)}–${formatTime(slot.endsAt)}`
        : 'Pickup information unavailable',
      pickupSlotId: reservation.pickupSlotId,
      code: shopView ? `••${reservation.codeLast4}` : collectionCode ?? undefined,
      status: statusLabel(reservation.status),
      statusCode: reservation.status,
      expiresAt: reservation.expiresAt,
      createdAt: reservation.createdAt,
      collectedAt: reservation.collectedAt,
      readyAt: reservation.readyAt,
      cancelledAt: reservation.cancelledAt,
      timeline: [
        { status: 'RESERVED', at: reservation.createdAt },
        ...(reservation.status === ReservationStatus.READY_FOR_PICKUP
          || reservation.status === ReservationStatus.COLLECTED
          ? [{ status: 'READY_FOR_PICKUP', at: reservation.readyAt }]
          : []),
        ...(reservation.collectedAt ? [{ status: 'COLLECTED', at: reservation.collectedAt }] : []),
        ...(reservation.cancelledAt ? [{ status: 'CANCELLED', at: reservation.cancelledAt }] : []),
      ],
    };
  }

  private async assertOwner(
    reservation: { shopperId: string; shopId: string },
    user: AuthenticatedUser,
  ) {
    if (user.role === UserRole.SHOPPER && reservation.shopperId !== user.id) {
      throw new NotFoundException('Reservation was not found.');
    }
    if (user.role === UserRole.SHOP_OWNER) {
      await this.assertShopReservation(reservation.shopId, user.id);
    }
    if (user.role === UserRole.ADMIN) return;
  }

  private async assertShopReservation(shopId: string, userId: string) {
    const shop = await this.prisma.shop.findFirst({ where: { id: shopId, userId }, select: { id: true } });
    if (!shop) throw new NotFoundException('Reservation was not found.');
  }

  private async ownedShop(userId: string) {
    const shop = await this.prisma.shop.findUnique({ where: { userId } });
    if (!shop) throw new NotFoundException('Shop profile was not found.');
    return shop;
  }

  private hashCode(code: string) {
    return createHash('sha256').update(code).digest('hex');
  }

  private safeEqual(left: string, right: string) {
    const first = Buffer.from(left, 'hex');
    const second = Buffer.from(right, 'hex');
    return first.length === second.length && timingSafeEqual(first, second);
  }

  private encryptionKey() {
    return createHash('sha256')
      .update(this.config.getOrThrow<string>('COLLECTION_CODE_KEY'))
      .digest();
  }

  private encryptCode(code: string, key: Buffer) {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    const encrypted = Buffer.concat([cipher.update(code, 'utf8'), cipher.final()]);
    return `${iv.toString('base64url')}.${cipher.getAuthTag().toString('base64url')}.${encrypted.toString('base64url')}`;
  }

  private decryptCode(encrypted?: string | null) {
    if (!encrypted) return undefined;
    const [iv, authTag, ciphertext] = encrypted.split('.');
    const decipher = createDecipheriv('aes-256-gcm', this.encryptionKey(), Buffer.from(iv, 'base64url'));
    decipher.setAuthTag(Buffer.from(authTag, 'base64url'));
    return Buffer.concat([
      decipher.update(Buffer.from(ciphertext, 'base64url')),
      decipher.final(),
    ]).toString('utf8');
  }
}

function formatTime(date: Date) {
  return new Intl.DateTimeFormat('en-IN', {
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'Asia/Kolkata',
  }).format(date);
}

function formatDate(date: Date) {
  return new Intl.DateTimeFormat('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'Asia/Kolkata',
  }).format(date);
}

function statusLabel(status: ReservationStatus) {
  return ({
    RESERVED: 'Reserved',
    READY_FOR_PICKUP: 'Ready for Pickup',
    COLLECTED: 'Collected',
    CANCELLED: 'Cancelled',
    EXPIRED: 'Expired',
  })[status];
}
