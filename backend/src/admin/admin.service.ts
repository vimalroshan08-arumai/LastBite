import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { ShopVerificationStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ShopVerificationDto } from './admin.dto';

@Injectable()
export class AdminService {
  constructor(private readonly prisma: PrismaService) {}

  verificationQueue() {
    return this.prisma.shop.findMany({
      where: { verificationStatus: ShopVerificationStatus.PENDING, deletedAt: null },
      include: {
        profile: { select: { logoUrl: true, openingHours: true } },
        user: { select: { email: true } },
      },
      orderBy: { createdAt: 'asc' },
    }).then((shops) => shops.map(({ profile, user, ...shop }) => ({
      ...shop,
      email: user.email,
      logoUrl: profile?.logoUrl ?? null,
      openingHours: profile?.openingHours ?? {},
    })));
  }

  async approveShop(adminId: string, shopId: string) {
    return this.decidePendingShop(adminId, shopId, ShopVerificationStatus.VERIFIED, null);
  }

  async rejectShop(adminId: string, shopId: string, reason: string) {
    const rejectionReason = reason.trim();
    if (!rejectionReason) throw new BadRequestException('A rejection reason is required.');
    if (rejectionReason.length > 500) throw new BadRequestException('Rejection reason must be 500 characters or fewer.');
    return this.decidePendingShop(adminId, shopId, ShopVerificationStatus.REJECTED, rejectionReason);
  }

  async setVerification(adminId: string, shopId: string, dto: ShopVerificationDto) {
    if (dto.status === ShopVerificationStatus.PENDING) {
      throw new BadRequestException('Verification status must be VERIFIED, REJECTED, or SUSPENDED.');
    }
    if (dto.status === ShopVerificationStatus.VERIFIED) return this.approveShop(adminId, shopId);
    if (dto.status === ShopVerificationStatus.REJECTED) {
      if (!dto.reason) throw new BadRequestException('A rejection reason is required.');
      return this.rejectShop(adminId, shopId, dto.reason);
    }
    if (dto.status !== ShopVerificationStatus.SUSPENDED) {
      throw new BadRequestException('This verification status cannot be set manually.');
    }
    const updated = await this.prisma.shop.update({
      where: { id: shopId, deletedAt: null },
      data: { verificationStatus: ShopVerificationStatus.SUSPENDED },
      select: { id: true, name: true, verificationStatus: true, rejectionReason: true },
    }).catch((error: unknown) => {
      if (this.isMissingRecord(error)) throw new NotFoundException('Shop was not found.');
      throw error;
    });
    await this.auditDecision(adminId, shopId, ShopVerificationStatus.SUSPENDED);
    return updated;
  }

  reports() {
    return this.prisma.report.findMany({
      include: {
        reporter: { select: { id: true, displayName: true, email: true } },
        listing: { select: { id: true, name: true, status: true } },
        reservation: { select: { id: true, publicId: true, status: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  users() {
    return this.prisma.user.findMany({
      where: { deletedAt: null },
      select: {
        id: true,
        email: true,
        displayName: true,
        phone: true,
        role: true,
        status: true,
        createdAt: true,
        shop: { select: { verificationStatus: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  private decidePendingShop(
    adminId: string,
    shopId: string,
    status: ShopVerificationStatus,
    rejectionReason: string | null,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const result = await tx.shop.updateMany({
        where: {
          id: shopId,
          deletedAt: null,
          verificationStatus: ShopVerificationStatus.PENDING,
        },
        data: { verificationStatus: status, rejectionReason },
      });
      if (result.count !== 1) {
        const shop = await tx.shop.findFirst({
          where: { id: shopId, deletedAt: null },
          select: { verificationStatus: true },
        });
        if (!shop) throw new NotFoundException('Shop was not found.');
        throw new ConflictException('Only a pending shop can be approved or rejected.');
      }
      await tx.auditLog.create({
        data: {
          actorId: adminId,
          action: status === ShopVerificationStatus.VERIFIED
            ? 'admin.shop_approved'
            : 'admin.shop_rejected',
          targetType: 'Shop',
          targetId: shopId,
          metadata: { status },
        },
      });
      return { id: shopId, verificationStatus: status, rejectionReason };
    });
  }

  private async auditDecision(adminId: string, shopId: string, status: ShopVerificationStatus) {
    await this.prisma.auditLog.create({
      data: {
        actorId: adminId,
        action: 'admin.shop_verification_updated',
        targetType: 'Shop',
        targetId: shopId,
        metadata: { status },
      },
    });
  }

  private isMissingRecord(error: unknown) {
    return typeof error === 'object'
      && error !== null
      && 'code' in error
      && (error as { code?: string }).code === 'P2025';
  }
}
