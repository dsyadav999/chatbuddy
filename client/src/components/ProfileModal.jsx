import { useState } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import { getInitials } from '../utils/chatHelpers.js';

export default function ProfileModal({ onClose }) {
  const { user, updateDisplayName } = useAuth();
  const [name, setName] = useState(user?.name || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  if (!user) return null;

  const handleSave = async (e) => {
    e.preventDefault();
    const trimmed = name.trim().replace(/\s+/g, ' ');
    if (trimmed.length < 2 || trimmed.length > 50) {
      setError('Display name must be between 2 and 50 characters.');
      return;
    }

    setSaving(true);
    setError('');
    setSuccess('');
    try {
      await updateDisplayName(trimmed);
      setSuccess('Profile name updated.');
    } catch (err) {
      setError(err.message || 'Could not update profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="profile-modal-title"
    >
      <div className="modal-card">
        <div className="modal-header">
          <h2 id="profile-modal-title">Your Profile</h2>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
            Close
          </button>
        </div>

        <form className="modal-body" onSubmit={handleSave}>
          <div className="profile-summary-row">
            <div className="avatar">{getInitials(user.name)}</div>
            <div>
              <div className="user-pick-name">{user.name}</div>
              <div className="user-pick-email">{user.email}</div>
            </div>
            <span className="role-chip">
              {user.role === 'admin' ? 'Admin' : 'Student'}
            </span>
          </div>

          {error && <p className="form-error">{error}</p>}
          {success && <p className="form-success">{success}</p>}

          <div className="field-group">
            <label className="field-label" htmlFor="profile-display-name">
              Display name
            </label>
            <input
              id="profile-display-name"
              type="text"
              className="input"
              maxLength={50}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>

          <div className="profile-meta-stats">
            <span>Messages sent:</span>
            <strong>{user.messageCount || 0}</strong>
          </div>

          <div className="modal-footer">
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
