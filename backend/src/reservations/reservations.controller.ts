import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../shared/auth.types';
import { CurrentUser } from '../shared/current-user.decorator';
import { JwtAuthGuard } from '../shared/jwt-auth.guard';
import { Roles } from '../shared/roles.decorator';
import { RolesGuard } from '../shared/roles.guard';
import {
  CollectionCodeDto,
  CreateReservationDto,
  OrderIssueDto,
  ReservationQueryDto,
} from './reservation.dto';
import { ReservationsService } from './reservations.service';

@ApiTags('reservations', 'orders')
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller(['reservations', 'orders'])
export class ReservationsController {
  constructor(private readonly reservations: ReservationsService) {}

  @Post()
  @Roles(UserRole.SHOPPER)
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateReservationDto,
  ) {
    return this.reservations.create(user, dto.listingId, dto.pickupSlotId, dto.quantity);
  }

  @Get()
  @Roles(UserRole.SHOPPER)
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ReservationQueryDto,
  ) {
    return this.reservations.listForShopper(user, query);
  }

  @Get('shop')
  @Roles(UserRole.SHOP_OWNER)
  listForShop(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ReservationQueryDto,
  ) {
    return this.reservations.listForShop(user, query);
  }

  @Post(':publicId/ready')
  @Roles(UserRole.SHOP_OWNER)
  markReady(
    @CurrentUser() user: AuthenticatedUser,
    @Param('publicId') publicId: string,
  ) {
    return this.reservations.markReady(user, publicId);
  }

  @Post(':publicId/collect')
  @Roles(UserRole.SHOP_OWNER)
  collect(
    @CurrentUser() user: AuthenticatedUser,
    @Param('publicId') publicId: string,
    @Body() dto: CollectionCodeDto,
  ) {
    return this.reservations.collect(user, publicId, dto.collectionCode);
  }

  @Post(':publicId/cancel')
  @Roles(UserRole.SHOPPER, UserRole.SHOP_OWNER)
  cancel(
    @CurrentUser() user: AuthenticatedUser,
    @Param('publicId') publicId: string,
  ) {
    return user.role === UserRole.SHOP_OWNER
      ? this.reservations.cancelByShop(user, publicId)
      : this.reservations.cancel(user, publicId);
  }

  @Post(':publicId/issues')
  @Roles(UserRole.SHOPPER)
  reportIssue(
    @CurrentUser() user: AuthenticatedUser,
    @Param('publicId') publicId: string,
    @Body() dto: OrderIssueDto,
  ) {
    return this.reservations.reportIssue(user, publicId, dto);
  }

  @Get(':publicId')
  getOne(
    @CurrentUser() user: AuthenticatedUser,
    @Param('publicId') publicId: string,
  ) {
    return this.reservations.getOne(user, publicId);
  }
}
