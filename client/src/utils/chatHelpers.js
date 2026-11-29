export function toDate(value) {
  if (!value) return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }
  if (typeof value?.toDate === 'function') {
    const converted = value.toDate();
    return Number.isNaN(converted.getTime()) ? null : converted;
  }
  if (typeof value?.seconds === 'number') {
    return new Date(value.seconds * 1000);
  }
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function toMillis(value) {
  const date = toDate(value);
  return date ? date.getTime() : 0;
}

export function getDayKey(dateValue) {
  const date = toDate(dateValue);
  if (!date) return '';
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

export function formatMessageDayLabel(dateValue) {
  const date = toDate(dateValue);
  if (!date) return '';

  const now = new Date();
  const todayKey = `${now.getFullYear()}-${now.getMonth()}-${now.getDate()}`;
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const yesterdayKey = `${yesterday.getFullYear()}-${yesterday.getMonth()}-${yesterday.getDate()}`;
  const targetKey = getDayKey(date);

  if (targetKey === todayKey) return 'Today';
  if (targetKey === yesterdayKey) return 'Yesterday';

  const sameYear = date.getFullYear() === now.getFullYear();
  return date.toLocaleDateString([], {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    ...(sameYear ? {} : { year: 'numeric' }),
  });
}

export function getInitials(name = '') {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function getChatDisplayName(chat) {
  if (!chat) return 'Chat';
  if (chat.isGroup) return chat.name || 'Untitled Group';
  return chat.peerName || 'Classmate';
}

export function formatShortTime(dateValue) {
  const date = toDate(dateValue);
  if (!date) return '';
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function formatRelativeDate(dateValue) {
  const date = toDate(dateValue);
  if (!date) return '';

  const now = new Date();
  const isSameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();

  if (isSameDay) {
    return formatShortTime(date);
  }

  return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

export function formatLastSeen(dateValue) {
  const date = toDate(dateValue);
  if (!date) return 'offline';

  const now = new Date();
  const isToday =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();

  const timeStr = formatShortTime(date);
  if (isToday) {
    return `last seen today at ${timeStr}`;
  }
  const dateStr = date.toLocaleDateString([], {
    month: 'short',
    day: 'numeric',
  });
  return `last seen ${dateStr} at ${timeStr}`;
}

// Return true if all other current chat members have lastReadAt >= msg.createdAt
export function isMessageSeenByAll(message, members = [], currentUserId) {
  if (!message || !Array.isArray(members) || members.length === 0) return false;

  const messageMillis = toMillis(message.createdAt);
  if (!messageMillis) return false;

  const otherMembers = members.filter((m) => m.uid && m.uid !== currentUserId);
  if (otherMembers.length === 0) return false;

  return otherMembers.every((member) => {
    const readMillis = toMillis(member.lastReadAt);
    return readMillis > 0 && readMillis >= messageMillis;
  });
}
