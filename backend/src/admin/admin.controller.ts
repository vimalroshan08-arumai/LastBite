import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Query, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { UserRole } from '@prisma/client';
import { ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../shared/auth.types';
import { CurrentUser } from '../shared/current-user.decorator';
import { JwtAuthGuard } from '../shared/jwt-auth.guard';
import { Roles } from '../shared/roles.decorator';
import { RolesGuard } from '../shared/roles.guard';
import { AdminService } from './admin.service';
import { AdminAnalyticsQueryDto, RejectShopDto, ShopVerificationDto } from './admin.dto';

@ApiTags('admin')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
@Controller('admin')
export class AdminController {
  constructor(private readonly admin: AdminService) {}

  @Get('verification-queue')
  verificationQueue() {
    return this.admin.verificationQueue();
  }

  @Get('analytics')
  analytics(@Query() query: AdminAnalyticsQueryDto) {
    return this.admin.analytics(query);
  }

  @Get('shops/pending')
  pendingShops() {
    return this.admin.verificationQueue();
  }

  @Patch('shops/:shopId/approve')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  approveShop(
    @CurrentUser() user: AuthenticatedUser,
    @Param('shopId', ParseUUIDPipe) shopId: string,
  ) {
    return this.admin.approveShop(user.id, shopId);
  }

  @Patch('shops/:shopId/reject')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  rejectShop(
    @CurrentUser() user: AuthenticatedUser,
    @Param('shopId', ParseUUIDPipe) shopId: string,
    @Body() dto: RejectShopDto,
  ) {
    return this.admin.rejectShop(user.id, shopId, dto.reason);
  }

  @Patch('shops/:shopId/verification')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  setVerification(
    @CurrentUser() user: AuthenticatedUser,
    @Param('shopId', ParseUUIDPipe) shopId: string,
    @Body() dto: ShopVerificationDto,
  ) {
    return this.admin.setVerification(user.id, shopId, dto);
  }

  @Get('reports')
  reports() {
    return this.admin.reports();
  }

  @Get('users')
  users() {
    return this.admin.users();
  }
}
