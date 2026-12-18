# Rish Auth brainstorm

This is a working draft for the Auth PRD. It covers how BackOffice staff, vendors, and customers get accounts, sign in, and gain access to their respective apps.

## Product requirements

### BackOffice

- The superadmin account, `superadming@rish.bd`, creates BackOffice users.
- Each staff member signs in with their own account. Successful sign-in issues a JWT for the BackOffice API.

### Vendor Portal

1. The applicant signs up with their email address and verifies ownership of that address.
2. After verification, they reach **Become a Vendor**, complete their business profile, and upload documents such as their TIN, Trade License, and VAT Registration.
3. They submit the profile and documents for BackOffice review. Once accepted, the same account can enter the vendor workspace for the approved business.

### Customer Storefront

- Customers can register with an email address or use **Continue with Google**.
- Returning customers can sign in through the method they registered with. An explicit account-linking flow is proposed for customers who want to use both methods with one account.

## Proposed v1 design

- **Auth** is shared across all three apps. It owns identity, sign-in, and sessions. BackOffice uses short-lived JWTs scoped to its API, which validates the signature, issuer, audience, and expiry. [JWT best practices](https://www.rfc-editor.org/rfc/rfc8725.html)
- **BackOffice access** is assigned to individual staff accounts. An activation link followed by passkey enrollment is the proposed first sign-in flow for staff. The BackOffice API checks staff permissions for actions such as reviewing vendor applications.
- **Vendor onboarding** owns applications, document access, approval decisions, and store access. Applicants can sign back in to see their application status before acceptance. The working assumption is that an authorized BackOffice reviewer accepts applications. Acceptance records the reviewer and grants the applicant access to that business. Access to uploaded documents is limited to the applicant and authorized reviewers. [OWASP file upload guidance](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html)
- **Email verification** uses short-lived, single-use codes for vendor sign-in and, if selected, for direct customer email registration and sign-in. For Google sign-in, Auth links Google's stable account identifier to the Rish customer account. [Google identity guidance](https://developers.google.com/identity/gsi/web/guides/verify-google-id-token)

## Technology stack

The stack is Next.js for both frontend and backend, PostgreSQL, Drizzle, Zod, Redis, BullMQ, RabbitMQ, WebSocket, HAProxy, an API Gateway, Docker Compose, and Git-driven deployment. The backend is organized as microservices.

### Proposed responsibilities

| Area | Proposed use |
| --- | --- |
| Next.js | Build the BackOffice, Vendor Portal, and Customer Storefront interfaces. Use Next.js Route Handlers for HTTP APIs in the backend services. [Next.js Route Handlers](https://nextjs.org/docs/app/getting-started/route-handlers) |
| PostgreSQL, Drizzle, and Zod | Store accounts, staff access, and vendor application records in PostgreSQL. Give each service ownership of its schema and Drizzle migrations. Validate request and message payloads with Zod at service boundaries. |
| Redis and BullMQ | Use Redis for short-lived data such as verification attempt counters. Run retryable jobs such as sending an onboarding email in a Redis-backed BullMQ worker process. [BullMQ documentation](https://docs.bullmq.io/) |
| RabbitMQ | Publish events between services, such as notifying a downstream service that a vendor was accepted. [RabbitMQ publish/subscribe](https://www.rabbitmq.com/tutorials/tutorial-three-javascript) |
| HAProxy, API Gateway, and WebSocket | HAProxy handles public HTTPS traffic and forwards API requests to the API Gateway, which routes them to the owning service. HAProxy can forward WebSocket connections to a separate realtime process. An example use is updating an open Vendor Portal when an application's status changes. [HAProxy WebSocket routing](https://www.haproxy.com/documentation/haproxy-configuration-tutorials/protocol-support/websocket/) |
| Docker Compose and Git | Run apps, services, and workers with Docker Compose. Use a Git-triggered pipeline to build images tagged with the commit SHA, apply Drizzle migrations, and deploy the corresponding images. |

## Frontend design workflow

Use both Impeccable and Unslop on every auth UI change. Review the three auth flows on desktop and mobile in English and Bangla and in Day and Night themes. Cover expired verification codes, upload failures, and applications awaiting review. Record both reviews and any verified fixes before release. [Impeccable](https://impeccable.style/docs/) · [Unslop](https://github.com/heydamir/unslop/)

## Draft acceptance criteria

- Only the provisioned superadmin account (`superadming@rish.bd`) can create BackOffice users. A provisioned staff member receives a BackOffice JWT after signing in.
- After verifying their email, a vendor applicant reaches **Become a Vendor**, submits the business profile and documents, and can sign back in to see their own application status. Vendor API access requires acceptance and access to the approved business.
- After acceptance, the same vendor account can reach the vendor workspace using email verification.
- Both customer registration paths create a Rish customer account. A returning sign-in through the same method resolves to that account.

## Open decisions for the PRD

- Confirm how staff activate and recover their accounts, including recovery for the superadmin.
- Confirm whether vendors verify email with a code or a sign-in link, and whether customers use the same flow or a password with email verification.
- Confirm the remaining vendor profile fields, which document uploads are required for each vendor type, who can review them, and what applicants can do when changes are requested or an application is declined.
- Decide whether linking email and Google sign-in is part of v1.
- Choose the API Gateway implementation and Git deployment pipeline. Decide which auth or onboarding updates need WebSocket delivery in v1.
