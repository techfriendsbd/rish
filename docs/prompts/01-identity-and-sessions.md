# 01 · Identity and sessions

Read the [PRD](../../prd.md), [shared context](CONTEXT.md), and [progress log](PROGRESS.md) before editing. Check module 00 and read AUTH-03, AUTH-05, AUTH-06, D-02, D-04, and D-10.

## Implement

- Build the shared identity and session contracts for the Storefront, Vendor Portal, and BackOffice. Implement customer registration and returning sign-in with email and Google. Persist Google's provider identity separately from any matching email address and follow the account-linking decision in D-04.
- Provide the email ownership verification primitive used by vendor signup. Follow D-02 for the final method and keep any draft verification mechanism identifiable in development. Localize Rish-owned verification notices in English and Bangla. Provide a sign-out path and reusable session checks for downstream modules.
- Provide a guest session or cart token and server-side email-format validation for checkout. Keep phone sign-in tied to D-10. Guest checkout proceeds on a valid email address format, with cart merge and order placement owned by later modules.

## Test, deploy, and hand off

- Verify that returning email and Google users reach the same accounts as their original registration. Exercise expired or invalid email verification, logout, provider identity collisions, and guest session continuity. Record actual provider tests separately from mock tests.
- Run **Impeccable** and **Unslop** on customer sign-in, vendor email verification, and their failure and recovery states in English and Bangla with Day and Night themes. Record both reviews and the fixes verified before deployment. [Shared frontend review](CONTEXT.md#frontend-review)
- Deploy the tested revision to `rish.bd` using the [shared release workflow](CONTEXT.md#test-and-deploy-to-rishbd). Verify deployed sign-in and session handling with a designated test account, including sign-out and the guest session entry point.
- Update module 01 in [PROGRESS.md](PROGRESS.md) with identity and session schemas, provider configuration keys, guest token and identity contracts, and unresolved D-02, D-04, and D-10 dependencies.
