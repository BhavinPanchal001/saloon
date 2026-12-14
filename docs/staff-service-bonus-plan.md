# Staff Service Bonus Plan

## Goal

Allow an administrator to create a monthly staff bonus plan, configure an individual service target and bonus rate for each staff member, and apply the plan as a separate action. A staff member qualifies only after reaching the service revenue target. The rate can calculate bonus from monthly salary or credited service revenue.

## User flow

1. Open Employees and choose Bonus Target from the employee row's Actions.
2. Set that employee's monthly service revenue target, bonus rate, and percentage basis: salary or credited services.
3. Save the individual employee settings. They are available immediately to payroll calculations.
4. Payroll previews show credited service revenue, target progress, qualification, and bonus. Saving/finalizing payroll snapshots the bonus with the calculation.

## Calculation rules

- Count service and package line items on paid bills for the payroll month, crediting revenue according to the line's staff assignment/effort.
- Exclude product sales, voided bills, and returned amounts; use the net credited amount after discounts.
- At or above target, bonus = selected base × individual percentage. Below target, bonus is zero.
- Salary basis means the employee's calculated gross contract earnings for the month; service basis means that employee's credited service revenue.
- Do not silently change finalized payroll snapshots.

## Implementation outline

- Store individual target, rate, basis, and enabled state on the employee record.
- Add authenticated admin endpoint and client API calls for employee bonus settings.
- Add a Bonus Target action and editor modal to the employee table.
- Include active plan and monthly credited service totals in payroll preview and saved calculation snapshots.
- Display the bonus as an earning in payroll breakdown and totals.
- Add a migration and connect startup migration handling.

## Acceptance checks

- Staff targets and percentages are individually editable and validated.
- Each employee's settings save individually and are used by the next payroll preview.
- A 50,000 target at 5% produces 2,500 bonus when achieved, using the selected salary or service base.
- Below-target staff receive no bonus; finalized payroll retains its saved result.
