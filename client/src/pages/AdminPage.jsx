import { useCallback, useEffect, useState } from 'react';
import {
  collection,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import Navbar from '../components/Navbar.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { OperationType, db, handleFirestoreError } from '../firebase.js';

export default function AdminPage() {
  const { user: currentUser } = useAuth();
  const [users, setUsers] = useState([]);
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyUserId, setBusyUserId] = useState(null);

  const loadAdminData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      let profilesSnap;
      try {
        profilesSnap = await getDocs(collection(db, 'userProfiles'));
      } catch (err) {
        handleFirestoreError(err, OperationType.LIST, 'userProfiles');
      }

      let privateSnap;
      try {
        privateSnap = await getDocs(collection(db, 'userPrivate'));
      } catch (err) {
        handleFirestoreError(err, OperationType.LIST, 'userPrivate');
      }

      let chatsSnap;
      try {
        chatsSnap = await getDocs(collection(db, 'chats'));
      } catch (err) {
        handleFirestoreError(err, OperationType.LIST, 'chats');
      }

      let dailySnap;
      try {
        dailySnap = await getDocs(
          query(collection(db, 'dailyStats'), orderBy('date', 'desc'), limit(14))
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.LIST, 'dailyStats');
      }

      const emailByUid = {};
      privateSnap.docs.forEach((d) => {
        const data = d.data();
        emailByUid[data.uid || d.id] = data.email || '';
      });

      const mergedUsers = profilesSnap.docs
        .map((d) => {
          const data = d.data();
          return {
            _id: data.uid || d.id,
            ...data,
            email: emailByUid[data.uid || d.id] || '—',
          };
        })
        .sort((a, b) => (a.name || '').localeCompare(b.name || ''));

      const chatsList = chatsSnap.docs.map((d) => d.data());
      const groupChats = chatsList.filter((c) => c.isGroup).length;
      const totalMessages = mergedUsers.reduce(
        (sum, u) => sum + (Number(u.messageCount) || 0),
        0
      );

      const messagesPerDay = dailySnap.docs
        .map((d) => d.data())
        .sort((a, b) => (a.date || '').localeCompare(b.date || ''));

      const mostActiveUsers = [...mergedUsers]
        .filter((u) => (Number(u.messageCount) || 0) > 0)
        .sort((a, b) => (b.messageCount || 0) - (a.messageCount || 0))
        .slice(0, 5);

      setUsers(mergedUsers);
      setStats({
        totals: {
          totalUsers: mergedUsers.length,
          activeUsers: mergedUsers.filter((u) => u.isActive !== false).length,
          totalChats: chatsList.length,
          groupChats,
          totalMessages,
        },
        messagesPerDay,
        mostActiveUsers,
      });
    } catch (err) {
      setError(err.message || 'Failed to load admin dashboard');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAdminData();
  }, [loadAdminData]);

  const handleToggleRole = async (targetUser) => {
    const nextRole = targetUser.role === 'admin' ? 'user' : 'admin';
    setBusyUserId(targetUser._id);
    setError('');
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'userProfiles', targetUser._id), {
        role: nextRole,
        updatedAt: serverTimestamp(),
      });
      const adminRef = doc(db, 'admins', targetUser._id);
      if (nextRole === 'admin') {
        batch.set(adminRef, {
          uid: targetUser._id,
          grantedBy: currentUser.uid,
          createdAt: serverTimestamp(),
        });
      } else {
        batch.delete(adminRef);
      }

      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.WRITE,
          `userProfiles/${targetUser._id}|admins/${targetUser._id}`
        );
      }

      setUsers((prev) =>
        prev.map((u) =>
          u._id === targetUser._id ? { ...u, role: nextRole } : u
        )
      );
    } catch (err) {
      setError(err.message || 'Could not update role');
    } finally {
      setBusyUserId(null);
    }
  };

  const handleToggleStatus = async (targetUser) => {
    const nextActive = !targetUser.isActive;
    setBusyUserId(targetUser._id);
    setError('');
    try {
      try {
        await updateDoc(doc(db, 'userProfiles', targetUser._id), {
          isActive: nextActive,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.UPDATE,
          `userProfiles/${targetUser._id}`
        );
      }
      await loadAdminData();
    } catch (err) {
      setError(err.message || 'Could not update user status');
    } finally {
      setBusyUserId(null);
    }
  };

  const maxDayCount = Math.max(
    1,
    ...((stats?.messagesPerDay || []).map((d) => d.count) || [1])
  );

  return (
    <div className="app-shell">
      <Navbar />

      <main className="page-container">
        <div className="page-header">
          <div>
            <h1>Admin Console</h1>
            <p className="page-subtitle">
              Manage classmate accounts, roles, and aggregated activity metrics.
            </p>
          </div>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={loadAdminData}
            disabled={loading}
          >
            {loading ? 'Refreshing...' : 'Refresh'}
          </button>
        </div>

        {error && (
          <div className="alert-error" role="alert">
            {error}
          </div>
        )}

        {loading && !stats ? (
          <div className="panel state-box">Loading admin metrics...</div>
        ) : (
          <>
            {stats?.totals && (
              <section className="stats-grid" aria-label="Platform totals">
                <div className="panel stat-card">
                  <div className="stat-label">Total Users</div>
                  <div className="stat-value">{stats.totals.totalUsers}</div>
                </div>
                <div className="panel stat-card">
                  <div className="stat-label">Active Accounts</div>
                  <div className="stat-value">{stats.totals.activeUsers}</div>
                </div>
                <div className="panel stat-card">
                  <div className="stat-label">Total Chats</div>
                  <div className="stat-value">{stats.totals.totalChats}</div>
                </div>
                <div className="panel stat-card">
                  <div className="stat-label">Group Chats</div>
                  <div className="stat-value">{stats.totals.groupChats}</div>
                </div>
                <div className="panel stat-card">
                  <div className="stat-label">Total Messages</div>
                  <div className="stat-value">{stats.totals.totalMessages}</div>
                </div>
              </section>
            )}

            <section className="admin-two-col">
              <div className="panel">
                <h2 className="panel-title">Messages Per Day (Last 14 Days)</h2>
                {(stats?.messagesPerDay || []).length === 0 ? (
                  <p className="state-box">No message activity recorded yet.</p>
                ) : (
                  <div className="bar-list">
                    {stats.messagesPerDay.map((day) => (
                      <div key={day.date} className="bar-row">
                        <span className="bar-date">{day.date}</span>
                        <div className="bar-track">
                          <div
                            className="bar-fill"
                            style={{ width: `${(day.count / maxDayCount) * 100}%` }}
                          />
                        </div>
                        <span className="bar-count">{day.count}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="panel">
                <h2 className="panel-title">Most Active Users</h2>
                {(stats?.mostActiveUsers || []).length === 0 ? (
                  <p className="state-box">No messages sent yet.</p>
                ) : (
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Name</th>
                        <th>Email</th>
                        <th className="num-col">Messages</th>
                      </tr>
                    </thead>
                    <tbody>
                      {stats.mostActiveUsers.map((entry) => (
                        <tr key={entry._id}>
                          <td>{entry.name}</td>
                          <td className="muted-cell">{entry.email}</td>
                          <td className="num-col">{entry.messageCount || 0}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </section>

            <section className="panel">
              <h2 className="panel-title">User Management ({users.length})</h2>
              <div className="table-scroll">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Email</th>
                      <th>Role</th>
                      <th>Status</th>
                      <th className="actions-col">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {users.map((u) => {
                      const isSelf = u._id === currentUser?.uid;
                      const isBusy = busyUserId === u._id;
                      return (
                        <tr key={u._id}>
                          <td>{u.name}</td>
                          <td className="muted-cell">{u.email}</td>
                          <td>{u.role === 'admin' ? 'Admin' : 'User'}</td>
                          <td>
                            <span
                              className={
                                u.isActive ? 'status-active' : 'status-inactive'
                              }
                            >
                              {u.isActive ? 'Active' : 'Deactivated'}
                            </span>
                          </td>
                          <td className="actions-col">
                            {isSelf ? (
                              <span className="muted-cell">Current account</span>
                            ) : (
                              <div className="table-actions">
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-sm"
                                  disabled={isBusy}
                                  onClick={() => handleToggleRole(u)}
                                >
                                  {u.role === 'admin' ? 'Demote' : 'Make Admin'}
                                </button>
                                <button
                                  type="button"
                                  className={`btn btn-sm ${
                                    u.isActive ? 'btn-danger' : 'btn-primary'
                                  }`}
                                  disabled={isBusy}
                                  onClick={() => handleToggleStatus(u)}
                                >
                                  {u.isActive ? 'Deactivate' : 'Activate'}
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}
      </main>
    </div>
  );
}
