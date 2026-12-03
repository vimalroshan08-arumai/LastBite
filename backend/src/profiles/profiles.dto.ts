import {
  IsArray,
  IsInt,
  IsIn,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { Type } from 'class-transformer';

export class UpdateShopperProfileDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name?: string;

  @IsOptional()
  @IsString()
  @MinLength(7)
  @MaxLength(32)
  phone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  city?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  district?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-90)
  @Max(90)
  latitude?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-180)
  @Max(180)
  longitude?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  maximumDistanceKm?: number;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  foodPreferences?: string[];

  @IsOptional()
  @IsObject()
  notificationPreferences?: Record<string, boolean>;

  @IsOptional()
  @IsObject()
  pickupPreferences?: Record<string, string | boolean | number>;

  @IsOptional()
  @IsString()
  language?: string;

  @IsOptional()
  @IsObject()
  privacySettings?: Record<string, boolean>;
}

export class UpdateShopProfileDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  shopName?: string;

  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  ownerName?: string;

  @IsOptional()
  @IsString()
  @MinLength(7)
  @MaxLength(32)
  phone?: string;

  @IsOptional()
  @IsString()
  @MinLength(5)
  @MaxLength(300)
  address?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  city?: string;

  @IsOptional()
  @IsObject()
  openingHours?: Record<string, string | boolean>;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  pickupInstructions?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  foodCategories?: string[];

  @IsOptional()
  @IsObject()
  notificationPreferences?: Record<string, boolean>;
}

export class ImageUploadDto {
  @IsIn(['image/jpeg', 'image/png', 'image/webp', 'image/avif'])
  contentType!: string;

  @IsInt()
  @Min(1)
  @Max(5_242_880)
  sizeBytes!: number;
}

export class SaveProfileImageDto extends ImageUploadDto {
  @IsString()
  @MaxLength(300)
  key!: string;
}
