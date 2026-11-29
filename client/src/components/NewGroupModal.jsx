import { useMemo, useState } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import { useChat } from '../context/ChatContext.jsx';
import { formatLastSeen } from '../utils/chatHelpers.js';

export default function NewGroupModal({ onClose, onCreated }) {
  const { user } = useAuth();
  const { profiles, onlineUserIds, createGroupChat } = useChat();
  const [groupName, setGroupName] = useState('');
  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const filteredUsers = useMemo(() => {
    const term = search.trim().toLowerCase();
    return profiles.filter((u) => {
      if (u.uid === user?.uid) return false;
      if (!term) return true;
      return (u.name || '').toLowerCase().includes(term);
    });
  }, [profiles, user?.uid, search]);

  const toggleUser = (userId) => {
    setSelectedIds((prev) =>
      prev.includes(userId)
        ? prev.filter((id) => id !== userId)
        : [...prev, userId]
    );
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const trimmedName = groupName.trim();
    if (!trimmedName) {
      setError('Please enter a group name.');
      return;
    }
    if (selectedIds.length < 1) {
      setError('Select at least 1 classmate so the group has 2+ members.');
      return;
    }

    setSubmitting(true);
    setError('');
    try {
      const chat = await createGroupChat(trimmedName, selectedIds);
      onCreated(chat._id);
      onClose();
    } catch (err) {
      setError(err.message || 'Failed to create group');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-group-title"
    >
      <div className="modal-card">
        <div className="modal-header">
          <h2 id="new-group-title">Create Study Group</h2>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
            Close
          </button>
        </div>

        <form className="modal-body" onSubmit={handleSubmit}>
          <div className="field-group">
            <label className="field-label" htmlFor="group-name-input">
              Group name
            </label>
            <input
              id="group-name-input"
              type="text"
              className="input"
              placeholder="e.g. CS301 Algorithms Project"
              maxLength={80}
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
            />
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="group-member-search">
              Add classmates ({selectedIds.length} selected · minimum 1 for 2+ members)
            </label>
            <input
              id="group-member-search"
              type="search"
              className="input"
              placeholder="Filter classmates..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          {error && <p className="form-error">{error}</p>}

          <div className="modal-list">
            {filteredUsers.length === 0 ? (
              <div className="state-box">No classmates found.</div>
            ) : (
              filteredUsers.map((u) => {
                const checked = selectedIds.includes(u.uid);
                const online = onlineUserIds.has(u.uid);
                return (
                  <label key={u.uid} className="user-pick-row user-check-row">
                    <div className="user-pick-info">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleUser(u.uid)}
                      />
                      <div>
                        <div className="user-pick-name">{u.name}</div>
                        <div className="user-pick-email">
                          {online ? 'online' : formatLastSeen(u.lastSeen)}
                        </div>
                      </div>
                    </div>
                  </label>
                );
              })
            )}
          </div>

          <div className="modal-footer">
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting ? 'Creating...' : 'Create Group'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
