import type { Prisma } from '@prisma/client';
import type { PrismaService } from '../prisma/prisma.service';

/**
 * Who may read a post (docs §189, §190), in one place for the feed, the
 * post page, search, profiles and the social layer:
 *
 * - its author, always — scheduled or not, whatever its audience;
 * - anyone else only once it is out (`publishAt` unset or past), and then
 *   by audience: everyone (`public`), the author's accepted connections
 *   (`connections_only`), or the members of the author's organisation's
 *   space (`tenant_only`, the tenant named on the post). `private` is the
 *   author's alone. A moderator's hide (`isHidden`) takes a post from all.
 */
export type FeedReaderScope = {
  viewerId: string;
  /** The reader's accepted connections. */
  network: readonly string[];
  /** The spaces (tenants) the reader is an active member of. */
  tenantIds: readonly string[];
};

export function feedVisibleWhere(scope: FeedReaderScope, now: Date = new Date()): Prisma.FeedPostWhereInput {
  const audiences: Prisma.FeedPostWhereInput[] = [
    { visibility: 'public' },
    { visibility: 'connections_only', authorId: { in: [...scope.network] } },
  ];
  if (scope.tenantIds.length) audiences.push({ visibility: 'tenant_only', tenantId: { in: [...scope.tenantIds] } });
  return {
    isHidden: false,
    OR: [
      { authorId: scope.viewerId },
      { AND: [{ OR: [{ publishAt: null }, { publishAt: { lte: now } }] }, { OR: audiences }] },
    ],
  };
}

/** The reader's connections and spaces, read once per request. */
export async function readerScope(prisma: Pick<PrismaService, 'connectionRequest' | 'tenantMembership'>, viewerId: string): Promise<FeedReaderScope> {
  const [connections, tenants] = await Promise.all([
    prisma.connectionRequest.findMany({
      where: { status: 'accepted', OR: [{ requesterId: viewerId }, { receiverId: viewerId }] },
      select: { requesterId: true, receiverId: true },
    }),
    prisma.tenantMembership
      ? prisma.tenantMembership.findMany({ where: { userId: viewerId, isActive: true }, select: { tenantId: true } })
      : Promise.resolve([] as Array<{ tenantId: string }>),
  ]);
  return {
    viewerId,
    network: connections.map((r) => (r.requesterId === viewerId ? r.receiverId : r.requesterId)),
    tenantIds: (tenants ?? []).map((t) => t.tenantId),
  };
}
