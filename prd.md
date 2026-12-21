# Rish product requirements

**Status** Draft · **Last updated** 2026-12-18

Rish is a multi-vendor marketplace for Bangladesh. Shoppers can compare offers from verified vendors and place one order across several shops. Each shop fulfills its own parcel through a courier. Vendors get a storefront, order management, and payouts. Rish earns a commission on sales.

The **Customer Storefront** serves mobile shoppers and desktop comparison shoppers. The **Vendor Portal** serves independent shops and official brand stores. **BackOffice** gives staff the tools to review vendors, moderate the catalog, manage orders, and reconcile payouts.

Use **Draft requirement** for planned behavior, **Proposal** for an approach under consideration, **Open** for a decision to make, and **In prototype** for behavior present in the workspace. When a decision is made, update the relevant requirement and acceptance criteria and add a [revision log](#revision-log) entry.

## Release scope

| Priority | Scope |
| --- | --- |
| P0 · Marketplace launch | Installable, responsive storefront web app with browsing, a multi-shop cart, guest and account checkout, parcel tracking, returns, and verified-purchase reviews. Vendors can apply, list products, fulfill their parcels, and see their earnings. BackOffice runs vendor review, catalog moderation, checkout settings, campaigns, order support, and payouts. All three apps support English and Bangla and Day and Night themes at launch. |
| P1 · Launch if ready or first follow-up | Featured shops, buyer profiles with saved addresses, wallets and sizes, wishlist and save for later, vendor chat, disputes and product Q&A, optional notification channels, bulk listing upload, shop-run vouchers and campaign participation, and vendor performance reports. |
| P2 · Later | Native apps, live selling, wholesale, subscriptions, AI listing tools, photo search, vendor ads, advanced analytics, and vendor-managed staff accounts. |

## Auth and vendor onboarding

| ID | Area | Draft requirement |
| --- | --- | --- |
| AUTH-01 | BackOffice provisioning | Only the designated superadmin account, `superadming@rish.bd`, can create BackOffice user accounts. |
| AUTH-02 | BackOffice sign-in | Each staff member signs in with an individual password and an email OTP. The superadmin password has exactly 12 characters and its OTP goes to `info@banglacraft.org`. Regular staff passwords have exactly 8 characters and OTPs go to registered work emails. Both password lengths require uppercase, lowercase, numeric and special characters from `$#?&@`. Successful sign-in issues a JWT for the BackOffice API. |
| AUTH-03 | Vendor signup and application | The applicant signs up with email and verifies ownership of the address. After verification, take them to **Become a Vendor** to complete their business profile and upload documents under MP-01. The applicant can sign back in to see their own application status. |
| AUTH-04 | Vendor access | An accepted applicant uses the same email verification flow to enter the vendor workspace. Vendor API access requires an accepted application and access to the requested business. |
| AUTH-05 | Customer registration and sign-in | A customer can register with email or **Continue with Google**. Returning through the same method opens the customer account they originally created. |
| AUTH-06 | Guest checkout | A shopper can browse and keep a cart as a guest. Require an email address in the Address step and validate its format inline before payment. The shopper can opt to create an account after ordering. |

### Acceptance criteria

| ID | Scenarios to verify |
| --- | --- |
| AUTH-01 | The designated superadmin can create a staff account. The API denies the same operation for a regular staff account and for an unauthenticated request. |
| AUTH-02 | A provisioned staff member signs in using their password and a valid single-use email OTP and receives a JWT accepted by the BackOffice API. Password proof alone does not issue a JWT. |
| AUTH-03 | Completing email verification takes the applicant to **Become a Vendor**. The profile form and its submission endpoint require a verified email. After submitting, the applicant can sign in again and view their own application status. |
| AUTH-04 | Before acceptance, the applicant can view application status and the API denies vendor access. After acceptance, the same account can enter the approved business's workspace. The vendor API denies access to businesses the account has no grant for. |
| AUTH-05 | Email registration and Google registration each create a customer account. A returning customer using their original method gets the same account. |
| AUTH-06 | A guest can enter a valid email address and place an order without creating an account. A missing or malformed email keeps the guest on the Address step, shows an error next to the email field, and preserves the cart. |

### Proposed v1 design

- A shared Auth service owns identity, sign-in, and sessions across the three apps. BackOffice JWTs are short-lived and scoped to the BackOffice API, which validates the signature, issuer, audience, and expiry.
- Staff activate their accounts through an invitation link and set their passwords. BackOffice requires a password and email OTP for sign-in and checks staff permissions for operations such as vendor review.
- Vendor onboarding owns applications, documents, decisions, and vendor access. An authorized BackOffice reviewer accepts an application. Acceptance records the reviewer and grants access to the business. Uploaded documents are accessible to the applicant and authorized reviewers.
- Vendor signup verifies email ownership before the profile step. Short-lived, single-use codes are the proposed method for vendor email verification. Direct customer email sign-in could use the same flow. Google sign-in associates Google's stable account identifier with the customer account. An explicit linking flow is proposed for customers who want to use both methods with one account.
- The marketplace package proposes using a verified `+880` mobile number for customer registration and sign-in. Its proposed SMS flow uses a six-digit code, paste and autofill, a 60-second resend wait, a five-minute expiry, at most five sends per number per hour, and a 15-minute lockout after five incorrect attempts. Users can change the number and see resend, expiry, lockout, and delivery-error states. Customer phone sign-in is open under D-10. Facebook sign-in and voice-code fallback are P1 candidates.
- Review the three auth flows with Impeccable and Unslop on desktop and mobile, including expired verification, failed uploads, and applications awaiting review. Cover both languages and themes under UX-01 through UX-03.

### Open decisions

| ID | Decision | Requirements affected |
| --- | --- | --- |
| D-01 | Confirm ownership of the designated superadmin account and OTP mailbox. Staff activate through individual work-email invitations and choose their passwords. The authorized VPS operator initializes and recovers the superadmin by generating a new password. | AUTH-01, AUTH-02 |
| D-02 | Choose email codes or links for vendors and choose the customer email credential and verification flow. | AUTH-03, AUTH-04, AUTH-05 |
| D-03 | Confirm the remaining profile fields, which document uploads are required for each vendor type, who can review them, and what applicants can do after a request for changes or a decline. | AUTH-03, AUTH-04, MP-01, BO-03 |
| D-04 | Decide whether explicit email and Google account linking is in v1 and how to handle sign-ins that present the same email address. | AUTH-05 |
| D-05 | Choose the API Gateway and Git deployment pipeline. Decide which auth or onboarding updates need WebSocket delivery in v1. | Technical direction |
| D-10 | Decide whether phone sign-in is a marketplace launch option and how a verified phone number can be linked to an existing account. Confirm how guests regain access to orders and optionally associate them with a new account. | AUTH-05, AUTH-06, SF-06 |

The foundation release uses the existing Rish VPS edge and a manually promoted, Git-tagged image. D-05 remains open for the API Gateway, automated deployment pipeline, and v1 WebSocket scope. [Release procedure](deploy/README.md)

## BackOffice functionality

**Status** Proposal

BackOffice gives Rish staff a place to review vendor applications, resolve exceptions, and see who made each decision. Start with staff access and vendor review. Add order and support workflows as the storefront begins taking orders.

### First release for vendor onboarding

| ID | Function | What staff need to do |
| --- | --- | --- |
| BO-01 | Staff access | The superadmin creates staff accounts under AUTH-01. View invitation and account status, resend an invitation, assign review permissions, and disable access when a staff member leaves. |
| BO-02 | Application queue | Search by business name, applicant email, or application ID. Filter by status and sort by submission date so reviewers can find the oldest applications and spot resubmissions. |
| BO-03 | Application review | Open the vendor profile and its uploaded documents together. Record internal notes, request specific corrections, accept, or decline with a reason. Reviewers with the relevant permission can open the TIN, Trade License, and VAT Registration documents submitted under MP-01. |
| BO-04 | Vendor directory | Search accepted businesses by name, owner email, or ID. See the linked application, approval history, and which account has access to the vendor workspace. |
| BO-05 | Audit log and decision history | Record staff actions with actor, time, affected record, and before-and-after values where applicable. Include application decisions, permission changes, listing moderation, settings, refunds, and payouts. Show the application timeline to authorized reviewers. |

**Example workflow**

1. An authorized reviewer opens a submitted application and requests a replacement document. The applicant sees the request in the Vendor Portal and receives an email. Internal review notes stay visible to authorized staff.
2. The applicant resubmits. The application returns to the review queue with its earlier decision and submission history.
3. The reviewer accepts the application. The applicant sees the new status and gains access to the approved business with the same sign-in. The application timeline records the decision and reviewer.

### Marketplace launch

| ID | Function | What staff need to do |
| --- | --- | --- |
| BO-06 | Vendor and catalog oversight | Approve, decline, or unpublish listings with a reason. Review prohibited-item and incorrect-spec reports. Suspend or reinstate vendors and show the affected listings and open orders before staff act. |
| BO-07 | Order and delivery operations | Find orders and shop sub-orders by ID, customer, or vendor. View shipment timelines, track exceptions and returns, and give authorized staff cancellation and refund actions. Show who owns the next action. |
| BO-08 | Customer and vendor support | Find the account and related orders or applications from one search. Record the issue, assign an owner, and track it to resolution. Limit access to customer and vendor details by staff permission. |
| BO-09 | Finance operations | Reconcile payments, refunds, cash-on-delivery collections, and vendor balances against orders and parcels. Show mismatches, prepare weekly payout runs with an export, and record who approved refunds or adjustments. The settlement model and providers are open under D-12. |
| BO-10 | Marketplace settings | Manage category commission and shop overrides, delivery coverage and fees, free-delivery thresholds, cash-on-delivery eligibility and fees, the return window, and default-offer ranking weights. Show when settings take effect and keep an edit history. |
| BO-12 | Category and specification management | Maintain the category tree, brands, spec templates, verification sources, search synonyms, and context rules. Route reported inaccuracies to listing moderation. |
| BO-13 | Campaign management | Schedule and publish home hero content, flash deals, and their countdown dates. Show the campaign only while it is active. |

### As operations grow

| ID | Function | What staff need to do |
| --- | --- | --- |
| BO-11 | Workload and reporting | Track application backlog and time to decision, unresolved order exceptions, and support workload. Add saved filters, assignment, and permission-scoped exports when staff volume warrants them. |
| BO-14 | Dispute resolution | Give authorized staff a parcel-level claims queue with order and shipment history, a decision reason, and an auditable refund action. |

### BackOffice decisions to make

| ID | Decision | Functions affected |
| --- | --- | --- |
| D-07 | Choose the initial staff permissions and who can grant or revoke them. Cover document access and decision authority as part of vendor review in D-03. | BO-01, BO-03, BO-05 |
| D-08 | Decide what vendor suspension means for listings, open orders, and vendor workspace access, and who can suspend or reinstate a vendor. | BO-06, BO-07 |
| D-09 | Decide which team owns cancellations, returns, refunds, failed deliveries, and payout discrepancies, and which actions staff can take in BackOffice. | BO-07, BO-08, BO-09, BO-14 |

## Customer Storefront

| ID | Area | Draft requirement |
| --- | --- | --- |
| SF-01 | Navigation and home | Provide sticky search, cart count, notifications, and mobile Home, Categories, Deals, Cart, and Account tabs. Show category shortcuts, active campaign and flash-deal countdowns, verified-vendor and buyer-protection information, and product recommendations. Use popularity and recently viewed items as the initial recommendation approach. Load more on home and hide campaigns when they end. |
| SF-02 | Search and catalog | Search across shops with autocomplete, typo tolerance, and synonyms. Offer category, price, brand, rating, verified vendor, official store, delivery, COD, and ship-from filters. Show removable filter chips, counts, and sorting by relevance, price, rating, or newest. Keep query, filters, sort, and page in the URL. Use a full-screen filter panel and incremental results on mobile, and a sidebar and numbered pages on desktop. Cards show price, vendor, delivery, rating, badges, and the price of other offers where applicable. Include useful empty and retry states. |
| SF-03 | Product and offers | Show media, promotional and regular prices, variants and stock, vendor verification and performance, delivery options and cutoff, warranty, returns, and verified reviews. Show alternative vendors and let the buyer add the selected vendor's offer. Buy now checks out that item independently of the cart. Show the specification panel in SF-07 and provide a sticky mobile purchase action bar. |
| SF-04 | Cart | Group items by shop. Show each parcel's estimated arrival, delivery fee, and progress toward free delivery. Let buyers change quantities, remove items, apply vouchers, and see price, stock, or availability changes before checkout. Keep a guest cart for 30 days and merge it at sign-in. For the same offer, take the larger quantity up to available stock and tell the buyer what was added. |
| SF-05 | Checkout | Collect or select a Bangladesh delivery address with division, district, area or thana, address line, and delivery phone number. Collect and validate the guest's email in the Address step under AUTH-06. Present Address → Delivery → Payment on mobile and one page on desktop. Show a delivery date for each parcel, Standard and eligible Express, and the supported payment options. Show the exact amount and disable unavailable choices with a reason. After placement, show the order number, payment method, total, and each parcel's estimate. A failed or cancelled payment returns to payment with the cart intact. |
| SF-06 | After purchase | Show orders and parcel timelines with courier tracking links and SMS status updates. Offer cancellation before shipping, returns for eligible items within the proposed seven-day window, refunds, and verified-purchase reviews after delivery. Add parcel disputes, vendor chat with contact-sharing controls, and email or push updates at P1. |
| SF-07 | Product specifications | Use an editable category template with groups, typed fields, units, key specs, help text, and synonyms. Prefer brand-verified values where available and label vendor-listed values. Show up to four key specifications, text search with highlighted matches and synonyms, group counts, and a key-spec filter. Expand matching groups during search and restore the previous expansion when cleared. Apply data-driven context badges for matching search or filters, nearby service, local power compatibility, and saved size where available. Let buyers report an inaccurate spec and ask the vendor when Q&A or chat is available. |

## Vendor Portal

| ID | Area | Draft requirement |
| --- | --- | --- |
| MP-01 | Business profile and documents | After email verification, show **Become a Vendor** with a business profile form and upload fields for **TIN**, **Trade License**, and **VAT Registration**. Capture the business details and payout information. A bank account or supported mobile wallet are proposed payout destinations. Submit the profile and documents to the BackOffice review queue and show status, requests for changes, and decision reasons. |
| MP-02 | Shop profile | Approved vendors can manage store name, logo, description, policies, and pickup address. Surface verified and official-brand status where approved. |
| MP-03 | Listings and stock | Let vendors create a product or make an offer on an existing catalog product. Manage variant, SKU, stock, price, photos, and category-specific spec values. Show the listing's moderation status and decision reason. Bulk CSV import is P1. |
| MP-04 | Fulfillment and returns | Let each shop confirm and pack its sub-order, obtain a label and hand it to a courier or add manual tracking where supported. Show shipment status and handle return requests for that shop's parcels. |
| MP-05 | Earnings and payouts | Show gross sales, commission, fees, net earnings, payout schedule, and payout history for the approved business. Show held and payable amounts under the agreed settlement policy. |

## Orders, pricing, and settlement

These are draft marketplace rules. The fee amounts, durations, and payout schedule are proposed defaults or policy choices. BackOffice settings control customer-facing policies where indicated.

| ID | Rule | Draft requirement |
| --- | --- | --- |
| COM-01 | Order structure | One checkout creates one parent order and one sub-order for each shop. Track parcel delivery charges, shop vouchers, status, cancellations, returns, and vendor proceeds per sub-order. Online checkout takes one payment. For cash on delivery, couriers collect the allocated amount for each parcel. |
| COM-02 | Delivery | The package default is ৳60 standard per shop and free standard delivery when that shop's subtotal reaches ৳2,000. Offer Express only when every shop in the order can serve the address. The proposed Express surcharge is ৳100 per order. Determine serviceability, delivery windows, and fees before placement and show the buyer the reason for an unavailable option. See D-06 and D-11. |
| COM-03 | Payment methods | Use **SSLCommerz Sandbox** for online payment integration and testing. Show the payment methods enabled for the configured store. bKash, Nagad, Rocket, and cards are target launch methods to confirm under D-12. The proposed cash-on-delivery (COD) fee is ৳20 per order, with eligibility based on area and order limits. Display the total with **Pay** for online methods and **Place order** for COD. |
| COM-04 | Vouchers and promotions | Apply an eligible shop voucher to its sub-order. Allocate one platform-funded voucher proportionally across eligible sub-orders. The two voucher types can combine. Apply a payment-method promotion after vouchers with a cap per order. Calculate on the server in integer poisha, with percentage discounts rounded down to whole taka. See D-13 and D-15. |
| COM-05 | Default offer | Rank eligible offers using delivered price, vendor rating, on-time dispatch, stock, and official-store or verified status. The scoring weights are BackOffice settings. Offer the remaining vendors for comparison. |
| COM-06 | Quotes and inventory | Recompute the quote on the server whenever address, delivery speed, payment method, or vouchers change. The proposed quote lifetime is 10 minutes, with earlier invalidation if price or stock changes. Show the change and require reconfirmation. Reserve stock on placement, hold stock for unpaid online orders for up to 15 minutes, and release it when the hold expires. Repeated placement requests and payment callbacks for the same transaction have one effect. |
| COM-07 | Returns and settlement | The package proposes eligibility for returns within seven days of delivery and refund to the original online payment method. Release each shop's eligible online proceeds after delivery and the return window, less commission and fees, through weekly payout runs. Commission is based on item value, with rates by category and optional shop overrides. Confirm payment-provider support, COD refunds, and the legally permitted settlement arrangement before committing to buyer-facing terms. See D-09 and D-12. |
| COM-08 | Hosted sandbox payment | Create the SSLCommerz session on the server using the stored checkout total and a unique payment reference. Redirect the buyer to hosted checkout. Receive the gateway's Instant Payment Notification (IPN) and verify the transaction reference, amount, currency, and successful status through the Order Validation API before marking the order paid. Apply payment confirmation once, even if both a browser return and an IPN arrive. Show payment status on return and let buyers retry failed or cancelled attempts. [SSLCommerz integration guide](https://developer.sslcommerz.com/doc/v4/) |

### Marketplace acceptance criteria

| Requirements | Scenarios to verify |
| --- | --- |
| SF-01, SF-02 | A mobile buyer can reach search from home, apply and remove filters, and share a URL that reloads the same results. An inactive campaign disappears using its server-provided schedule. |
| SF-03, SF-07, MP-03 | A vendor can offer a catalog product with its own price and stock. A buyer can select that offer and variant, add it to the cart or buy it directly, search specifications with synonyms, and report an inaccurate value for staff review. |
| AUTH-03, AUTH-04, MP-01, BO-03 | After verifying their email, an applicant can fill in the **Become a Vendor** profile, upload TIN, Trade License, and VAT Registration documents, and submit for review. An upload error identifies the affected document and preserves the entered profile fields. An authorized reviewer can open the submission and its documents. Approval grants access to the vendor workspace. |
| SF-04, COM-02, COM-04 | With three shops at ৳2,490, ৳1,190, and ৳1,350, only the first qualifies for free standard delivery under the draft defaults. Without vouchers the total is ৳5,150 including ৳120 delivery, ৳5,250 with Express where eligible, or ৳5,170 on Standard plus COD. A guest cart survives reload and merges within stock limits after sign-in. |
| AUTH-06, SF-05, COM-01, COM-03, COM-06 | A guest who enters a valid email address can place a multi-shop order and see every parcel. A stale quote must be refreshed. Double submission creates one order and duplicate callbacks update payment once. A failed online payment returns the buyer to the payment step with the same cart. |
| SF-05, COM-03, COM-08 | A successful SSLCommerz Sandbox payment marks the matching order paid after server-side validation, including when the buyer closes the page after paying and only the IPN arrives. Duplicate notifications yield one payment confirmation. Failed, cancelled, or mismatched attempts preserve the status of an unpaid order and show the appropriate payment result. COD places an order without opening a gateway session. |
| SF-06, MP-04, MP-05, BO-07, BO-09, COM-07 | Each vendor can view and fulfill only its own sub-order. The buyer sees parcel status separately and can request an eligible return. A return changes the affected parcel and the matching refund and vendor balance. Payout reconciliation shows the order, parcel, commission, fees, and net payable amount. |
| BO-03, BO-05, BO-06, BO-10, BO-12, BO-13 | Authorized staff can review an applicant, moderate a listing, update product templates and settings, and publish a campaign. The audit history identifies the staff member and each change. |

## Language, theme, and frontend reviews

| ID | Requirement | Scenarios to verify |
| --- | --- | --- |
| UX-01 | The Customer Storefront, Vendor Portal, and BackOffice launch in **English** and **Bangla**. Provide a language switch, shared locale catalogs, readable Bangla type, and locale-aware taka, dates, and numbers. Localize Rish-owned navigation, forms, validation, status messages, and transactional notices. | Switch languages on the current screen, retain entered data, and keep the selected language after navigation and reload. Confirm translated key and error states and the correct page language for assistive technology. |
| UX-02 | All three apps support **Day** (light) and **Night** (dark) themes with a visible, accessible switch and shared semantic design tokens. | Switch themes independently of language and retain the selection after navigation and reload. Check contrast, visible focus, and feedback states in both themes. |
| UX-03 | Use **Impeccable** and **Unslop** for every module's frontend work. Review rendered screens in English and Bangla with Day and Night themes at the applicable mobile and desktop sizes. | Record both reviews, their findings, and the fixes verified before release. Cover the states introduced or changed by the module, including errors and empty states. |

The shared header uses a black Rish logo in Day and a white Rish logo in Night. It follows the BanglaCraft Member Portal's selector pattern. The language button shows the other language as `বাংলা` or `EN`. The theme button shows a moon in Day and a sun in Night.

## Design and quality targets

| Area | Draft launch target |
| --- | --- |
| Responsive design | Design for mobile web at 390 px, verify layouts at 360 px, and cover the desktop flow at 1440 px. Use a two-column mobile product grid and adaptable desktop panels. Reserve safe-area space and keep purchase actions and keyboard focus visible. The package supplies a token system and mobile and desktop references. Use Rish naming and treat the reference content as sample data. |
| Accessibility and states | Target WCAG 2.2 AA. Use accessible names, visible focus, 44 px touch targets, reduced-motion support, and text alongside color cues. Cover loading, empty, retry, offline, slow-network, and disabled states. |
| Performance and reliability | For home, catalog, and product pages, target LCP under 2.5 s, INP under 200 ms, CLS under 0.1, and first-load JS under 200 KB gzipped per route. Measure on a mid-range Android profile with 4G simulation. Use responsive CDN images and lazy-load below the fold. Target 99.9% monthly browse and checkout availability and capacity for ten times normal traffic during campaigns. |
| Security and privacy | Keep card entry on the provider's hosted page. Protect access to buyer data and vendor documents, rate-limit sign-in and search, and guard authenticated state changes. Confirm stronger sign-in controls for staff and vendors alongside D-01 and D-02. Provide buyer account deletion and mask customer phone numbers from vendors after delivery. Confirm applicable privacy and payment obligations before launch. |
| Localization and SEO | Use Bangladesh phone and address formats and shared locale handling under UX-01. Server-render canonical product and category pages, publish sitemaps, and include Product, Offer, and AggregateRating structured data where applicable. |
| Monitoring and success measures | Record structured errors and alert on checkout and payment failures. Track search-to-product, product-to-cart and cart-to-order conversion, multi-shop order share, payment failures by method, doorstep COD refusals, delivery against promised dates, and return and dispute rates. Set target values with the team. |

## Technical direction

Use the proposed Rish microservice stack with the marketplace service contracts, data model, and delivery sequence.

| Area | Proposed responsibility |
| --- | --- |
| Apps and APIs | Build the three Next.js apps and use Route Handlers for HTTP services behind an API Gateway. HAProxy handles public HTTPS. A separate WebSocket process can deliver approved realtime updates. Use a customer session cookie and separate guest cart token alongside the BackOffice JWT. |
| Data and validation | Use PostgreSQL, service-owned Drizzle schemas and migrations, and Zod validation at service boundaries. Model shared catalog products and variants separately from each shop's offers. Model shops, membership and verification documents, carts and vouchers, orders and shop sub-orders, payments, returns, payouts, and audit history. Keep price and address snapshots on orders and support buyers whose account starts with email or Google. Start with PostgreSQL full-text search or a dedicated index behind a search service interface. |
| Background work and integrations | Use Redis for short-lived verification state, BullMQ for retryable delivery jobs such as email or SMS, and RabbitMQ for cross-service events such as vendor approval or order updates. Use provider adapters for SMS, payments, and courier integration. Run mock and sandbox flows before enabling live providers. |
| Payment gateway | Use an SSLCommerz adapter for hosted sessions, browser returns, IPN handling, and order validation. Keep sandbox store credentials in server-side configuration. Use separate credentials and endpoints for production under D-12. [SSLCommerz sandbox and live environments](https://developer.sslcommerz.com/doc/v4/) |
| Commerce service contracts | Cover session and home, search and suggestions, product and offer detail, cart changes and vouchers, checkout quote and idempotent placement, provider callbacks, orders and parcel actions, reviews, and specification reports. Return server-computed totals in poisha and structured errors for changed quotes, stock, ineligible delivery or COD, and failed payment. |
| Delivery and verification | Run apps, services, and workers with Docker Compose. Build commit-tagged images, apply migrations, and deploy from a Git-driven pipeline. Exercise pricing and settlement rules with unit tests and the critical vendor, buyer, and BackOffice journeys with mobile and desktop end-to-end tests. |

The package's build order is foundation and design tokens, storefront shell, account and guest sessions, catalog and product, cart and quote, payment and tracking, vendor and BackOffice workflows, then launch hardening. The onboarding release can run before the marketplace launch, with vendor approval and storefront order handling as launch dependencies.

## Marketplace decisions to make

| ID | Decision | Requirements affected |
| --- | --- | --- |
| D-11 | Confirm the per-shop standard fee and free-delivery threshold and whether the Express surcharge is per order or per parcel. Resolve the ৳999 order-level banner in the mockup against the proposed ৳2,000 per-shop threshold. Confirm service areas, COD eligibility, and the source of checkout prices and delivery promises. | BO-10, SF-01, SF-05, COM-02, COM-03 |
| D-12 | Confirm the live payment account and enabled methods, launch courier partners, settlement and payout arrangements, refund treatment for online and COD orders, and buyer-protection terms. The draft assumes the original method for supported online refunds and treats wallet credit as a follow-up. | BO-07, BO-09, MP-04, MP-05, SF-06, COM-03, COM-07, COM-08 |
| D-13 | Confirm real launch campaigns and method-specific offers. The illustrated bKash discount and campaign copy are sample data. | BO-13, SF-01, SF-03, COM-04 |
| D-14 | Confirm the first-visit language and theme defaults and which elements of the design reference and current Rish typography carry forward. Both languages and both themes are launch requirements. | UX-01, UX-02, UX-03, Design and quality targets |
| D-15 | Confirm how partial cancellations, returns, and COD remittances allocate platform vouchers, payment promotions, rounding remainders, and order-level charges across parcels. | BO-09, COM-01, COM-03, COM-04, COM-07 |

## Delivery estimate prototype

**Status** In prototype

- Visitors can choose a division and then a district from 64 districts across eight divisions. The estimate shows a fee in Bangladeshi taka, a range in business days, and cash-on-delivery availability for a sample parcel sent from Dhaka.
- The page supports English and Bangla. It remembers the language and the last submitted district when browser storage is available. The initial estimate is for Dhaka when there is no saved district.

| Destination | Sample fee | Estimated arrival | Cash on delivery |
| --- | --- | --- | --- |
| Dhaka district | ৳60 | 1–2 business days | Available |
| Bandarban, Khagrachhari, and Rangamati | ৳150 | 4–7 business days | Unavailable |
| All other districts | ৳120 | 2–4 business days | Available |

**Open (D-06)** Decide whether the standalone estimator belongs in the storefront and how it would get the same production delivery data as checkout. The figures above describe a sample single parcel from Dhaka. Checkout pricing and eligibility are covered by COM-02, COM-03, and D-11.

## Sources

- [Auth brainstorm](Brainstorm.md)
- Marketplace planning package, including its PRD, screen specs, design files, API contract, data model, fixtures, and backlog. [Docs folder](docs/)
- [Delivery prototype page](index.html)
- [Delivery prototype behavior and sample rates](delivery.js)
- Frontend review skills. [Impeccable](https://impeccable.style/docs/) · [Unslop](https://github.com/heydamir/unslop/)

## Revision log

| Date | Change |
| --- | --- |
| 2026-12-18 | Adopted the supplied black and white Rish logo images for the shared header. |
| 2026-12-18 | Adopted the BanglaCraft Member Portal's language and theme controls across the Rish app shells. |
| 2026-12-18 | Required English and Bangla, Day and Night themes, and Impeccable and Unslop reviews for frontend work across all three apps. |
| 2026-12-18 | Selected SSLCommerz Sandbox for payment integration and defined email verification before the vendor profile and document uploads. |
| 2026-12-18 | Adopted vendor terminology and named the app Vendor Portal. |
| 2026-12-18 | Updated guest checkout to validate the email address format before payment. |
| 2026-12-18 | Synchronized marketplace release scope, storefront flows, vendor operations, BackOffice capabilities, commerce rules, and quality targets with the planning package. Added decisions for differences in auth, pricing, settlement, and localization. |
| 2026-12-18 | Added proposed BackOffice functionality for vendor onboarding and marketplace operations. |
| 2026-12-18 | Created the first draft from the Auth brainstorm and recorded the current delivery prototype. |
