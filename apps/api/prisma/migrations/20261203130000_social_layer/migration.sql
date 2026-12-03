-- One social layer under everything the wall shows (docs §189-§195): reactions,
-- comments with replies, saves and honest views for posts, founder updates,
-- needs, events, programmes and group posts; the feed's notification types;
-- and the post columns the later rounds read (edits, reposts, organisations,
-- profile pins, scheduling). Generated with `prisma migrate diff` from the
-- previous schema; the copy at the end is written by hand.

-- CreateEnum
CREATE TYPE "SocialKind" AS ENUM ('post', 'update', 'need', 'event', 'program', 'group_post');

-- AlterEnum

ALTER TYPE "NotificationType" ADD VALUE 'feed_comment';
ALTER TYPE "NotificationType" ADD VALUE 'feed_reply';
ALTER TYPE "NotificationType" ADD VALUE 'feed_reaction';
ALTER TYPE "NotificationType" ADD VALUE 'feed_mention';
ALTER TYPE "NotificationType" ADD VALUE 'feed_recommend';
ALTER TYPE "NotificationType" ADD VALUE 'feed_repost';

-- AlterEnum

ALTER TYPE "FeedPostType" ADD VALUE 'cofounder_search';
ALTER TYPE "FeedPostType" ADD VALUE 'help_request';
ALTER TYPE "FeedPostType" ADD VALUE 'intro_request';
ALTER TYPE "FeedPostType" ADD VALUE 'feedback_request';

-- AlterTable
ALTER TABLE "FeedPost" ADD COLUMN     "editedAt" TIMESTAMP(3),
ADD COLUMN     "organizationId" TEXT,
ADD COLUMN     "profilePinnedAt" TIMESTAMP(3),
ADD COLUMN     "publishAt" TIMESTAMP(3),
ADD COLUMN     "releasedAt" TIMESTAMP(3),
ADD COLUMN     "sharedId" TEXT,
ADD COLUMN     "sharedKind" "SocialKind";

-- CreateTable
CREATE TABLE "SocialReaction" (
    "id" TEXT NOT NULL,
    "kind" "SocialKind" NOT NULL,
    "subjectId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SocialReaction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SocialComment" (
    "id" TEXT NOT NULL,
    "kind" "SocialKind" NOT NULL,
    "subjectId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "parentId" TEXT,
    "content" TEXT NOT NULL,
    "likeCount" INTEGER NOT NULL DEFAULT 0,
    "hiddenAt" TIMESTAMP(3),
    "removedAt" TIMESTAMP(3),
    "editedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SocialComment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SocialCommentLike" (
    "id" TEXT NOT NULL,
    "commentId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SocialCommentLike_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SocialSave" (
    "id" TEXT NOT NULL,
    "kind" "SocialKind" NOT NULL,
    "subjectId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SocialSave_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SocialView" (
    "id" TEXT NOT NULL,
    "kind" "SocialKind" NOT NULL,
    "subjectId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SocialView_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SocialReaction_kind_subjectId_idx" ON "SocialReaction"("kind", "subjectId");

-- CreateIndex
CREATE INDEX "SocialReaction_userId_createdAt_idx" ON "SocialReaction"("userId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "SocialReaction_kind_subjectId_userId_key" ON "SocialReaction"("kind", "subjectId", "userId");

-- CreateIndex
CREATE INDEX "SocialComment_kind_subjectId_createdAt_idx" ON "SocialComment"("kind", "subjectId", "createdAt");

-- CreateIndex
CREATE INDEX "SocialComment_parentId_idx" ON "SocialComment"("parentId");

-- CreateIndex
CREATE INDEX "SocialComment_authorId_idx" ON "SocialComment"("authorId");

-- CreateIndex
CREATE INDEX "SocialCommentLike_userId_idx" ON "SocialCommentLike"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "SocialCommentLike_commentId_userId_key" ON "SocialCommentLike"("commentId", "userId");

-- CreateIndex
CREATE INDEX "SocialSave_userId_createdAt_idx" ON "SocialSave"("userId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "SocialSave_kind_subjectId_userId_key" ON "SocialSave"("kind", "subjectId", "userId");

-- CreateIndex
CREATE INDEX "SocialView_kind_subjectId_idx" ON "SocialView"("kind", "subjectId");

-- CreateIndex
CREATE UNIQUE INDEX "SocialView_kind_subjectId_userId_key" ON "SocialView"("kind", "subjectId", "userId");

-- CreateIndex
CREATE INDEX "FeedPost_sharedKind_sharedId_idx" ON "FeedPost"("sharedKind", "sharedId");

-- CreateIndex
CREATE INDEX "FeedPost_organizationId_createdAt_idx" ON "FeedPost"("organizationId", "createdAt");

-- CreateIndex
CREATE INDEX "FeedPost_publishAt_idx" ON "FeedPost"("publishAt");

-- AddForeignKey
ALTER TABLE "FeedPost" ADD CONSTRAINT "FeedPost_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SocialReaction" ADD CONSTRAINT "SocialReaction_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SocialComment" ADD CONSTRAINT "SocialComment_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SocialCommentLike" ADD CONSTRAINT "SocialCommentLike_commentId_fkey" FOREIGN KEY ("commentId") REFERENCES "SocialComment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SocialCommentLike" ADD CONSTRAINT "SocialCommentLike_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SocialSave" ADD CONSTRAINT "SocialSave_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SocialView" ADD CONSTRAINT "SocialView_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Posts' and group posts' comments join the shared conversation (docs §189).
-- Same ids, so a reply's parent still points at its comment. The old tables
-- stay as they are and are no longer written. A comment a moderator hid
-- (FeedComment.isHidden) or its writer deleted (GroupPostComment.deletedAt)
-- was never shown and is not copied.
INSERT INTO "SocialComment" ("id", "kind", "subjectId", "authorId", "parentId", "content", "likeCount", "createdAt", "updatedAt")
SELECT "id", 'post'::"SocialKind", "postId", "authorId", "parentId", "content", "likeCount", "createdAt", "updatedAt"
FROM "FeedComment"
WHERE NOT "isHidden";

INSERT INTO "SocialComment" ("id", "kind", "subjectId", "authorId", "content", "editedAt", "createdAt", "updatedAt")
SELECT "id", 'group_post'::"SocialKind", "postId", "authorId", "content", "editedAt", "createdAt", "updatedAt"
FROM "GroupPostComment"
WHERE "deletedAt" IS NULL;
