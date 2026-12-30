import { jsonResponse, readJsonBody } from './auth';
import type {
  EncryptedRecordDTO,
  EncryptedRecordRow,
  Env,
  SyncConflict,
  SyncPullResponse,
  SyncPushItem,
  SyncPushResponse,
} from './types';

const MAX_PUSH_BATCH_SIZE = 500;

function mapRowToDTO(row: EncryptedRecordRow): EncryptedRecordDTO {
  return {
    recordId: row.record_id,
    version: row.version,
    ciphertext: row.ciphertext,
    iv: row.iv,
    salt: row.salt,
    updatedAt: row.updated_at,
    deleted: row.deleted !== 0,
  };
}

function isValidPushItem(raw: unknown): raw is SyncPushItem {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
  const item = raw as Record<string, unknown>;
  if (typeof item.recordId !== 'string' || !item.recordId.trim()) return false;
  if (
    typeof item.baseVersion !== 'number' ||
    !Number.isInteger(item.baseVersion) ||
    item.baseVersion < 0
  ) {
    return false;
  }
  if (typeof item.ciphertext !== 'string' || typeof item.iv !== 'string' || typeof item.salt !== 'string') {
    return false;
  }
  if (item.deleted !== undefined && typeof item.deleted !== 'boolean') {
    return false;
  }
  return true;
}

/**
 * GET /sync/pull?since=<iso>
 * Returns encrypted records updated strictly after `since`, ordered by `updated_at ASC`.
 */
export async function handleSyncPull(request: Request, env: Env, userId: string): Promise<Response> {
  const url = new URL(request.url);
  const sinceRaw = url.searchParams.get('since')?.trim() || '';
  const serverTime = new Date().toISOString();

  if (sinceRaw) {
    const parsedSince = Date.parse(sinceRaw);
    if (!Number.isFinite(parsedSince)) {
      console.log(`[sync/handleSyncPull] Invalid since param - since=${sinceRaw}`);
      return jsonResponse({ error: 'Invalid "since" ISO timestamp' }, 400);
    }
  }

  const query = sinceRaw
    ? env.DB.prepare(
        `SELECT user_id, record_id, version, ciphertext, iv, salt, updated_at, deleted
         FROM encrypted_records
         WHERE user_id = ? AND updated_at > ?
         ORDER BY updated_at ASC, record_id ASC`
      ).bind(userId, sinceRaw)
    : env.DB.prepare(
        `SELECT user_id, record_id, version, ciphertext, iv, salt, updated_at, deleted
         FROM encrypted_records
         WHERE user_id = ?
         ORDER BY updated_at ASC, record_id ASC`
      ).bind(userId);

  const result = await query.all<EncryptedRecordRow>();
  const records = (result.results ?? []).map(mapRowToDTO);

  console.log(
    `[sync/handleSyncPull] Pulled records - userId=${userId}, since=${sinceRaw || 'ALL'}, count=${records.length}`
  );

  const response: SyncPullResponse = { records, serverTime };
  return jsonResponse(response, 200);
}

/**
 * POST /sync/push
 * Applies optimistic concurrency checks per record using `baseVersion`:
 * - New record with `baseVersion === 0`: insert with `version = 1`
 * - Existing record with `existing.version === baseVersion`: update with `version + 1`
 * - Any mismatch: NEVER overwrite — return `{ recordId, clientItem, serverItem }` in `conflicts[]`
 */
