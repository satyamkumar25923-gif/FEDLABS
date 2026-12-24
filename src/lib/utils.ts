import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatDate(date: Date | string, options?: Intl.DateTimeFormatOptions) {
  return new Date(date).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    ...options,
  });
}

export function formatDateTime(date: Date | string) {
  return new Date(date).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatRelativeTime(date: Date | string) {
  const now = new Date();
  const then = new Date(date);
  const diffMs = now.getTime() - then.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMs / 3600000);
  const diffDays = Math.floor(diffMs / 86400000);

  if (diffMins < 1) return 'Just now';
  if (diffMins < 60) return `${diffMins}m ago`;
  if (diffHours < 24) return `${diffHours}h ago`;
  if (diffDays < 7) return `${diffDays}d ago`;
  return formatDate(date);
}

export function getInitials(name: string | null | undefined) {
  if (!name) return '?';
  return name
    .split(' ')
    .map((n) => n[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);
}

export function getStatusColor(status: string) {
  const colors: Record<string, string> = {
    DRAFT: 'bg-gray-500/20 text-gray-400',
    PENDING_APPROVAL: 'bg-yellow-500/20 text-yellow-400',
    APPROVED: 'bg-green-500/20 text-green-400',
    SCHEDULED: 'bg-blue-500/20 text-blue-400',
    PUBLISHING: 'bg-purple-500/20 text-purple-400',
    PUBLISHED: 'bg-emerald-500/20 text-emerald-400',
    FAILED: 'bg-red-500/20 text-red-400',
    REJECTED: 'bg-red-500/20 text-red-400',
    CANCELLED: 'bg-gray-500/20 text-gray-400',
    CONNECTED: 'bg-green-500/20 text-green-400',
    DISCONNECTED: 'bg-gray-500/20 text-gray-400',
    EXPIRED: 'bg-yellow-500/20 text-yellow-400',
    ERROR: 'bg-red-500/20 text-red-400',
    PENDING: 'bg-yellow-500/20 text-yellow-400',
    ACCEPTED: 'bg-green-500/20 text-green-400',
    REVOKED: 'bg-red-500/20 text-red-400',
    ADMIN: 'bg-purple-500/20 text-purple-400',
    MARKETING_MANAGER: 'bg-blue-500/20 text-blue-400',
    CONTENT_CREATOR: 'bg-green-500/20 text-green-400',
    REVIEWER: 'bg-yellow-500/20 text-yellow-400',
  };
  return colors[status] || 'bg-gray-500/20 text-gray-400';
}

export function getPlatformIcon(platform: string) {
  const icons: Record<string, string> = {
    INSTAGRAM: '📷',
    FACEBOOK: '📘',
    LINKEDIN: '💼',
    X: '✖️',
  };
  return icons[platform] || '🌐';
}