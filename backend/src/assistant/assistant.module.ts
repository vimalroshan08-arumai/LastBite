import { Module } from '@nestjs/common';
import { ImpactModule } from '../impact/impact.module';
import { ListingsModule } from '../listings/listings.module';
import { ReservationsModule } from '../reservations/reservations.module';
import { AssistantController } from './assistant.controller';
import { AssistantService } from './assistant.service';
import { AI_PROVIDER } from './ai-provider';
import { ConfigService } from '@nestjs/config';
import { GeminiProvider } from './gemini.provider';
import { CloudflareProvider } from './cloudflare.provider';

@Module({
  imports: [ListingsModule, ReservationsModule, ImpactModule],
  controllers: [AssistantController],
  providers: [
    AssistantService,
    GeminiProvider,
    CloudflareProvider,
    {
      provide: AI_PROVIDER,
      useFactory: (config: ConfigService, gemini: GeminiProvider, cloudflare: CloudflareProvider) =>
        config.get('AI_PROVIDER', 'gemini') === 'cloudflare' ? cloudflare : gemini,
      inject: [ConfigService, GeminiProvider, CloudflareProvider],
    },
  ],
})
export class AssistantModule {}
