import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, UseGuards } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../shared/auth.types';
import { CurrentUser } from '../shared/current-user.decorator';
import { JwtAuthGuard } from '../shared/jwt-auth.guard';
import { Roles } from '../shared/roles.decorator';
import { RolesGuard } from '../shared/roles.guard';
import { AdminService } from './admin.service';
import { ShopVerificationDto } from './admin.dto';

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

  @Patch('shops/:shopId/verification')
  setVerification(
    @CurrentUser() user: AuthenticatedUser,
    @Param('shopId', ParseUUIDPipe) shopId: string,
    @Body() dto: ShopVerificationDto,
  ) {
    return this.admin.setVerification(user.id, shopId, dto);
  }

  @Get('reports')
  reports() {
    return this.admin.reportedListings();
  }

  @Get('users')
  users() {
    return this.admin.userManagementStatus();
  }
}
