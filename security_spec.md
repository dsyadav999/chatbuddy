# ChatBuddy Firestore Security Specification

## 1. Data Invariants
1. **Identity & Email Verification**: All standard reads and writes require `request.auth != null && request.auth.token.email_verified == true`.
2. **PII Isolation**: User emails live exclusively in `/userPrivate/{userId}` and are readable only by the owner or a verified admin; `/userProfiles/{userId}` stores only public display name, photoURL, role, active state, and online/lastSeen presence.
3. **No Self-Assigned Roles**: A user creating their own `/userProfiles/{userId}` document must set `role == 'user'` and `isActive == true`, and cannot change `role` or `isActive` on update unless they are an admin.
4. **Master Gate Chat Membership**: A message under `/chats/{chatId}/messages/{messageId}` cannot exist or be read unless the caller is an active member in `/chats/{chatId}/members/{request.auth.uid}`. Even admins cannot read messages of chats they are not members of.
5. **Immutable Messages & Server Timestamps**: Messages require `senderId == request.auth.uid`, `createdAt == request.time`, and cannot be edited by another user.
6. **Group Admin Governance**: Only `groupAdminId` can rename a group chat or add/remove members in `/chats/{chatId}/members/{memberId}`.
7. **Inbox & Starred Ownership**: `/userChats/{userId}/chats/{chatId}` and `/userStarred/{userId}/messages/{messageId}` can only be listed or modified by `userId` (or inbox summary updated atomically by a verified member of `chatId` when sending a message/creating a chat).

## 2. The "Dirty Dozen" Payloads (Must Return PERMISSION_DENIED)
1. **Unverified email write**: Creating `/userProfiles/u1` with `request.auth.token.email_verified == false`.
2. **Self-promotion on registration**: Creating `/userProfiles/u1` with `role: "admin"`.
3. **Profile shadow field injection**: Creating `/userProfiles/u1` with extra key `isSuperAdmin: true`.
4. **Privilege escalation on update**: Updating `/userProfiles/u1` as `u1` with `role: "admin"` or `isActive: false`.
5. **PII scraping**: Reading `/userPrivate/u2` as non-admin `u1`.
6. **Admin impersonation**: Creating `/admins/u1` as non-admin `u1`.
7. **ID poisoning**: Creating `/chats/invalid$id!` with invalid characters or >128 chars.
8. **Message sender spoofing**: Creating `/chats/c1/messages/m1` with `senderId: "u2"` while authenticated as `u1`.
9. **Client timestamp forgery**: Creating `/chats/c1/messages/m1` with `createdAt` set to a fake past `Timestamp` instead of `request.time`.
10. **Non-member message snooping**: Reading `/chats/c1/messages/m1` when `/chats/c1/members/u3` does not exist (even if `u3` is an admin).
11. **Unauthorized group rename**: Updating `/chats/g1` `name` as a regular member who is not `groupAdminId`.
12. **Blanket starred message theft**: Listing `/userStarred/u2/messages` while authenticated as `u1`.
