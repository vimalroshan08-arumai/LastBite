import { GUARDS_METADATA } from '@nestjs/common/constants';
import { JwtAuthGuard } from '../shared/jwt-auth.guard';
import { AssistantController } from './assistant.controller';

describe('AssistantController', () => {
  it('requires an authenticated bearer token for assistant routes', () => {
    expect(Reflect.getMetadata(GUARDS_METADATA, AssistantController)).toContain(JwtAuthGuard);
  });
});
