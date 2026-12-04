# Firestore Security Specification

## 1. Data Invariants
1. `profile/main` is publicly readable (`get`) so visitors see the profile photo and YouTube button placement, but only the verified site owner (`isAdmin()`) may create or update it.
2. `profile/main` never contains PII (no email, phone, or UID fields).
3. `photoDataUrl` is strictly bounded (`<= 250000` chars) and must be either `""` or start with `data:image/`.
4. `guestbook/{entryId}` entries are publicly readable (`get`, `list`) and never contain PII.
5. `guestbook/{entryId}` creation requires an authenticated, email-verified user whose `authorUid` matches `request.auth.uid`, with `createdAt == request.time`.
6. `guestbook/{entryId}` updates are forbidden (`allow update: if false`), and deletion is restricted to the original author (`existing().authorUid == request.auth.uid`) or the verified site owner (`isAdmin()`).

## 2. The "Dirty Dozen" Payloads (Must All Return PERMISSION_DENIED)
1. Unauthenticated `setDoc` on `profile/main` attempting to overwrite the profile photo.
2. Authenticated non-admin user attempting `updateDoc` on `profile/main`.
3. Admin `setDoc` on `profile/main` with unverified email (`email_verified: false`).
4. Admin `updateDoc` on `profile/main` injecting a shadow field `{ isAdmin: true }`.
5. Admin `updateDoc` on `profile/main` with oversized `photoDataUrl` (> 250,000 chars).
6. Admin `updateDoc` on `profile/main` with invalid `ytAlign: "justify"` or `ytX: 9999`.
7. Admin `setDoc` on `profile/main` with client-forged `updatedAt` instead of `request.time`.
8. Unauthenticated `addDoc` on `guestbook` trying to spam the wall.
9. Authenticated user posting to `guestbook` with spoofed `authorUid: "someone_else"`.
10. Authenticated user posting to `guestbook` with `message` > 120 characters or empty `message: ""`.
11. Authenticated user posting to `guestbook` with a ghost field `{ pinned: true }`.
12. Non-author, non-admin authenticated user attempting `deleteDoc` on another visitor's `guestbook/{entryId}`.
