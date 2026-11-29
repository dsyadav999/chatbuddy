import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limitToLast,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  BLUEPRINT_LIMITS,
  OperationType,
  db,
  getTodayDateKey,
  handleFirestoreError,
  isValidFirestoreId,
  sanitizeGroupName,
  sanitizeMessageContent,
} from '../firebase.js';
import { toMillis } from '../utils/chatHelpers.js';
import { useAuth } from './AuthContext.jsx';

const ChatContext = createContext(null);
const MESSAGE_PAGE_SIZE = 30;
const TYPING_OBSERVED_TTL_MS = 12000;
const MAX_MEMBER_LISTENERS = 25;

export function ChatProvider({ children }) {
  const { user, isAuthenticated } = useAuth();
  const uid = user?.uid || null;

  const [chats, setChats] = useState([]);
  const [profiles, setProfiles] = useState([]);
  const [activeChatId, setActiveChatId] = useState(null);
  const [activeChatDoc, setActiveChatDoc] = useState(null);
  const [membersByChat, setMembersByChat] = useState({});
  const [typingTick, setTypingTick] = useState(0);
  const [messagesByChat, setMessagesByChat] = useState({});
  const [hasMoreByChat, setHasMoreByChat] = useState({});
  const [pageLimitsByChat, setPageLimitsByChat] = useState({});
  const [starredMessages, setStarredMessages] = useState([]);
  const [loadingChats, setLoadingChats] = useState(false);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [chatError, setChatError] = useState('');
  const [highlightedMessageId, setHighlightedMessageId] = useState(null);

  const lastMarkedMsgRef = useRef({});
  const highlightTimerRef = useRef(null);
  const typingObservedRef = useRef({});

  // Reset state when logged out
  useEffect(() => {
    if (!isAuthenticated || !uid) {
      setChats([]);
      setProfiles([]);
      setActiveChatId(null);
      setActiveChatDoc(null);
      setMembersByChat({});
      setMessagesByChat({});
      setHasMoreByChat({});
      setPageLimitsByChat({});
      setStarredMessages([]);
      setLoadingChats(false);
      setLoadingMessages(false);
      setLoadingOlder(false);
      setChatError('');
      setHighlightedMessageId(null);
      lastMarkedMsgRef.current = {};
      typingObservedRef.current = {};
      document.title = 'ChatBuddy — Classmate Messaging';
    }
  }, [isAuthenticated, uid]);

  // Update browser tab title with total unread count
  useEffect(() => {
    if (!isAuthenticated) {
      document.title = 'ChatBuddy — Classmate Messaging';
      return;
    }
    const totalUnread = chats.reduce((sum, c) => sum + (Number(c.unreadCount) || 0), 0);
    document.title =
      totalUnread > 0
        ? `(${totalUnread}) ChatBuddy — Classmate Messaging`
        : 'ChatBuddy — Classmate Messaging';
  }, [chats, isAuthenticated]);

  // 1. Subscribe to user's inbox list (/userChats/{uid}/chats)
  useEffect(() => {
    if (!isAuthenticated || !uid) return undefined;

    setLoadingChats(true);
    setChatError('');
    const inboxPath = `userChats/${uid}/chats`;
    const inboxQuery = query(
      collection(db, 'userChats', uid, 'chats'),
      orderBy('updatedAt', 'desc')
    );

    const unsubscribe = onSnapshot(
      inboxQuery,
      (snapshot) => {
        const list = snapshot.docs.map((d) => ({
          _id: d.id,
          ...d.data({ serverTimestamps: 'estimate' }),
        }));
        setChats(list);
        setLoadingChats(false);
      },
      (err) => {
        setLoadingChats(false);
        setChatError('Unable to load conversations.');
        handleFirestoreError(err, OperationType.LIST, inboxPath);
      }
    );

    return () => unsubscribe();
  }, [isAuthenticated, uid]);

  // 2. Subscribe to active classmate profiles (/userProfiles)
  useEffect(() => {
    if (!isAuthenticated || !uid) return undefined;

    const profilesPath = 'userProfiles';
    const profilesQuery =
      user?.role === 'admin'
        ? collection(db, 'userProfiles')
        : query(collection(db, 'userProfiles'), where('isActive', '==', true));

    const unsubscribe = onSnapshot(
      profilesQuery,
      (snapshot) => {
        const list = snapshot.docs
          .map((d) => ({
            _id: d.id,
            ...d.data({ serverTimestamps: 'estimate' }),
          }))
          .filter((p) => p.isActive !== false)
          .sort((a, b) => (a.name || '').localeCompare(b.name || ''));
        setProfiles(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, profilesPath);
      }
    );

    return () => unsubscribe();
  }, [isAuthenticated, uid, user?.role]);

  // 3. Subscribe to user's starred messages (/userStarred/{uid}/messages)
  useEffect(() => {
    if (!isAuthenticated || !uid) return undefined;

    const starredPath = `userStarred/${uid}/messages`;
    const starredQuery = query(
      collection(db, 'userStarred', uid, 'messages'),
      orderBy('starredAt', 'desc')
    );

    const unsubscribe = onSnapshot(
      starredQuery,
      (snapshot) => {
        const list = snapshot.docs.map((d) => ({
          _id: d.id,
          ...d.data({ serverTimestamps: 'estimate' }),
        }));
        setStarredMessages(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, starredPath);
      }
    );

    return () => unsubscribe();
  }, [isAuthenticated, uid]);

  const markChatAsSeen = useCallback(
    async (chatId) => {
      if (!uid || !isValidFirestoreId(chatId)) return;

      const memberPath = `chats/${chatId}/members/${uid}`;
      const inboxPath = `userChats/${uid}/chats/${chatId}`;
      const batch = writeBatch(db);
      batch.update(doc(db, 'chats', chatId, 'members', uid), {
        lastReadAt: serverTimestamp(),
      });
      batch.update(doc(db, 'userChats', uid, 'chats', chatId), {
        unreadCount: 0,
        lastReadAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      try {
        await batch.commit();
      } catch (err) {
        // Ignore if user was removed from chat simultaneously
        if (err?.code === 'not-found') return;
        handleFirestoreError(err, OperationType.UPDATE, `${memberPath}|${inboxPath}`);
      }
    },
    [uid]
  );

  // 4. Subscribe to members across user's chats for live typing & read receipts
  const trackedChatIdsKey = useMemo(() => {
    const ids = new Set(chats.slice(0, MAX_MEMBER_LISTENERS).map((c) => c.chatId));
    if (activeChatId) ids.add(activeChatId);
    return [...ids].filter(Boolean).sort().join(',');
  }, [chats, activeChatId]);

  useEffect(() => {
    if (!isAuthenticated || !uid || !trackedChatIdsKey) {
      setMembersByChat({});
      return undefined;
    }

    const chatIds = trackedChatIdsKey.split(',').filter(Boolean);
    const unsubs = chatIds.map((cId) => {
      const membersPath = `chats/${cId}/members`;
      return onSnapshot(
        collection(db, 'chats', cId, 'members'),
        (snapshot) => {
          const list = snapshot.docs.map((d) => ({
            _id: d.id,
            ...d.data({ serverTimestamps: 'estimate' }),
          }));

          const now = Date.now();
          for (const m of list) {
            if (!m.uid || m.uid === uid) continue;
            const prefix = `${cId}:${m.uid}:`;
            if (m.isTyping) {
              const stamped = toMillis(m.typingUpdatedAt);
              const obsKey = `${prefix}${stamped}`;
              if (!typingObservedRef.current[obsKey]) {
                // Clear previous stamps for this user in this chat
                Object.keys(typingObservedRef.current).forEach((k) => {
                  if (k.startsWith(prefix)) delete typingObservedRef.current[k];
                });
                typingObservedRef.current[obsKey] = now;
              }
            } else {
              Object.keys(typingObservedRef.current).forEach((k) => {
                if (k.startsWith(prefix)) delete typingObservedRef.current[k];
              });
            }
          }

          setMembersByChat((prev) => ({
            ...prev,
            [cId]: list,
          }));
        },
        (err) => {
          if (err?.code === 'permission-denied') {
            setMembersByChat((prev) => {
              const next = { ...prev };
              delete next[cId];
              return next;
            });
            return;
          }
          handleFirestoreError(err, OperationType.LIST, membersPath);
        }
      );
    });

    return () => {
      unsubs.forEach((unsub) => unsub());
    };
  }, [isAuthenticated, uid, trackedChatIdsKey]);

  // 5. Subscribe to active chat doc and messages subcollection
  const activeLimit = activeChatId
    ? pageLimitsByChat[activeChatId] || MESSAGE_PAGE_SIZE
    : MESSAGE_PAGE_SIZE;

  useEffect(() => {
    if (!isAuthenticated || !uid || !activeChatId) {
      setActiveChatDoc(null);
      setLoadingMessages(false);
      return undefined;
    }

    setLoadingMessages(true);

    const chatRef = doc(db, 'chats', activeChatId);
    const unsubChat = onSnapshot(
      chatRef,
      (snap) => {
        if (!snap.exists()) {
          setActiveChatDoc(null);
          return;
        }
        setActiveChatDoc({
          _id: snap.id,
          ...snap.data({ serverTimestamps: 'estimate' }),
        });
      },
      (err) => {
        handleFirestoreError(err, OperationType.GET, `chats/${activeChatId}`);
      }
    );

    const messagesPath = `chats/${activeChatId}/messages`;
    const messagesQuery = query(
      collection(db, 'chats', activeChatId, 'messages'),
      orderBy('createdAt', 'asc'),
      limitToLast(activeLimit)
    );

    const unsubMessages = onSnapshot(
      messagesQuery,
      (snapshot) => {
        const list = snapshot.docs.map((d) => ({
          _id: d.id,
          ...d.data({ serverTimestamps: 'estimate' }),
        }));
        setMessagesByChat((prev) => ({
          ...prev,
          [activeChatId]: list,
        }));
        setHasMoreByChat((prev) => ({
          ...prev,
          [activeChatId]: list.length >= activeLimit,
        }));
        setLoadingMessages(false);
        setLoadingOlder(false);

        const latest = list[list.length - 1];
        if (
          latest &&
          latest.senderId !== uid &&
          lastMarkedMsgRef.current[activeChatId] !== latest.id
        ) {
          lastMarkedMsgRef.current[activeChatId] = latest.id;
          markChatAsSeen(activeChatId);
        }
      },
      (err) => {
        setLoadingMessages(false);
        setLoadingOlder(false);
        handleFirestoreError(err, OperationType.LIST, messagesPath);
      }
    );

    return () => {
      unsubChat();
      unsubMessages();
    };
  }, [isAuthenticated, uid, activeChatId, activeLimit, markChatAsSeen]);

  const profilesById = useMemo(() => {
    const map = {};
    for (const p of profiles) {
      map[p.uid] = p;
    }
    return map;
  }, [profiles]);

  const onlineUserIds = useMemo(() => {
    const set = new Set();
    for (const p of profiles) {
      if (p.isOnline) set.add(p.uid);
    }
    return set;
  }, [profiles]);

  const starredIds = useMemo(
    () => new Set(starredMessages.map((item) => item.messageId || item._id)),
    [starredMessages]
  );

  // Enrich inbox entries with live peer name from userProfiles
  const enrichedChats = useMemo(() => {
    return chats.map((entry) => {
      if (!entry.isGroup && entry.peerId && profilesById[entry.peerId]) {
        return {
          ...entry,
          peerName: profilesById[entry.peerId].name || entry.peerName,
        };
      }
      return entry;
    });
  }, [chats, profilesById]);

  const activeMembers = useMemo(
    () => (activeChatId ? membersByChat[activeChatId] || [] : []),
    [activeChatId, membersByChat]
  );

  // Tick every 2s only while at least one other member has isTyping === true
  const hasAnyTypingCandidate = useMemo(() => {
    if (!uid) return false;
    return Object.values(membersByChat).some((members) =>
      members.some((m) => m.uid !== uid && m.isTyping)
    );
  }, [membersByChat, uid]);

  useEffect(() => {
    if (!hasAnyTypingCandidate) return undefined;
    const timer = setInterval(() => {
      setTypingTick((t) => t + 1);
    }, 2000);
    return () => clearInterval(timer);
  }, [hasAnyTypingCandidate]);

  const typingByChat = useMemo(() => {
    void typingTick;
    if (!uid) return {};
    const now = Date.now();
    const map = {};
    for (const [cId, members] of Object.entries(membersByChat)) {
      const typing = members
        .filter((m) => {
          if (!m.uid || m.uid === uid || !m.isTyping) return false;
          const stamped = toMillis(m.typingUpdatedAt);
          const obsKey = `${cId}:${m.uid}:${stamped}`;
          const observedAt = typingObservedRef.current[obsKey] || now;
          return now - observedAt < TYPING_OBSERVED_TTL_MS;
        })
        .map((m) => ({
          ...m,
          name: profilesById[m.uid]?.name || m.name,
        }));
      if (typing.length > 0) {
        map[cId] = typing;
      }
    }
    return map;
  }, [membersByChat, profilesById, uid, typingTick]);

  // Combine inbox entry with live chat metadata & members for active chat
  const activeChat = useMemo(() => {
    if (!activeChatId) return null;
    const inboxEntry = enrichedChats.find((c) => c.chatId === activeChatId);
    if (!inboxEntry && !activeChatDoc) return null;

    const enrichedMembers = activeMembers.map((m) => ({
      ...m,
      name: profilesById[m.uid]?.name || m.name,
      isOnline: Boolean(profilesById[m.uid]?.isOnline),
      lastSeen: profilesById[m.uid]?.lastSeen || null,
    }));

    return {
      ...(inboxEntry || {}),
      ...(activeChatDoc || {}),
      _id: activeChatId,
      chatId: activeChatId,
      members: enrichedMembers,
    };
  }, [activeChatId, enrichedChats, activeChatDoc, activeMembers, profilesById]);

  const activeTypingUsers = useMemo(
    () => (activeChatId ? typingByChat[activeChatId] || [] : []),
    [activeChatId, typingByChat]
  );

  const clearHighlightedMessage = useCallback(() => {
    if (highlightTimerRef.current) {
      clearTimeout(highlightTimerRef.current);
      highlightTimerRef.current = null;
    }
    setHighlightedMessageId(null);
  }, []);

  const triggerHighlight = useCallback((messageId) => {
    if (highlightTimerRef.current) {
      clearTimeout(highlightTimerRef.current);
    }
    setHighlightedMessageId(messageId || null);
    if (messageId) {
      highlightTimerRef.current = setTimeout(() => {
        setHighlightedMessageId(null);
      }, 2600);
    }
  }, []);

  const selectChat = useCallback(
    async (chatId) => {
      if (!chatId) {
        setActiveChatId(null);
        return;
      }
      setActiveChatId(chatId);
      await markChatAsSeen(chatId);
    },
    [markChatAsSeen]
  );

  const jumpToMessage = useCallback(
    async (chatId, messageId) => {
      if (!chatId) return;
      if (activeChatId !== chatId) {
        setActiveChatId(chatId);
        await markChatAsSeen(chatId);
      }
      if (messageId) {
        triggerHighlight(messageId);
      }
    },
    [activeChatId, markChatAsSeen, triggerHighlight]
  );

  const loadOlderMessages = useCallback((chatId) => {
    if (!chatId) return;
    setLoadingOlder(true);
    setPageLimitsByChat((prev) => ({
      ...prev,
      [chatId]: (prev[chatId] || MESSAGE_PAGE_SIZE) + MESSAGE_PAGE_SIZE,
    }));
  }, []);

  const setTyping = useCallback(
    async (chatId, isTyping) => {
      if (!uid || !isValidFirestoreId(chatId)) return;
      const memberPath = `chats/${chatId}/members/${uid}`;
      try {
        await updateDoc(doc(db, 'chats', chatId, 'members', uid), {
          isTyping: Boolean(isTyping),
          typingUpdatedAt: serverTimestamp(),
        });
      } catch (err) {
        if (err?.code === 'not-found') return;
        handleFirestoreError(err, OperationType.UPDATE, memberPath);
      }
    },
    [uid]
  );

  const sendMessage = useCallback(
    async (chatId, rawContent, replyTo = null) => {
      if (!uid || !user) throw new Error('You must be signed in.');
      if (!isValidFirestoreId(chatId)) throw new Error('Invalid chat selected.');

      const content = sanitizeMessageContent(rawContent);
      if (!content) {
        throw new Error('Message content cannot be empty.');
      }

      let members = activeChatId === chatId ? activeMembers : [];
      if (members.length === 0) {
        try {
          const snap = await getDocs(collection(db, 'chats', chatId, 'members'));
          members = snap.docs.map((d) => d.data());
        } catch (err) {
          handleFirestoreError(err, OperationType.LIST, `chats/${chatId}/members`);
        }
      }

      const messageRef = doc(collection(db, 'chats', chatId, 'messages'));
      const todayKey = getTodayDateKey();
      const batch = writeBatch(db);

      const messagePayload = {
        id: messageRef.id,
        chatId,
        senderId: uid,
        senderName: user.name,
        content,
        createdAt: serverTimestamp(),
      };

      if (replyTo && isValidFirestoreId(replyTo.id || replyTo._id)) {
        const replySnippet = String(replyTo.content || '').trim().slice(0, 300);
        const replySender = String(replyTo.senderName || 'Classmate')
          .trim()
          .slice(0, 50);
        if (replySnippet && replySender.length >= 2) {
          messagePayload.replyToId = replyTo.id || replyTo._id;
          messagePayload.replyToSenderName = replySender;
          messagePayload.replyToContent = replySnippet;
        }
      }

      batch.set(messageRef, messagePayload);

      batch.update(doc(db, 'chats', chatId), {
        latestMessageText: content,
        latestMessageSenderId: uid,
        latestMessageSenderName: user.name,
        latestMessageAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      for (const member of members) {
        const memberUid = member.uid;
        if (!memberUid) continue;
        const inboxRef = doc(db, 'userChats', memberUid, 'chats', chatId);
        if (memberUid === uid) {
          batch.update(inboxRef, {
            latestMessageText: content,
            latestMessageSenderId: uid,
            latestMessageSenderName: user.name,
            latestMessageAt: serverTimestamp(),
            lastReadAt: serverTimestamp(),
            unreadCount: 0,
            updatedAt: serverTimestamp(),
          });
        } else {
          batch.update(inboxRef, {
            latestMessageText: content,
            latestMessageSenderId: uid,
            latestMessageSenderName: user.name,
            latestMessageAt: serverTimestamp(),
            unreadCount: increment(1),
            updatedAt: serverTimestamp(),
          });
        }
      }

      batch.update(doc(db, 'chats', chatId, 'members', uid), {
        lastReadAt: serverTimestamp(),
        isTyping: false,
        typingUpdatedAt: serverTimestamp(),
      });

      batch.update(doc(db, 'userProfiles', uid), {
        messageCount: increment(1),
        updatedAt: serverTimestamp(),
      });

      batch.set(
        doc(db, 'dailyStats', todayKey),
        {
          date: todayKey,
          count: increment(1),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );

      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.WRITE,
          `chats/${chatId}/messages/${messageRef.id}`
        );
      }
    },
    [uid, user, activeChatId, activeMembers]
  );

  const createDirectChat = useCallback(
    async (targetUserId) => {
      if (!uid || !user) throw new Error('You must be signed in.');
      if (!isValidFirestoreId(targetUserId) || targetUserId === uid) {
        throw new Error('Select a valid classmate to message.');
      }

      const sorted = [uid, targetUserId].sort();
      const directKey = `${sorted[0]}__${sorted[1]}`;
      const directRef = doc(db, 'directChats', directKey);

      let directSnap;
      try {
        directSnap = await getDoc(directRef);
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, `directChats/${directKey}`);
      }

      if (directSnap.exists()) {
        return { _id: directSnap.data().chatId };
      }

      let targetProfile = profilesById[targetUserId];
      if (!targetProfile) {
        try {
          const targetSnap = await getDoc(doc(db, 'userProfiles', targetUserId));
          if (!targetSnap.exists() || targetSnap.data().isActive === false) {
            throw new Error('Selected classmate account is unavailable.');
          }
          targetProfile = targetSnap.data();
        } catch (err) {
          handleFirestoreError(err, OperationType.GET, `userProfiles/${targetUserId}`);
        }
      }

      const chatRef = doc(collection(db, 'chats'));
      const chatId = chatRef.id;
      const batch = writeBatch(db);

      batch.set(chatRef, {
        id: chatId,
        isGroup: false,
        directKey,
        memberCount: 2,
        createdBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      batch.set(directRef, {
        directKey,
        chatId,
        participantA: sorted[0],
        participantB: sorted[1],
        createdAt: serverTimestamp(),
      });

      batch.set(doc(db, 'chats', chatId, 'members', uid), {
        uid,
        chatId,
        name: user.name,
        role: 'member',
        joinedAt: serverTimestamp(),
        lastReadAt: serverTimestamp(),
        isTyping: false,
        typingUpdatedAt: serverTimestamp(),
      });

      batch.set(doc(db, 'chats', chatId, 'members', targetUserId), {
        uid: targetUserId,
        chatId,
        name: targetProfile.name,
        role: 'member',
        joinedAt: serverTimestamp(),
        lastReadAt: serverTimestamp(),
        isTyping: false,
        typingUpdatedAt: serverTimestamp(),
      });

      batch.set(doc(db, 'userChats', uid, 'chats', chatId), {
        chatId,
        userId: uid,
        isGroup: false,
        peerId: targetUserId,
        peerName: targetProfile.name,
        joinedAt: serverTimestamp(),
        lastReadAt: serverTimestamp(),
        unreadCount: 0,
        updatedAt: serverTimestamp(),
      });

      batch.set(doc(db, 'userChats', targetUserId, 'chats', chatId), {
        chatId,
        userId: targetUserId,
        isGroup: false,
        peerId: uid,
        peerName: user.name,
        joinedAt: serverTimestamp(),
        lastReadAt: serverTimestamp(),
        unreadCount: 0,
        updatedAt: serverTimestamp(),
      });

      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `chats/${chatId}`);
      }

      return { _id: chatId };
    },
    [uid, user, profilesById]
  );

  const createGroupChat = useCallback(
    async (rawName, selectedIds = []) => {
      if (!uid || !user) throw new Error('You must be signed in.');
      const groupName = sanitizeGroupName(rawName);
      if (groupName.length < BLUEPRINT_LIMITS.CHAT_NAME_MIN) {
        throw new Error('Please enter a group name.');
      }

      const otherIds = [...new Set(selectedIds)].filter(
        (id) => isValidFirestoreId(id) && id !== uid
      );
      if (otherIds.length < 1) {
        throw new Error('Select at least 1 classmate so the group has 2+ members.');
      }

      const allIds = [uid, ...otherIds];
      const chatRef = doc(collection(db, 'chats'));
      const chatId = chatRef.id;
      const batch = writeBatch(db);

      batch.set(chatRef, {
        id: chatId,
        isGroup: true,
        name: groupName,
        groupAdminId: uid,
        memberCount: allIds.length,
        createdBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      for (const memberId of allIds) {
        const memberName =
          memberId === uid
            ? user.name
            : profilesById[memberId]?.name || 'Classmate';
        batch.set(doc(db, 'chats', chatId, 'members', memberId), {
          uid: memberId,
          chatId,
          name: memberName,
          role: memberId === uid ? 'admin' : 'member',
          joinedAt: serverTimestamp(),
          lastReadAt: serverTimestamp(),
          isTyping: false,
          typingUpdatedAt: serverTimestamp(),
        });

        batch.set(doc(db, 'userChats', memberId, 'chats', chatId), {
          chatId,
          userId: memberId,
          isGroup: true,
          name: groupName,
          groupAdminId: uid,
          joinedAt: serverTimestamp(),
          lastReadAt: serverTimestamp(),
          unreadCount: 0,
          updatedAt: serverTimestamp(),
        });
      }

      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `chats/${chatId}`);
      }

      return { _id: chatId };
    },
    [uid, user, profilesById]
  );

  const renameGroupChat = useCallback(
    async (chatId, rawName) => {
      if (!uid) throw new Error('You must be signed in.');
      const nextName = sanitizeGroupName(rawName);
      if (!nextName) throw new Error('Group name cannot be empty.');

      let members = activeChatId === chatId ? activeMembers : [];
      if (members.length === 0) {
        try {
          const snap = await getDocs(collection(db, 'chats', chatId, 'members'));
          members = snap.docs.map((d) => d.data());
        } catch (err) {
          handleFirestoreError(err, OperationType.LIST, `chats/${chatId}/members`);
        }
      }

      const batch = writeBatch(db);
      batch.update(doc(db, 'chats', chatId), {
        name: nextName,
        updatedAt: serverTimestamp(),
      });

      for (const member of members) {
        if (!member.uid) continue;
        batch.update(doc(db, 'userChats', member.uid, 'chats', chatId), {
          name: nextName,
          updatedAt: serverTimestamp(),
        });
      }

      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `chats/${chatId}`);
      }
    },
    [uid, activeChatId, activeMembers]
  );

  const updateGroupMembers = useCallback(
    async (chatId, { add = [], remove = [] }) => {
      if (!uid) throw new Error('You must be signed in.');
      if (!isValidFirestoreId(chatId)) throw new Error('Invalid group.');

      let chatData = activeChatId === chatId ? activeChatDoc : null;
      if (!chatData) {
        try {
          const snap = await getDoc(doc(db, 'chats', chatId));
          if (!snap.exists()) throw new Error('Group not found.');
          chatData = snap.data();
        } catch (err) {
          handleFirestoreError(err, OperationType.GET, `chats/${chatId}`);
        }
      }

      const currentMembers =
        activeChatId === chatId
          ? activeMembers
          : (
              await getDocs(collection(db, 'chats', chatId, 'members')).catch((err) =>
                handleFirestoreError(err, OperationType.LIST, `chats/${chatId}/members`)
              )
            ).docs.map((d) => d.data());

      const existingIds = new Set(currentMembers.map((m) => m.uid));
      const toAdd = add.filter((id) => isValidFirestoreId(id) && !existingIds.has(id));
      const toRemove = remove.filter(
        (id) => isValidFirestoreId(id) && existingIds.has(id) && id !== chatData.groupAdminId
      );

      const nextCount = currentMembers.length + toAdd.length - toRemove.length;
      if (nextCount < 2) {
        throw new Error('A group chat must have at least 2 members.');
      }

      const batch = writeBatch(db);
      batch.update(doc(db, 'chats', chatId), {
        memberCount: nextCount,
        updatedAt: serverTimestamp(),
      });

      for (const addId of toAdd) {
        const memberName = profilesById[addId]?.name || 'Classmate';
        batch.set(doc(db, 'chats', chatId, 'members', addId), {
          uid: addId,
          chatId,
          name: memberName,
          role: 'member',
          joinedAt: serverTimestamp(),
          lastReadAt: serverTimestamp(),
          isTyping: false,
          typingUpdatedAt: serverTimestamp(),
        });
        batch.set(doc(db, 'userChats', addId, 'chats', chatId), {
          chatId,
          userId: addId,
          isGroup: true,
          name: chatData.name || 'Study Group',
          groupAdminId: chatData.groupAdminId,
          joinedAt: serverTimestamp(),
          lastReadAt: serverTimestamp(),
          unreadCount: 0,
          updatedAt: serverTimestamp(),
        });
      }

      for (const removeId of toRemove) {
        batch.delete(doc(db, 'chats', chatId, 'members', removeId));
        batch.delete(doc(db, 'userChats', removeId, 'chats', chatId));
      }

      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `chats/${chatId}/members`);
      }
    },
    [uid, activeChatId, activeChatDoc, activeMembers, profilesById]
  );

  const toggleStarMessage = useCallback(
    async (message, chatName = 'Chat', isGroup = false) => {
      if (!uid || !message) return;
      const messageId = message.messageId || message.id || message._id;
      if (!isValidFirestoreId(messageId)) return;

      const starPath = `userStarred/${uid}/messages/${messageId}`;
      const starRef = doc(db, 'userStarred', uid, 'messages', messageId);

      try {
        if (starredIds.has(messageId)) {
          await deleteDoc(starRef);
        } else {
          await setDoc(starRef, {
            messageId,
            userId: uid,
            chatId: message.chatId,
            chatName: sanitizeGroupName(chatName) || 'Chat',
            isGroup: Boolean(isGroup),
            senderId: message.senderId,
            senderName: message.senderName || 'Classmate',
            content: sanitizeMessageContent(message.content),
            messageCreatedAt: message.createdAt || serverTimestamp(),
            starredAt: serverTimestamp(),
          });
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, starPath);
      }
    },
    [uid, starredIds]
  );

  const searchChatMessages = useCallback(async (chatId, keyword) => {
    const q = String(keyword || '').trim().toLowerCase();
    if (!q || !isValidFirestoreId(chatId)) return [];

    const messagesPath = `chats/${chatId}/messages`;
    try {
      const snap = await getDocs(
        query(collection(db, 'chats', chatId, 'messages'), orderBy('createdAt', 'desc'))
      );
      return snap.docs
        .map((d) => ({ _id: d.id, ...d.data() }))
        .filter(
          (msg) =>
            (msg.content || '').toLowerCase().includes(q) ||
            (msg.senderName || '').toLowerCase().includes(q)
        );
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, messagesPath);
      return [];
    }
  }, []);

  const deleteMessage = useCallback(
    async (chatId, message) => {
      if (!uid || !isValidFirestoreId(chatId) || !message) return;
      const messageId = message.id || message._id;
      if (!isValidFirestoreId(messageId)) return;

      let members = activeChatId === chatId ? activeMembers : [];
      if (members.length === 0) {
        try {
          const snap = await getDocs(collection(db, 'chats', chatId, 'members'));
          members = snap.docs.map((d) => d.data());
        } catch (err) {
          handleFirestoreError(err, OperationType.LIST, `chats/${chatId}/members`);
        }
      }

      const batch = writeBatch(db);
      batch.delete(doc(db, 'chats', chatId, 'messages', messageId));

      if (starredIds.has(messageId)) {
        batch.delete(doc(db, 'userStarred', uid, 'messages', messageId));
      }

      const currentMsgs = messagesByChat[chatId] || [];
      const isLatestInThread =
        currentMsgs.length > 0 &&
        (currentMsgs[currentMsgs.length - 1]._id === messageId ||
          currentMsgs[currentMsgs.length - 1].id === messageId);

      if (
        isLatestInThread &&
        activeChatDoc?.latestMessageSenderId === uid
      ) {
        batch.update(doc(db, 'chats', chatId), {
          latestMessageText: 'Message deleted',
          updatedAt: serverTimestamp(),
        });
        for (const member of members) {
          if (!member.uid) continue;
          batch.update(doc(db, 'userChats', member.uid, 'chats', chatId), {
            latestMessageText: 'Message deleted',
            updatedAt: serverTimestamp(),
          });
        }
      }

      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.DELETE,
          `chats/${chatId}/messages/${messageId}`
        );
      }
    },
    [uid, activeChatId, activeMembers, starredIds, messagesByChat, activeChatDoc]
  );

  const leaveGroupChat = useCallback(
    async (chatId) => {
      if (!uid || !isValidFirestoreId(chatId)) {
        throw new Error('Invalid group.');
      }

      const chatData =
        activeChatId === chatId
          ? activeChatDoc
          : (
              await getDoc(doc(db, 'chats', chatId)).catch((err) =>
                handleFirestoreError(err, OperationType.GET, `chats/${chatId}`)
              )
            )?.data();

      if (!chatData || !chatData.isGroup) {
        throw new Error('Group not found.');
      }
      if (chatData.groupAdminId === uid) {
        throw new Error('Group admins cannot leave the group directly.');
      }
      if ((chatData.memberCount || 0) < 3) {
        throw new Error('Cannot leave a group with fewer than 3 members.');
      }

      const batch = writeBatch(db);
      batch.update(doc(db, 'chats', chatId), {
        memberCount: increment(-1),
        updatedAt: serverTimestamp(),
      });
      batch.delete(doc(db, 'chats', chatId, 'members', uid));
      batch.delete(doc(db, 'userChats', uid, 'chats', chatId));

      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `chats/${chatId}/members/${uid}`);
      }

      if (activeChatId === chatId) {
        setActiveChatId(null);
      }
    },
    [uid, activeChatId, activeChatDoc]
  );

  const value = useMemo(
    () => ({
      chats: enrichedChats,
      profiles,
      profilesById,
      onlineUserIds,
      activeChatId,
      activeChat,
      activeMembers,
      activeTypingUsers,
      typingByChat,
      messagesByChat,
      hasMoreByChat,
      starredMessages,
      starredIds,
      highlightedMessageId,
      loadingChats,
      loadingMessages,
      loadingOlder,
      chatError,
      selectChat,
      jumpToMessage,
      clearHighlightedMessage,
      loadOlderMessages,
      setTyping,
      sendMessage,
      deleteMessage,
      markChatAsSeen,
      createDirectChat,
      createGroupChat,
      renameGroupChat,
      updateGroupMembers,
      leaveGroupChat,
      toggleStarMessage,
      searchChatMessages,
    }),
    [
      enrichedChats,
      profiles,
      profilesById,
      onlineUserIds,
      activeChatId,
      activeChat,
      activeMembers,
      activeTypingUsers,
      typingByChat,
      messagesByChat,
      hasMoreByChat,
      starredMessages,
      starredIds,
      highlightedMessageId,
      loadingChats,
      loadingMessages,
      loadingOlder,
      chatError,
      selectChat,
      jumpToMessage,
      clearHighlightedMessage,
      loadOlderMessages,
      setTyping,
      sendMessage,
      deleteMessage,
      markChatAsSeen,
      createDirectChat,
      createGroupChat,
      renameGroupChat,
      updateGroupMembers,
      leaveGroupChat,
      toggleStarMessage,
      searchChatMessages,
    ]
  );

  return <ChatContext.Provider value={value}>{children}</ChatContext.Provider>;
}

export function useChat() {
  const ctx = useContext(ChatContext);
  if (!ctx) {
    throw new Error('useChat must be used inside ChatProvider');
  }
  return ctx;
}
