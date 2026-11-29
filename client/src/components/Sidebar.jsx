import { useMemo, useState } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import { useChat } from '../context/ChatContext.jsx';
import {
  formatRelativeDate,
  getChatDisplayName,
  getInitials,
} from '../utils/chatHelpers.js';

export default function Sidebar({
  onOpenNewDirect,
  onOpenNewGroup,
  onSelectChat,
}) {
  const { user } = useAuth();
  const {
    chats,
    activeChatId,
    typingByChat,
    onlineUserIds,
    loadingChats,
    chatError,
  } = useChat();
  const [filterText, setFilterText] = useState('');

  const filteredChats = useMemo(() => {
    const term = filterText.trim().toLowerCase();
    if (!term) return chats;
    return chats.filter((chat) =>
      getChatDisplayName(chat).toLowerCase().includes(term)
    );
  }, [chats, filterText]);

  return (
    <aside className="sidebar">
      <div className="sidebar-header">
        <div className="sidebar-title-row">
          <h1 className="sidebar-title">Conversations</h1>
          <div className="sidebar-buttons">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={onOpenNewDirect}
            >
              New Chat
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={onOpenNewGroup}
            >
              New Group
            </button>
          </div>
        </div>

        <label className="visually-hidden" htmlFor="chat-filter-input">
          Filter conversations
        </label>
        <input
          id="chat-filter-input"
          type="search"
          className="input sidebar-search"
          placeholder="Search conversations..."
          value={filterText}
          onChange={(e) => setFilterText(e.target.value)}
        />
      </div>

      <div className="chat-list" role="list">
        {loadingChats && chats.length === 0 && (
          <div className="state-box">Loading conversations...</div>
        )}

        {!loadingChats && chatError && chats.length === 0 && (
          <div className="state-box state-error">{chatError}</div>
        )}

        {!loadingChats && !chatError && filteredChats.length === 0 && (
          <div className="state-box">
            {filterText.trim()
              ? 'No chats match your filter.'
              : 'No conversations yet. Start a direct or group chat.'}
          </div>
        )}

        {filteredChats.map((chat) => {
          const displayName = getChatDisplayName(chat);
          const isOnline =
            !chat.isGroup && chat.peerId ? onlineUserIds.has(chat.peerId) : false;
          const isSelected = chat.chatId === activeChatId;
          const typingUsers = typingByChat[chat.chatId] || [];

          let preview = 'No messages yet';
          if (typingUsers.length > 0) {
            preview =
              chat.isGroup && typingUsers[0]?.name
                ? `${typingUsers[0].name.split(' ')[0]} is typing...`
                : 'typing...';
          } else if (chat.latestMessageText) {
            const prefix =
              chat.latestMessageSenderId === user?.uid
                ? 'You: '
                : chat.isGroup && chat.latestMessageSenderName
                  ? `${chat.latestMessageSenderName.split(' ')[0]}: `
                  : '';
            preview = `${prefix}${chat.latestMessageText}`;
          }

          const timestamp = formatRelativeDate(
            chat.latestMessageAt || chat.updatedAt
          );

          return (
            <button
              key={chat.chatId}
              type="button"
              role="listitem"
              className={`chat-item ${isSelected ? 'chat-item-active' : ''}`}
              onClick={() => onSelectChat(chat.chatId)}
            >
              <div className="avatar-wrap">
                <div
                  className={`avatar ${chat.isGroup ? 'avatar-group' : ''}`}
                  aria-hidden="true"
                >
                  {getInitials(displayName)}
                </div>
                {!chat.isGroup && isOnline && (
                  <span className="online-dot" title="Online" />
                )}
              </div>

              <div className="chat-item-body">
                <div className="chat-item-top">
                  <span className="chat-item-name">{displayName}</span>
                  <span className="chat-item-time">{timestamp}</span>
                </div>
                <div className="chat-item-bottom">
                  <span
                    className={`chat-item-preview ${
                      typingUsers.length > 0 ? 'preview-typing' : ''
                    }`}
                  >
                    {preview}
                  </span>
                  {chat.unreadCount > 0 && (
                    <span
                      className="unread-badge"
                      aria-label={`${chat.unreadCount} unread messages`}
                    >
                      {chat.unreadCount > 99 ? '99+' : chat.unreadCount}
                    </span>
                  )}
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </aside>
  );
}
