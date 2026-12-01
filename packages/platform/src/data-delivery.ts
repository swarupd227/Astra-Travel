import { createHash } from 'node:crypto';
import { mkdir, rename, writeFile } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DATA_CATALOGUE, DATA_CATALOGUE_VERSION, type DataLoad } from '@astra/contracts';
import type { RequestContext } from './context';
import { withTx, type Pool } from './db';
import type { FileStore } from './file-store';

/**
 * Delivers loads to the data platform (E14-F03-S05). Where they go is configuration (DATA_PLATFORM_URL): a directory,
 * or an Azure Blob Storage or Data Lake container that the data platform reads. A load's files are written under a
 * dated layout and its manifest last, so a reader takes only what a manifest lists. Writing the same load again puts
 * the same files in the same places. Delivery is recorded per destination: a new destination receives every load from
 * the first. Design: docs/adr/0026; the reader's view: docs/integrations/data-platform-v1.md.
 */

export const DATA_DELIVERY_FORMAT = 'astra.dataplatform.v1';
/** The story asks for policy and premium data daily or faster. */
export const DATA_DELIVERY_TARGET_SECONDS = 24 * 60 * 60;

export interface DataDestination {
  /** Names the destination to people and in the delivery record; never holds a secret. */
  readonly label: string;
  put(path: string, body: Buffer, contentType: string): Promise<void>;
}

const PATH = /^[A-Za-z0-9_][A-Za-z0-9_=./-]{0,500}$/;

function checkPath(path: string): string {
  if (!PATH.test(path) || path.includes('..')) throw new Error(`Invalid delivery path: ${path}`);
  return path;
}

class DirectoryDestination implements DataDestination {
  private readonly root: string;

  constructor(
    readonly label: string,
    root: string,
  ) {
    this.root = resolve(root);
  }

  async put(path: string, body: Buffer): Promise<void> {
    const target = resolve(join(this.root, ...checkPath(path).split('/')));
    if (!target.startsWith(this.root + sep)) throw new Error(`Invalid delivery path: ${path}`);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(`${target}.partial`, body);
    await rename(`${target}.partial`, target);
  }
}

export interface DestinationOptions {
  /** The client ID of the managed identity to write with, when the host has more than one. */
  azureClientId?: string | undefined;
  env?: NodeJS.ProcessEnv;
  fetch?: typeof fetch;
}

const STORAGE_RESOURCE = 'https://storage.azure.com/';

/**
 * Azure Blob Storage and Data Lake Storage Gen2 over the Blob REST interface, signed in with the host's managed
 * identity: no storage key or shared access signature is configured or held.
 */
class AzureBlobDestination implements DataDestination {
  private token: { value: string; expiresAt: number } | null = null;
  private readonly http: typeof fetch;
  private readonly env: NodeJS.ProcessEnv;

  constructor(
    readonly label: string,
    private readonly opts: DestinationOptions,
  ) {
    this.http = opts.fetch ?? fetch;
    this.env = opts.env ?? process.env;
  }

  private async accessToken(): Promise<string> {
    if (this.token && this.token.expiresAt - Date.now() > 300_000) return this.token.value;
    const endpoint = this.env.IDENTITY_ENDPOINT;
    const header = this.env.IDENTITY_HEADER;
    if (!endpoint || !header)
      throw new Error(
        'No managed identity is available here, so Azure storage cannot be signed in to.',
      );
    const url = new URL(endpoint);
    url.searchParams.set('api-version', '2019-08-01');
    url.searchParams.set('resource', STORAGE_RESOURCE);
    if (this.opts.azureClientId) url.searchParams.set('client_id', this.opts.azureClientId);
    const res = await this.http(url, {
      headers: { 'x-identity-header': header },
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) throw new Error(`The managed identity gave no token (HTTP ${res.status}).`);
    const body = (await res.json()) as { access_token?: string; expires_on?: string | number };
    if (!body.access_token) throw new Error('The managed identity gave no token.');
    this.token = { value: body.access_token, expiresAt: Number(body.expires_on ?? 0) * 1000 };
    return body.access_token;
  }

  async put(path: string, body: Buffer, contentType: string): Promise<void> {
    const res = await this.http(`${this.label}/${checkPath(path)}`, {
      method: 'PUT',
      headers: {
        authorization: `Bearer ${await this.accessToken()}`,
        'x-ms-version': '2023-11-03',
        'x-ms-date': new Date().toUTCString(),
        'x-ms-blob-type': 'BlockBlob',
        'content-type': contentType,
      },
      body: new Uint8Array(body),
      redirect: 'error',
      signal: AbortSignal.timeout(60_000),
    });
    if (res.status !== 201) {
      const code = res.headers.get('x-ms-error-code');
      throw new Error(
        `The data platform's storage refused ${path} (HTTP ${res.status}${code ? `, ${code}` : ''}).`,
      );
    }
  }
}

/** Reads DATA_PLATFORM_URL: file:///a/directory, or https://account.blob.core.windows.net/container[/prefix]. */
export function dataDestination(url: string, opts: DestinationOptions = {}): DataDestination {
  const u = new URL(url);
  if (u.search || u.hash || u.username || u.password)
    throw new Error(
      'The data platform address must not carry a key, token, query or user name: the host signs in with its identity.',
    );
  const label = u.href.replace(/\/+$/, '');
  if (u.protocol === 'file:') return new DirectoryDestination(label, fileURLToPath(u));
  if (u.protocol === 'https:' && u.hostname.endsWith('.blob.core.windows.net')) {
    if (u.pathname.replace(/\//g, '') === '')
      throw new Error('The data platform address must name a storage container.');
    return new AzureBlobDestination(label, opts);
  }
  throw new Error(
    'The data platform address must be a file: directory or an https://….blob.core.windows.net container.',
  );
}

interface PendingRow {
  id: string;
  number: string;
  started_at: Date;
  checks: DataLoad['checks'];
  files: DataLoad['files'];
  rejected: number;
}

async function collect(store: FileStore, key: string): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of store.read(key)) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks);
}

