import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Navbar from '../components/Navbar.jsx';
import { useChat } from '../context/ChatContext.jsx';
import { toDate } from '../utils/chatHelpers.js';

export default function StarredPage() {
  const { starredMessages, jumpToMessage, toggleStarMessage } = useChat();
  const navigate = useNavigate();

  const [error, setError] = useState('');
  const [updatingId, setUpdatingId] = useState(null);

  const handleUnstar = async (msg) => {
    const id = msg.messageId || msg._id;
    setUpdatingId(id);
    setError('');
    try {
      await toggleStarMessage(msg, msg.chatName, msg.isGroup);
    } catch (err) {
      setError(err.message || 'Could not unstar message');
    } finally {
      setUpdatingId(null);
    }
  };

  const handleOpenChat = async (msg) => {
    if (!msg?.chatId) return;
    await jumpToMessage(msg.chatId, msg.messageId || msg._id);
    navigate('/');
  };

  return (
    <div className="app-shell">
      <Navbar />

      <main className="page-container">
        <div className="page-header">
          <div>
            <h1>Starred Messages</h1>
            <p className="page-subtitle">
              Important notes, links, and reminders saved across your conversations.
            </p>
          </div>
        </div>

        {error && (
          <div className="alert-error" role="alert">
            {error}
          </div>
        )}

        {starredMessages.length === 0 ? (
          <div className="panel state-box">
            You have no starred messages yet. Click the star icon on any message in a
            chat to save it here.
          </div>
        ) : (
          <div className="starred-list">
            {starredMessages.map((msg) => {
              const id = msg.messageId || msg._id;
              const msgDate = toDate(msg.messageCreatedAt || msg.starredAt);
              return (
                <article key={id} className="panel starred-card">
                  <div className="starred-meta">
                    <span>
                      <strong>{msg.senderName || 'Classmate'}</strong> · in{' '}
                      <strong>{msg.chatName || 'Chat'}</strong>
                    </span>
                    <span className="tabular-time">
                      {msgDate
                        ? msgDate.toLocaleString([], {
                            month: 'short',
                            day: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })
                        : ''}
                    </span>
                  </div>

                  <p className="starred-content">{msg.content}</p>

                  <div className="starred-actions">
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => handleOpenChat(msg)}
                    >
                      Open Chat
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      disabled={updatingId === id}
                      onClick={() => handleUnstar(msg)}
                    >
                      {updatingId === id ? 'Removing...' : 'Unstar'}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
