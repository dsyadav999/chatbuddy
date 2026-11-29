import { useMemo, useState } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import { useChat } from '../context/ChatContext.jsx';
import { formatLastSeen, getInitials } from '../utils/chatHelpers.js';

export default function NewDirectModal({ onClose, onCreated }) {
  const { user } = useAuth();
  const { profiles, onlineUserIds, createDirectChat } = useChat();
  const [search, setSearch] = useState('');
  const [submittingId, setSubmittingId] = useState(null);
  const [error, setError] = useState('');

  const filteredUsers = useMemo(() => {
    const term = search.trim().toLowerCase();
    return profiles.filter((u) => {
      if (u.uid === user?.uid) return false;
      if (!term) return true;
      return (u.name || '').toLowerCase().includes(term);
    });
  }, [profiles, user?.uid, search]);

  const handleStartChat = async (targetUserId) => {
    setSubmittingId(targetUserId);
    setError('');
    try {
      const chat = await createDirectChat(targetUserId);
      onCreated(chat._id);
      onClose();
    } catch (err) {
      setError(err.message || 'Could not start conversation');
    } finally {
      setSubmittingId(null);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-direct-title"
    >
      <div className="modal-card">
        <div className="modal-header">
          <h2 id="new-direct-title">Start Direct Chat</h2>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
            Close
          </button>
        </div>

        <div className="modal-body">
          <label className="field-label" htmlFor="direct-user-search">
            Find a classmate
          </label>
          <input
            id="direct-user-search"
            type="search"
            className="input"
            placeholder="Search by name..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />

          {error && <p className="form-error">{error}</p>}

          <div className="modal-list">
            {filteredUsers.length === 0 ? (
              <div className="state-box">No active classmates found.</div>
            ) : (
              filteredUsers.map((u) => {
                const online = onlineUserIds.has(u.uid);
                return (
                  <div key={u.uid} className="user-pick-row">
                    <div className="user-pick-info">
                      <div className="avatar-wrap">
                        <div className="avatar avatar-sm" aria-hidden="true">
                          {getInitials(u.name)}
                        </div>
                        {online && <span className="online-dot" />}
                      </div>
                      <div>
                        <div className="user-pick-name">{u.name}</div>
                        <div className="user-pick-email">
                          {online ? 'online' : formatLastSeen(u.lastSeen)}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={submittingId === u.uid}
                      onClick={() => handleStartChat(u.uid)}
                    >
                      {submittingId === u.uid ? 'Opening...' : 'Message'}
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
