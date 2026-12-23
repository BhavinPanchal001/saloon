# Salon management audit and release decision

**Hold production release.** The tested local workflows pass after repairs. The default Windows SQL Server deployment, real integrations, outlet boundaries and accounting rules still need acceptance testing. This audit does not certify every control.

The baseline is BhavinPanchal001/saloon at c7ae7b4. Changes are local. No deployment, remote branch change or production database operation was performed. Testing used Linux, Node 24, Chromium, a loopback MariaDB 11.8 server with the MySQL dialect, disposable schemas and synthetic fixtures. No database dump rows were imported. The API ran without its normal messaging and printer startup. Browser tests blocked external traffic.

## Coverage and evidence

The two React clients use separate routers. The management client uses Vite, React Router, Zustand and local storage. The public site uses TanStack Router and Firebase phone auth. The Express API connects through Sequelize and shares role and validation helpers with the clients. SQL Server LocalDB is the default. Some settings use JSON files or browser storage. The API has 36 controller files.

**16 functional areas**, **62 management route entries** including the index, fallback and redirects, and **5 website paths** were covered. These are route counts, not 67 distinct screens. The 134 final visits loaded both widths with no captured HTTP error responses, uncaught page exceptions, blank bodies or document-level overflow. Browser sampling at 450 ms can miss later failures, disabled controls and internal clipping. Initial and populated runs used different fixture sets. The bank edit redirect was resolved in a subsequent targeted build. The contract group redirects remain.

- [Route workflow matrix](checklist.md) and [final browser observations](final.jsonl)
- [1,308 JSX control declarations](control-checklist.md) and [260 literal API declarations](api-checklist.md). These include shared components. Full manual checks remain open.
- [Named test results](tests.txt), [management build](management-build.txt), [website build](website-build.txt), [website lint](website-lint.txt)
- [All 61 implementation and test files](files.md). The audit directory holds additional evidence and test utilities.

| Area | Executed evidence | Remaining acceptance work |
|---|---|---|
| 1. Dashboard and analytics | Summary and weekly chart rendered with fixture data at 390 and 1440 px | Reconcile all trend periods and outlet filters across midnight |
| 2. POS, invoices and payments | Mixed sale, invoice edit, cost snapshots, retries, split payments, discounts, return calculations, refund limits | Complete counter shift with real terminal, bank settlement and every reversal |
| 3. Inventory | FIFO, transfers, concurrent till locking, material conversions, archive history, barcode validation | Physical count, scanner and label printer |
| 4. Purchases and suppliers | Purchase receipt increased central stock, outlet issue decreased it, history and edit pages loaded | Supplier settlement, cancellation and partial return chain |
| 5. Employees, attendance and leave | Employee creation, edits, duplicate phones, linked account disable, attendance locks and leave rules | All punch, break and cross-midnight scheduling cases |
| 6. Payroll and commissions | Preview, concurrent save, finalize, stale source detection, historical policy, service bonus tests, tier save and reload | Business sign-off on tier and advance policy |
| 7. Contracts | Policy snapshots, revisions, document upload, reload, exact download and duplicate rejection | Group redirects, document retention and restore |
| 8. CRM and loyalty | Customer create, duplicate, update, ledger and delete, points and credit refund tests | Full repeat-visit history and reconciliation of historical phone formats |
| 9. Booking and customer site | Public booking date validation, create, owner cancellation, duplicate cancellation rejection, 5 site routes | Live Firebase SMS, first-time registration, schedule conflicts and actual delivery |
| 10. Services and packages | Mixed sale with service materials and package consumption, edit/detail loading and offline errors | Every combination of expiry, session depletion and renewal |
| 11. Coupons and vouchers | Coupon cap, limit, rollback, repeated checkout, browser apply and remove, rejection of unlinked voucher discount | Multi-use redemptions, partial reversals and expiration boundaries |
| 12. Expenses, budgets and banking | Expense overpayment, partial payment, budget ceiling, deletion, concurrent deposits, transfer conservation, insufficient funds, bank deep link | Cash book versus bank and expense ledger reconciliation, month rollover |
| 13. Reports | Ten types exported to CSV and PDF. Checked status, nonempty bytes and PDF signatures. Selected profit, rounding, timezone and CSV tests | Row-by-row totals and print layout, tax authority requirements |
| 14. Printing, shifts and messaging | Status, settings, shift history and terminal views loaded. Invoice view rendered | USB, Bluetooth, network printing, drawer, shift close, WhatsApp and SMTP |
| 15. Accounts, permissions and outlets | Staff form login, password change and rejection, authenticator challenge, denied requests, idle logout | Full role-by-outlet matrix, token revocation and separate business isolation |
| 16. Business settings and notifications | Configuration save/reload, notification requests, security and settings screens | Concurrent editors, preferences across devices and notification delivery |

