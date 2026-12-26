# Security Summary

This release implements comprehensive privacy, consumer-law compliance, accessibility, data minimization, and Firestore database authorization hardening across **SYMBOLIC / SYMBOLIC MUSLIMS**:

1. **Zero Third-Party Tracking & Self-Hosted Assets**:
   - Removed external Google Fonts (`fonts.googleapis.com` / `fonts.gstatic.com`) embeds from `index.html` and self-hosted `@fontsource/space-grotesk` directly from the application bundle so no third-party font host receives visitor IP addresses or browser metadata.
   - Verified zero behavioral analytics SDKs, session replay tools, or advertising pixels (`gtag`, `fbq`, `ttq`, Hotjar, etc.) exist anywhere in the codebase.
   - Confirmed zero fabricated customer reviews, ratings, or testimonials are present in storefront UI or seed data.

2. **Granular Cookie & Attribution Consent Enforcement**:
   - Added a first-visit Cookie & Storage Notice banner with explicit choices (**Accept All**, **Essential Only**, **Manage Preferences**) plus footer reopen controls (`Cookie Preferences`) and legal policy routes (`/privacy-policy`, `/terms`, `/cookie-policy`, `/refund-policy`).
   - Gated optional referral-attribution cookies/storage (`sym_applied_referral_code`, `/referrals`, `/referral_visits`) behind explicit opt-in consent (`hasReferralConsent()`). Withdrawing consent clears non-essential referral storage keys immediately.

3. **Authenticated Refund Request & Policy Consent Capture**:
   - Added an interactive Return, Exchange & Refund Request form inside `/refund-policy` enforcing required order number, email, phone, item details, reason, preferred resolution, and explicit policy consent (`consentAccepted === true` backed by `/refund_requests` Firestore schema validation).

4. **Strict Firestore Security Rules (Deployed Live)**:
   - Restricted `/users/{userId}` reads (`get`, `list`) strictly to account owners (`request.auth.uid == userId`) and verified store owners, closing anonymous user PII enumeration while replacing cross-user lookup with a non-PII `/referral_codes/{code}` index (`{ code, referrerUid, updatedAt }`).
   - Tightened owner checks (`isOwner()`) to require `request.auth.token.email_verified == true` alongside an explicit verified owner email allowlist.
   - Enforced strict schema validation, field-size caps, non-negative bounds, and privilege-escalation protections on `/orders/{orderId}`, `/referrals/{referralId}`, `/referral_visits/{visitId}`, `/privilege_passes/{passId}`, `/specimen_tracking/{specimenId}`, and `/refund_requests/{requestId}`.
   - Enforced a default deny catch-all (`match /{document=**} { allow read, write: if false; }`).

---

## PoC Verification

Each critical trust boundary was reviewed and verified against concrete abuse scenarios:

### 1. Customer PII Enumeration Blocked (`/users` vs. `/referral_codes`)
- **Abuse Scenario**: An unauthenticated client or signed-in user executes `collection(db, "users")` with a `where("referralCode", "==", "...")` query or direct `getDocs(collection(db, "users"))` to harvest customer emails, phone numbers, and street addresses.
- **Verification**:
  - In `firestore.rules`, `/users/{userId}` allows `get, list` only when `isOwner() || (isSignedIn() && request.auth.uid == userId)`. Any cross-user query fails immediately with `PERMISSION_DENIED`.
  - Checkout code validation (`src/lib/referralService.ts`) reads only `/referral_codes/{code}`, which contains `{ code, referrerUid, updatedAt }` with zero personal email, phone, or address fields, and forbids `list` queries for non-owners.

### 2. Order Status Spoofing & Price/Discount Tampering Blocked (`/orders/{orderId}`)
- **Abuse Scenario**: A signed-in attacker attempts to submit a malicious order payload with `status: "delivered"`, `paymentStatus: "paid"`, `total: -500`, `discount` exceeding `subtotal`, an inactive privilege pass, or a forged `userId` belonging to another customer.
- **Verification**:
  - `isValidCustomerOrderCreate` in `firestore.rules` enforces `data.userId == request.auth.uid`, locks `data.status in ['pending', 'pending_wa_verification']` and `data.paymentStatus in ['unpaid', 'awaiting_confirmation']`, rejects `discount > subtotal`, checks `exists(...) && get(...).data.isActive == true` for any attached `privilegePassCode`, and prevents customers from calling `update` or `delete` on `/orders/{orderId}`.
  - Unverified owner email spoofing is mitigated because `isOwner()` checks `request.auth.token.email_verified == true`.

### 3. Privilege Pass & Specimen Tracking Manipulation Blocked
- **Abuse Scenario**: An anonymous visitor runs `getDocs(collection(db, "privilege_passes"))` to scrape active discount codes, or resets `usageCount: 0` / sets arbitrary fields on `privilege_passes/{passId}` or `specimen_tracking/{specimenId}`.
- **Verification**:
  - `privilege_passes` allows `get` only by exact valid code ID and restricts `list`, `create`, and `delete` to verified owners (`isOwner()`). Signed-in customer redemptions are permitted only via `isValidPrivilegePassRedemption()`, which restricts mutations strictly to `['usageCount', 'lastUsedAt']` with `usageCount == resource.data.usageCount + 1` and `resource.data.isActive == true`.
  - `specimen_tracking` customer updates permit only `['claimedCount', 'updatedAt', 'lastClaimedAt']` increments (`resource.data.claimedCount < new <= resource.data.claimedCount + 50`).

### 4. Consent-Gated Referral Recording & Persistent Withdrawal
- **Abuse Scenario**: A visitor rejects non-essential cookies, yet visits with `?ref=CODE` and proceeds through checkout expecting no referral attribution tracking.
- **Verification**:
  - `src/App.tsx`, `src/components/Cart.tsx`, `src/components/CheckoutModal.tsx`, and `src/lib/referralService.ts` gate `?ref=` capture, `localStorage` persistence (`sym_applied_referral_code`), and `/referral_visits` / `/referrals` writes behind `hasReferralConsent()`. Declining or withdrawing referral consent purges stored referral codes immediately.

### 5. Mandatory Policy Consent on Refund Submissions (`/refund_requests/{requestId}`)
- **Abuse Scenario**: A requester attempts to insert a refund request directly via the Firestore client SDK without accepting the return/refund policy or under someone else's `userId`.
- **Verification**:
  - `isValidRefundRequestCreate` rejects any create request unless `isSignedIn()`, `data.userId == request.auth.uid`, `data.status == 'submitted'`, and `data.consentAccepted == true`.

### 6. Build, Rules Lint, and WCAG Hardening Verification
- `npx eslint firestore.rules` completed with **0 errors**, and `DeployRules` deployed the updated ruleset live to Firebase.
- Added skip-to-content navigation, semantic single `<main id="main-content">` landmarks, keyboard handlers (`Enter`/`Space`) on interactive artifact/product cards and tables, ARIA `dialog` roles on modals, visible `:focus-visible` indicators, AA accent contrast (`#b83200`), and verified claims copy across catalog metadata and detail dossiers.
