import { useState } from 'react';
import Navbar from '../components/Navbar.jsx';
import Sidebar from '../components/Sidebar.jsx';
import ChatWindow from '../components/ChatWindow.jsx';
import NewDirectModal from '../components/NewDirectModal.jsx';
import NewGroupModal from '../components/NewGroupModal.jsx';
import GroupInfoModal from '../components/GroupInfoModal.jsx';
import { useChat } from '../context/ChatContext.jsx';

export default function ChatPage() {
  const { activeChat, selectChat } = useChat();
  const [mobileView, setMobileView] = useState('list');
  const [showNewDirect, setShowNewDirect] = useState(false);
  const [showNewGroup, setShowNewGroup] = useState(false);
  const [showGroupInfo, setShowGroupInfo] = useState(false);

  const handleSelectChat = async (chatId) => {
    setMobileView('chat');
    await selectChat(chatId);
  };

  return (
    <div className="app-shell">
      <Navbar />

      <main
        className={`workspace ${
          mobileView === 'chat' && activeChat ? 'workspace-mobile-chat' : ''
        }`}
      >
        <Sidebar
          onOpenNewDirect={() => setShowNewDirect(true)}
          onOpenNewGroup={() => setShowNewGroup(true)}
          onSelectChat={handleSelectChat}
        />

        <ChatWindow
          onBackMobile={() => setMobileView('list')}
          onOpenGroupInfo={() => setShowGroupInfo(true)}
        />
      </main>

      {showNewDirect && (
        <NewDirectModal
          onClose={() => setShowNewDirect(false)}
          onCreated={handleSelectChat}
        />
      )}

      {showNewGroup && (
        <NewGroupModal
          onClose={() => setShowNewGroup(false)}
          onCreated={handleSelectChat}
        />
      )}

      {showGroupInfo && activeChat?.isGroup && (
        <GroupInfoModal
          chat={activeChat}
          onClose={() => setShowGroupInfo(false)}
        />
      )}
    </div>
  );
}