No separate subscription administration, tenant provisioning or membership lifecycle was located in the mounted routes. Packages, loyalty and outlet selection do not establish tenant isolation.

## Findings by severity

Severity describes potential business impact before fixes. Related symptoms with a shared cause are grouped. “Tested” covers the specific cases in the evidence files. “Reviewed” indicates code inspection or build coverage only.

| ID | Root cause and impact | Change and verification |
|---|---|---|
| Critical 1 | Customer sign-in relied on client-side verification and could fall back to a demo code. Staff middleware accepted customer sessions. | Required Firebase Admin verification against the configured project, phone and recent authentication. Removed the fallback, separated token types and rejected old unverified portal sessions. Missing proof and session separation tested. Live positive path open. |
| Critical 2 | Staff, HR masters, contracts, attendance, audit and coupon endpoints had inconsistent login checks. Some admin checks relied on account storage type. | Added staff and role guards, limited cashier roster and bank details. Tested anonymous denial across 13 route families and selected role denials. Full outlet isolation open. |
| Critical 3 | Public booking used client-supplied account references and loose phone suffix matches. Cancellation could overwrite a changed appointment. | Limited public responses, matched full numbers, checked ownership and performed conditional updates. Wrong customer and repeat cancellation tested. Legacy local numbers need reconciliation. |
| High 1 | MariaDB exposed JSON as strings, breaking POS catalog loading and invoice staff effort. | Added dialect-aware decoding for model JSON fields. The original 45/47 suite became 47/47 before the new regressions were added. |
| High 2 | Coupon limits were checked separately from sale writes. Stale discounts could carry into another cart. Voucher amounts lacked final checks. | Locked and reconciled coupon use inside the transaction. Checked voucher linkage, customer, date, threshold and amount. Fixed coupon clearing and invoice reload. Retry, rollback, cap and browser removal tested. |
| High 3 | Payment and expense handlers coerced invalid inputs, accepted excess amounts or trusted completed status. Reads after commit could fail after saving. | Validated positive amounts, used cents, derived partial status and moved response reads into the transaction. Tested invalid, split and partial payments, deletion and rollback. |
| High 4 | Expense budgets used the unresolved outlet ID and unlocked reads. Bank balances used concurrent read-modify-write operations. | Locked budget and bank rows, ordered transfer locks, checked outlet and quantity totals. Tested budget rejection and simultaneous deposits. Independent budget edits and all ledger links remain open. |
| High 5 | Concurrent payroll updates surfaced a database conflict as HTTP 500. | Recognized the conflict and returned 409. Simultaneous save, finalization and period lock passed. |
| High 6 | Purchase reports invented supplier tax identifiers and estimated missing tax. Sales labels claimed fixed rates. Splitting odd cents could overstate tax. | Removed fabricated identifiers, speculative tax and rate labels. Split recorded tax in cents. Export tests passed. Missing tax currently contributes zero. Confirm tax and currency rules before filing. |
| High 7 | Registration, recovery, staff reset and advances could report success without saving or sending anything. Password change was a placeholder. | Directed employee setup/reset to administrator workflows. Implemented authenticated password change. Retired standalone reset with HTTP 410 and returned 501 for unsupported advances. Tested responses and password hashes. Self-service enrollment, email recovery and scheduled advances remain unavailable. |
| High 8 | Authenticator verification was disconnected from the prior password check. Email fallback logged codes. Idle timeout had no listener. | Added a short-lived challenge, blocked use as a session, limited resend, removed code logging and implemented per-tab inactivity logout. Authenticator and accelerated idle tests passed. Existing staff JWTs are not globally revoked on logout or password change. |
| High 9 | Commission saves used a timer and reverted to defaults. The screen implied automatic salary effects. | Persisted validated planning tiers in server business settings, protected saves and clarified payroll behavior. Invalid ranges rejected. Browser save and reload and disk persistence passed. No automatic new salary deduction or bonus was introduced. |
| Medium 1 | Missing handlers, icons and an incorrect website registration function caused runtime failures only on particular actions. | Fixed imports, registration call and coupon removal. TypeScript, source scan and POS browser check passed. Registration with live SMS remains open. |
| Medium 2 | Unit, package and service requests could reject without feedback or expose unloaded forms. | Added feedback, stale request guards in service editing and loading/error states. Offline and populated route checks performed. |
| Medium 3 | Bank editing navigated away before fetching records. Employee editing showed onboarding copy. Incorrect navigation paths relied on history. | Waited for account data, corrected defaults and changed edit labels and navigation. [Direct bank reload](bank-retest.txt) showed the seeded name at both widths. |
| Medium 4 | Fixed-width grids, tabs, chart labels and receipt actions overflowed. External font rejection surfaced as a website page error. | Responsive wrapping, proportional chart labels and static font links. Both widths passed the final layout sweep. |
| Low 1 | Unused synthetic attendance data, invented staff labels, duplicate keys and missing mock bindings complicated maintenance. | Removed dead generation and unreachable initialization, corrected duplicate keys and mock bindings. Targeted ESLint scan clean. |
| Low 2 | Large eager bundles and repository formatting drift remain. | Management JavaScript about 1.83 MB and website about 838 KB before gzip. No broad code splitting or repository-wide formatting applied. |