export async function handleSyncPush(request: Request, env: Env, userId: string): Promise<Response> {
  const body = await readJsonBody<{ items?: unknown; records?: unknown }>(request);
  const rawItems = Array.isArray(body?.items)
    ? body.items
    : Array.isArray(body?.records)
      ? body.records
      : null;

  if (!rawItems) {
    return jsonResponse({ error: 'Request body must include an "items" array' }, 400);
  }
  if (rawItems.length > MAX_PUSH_BATCH_SIZE) {
    return jsonResponse({ error: `Batch size exceeds maximum of ${MAX_PUSH_BATCH_SIZE}` }, 413);
  }

  for (let i = 0; i < rawItems.length; i += 1) {
    if (!isValidPushItem(rawItems[i])) {
      return jsonResponse({ error: `Invalid sync item at index ${i}` }, 400);
    }
  }

  const items = rawItems as SyncPushItem[];
  const accepted: EncryptedRecordDTO[] = [];
  const conflicts: SyncConflict[] = [];
  const serverTime = new Date().toISOString();

  for (const item of items) {
    const recordId = item.recordId.trim();
    const deletedInt = item.deleted ? 1 : 0;

    const existing = await env.DB.prepare(
      `SELECT user_id, record_id, version, ciphertext, iv, salt, updated_at, deleted
       FROM encrypted_records
       WHERE user_id = ? AND record_id = ?`
    )
      .bind(userId, recordId)
      .first<EncryptedRecordRow>();

    if (!existing) {
      if (item.baseVersion !== 0) {
        conflicts.push({
          recordId,
          clientItem: item,
          serverItem: {
            recordId,
            version: 0,
            ciphertext: '',
            iv: '',
            salt: '',
            updatedAt: serverTime,
            deleted: true,
          },
        });
        continue;
      }

      const insertResult = await env.DB.prepare(
        `INSERT OR IGNORE INTO encrypted_records
         (user_id, record_id, version, ciphertext, iv, salt, updated_at, deleted)
         VALUES (?, ?, 1, ?, ?, ?, ?, ?)`
      )
        .bind(userId, recordId, item.ciphertext, item.iv, item.salt, serverTime, deletedInt)
        .run();

      if ((insertResult.meta?.changes ?? 0) === 1) {
        accepted.push({
          recordId,
          version: 1,
          ciphertext: item.ciphertext,
          iv: item.iv,
          salt: item.salt,
          updatedAt: serverTime,
          deleted: deletedInt !== 0,
        });
        continue;
      }

      // Concurrent insert raced between SELECT and INSERT — re-read and report conflict.
      const raced = await env.DB.prepare(
        `SELECT user_id, record_id, version, ciphertext, iv, salt, updated_at, deleted
         FROM encrypted_records
         WHERE user_id = ? AND record_id = ?`
      )
        .bind(userId, recordId)
        .first<EncryptedRecordRow>();

      if (raced) {
        conflicts.push({
          recordId,
          clientItem: item,
          serverItem: mapRowToDTO(raced),
        });
      }
      continue;
    }

    if (existing.version !== item.baseVersion) {
      conflicts.push({
        recordId,
        clientItem: item,
        serverItem: mapRowToDTO(existing),
      });
      continue;
    }

    const nextVersion = existing.version + 1;
    const updateResult = await env.DB.prepare(
      `UPDATE encrypted_records
       SET version = ?, ciphertext = ?, iv = ?, salt = ?, updated_at = ?, deleted = ?
       WHERE user_id = ? AND record_id = ? AND version = ?`
    )
      .bind(
        nextVersion,
        item.ciphertext,
        item.iv,
        item.salt,
        serverTime,
        deletedInt,
        userId,
        recordId,
        existing.version
      )
      .run();

    if ((updateResult.meta?.changes ?? 0) === 1) {
      accepted.push({
        recordId,
        version: nextVersion,
        ciphertext: item.ciphertext,
        iv: item.iv,
        salt: item.salt,
        updatedAt: serverTime,
        deleted: deletedInt !== 0,
      });
      continue;
    }

    // Concurrent update won the optimistic lock — re-read and return conflict without overwriting.
    const latest = await env.DB.prepare(
      `SELECT user_id, record_id, version, ciphertext, iv, salt, updated_at, deleted
       FROM encrypted_records
       WHERE user_id = ? AND record_id = ?`
    )
      .bind(userId, recordId)
      .first<EncryptedRecordRow>();

    if (latest) {
      conflicts.push({
        recordId,
        clientItem: item,
        serverItem: mapRowToDTO(latest),
      });
    }
  }

  console.log(
    `[sync/handleSyncPush] Processed push - userId=${userId}, received=${items.length}, accepted=${accepted.length}, conflicts=${conflicts.length}`
  );

  const response: SyncPushResponse = { accepted, conflicts, serverTime };
  return jsonResponse(response, 200);
}
