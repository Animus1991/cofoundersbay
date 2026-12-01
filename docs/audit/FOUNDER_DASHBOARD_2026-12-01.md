# Founder overview: what the page says versus what it read

Local review of `/dashboard/founder` against `fc03d3ec` on `devin/parea-wave5`. A page review, not a release certification. The page's look was left as it was: every change below either corrects a statement the page made without having read the data, or repairs a rendering defect.

## Baseline

| What a founder does | What happened before the change |
| --- | --- |
| Check the round | The Fundraising card computed its figures from a constant and showed them only with sample data on. With a synthetic account holding an active round (`TestCo Pre-Seed`, €150K of €500K, two leads), the card said "Start the round on Fundraising". The page had already fetched `/api/fundraising` for the follow-up list; the card never looked at it. |
| See what is coming up | "Upcoming" in the page tools listed four invented events (a mentor session, a deck deadline, a mixer, a demo day) that exist nowhere else, each linking to the events list rather than to an event. A real member always read "No events this week": the card made no request. The badge on the tools strip counted the invented events. |
| Wait for the page | While the milestone read was held open, the Milestones tile read `0/0 · Add your first` and the card said the same. Top Matches told the reader to complete their profile before the list had answered. |
| Recover from a failed read | With every read answering 503: no retry anywhere in the column. Top Matches gave the complete-your-profile advice, the Founder progress card disappeared, Recent activity showed an empty box. Milestones said "Not read" with no way to try again. |
| Read the matches | `/api/recommendations` was requested twice per visit, `limit=50` for the count and `limit=5` for the three tiles, and seeded twice on the server. |
| Trust "Profile strength" | The row labelled "Work experience" was ticked by a 40-character bio. Work experience is stored in `rolePayload.experience` by `/profile/edit#experience`; adding an entry there did not tick it. |
| Continue the board (Light theme) | In the inverted "In progress" card the icon measured `rgb(255,255,255)` on `rgb(255,255,255)`: the theme rule used a child selector, and the stacked layout nests the icon one level deeper. In two-language display the second language inside the white Continue button measured **1.48:1** (axe, serious). |
| Ask the assistant to open a panel | The control that opens "Profile strength" was offered as "Open venture snapshot panel". The page snapshot reported `Founder progress: 0%` and `Profile completeness: 0%` when those reads had not answered. |

## What changed

- **One rule for every read:** not answered is not empty. Pending shows a placeholder, a failed read says so with a retry that refetches that read only, and the empty copy appears only after a successful empty answer. Applied to milestones (tile and card), top matches, the round, recent activity, upcoming events, profile strength and the founder progress card.
- **Round:** the card reads the member's round on the key `/fundraising` and the follow-up list already share, so it costs no extra request. With sample data it reads the session's leads, as `/fundraising` does, instead of the seed constant. A round without a target shows the amount raised and no percentage.
- **Upcoming:** the first three of the upcoming-events read `/home` makes, each linking to its event, with the date, the day count and the reader's RSVP. The badge counts those rows.
- **Matches:** one read. The tiles are the top three of the list `/matches` shows.
- **Profile strength:** the four checks moved to `lib/founder-overview.ts`; "Work experience" reads work-experience entries.
- **Light theme:** the icon rule reaches the nested icon; the action button's second language inherits the button's ink.

## Verification after the fixes

Chromium, local dev server. Demo sessions for the look; intercepted HTTP responses on a synthetic account for the states.

| Surface | Direct observation |
| --- | --- |
| Held reads | Tiles read `—`. No "Add your first", no "Complete your profile", no "Start the round" while pending. |
| All reads 503 | Four failed lines with a retry in the column (milestones, matches, round, founder progress), two in the tools (activity, events), one in Profile strength. After restoring the service and pressing the retry in Top Matches, the only request made was `/api/recommendations`; its line went and the others stayed. |
| Successful empty | No alerts. The three empty sentences, "No recent activity" and "No upcoming events" with its link. |
| Real round and event | `TestCo Pre-Seed €150K / €500K 30% · 2 leads tracked · 1 committed`. The tools list `Real Founder Sync · 2 Dec · Tomorrow · Going`, linking to `/events/real-ev-1`. A long bio without experience entries leaves "Work experience" unticked (75%). |
| Requests per visit | `/api/recommendations` once (`limit=50`), `/api/fundraising` once, `/api/events` once, `/api/milestones` once. |
| Demo | Figures, headings and link set identical to the baseline capture. Fundraising still reads `€375K / €750K · 50% · 3 · 1`. The tools list the same three events, in the same order, as the strip on `/home`. |
| "In progress" card | Icon `rgb(255,255,255)` on a 10% white well over the ink. axe: 0 violations in two-language display (1 before). |
| Layout and a11y | 390, 820, 1440 and 1700 CSS px; Greek, English and two-language; Light, Dark and Sky. No horizontal document overflow, no page exceptions, no hydration diagnostics, 0 axe violations in the five captured cases (brand logotype excluded). |

Web TypeScript check clean. Frontend suite: 347 files, 2,158 tests passed, before two last one-line edits (a comment, and `retry: 0` on the profile read so its failure shows at once); after those, TypeScript and the 12 affected test files (115 tests) passed again.

## Not changed, on purpose

- **Order of the column.** The hero's lead says what needs attention comes first, and the tour starts at Today, but the four figures sit above Today. All five role overviews share that order; changing the founder's alone would break it. Worth deciding once for all five.
- **Title.** The sidebar calls the page "Overview"; its heading says "Founder dashboard".
- **Role badge on match tiles.** `/home` hides the badge when the headline already names the role; here the headline is a translated pair, so the badge stays.

## Limits

Synthetic accounts and intercepted responses, not customer data. No message, connection request, RSVP or AI-provider call was sent. No production build was run over the dev server. Chromium and axe do not replace a screen reader, Safari or a physical phone.
