# Trade Blotter — Product Roadmap

## Purpose and status

This is the **re-baselined M1–M20 product roadmap**. It replaces the former engineering-oriented milestone list; the old milestone numbers and verification run IDs do not map one-to-one to these new numbers.

- **M1–M5: Delivered** under the new product-level grouping.
- **M5: UI Usability: Delivered** on 2026-12-20 (`npm run verify` and `npm run check:all` run `20261220T020616.163Z-2e91f7` on Node.js 22.23.5). The delivered scope includes Copy Trade ID, one Trade Details entry point, Execute/Cancel with confirmation, and the other usability work listed below.
- **M6–M20: Planned**. Their inclusion here defines direction, **not authorization to implement**.
- Dated verification records in the README, architecture, setup guide and known issues still use the former engineering labels (`M5` for the Status column and cancellation UI, `M6 Phase 1/2` for verification tooling and hiding Pending/Projected nets, `M7` for Pending-first booking and execution). Those labels are historical run names. On this roadmap, **M5 is UI Usability**, **M6 is Authentication**, and **M7 is User Management**.
- Existing code may already provide parts of a future milestone. Before each milestone, inspect the implementation, identify the actual gap, and agree on acceptance criteria rather than duplicating functionality.
- Maintain the existing trade lifecycle, auditability, exact-decimal accounting, safe migrations, automated verification, and local-only Git workflow. Do not push unless separately authorized.

## Delivered — M1 to M5

| Milestone | Name | Delivered scope |
| --- | --- | --- |
| **M1** | Initial Development — Trade Blotter (Trades & Positions) | Foundational trade capture and Trade Blotter; Buy/Sell trades, position calculations, average cost, domain rules, API, persistence, and initial UI. |
| **M2** | Trade History | Historical trade listing and details, lifecycle statuses, trade timestamps, and the ability to inspect recorded activity. |
| **M3** | Search, Sorting & Paging | Trade History search and filters, column sorting, paging, and supporting data-access/performance improvements. |
| **M4** | Trade Cancellation & Auditing | Pending-to-Cancelled lifecycle with reason and confirmation; distinct cancellation records, immutable audit history, actor/timestamp recording, and integrity/concurrency protections. Existing Pending-to-Executed behavior is retained as part of the current application baseline. |
| **M5** | UI Usability | One Trade Details entry point, Execute/Cancel with confirmation, exact-symbol search, automatic Trade History filters, full-grid typed sorting, retained filters and settings, Clear All Filters, keyboard selection, Copy Trade ID (complete id, including a cancellation record), Status column, independent tab searches, listed-position totals, Columns and Exact values, money to 2 places, and column resizing on every grid including Trade History. |

## Planned product milestones — M6 to M20

| Milestone | Name | Planned outcome |
| --- | --- | --- |
| **M6** | Authentication, Login & Logout | User accounts, sign-in/sign-out, session management, an initial administrator and forced password change on first login; passwords stored as individually salted, adaptive hashes. |
| **M7** | User Management, Roles & Claims | Administrator-managed users, roles and permissions/claims (including `CanTrade` and `CanExecute`), plus a User Profile screen showing assigned roles and effective permissions. |
| **M8** | Pending Trade Amendments | Allow authorized amendments to a **Pending** trade's quantity, price and eligible attributes while retaining before/after audit records and enforcing position limits. |
| **M9** | Executed Trade Corrections & Reversals | Correct an Executed trade through linked, auditable reversal/replacement records instead of rewriting the original execution history. |
| **M10** | Pending & Projected Exposure | Display PendingNet and ProjectedNet separately from actual ExecutedNet; extend status-based trade search and Positions search/filter views. |
| **M11** | Security Master — Initial | Create a security reference master covering all securities used by the application; backfill existing trade symbols; validate that new trades reference an active, valid security. |
| **M12** | Security Picker & Enrichment | Security Master lookup/picker when booking; additional security attributes shown in Positions and Trade Details. |
| **M13** | Price Master & Close-of-Business Prices | Maintain historical, effective-dated security prices; initially derive COB reference prices from available trades using a documented rule, and allow booking-price selection from the Price Master. |
| **M14** | Account Master & Portfolios | Model accounts, portfolios and their relationships; associate trades and positions with the appropriate account/portfolio and support portfolio-scoped views. |
| **M15** | Custodians & Brokers | Reference masters and relationships for executing brokers, clearing brokers and custodians; associate them with accounts and trades. |
| **M16** | Pre-Trade | Portfolio decisions, order staging, liquidity/compliance controls, and pre-trade risk or credit limits. |
| **M17** | Front Office / Execution | Order routing and capture of venue, algorithmic or voice executions, including execution details and controlled handoff into trades. |
| **M18** | Middle Office | Trade enrichment, validation, allocations, lifecycle events, amendments/cancellations, and P&L/risk monitoring. |
| **M19** | Back Office | Confirmations, clearing, collateral, settlement, accounting entries and regulatory-reporting workflows. |
| **M20** | Gain & Loss Calculations | Realized and unrealized gains/losses by security, trade, account and portfolio, with explicit cost-basis, mark-price and valuation-date policies. |

## M5 UI Usability — acceptance criteria

M5 was marked delivered on 2026-12-20 after `npm run verify` and `npm run check:all` (run `20261220T020616.163Z-2e91f7`) passed on Node.js 22.23.5. Later source changes after that run are not covered by those recorded results until acceptance is run again.

### M5 — UI Usability

