import { lstatSync, readFileSync } from 'node:fs';

export class AccountFileError extends Error {
  constructor(reason) {
    super(`无法读取账号清单 accounts.json：${reason}。已暂停账号更新，请检查文件或从备份恢复后重试。`);
    this.code = 'ACCOUNTS_UNREADABLE';
  }
}

export function readAccountFile(path) {
  let bytes;
  try {
    const file = lstatSync(path, { throwIfNoEntry: false });
    if (!file) return null;
    if (!file.isFile()) throw new AccountFileError('路径不是普通文件');
    bytes = readFileSync(path);
  } catch (error) {
    if (error instanceof AccountFileError) throw error;
    throw new AccountFileError('文件暂时无法访问，请检查读取权限');
  }
  return parseAccountFile(bytes);
}

export function parseAccountFile(bytes) {
  let text;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw new AccountFileError('文件不是有效的 UTF-8 文本');
  }
  let state;
  try {
    state = JSON.parse(text);
  } catch {
    throw new AccountFileError('文件内容不完整或 JSON 格式错误');
  }
  if (!Array.isArray(state?.accounts)) throw new AccountFileError('账号列表格式错误');
  const ids = new Set();
  const emails = new Set();
  for (const [index, account] of state.accounts.entries()) {
    const id = account?.id;
    const email = account?.email;
    if (typeof id !== 'string' || !/^[a-z0-9_-]{1,64}$/i.test(id) ||
        typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new AccountFileError(`第 ${index + 1} 条账号的标识或邮箱缺失或无效`);
    }
    if (ids.has(id.toLowerCase()) || emails.has(email.toLowerCase())) {
      throw new AccountFileError(`第 ${index + 1} 条账号的标识或邮箱重复`);
    }
    ids.add(id.toLowerCase());
    emails.add(email.toLowerCase());
  }
  return state;
}
