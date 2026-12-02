'use client';

import { type CSSProperties, ReactNode, createContext, useContext, memo, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { createPortal } from 'react-dom';
import { SideNav } from './SideNav';
import { TopBar } from './TopBar';
import { FloatingGlobalTools, GLOBAL_TOOLS_PLACEMENT, GlobalTools } from './GlobalTools';
import { MobileBottomNav } from './MobileBottomNav';
import { useSidebar } from './SidebarContext';
import { resolvePageHeader } from '@/lib/page-registry';
import { BilingualText } from '@/components/common/BilingualText';
import { PageContextualHelp } from '@/components/common/PageContextualHelp';
import { PinPageButton, isPinnablePath } from '@/components/layout/PinPageButton';
import { cn } from '@/lib/utils';
import { appShellMainClasses } from '@/lib/layout-config';
import { AIComposer } from '@/components/ai/AIComposer';
import type { AskPrompt } from '@/lib/page-questions';
import { CommandPaletteHost } from './CommandPaletteHost';
import { TOP_BANNER_STACK } from './useTopBannerHeight';
import { PageRail, type PageRailSection } from './PageRail';
import { usePageRail } from './PageRailContext';
import { PageHeaderSlot, HeroActionsSlot } from './PageHeaderSlot';
import { recordInAppView } from '@/lib/in-app-history';
import { PageLead } from './PageLead';
import { InfoHint } from '@/components/common/InfoHint';
import { PAGE_BAND, PAGE_BAND_GLYPH } from '@/components/dashboard/SectionSticker';
import { CfbGlyph } from '@/components/icons/CfbGlyph';
import { deriveTitleSticker, type TitleSticker } from '@/lib/title-sticker';
import { bilingualAria } from '@/lib/i18n/format';
import { Sparkles } from 'lucide-react';

const MemoSideNav = memo(SideNav);
const MemoTopBar = memo(TopBar);
const MemoMobileBottomNav = memo(MobileBottomNav);

/**
 * True inside an <AppShellFrame>. Lets a page keep writing `<AppShell title=…>`
 * while the chrome actually lives in the segment layout above it — adopted
 * from origin/claude/project-audit-upgrade-y2ebnr (029642e, 7c9c97d).
 */
const InAppShellFrame = createContext(false);

/** useLayoutEffect on the client, useEffect during SSR (which warns otherwise). */
const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

/**
 * The <main> elements of every mounted AppShellFrame and standalone-page
 * MainLandmark, oldest first. Only the last entry carries id="main-content"
 * at any moment; see the effect in useLandmarkMain.
 */
const mountedMains: HTMLElement[] = [];

/**
 * Keeps `main#main-content` unique while route transitions hold two page
 * landmarks in the DOM at once (axe caught the pair once on /discover). The
 * newest commit strips every earlier landmark's id and claims it, in a layout
 * effect so the duplication never reaches the screen or the accessibility
 * tree; when the newest landmark unmounts, the previous one claims the id
 * back. The JSX keeps the id for SSR - the type scale keys off it and the
 * skip link resolves it without waiting for hydration.
 */
function useLandmarkMain(ref: { current: HTMLElement | null }) {
  useIsoLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    mountedMains.push(el);
    for (const other of document.querySelectorAll<HTMLElement>('main#main-content')) {
      if (other !== el) other.removeAttribute('id');
    }
    el.setAttribute('id', 'main-content');
    return () => {
      const i = mountedMains.indexOf(el);
      if (i >= 0) mountedMains.splice(i, 1);
      const previous = mountedMains[mountedMains.length - 1];
      if (previous?.isConnected) previous.setAttribute('id', 'main-content');
    };
  }, []);
}

/**
 * The one <main> landmark of a standalone page (login, landing, public cards,
 * error pages) that renders no AppShellFrame. Same contract as the frame's
 * landmark: the id, the skip-link tabIndex, and the overlap dedupe.
 */
export function MainLandmark({
  children,
  className,
  ...props
}: { children: ReactNode } & Omit<React.ComponentPropsWithoutRef<'main'>, 'id' | 'tabIndex'>) {
  const ref = useRef<HTMLElement>(null);
  useLandmarkMain(ref);
  // tabIndex keeps this the skip-link target: focusable without painting an
  // outline ring.
  return (
    <main ref={ref} id="main-content" tabIndex={-1} className={cn('focus:outline-none', className)} {...props}>
      {children}
    </main>
  );
}


