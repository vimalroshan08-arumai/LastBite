import { Body, Controller, Delete, Get, Patch, Post, UseGuards } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { ApiTags } from '@nestjs/swagger';
import { AuthenticatedUser } from '../shared/auth.types';
import { CurrentUser } from '../shared/current-user.decorator';
import { JwtAuthGuard } from '../shared/jwt-auth.guard';
import { Roles } from '../shared/roles.decorator';
import { RolesGuard } from '../shared/roles.guard';
import { ProfilesService } from './profiles.service';
import {
  ImageUploadDto,
  SaveProfileImageDto,
  UpdateShopProfileDto,
  UpdateShopperProfileDto,
} from './profiles.dto';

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

  @Post('shoppers/me/image-upload-url')
  @Roles(UserRole.SHOPPER)
  shopperImageUploadUrl(@CurrentUser() user: AuthenticatedUser, @Body() dto: ImageUploadDto) {
    return this.profiles.createShopperImageUploadUrl(user, dto);
  }

  @Patch('shoppers/me/image')
  @Roles(UserRole.SHOPPER)
  setShopperImage(@CurrentUser() user: AuthenticatedUser, @Body() dto: SaveProfileImageDto) {
    return this.profiles.setShopperImage(user, dto);
  }

  @Delete('shoppers/me/image')
  @Roles(UserRole.SHOPPER)
  deleteShopperImage(@CurrentUser() user: AuthenticatedUser) {
    return this.profiles.deleteShopperImage(user);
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

  @Post('shops/me/logo-upload-url')
  @Roles(UserRole.SHOP_OWNER)
  shopLogoUploadUrl(@CurrentUser() user: AuthenticatedUser, @Body() dto: ImageUploadDto) {
    return this.profiles.createShopLogoUploadUrl(user, dto);
  }

  @Patch('shops/me/logo')
  @Roles(UserRole.SHOP_OWNER)
  setShopLogo(@CurrentUser() user: AuthenticatedUser, @Body() dto: SaveProfileImageDto) {
    return this.profiles.setShopLogo(user, dto);
  }

  @Delete('shops/me/logo')
  @Roles(UserRole.SHOP_OWNER)
  deleteShopLogo(@CurrentUser() user: AuthenticatedUser) {
    return this.profiles.deleteShopLogo(user);
  }
}