/** Writes one load and then its manifest. A file that no longer matches what was recorded stops the delivery. */
async function deliverOne(
  load: PendingRow,
  store: FileStore,
  destination: DataDestination,
): Promise<void> {
  const date = load.started_at.toISOString().slice(0, 10);
  const name = `load-${String(load.number).padStart(8, '0')}`;
  const base = 'astra/v1';
  await destination.put(
    `${base}/_catalogue/v${DATA_CATALOGUE_VERSION}.json`,
    Buffer.from(
      JSON.stringify({
        version: DATA_CATALOGUE_VERSION,
        entities: DATA_CATALOGUE.map((e) => ({
          ...e,
          fields: e.fields.filter((f) => f.classification === 'business'),
        })),
      }),
    ),
    'application/json',
  );
  const files = [];
  for (const file of load.files) {
    const entity = file.name.replace(/\.ndjson$/, '');
    const folder = entity === 'rejects' ? '_rejects' : entity;
    const path = `${base}/${folder}/load_date=${date}/${name}.ndjson`;
    const body = await collect(store, `data-platform/${load.id}/${file.name}`);
    if (createHash('sha256').update(body).digest('hex') !== file.sha256)
      throw new Error(`${file.name} of load ${load.number} no longer matches its recorded hash.`);
    await destination.put(path, body, 'application/x-ndjson');
    files.push({ entity, path, rows: file.rows, bytes: file.bytes, sha256: file.sha256 });
  }
  await destination.put(
    `${base}/_manifests/${name}.json`,
    Buffer.from(
      JSON.stringify({
        format: DATA_DELIVERY_FORMAT,
        load: Number(load.number),
        loadId: load.id,
        startedAt: load.started_at.toISOString(),
        catalogueVersion: DATA_CATALOGUE_VERSION,
        rejected: load.rejected,
        checks: load.checks,
        files,
      }),
    ),
    'application/json',
  );
}

export interface DataDeliveryResult {
  delivered: number;
  /** The load that could not be delivered; later loads wait for it, so a reader never sees a gap. */
  failed: { load: number; error: string } | null;
  more: boolean;
}

/** Delivers the loads this destination has not received, oldest first, stopping at the first that fails. */
export async function deliverDataLoads(
  pool: Pool,
  ctx: RequestContext,
  store: FileStore,
  destination: DataDestination,
  opts: { limit?: number } = {},
): Promise<DataDeliveryResult> {
  const limit = opts.limit ?? 50;
  const pending = await withTx(pool, ctx, async (tx) => {
    const { rows } = await tx.query<PendingRow>(
      `SELECT l.id, l.number, l.started_at, l.checks, l.files, l.rejected FROM integration.data_loads l
        WHERE NOT EXISTS (SELECT 1 FROM integration.data_deliveries d
                           WHERE d.load_id = l.id AND d.destination = $1 AND d.status = 'delivered')
        ORDER BY l.number LIMIT $2`,
      [destination.label, limit],
    );
    return rows;
  });
  // Each outcome is recorded in its own short transaction: none is held open while files are sent.
  const record = (loadId: string, error: string | null) =>
    withTx(pool, ctx, (tx) =>
      tx.query(
        `INSERT INTO integration.data_deliveries AS d (load_id, destination, status, attempts, delivered_at, last_error)
         VALUES ($1, $2, CASE WHEN $3::text IS NULL THEN 'delivered' ELSE 'failed' END, 1, CASE WHEN $3::text IS NULL THEN now() END, $3)
         ON CONFLICT (load_id, destination) DO UPDATE
           SET status = excluded.status, attempts = d.attempts + 1, delivered_at = excluded.delivered_at,
               last_error = excluded.last_error, updated_at = now()
         WHERE d.status <> 'delivered'`,
        [loadId, destination.label, error],
      ),
    );
  let delivered = 0;
  for (const load of pending) {
    try {
      await deliverOne(load, store, destination);
    } catch (err) {
      const error = (err instanceof Error ? err.message : String(err)).slice(0, 1000);
      await record(load.id, error);
      return { delivered, failed: { load: Number(load.number), error }, more: false };
    }
    await record(load.id, null);
    delivered += 1;
  }
  return { delivered, failed: null, more: pending.length === limit };
}