export type AppShellFrameProps = {
  children: ReactNode;
  /** Full-height layout (messages) — no page scroll, fills the viewport. */
  fullHeight?: boolean;
  /** A full-height page that draws Create, language, notifications and account
   *  in its own header, so it needs no top bar (docs §155). */
  toolsInPage?: boolean;
  /** Extra class on the <main> element. */
  contentClassName?: string;
};

/**
 * The persistent application chrome: sidebar, top bar, mobile nav and the
 * <main> landmark.
 *
 * Rendered by a segment `layout.tsx` rather than by each page, so navigating
 * between two pages in the same section no longer unmounts and remounts the
 * whole navigation — the sidebar keeps its scroll position, its queries are
 * not refetched, and `loading.tsx` renders inside the shell instead of
 * replacing it.
 */
export function AppShellFrame({
  children,
  fullHeight = false,
  toolsInPage = false,
  contentClassName,
}: AppShellFrameProps) {
  const { expanded, mounted } = useSidebar();
  const { pinned: railPinned, hasRail, registerGutter } = usePageRail();
  // A scrolling page keeps the strip's column free on the right, rail or not,
  // so the chat launcher has a place that is never over a card's action.
  useEffect(() => (fullHeight ? undefined : registerGutter({})), [fullHeight, registerGutter]);
  const mainRef = useRef<HTMLElement>(null);
  useLandmarkMain(mainRef);
  // Counts the pages seen in this tab, so a page's Back knows whether there
  // is one of ours to go back to (lib/in-app-history).
  const framePath = usePathname();
  useEffect(() => {
    recordInAppView();
  }, [framePath]);

  return (
    <InAppShellFrame.Provider value={true}>
      <CommandPaletteHost>
      <div
        className={cn('bg-background', fullHeight ? 'h-[100dvh] overflow-hidden' : 'min-h-[100dvh]')}
        style={{ paddingTop: TOP_BANNER_STACK }}
      >
        {/* Skip link lives once in app/layout.tsx so it is never duplicated in the tab order. */}

        {/* Fixed left sidebar — rail from `sm`, drawer from `lg`; hidden below `sm` */}
        <MemoSideNav />

        {/* Main column — offset by sidebar width on lg+ */}
        <div
          // Named group, so anything inside can lay itself out for the width
          // the rail actually leaves rather than for the viewport.
          data-rail={hasRail ? (railPinned ? 'pinned' : 'strip') : 'none'}
          // A full-height column is its own scrollport, so the phone top bar's
          // sticky offset (the height of any banner above the page) was taken
          // inside it: under the "API server is unavailable" banner the bar
          // sat 47px down, over the inbox's title. The frame already holds
          // the banner's height in its padding (docs §73).
          // A scrolling page's column fills what the banners leave: at a full
          // 100dvh under the frame's banner padding, every page scrolled by
          // the banner's height even when it had nothing more to show
          // (docs §86).
          style={fullHeight
            ? ({ '--topbar-top': '0px' } as CSSProperties)
            : { minHeight: `calc(100dvh - ${TOP_BANNER_STACK})` }}
          className={cn(
            'group/shell flex min-w-0 flex-col',
            // h-full, not 100dvh: the frame's padding holds the banners, and a
            // 100dvh column under them lost its last 47px - the bottom of the
            // inbox card, the composer of an open thread.
            fullHeight && 'h-full overflow-hidden',
            'transition-[margin-left] duration-200 ease-out',
            // Rail from `sm` (68px), drawer from `lg`. Below `sm` the nav is the
            // bottom bar and the column takes the full width.
            'sm:ml-[4.25rem]',
            (mounted ? expanded : true) ? 'lg:ml-[15rem]' : 'lg:ml-[4.25rem]',
            // The page rail, on the other side. The collapsed strip is always
            // reserved on a page that has one, so pinning and unpinning slides
            // the panel rather than reflowing the whole column twice.
            'transition-[margin-right] duration-200 ease-out',
            hasRail && railPinned ? 'lg:mr-[calc(var(--page-rail-width)+3.25rem)]' : (hasRail || !fullHeight) && 'lg:mr-[3.25rem]',
          )}
        >
          {/* The page's first block holds Create, language, notifications and
              account (docs §146); a full-height page has none, so it keeps
              the bar. */}
          <MemoTopBar desktopBar={GLOBAL_TOOLS_PLACEMENT === 'bar' || (fullHeight && !toolsInPage)} />

          {fullHeight ? (
            <main
              ref={mainRef}
              id="main-content"
              // tabIndex keeps this the skip-link target: focusable without
              // painting an outline ring.
              tabIndex={-1}
              className={cn(
                'flex min-h-0 flex-1 flex-col overflow-hidden focus:outline-none',
                // Phone clearance is the bottom nav only. The tools icon on this
                // page sits under the account initials, so the thread reaches
                // the bar. The sum is the nav's own padding, tab, and border.
                'pb-[calc(0.25rem+3.75rem+max(0.75rem,env(safe-area-inset-bottom,0px))+1px)] sm:pb-0',
                contentClassName,
              )}
            >
              {children}
            </main>
          ) : (
            <main
              ref={mainRef}
              id="main-content"
              tabIndex={-1}
              // No width cap. The column is already offset by the sidebar's own
              // width, so "full width" here means exactly the space the sidebar
              // leaves, never over it.
              className={cn(appShellMainClasses, contentClassName)}
            >
              {GLOBAL_TOOLS_PLACEMENT === 'page' ? <FloatingGlobalTools /> : null}
              {children}
            </main>
          )}

          <MemoMobileBottomNav />
        </div>
      </div>
      </CommandPaletteHost>
    </InAppShellFrame.Provider>
  );
}