## Test procedure and limitations

- Ran 51 Node tests from the CJS suite and 59 from the isolated inventory runner. **110 passed, 0 failed**. Payroll API and contract document integrations also passed separately. The latter used temporary records and a temporary file.
- Browser login used a synthetic admin. The offline sweep intercepted dependencies with 503 responses. The populated run used separate test fixtures. A new API process read the persisted bill from the same temporary database. A complete OS, database server or Windows restart was not tested.
- In the [cart check](cart.txt), a 10% coupon on RM 12 reduced the 8% tax to RM 0.86 and the total to RM 11.66. Removal restored RM 12.96. Incorrect password feedback and logout after 31 simulated idle minutes were observed. Commission settings survived reload.
- Both Vite builds and website TypeScript passed. The targeted scan checked undefined identifiers, duplicate keys and unreachable statements in management and backend sources. Website ESLint with the formatting rule excluded had 0 errors and 6 Fast Refresh warnings. Full lint still reported **190 formatting errors and 6 warnings**.
- The management and site previews were built separately from the tracked distribution. Rebuild for deployment. The browser script expects local previews, a seeded loopback API, Chromium, Playwright and AUDIT_EMAIL / AUDIT_PASSWORD. Never point test scripts at live or shared salon data. The salary component master requires migrations. Model sync alone omitted this table, causing an initial contract HTTP 500. Installing its schema in the fixture resolved the failure.
- The server now requires FIREBASE_PROJECT_ID matching the website Firebase project for phone access. Install backend dependencies from the updated lockfile. Test phone verification, reauthentication and existing account matching in staging. Validate the SQL Server driver and locking behavior on Windows.
- Before release, reconcile the existing 8% POS convention, GST reports, RM and rupee displays and business timezone with the salon's approved policy. Confirm access boundaries with two independent businesses. Test real peripherals, disabled account revocation, offline recovery, backup restoration and peak concurrent checkout. No load, full accessibility or regulatory certification is claimed.
