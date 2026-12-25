import {useEffect, useRef, useState, type FC} from 'react';
import {Link, useParams, useSearchParams} from 'react-router-dom';
import {HocuspocusProvider} from '@hocuspocus/provider';
import {Doc} from 'yjs';
import type {Editor} from '@tiptap/core';
import {CollabEditor, buildSeedUpdate, collabDocTitle, type CollabProvider} from '@textory/editor-collab';
import {IntlComponent as intl} from '@textory/editor-common';
import '@textory/editor-collab/style.css';
import '../styles/collab.scss';

function connect(room: string) {
  const doc = new Doc();
  const url = new URL('/collab-ws', window.location.href);
  url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const provider = new HocuspocusProvider({url: url.href, name: room, document: doc});
  // Hocuspocus types also cover configurations where awareness is explicitly disabled.
  if (!provider.awareness) throw Error('Awareness required');
  return {doc, provider: provider as HocuspocusProvider & CollabProvider};
}

type Connection = ReturnType<typeof connect>;

const LiveRoom: FC<{room: string}> = ({room}) => {
  const [query] = useSearchParams();
  const [session, setSession] = useState<Connection>();
  const [name, setName] = useState(() => query.get('name') ?? intl.get('collab.demo.left'));
  const [editable, setEditable] = useState(() => !query.has('readonly'));
  const [offline, setOffline] = useState(false);
  const [synced, setSynced] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const [invalid, setInvalid] = useState(() => query.get('seed') === 'invalid');
  const [seedFailed, setSeedFailed] = useState(false);
  const [copy, setCopy] = useState<string>();
  const [copying, setCopying] = useState(false);
  const editor = useRef<Editor>();
  const copyInFlight = useRef(false);

  useEffect(() => {
    let disposed = false;
    let connection: Connection | undefined;
    // Don't open a socket for StrictMode's discarded effect.
    queueMicrotask(() => {
      if (disposed) return;
      connection = connect(room);
      const {provider} = connection;
      provider.on('synced', () => {
        setSynced(true);
        setUnavailable(false);
      });
      provider.on('disconnect', () => setUnavailable(true));
      setSession(connection);
    });
    return () => {
      disposed = true;
      connection?.provider.destroy();
      connection?.doc.destroy();
    };
  }, [room]);

  async function createCopy() {
    if (copyInFlight.current) return;
    if (!session || !editor.current) return;
    copyInFlight.current = true;
    setCopying(true);
    try {
      const source = editor.current;
      const id = crypto.randomUUID();
      const bytes = buildSeedUpdate(
        {
          title: collabDocTitle(session.doc),
          content: source.isEmpty ? undefined : source.getJSON(),
        },
        source.schema,
      );
      const response = await fetch('/collab-api/docs/' + id + '/seed', {
        method: 'POST',
        headers: {'Content-Type': 'application/octet-stream'},
        body: new Uint8Array(bytes),
      });
      setCopy(response.status === 201 ? id : '');
    } catch {
      setCopy('');
    } finally {
      copyInFlight.current = false;
      setCopying(false);
    }
  }

  function toggleConnection() {
    if (!session) return;
    if (offline) void session.provider.connect();
    else session.provider.disconnect();
    setOffline(!offline);
  }

  const partner = name === intl.get('collab.demo.left') ? 'collab.demo.right' : 'collab.demo.left';
  return (
    <main className="collab-demo collab-live">
      <header>
        <div>
          <h1>{intl.get('collab.live.heading')}</h1>
          <p>{intl.get('collab.live.hint')}</p>
        </div>
        <Link
          to={{search: '?name=' + encodeURIComponent(intl.get(partner))}}
          target="_blank"
          rel="noreferrer"
        >
          {intl.get('collab.live.another')}
        </Link>
        <div className="collab-live__controls">
          <span>
            {intl.get('collab.live.room')} <strong>{room}</strong>
          </span>
          <label>
            {intl.get('collab.live.name')}
            <input value={name} maxLength={32} onChange={(event) => setName(event.target.value)} />
          </label>
          <label>
            <input
              type="checkbox"
              checked={editable}
              onChange={(event) => setEditable(event.target.checked)}
            />
            {intl.get('collab.live.editable')}
          </label>
          <button type="button" disabled={!session} onClick={toggleConnection}>
            {intl.get(offline ? 'collab.live.connect' : 'collab.live.disconnect')}
          </button>
          <button type="button" disabled={!synced || offline || copying} onClick={createCopy}>
            {intl.get('collab.live.copy')}
          </button>
          {copy && <Link to={'/collab/live/' + copy}>{intl.get('collab.live.copied')}</Link>}
          {copy === '' && <span role="alert">{intl.get('collab.live.copyFailed')}</span>}
        </div>
        {unavailable && !offline && <p role="status">{intl.get('collab.live.service')}</p>}
        {seedFailed && (
          <div role="alert">
            {intl.get('collab.live.failed')}
            <button
              type="button"
              onClick={() => {
                setInvalid(false);
                setSeedFailed(false);
              }}
            >
              {intl.get('collab.live.retry')}
            </button>
          </div>
        )}
      </header>
      <section className="collab-live__editor">
        {session && (
          <CollabEditor
            {...session}
            user={{name}}
            editable={editable}
            autoFocus={false}
            onEditorReady={(instance) => {
              editor.current = instance;
            }}
            onSeedError={() => setSeedFailed(true)}
            seedTitle={intl.get('collab.demo.title')}
            seedContent={invalid ? {type: 'invalid'} : intl.get('collab.live.body')}
          />
        )}
      </section>
    </main>
  );
};

const CollabLivePage: FC = () => {
  const {room = ''} = useParams();
  if (!/^[a-zA-Z0-9_-]{1,80}$/.test(room)) return <p role="alert">{intl.get('collab.live.invalid')}</p>;
  return <LiveRoom key={room} room={room} />;
};
export default CollabLivePage;
