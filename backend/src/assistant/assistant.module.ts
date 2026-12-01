import { Module } from '@nestjs/common';
import { ImpactModule } from '../impact/impact.module';
import { ListingsModule } from '../listings/listings.module';
import { ReservationsModule } from '../reservations/reservations.module';
import { AssistantController } from './assistant.controller';
import { AssistantService } from './assistant.service';
import { OptionalJwtAuthGuard } from './optional-jwt-auth.guard';
import { AI_PROVIDER } from './ai-provider';
import { GeminiProvider } from './gemini.provider';

@Module({
  imports: [ListingsModule, ReservationsModule, ImpactModule],
  controllers: [AssistantController],
  providers: [
    AssistantService,
    OptionalJwtAuthGuard,
    GeminiProvider,
    { provide: AI_PROVIDER, useExisting: GeminiProvider },
  ],
})
export class AssistantModule {}
