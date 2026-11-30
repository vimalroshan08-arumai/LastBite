import { Module } from '@nestjs/common';
import { ListingsModule } from '../listings/listings.module';
import { ReservationsModule } from '../reservations/reservations.module';
import { StorageModule } from '../storage/storage.module';
import { JobsService } from './jobs.service';

@Module({
  imports: [ListingsModule, ReservationsModule, StorageModule],
  providers: [JobsService],
})
export class JobsModule {}
