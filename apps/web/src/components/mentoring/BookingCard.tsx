'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  CheckCircle,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  FileText,
  Loader2,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { summarizeMeetingNotes, type MeetingNotesSummary, type MentorBookingItem } from '@/lib/api';
import { BilingualText } from '@/components/common/BilingualText';
import { Quoted } from '@/components/common/Quoted';
import { CardHead } from '@/components/common/CardAnatomy';
import { FactLine } from '@/components/common/FactLine';
import { StatusText } from '@/components/common/StatusText';
import type { StatusTone } from '@/lib/semantic-colors';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/components/ui/toast';
import { bilingualInline } from '@/lib/i18n/format';
import { cn } from '@/lib/utils';
import { LocalTime } from '@/components/common/LocalTime';
import { SessionDateTile } from './SessionDateTile';
import { PersonHovercard } from '@/components/common/PersonHovercard';
import { useBilingualString } from '@/lib/i18n/LanguagePreferenceContext';

export const MEETING_TYPE_LABEL: Record<string, { en: string; el: string }> = {
  video: { en: 'Video call', el: 'Βιντεοκλήση' },
  chat: { en: 'Chat', el: 'Συνομιλία' },
  in_person: { en: 'In person', el: 'Δια ζώσης' },
};

// The booking-state words' tones, through the shared tinted pill (B2.3).
const STATUS_TONES: Record<string, StatusTone> = {
  requested: 'warning',
  confirmed: 'success',
  completed: 'info',
  cancelled: 'danger',
  declined: 'neutral',
};

/**
 * A booking row wears the session anatomy: the same date tile, the same
 * header (counterpart · role · status · source), the same action row - so a
 * session is one thing whichever store it came from.
 */
