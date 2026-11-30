import { Injectable, NotFoundException } from '@nestjs/common';
import { AccountStatus, ShopVerificationStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ShopVerificationDto } from './admin.dto';

@Injectable()
export class AdminService {
  constructor(private readonly prisma: PrismaService) {}

  verificationQueue() {
    return this.prisma.shop.findMany({
      where: { verificationStatus: ShopVerificationStatus.PENDING, deletedAt: null },
      select: {
        id: true,
        name: true,
        ownerName: true,
        phone: true,
        address: true,
        city: true,
        category: true,
        verificationStatus: true,
        createdAt: true,
      },
      orderBy: { createdAt: 'asc' },
    });
  }

  async setVerification(adminId: string, shopId: string, dto: ShopVerificationDto) {
    if (dto.status === ShopVerificationStatus.PENDING) {
      throw new NotFoundException('Verification status must be VERIFIED, REJECTED, or SUSPENDED.');
    }
    const shop = await this.prisma.shop.update({
      where: { id: shopId },
      data: { verificationStatus: dto.status },
      select: { id: true, name: true, verificationStatus: true },
    }).catch((error: unknown) => {
      if (
        typeof error === 'object'
        && error !== null
        && 'code' in error
        && (error as { code?: string }).code === 'P2025'
      ) {
        throw new NotFoundException('Shop was not found.');
      }
      throw error;
    });
    await this.prisma.auditLog.create({
      data: {
        actorId: adminId,
        action: 'admin.shop_verification_updated',
        targetType: 'Shop',
        targetId: shopId,
        metadata: { status: dto.status },
      },
    });
    return shop;
  }

  reportedListings() {
    return this.prisma.report.findMany({
      where: { status: 'OPEN', listingId: { not: null } },
      include: {
        reporter: { select: { id: true, displayName: true, email: true } },
        listing: { select: { id: true, name: true, status: true } },
      },
      orderBy: { createdAt: 'asc' },
    });
  }

  userManagementStatus() {
    return {
      status: 'planned',
      message: 'User management actions are not enabled yet.',
      accountStatuses: Object.values(AccountStatus),
    };
  }
}
