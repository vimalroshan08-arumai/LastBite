import { Module } from '@nestjs/common';
import { StorageModule } from '../storage/storage.module';
import { ListingsController } from './listings.controller';
import { FavoritesController } from './favorites.controller';
import { ListingsService } from './listings.service';

@Module({
  imports: [StorageModule],
  controllers: [ListingsController, FavoritesController],
  providers: [ListingsService],
  exports: [ListingsService],
})
export class ListingsModule {}
