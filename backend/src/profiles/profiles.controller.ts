import { Body, Controller, Get, Patch, UseGuards } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { ApiTags } from '@nestjs/swagger';
import { AuthenticatedUser } from '../shared/auth.types';
import { CurrentUser } from '../shared/current-user.decorator';
import { JwtAuthGuard } from '../shared/jwt-auth.guard';
import { Roles } from '../shared/roles.decorator';
import { RolesGuard } from '../shared/roles.guard';
import { ProfilesService } from './profiles.service';
import { UpdateShopProfileDto, UpdateShopperProfileDto } from './profiles.dto';

@ApiTags('profiles')
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller()
export class ProfilesController {
  constructor(private readonly profiles: ProfilesService) {}

  @Get('shoppers/me')
  @Roles(UserRole.SHOPPER)
  getShopper(@CurrentUser() user: AuthenticatedUser) {
    return this.profiles.getShopper(user);
  }

  @Patch('shoppers/me')
  @Roles(UserRole.SHOPPER)
  updateShopper(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateShopperProfileDto,
  ) {
    return this.profiles.updateShopper(user, dto);
  }

  @Get('shops/me')
  @Roles(UserRole.SHOP_OWNER)
  getShop(@CurrentUser() user: AuthenticatedUser) {
    return this.profiles.getShop(user);
  }

  @Patch('shops/me')
  @Roles(UserRole.SHOP_OWNER)
  updateShop(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateShopProfileDto,
  ) {
    return this.profiles.updateShop(user, dto);
  }
}