type AppShellProps = {
  title?: string;
  description?: string;
  /**
   * Greek heading, for the rare page whose header cannot be a constant — a
   * count folded into the sentence, say. Everywhere else the pair lives in the
   * page registry and neither of these is passed: `resolvePageHeader` already
   * took overrides for them, but there was no prop to supply one, so a page
   * with a dynamic English description had no way to make the Greek match.
   */
  titleEl?: string;
  descriptionEl?: string;
  actions?: ReactNode;
  children: ReactNode;
  /** Show contextual help from page registry when available */
  showHelp?: boolean;
  /** Full-height layout (messages page) — no scroll, fills viewport */
  fullHeight?: boolean;
  /** With fullHeight: the page's own header holds the four global tools (docs §155). */
  toolsInPage?: boolean;
  /** Extra class on the content wrapper */
  contentClassName?: string;
  /**
   * A page that is read rather than worked in (the Feed, a profile, a need
   * card): the header and the page together held to 1440px and centred, as
   * Home is (docs §184-185). A workspace — a board, a canvas, the inbox, a
   * table — keeps the full width.
   */
  readingWidth?: boolean;
  /** Extra class on the page H1 — founder overview scales the title locally. */
  titleClassName?: string;
  /**
   * The h1 stays for the accessibility tree but is not painted — for a page
   * whose hero card already carries the greeting as its visible heading
   * (/home in hero mode, docs §132.0).
   */
  titleSrOnly?: boolean;
  /**
   * Contextual Ask AI prompt, sent when the field is empty: a pair from
   * `lib/page-questions` (sent in the reader's language) or a string built
   * from the page's data. Defaults to a question about the page title.
   * Pass `false` to hide (AI workspace, pages that already own the CTA).
   */
  askAi?: AskPrompt | false;
  /**
   * The page's supporting tools, in the right-hand rail.
   *
   * Filters, view switches, export, page settings, secondary figures - the
   * controls that are *about* the page rather than the page itself. The main
   * column then carries only what the page exists to do.
   *
   * Omit it and nothing changes: a page without a rail keeps the full width.
   */
  rail?: PageRailSection[];
  /**
   * The line under the title waits behind an ⓘ (docs §115): for a page whose
   * list is what people come back for, read once and then in the way.
   */
  leadAsHint?: boolean;
  /**
   * A tinted round sticker before the h1 — the SectionSticker idiom lifted
   * from the section heads to the page itself. `undefined` derives the mark
   * from the route (its own glyph, else its nav entry's icon — docs §135
   * A1); an explicit object wins; `false` keeps the title bare.
   */
  titleSticker?: TitleSticker | false;
};

