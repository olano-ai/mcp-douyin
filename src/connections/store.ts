import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { decodeEncryptionKey } from '../config.js';
import type { DouyinCredentials } from '../oauth/douyin.js';

interface EncryptedValue {
  iv: string;
  tag: string;
  ciphertext: string;
}

interface ConnectionRecord {
  id: string;
  mcpBearerTokenHash: string;
  setupTokenHash?: string;
  oauthStateHash?: string;
  oauthStateExpiresAt?: string;
  credentials?: EncryptedValue;
  createdAt: string;
  updatedAt: string;
  connectedAt?: string;
  requestedScopes?: string[];
}

interface StoreFile {
  version: 1;
  connections: ConnectionRecord[];
}

export interface CreatedConnection {
  connectionId: string;
  setupToken: string;
  mcpBearerToken: string;
}

export interface ConnectionStatus {
  connectionId: string;
  connected: boolean;
  openId?: string;
  scopes: string[];
  accessTokenExpiresAt?: string;
  refreshTokenExpiresAt?: string;
  createdAt: string;
  updatedAt: string;
  connectedAt?: string;
  requestedScopes: string[];
}

export interface ResolvedConnection {
  connectionId: string;
  credentials: DouyinCredentials;
}

function hash(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

function secret(): string {
  return randomBytes(32).toString('base64url');
}

function validConnectionId(value: string): boolean {
  return /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(value);
}

export class ConnectionStore {
  readonly path: string;
  private readonly key: Buffer;
  private lock: Promise<void> = Promise.resolve();

  constructor(path: string, encryptionKey: string) {
    this.path = resolve(path);
    this.key = decodeEncryptionKey(encryptionKey);
    if (this.key.length !== 32) throw new Error('Connection encryption key must be 32 bytes');
  }

  private async exclusive<T>(operation: () => Promise<T>): Promise<T> {
    const previous = this.lock;
    let release!: () => void;
    this.lock = new Promise<void>((resolveLock) => {
      release = resolveLock;
    });
    await previous;
    try {
      return await operation();
    } finally {
      release();
    }
  }

  private async read(): Promise<StoreFile> {
    try {
      const parsed = JSON.parse(await readFile(this.path, 'utf8')) as StoreFile;
      if (parsed.version !== 1 || !Array.isArray(parsed.connections))
        throw new Error('Unsupported connection store format');
      return parsed;
    } catch (error: any) {
      if (error?.code === 'ENOENT') return { version: 1, connections: [] };
      throw error;
    }
  }

  private async write(store: StoreFile): Promise<void> {
    await mkdir(dirname(this.path), { recursive: true });
    const temp = `${this.path}.${process.pid}.${randomUUID()}.tmp`;
    await writeFile(temp, `${JSON.stringify(store, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 });
    await rename(temp, this.path);
  }

  private encrypt(connectionId: string, credentials: DouyinCredentials): EncryptedValue {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key, iv);
    cipher.setAAD(Buffer.from(connectionId));
    const ciphertext = Buffer.concat([
      cipher.update(JSON.stringify(credentials), 'utf8'),
      cipher.final(),
    ]);
    return {
      iv: iv.toString('base64'),
      tag: cipher.getAuthTag().toString('base64'),
      ciphertext: ciphertext.toString('base64'),
    };
  }

  private decrypt(record: ConnectionRecord): DouyinCredentials {
    if (!record.credentials) throw new Error('Douyin account is not connected');
    const encrypted = record.credentials;
    const decipher = createDecipheriv('aes-256-gcm', this.key, Buffer.from(encrypted.iv, 'base64'));
    decipher.setAAD(Buffer.from(record.id));
    decipher.setAuthTag(Buffer.from(encrypted.tag, 'base64'));
    const plaintext = Buffer.concat([
      decipher.update(Buffer.from(encrypted.ciphertext, 'base64')),
      decipher.final(),
    ]).toString('utf8');
    return JSON.parse(plaintext) as DouyinCredentials;
  }

  async create(
    requestedId: string | undefined,
    requestedScopes: string[],
  ): Promise<CreatedConnection> {
    return this.exclusive(async () => {
      const store = await this.read();
      const connectionId = requestedId?.trim() || randomUUID();
      if (!validConnectionId(connectionId))
        throw new Error('connection_id must be 1-128 URL-safe characters');
      if (store.connections.some((record) => record.id === connectionId))
        throw new Error('connection_id already exists');
      const setupToken = secret();
      const mcpBearerToken = secret();
      const now = new Date().toISOString();
      store.connections.push({
        id: connectionId,
        setupTokenHash: hash(setupToken),
        mcpBearerTokenHash: hash(mcpBearerToken),
        createdAt: now,
        updatedAt: now,
        requestedScopes,
      });
      await this.write(store);
      return { connectionId, setupToken, mcpBearerToken };
    });
  }

  async prepareReconnect(connectionId: string, requestedScopes: string[]): Promise<string> {
    return this.exclusive(async () => {
      const store = await this.read();
      const record = store.connections.find((item) => item.id === connectionId);
      if (!record) throw new Error('Connection not found');
      const setupToken = secret();
      record.setupTokenHash = hash(setupToken);
      delete record.oauthStateHash;
      delete record.oauthStateExpiresAt;
      record.requestedScopes = requestedScopes;
      record.updatedAt = new Date().toISOString();
      await this.write(store);
      return setupToken;
    });
  }

  async beginAuthorization(
    setupToken: string,
  ): Promise<{ connectionId: string; state: string; requestedScopes: string[] }> {
    return this.exclusive(async () => {
      const store = await this.read();
      const record = store.connections.find((item) => item.setupTokenHash === hash(setupToken));
      if (!record) throw new Error('Invalid or expired setup token');
      const state = secret();
      record.oauthStateHash = hash(state);
      record.oauthStateExpiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
      record.updatedAt = new Date().toISOString();
      await this.write(store);
      return { connectionId: record.id, state, requestedScopes: record.requestedScopes ?? [] };
    });
  }

  async consumeAuthorizationState(state: string): Promise<string> {
    return this.exclusive(async () => {
      const store = await this.read();
      const record = store.connections.find((item) => item.oauthStateHash === hash(state));
      if (
        !record ||
        !record.oauthStateExpiresAt ||
        Date.parse(record.oauthStateExpiresAt) < Date.now()
      ) {
        throw new Error('Invalid or expired OAuth state');
      }
      delete record.oauthStateHash;
      delete record.oauthStateExpiresAt;
      record.updatedAt = new Date().toISOString();
      await this.write(store);
      return record.id;
    });
  }

  async completeAuthorization(
    connectionId: string,
    credentials: DouyinCredentials,
  ): Promise<string> {
    return this.exclusive(async () => {
      const store = await this.read();
      const record = store.connections.find((item) => item.id === connectionId);
      if (!record) throw new Error('Connection not found');
      const now = new Date().toISOString();
      record.credentials = this.encrypt(record.id, credentials);
      record.connectedAt = now;
      record.updatedAt = now;
      delete record.setupTokenHash;
      await this.write(store);
      return record.id;
    });
  }

  async resolveMcpBearerToken(token: string): Promise<ResolvedConnection | undefined> {
    return this.exclusive(async () => {
      const store = await this.read();
      const record = store.connections.find((item) => item.mcpBearerTokenHash === hash(token));
      if (!record?.credentials) return undefined;
      return { connectionId: record.id, credentials: this.decrypt(record) };
    });
  }

  async updateCredentials(connectionId: string, credentials: DouyinCredentials): Promise<void> {
    await this.exclusive(async () => {
      const store = await this.read();
      const record = store.connections.find((item) => item.id === connectionId);
      if (!record) throw new Error('Connection not found');
      record.credentials = this.encrypt(record.id, credentials);
      record.updatedAt = new Date().toISOString();
      await this.write(store);
    });
  }

  async clearCredentials(connectionId: string): Promise<void> {
    await this.exclusive(async () => {
      const store = await this.read();
      const record = store.connections.find((item) => item.id === connectionId);
      if (!record) return;
      delete record.credentials;
      delete record.connectedAt;
      record.updatedAt = new Date().toISOString();
      await this.write(store);
    });
  }

  async status(connectionId: string): Promise<ConnectionStatus | undefined> {
    return this.exclusive(async () => {
      const store = await this.read();
      const record = store.connections.find((item) => item.id === connectionId);
      if (!record) return undefined;
      const credentials = record.credentials ? this.decrypt(record) : undefined;
      return {
        connectionId: record.id,
        connected: Boolean(credentials),
        openId: credentials ? `${credentials.openId.slice(0, 6)}…` : undefined,
        scopes: credentials?.scopes ?? [],
        accessTokenExpiresAt: credentials?.accessTokenExpiresAt,
        refreshTokenExpiresAt: credentials?.refreshTokenExpiresAt,
        createdAt: record.createdAt,
        updatedAt: record.updatedAt,
        connectedAt: record.connectedAt,
        requestedScopes: record.requestedScopes ?? [],
      };
    });
  }

  async delete(connectionId: string): Promise<boolean> {
    return this.exclusive(async () => {
      const store = await this.read();
      const before = store.connections.length;
      store.connections = store.connections.filter((item) => item.id !== connectionId);
      if (store.connections.length === before) return false;
      await this.write(store);
      try {
        await unlink(this.eventStorePath(connectionId));
      } catch (error: any) {
        if (error?.code !== 'ENOENT') throw error;
      }
      return true;
    });
  }

  async findByOpenIds(openIds: string[]): Promise<ResolvedConnection | undefined> {
    const wanted = new Set(openIds.filter(Boolean));
    if (wanted.size === 0) return undefined;
    return this.exclusive(async () => {
      const store = await this.read();
      for (const record of store.connections) {
        if (!record.credentials) continue;
        const credentials = this.decrypt(record);
        if (wanted.has(credentials.openId)) return { connectionId: record.id, credentials };
      }
      return undefined;
    });
  }

  eventStorePath(connectionId: string): string {
    const name = createHash('sha256').update(connectionId).digest('hex');
    return join(dirname(this.path), 'douyin-events', `${name}.jsonl`);
  }
}
