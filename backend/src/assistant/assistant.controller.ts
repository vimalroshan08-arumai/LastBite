import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../shared/auth.types';
import { CurrentUser } from '../shared/current-user.decorator';
import { JwtAuthGuard } from '../shared/jwt-auth.guard';
import { AssistantChatDto } from './assistant.dto';
import { AssistantService } from './assistant.service';

@ApiTags('assistant')
@UseGuards(JwtAuthGuard)
@Controller('assistant')
export class AssistantController {
  constructor(private readonly assistant: AssistantService) {}

  @Post('chat')
  chat(
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Body() dto: AssistantChatDto,
  ) {
    return this.assistant.chat(user, dto);
  }

  @Post('actions/:id/confirm')
  confirm(
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.assistant.confirmAction(user, id);
  }

  @Get('conversations')
  listConversations(@CurrentUser() user: AuthenticatedUser | undefined) {
    return this.assistant.listConversations(user);
  }

  @Get('conversations/:id')
  getConversation(
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.assistant.getConversation(user, id);
  }

  @Post('conversations')
  createConversation(@CurrentUser() user: AuthenticatedUser | undefined) {
    return this.assistant.createConversation(user);
  }

  @Delete('conversations/:id')
  deleteConversation(
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.assistant.deleteConversation(user, id);
  }
}
