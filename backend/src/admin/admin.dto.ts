import { ReservationStatus, ShopVerificationStatus } from '@prisma/client';
import { IsDateString, IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';

export class ShopVerificationDto {
  @IsEnum(ShopVerificationStatus)
  status!: ShopVerificationStatus;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class RejectShopDto {
  @IsString()
  @MaxLength(500)
  reason!: string;
}

export class AdminAnalyticsQueryDto {
  @IsOptional()
  @IsDateString()
  from?: string;

  @IsOptional()
  @IsDateString()
  to?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  shop?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  listing?: string;

  @IsOptional()
  @IsEnum(ReservationStatus)
  status?: ReservationStatus;
}
