import { ApiError, getStoredToken, requestJson, type RequestOptions } from './api';
import type { Lang } from './types';

export interface Account {
  id: string; username: string; role: string; createdAt: string; permissions: string[];
}
export interface EventLog {
  _id: string; type: string; createdAt: string; actorName: string; deleted?: boolean;
  userId?: string; message?: string; data?: Record<string, unknown>;
}

export const roles = ['admin', 'moderator', 'user', 'guest'];
export function roleName(code: string, lang: Lang) {
  return (lang === 'zh' ? ['管理员', '版主', '用户', '访客'] : ['Admin', 'Moderator', 'User', 'Guest'])[roles.indexOf(code)] || code;
}

export async function adminRequest<T>(path: string, options?: RequestOptions) {
  if (!getStoredToken()) throw new ApiError('', 401, null);
  if (localStorage.getItem('role') !== 'admin') throw new ApiError('', 403, null);
  return requestJson<T>(path, { auth: true, timeoutMs: 12000, ...options });
}

export async function directory(search: string) {
  const [users, master] = await Promise.all([
    adminRequest<(Account & { _id?: string })[]>('/users/permissions' + (search ? '?search=' + encodeURIComponent(search) : '')),
    adminRequest<string[]>('/permissions'),
  ]);
  if (!Array.isArray(users) || !Array.isArray(master)) throw new Error();
  return {
    master: master.map(String),
    users: users.filter(u => u._id || u.id).map(u => ({
      ...u, id: u._id || u.id, permissions: Array.isArray(u.permissions) ? [...new Set(u.permissions.map(String))] : [],
    })),
  };
}

export function sampleDirectory() {
  const master = ['武将编辑', '技能编辑', '卡牌编辑', '程序编辑', '词元编辑', '公告发布', '资料审核', '对局管理'];
  const users = ['清和', '长庚', '庭山', '云岫', '怀玉', '子衿', '北辰', '南风', '行远', '朔', '初弦', '白露'].map((username, i) => ({
    username, id: 'sample-' + String(i + 1).padStart(2, '0'), role: roles[i === 0 ? 0 : i < 4 ? 1 : i < 11 ? 2 : 3],
    createdAt: '2026-' + String(i + 1).padStart(2, '0') + '-06',
    permissions: master.filter((_, n) => i < 9 && (n + i) % 3 === 0 || i === 0 && n % 2 === 1),
  }));
  return { master, users };
}

