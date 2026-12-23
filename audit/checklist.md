# Route and workflow checklist

Both control counts include shared navigation and hidden DOM elements. Counts are snapshots, not click coverage. An open box means at least one workflow remains unverified. Test each supported role, outlet, viewport and device. Use only disposable business fixtures.

1. Follow menu, deep link, back and refresh. Confirm denied actions also fail at the API.
2. Exercise each button, keyboard shortcut, dialog, dropdown, search, filter, pagination and export. Include cancel and retry.
3. Check loading, missing data, offline and invalid responses. Try blanks, duplicate records, malformed amounts and dates, and two simultaneous submissions.
4. Create, read, edit and reverse or delete a fixture. Compare related balances, inventory, history, receipts, reports and dashboards before and after reopening.
5. Confirm keyboard access, visible errors, success feedback, focus restoration, scrolling and actions with narrow screens and long values.

| App | Pattern | Controls at 390 / 1440 | Landing path at 390 | Full workflow |
|---|---|---:|---|---|
| Management | `*` | 44 / 44 | `/missing` | ☐ |
| Management | `/` | 49 / 49 | `/dashboard` | ☐ |
| Management | `/appointments` | 53 / 53 | `/appointments` | ☐ |
| Management | `/attendance` | 54 / 54 | `/attendance` | ☐ |
| Management | `/attendance/summary` | 43 / 43 | `/attendance/summary` | ☐ |
| Management | `/bank` | 46 / 46 | `/bank` | ☐ |
| Management | `/bank/edit/:id` | 46 / 46 | `/bank` | ☐ |
| Management | `/bank/new` | 55 / 55 | `/bank/new` | ☐ |
| Management | `/budgets` | 45 / 45 | `/budgets` | ☐ |
| Management | `/contracts` | 50 / 50 | `/contracts` | ☐ |
| Management | `/contracts/groups` | 50 / 50 | `/contracts/list` | ☐ |
| Management | `/contracts/groups/:id` | 50 / 50 | `/contracts/list` | ☐ |
| Management | `/contracts/list` | 50 / 50 | `/contracts/list` | ☐ |
| Management | `/contracts/masters` | 53 / 53 | `/contracts/masters` | ☐ |
| Management | `/contracts/masters/:type` | 53 / 53 | `/contracts/masters/1` | ☐ |
| Management | `/contracts/new` | 50 / 50 | `/contracts/new` | ☐ |
| Management | `/contracts/view/:id` | 47 / 47 | `/contracts/view/1` | ☐ |
| Management | `/coupons` | 51 / 51 | `/coupons` | ☐ |
| Management | `/customers` | 54 / 54 | `/customers` | ☐ |
| Management | `/dashboard` | 49 / 49 | `/dashboard` | ☐ |
| Management | `/expenses` | 45 / 45 | `/expenses` | ☐ |
| Management | `/expenses/add` | 56 / 56 | `/expenses/add` | ☐ |
| Management | `/forgot-password` | 1 / 1 | `/forgot-password` | ☐ |
| Management | `/inventory` | 56 / 56 | `/inventory` | ☐ |
| Management | `/inventory/products/:id/sales` | 47 / 47 | `/inventory/products/1/sales` | ☐ |
| Management | `/inventory/purchase-orders` | 47 / 47 | `/inventory/purchase-orders` | ☐ |
| Management | `/inventory/purchase-orders/:id/edit` | 63 / 63 | `/inventory/purchase-orders/1/edit` | ☐ |
| Management | `/inventory/purchase-orders/new` | 53 / 53 | `/inventory/purchase-orders/new` | ☐ |
| Management | `/inventory/units` | 48 / 48 | `/inventory/units` | ☐ |
| Management | `/leave` | 51 / 51 | `/leave` | ☐ |
| Management | `/login` | 6 / 6 | `/login` | ☐ |
| Management | `/notifications` | 46 / 46 | `/notifications` | ☐ |
| Management | `/outlets` | 51 / 51 | `/outlets` | ☐ |
| Management | `/outlets/:outletId/transactions` | 53 / 53 | `/outlets/1/transactions?outletId=1&tab=budget` | ☐ |
| Management | `/outlets/transactions` | 53 / 53 | `/outlets/transactions?outletId=1&tab=budget` | ☐ |
| Management | `/packages` | 52 / 52 | `/packages` | ☐ |
| Management | `/packages/:packageId` | 47 / 47 | `/packages/1` | ☐ |
| Management | `/packages/:packageId/edit` | 54 / 54 | `/packages/1/edit` | ☐ |
| Management | `/packages/new` | 54 / 54 | `/packages/new` | ☐ |
| Management | `/payroll` | 56 / 56 | `/payroll` | ☐ |
| Management | `/payroll/commission-masters` | 54 / 54 | `/payroll/commission-masters` | ☐ |
| Management | `/pos` | 60 / 60 | `/pos` | ☐ |
| Management | `/pos-management/shift-history` | 48 / 48 | `/pos-management/shift-history` | ☐ |
| Management | `/pos-management/terminals` | 47 / 47 | `/pos-management/terminals` | ☐ |
| Management | `/pos/bills` | 59 / 59 | `/pos/bills` | ☐ |
| Management | `/pos/bills/:id` | 47 / 47 | `/pos/bills/1` | ☐ |
| Management | `/register` | 1 / 1 | `/register` | ☐ |
| Management | `/reports` | 43 / 43 | `/reports` | ☐ |
| Management | `/roles` | 45 / 45 | `/roles` | ☐ |
| Management | `/services` | 55 / 55 | `/services` | ☐ |
| Management | `/services/:id` | 49 / 49 | `/services/1` | ☐ |
| Management | `/services/add` | 58 / 58 | `/services/add` | ☐ |
| Management | `/services/categories` | 48 / 48 | `/services/categories` | ☐ |
| Management | `/services/edit/:id` | 58 / 58 | `/services/edit/1` | ☐ |
| Management | `/settings` | 58 / 58 | `/settings` | ☐ |
| Management | `/staff` | 53 / 53 | `/staff` | ☐ |
| Management | `/staff/:id` | 45 / 47 | `/staff/1` | ☐ |
| Management | `/staff/add` | 64 / 64 | `/staff/add` | ☐ |
| Management | `/staff/edit/:id` | 64 / 64 | `/staff/edit/1` | ☐ |
| Management | `/users` | 50 / 50 | `/users` | ☐ |
| Management | `/verify-otp` | 8 / 8 | `/verify-otp` | ☐ |
| Management | `/vouchers` | 54 / 54 | `/vouchers` | ☐ |
| Website | `/` | 60 / 60 | `/` | ☐ |
| Website | `/boutique` | 22 / 22 | `/boutique` | ☐ |
| Website | `/my-appointments` | 24 / 24 | `/my-appointments` | ☐ |
| Website | `/privacy-policy` | 22 / 22 | `/privacy-policy` | ☐ |
| Website | `/terms-conditions` | 22 / 22 | `/terms-conditions` | ☐ |

The bank edit redirect was corrected after this run. See [targeted retest](bank-retest.txt). The group routes redirect to the contract list in the router.
