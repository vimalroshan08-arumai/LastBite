import { Controller, Delete, Get, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { ApiTags } from '@nestjs/swagger';
import { AuthenticatedUser } from '../shared/auth.types';
import { CurrentUser } from '../shared/current-user.decorator';
import { JwtAuthGuard } from '../shared/jwt-auth.guard';
import { Roles } from '../shared/roles.decorator';
import { RolesGuard } from '../shared/roles.guard';
import { ListingsService } from './listings.service';

@ApiTags('favorites')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.SHOPPER)
@Controller('favorites')
export class FavoritesController {
  constructor(private readonly listings: ListingsService) {}

  @Get()
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.listings.favoriteIds(user.id);
  }

  @Post(':listingId')
  add(
    @CurrentUser() user: AuthenticatedUser,
    @Param('listingId', ParseUUIDPipe) listingId: string,
  ) {
    return this.listings.addFavorite(user.id, listingId);
  }

  @Delete(':listingId')
  remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('listingId', ParseUUIDPipe) listingId: string,
  ) {
    return this.listings.removeFavorite(user.id, listingId);
  }
}
