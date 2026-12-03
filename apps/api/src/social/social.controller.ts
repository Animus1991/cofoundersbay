import { BadRequestException, Body, Controller, Delete, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { readKind, type SocialKindName } from './social.kinds';
import { SocialService } from './social.service';

function kindOf(value: string): SocialKindName {
  const kind = readKind(value);
  if (!kind) throw new BadRequestException('Unknown kind');
  return kind;
}

/**
 * The social layer's routes (docs §189): `:kind` is post, update, need,
 * event, program or group_post and `:id` that thing's id. Every route reads
 * or writes as the signed-in reader and first checks they may see it.
 */
@Controller('social')
@UseGuards(JwtAuthGuard)
export class SocialController {
  constructor(private readonly social: SocialService) {}

  /** `?keys=update:1,need:2` — counts for a page of things. */
  @Get('summary')
  summary(@CurrentUser() user: { id: string }, @Query('keys') keys?: string) {
    return this.social.summary(user.id, (keys ?? '').split(',').map((k) => k.trim()).filter(Boolean));
  }

  @Get('saved')
  saved(@CurrentUser() user: { id: string }) {
    return this.social.saved(user.id);
  }

  @Patch('comments/:commentId')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  editComment(@CurrentUser() user: { id: string }, @Param('commentId') commentId: string, @Body() body: unknown) {
    return this.social.editComment(user.id, commentId, body);
  }

  @Delete('comments/:commentId')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  deleteComment(@CurrentUser() user: { id: string }, @Param('commentId') commentId: string) {
    return this.social.deleteComment(user.id, commentId);
  }

  @Post('comments/:commentId/like')
  @Throttle({ default: { limit: 120, ttl: 60_000 } })
  likeComment(@CurrentUser() user: { id: string }, @Param('commentId') commentId: string) {
    return this.social.likeComment(user.id, commentId);
  }

  @Post('comments/:commentId/hide')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  hideComment(@CurrentUser() user: { id: string }, @Param('commentId') commentId: string) {
    return this.social.hideComment(user.id, commentId, true);
  }

  @Delete('comments/:commentId/hide')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  showComment(@CurrentUser() user: { id: string }, @Param('commentId') commentId: string) {
    return this.social.hideComment(user.id, commentId, false);
  }

  @Post(':kind/:id/react')
  @Throttle({ default: { limit: 120, ttl: 60_000 } })
  react(@CurrentUser() user: { id: string }, @Param('kind') kind: string, @Param('id') id: string) {
    return this.social.react(user.id, kindOf(kind), id);
  }

  @Get(':kind/:id/reactors')
  reactors(@CurrentUser() user: { id: string }, @Param('kind') kind: string, @Param('id') id: string) {
    return this.social.reactors(user.id, kindOf(kind), id);
  }

  @Get(':kind/:id/comments')
  comments(@CurrentUser() user: { id: string }, @Param('kind') kind: string, @Param('id') id: string, @Query('after') after?: string) {
    return this.social.comments(user.id, kindOf(kind), id, { after: after || undefined });
  }

  @Post(':kind/:id/comments')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  addComment(@CurrentUser() user: { id: string }, @Param('kind') kind: string, @Param('id') id: string, @Body() body: unknown) {
    return this.social.addComment(user.id, kindOf(kind), id, body);
  }

  @Post(':kind/:id/save')
  @Throttle({ default: { limit: 120, ttl: 60_000 } })
  save(@CurrentUser() user: { id: string }, @Param('kind') kind: string, @Param('id') id: string) {
    return this.social.save(user.id, kindOf(kind), id);
  }

  @Post(':kind/:id/view')
  @Throttle({ default: { limit: 240, ttl: 60_000 } })
  view(@CurrentUser() user: { id: string }, @Param('kind') kind: string, @Param('id') id: string) {
    return this.social.view(user.id, kindOf(kind), id);
  }
}