- One **Trade Details** entry point, showing full trade information, status, timestamps, cancellation information and audit history, from Trade History and from Positions & Trade Details. Pending trades can be executed or cancelled with explicit confirmation; dismissing the confirmation changes nothing. Terminal trades are read-only.
- Exact-symbol matching in Trade History, Trading and Positions & Trade Details, with the existing partial match kept. Trading and Positions keep independent searches, including Exact symbol. MS, MSFT and MSTR stay distinct under Exact symbol.
- Trade History filters apply automatically. A date applies only when it is complete and finished (calendar, leaving the field, or submitting); typing a year, month or day one digit at a time, including with pauses, does not send a request. The same query is not sent twice.
- Positions sorting operates on the displayed **Executed net (actual position)**, Direction and average cost. Trade History and Trade Details sort every data column, by stored type, across pages on the server. Notional (quantity × price) is sorted in memory; no migration was added.
- **Clear All Filters** on each tab clears that tab only. Filters, sort, page size, column settings and the chosen position are kept across tabs and after Execute or Cancel where they still apply. A trade that no longer matches the filters leaves those results.
- If the chosen position is hidden by a search or no longer listed, its selection and trades are cleared. Clear All Filters in Positions & Trade Details also clears the chosen position. A late answer cannot refill the details after the selection changed.
- Keyboard: Tab reaches the grids; Up, Down, Home, End, Page Up and Page Down move and select the position they land on. Focus and selection are shown apart.
- Copy Trade ID copies the complete id from the grids and the popup, including a cancellation record id, and reports failure when the clipboard write fails.
- Trade History and Trade Details show each logical trade's Status. The page has no Status filter; the API's `status` parameter remains, and Cancel a Pending trade uses it.
- Columns shows and hides optional columns on both Positions grids and Trade Details. Trade History has no Columns control; its columns still resize, with Reset column widths.
- Exact values shows the unrounded figure beside money shown to 2 places. Quantities and executed nets follow the same display rule.
- Node.js `>=22.13.0 <23` is supported; 22.21.0 and 22.23.5 are the verified runtimes.

### M6–M7 — Identity and authorization

- **Requested bootstrap:** an initial local administrator account with username `admin` and temporary password `admin`. Treat this as a **development-only, one-time bootstrap credential**, not a production-safe password. Force a password change on the first successful login *before* any protected action; never allow the default password in a deployed environment. Production bootstrap must use a separately supplied secret.
- Store only a per-user salted password hash using a well-established adaptive password-hashing scheme; never store or log plaintext passwords or invent custom cryptography.
- Provide safe session handling, logout/invalidation, input validation, and sensible login abuse controls. Server endpoints enforce authorization; UI visibility alone is not a security boundary.
- Model Users, Roles, Claims/Permissions, and user-role and role-claim relationships. Candidate claims include `CanTrade`, `CanExecute`, `CanCancel`, `CanAmend`, `CanViewAudit` and `CanManageUsers`; finalize the authorization matrix during M7 design.
- The existing `User`/`Admin` audit labels are not verified identities today. Replace or qualify those labels once real sign-in is implemented, while preserving historical records.

### M8–M10 — Trade lifecycle and exposure

- **M8:** Only Pending trades are amendable. Preserve prior values in the audit trail, reject stale/concurrent updates, and revalidate applicable limits.
- **M9:** An Executed trade remains historically immutable; reversals/corrections must be explicitly linked and produce correct subsequent position/cost results. Define correction, reversal and replacement semantics before implementation.
- **M10:** `ExecutedNet` remains the actual position; `PendingNet` is outstanding potential exposure; `ProjectedNet = ExecutedNet + PendingNet`. Existing backend calculations may be reused, while the user-facing exposure views and advanced status-aware search are developed here.

### M11–M15 — Reference data and organizational structure

- **M11:** “All securities” means the complete set of securities the application can book, including a safe legacy-symbol backfill—not an assumption that every security worldwide can be preloaded. Define identifiers, unique keys, active/inactive status and validation policies.
- **M13:** A price inferred from trades is a **derived reference mark**, not necessarily an official market closing price. Capture source, timestamp, pricing rule, and effective/as-of date; define precedence and missing-price behavior before changing booking defaults.
- **M14–M15:** Define default handling for historical trades that have no account, portfolio, broker or custodian; do not silently misattribute them.

### M16–M20 — Extended institutional workflows

- These build on the earlier trade-capture, identity, security, price and account foundations. They extend the system toward an end-to-end investment-operations workflow, not a claim of live connectivity to brokers, venues, clearinghouses or regulators.
- **M20:** Decide lot-selection/cost-basis rules, realized versus unrealized treatment, reporting currencies, FX conversion, COB marks and valuation cutoffs before implementing figures.

## Delivery expectations for each future milestone

1. Review existing code and document the gap, dependencies, compatibility implications and acceptance criteria **before implementation**.
2. Preserve historical trades and audit records; use safe, verified migrations where needed.
3. Add domain, API, database, client and browser tests appropriate to the change, with failure-path and concurrency coverage when relevant.
4. When a task starts, and during development, run `check:fast`. That leaves failure detection out. Before declaring a milestone complete, run `verify` and the comprehensive acceptance workflow (`check:all`); distinguish platform-specific skips and benchmark warnings from failures.
5. Refresh documentation, OpenAPI/contracts and screenshots when affected, and record remaining limitations.
6. Use local commits only when approved; **never push** without separate authorization.

## Future usability backlog

- Remember filters and sorting across page reloads and sessions (tabs already keep them while the page stays open).
- Additional Pending/Projected exposure visualizations beyond M10.
