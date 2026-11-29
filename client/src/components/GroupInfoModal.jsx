import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import { useChat } from '../context/ChatContext.jsx';
import { formatLastSeen } from '../utils/chatHelpers.js';

export default function GroupInfoModal({ chat, onClose }) {
  const { user } = useAuth();
  const {
    profiles,
    onlineUserIds,
    renameGroupChat,
    updateGroupMembers,
    leaveGroupChat,
  } = useChat();

  const [groupName, setGroupName] = useState(chat?.name || '');
  const [search, setSearch] = useState('');
  const [savingName, setSavingName] = useState(false);
  const [updatingMemberId, setUpdatingMemberId] = useState(null);
  const [leaving, setLeaving] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  const groupAdminId = chat?.groupAdminId;
  const isGroupAdmin = groupAdminId === user?.uid;

  useEffect(() => {
    setGroupName(chat?.name || '');
  }, [chat?.name]);

  const nonMembers = useMemo(() => {
    if (!chat) return [];
    const memberIds = new Set((chat.members || []).map((m) => m.uid));
    const term = search.trim().toLowerCase();
    return profiles.filter((u) => {
      if (memberIds.has(u.uid)) return false;
      if (!term) return true;
      return (u.name || '').toLowerCase().includes(term);
    });
  }, [chat, profiles, search]);

  if (!chat) return null;

  const chatId = chat._id || chat.chatId;

  const handleRename = async (e) => {
    e.preventDefault();
    const trimmed = groupName.trim();
    if (!trimmed) {
      setError('Group name cannot be empty.');
      return;
    }
    setSavingName(true);
    setError('');
    setFeedback('');
    try {
      await renameGroupChat(chatId, trimmed);
      setFeedback('Group name updated.');
    } catch (err) {
      setError(err.message || 'Could not rename group');
    } finally {
      setSavingName(false);
    }
  };

  const handleAddMember = async (memberId) => {
    setUpdatingMemberId(memberId);
    setError('');
    setFeedback('');
    try {
      await updateGroupMembers(chatId, { add: [memberId] });
      setFeedback('Member added to group.');
    } catch (err) {
      setError(err.message || 'Could not add member');
    } finally {
      setUpdatingMemberId(null);
    }
  };

  const handleRemoveMember = async (memberId) => {
    setUpdatingMemberId(memberId);
    setError('');
    setFeedback('');
    try {
      await updateGroupMembers(chatId, { remove: [memberId] });
      setFeedback('Member removed from group.');
    } catch (err) {
      setError(err.message || 'Could not remove member');
    } finally {
      setUpdatingMemberId(null);
    }
  };

  const handleLeaveGroup = async () => {
    setLeaving(true);
    setError('');
    try {
      await leaveGroupChat(chatId);
      onClose();
    } catch (err) {
      setError(err.message || 'Could not leave group');
    } finally {
      setLeaving(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="group-info-title"
    >
      <div className="modal-card">
        <div className="modal-header">
          <h2 id="group-info-title">Group Details</h2>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
            Close
          </button>
        </div>

        <div className="modal-body">
          {error && <p className="form-error">{error}</p>}
          {feedback && <p className="form-success">{feedback}</p>}

          {isGroupAdmin ? (
            <form className="inline-rename-form" onSubmit={handleRename}>
              <input
                type="text"
                className="input"
                maxLength={80}
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
                aria-label="Group name"
              />
              <button
                type="submit"
                className="btn btn-primary btn-sm"
                disabled={savingName}
              >
                {savingName ? 'Saving...' : 'Rename'}
              </button>
            </form>
          ) : (
            <p className="group-readonly-name">
              <strong>{chat.name}</strong>
            </p>
          )}

          <div className="section-subtitle">
            Current Members ({chat.members?.length || 0})
          </div>
          <div className="modal-list modal-list-compact">
            {(chat.members || []).map((member) => {
              const id = member.uid;
              const isOnline = onlineUserIds.has(id);
              const isAdminMember = id === groupAdminId;

              return (
                <div key={id} className="user-pick-row">
                  <div>
                    <div className="user-pick-name">
                      {member.name}{' '}
                      {isAdminMember && (
                        <span className="muted-tag">· Group Admin</span>
                      )}
                    </div>
                    <div className="user-pick-email">
                      {isOnline ? 'online' : formatLastSeen(member.lastSeen)}
                    </div>
                  </div>
                  {isGroupAdmin && !isAdminMember && (
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      disabled={
                        updatingMemberId === id || (chat.members?.length || 0) <= 2
                      }
                      onClick={() => handleRemoveMember(id)}
                    >
                      {updatingMemberId === id ? 'Removing...' : 'Remove'}
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {isGroupAdmin ? (
            <>
              <div className="section-subtitle">Add Classmates</div>
              <input
                type="search"
                className="input"
                placeholder="Search classmates to add..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <div className="modal-list modal-list-compact">
                {nonMembers.length === 0 ? (
                  <div className="state-box">No other classmates available to add.</div>
                ) : (
                  nonMembers.map((u) => {
                    const online = onlineUserIds.has(u.uid);
                    return (
                      <div key={u.uid} className="user-pick-row">
                        <div>
                          <div className="user-pick-name">{u.name}</div>
                          <div className="user-pick-email">
                            {online ? 'online' : formatLastSeen(u.lastSeen)}
                          </div>
                        </div>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          disabled={updatingMemberId === u.uid}
                          onClick={() => handleAddMember(u.uid)}
                        >
                          {updatingMemberId === u.uid ? 'Adding...' : 'Add'}
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            </>
          ) : (
            (chat.members?.length || 0) >= 3 && (
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  disabled={leaving}
                  onClick={handleLeaveGroup}
                >
                  {leaving ? 'Leaving...' : 'Leave Group'}
                </button>
              </div>
            )
          )}
        </div>
      </div>
    </div>
  );
}
