# ChatBuddy

ChatBuddy is a real-time classmate messaging web application built with React, Vite, Express 5, Firebase Authentication (Google Sign-In), and Cloud Firestore.

## Features

- **Google Authentication**: Sign in securely with Google via `signInWithPopup`; accounts and private PII are automatically initialized in Cloud Firestore.
- **Role-Based Access Control (RBAC)**: Strict Firestore security rules (`firestore.rules`) with PII isolation (`userPrivate`), `admins/{uid}` role markers, and strict chat membership enforcement so admins cannot read other users' private messages.
- **Private & Group Chats**: Deduplicated one-to-one chats (`directChats`), multi-member group chats (3+ members), group renaming, and member management by the group admin.
- **Real-Time Messaging & Presence**: Live Firestore `onSnapshot` listeners for messages, online/offline status, `last seen` timestamps, and typing indicators.
- **Read Receipts & Unread Tracking**: Single grey tick (sent) and double blue ticks (seen by recipient or all current members via `lastReadAt`), plus per-user inbox unread counts that exclude pre-join group messages.
- **Starred Messages & In-Chat Search**: Per-user message starring (`userStarred`) with a dedicated `/starred` view and keyword search inside any chat.
- **Admin Console**: Aggregated platform metrics (totals, 14-day daily activity, most active senders) and user role/activation management.

## Run Commands

```bash
# 1. Install dependencies
npm install

# 2. Start development server (Express 5 + Vite middleware on port 3000)
npm run dev

# 3. Build frontend for production
npm run build

# 4. Start production server (serves /dist with Express 5 SPA fallback)
npm start

# 5. Lint JS/JSX and Firestore security rules
npm run lint
npx eslint firestore.rules
```