/**
 * Page-level shell.
 *
 * Inside an <AppShellFrame> (i.e. the segment layout already mounted the
 * chrome) this renders only the page header and body, so every existing
 * `<AppShell title=…>` call site keeps working unchanged and never produces a
 * second sidebar. Outside a frame it renders the frame itself, which is how
 * pages in sections that have no layout frame continue to work.
 */
export function AppShell({
  title,
  description,
  titleEl,
  descriptionEl,
  actions,
  children,
  showHelp = false,
  fullHeight = false,
  toolsInPage = false,
  contentClassName,
  readingWidth = false,
  titleClassName,
  titleSrOnly = false,
  askAi,
  rail,
  leadAsHint = false,
  titleSticker,
}: AppShellProps) {
  const insideFrame = useContext(InAppShellFrame);
  const pathname = usePathname() ?? '/';
  const sticker = titleSticker === false ? undefined : titleSticker ?? deriveTitleSticker(pathname);
  const resolved = resolvePageHeader(pathname, { title, description, titleEl, descriptionEl });
  const pageTitle = resolved.title;
  const pageTitleEl = resolved.titleEl;
  const pageDescription = resolved.description;
  const pageDescriptionEl = resolved.descriptionEl;
  const showAskAi = Boolean(pageTitle) && askAi !== false;
  // When the page's "?" affordance exists, the lead lives in the help sheet
  // (its first paragraph) and under the title only the first time this route
  // is read — the sentence is one tap away, not on every visit. It stays
  // collapsed through hydration; a macrotask after mount opens it once on the
  // first visit and stamps the route seen — deferred so the stamp belongs to
  // the visit that settled, not the StrictMode mount that unmounts again.
  const descIntoHelp = Boolean(showHelp && resolved.meta?.helpId);
  const descSeenKey = `cfb:seen-desc:${pathname}`;
  const [descSeen, setDescSeen] = useState(true);
  useEffect(() => {
    if (!descIntoHelp) return;
    const timer = window.setTimeout(() => {
      setDescSeen(localStorage.getItem(descSeenKey) === '1');
      localStorage.setItem(descSeenKey, '1');
    }, 0);
    return () => clearTimeout(timer);
  }, [descIntoHelp, descSeenKey]);
  const [metaSlot, setMetaSlot] = useState<HTMLDivElement | null>(null);
  // Under sm the page-ask field folds behind an icon in the title row (docs
  // §135 A1.4): the field stays mounted — collapsed, not unmounted — and
  // tapping the assistant mark opens it in place and focuses it.
  const [askOpen, setAskOpen] = useState(false);
  const askRef = useRef<HTMLDivElement>(null);
  const openAsk = () => {
    setAskOpen(true);
    window.requestAnimationFrame(() => askRef.current?.querySelector('input')?.focus());
  };
  // When the title is visually off (hero mode, docs §133) the header's tools
  // would float alone in an empty band; a hero card registers a corner slot
  // for them instead.
  const [heroActions, setHeroActions] = useState<HTMLElement | null>(null);
  const askAiPrompt: AskPrompt = askAi
    ? askAi
    : {
        en: `Help me with ${pageTitle ?? 'this page'}${pageDescription ? `: ${pageDescription}` : ''}. What should I do next?`,
        el: `Βοήθησέ με με τη σελίδα «${pageTitleEl ?? pageTitle ?? 'αυτή'}»${pageDescriptionEl ? `: ${pageDescriptionEl}` : ''}. Τι να κάνω μετά;`,
      };

  const headerShown = Boolean(pageTitle || pageDescription || actions || showAskAi || showHelp);
  // The header is one tinted band (B1.2): the sticker's own wash behind the
  // title row, the description, the page facts and the ask field, so every
  // page opens on colour. Off only where the title itself is not painted
  // (hero mode) or the page is full-height (the header never renders there).
  const headerBanded = headerShown && !titleSrOnly;
  const bandBg = PAGE_BAND;
  // The star that pins this page to the reader's own pages (docs §110):
  // every page with a header that can be one of them; never a home.
  const pinnable = isPinnablePath(pathname);

  const body = fullHeight ? (
    children
  ) : (
    // Inside a frame the <main> belongs to the layout above, so a page-level
    // contentClassName (e.g. overflow-x-clip on /analytics, /discover,
    // /matches, pitch-deck) lands on this wrapper instead — same clipping.
    <div className={cn(
      'w-full space-y-5',
      readingWidth && 'mx-auto max-w-[1440px]',
      // A header that shows nothing (its title for screen readers only, no
      // field) still counted for `space-y`: the hero or band began 20px
      // lower than on any other page (docs §145).
      titleSrOnly && !showAskAi && '[&>header+*]:!mt-0',
      insideFrame && contentClassName,
    )}>
      {headerShown && (
        <header
          className={cn(
            'space-y-3 [container-type:inline-size]',
            headerBanded && cn('rounded-2xl px-3 py-3 sm:rounded-3xl sm:px-6 sm:py-5', bandBg),
            // With the title for screen readers only and no field beside it,
            // the header shows nothing: out of the flow (docs §145).
            titleSrOnly && !showAskAi && 'sr-only',
          )}
        >
          {/* One header row, as in the AI Studio prototype (docs §64): the
              title on the left; the page's actions, the ask field and help on
              the right, in the same place on every page (GitHub's PageHeader,
              §55). The field joins the row only when the header itself is at
              least 64rem wide (840px on a desktop), a container query rather
              than a breakpoint, so an open page rail or a narrow window keeps
              the old layout: the field under the title, full width. That is
              what stops the mid-phrase heading breaks the field once caused
              beside the title, when it asked for 57.5rem. Below sm the actions
              wrap under the title, full width. */}
          {/* From xl the four global tools stand beside the header's grid; below
              it they take their own line above it, so the title, the page's
              actions and its field keep the full width (docs §146). */}
          <section className="flex flex-col-reverse gap-3 xl:flex-row xl:items-start">
            <div className="min-w-0 flex-1 [container-type:inline-size]">
            {/* Without the field (the homes, which ask in their own box) the
                row has no third column: an empty 18rem track took that much
                width from the title on every wide home header. */}
            <div
              className={cn(
                'grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-start gap-3',
                showAskAi
                  ? cn(
                      actions ? "[grid-template-areas:'title_title'_'actions_actions'_'ask_tools']" : "[grid-template-areas:'title_title'_'ask_tools']",
                      "sm:[grid-template-areas:'title_actions'_'ask_ask'] [@container(min-width:64rem)]:grid-cols-[minmax(0,1fr)_auto_18rem] [@container(min-width:64rem)]:[grid-template-areas:'title_actions_ask']",
                    )
                  : cn(
                      actions ? "[grid-template-areas:'title_tools'_'actions_actions']" : "[grid-template-areas:'title_tools']",
                      "sm:[grid-template-areas:'title_actions']",
                    ),
              )}
            >
              <div className={cn('min-w-0 [grid-area:title]', titleSrOnly && 'sr-only')} data-page-header="">
                {pageTitle && (
                  <div className="flex items-center gap-2.5">
                    {sticker ? (
                      /* The band's own mark (B1.2): a card squircle carrying
                         the route glyph in the band's ink. */
                      <span
                        data-keep-icon=""
                        aria-hidden="true"
                        className={cn(
                          'flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-card shadow-sm sm:h-11 sm:w-11',
                          PAGE_BAND_GLYPH,
                        )}
                      >
                        {sticker.icon ? <sticker.icon className="icon-md" /> : <CfbGlyph name={sticker.glyph ?? 'default'} className="icon-md" />}
                      </span>
                    ) : null}
                    <h1 className={cn('page-title text-balance text-xl font-semibold leading-tight tracking-tight text-foreground sm:text-2xl', titleClassName)}>
                      <BilingualText en={pageTitle} el={pageTitleEl} />
                    </h1>
                  </div>
                )}
                {pageDescription && (leadAsHint ? (
                  <InfoHint title={{ en: 'About this page', el: 'Σχετικά με τη σελίδα' }} className="mt-1">
                    <BilingualText en={pageDescription} el={pageDescriptionEl} wrap />
                  </InfoHint>
                ) : descIntoHelp ? (
                  /* Collapsed on the server and on repeat visits; it opens
                     after mount on the first read only, so there is no
                     hydration mismatch. */
                  <div hidden={descSeen}>
                    <PageLead en={pageDescription} el={pageDescriptionEl} />
                  </div>
                ) : <PageLead en={pageDescription} el={pageDescriptionEl} />)}
              </div>
              {!titleSrOnly && (actions || showHelp || pinnable || showAskAi) && (
                // One group from `sm`. On a phone its two halves take their own
                // grid places: a row for the star and help alone cost 48px on
                // every page, so they stand beside the ask field instead. In
                // hero mode (titleSrOnly) they portal into the hero card's
                // corner instead — see below.
                <div className="contents sm:flex sm:shrink-0 sm:flex-wrap sm:items-center sm:justify-end sm:gap-2 sm:[grid-area:actions]" data-page-actions="">
                  {actions ? <div className="flex min-w-0 flex-wrap items-center gap-2 [grid-area:actions] sm:contents">{actions}</div> : null}
                  {pinnable || showHelp || showAskAi ? (
                    <div className="flex items-center gap-2 self-center [grid-area:tools] sm:contents">
                      {/* A phone's "Ask about this page" opens the field; it
                          stands with the star and help, the header's other
                          two tools. At the title's end it met the page-tools
                          icon in the corner (docs §148). */}
                      {showAskAi ? (
                        <button
                          type="button"
                          aria-expanded={askOpen}
                          aria-controls="page-ask-ai"
                          aria-label={bilingualAria('Ask about this page', 'Ρωτήστε για αυτή τη σελίδα')}
                          onClick={openAsk}
                          data-keep-icon=""
                          data-phone-ask=""
                          className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-foreground/80 transition-colors hover:bg-secondary/60 hover:text-foreground focus-ring sm:hidden"
                        >
                          <Sparkles className="icon-sm" aria-hidden="true" />
                        </button>
                      ) : null}
                      {pinnable && <PinPageButton />}
                      {showHelp && <PageContextualHelp compact defaultOpen={false} />}
                    </div>
                  ) : null}
                </div>
              )}
              {showAskAi && (
                <div
                  id="page-ask-ai"
                  ref={askRef}
                  className={cn('w-full min-w-0 [grid-area:ask]', !askOpen && !titleSrOnly && 'max-sm:hidden')}
                >
                  <AIComposer
                    prompt={askAiPrompt}
                    className="w-full min-w-0"
                  />
                </div>
              )}
            </div>
            </div>
            {/* Create, language, notifications, account: at the right of the
                page's first block (docs §146). From `sm`; phones have their bar. */}
            {GLOBAL_TOOLS_PLACEMENT === 'page' && !titleSrOnly ? <GlobalTools inline className="hidden self-end sm:flex xl:self-start" /> : null}
          </section>
          {/* Always present, hidden while empty: the slot page-level notes
              portal into (PageHeaderSlot: sample-data pill, drafts). */}
          <div ref={setMetaSlot} className="flex flex-wrap items-center gap-2 empty:hidden" />
        </header>
      )}
      {/* In hero mode the header's tools portal into the hero card's corner
          slot (docs §133); with no slot registered they stay off rather than
          floating in an empty band. */}
      {titleSrOnly && heroActions && (actions || showHelp || pinnable || GLOBAL_TOOLS_PLACEMENT === 'page')
        ? createPortal(
            <div className="flex flex-wrap items-center justify-end gap-2" data-page-actions="">
              {actions}
              {pinnable ? <PinPageButton /> : null}
              {showHelp ? <PageContextualHelp compact defaultOpen={false} /> : null}
              {GLOBAL_TOOLS_PLACEMENT === 'page' ? <GlobalTools inline className="hidden sm:flex" /> : null}
            </div>,
            heroActions,
          )
        : null}
      <PageHeaderSlot.Provider value={{ inHeader: headerShown, slot: metaSlot }}>
        <HeroActionsSlot.Provider value={setHeroActions}>{children}</HeroActionsSlot.Provider>
      </PageHeaderSlot.Provider>
    </div>
  );

  // The rail travels with the body, inside or outside a frame, so a page keeps
  // its tools whichever way its section mounts the chrome.
  const withRail = rail && rail.length > 0 ? (
    <>
      {body}
      <PageRail sections={rail} />
    </>
  ) : (
    body
  );

  if (insideFrame) return withRail;

  return (
    <AppShellFrame fullHeight={fullHeight} toolsInPage={toolsInPage} contentClassName={contentClassName}>
      {withRail}
    </AppShellFrame>
  );
}
