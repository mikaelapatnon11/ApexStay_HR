<<<<<<< HEAD
# ApexStay — Improved HR and Staff Management System

Built on the supplied XianFire / Node.js / Express / MySQL project structure.

## Implemented modules

- **Employee directory:** employee CRUD, position-based daily rates, Assistant/New Hire salary adjustment (95% of regular rate), archive/restore, staff accounts and role checks.
- **Scheduling:** persistent MySQL shift assignments, overnight shifts, overlap validation, approved-leave date blocking, and a date-aware available-employee selector.
- **Leave management:** one Request Leave action, pending/approved/rejected workflow, date-overlap prevention, configurable annual leave allowance (`ANNUAL_LEAVE_LIMIT`, default 15 days), approved-leave schedule blocking, and retained leave history.
- **Attendance:** auto-creates one daily record per active employee for the selected date; morning, afternoon and night in/out; breaks; Present/Absent/Late/Half Day/On Leave; edit/delete; duplicate-safe database upsert.
- **Excel attendance import:** accepts `.xlsx` and `.xls` (maximum 5 MB), matches employee code/email/database ID, validates dates, updates existing employee/date records rather than duplicating them, and returns row-level import results.
- **Payroll:** computes basic pay from the configured position daily rate and attendance days that have a saved assigned shift; applies the 5% Assistant/New Hire adjustment, ₱110/hour night differential, ₱1,000 regular-holiday bonus, ₱500 weekend bonus, and separate SSS, PhilHealth, Pag-IBIG and withholding-tax deductions. Employer contributions are stored separately and are not deducted from employee net pay.
- **Payslips:** detailed earnings/deductions print view and Export Latest Payslip, selecting the newest released payroll record and allowing Save as PDF from the browser print dialog.
- **Holiday calendar:** HR administrators can add and delete holiday dates/types used by payroll.
- **Notifications and activity:** top-position toast notifications that auto-hide; activity logs and notification history.
- **Payroll integration:** stored handoff snapshot includes employee profile, attendance, pending/approved leave requests and assigned shifts. Optional webhook delivery uses `PAYROLL_API_URL` and `PAYROLL_SYNC_TOKEN`.
- **Pagination:** list APIs use 10 records per page by default and return `{ data, pagination }`; pass `?page=2` to move through pages. Internal dropdown/report requests may use `?all=true` where the UI needs the complete option set.

## Excel attendance sheet format

A ready-to-use workbook is included at `public/templates/attendance_upload_template.xlsx`. Use the first worksheet and include these column headers (case-insensitive matching is recommended):

`employee_code`, `attendance_date`, `status`, `morning_in`, `morning_out`, `afternoon_in`, `afternoon_out`, `night_in`, `night_out`, `check_in`, `check_out`, `notes`.

Use `YYYY-MM-DD` for attendance_date and `HH:MM` for time values. Employee code is preferred; email or internal employee ID can also be used. Existing employee/date entries are updated, not duplicated.

## Payroll and statutory contribution notes

The configured position rates and additional-pay amounts follow the business rules supplied for this project. Statutory contribution calculations use the published 2025 SSS employee/employer split (5% employee / 10% employer, MSC range ₱5,000–₱35,000), the 5% PhilHealth premium split equally between employee and employer with ₱10,000–₱100,000 salary floor/ceiling, Pag-IBIG employee/employer contribution rules with a ₱10,000 fund-salary cap, and TRAIN compensation-tax withholding brackets effective 2023 onward. The program treats payroll periods of 26 or more calendar days as monthly; shorter periods are treated as semi-monthly.

**Important:** contribution tables and tax treatment can change, and individual employee circumstances (membership classifications, taxable/non-taxable pay, loans, absences, minimum-wage exemptions, and other adjustments) can affect statutory payroll. Have HR/payroll validate every prepared payroll against the current official agency tables and the company's approved payroll policy before release. Employer shares are displayed separately and are not subtracted from net pay. This project is an operational starting point, not a substitute for payroll/legal review.

## Setup (Windows / Laragon)

1. Extract the ZIP and open the `ApexStay_HR_Module` folder in VS Code.
2. Run `npm install`.
3. Copy `.env.example` to `.env` and set the MySQL host, database, username and password.
4. Start MySQL in Laragon.
5. Run `npm run migrate` (non-destructive; it creates missing tables and adds missing columns without dropping existing data).
6. Run `npm start`.
7. Open `http://localhost:3000/register` to create the first administrator account, then sign in.

Set a strong `SESSION_SECRET` and MySQL password before deployment. Configure webhook settings only if the separate Payroll application exposes the matching authenticated endpoint. Without those credentials, the handoff remains safely stored in the HR database.

## Key API endpoints

- `GET /api/employees?page=1`, `POST /api/employees`, `GET /api/employees/:id`, `PUT /api/employees/:id`
- `GET /api/schedules?page=1`, `POST /api/schedules`, `PUT /api/schedules/:id`, `DELETE /api/schedules/:id`
- `GET /api/leave?page=1`, `POST /api/leave`, `PATCH /api/leave/:id/review`
- `GET /api/attendance?page=1`, `GET /api/attendance/generate?date=YYYY-MM-DD`, `POST /api/attendance`, `PUT/DELETE /api/attendance/:id`, `POST /api/attendance/import`
- `GET/POST /api/holidays`, `PUT/DELETE /api/holidays/:id`
- `GET /api/payroll/records?page=1`, `POST /api/payroll/records`, `PATCH /api/payroll/records/:id/release`, `GET /api/payroll/latest-released`
- `POST /api/payroll/share`, `GET /api/payroll/handoffs`, `GET /api/payroll/handoffs/:reference_code`
- `GET /api/activities?page=1`, `GET /api/notifications?page=1`

Management APIs require an authenticated Admin or HR Manager account. The database migration includes HR employees, positions, schedules, leave, attendance, payroll, holidays, notifications, activity logs and payroll handoff tables.
=======
# ApexStay_HR
>>>>>>> 0030136b5d525c58b438a57f4db053d54b838e77
