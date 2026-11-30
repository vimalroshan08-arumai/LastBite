import { Module } from '@nestjs/common';
import { ListingsController } from './listings.controller';
import { FavoritesController } from './favorites.controller';
import { ListingsService } from './listings.service';

@Module({
  controllers: [ListingsController, FavoritesController],
  providers: [ListingsService],
  exports: [ListingsService],
})
export class ListingsModule {}
