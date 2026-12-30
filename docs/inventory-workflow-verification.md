# Inventory workflow fixes — verification, 30 December 2026

Base: `4667a254e44194945594614d76498acccd17d8b8` (GitHub main). Fixes are isolated from main.

## Agreed issues

| Issue | Resolution and evidence |
|---|---|
| 1. Purchase edits/deletions, negative central stock, and incorrect cost | Reverse only each original receipt's unused lot in the transaction; reject stock-affecting edits/deletes if its lot is missing or already issued. Metadata-only edits preserve the original receipt. Browser: receive 10 at RM4.35, edit to 12, delete (zero central), receive 5 at RM9.75, issue 2, sell 1 at RM15.00. Sale history showed **RM5.25** profit, and the saved bill line cost was RM9.75. Deleting the replacement receipt after issue returned 400 without changing stock. API regressions also tested other receipts being present and atomic multi-product reversal. |
| 2. Outlet Stock shows base instead of effective price | Browser verified RM31.50 at North vs RM26.75 at South; zero-price override remained RM0.00 and removal restored the base price. |
| 3. Blank transfer quantity silently becomes one | Browser blocks empty quantity; API tests reject blank, omitted, zero, negative, boolean and invalid price. |
| 4. Canceled transfer retains previous values | Browser verified outlet, quantity and override reset for the next product. |
| 5. Incorrect outlet price history | Query by the price record ID; reject composite IDs. Price changes store actor and outlet in the same transaction. Browser showed South Shampoo RM28.95 → RM29.15 and excluded North Serum. |
| 6. Manager network stock label | Manager sees scoped "This Outlet" and "Central + This Outlet"; owner/admin view retains network labels. Browser verified 10 central + 6 own = 16, not the 20-unit network total. Manager API scope regression passed. |
| 7. Inconsistent units | Browser displayed 2,000 ml available, 250 ml issued/remaining, 1,750 ml central, and 250 ml at POS. No changes to base-unit storage. |
| 8. Multiple images | Browser selected three images simultaneously and verified all three after save and reload. |
| 9. Mobile layout | Chromium 390 px viewport: all three inventory tabs had document scroll width 390 px; wide tables scroll inside their own container. |
| 10. Service/package outlet price options | Browser created, edited and removed both types. POS displayed RM56.50 for both overrides; backend verified zero overrides and base fallback. |
| 11. Archived items | Browser verified archived products remain labeled in historical stock/price rows and disappear from active product selection; new issues or price changes for inactive items are rejected. |

Per the user's decision, do not introduce Socket.IO inventory synchronization. Refresh after updates, navigation, and on window focus instead. A two-page Chromium test verified the refetch after returning to the inventory page.

## Test results

- `backend/npm run test:inventory` with the isolated MySQL schema runner: **55 passed, 0 failed, 0 skipped**. The command runs all existing `.test.js` backend tests. Eight new regressions were added; four old staff/commission fixtures were corrected to comply with the newer commission validation (no production commission rule was weakened).
- `npm run build`: passed, with existing bundle-size warning.
- Real Chromium 158 browser, React/Vite UI, Express API, MySQL 8.4.13; synthetic outlets and synthetic data only. Browser actions and database assertions were separate from the automated HTTP/service tests.
- The existing authorized out-of-stock checkout option is preserved and covered by its own regression: without the option, an insufficient-stock sale is rejected; with the option, an authorized sale may produce negative outlet stock.

## Deployment limits

- No deployment, main-branch merge, real business data, WhatsApp sends, or physical printing.
- This was a model-created, isolated MySQL test schema, not the live Windows SQL Server database. Repeat the release checks on a backed-up staging SQL Server database before merging/deploying.
- The receipt-reversal guard prevents new corruption. Historical mismatched balances or orphaned cost lots from past deletions need a separate reconciliation against actual receipts/transfers; they are not silently repaired.
- Service/package pricing uses their existing price tables. Product price audit history is repaired; service/package audit history is not added because the existing audit schema only supports product-price events.
