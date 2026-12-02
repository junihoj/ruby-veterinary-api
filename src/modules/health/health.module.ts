import { Module } from '@nestjs/common';
import { TerminusModule } from '@nestjs/terminus';
import { StorageModule } from '../../shared/storage/storage.module';
import { AiAssistantModule } from '../ai-assistant/ai-assistant.module';
import { HealthController } from './health.controller';

@Module({
  imports: [TerminusModule, StorageModule, AiAssistantModule],
  controllers: [HealthController],
})
export class HealthModule {}
