import { IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';

export class AssistantChatDto {
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  message!: string;

  @IsOptional()
  @IsUUID()
  conversationId?: string;
}

export class AssistantConversationQueryDto {
  @IsOptional()
  @IsUUID()
  conversationId?: string;
}
