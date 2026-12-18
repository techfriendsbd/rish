# 09 · SSLCommerz Sandbox

Read the [PRD](../../prd.md), [shared context](CONTEXT.md), and [progress log](PROGRESS.md) before editing. Check module 08 and read COM-03, COM-06, COM-08, SF-05, and D-12. Use the current [SSLCommerz developer guide](https://developer.sslcommerz.com/doc/v4/) for provider requests and responses.

## Implement

- Connect pending online payment attempts to server-created SSLCommerz Sandbox hosted sessions. Use the stored total and currency, a unique payment reference, and server-side store credentials. Keep the COD path working independently and reflect the methods enabled on the test store.
- Receive browser returns and Instant Payment Notifications. Use the provider's Order Validation API to match reference, amount, currency, and success status before persisting a payment confirmation. Handle duplicate and out-of-order messages without changing a previously validated result incorrectly. Route late or mismatched payment results into a recorded exception for reconciliation.
- Show pending, successful, failed, and cancelled states in checkout and keep retry behavior aligned with the existing stock and order rules. Exercise the provider adapter with local fixtures when sandbox credentials or a reachable notification endpoint are unavailable.

## Test, deploy, and hand off

- Test success with and without browser return, bad amount or reference, duplicate notification, failure, cancellation, retry, and COD. If sandbox configuration is available, verify one end-to-end hosted transaction and record its result separately from fixture coverage.
- Run **Impeccable** and **Unslop** on the Rish payment selection and return screens for pending, successful, failed, and cancelled attempts in English and Bangla with Day and Night themes. Record both reviews and the fixes verified before deployment. [Shared frontend review](CONTEXT.md#frontend-review)
- Deploy the tested revision to `rish.bd` using the [shared release workflow](CONTEXT.md#test-and-deploy-to-rishbd). Run a controlled sandbox transaction through the deployed hosted-payment and notification endpoints. Verify that the order is paid only after provider validation and confirm that a replay leaves one payment record.
- Update module 09 in [PROGRESS.md](PROGRESS.md) with adapter and callback paths, configuration key names, validation and retry behavior, and the exact sandbox checks completed or still pending. Record credential availability separately from secret values.
