# 02 · BackOffice access and audit

Read the [PRD](../../prd.md), [shared context](CONTEXT.md), and [progress log](PROGRESS.md) before editing. Check module 01 and read AUTH-01, AUTH-02, BO-01, BO-05, D-01, and D-07.

## Implement

- Let the designated superadmin provision individual BackOffice accounts. Build staff sign-in, account status, and the invitation and access actions supported by the current decisions. Keep development fixtures separate from production account activation and recovery.
- Issue and validate scoped BackOffice JWTs at the API boundary. Provide action-level permissions for vendor review, catalog moderation, order support, settings, and finance as their modules adopt them. Check permissions server-side for protected data and actions.
- Provide a reusable audit record for staff actions with actor, time, target, and safe before-and-after values where applicable. Exercise it through staff access changes first and expose the recording contract for later modules.

## Test, deploy, and hand off

- Verify that the designated account can provision staff and that regular staff and unauthenticated requests are denied. Test scoped token checks, disabled access, and a persisted audit record for a staff access change.
- Run **Impeccable** and **Unslop** on BackOffice sign-in, staff provisioning, permission feedback, and audit history in English and Bangla with Day and Night themes. Record both reviews and the fixes verified before deployment. [Shared frontend review](CONTEXT.md#frontend-review)
- Deploy the tested revision to `rish.bd` using the [shared release workflow](CONTEXT.md#test-and-deploy-to-rishbd). Check the deployed BackOffice sign-in path, a permitted staff action with a designated test record, and denial of anonymous access to protected routes.
- Update module 02 in [PROGRESS.md](PROGRESS.md) with the permission guard, JWT and audit contracts, and any D-01 or D-07 decision that affects downstream use.
