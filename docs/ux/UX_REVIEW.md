# Astra Travel UX: page-by-page review and fixes

Started 2026-11-27, on the local app with synthetic data. Each page is reviewed, fixed and checked
before the next one starts. Screenshots are in [screenshots](screenshots/).

## Design direction

- Calm, dense, plain-language screens for operations staff.
- Agents are visible and honest: the Copilot is one keystroke away on every page, agent work has one
  recognisable mark, and every number, status and run shown comes from the platform. Nothing is
  simulated.
- Phone, tablet, desktop, light and dark all work.

## 1. Shell (navigation, top bar) and Home: done

| Before                                         | After                                        |
| ---------------------------------------------- | -------------------------------------------- |
| ![Home before](screenshots/01-home-before.jpg) | ![Home after](screenshots/01-home-after.jpg) |

### Found and fixed

| Severity | What a user experienced                                                                               | Fix                                                                                                                                                   |
| -------- | ----------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Blocker  | Home said nothing needed attention while four items in the work queue were overdue.                   | Home shows the work queue: counts, and the most urgent items with time left.                                                                          |
| Blocker  | About 40 links in a flat sidebar; most were below the fold.                                           | Three fixed links and nine groups by job. A person's own groups start open.                                                                           |
| Blocker  | The product did not look or behave like an agentic platform; the Copilot was a page deep in the menu. | Ask box on Home; "Ask Copilot" (Ctrl J) opens it beside any page and keeps the conversation; agent roster, proposals waiting and latest runs on Home. |
| Major    | Home repeated the whole menu as a "Your tools" list, over 3,700 px tall.                              | Removed. Role-based action buttons, plus search.                                                                                                      |
| Major    | The top bar held only a tagline.                                                                      | Search for pages and policies (Ctrl K), which can also ask the Copilot.                                                                               |
| Major    | Developer wording: "dead-letter queue", "model key removed", "user" labels.                           | Plain sentences.                                                                                                                                      |
| Major    | The logo mark vanished on phones.                                                                     | Fixed.                                                                                                                                                |
| Minor    | The greeting used US Eastern time for everyone.                                                       | Uses the viewer's clock.                                                                                                                              |

Phone: [before](screenshots/01-home-phone-before.jpg), [after](screenshots/01-home-phone-after.jpg).
Also: [Copilot beside a page](screenshots/01-copilot-panel.jpg), [search](screenshots/01-search.jpg).

### Checked

- Type check and lint of the workbench.
- Automated accessibility checks (axe, WCAG 2.2 AA) with no violations on Home (light, dark, 320,
  390, 820 and 1280 px, three roles), search, the Copilot panel and the phone menu.
- Keyboard: Ctrl K, Enter, Ctrl J. No sideways scrolling on Home.
- All 43 pages in the end-to-end list load.
- The navigation test (updated for groups) passes on desktop and phone. The sign-out test failed once
  on phone with Keycloak's "Invalid username or password", then passed twice on rerun.
- One run over all pages logged a React server/client mismatch warning. Two reruns did not.

### Not checked

- A real Copilot answer. The question request was blocked on purpose so that no model call was made.
- A production build, and the rest of the end-to-end tests.
- Screen reader testing.

### Left for later

- An agent shows "Live" from its approval even when no model key is saved; the question then fails
  with "The AI service could not be reached". Home should say a key is missing.
- Home on an empty environment (such as Azure) needs a short set-up checklist.

## 2. Work queue: done

| Before                                               | After                                              |
| ---------------------------------------------------- | -------------------------------------------------- |
| ![Work queue before](screenshots/02-work-before.jpg) | ![Work queue after](screenshots/02-work-after.jpg) |

### Found and fixed

| Severity | What a user experienced                                                                           | Fix                                                                                                                       |
| -------- | ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Blocker  | On a phone, the owner and every action were off the screen, and the page scrolled sideways.       | Rows stack, with the actions under each item. The cause (hidden text in wide tables) is fixed for every table in the app. |
| Major    | Every row repeated a button, a drop-down and a second button.                                     | One "Take it" button and an "Assign" menu showing how much each person holds.                                             |
| Major    | A server setting name, `SMTP_URL`, appeared in four rows.                                         | Setting names are removed from what users read. Event names are written as words.                                         |
| Major    | Four count boxes and a three-field filter form came before the work, and the form needed "Apply". | Views with counts (All, Overdue, Due soon, Unassigned, Mine) and one kind menu, applied at once.                          |
| Major    | Timer settings took half the page, with wording about "the specification".                        | Behind a "Timers" button, in plain words.                                                                                 |
| Minor    | Rows did not say which account the work belonged to, or what kind it was at a glance.             | Account name, an icon per kind, and the agent mark on agent work.                                                         |

