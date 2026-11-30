import { IsEnum } from 'class-validator';
import { ShopVerificationStatus } from '@prisma/client';

export class ShopVerificationDto {
  @IsEnum(ShopVerificationStatus)
  status!: ShopVerificationStatus;
}
