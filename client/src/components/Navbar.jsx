import { useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import ProfileModal from './ProfileModal.jsx';

export default function Navbar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [showProfile, setShowProfile] = useState(false);

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <>
      <header className="topbar">
        <NavLink to="/" className="brand-link">
          <svg
            width="28"
            height="28"
            viewBox="0 0 28 28"
            fill="none"
            aria-hidden="true"
            className="brand-mark"
          >
            <rect x="2" y="3" width="17" height="14" rx="4" fill="#146C53" />
            <path d="M6 17L4 22L10 17H6Z" fill="#146C53" />
            <rect
              x="10"
              y="10"
              width="16"
              height="13"
              rx="4"
              fill="#FFFFFF"
              stroke="#146C53"
              strokeWidth="2"
            />
            <line
              x1="14"
              y1="15"
              x2="22"
              y2="15"
              stroke="#146C53"
              strokeWidth="1.8"
              strokeLinecap="round"
            />
            <line
              x1="14"
              y1="19"
              x2="19"
              y2="19"
              stroke="#146C53"
              strokeWidth="1.8"
              strokeLinecap="round"
            />
          </svg>
          <span className="brand-text">ChatBuddy</span>
        </NavLink>

        <nav className="topbar-nav" aria-label="Main navigation">
          <NavLink
            to="/"
            end
            className={({ isActive }) =>
              isActive ? 'nav-link nav-link-active' : 'nav-link'
            }
          >
            Chats
          </NavLink>
          <NavLink
            to="/starred"
            className={({ isActive }) =>
              isActive ? 'nav-link nav-link-active' : 'nav-link'
            }
          >
            Starred
          </NavLink>
          {user?.role === 'admin' && (
            <NavLink
              to="/admin"
              className={({ isActive }) =>
                isActive ? 'nav-link nav-link-active' : 'nav-link'
              }
            >
              Admin
            </NavLink>
          )}
        </nav>

        <div className="topbar-actions">
          <button
            type="button"
            className="topbar-user-btn"
            title="Edit profile"
            onClick={() => setShowProfile(true)}
          >
            {user?.name}
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={handleLogout}
          >
            Log out
          </button>
        </div>
      </header>

      {showProfile && <ProfileModal onClose={() => setShowProfile(false)} />}
    </>
  );
}