Items from an undelivered event also offer "Ask Copilot", which asks it why the delivery failed. It is
offered only there, because those are records the Copilot can read.

Phone: [before](screenshots/02-work-phone-before.jpg), [after](screenshots/02-work-phone-after.jpg).
Also: [assigning work](screenshots/02-work-assign.jpg).

### Checked

- Type check and lint. Both work queue end-to-end tests pass on desktop (the first was updated for
  the new controls; the search test now names its button exactly).
- Axe with no violations on the queue (light, dark, 320, 390, 820 and 1280 px), the Assign and kind
  menus, and the Timers window.
- An underwriter took an item, saw it under Mine, and handed it back.
- A supervisor saved a timer; the page confirms it.
- No sideways scrolling on a phone for Accounts, Audit trail, Events and Forms.

### Not checked

- The "Ask Copilot" row button: the local queue holds no undelivered event.

### Left for later

- Taking or assigning several items at once (four of the five local items share one cause).
- The worker still writes `SMTP_URL` into the message; other screens that show it need the same
  cleaning, or the message should change at its source.

## 3. Policies and the policy record: done

| Before                                                 | After                                                |
| ------------------------------------------------------ | ---------------------------------------------------- |
| ![Policies before](screenshots/03-policies-before.jpg) | ![Policies after](screenshots/03-policies-after.jpg) |
| ![Record before](screenshots/04-record-before.jpg)     | ![Record after](screenshots/04-record-after.jpg)     |

### Found and fixed

| Severity | What a user experienced                                                                                                                                                                 | Fix                                                                                                                                                 |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Blocker  | Confirming a correction could fail with "The Idempotency-Key was already used with a different request", once a similar change had been confirmed anywhere. This predates the redesign. | Each preview now has its own key.                                                                                                                   |
| Major    | Two search pages ("Find a policy" and "Policies") with different boxes and different results.                                                                                           | One Policies page: one box (number, traveller, account, country or date), status views, newest first until you search. The old address leads there. |
| Major    | The change form sat in the middle of the record, above documents and benefits, always open.                                                                                             | A "Change or cancel" button opens it over the record; the price and Confirm scroll into view.                                                       |
| Major    | The record led with internal versions; premium, cover and trip had to be hunted for.                                                                                                    | Premium, cover, trip and review period across the top; benefits, documents, billing and history below; versions last.                               |
| Major    | On a phone, benefits and documents ran off the screen.                                                                                                                                  | Lists that stack, with no sideways scrolling.                                                                                                       |
| Minor    | Raw values: `126.00`, `2026-11-28 00:01`, `FR`, "TCAN manual", "CFAR", search time in milliseconds.                                                                                     | Money, dates and countries written out; plain labels.                                                                                               |

Phone record: [before](screenshots/04-record-phone-before.jpg), [after](screenshots/04-record-phone-after.jpg).
Also: [previewing a cancellation](screenshots/04-record-service.jpg).

### Checked

- Type check and lint.
- End-to-end on desktop: the correction and cancellation journey (passes after the key fix), both work
  queue tests and the purchase journey. The navigation test passes on desktop and phone.
- Axe with no violations on the list, search, record, change window and cancelled record, in light and
  dark and at 320, 390, 820 and 1280 px. Search, redirect, "look back", and opening the schedule PDF.

### Not checked

- `policies.spec.ts` stops on this database before it reaches the policy screens: the quote it uses
  already has the option it ticks. Its policy steps were repeated in a separate check, and passed.

### Found outside the workbench: fixed

`GET /v1/plan-versions/:id` returned 500 for a plan version stored before the `servicing` field
existed. The API now reads such versions with defaults (commit `d8bfdca`, made in another session).
After restarting the API, `documents.spec.ts` passes on desktop.

## 4. Every page: shared fixes

