import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';
import { ShopVerificationStatus } from '@prisma/client';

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
