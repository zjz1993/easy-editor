// Local, single-process example. Production hosts must authenticate and authorize writes.
import {Server} from '@hocuspocus/server';
import {collabDocTitle, collabDocToJSON, collabDocToText} from '@textory/editor-collab/derive';
import {linkSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import * as Y from 'yjs';

const validName = /^[a-zA-Z0-9_-]{1,80}$/;
const maxSeedSize = 8 * 1024 * 1024;

function readUpdate(file) {
  try {
    return readFileSync(file);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}

// Publish a complete snapshot. link() cannot replace an existing target, even for competing POSTs.
function publish(file, bytes, initial = false) {
  const temp = file + '.' + crypto.randomUUID();
  writeFileSync(temp, bytes, {flag: 'wx', mode: 0o600, flush: true});
  try {
    if (initial) linkSync(temp, file);
    else renameSync(temp, file);
    return true;
  } catch (error) {
    if (initial && error.code === 'EEXIST') return false;
    throw error;
  } finally {
    if (initial) unlinkSync(temp);
  }
}

function localOrigin(request) {
  if (!request.headers.origin) return true;
  try {
    return ['localhost', '127.0.0.1', '[::1]'].includes(new URL(request.headers.origin).hostname);
  } catch {
    return false;
  }
}

async function handleApi({request, response, instance}, fileFor) {
  function reply(status, body) {
    response.writeHead(status, {'Content-Type': 'application/json', 'Cache-Control': 'no-store'});
    response.end(JSON.stringify(body));
  }
  if (!localOrigin(request)) return reply(403, {error: 'local_only'});
  const path = request.url.split('?')[0];
  if (path === '/collab-api/health') return reply(200, {ok: true});
  const match = /^\/collab-api\/docs\/([a-zA-Z0-9_-]{1,80})(\/seed)?$/.exec(path);
  if (!match) return reply(404, {error: 'unknown_route'});
  const [, name, seed] = match;
  const file = fileFor(name);
  const scratch = new Y.Doc();
  try {
    if (!seed && request.method === 'GET') {
      const live = instance.documents.get(name);
      if (!live) {
        const bytes = readUpdate(file);
        if (!bytes) return reply(404, {error: 'not_found'});
        Y.applyUpdate(scratch, bytes);
      }
      const doc = live ?? scratch;
      return reply(200, {
        title: collabDocTitle(doc),
        json: collabDocToJSON(doc),
        text: collabDocToText(doc),
        initialized: doc.getMap('textory').get('initialized') === true,
      });
    }
    if (!seed || request.method !== 'POST') return reply(405, {error: 'method'});
    if (request.headers['content-type'] !== 'application/octet-stream')
      return reply(415, {error: 'binary_required'});
    const chunks = [];
    let size = 0;
    for await (const chunk of request) {
      size += chunk.length;
      if (size > maxSeedSize) return reply(413, {error: 'too_large'});
      chunks.push(chunk);
    }
    try {
      Y.applyUpdate(scratch, Buffer.concat(chunks));
      if (
        scratch.getMap('textory').get('initialized') !== true ||
        scratch.store.pendingStructs ||
        scratch.store.pendingDs
      )
        throw Error('Incomplete update');
      collabDocToJSON(scratch);
      collabDocTitle(scratch);
    } catch {
      return reply(400, {error: 'invalid_seed'});
    }
    // Check after reading the body. No await between the room check and exclusive publication.
    if (
      instance.loadingDocuments.has(name) ||
      instance.documents.has(name) ||
      instance.unloadingDocuments.has(name) ||
      !publish(file, Y.encodeStateAsUpdate(scratch), true)
    ) {
      return reply(409, {error: 'already_exists'});
    }
    return reply(201, {created: true});
  } finally {
    scratch.destroy();
  }
}

export function createServer({directory, port = 12365, stopOnSignals = false}) {
  mkdirSync(directory, {recursive: true});
  function fileFor(name) {
    if (!validName.test(name)) throw Error('Invalid room name');
    // A hex filename also distinguishes case on case-insensitive filesystems.
    return join(directory, Buffer.from(name).toString('hex') + '.yjs');
  }
  return new Server({
    address: '127.0.0.1',
    port,
    stopOnSignals,
    quiet: true,
    debounce: 250,
    maxDebounce: 1500,
    async onUpgrade({request, socket}) {
      if (!localOrigin(request) || request.url.split('?')[0] !== '/collab-ws') {
        socket.destroy();
        throw null; // Stop Hocuspocus from handling the upgrade.
      }
    },
    async onRequest(payload) {
      try {
        await handleApi(payload, fileFor);
      } catch (error) {
        console.error(error);
        if (!payload.response.headersSent) payload.response.writeHead(500);
        payload.response.end();
      }
      throw null; // The response is complete. Skip Hocuspocus's default welcome page.
    },
    async onLoadDocument({documentName}) {
      return readUpdate(fileFor(documentName));
    },
    async onStoreDocument({documentName, document}) {
      publish(fileFor(documentName), Y.encodeStateAsUpdate(document));
    },
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const directory = process.env.COLLAB_DATA_DIR ?? fileURLToPath(new URL('./.data/', import.meta.url));
  const server = createServer({
    directory,
    port: Number(process.env.COLLAB_PORT ?? 12365),
    stopOnSignals: true,
  });
  await server.listen();
  console.log('Textory collaboration', server.webSocketURL + '/collab-ws', directory);
}