| Severity | What a user experienced                                                                                     | Fix                                                                                            |
| -------- | ----------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Blocker  | On phones, wide tables ran off the screen.                                                                  | Tables stack into labelled records on phones; grids with more than seven columns still scroll. |
| Major    | Forms showed raw checks such as "Too small: expected string to have >=1 characters" and "Invalid ISO date". | Plain words, and field names as they appear on the form.                                       |
| Major    | Long, technical descriptions under page titles ("dead-lettered", "specification", "prototype rater").       | One plain sentence per page; engineering words replaced across screens.                        |
| Minor    | A blank screen while pages loaded; a bare "404" for a missing record.                                       | A loading outline, and a "We couldn’t find that" page with ways on.                            |

## 5. Quotes and the traveller’s purchase pages

| Before it                                                           | Now                                                                                                            |
| ------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Extra travellers typed as comma-separated lines.                    | Add and remove travellers; the state fills from the plan; countries by name; rare fields under "More options". |
| The quote led with a form to issue the policy and raw rating codes. | Price and decision first; "Issue policy" opens when wanted; worksheets behind a disclosure.                    |
| Travellers typed two-letter country codes on an unstyled form.      | A three-step journey in the partner’s colours, a country list, clear price and payment steps.                  |
| The widget preview logged a rendering error.                        | The widget script loads after the page.                                                                        |

Screens: [quote](screenshots/05-quote-after.jpg), [traveller price](screenshots/05-journey-price-after.jpg),
[traveller on a phone](screenshots/05-journey-phone-after.jpg).

## 6. Accounts, underwriting and agents

- Accounts: status views; an account has Overview, Onboarding and Sales channels sections; onboarding
  progress on the overview; the checklist stays in view while you set things up.
- Underwriting: referrals waiting come first; a referral leads with the agent’s summary and keeps the
  decision in view; the eligibility check is grouped into traveller, trip and sale.
- Agents: the registry shows what is working, what waits for people and the month’s spend; an agent that
  is not released shows the four steps left; tools are named in words.

## 7. Products, card cover, billing, compliance and operations

Wording and layout fixes: audit entries and events in words, "My access" grouped by area, money formatted
in reports, a template for booking files, and no server setting names in delivery failures. These pages
gained the shared fixes above but were **not redesigned one by one**: plan builder, rate manuals, rating
calculator, forms and variable maps, reference data, card programmes and feeds, billing and compliance.

## Verification of sections 4 to 7, 2026-11-28

- Type check, ESLint and Prettier pass.
- Full end-to-end suite: 24 passed, 3 failed, 29 skipped (live-model tests, journeys that run on
  desktop only, and two agent configuration journeys). It includes the accessibility sweep of every
  listed screen on desktop and phone, which passed.
- The three failures were fixed or explained, and pass on rerun:
  - faded "Reference" text in form errors failed contrast (fixed; the same pass fixed three buttons
    that used a colour that does not exist);
  - the quote test ticked an option that was already ticked (the test now toggles it);
  - the card programme journey ran while the worker process had exited.
- 24 record pages pass axe, with no sideways scrolling or console errors, in light, dark and on a
  phone width.
- Not checked: the referral, rule set and billing record pages (no such record was found locally),
  a real Copilot answer and screen readers.

### Found outside the workbench: not fixed

The worker process exited on an unhandled database error (`25P04`, transaction timeout). Nothing
restarted it, so feeds and other background work stopped until it was started again.

## Backlog

### B-01 Responsive on phones, proven on Android and iOS

Asked for by the user on 2026-11-28: make sure the app is responsive and opens on Android and iOS
phones, and test it with the simulators.

Done when:

- every workbench screen and the traveller journey open, with no sideways scrolling, in Chrome on an
  Android emulator and in Safari on an iOS simulator;
- sign-in, navigation, search, the Copilot panel, forms (including date and file fields) and PDF
  links work by touch on both;
- results and screenshots are recorded here.

State, 2026-11-28: **done for Android; iOS covered by Safari's engine only.**

|                     | Android                                                                                                                            | iPhone stand-in                                                                    |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| What ran            | Android 14 emulator, Chrome 113, real touch events                                                                                 | Playwright WebKit 27.2 with iPhone 14 settings (not iOS, not a simulator)          |
| Journeys            | Sign in and out, navigation, search, Copilot, new quote, on-screen keyboard, policy record, PDF, change window, traveller purchase | The same, without the on-screen keyboard                                           |
| Every listed screen | 43 of 43 fit the screen with no console errors                                                                                     | 42 of 43; the Home miss was a timing clash in the test, and Home passed on its own |

