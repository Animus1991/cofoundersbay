import { Body, Controller, Delete, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { FeedService } from './feed.service';

function list(value?: string): string[] | undefined {
  const items = (value ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  return items.length ? items : undefined;
}

/** The routes `lib/api.ts` calls for `/feed`; every one reads or writes as the signed-in reader. */
@Controller('feed')
@UseGuards(JwtAuthGuard)
export class FeedController {
  constructor(private readonly feed: FeedService) {}

  @Get('personalized')
  personalized(
    @CurrentUser() user: { id: string },
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
    @Query('contentTypes') contentTypes?: string,
    @Query('topics') topics?: string,
    @Query('refresh') refresh?: string,
    @Query('scope') scope?: string,
  ) {
    return this.feed.personalized(user.id, {
      limit: limit ? parseInt(limit, 10) : undefined,
      offset: offset ? parseInt(offset, 10) : undefined,
      contentTypes: list(contentTypes),
      topics: list(topics),
      refresh: refresh === 'true',
      following: scope === 'following',
    });
  }

  @Get('preferences')
  preferences(@CurrentUser() user: { id: string }) {
    return this.feed.getPreferences(user.id);
  }

  @Patch('preferences')
  updatePreferences(@CurrentUser() user: { id: string }, @Body() body: unknown) {
    return this.feed.updatePreferences(user.id, body);
  }

  @Get('trending')
  trending(@Query('limit') limit?: string) {
    return this.feed.trending(limit ? parseInt(limit, 10) : undefined);
  }

  @Post('posts')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  createPost(@CurrentUser() user: { id: string }, @Body() body: unknown) {
    return this.feed.createPost(user.id, body);
  }

  /** One post as the reader may see it: the post page (docs §189). */
  @Get('posts/:postId')
  post(@CurrentUser() user: { id: string }, @Param('postId') postId: string) {
    return this.feed.getPost(user.id, postId);
  }

  /** The conversation under a post (docs §188); the social layer's since §189. */
  @Get('posts/:postId/comments')
  comments(@CurrentUser() user: { id: string }, @Param('postId') postId: string) {
    return this.feed.listComments(user.id, postId);
  }

  @Post('posts/:postId/comments')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  addComment(@CurrentUser() user: { id: string }, @Param('postId') postId: string, @Body() body: unknown) {
    return this.feed.addComment(user.id, postId, body);
  }

  @Post('interaction')
  @Throttle({ default: { limit: 120, ttl: 60_000 } })
  interact(@CurrentUser() user: { id: string }, @Body() body: unknown) {
    return this.feed.interact(user.id, body);
  }

  /** Fewer posts from one member, and its undo (docs §188). */
  @Post('quiet/:authorId')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  quiet(@CurrentUser() user: { id: string }, @Param('authorId') authorId: string) {
    return this.feed.setQuietAuthor(user.id, authorId, true);
  }

  @Delete('quiet/:authorId')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  unquiet(@CurrentUser() user: { id: string }, @Param('authorId') authorId: string) {
    return this.feed.setQuietAuthor(user.id, authorId, false);
  }

  /** A wall entry that is not for the reader (`kind:id`), and its undo (docs §188). */
  @Post('dismissed/:key')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  dismiss(@CurrentUser() user: { id: string }, @Param('key') key: string) {
    return this.feed.setDismissed(user.id, key, true);
  }

  @Delete('dismissed/:key')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  undismiss(@CurrentUser() user: { id: string }, @Param('key') key: string) {
    return this.feed.setDismissed(user.id, key, false);
  }
}