// Same event codes and named fields as the production user log. Render values as text.
const messages: Record<string, [string, string, string?, string?]> = {
  'register': ['注册', 'Register'],
  'user-registered': ['注册', 'Register', '申请人：{applicantName}', 'Applicant: {applicantName}'],
  'user-approved': ['注册通过', 'User approved', '申请人：{applicantName}', 'Applicant: {applicantName}'],
  'user-rejected': ['注册拒绝', 'User rejected', '申请人：{applicantName}', 'Applicant: {applicantName}'],
  'password-change': ['修改密码', 'Password changed', '目标：{username}', 'Target: {username}'],
  'role-changed': ['角色变更', 'Role changed', '目标：{username}，角色：{oldRole} → {newRole}', 'Target: {username}, Role: {oldRole} → {newRole}'],
  'avatar-submitted': ['头像提交审核', 'Avatar submitted', 'URL：{url}', 'URL: {url}'],
  'avatar-approved': ['头像通过', 'Avatar approved', '申请人：{applicantName}，URL：{url}', 'Applicant: {applicantName}, URL: {url}'],
  'avatar-rejected': ['头像拒绝', 'Avatar rejected', '申请人：{applicantName}，URL：{url}', 'Applicant: {applicantName}, URL: {url}'],
  'username-submitted': ['用户名提交审核', 'Username submitted', '新用户名：{newUsername}', 'New username: {newUsername}'],
  'username-approved': ['用户名通过', 'Username approved', '用户名：{username}', 'Username: {username}'],
  'username-rejected': ['用户名拒绝', 'Username rejected', '申请人：{applicantName}，新用户名：{newUsername}', 'Applicant: {applicantName}, New username: {newUsername}'],
  'username-cancelled': ['撤回用户名修改', 'Username change revoked', '新用户名：{newUsername}', 'New username: {newUsername}'],
  'intro-submitted': ['简介提交审核', 'Intro submitted', '新简介：{newIntro}', 'New intro: {newIntro}'],
  'intro-approved': ['简介通过', 'Intro approved', '申请人：{applicantName}，简介：{intro}', 'Applicant: {applicantName}, Intro: {intro}'],
  'intro-rejected': ['简介拒绝', 'Intro rejected', '申请人：{applicantName}，新简介：{newIntro}', 'Applicant: {applicantName}, New intro: {newIntro}'],
  'intro-cancelled': ['撤回简介修改', 'Intro change revoked', '新简介：{newIntro}', 'New intro: {newIntro}'],
  'permissions-granted': ['授予权限', 'Permission granted', '目标：{username}，权限：{perm}', 'Target: {username}, Permission: {perm}'],
  'permissions-revoked': ['撤销权限', 'Permission revoked', '目标：{username}，权限：{perm}', 'Target: {username}, Permission: {perm}'],
  'permissions-replaced': ['替换权限集', 'Permissions replaced', '目标：{username}，已替换权限集', 'Target: {username}, Permissions set replaced'],
};
export function logText(type: string, lang: Lang, row?: EventLog) {
  const index = lang === 'zh' ? 0 : 1;
  const formats = Object.hasOwn(messages, type) ? messages[type] : [];
  const title = formats[index] || type;
  const template = formats[index + 2] || '';
  if (!row) return { title, message: template };
  const message = template.replace(/\{(\w+)\}/g, (_, field) => {
    const value = String(row.data?.[field] ?? '');
    return field === 'oldRole' || field === 'newRole' ? roleName(value, lang) : value;
  });
  return { title, message: (row.data && message) || row.message || message };
}

export const categories = ['register', 'username', 'intro', 'avatar', 'permissions', 'password', 'role', 'other'];
export const outcomes = ['submitted', 'approved', 'rejected', 'cancelled'];
export const initialFilter = { q: '', since: '', until: '', category: '', outcome: '', trash: false };

export function logQuery(filter: typeof initialFilter, observed: string[]) {
  const params = new URLSearchParams({ page: '1', pageSize: '200' });
  const { q, since, until, category, outcome, trash } = filter;
  if (q.trim()) params.set('q', q.trim());
  if (since) params.set('since', since);
  if (until) params.set('until', until);
  if (trash) params.set('deletedOnly', 'true');
  if (category || outcome) {
    const types = [...new Set([...Object.keys(messages), ...observed])].filter(type => {
      const group = !Object.hasOwn(messages, type) ? 'other' : type.startsWith('user-') ? 'register' : type.split('-')[0];
      return (!category || category === group) && (!outcome || type.endsWith('-' + outcome)
        || (outcome === 'submitted' && type === 'user-registered'));
    });
    params.set('types', types.join(',') || '__none__');
  }
  return params;
}

export function sampleHistory(): EventLog[] {
  return ['permissions-granted', 'role-changed', 'username-submitted', 'user-approved', 'intro-rejected',
    'permissions-revoked', 'user-registered', 'password-change', 'username-cancelled', 'user-rejected'].map((type, i) => ({
    type, _id: 'history-' + i, createdAt: new Date(Date.now() - (i + 1) ** 3 * 120000).toISOString(),
    actorName: ['清和', '长庚', '庭山'][i % 3], deleted: i === 9,
    data: { username: '云岫', applicantName: '行远', perm: '词元编辑', newUsername: '清溪', newIntro: '山高水长', oldRole: 'user', newRole: 'moderator' },
  }));
}