Screens: [Android](screenshots/06-android.jpg) (taken before the three Android fixes),
[iPhone stand-in](screenshots/06-iphone-webkit.jpg).

### Found on phones and fixed

| Severity | What a user experienced                                                                                                                        | Fix                                               |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| Major    | iPhone: tapping a field zoomed the page and left it zoomed (17 screens).                                                                       | Fields use 16px text on phones and touch screens. |
| Major    | Android: pages with a country list rebuilt themselves and logged an error, because the phone names some countries differently from the server. | Country names are a fixed list.                   |
| Major    | Android: opening the Copilot raised the keyboard over its suggested questions.                                                                 | The box waits for a tap on touch devices.         |
| Minor    | Android: page text showed through the top bar while scrolling.                                                                                 | The bar is solid on phones.                       |
| Minor    | A slow phone showed tables in their desktop layout for a moment.                                                                               | Tables stack from the first paint.                |

### Not covered

- **A real iOS test.** Apple's simulator needs a Mac with Xcode. Run it there, or on an iPhone
  against the deployed environment.
- Real handsets, other Android versions, tablets in a simulator, and landscape.
- The sign-in page is Keycloak's default look on the local stack.

The production build of the workbench succeeds (first run 2026-11-28).

## Verification of the phone fixes, 2026-11-28 and 29

- Type check, ESLint and Prettier pass; the production build succeeds.
- End-to-end, the six spec files the changes touch (accounts, channels, policies, underwriting, work
  queue, workbench): all 17 runnable tests have passed on this code, on desktop and phone profiles;
  9 are skipped by design on the phone profile. They did not all pass in one run:
  - the full run passed 16 and failed the desktop screen sweep: `/search` forwarded only after the
    loading outline had been sent. It now forwards in `next.config.ts`, and the sweep passes;
  - the next rerun was spoiled by the computer going into standby; the tests it hit passed when
    rerun with the computer kept awake.
- The earliest run failed on the card programme journey: the page showed the feed as "Received" for
  60 seconds although the database had processed it in about 2. The cause was not established
  (probably slow reloads on a busy machine); the journey passed in the later full run.
- For these runs and the build, the app used the system font: the Inter download from Google was too
  slow on this network. The file was restored afterwards.
- The rule set record page passes axe, with no sideways scrolling, in light, dark and phone width.
- Not rerun since the phone fixes: the billing, catalogue, documents, feed mapping, model connection,
  plans, rating, servicing and studio specs (all passed on commit `87a0000`).
- Still unchecked: the referral and premium record pages (the local database holds neither), a real
  Copilot answer, screen readers, and iOS itself.

### Found while testing, fixed on 2026-11-29: the font download

The font came from Google when the app was started or built. When that download was slow or
blocked, the development server failed every page, and a build depended on it too (this predated the
redesign). The Inter files are now in `apps/workbench/src/app/fonts`, loaded with `next/font/local`:

- the seven files are the ones the app had already downloaded from Google (Inter 4.001, one per
  character subset), so the glyphs are the same;
- on the running app all seven load from the app itself, Latin alone is preloaded, text is drawn in
  Inter, and the browser asks Google for nothing;
- type check, ESLint, Prettier and the production build pass; the build holds all seven files
  unchanged and names Google Fonts nowhere (the end-to-end specs were not rerun for this change);
- the stand-in shown while the font loads is now sized from the file itself, which differs from the
  earlier values by under 1%;
- Inter's licence (SIL Open Font License 1.1) is beside the files as `OFL.txt`, taken from the
  Google Fonts repository.

## 8. Plan builder, 2026-11-30

The page for one plan version (`/plans/versions/…`).

