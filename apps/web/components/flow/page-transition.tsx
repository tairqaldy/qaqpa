"use client";

// Cross-page transitions (flow spec §1.5, job F7). React's <ViewTransition> runs only inside a Transition:
// a <Link transitionTypes>, router.push(url, { transitionTypes }) or router.replace. Polls (plain setState),
// router.refresh() and browser Back/Forward carry no type, so they map to "none" and nothing moves.
//
//   <PageTransition>…page…</PageTransition>   a public page. PublicShell already wraps its whole frame in one,
//                                              so a page that renders <PublicShell> needs nothing more.
//   <TabTransition>…tab…</TabTransition>      a dashboard tab page (in page.tsx, not the layout)
//
// React runs enter and exit only for a <ViewTransition> that sits above every DOM node the navigation
// inserts or removes: put the wrapper outside the page's first element, never inside a <div> or <main>.
// Nested wrappers are harmless: React animates the outermost one.
// Links: forward with transitionTypes={NAV_FORWARD}, Back / Home with NAV_BACK, dashboard tabs with NAV_TAB,
// and /start step 3 → its pass page with NAV_TO_PASS (a forward slide plus the `pay-card` morph).

import { ViewTransition } from "react";
import "./view-transitions.css";

export const NAV_FORWARD = ["nav-forward"];
export const NAV_BACK = ["nav-back"];
export const NAV_TAB = ["nav-tab"];
/**
 * /start → /p/[token]: nav-forward, plus "to-pass", under which view-transitions.css names the /start card
 * ([data-pay-card]) and the pass skeleton's card `pay-card`. The pass route has a loading.tsx, so the skeleton
 * commits before the pass card, and React's own pairing (both <ViewTransition name="pay-card"> in one commit)
 * would find no partner; the CSS pair makes the card grow into the skeleton's card instead.
 */
export const NAV_TO_PASS = ["nav-forward", "to-pass"];

const NAV = { "nav-forward": "nav-forward", "nav-back": "nav-back", default: "none" } as const;
const TAB = { "nav-tab": "q-fade", default: "none" } as const;

/** The page body slides 24 px and crossfades on a typed navigation; the header (`site-header`) stays put. */
export function PageTransition({ children }: { children: React.ReactNode }) {
  return (
    <ViewTransition enter={NAV} exit={NAV} default="none">
      {children}
    </ViewTransition>
  );
}

/** Dashboard tab content crossfades in 180 ms on a `nav-tab` navigation; the sidebar and header stay still. */
export function TabTransition({ children }: { children: React.ReactNode }) {
  return (
    <ViewTransition enter={TAB} exit={TAB} default="none">
      {children}
    </ViewTransition>
  );
}
