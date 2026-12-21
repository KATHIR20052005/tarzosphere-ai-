# ShopEase Security Specification (Phase 0)

## 1. Data Invariants

1. **Profile Ownership & PII Isolation**: A customer profile at `users/{userId}` can only be created or updated by `request.auth.uid == userId`, and read only by `request.auth.uid == userId` or a verified store admin (`isAdmin()`). `uid` and `createdAt` are immutable after creation.
2. **Admin RBAC Protection**: Admin privilege (`isAdmin()`) requires either the verified bootstrapped owner email (`elangkathirs0@gmail.com` with `email_verified == true`) or a trusted `/admins/{request.auth.uid}` document. Clients cannot create, update, or delete `/admins/{adminId}` documents.
3. **Cart & Wishlist Isolation**: Documents in `users/{userId}/cart/{itemId}` and `users/{userId}/wishlist/{itemId}` can only be read or modified by `request.auth.uid == userId`. Quantities must be integers in `[1, 99]`.
4. **Order Ownership & Status Governance**: Every order in `orders/{orderId}` must bind `userId == request.auth.uid` and `orderId == orderId` at creation, start in `'Pending'` status, use `request.time` for `createdAt`, and cannot be deleted by any client. Customers can only `get` and `list` orders where `resource.data.userId == request.auth.uid` and can never update orders. Verified store admins (`isAdmin()`) can read all orders and update only `status` and `updatedAt` (with `updatedAt == request.time`).
5. **Contact Message Protection**: Anyone (guest or authenticated user) can create a validated message in `contactMessages/{messageId}` with `createdAt == request.time` and `userId == request.auth.uid` (or `null` when unauthenticated). Only `isAdmin()` can read or list contact messages; all client updates and deletes are denied.
6. **Global Default Deny**: Any path not explicitly matched is denied by default.

## 2. Adversarial "Dirty Dozen" Payloads

1. Unauthenticated read on `/users/userA` -> `PERMISSION_DENIED`
2. Non-admin authenticated User B reading `/users/userA` (PII leak attempt) -> `PERMISSION_DENIED`
3. Authenticated User A creating `/users/userA` with extra ghost field `isAdmin: true` -> `PERMISSION_DENIED`
4. Authenticated User A writing to `/admins/userA` to self-escalate -> `PERMISSION_DENIED`
5. Spoofed token claiming `email: 'elangkathirs0@gmail.com'` with `email_verified: false` reading `/orders` or `/contactMessages` -> `PERMISSION_DENIED`
6. Authenticated User B adding or reading items in `/users/userA/cart/1` -> `PERMISSION_DENIED`
7. Authenticated User A setting cart item `quantity: 500` or `quantity: -1` -> `PERMISSION_DENIED`
8. Non-admin User B reading or listing `/orders/SE-2026-100001` belonging to User A -> `PERMISSION_DENIED`
9. Authenticated User A creating `/orders/SE-2026-100001` with `userId: "userB"` (ownership spoofing) -> `PERMISSION_DENIED`
10. Non-admin User A creating an order with `status: "Delivered"` or updating order `status` after creation -> `PERMISSION_DENIED`
11. Admin updating an order's `finalTotalInr` or `userId` alongside `status` -> `PERMISSION_DENIED`
12. Non-admin authenticated user attempting to read or list `/contactMessages` -> `PERMISSION_DENIED`
