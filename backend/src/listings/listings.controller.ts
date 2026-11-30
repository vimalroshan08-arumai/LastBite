import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { ApiTags } from '@nestjs/swagger';
import { AuthenticatedUser } from '../shared/auth.types';
import { CurrentUser } from '../shared/current-user.decorator';
import { JwtAuthGuard } from '../shared/jwt-auth.guard';
import { Public } from '../shared/public.decorator';
import { Roles } from '../shared/roles.decorator';
import { RolesGuard } from '../shared/roles.guard';
import {
  CreateListingDto,
  CreateUploadUrlDto,
  ListingOwnerQueryDto,
  ListingQueryDto,
  ListingReportDto,
  ListingStatusDto,
} from './listing.dto';
import { ListingsService } from './listings.service';

@ApiTags('listings')
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('listings')
export class ListingsController {
  constructor(private readonly listings: ListingsService) {}

  @Get()
  @Public()
  list(@Query() query: ListingQueryDto) {
    return this.listings.list(query);
  }

  @Get('categories')
  @Public()
  categories() {
    return this.listings.categories();
  }

  @Get('mine')
  @Roles(UserRole.SHOP_OWNER)
  mine(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListingOwnerQueryDto,
  ) {
    return this.listings.mine(user, query.status);
  }

  @Post('upload-url')
  @Roles(UserRole.SHOP_OWNER)
  uploadUrl(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: CreateUploadUrlDto,
  ) {
    return this.listings.createUploadUrl(user, body.contentType, body.sizeBytes);
  }

  @Post()
  @Roles(UserRole.SHOP_OWNER)
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateListingDto) {
    return this.listings.create(user, dto);
  }

  @Get(':id')
  @Public()
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.listings.findOne(id);
  }

  @Patch(':id')
  @Roles(UserRole.SHOP_OWNER)
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateListingDto,
  ) {
    return this.listings.update(user, id, dto);
  }

  @Patch(':id/status')
  @Roles(UserRole.SHOP_OWNER)
  setStatus(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ListingStatusDto,
  ) {
    return this.listings.setStatus(user, id, dto);
  }

  @Delete(':id')
  @Roles(UserRole.SHOP_OWNER)
  archive(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.listings.archive(user, id);
  }

  @Post(':id/report')
  @Roles(UserRole.SHOPPER)
  report(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ListingReportDto,
  ) {
    return this.listings.report(user, id, dto);
  }
}
