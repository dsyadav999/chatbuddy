import { Fragment, useEffect, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import { useChat } from '../context/ChatContext.jsx';
import {
  formatLastSeen,
  formatMessageDayLabel,
  formatShortTime,
  getChatDisplayName,
  getDayKey,
  getInitials,
  isMessageSeenByAll,
  toDate,
} from '../utils/chatHelpers.js';

export default function ChatWindow({ onBackMobile, onOpenGroupInfo }) {
  const { user } = useAuth();
  const {
    activeChat,
    activeMembers,
    activeTypingUsers,
    profilesById,
    onlineUserIds,
    messagesByChat,
    hasMoreByChat,
    starredIds,
    highlightedMessageId,
    loadingMessages,
    loadingOlder,
    loadOlderMessages,
    jumpToMessage,
    sendMessage,
    deleteMessage,
    setTyping,
    toggleStarMessage,
    searchChatMessages,
  } = useChat();

  const [draft, setDraft] = useState('');
  const [replyTo, setReplyTo] = useState(null);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState('');
  const [copiedId, setCopiedId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [showScrollBottom, setShowScrollBottom] = useState(false);

  // In-chat search state
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [hasSearched, setHasSearched] = useState(false);

  const scrollContainerRef = useRef(null);
  const messagesEndRef = useRef(null);
  const composerRef = useRef(null);
  const messageRefs = useRef({});
  const typingTimerRef = useRef(null);
  const isTypingRef = useRef(false);
  const lastTypingSentAtRef = useRef(0);
  const prevChatIdRef = useRef(null);
  const isNearBottomRef = useRef(true);

  const chatId = activeChat?._id || activeChat?.chatId;
  const messages = chatId ? messagesByChat[chatId] || [] : [];
  const hasMore = chatId ? Boolean(hasMoreByChat[chatId]) : false;

  // Reset search, reply, and typing state when switching chats
  useEffect(() => {
    if (typingTimerRef.current) {
      clearTimeout(typingTimerRef.current);
    }
    if (prevChatIdRef.current && prevChatIdRef.current !== chatId && isTypingRef.current) {
      setTyping(prevChatIdRef.current, false);
    }
    isTypingRef.current = false;
    lastTypingSentAtRef.current = 0;
    prevChatIdRef.current = chatId || null;

    setDraft('');
    setReplyTo(null);
    setSendError('');
    setSearchOpen(false);
    setSearchQuery('');
    setSearchResults([]);
    setSearchError('');
    setHasSearched(false);
    setShowScrollBottom(false);
    isNearBottomRef.current = true;

    if (chatId && composerRef.current) {
      composerRef.current.style.height = 'auto';
      composerRef.current.focus();
    }
  }, [chatId, setTyping]);

  // Auto-scroll to bottom when latest message updates (unless jumping to a highlight)
  const latestMessageId =
    messages.length > 0 ? messages[messages.length - 1]._id : null;
  const typingCount = activeTypingUsers.length;
  useEffect(() => {
    if (highlightedMessageId) return;
    if (messagesEndRef.current) {
      messagesEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [chatId, latestMessageId, highlightedMessageId]);

  // Scroll live typing bubble into view when user is already near the bottom
  useEffect(() => {
    if (highlightedMessageId || typingCount === 0) return;
    if (messagesEndRef.current && isNearBottomRef.current) {
      messagesEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [typingCount, highlightedMessageId]);

  // Scroll to highlighted message when jumping from search, reply quote, or starred
  useEffect(() => {
    if (!highlightedMessageId) return;
    const targetEl = messageRefs.current[highlightedMessageId];
    if (targetEl) {
      targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [highlightedMessageId, messages.length]);

  // Clean up typing indicator on unmount
  useEffect(() => {
    return () => {
      if (typingTimerRef.current) {
        clearTimeout(typingTimerRef.current);
      }
      if (isTypingRef.current && prevChatIdRef.current) {
        setTyping(prevChatIdRef.current, false);
      }
    };
  }, [setTyping]);

  if (!activeChat) {
    return (
      <section className="chat-empty-pane">
        <div className="chat-empty-card">
          <h2>Select a conversation</h2>
          <p>
            Choose a classmate or study group from the left panel, or start a new
            conversation to begin messaging.
          </p>
        </div>
      </section>
    );
  }

  const displayName = getChatDisplayName(activeChat);
  const peerMember = !activeChat.isGroup
    ? activeMembers.find((m) => m.uid !== user?.uid)
    : null;
  const peerId = activeChat.peerId || peerMember?.uid || null;
  const peerProfile = peerId ? profilesById[peerId] : null;
  const isPeerOnline = peerId ? onlineUserIds.has(peerId) : false;
  const peerLastSeen = peerProfile?.lastSeen || peerMember?.lastSeen || null;

  let statusText = '';
  if (activeTypingUsers.length > 0) {
    statusText = activeChat.isGroup
      ? `${activeTypingUsers.map((u) => (u.name || 'Someone').split(' ')[0]).join(', ')} typing...`
      : 'typing...';
  } else if (activeChat.isGroup) {
    const onlineCount = activeMembers.filter((m) => onlineUserIds.has(m.uid)).length;
    const totalCount = activeMembers.length || activeChat.memberCount || 0;
    statusText = `${totalCount} members · ${onlineCount} online`;
  } else {
    statusText = isPeerOnline ? 'online' : formatLastSeen(peerLastSeen);
  }

  const handleScroll = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    isNearBottomRef.current = distanceFromBottom <= 160;
    setShowScrollBottom(distanceFromBottom > 160);
  };

  const scrollToLatest = () => {
    if (messagesEndRef.current) {
      messagesEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  };

  const handleDraftChange = (e) => {
    const value = e.target.value;
    setDraft(value);
    if (sendError) setSendError('');

    if (composerRef.current) {
      composerRef.current.style.height = 'auto';
      composerRef.current.style.height = `${Math.min(composerRef.current.scrollHeight, 120)}px`;
    }

    if (!chatId) return;

    if (value.trim().length > 0) {
      const now = Date.now();
      if (!isTypingRef.current || now - lastTypingSentAtRef.current > 4000) {
        setTyping(chatId, true);
        isTypingRef.current = true;
        lastTypingSentAtRef.current = now;
      }
      if (typingTimerRef.current) {
        clearTimeout(typingTimerRef.current);
      }
      typingTimerRef.current = setTimeout(() => {
        if (isTypingRef.current) {
          setTyping(chatId, false);
          isTypingRef.current = false;
          lastTypingSentAtRef.current = 0;
        }
      }, 2400);
    } else if (isTypingRef.current) {
      setTyping(chatId, false);
      isTypingRef.current = false;
      lastTypingSentAtRef.current = 0;
      if (typingTimerRef.current) {
        clearTimeout(typingTimerRef.current);
      }
    }
  };

  const submitMessage = async () => {
    const trimmed = draft.trim();
    if (!trimmed) {
      setSendError('Please enter a message before sending.');
      return;
    }
    if (trimmed.length > 2000) {
      setSendError('Messages cannot exceed 2000 characters.');
      return;
    }

    setSending(true);
    setSendError('');
    try {
      if (isTypingRef.current) {
        isTypingRef.current = false;
      }
      lastTypingSentAtRef.current = 0;
      if (typingTimerRef.current) {
        clearTimeout(typingTimerRef.current);
      }
      await sendMessage(chatId, trimmed, replyTo);
      setDraft('');
      setReplyTo(null);
      if (composerRef.current) {
        composerRef.current.style.height = 'auto';
      }
    } catch (err) {
      setSendError(err.message || 'Failed to send message');
    } finally {
      setSending(false);
    }
  };

  const handleSend = async (e) => {
    e.preventDefault();
    await submitMessage();
  };

  const handleComposerKeyDown = async (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (!sending && draft.trim()) {
        await submitMessage();
      }
    }
  };

  const handleCopyMessage = async (msg) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(msg.content || '');
      }
      setCopiedId(msg._id);
      setTimeout(() => {
        setCopiedId((prev) => (prev === msg._id ? null : prev));
      }, 1400);
    } catch {
      // Clipboard API unavailable
    }
  };

  const handleDeleteMessage = async (msg) => {
    setDeletingId(msg._id);
    setSendError('');
    try {
      await deleteMessage(chatId, msg);
    } catch (err) {
      setSendError(err.message || 'Could not delete message.');
    } finally {
      setDeletingId(null);
    }
  };

  const handleSearchSubmit = async (e) => {
    e.preventDefault();
    const q = searchQuery.trim();
    if (!q) {
      setSearchError('Enter a keyword to search this chat.');
      return;
    }
    setSearching(true);
    setSearchError('');
    setHasSearched(true);
    try {
      const results = await searchChatMessages(chatId, q);
      setSearchResults(results);
    } catch (err) {
      setSearchError(err.message || 'Search failed');
    } finally {
      setSearching(false);
    }
  };

  return (
    <section className="chat-pane">
      <header className="chat-header">
        <div className="chat-header-left">
          <button
            type="button"
            className="btn btn-ghost btn-sm mobile-back-btn"
            onClick={onBackMobile}
          >
            Back
          </button>
          <div className="avatar-wrap">
            <div
              className={`avatar ${activeChat.isGroup ? 'avatar-group' : ''}`}
              aria-hidden="true"
            >
              {getInitials(displayName)}
            </div>
            {!activeChat.isGroup && isPeerOnline && (
              <span className="online-dot" title="Online" />
            )}
          </div>
          <div className="chat-header-meta">
            <h2 className="chat-header-name">{displayName}</h2>
            <p
              className={`chat-header-status ${
                activeTypingUsers.length > 0 ? 'status-typing' : ''
              }`}
            >
              {statusText}
            </p>
          </div>
        </div>

        <div className="chat-header-actions">
          <button
            type="button"
            className={`btn btn-sm ${searchOpen ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setSearchOpen((prev) => !prev)}
          >
            {searchOpen ? 'Close Search' : 'Search'}
          </button>
          {activeChat.isGroup && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={onOpenGroupInfo}
            >
              Group Info
            </button>
          )}
        </div>
      </header>

      {searchOpen && (
        <div className="chat-search-panel">
          <form className="chat-search-form" onSubmit={handleSearchSubmit}>
            <input
              type="search"
              className="input"
              placeholder="Search messages in this chat..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            <button
              type="submit"
              className="btn btn-primary btn-sm"
              disabled={searching}
            >
              {searching ? 'Searching...' : 'Find'}
            </button>
          </form>

          {searchError && <p className="form-error">{searchError}</p>}

          {hasSearched && !searching && !searchError && (
            <div className="search-results-list">
              {searchResults.length === 0 ? (
                <p className="search-empty">No matching messages found.</p>
              ) : (
                searchResults.map((hit) => {
                  const hitDate = toDate(hit.createdAt);
                  return (
                    <button
                      key={hit._id}
                      type="button"
                      className="search-result-item search-result-btn"
                      onClick={() => jumpToMessage(chatId, hit._id)}
                    >
                      <div className="search-result-meta">
                        <strong>{hit.senderName || 'Classmate'}</strong>
                        <span>
                          {hitDate
                            ? hitDate.toLocaleString([], {
                                month: 'short',
                                day: 'numeric',
                                hour: '2-digit',
                                minute: '2-digit',
                              })
                            : ''}
                        </span>
                      </div>
                      <p className="search-result-content">{hit.content}</p>
                    </button>
                  );
                })
              )}
            </div>
          )}
        </div>
      )}

      <div className="messages-area-wrap">
        <div
          ref={scrollContainerRef}
          className="messages-scroll"
          onScroll={handleScroll}
        >
          {hasMore && (
            <div className="load-older-wrap">
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => loadOlderMessages(chatId)}
                disabled={loadingOlder}
              >
                {loadingOlder ? 'Loading older...' : 'Load older messages'}
              </button>
            </div>
          )}

          {loadingMessages && messages.length === 0 && (
            <div className="state-box">Loading messages...</div>
          )}

          {!loadingMessages && messages.length === 0 && (
            <div className="state-box">
              No messages yet. Say hello to start the conversation.
            </div>
          )}

          {messages.map((msg, index) => {
            const isMine = msg.senderId === user?.uid;
            const isStarred = starredIds.has(msg._id);
            const isHighlighted = highlightedMessageId === msg._id;
            const seenByAll = isMine
              ? isMessageSeenByAll(msg, activeMembers, user?.uid)
              : false;

            const currentDayKey = getDayKey(msg.createdAt);
            const prevDayKey =
              index > 0 ? getDayKey(messages[index - 1].createdAt) : '';
            const showDateSeparator =
              currentDayKey && currentDayKey !== prevDayKey;

            return (
              <Fragment key={msg._id}>
                {showDateSeparator && (
                  <div className="date-separator">
                    <span>{formatMessageDayLabel(msg.createdAt)}</span>
                  </div>
                )}

                <div
                  ref={(el) => {
                    if (el) {
                      messageRefs.current[msg._id] = el;
                    } else {
                      delete messageRefs.current[msg._id];
                    }
                  }}
                  className={`message-row ${
                    isMine ? 'message-row-mine' : 'message-row-theirs'
                  }`}
                >
                  <div
                    className={`message-bubble ${
                      isMine ? 'bubble-mine' : 'bubble-theirs'
                    } ${isHighlighted ? 'message-bubble-highlight' : ''}`}
                  >
                    {!isMine && activeChat.isGroup && (
                      <div className="message-sender">
                        {msg.senderName || 'Classmate'}
                      </div>
                    )}

                    {msg.replyToId && msg.replyToContent && (
                      <button
                        type="button"
                        className="reply-quote"
                        onClick={() => jumpToMessage(chatId, msg.replyToId)}
                      >
                        <span className="reply-quote-sender">
                          {msg.replyToSenderName || 'Classmate'}
                        </span>
                        <span className="reply-quote-text">
                          {msg.replyToContent}
                        </span>
                      </button>
                    )}

                    <p className="message-text">{msg.content}</p>

                    <div className="message-footer">
                      <button
                        type="button"
                        className="msg-action-btn"
                        onClick={() => {
                          setReplyTo({
                            id: msg._id,
                            senderName: msg.senderName || 'Classmate',
                            content: msg.content,
                          });
                          composerRef.current?.focus();
                        }}
                        title="Reply"
                      >
                        Reply
                      </button>

                      <button
                        type="button"
                        className="msg-action-btn"
                        onClick={() => handleCopyMessage(msg)}
                        title="Copy message"
                      >
                        {copiedId === msg._id ? 'Copied' : 'Copy'}
                      </button>

                      {isMine && (
                        <button
                          type="button"
                          className="msg-action-btn msg-action-danger"
                          disabled={deletingId === msg._id}
                          onClick={() => handleDeleteMessage(msg)}
                          title="Delete message"
                        >
                          {deletingId === msg._id ? '...' : 'Delete'}
                        </button>
                      )}

                      <button
                        type="button"
                        className={`star-btn ${isStarred ? 'star-btn-active' : ''}`}
                        onClick={() =>
                          toggleStarMessage(msg, displayName, activeChat.isGroup)
                        }
                        aria-label={isStarred ? 'Unstar message' : 'Star message'}
                        title={isStarred ? 'Unstar message' : 'Star message'}
                      >
                        {isStarred ? '★' : '☆'}
                      </button>

                      <span className="message-time">
                        {formatShortTime(msg.createdAt)}
                      </span>

                      {isMine && (
                        <span
                          className={`read-ticks ${seenByAll ? 'ticks-seen' : 'ticks-sent'}`}
                          aria-label={seenByAll ? 'Seen' : 'Sent'}
                          title={seenByAll ? 'Seen' : 'Sent'}
                        >
                          {seenByAll ? '✓✓' : '✓'}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </Fragment>
            );
          })}

          {activeTypingUsers.length > 0 && (
            <div className="message-row message-row-theirs" aria-live="polite">
              <div className="message-bubble bubble-theirs typing-bubble">
                <span className="typing-bubble-text">
                  {activeChat.isGroup
                    ? `${activeTypingUsers
                        .map((u) => (u.name || 'Classmate').split(' ')[0])
                        .join(', ')} ${
                        activeTypingUsers.length > 1 ? 'are' : 'is'
                      } typing`
                    : `${(activeTypingUsers[0]?.name || 'Classmate').split(' ')[0]} is typing`}
                </span>
                <span className="typing-dots" aria-hidden="true">
                  <span className="typing-dot" />
                  <span className="typing-dot" />
                  <span className="typing-dot" />
                </span>
              </div>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {showScrollBottom && (
          <button
            type="button"
            className="scroll-bottom-btn"
            onClick={scrollToLatest}
          >
            Jump to latest ↓
          </button>
        )}
      </div>

      <form className="composer" onSubmit={handleSend}>
        {replyTo && (
          <div className="reply-preview-bar">
            <div className="reply-preview-content">
              <span className="reply-preview-label">
                Replying to <strong>{replyTo.senderName}</strong>
              </span>
              <span className="reply-preview-text">{replyTo.content}</span>
            </div>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setReplyTo(null)}
              aria-label="Cancel reply"
            >
              ×
            </button>
          </div>
        )}

        {sendError && <div className="composer-error">{sendError}</div>}

        <div className="composer-row">
          <label className="visually-hidden" htmlFor="message-input">
            Type a message
          </label>
          <textarea
            ref={composerRef}
            id="message-input"
            rows={1}
            className="input composer-input composer-textarea"
            placeholder="Write a message... (Enter to send, Shift+Enter for newline)"
            value={draft}
            maxLength={2000}
            onChange={handleDraftChange}
            onKeyDown={handleComposerKeyDown}
          />
          <button
            type="submit"
            className="btn btn-primary"
            disabled={sending || !draft.trim()}
          >
            {sending ? 'Sending...' : 'Send'}
          </button>
        </div>
      </form>
    </section>
  );
}