| Severity | What a user experienced                                                                                        | Fix                                                                                                                                                                                                            |
| -------- | -------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Major    | Choosing a benefit showed its amounts far away in a separate "Values" list, named only by variable (`tc_max`). | Amounts sit under their benefit or upgrade, named as the catalogue names them ("Maximum", "Per day", a sub-limit), with the variable and filed range beside. An amount shared by two benefits is entered once. |
| Major    | "3 things to finish" appeared without saying which; the messages were scattered down a long page.              | A list at the top of what is left, each line opening the right part and field.                                                                                                                                 |
| Major    | One very long page of six cards; approval scrolled away.                                                       | Approval or publication stays at the top; the draft is in four parts (benefits and amounts, covered reasons, conditions, cover dates), each showing what it holds and what is left.                            |
| Major    | Nothing showed whether changes were saved; closing the tab lost them without a word.                           | "Unsaved changes", undo, a warning on leaving the browser page, and amounts outside the filed range flagged while typing.                                                                                      |
| Minor    | Approved and published versions were forms full of greyed-out controls.                                        | They read as text, showing only what the plan includes.                                                                                                                                                        |
| Minor    | Underwriters shown as codes; truncated drop-downs and placeholders.                                            | Full names; labelled fields that fit.                                                                                                                                                                          |

The checks are the platform's own rules, run when the draft is saved. No AI agent works on plans yet,
so the page shows none.

### Checked

- Type check, ESLint and Prettier pass.
- Locally, in light, dark and phone width: accessibility, no sideways scrolling, no console errors,
  unsaved changes and undo, a refused save and the jump to its field, a successful save, each part,
  arrow keys between parts, and approved and published versions read as text. All passed.
- Three small layout changes followed (approval panel order on a phone, its list of people and dates,
  one placeholder) and were not walked through again locally.
- The plan and underwriting end-to-end specs did **not** complete: the computer was too busy to open
  the browser or sign in within the time limits. Testing then moved to the cloud at the user's request.

## 9. Rating calculator and rate manuals, 2026-11-30

| Severity | What a user experienced                                                                                                                     | Fix                                                                                                                                                                                                                 |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Major    | The calculator asked about 30 questions whatever the manual used, and wanted codes typed in a special format ("DEATH:self\|family_member"). | Choosing a manual asks only what its tables read, offers the manual's own values, and lets covered reasons, removed exclusions and uncollected items be ticked. "Published manual in effect" still asks everything. |
| Major    | The result was a long table; what raised or lowered the price had to be worked out.                                                         | The price, the formula's four figures, then each factor with its effect, then the full worksheet. A changed input marks the price as out of date.                                                                   |
| Minor    | Ratings cleared fields; on narrow screens the new price sat out of view.                                                                    | Fields keep what was typed; the price is brought into view.                                                                                                                                                         |
| Major    | The manual list did not say what was waiting for whom.                                                                                      | Views by status, progress for each manual, and the next step ("You can approve it").                                                                                                                                |
| Major    | A manual's page showed its formula as one line of symbols and its tables as hundreds of chips.                                              | The formula as ordered steps linked to tables; tables as readable grids with a finder; failed parity cases first; the parity agent shown with its true state.                                                       |

## 10. Forms and variable maps, 2026-11-30

| Severity | What a user experienced                                                                   | Fix                                                                                                                                                                     |
| -------- | ----------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Major    | The forms list did not show which editions still needed work, and had no way to find one. | A "Needs work" view and views by kind, a finder, and each edition's next step.                                                                                          |
| Major    | A form edition opened on file details and a hash; the variable map was far down.          | Where it stands (document, filing, variable map) comes first and links to each part; then the agent and the map; filings and file details follow.                       |
| Major    | Mapping a long form meant hunting for highlights and scrolling two lists.                 | A count and bar of bracketed passages mapped; "To map" and "Mapped" lists; any item can be shown in the text; "Next suggestion" walks the form; a finder for long maps. |
| Minor    | Approval did not say what was still unmapped.                                             | It says how many bracketed passages are not mapped.                                                                                                                     |

The benefit catalogue editor, reached from a schedule, was not redesigned.

Checked in the Azure environment on 2026-12-01, which found one fault, since fixed: in a new draft, wording
removed from it still counted as mapped (the platform also counts the approved version), so it was not
offered again and the count stayed full.

## Left to do

- The sign-in page’s look is Keycloak’s theme (`infra/`), outside the workbench.
- Deeper redesign of the other pages listed in section 7: the benefit catalogue editor, reference data,
  card programmes and feeds, billing and compliance.
- A plan version whose benefits were saved before the underwriter field existed does not open (API,
  `apps/api/src/routes/plans.ts`).
- Taking or assigning several queue items at once.
- Say on Home when no model key is saved, since an agent still shows "Live".
- A set-up checklist for an empty environment.
