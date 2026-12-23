# Proposed schema

> **Status: awaiting approval.** This is a proposal. Do not create any of these tables until it is approved.

T = tenant-owned with RLS, G = global, A = managed by Better Auth. UUID ids, timestamptz times. T tables have unique `(workspace_id, id)`.

## Identity

- **A** `user`, `session`, `account`, `verification`, `organization` (= workspace), `member` (owner/admin/member), `invitation`. These are read before a workspace is chosen, so they live in a separate `auth` schema with their own role, `invoiceflow_auth`. `invoiceflow_app` gets no access.

## Work

- **T** `workspace_settings`: legal name, address, GSTIN, logo, time zone, invoice prefix (max 4 chars), default tax, payment terms, reminder schedule
- **T** `clients`: name, billing email, address, GSTIN, `archived_at`
- **T** `client_contacts`: client, email, `user_id`. Portal users live here, not in `member`, so they never use plan seats.
- **T** `projects`: client, name, `billing_type` (hourly/fixed), `rate_paise`, `fixed_fee_paise`, `archived_at`
- **T** `project_members`: project, user
- **T** `time_entries`: project, user, `started_at`, `ended_at`, `duration_minutes`, billable, note, `rate_paise` (copied). One running timer per user per workspace (partial unique index).

## Invoices

- **T** `invoices`: client, number (null while draft), status (draft/sent/partially_paid/paid/void), `issue_date`, `due_date`, subtotal, discount, `tax_label`, `tax_rate_bps`, tax, total, `amount_paid`, `amount_credited`, `seller_snapshot`, `client_snapshot`, `pdf_key`, `sent_at`, `voided_at`. Unique `(workspace_id, number)`.
- **T** `invoice_lines`: invoice, position, description, `quantity_minutes` or `quantity_milli` (exactly one), `unit_price_paise`, `amount_paise`
- **T** `invoice_time_entries`: invoice, line, `time_entry`, `released_at`. Unique `time_entry` where `released_at` is null. Voiding releases it.
- **T** `invoice_counters`: primary key `(workspace_id, series, financial_year)`, `next_value`. Format INV/26-27/0001, restarting 1 April.
- **T** `credit_notes`: invoice, number, `amount_paise`, reason
- **T** `invoice_emails`: invoice, kind (sent/reminder/receipt), unique `dedupe_key`, status, `sent_at`

## Flow A: client pays agency

- **T** `payment_accounts`: mode (`shared_test` now, `oauth` later), `razorpay_account_id`, status
- **T** `invoice_payment_orders`: invoice, unique `razorpay_order_id`, `amount_paise`, status
- **T** `invoice_payments`: invoice, method (razorpay/bank_transfer/upi_manual/cash), unique `razorpay_payment_id`, `amount_paise`, status, `paid_at`, `recorded_by`
- **G** `invoice_webhook_events`: unique `event_id`, type, payload, `received_at`, `processed_at`, error

## Flow B: agency pays InvoiceFlow

- **G** `plans`: code (starter/pro/agency), price, seat limit, client limit, invoices per month, `razorpay_plan_id`
- **T** `workspace_subscriptions`: plan, unique `razorpay_subscription_id`, status, period, `replaces_id`. One current row per workspace. Changing a UPI subscription's plan means cancelling and creating a new one.
- **T** `subscription_payments`: subscription, unique `razorpay_payment_id`, amount, status
- **G** `billing_webhook_events`: same shape as Flow A's, separate secret

## Audit

- **T** `audit_logs`: actor, action, entity, details, `created_at`. The app can only insert and read.