export function BookingCard({
  booking,
  userId,
  onConfirm,
  onDecline,
  onCancel,
  isActing,
  showSource = false,
  showStatus = true,
}: {
  booking: MentorBookingItem;
  userId: string | null;
  onConfirm: () => void;
  onDecline: () => void;
  onCancel: () => void;
  isActing: boolean;
  /** Merged lists tag each row with the store it came from. */
  showSource?: boolean;
  /** Off under a heading that already says the state ("Completed"). */
  showStatus?: boolean;
}) {
  const sayOne = useBilingualString();
  const isMentor = booking.mentorId === userId;
  const other = isMentor ? booking.mentee : booking.mentor;
  const otherUserId = isMentor ? booking.menteeId : booking.mentorId;
  const start = new Date(booking.startAt);
  const end = new Date(booking.endAt);
  const isPast = end < new Date();

  const [showNotes, setShowNotes] = useState(false);
  const [sessionNotes, setSessionNotes] = useState('');
  const [aiSummary, setAISummary] = useState<MeetingNotesSummary | null>(null);
  const [summarizing, setSummarizing] = useState(false);
  const { error: notifyError } = useToast();

  const handleSummarize = async () => {
    if (!sessionNotes.trim()) return;
    setSummarizing(true);
    try {
      const { summary } = await summarizeMeetingNotes(sessionNotes);
      setAISummary(summary);
    } catch {
      notifyError(bilingualInline('AI unavailable', 'Η τεχνητή νοημοσύνη δεν είναι διαθέσιμη'), bilingualInline('Could not generate a summary right now.', 'Δεν ήταν δυνατή η δημιουργία περίληψης αυτή τη στιγμή.'));
    } finally {
      setSummarizing(false);
    }
  };

  return (
    <Card className="card-interactive [container-type:inline-size]">
      <CardContent className="space-y-3">
        {/* The card reads as eight equal widths (`.card-eighths`), like the
            scout proposal's: the session's date and person hold the first
            two; the details zone holds the rest — the status at its right
            edge while the booking's note is bound to the middle five eighths.
            Inside a card-grid-lg cell (two across) it stays stacked. */}
        <div className="card-eighths">
          <div className="eighths-head space-y-3">
            <CardHead
              mark={<SessionDateTile date={start} face={other ? { src: other.avatarUrl, name: other.displayName } : null} />}
              title={(
                <span className="flex flex-wrap items-baseline gap-x-2">
                  <PersonHovercard userId={otherUserId}><Link href={`/profiles/${otherUserId}`}
                    className="transition-colors hover:text-primary-accessible"
                  >{other.displayName}</Link></PersonHovercard>
                  <span className="text-xs font-normal text-muted-foreground">
                    {isMentor
                      ? <BilingualText en="(mentee)" el="(καθοδηγούμενο μέλος)" compact />
                      : <BilingualText en="(mentor)" el="(μέντορας)" compact />}
                  </span>
                </span>
              )}
              subtitle={(
                <>
                  <LocalTime value={start} />
                  {' – '}
                  <LocalTime value={end} />
                  {/* Where the session lives, beside its time: after the state
                      pill it wrapped alone onto a line of its own («· Κράτηση»),
                      and two pills side by side read as one phrase (docs §70). */}
                  {showSource && (
                    <> · <BilingualText en="Booking" el="Κράτηση" compact /></>
                  )}
                </>
              )}
            />
          </div>
          <div className="eighths-zone">
            {showStatus ? (
              <div className="flex items-center justify-end gap-2">
                <StatusText value={booking.status} tone={STATUS_TONES[booking.status]} />
              </div>
            ) : null}
            {isMentor && booking.status === 'requested' && (
              <p className="text-xs text-muted-foreground">
                <BilingualText en="Awaiting your confirmation" el="Περιμένει την επιβεβαίωσή σας" compact />
              </p>
            )}
            {/* `.eighths-text`: the note's five eighths are the zone's own
                columns (3–7 of the card's eight), so the bound is a column
                line, not a percentage approximation of one. */}
            {booking.notes && (
              <p className="eighths-text card-body italic text-muted-foreground line-clamp-2">
                <Quoted>{booking.notes}</Quoted>
              </p>
            )}
          </div>
          {/* Duration and meeting type read as one dotted-facts row under the
              columns — the card's facts row, from the left edge. */}
          <div className="card-eighths-facts">
            <FactLine
              items={[
                <BilingualText key="len" en={`${Math.max(0, Math.round((end.getTime() - start.getTime()) / 60000))} min`} el={`${Math.max(0, Math.round((end.getTime() - start.getTime()) / 60000))} λεπτά`} compact />,
                MEETING_TYPE_LABEL[booking.meetingType]
                  ? <BilingualText key="type" en={MEETING_TYPE_LABEL[booking.meetingType].en} el={MEETING_TYPE_LABEL[booking.meetingType].el} compact />
                  : booking.meetingType,
              ]}
            />
          </div>
        </div>
        <div>

            {isPast && (booking.status === 'completed' || booking.status === 'confirmed') && (
              <div className="mt-3">
                <button
                  type="button"
                  onClick={() => setShowNotes(!showNotes)}
                  aria-expanded={showNotes}
                  className="flex items-center gap-1.5 text-xs font-medium text-primary-accessible hover:text-primary/80 transition-colors"
                >
                  <FileText className="icon-sm" aria-hidden="true" />
                  <BilingualText en="Session notes & AI summary" el="Σημειώσεις συνεδρίας & περίληψη AI" compact />
                  {showNotes ? <ChevronUp className="icon-sm" aria-hidden="true" /> : <ChevronDown className="icon-sm" aria-hidden="true" />}
                </button>
                {showNotes && (
                  <div className="mt-2 space-y-2">
                    <Textarea
                      placeholder={sayOne('Add your session notes, key points, decisions…', 'Προσθέστε σημειώσεις, βασικά σημεία, αποφάσεις…')}
                      aria-label={bilingualInline('Session notes', 'Σημειώσεις συνεδρίας')}
                      value={sessionNotes}
                      onChange={(e) => setSessionNotes(e.target.value)}
                      rows={3}
                      className="text-sm"
                    />
                    <Button
                      size="sm"
                      variant="outline"
                      className="gap-2 text-primary-accessible border-primary/30 hover:bg-primary/5"
                      onClick={handleSummarize}
                      disabled={summarizing || !sessionNotes.trim()}
                    >
                      {summarizing ? <Loader2 className="icon-sm animate-spin" aria-hidden="true" /> : <Sparkles className="icon-sm" aria-hidden="true" />}
                      {summarizing
                        ? <BilingualText en="Summarising…" el="Δημιουργία περίληψης…" compact />
                        : <BilingualText en="Summarise with AI" el="Περίληψη με AI" compact />}
                    </Button>
                    {aiSummary && (
                      <div className="rounded-lg border border-primary-muted bg-primary-subtle p-3 space-y-2">
                        <div className="flex items-center gap-1.5">
                          <Sparkles className="icon-sm text-muted-foreground" />
                          <span className="text-xs font-semibold text-primary-accessible"><BilingualText en="AI summary" el="Περίληψη AI" compact /></span>
                        </div>
                        <p className="text-xs text-foreground leading-relaxed">{aiSummary.summary}</p>
                        {aiSummary.actionItems.length > 0 && (
                          <div>
                            <p className="text-xs font-semibold text-muted-foreground mb-1"><BilingualText en="Action items" el="Ενέργειες" compact /></p>
                            <ul className="space-y-0.5">
                              {aiSummary.actionItems.map((item, i) => (
                                <li key={i} className="flex items-start gap-1 text-xs text-foreground">
                                  <CheckCircle className="icon-sm text-primary-accessible mt-0.5 shrink-0" />
                                  {item}
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}
                        {aiSummary.followUps.length > 0 && (
                          <div>
                            <p className="text-xs font-semibold text-muted-foreground mb-1"><BilingualText en="Follow-ups" el="Επόμενα βήματα" compact /></p>
                            <ul className="space-y-0.5">
                              {aiSummary.followUps.map((f, i) => (
                                <li key={i} className="text-xs text-muted-foreground">• {f}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* A past meeting keeps its link here; a coming one joins from the
                action row, as a session row does (docs §90). */}
            {booking.meetingUrl && booking.status === 'confirmed' && isPast && (
              <a
                href={booking.meetingUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-2 inline-flex items-center gap-1 text-xs text-primary-accessible hover:underline"
              >
                <ExternalLink className="icon-sm" aria-hidden="true" />
                <BilingualText en="Join meeting" el="Συμμετοχή στη συνάντηση" compact />
              </a>
            )}

            {/* Action row: right on desktop, wraps below the content on phones. */}
            {!isPast && (booking.status === 'requested' || booking.status === 'confirmed') && (
              <div className="mt-3 flex flex-wrap gap-2 border-t border-border pt-3">
                {isMentor && booking.status === 'requested' && (
                  <>
                    <Button size="sm" className="h-7 gap-1 text-xs" onClick={onConfirm} disabled={isActing}>
                      {isActing ? <Loader2 className="icon-sm animate-spin" aria-hidden="true" /> : <CheckCircle className="icon-sm" aria-hidden="true" />}
                      <BilingualText en="Confirm booking" el="Επιβεβαίωση κράτησης" compact />
                    </Button>
                    {/* Decline is not self-explanatory as a bare icon: a
                        bilingual accessible name always, a visible label from
                        sm up where there is room for it. */}
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7 gap-1 text-xs text-muted-foreground hover:text-destructive-accessible"
                      onClick={onDecline}
                      disabled={isActing}
                      aria-label={bilingualInline('Decline', 'Απόρριψη')}
                    >
                      <XCircle className="icon-sm" aria-hidden="true" />
                      <span className="hidden sm:inline"><BilingualText en="Decline" el="Απόρριψη" compact /></span>
                    </Button>
                  </>
                )}
                {!isMentor && booking.status === 'requested' && (
                  <Button size="sm" variant="outline" className="h-7 text-xs text-muted-foreground hover:text-destructive-accessible" onClick={onCancel} disabled={isActing}>
                    <BilingualText en="Cancel request" el="Ακύρωση αιτήματος" compact />
                  </Button>
                )}
                {booking.status === 'confirmed' && booking.meetingUrl && (
                  // "Join meeting" was a small link above the row, where a
                  // session row has a "Join session" button.
                  <Button size="sm" className="h-7 gap-1 text-xs" asChild>
                    <a href={booking.meetingUrl} target="_blank" rel="noopener noreferrer">
                      <ExternalLink className="icon-sm" aria-hidden="true" />
                      <BilingualText en="Join session" el="Σύνδεση στη συνεδρία" compact />
                    </a>
                  </Button>
                )}
                {booking.status === 'confirmed' && (
                  <Button size="sm" variant="outline" className="h-7 text-xs text-muted-foreground hover:text-destructive-accessible" onClick={onCancel} disabled={isActing}>
                    <BilingualText en="Cancel session" el="Ακύρωση συνεδρίας" compact />
                  </Button>
                )}
              </div>
            )}
        </div>
      </CardContent>
    </Card>
  );
}
