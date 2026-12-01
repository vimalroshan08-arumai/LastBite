import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../shared/auth.types';
import { CurrentUser } from '../shared/current-user.decorator';
import { AssistantChatDto } from './assistant.dto';
import { AssistantService } from './assistant.service';
import { OptionalJwtAuthGuard } from './optional-jwt-auth.guard';

@ApiTags('assistant')
@UseGuards(OptionalJwtAuthGuard)
@Controller('assistant')
export class AssistantController {
  constructor(private readonly assistant: AssistantService) {}

  @Post('chat')
  chat(
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Body() dto: AssistantChatDto,
    @Req() request: Request,
  ) {
    return this.assistant.chat(user, dto, request.ip);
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
