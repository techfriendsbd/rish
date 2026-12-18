# 03 · Vendor signup and review

Read the [PRD](../../prd.md), [shared context](CONTEXT.md), and [progress log](PROGRESS.md) before editing. Check modules 01 and 02 and read AUTH-03, AUTH-04, MP-01, MP-02, BO-02 through BO-05, D-02, D-03, and D-07.

## Implement

- Start signup with email ownership verification. On success, take the applicant to **Become a Vendor**. Require the verified session at the profile, upload, and submission endpoints.
- Build the business profile form with TIN, Trade License, and VAT Registration upload fields. Follow D-03 for required fields by vendor type. Store documents privately and check applicant or reviewer access when opening them. Preserve entered fields when an upload fails and identify the document that needs attention.
- Submit the application to the BackOffice queue. Let authorized reviewers see the profile and documents, request corrections, accept, or decline with a reason. Show applicant-facing decisions and keep internal notes restricted to staff. Grant membership in the approved shop once, record the decision, and allow approved vendors to manage their shop profile.

## Test, deploy, and hand off

- Exercise signup through email verification, application, review, and shop access. Verify that a different applicant cannot open the application or documents, approval grants access only to the approved business, and a correction request preserves review history.
- Run **Impeccable** and **Unslop** on vendor email verification, profile and document uploads, approval status, and the BackOffice review queue in English and Bangla with Day and Night themes. Record both reviews and the fixes verified before deployment. [Shared frontend review](CONTEXT.md#frontend-review)
- Deploy the tested revision to `rish.bd` using the [shared release workflow](CONTEXT.md#test-and-deploy-to-rishbd). Use a designated test application to verify the redirect to **Become a Vendor** after email verification, the document form, and the authorized BackOffice review path.
- Update module 03 in [PROGRESS.md](PROGRESS.md) with application states, document access and storage contracts, membership checks, and any unresolved document policy in D-03.
