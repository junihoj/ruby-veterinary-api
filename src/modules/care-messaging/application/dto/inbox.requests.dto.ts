import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

/** POST /admin/inbox/conversations/{id}/messages - staff reply text. */
export class SendInboxMessageDto {
  @ApiProperty({ description: 'Reply text delivered to the visitor.' })
  @IsString()
  @MinLength(1)
  @MaxLength(4000)
  bodyText: string;
}

/** POST /admin/inbox/conversations/{id}/notes - internal note text. */
export class AddInboxNoteDto {
  @ApiProperty({ description: 'Internal note; never sent to the visitor.' })
  @IsString()
  @MinLength(1)
  @MaxLength(4000)
  bodyText: string;
}

/** POST /admin/inbox/conversations/{id}/close - optional close reason. */
export class CloseInboxConversationDto {
  @ApiPropertyOptional({ description: 'Free-text close reason.' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  reason?: string;
}
