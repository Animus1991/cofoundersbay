'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { BilingualText } from '@/components/common/BilingualText';
import { ReportBlockModal } from '@/components/common/ReportBlockModal';
import { PostCard } from '@/components/feed/PostCard';
import { postCounts } from '@/components/feed/PostReactions';
import { SectionLink } from '@/components/home/SectionLink';
import { AppShell } from '@/components/layout/AppShell';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useFeedReactions } from '@/hooks/useFeedReactions';
import { getFeedPost } from '@/lib/api';
import { usePageControls, usePageList, type PageControlRunResult } from '@/lib/page-controls';
import { qk } from '@/lib/query-keys';

/**
 * One post on a page of its own (docs §189): where a shared link, a
 * notification or a saved row leads. It reads the post as this reader may
 * see it — not found when it is not theirs to read — and opens its
 * conversation. The like, the save and the count are the same everywhere
 * the post is shown: its read lives under the feed's key, so a like here is
 * a like on /feed and on Home.
 */
export default function FeedPostPage() {
  const params = useParams<{ postId: string }>();
  const postId = params?.postId ?? '';
  const reactions = useFeedReactions();
  const router = useRouter();
  const [reporting, setReporting] = useState<{ id: string; name: string } | null>(null);
  const read = useQuery({
    queryKey: qk('feed', 'post', postId),
    queryFn: () => getFeedPost(postId),
    enabled: Boolean(postId),
    retry: 0,
  });
  const post = read.data?.post;
  // The post's like and save, offered to the assistant as on /feed (docs §189).
  const toggle = async (how: 'like' | 'save'): Promise<PageControlRunResult> => {
    if (!post) return { error: 'The post is not on the page.' };
    const ok = how === 'like' ? await reactions.like(post) : await reactions.save(post);
    return ok ? undefined : { error: 'The change could not be saved.' };
  };
  // What the page shows, said to the assistant: who, what, and who answered.
  const rowOf = (lang: 'en' | 'el') => (post ? [[post.author.displayName, post.content.replace(/\s+/g, ' ').slice(0, 160), ...postCounts(post, lang)].join(' · ')] : []);
  usePageList([{ id: 'post', labelEn: 'The post', labelEl: 'Η ανάρτηση', rows: post ? rowOf('en') : undefined, rowsEl: post ? rowOf('el') : undefined, total: post ? 1 : undefined }]);
  const word = post?.reaction === 'congrats' ? { en: 'Congratulate', el: 'Συγχαρητήρια' } : { en: 'Like', el: 'Μου αρέσει' };
  usePageControls([
    { id: 'like_post', labelEn: `${word.en} this post`, labelEl: `${word.el} στην ανάρτηση`, writes: true, ...(post && !post.isLiked ? {} : { unavailableEn: post ? 'Already done.' : 'The post is not here.', unavailableEl: post ? 'Έχει ήδη γίνει.' : 'Η ανάρτηση δεν βρέθηκε.' }), undo: () => ({ control: 'unlike_post' }), run: () => toggle('like') },
    { id: 'unlike_post', labelEn: 'Take back the reaction', labelEl: 'Αναίρεση αντίδρασης', writes: true, ...(post?.isLiked ? {} : { unavailableEn: 'There is no reaction to take back.', unavailableEl: 'Δεν υπάρχει αντίδραση για αναίρεση.' }), undo: () => ({ control: 'like_post' }), run: () => toggle('like') },
    { id: 'save_post', labelEn: 'Save this post', labelEl: 'Αποθήκευση της ανάρτησης', writes: true, ...(post && !post.isBookmarked ? {} : { unavailableEn: post ? 'Already saved.' : 'The post is not here.', unavailableEl: post ? 'Είναι ήδη αποθηκευμένη.' : 'Η ανάρτηση δεν βρέθηκε.' }), undo: () => ({ control: 'unsave_post' }), run: () => toggle('save') },
    { id: 'unsave_post', labelEn: 'Remove this post from saved', labelEl: 'Αφαίρεση από τα αποθηκευμένα', writes: true, ...(post?.isBookmarked ? {} : { unavailableEn: 'It is not saved.', unavailableEl: 'Δεν είναι αποθηκευμένη.' }), undo: () => ({ control: 'save_post' }), run: () => toggle('save') },
  ]);

  return (
    <AppShell title={post ? post.author.displayName : 'Post'} titleEl={post ? post.author.displayName : 'Ανάρτηση'} titleSrOnly readingWidth>
      <div className="space-y-6" data-post-page="">
        <div className="flex justify-end">
          <SectionLink href="/feed" en="The whole feed" el="Όλη η ροή" />
        </div>
        {read.isLoading ? (
          <Skeleton className="h-56 rounded-2xl" />
        ) : post ? (
          <PostCard
            post={post}
            defaultCommentsOpen
            onDeleted={() => router.push('/feed')}
            onLike={() => void reactions.like(post)}
            onBookmark={() => void reactions.save(post)}
            onShare={() => void reactions.share(post)}
            onReport={() => setReporting({ id: post.author.id, name: post.author.displayName })}
          />
        ) : (
          <Card>
            <CardContent className="space-y-3">
              <p className="card-title"><BilingualText en="This post is not here" el="Η ανάρτηση δεν βρέθηκε" compact /></p>
              <p className="card-body text-muted-foreground">
                <BilingualText
                  en="It may have been deleted, or it is shared only with its author's connections."
                  el="Ίσως διαγράφηκε ή είναι μόνο για τις συνδέσεις του συντάκτη της."
                  wrap
                />
              </p>
              <Button size="sm" variant="secondary" asChild>
                <Link href="/feed"><BilingualText en="Go to the feed" el="Στη Ροή" compact /></Link>
              </Button>
            </CardContent>
          </Card>
        )}
      </div>
      {reporting ? (
        <ReportBlockModal
          open
          onOpenChange={(open) => { if (!open) setReporting(null); }}
          userId={reporting.id}
          userName={reporting.name}
          mode="report"
        />
      ) : null}
    </AppShell>
  );
}
