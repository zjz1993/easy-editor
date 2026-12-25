import {lazy, StrictMode, Suspense, useState, type FC, type FormEvent} from 'react';
import {createRoot} from 'react-dom/client';
import {initIntl, IntlComponent as intl} from '@textory/editor-common';
import {api, errorKey, type DocumentInfo, type User} from './api';
import './style.scss';

initIntl();
document.title = intl.get('shared.space');
const Room = lazy(() => import('./Room'));
const root = createRoot(document.getElementById('root')!);
const brand = <span className="brand"><i aria-hidden="true" />{intl.get('shared.brand')}</span>;
const loading = <p className="loading" role="status">{intl.get('shared.loading')}</p>;

const Auth: FC = () => {
  const [register, setRegister] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const label = intl.get(register ? 'shared.register' : 'shared.login');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    try {
      await api('auth/' + (register ? 'register' : 'login'), values);
      location.reload();
    } catch (cause) {
      setError(errorKey(cause, true));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth">
      <section>
        {brand}
        <h1>{label}</h1>
        <form onSubmit={submit}>
          <label>{intl.get('shared.username')}
            <input name="username" required minLength={2} maxLength={24} autoComplete="username" />
          </label>
          <label>{intl.get('shared.password')}
            <input name="password" type="password" required minLength={8}
              autoComplete={register ? 'new-password' : 'current-password'} />
          </label>
          {register && <small>{intl.get('shared.rule')}</small>}
          {error && <p className="problem" role="alert">{intl.get(error)}</p>}
          <button className="action" type="submit" disabled={busy}>{label}</button>
        </form>
        <button type="button" className="link" disabled={busy}
          onClick={() => { setRegister(!register); setError(''); }}>
          {intl.get(register ? 'shared.signin' : 'shared.signup')}
        </button>
      </section>
    </main>
  );
};

interface ListProps {documents: DocumentInfo[]}
const List: FC<ListProps> = ({documents}) => {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function create() {
    setBusy(true);
    try {
      const doc = await api<DocumentInfo>('documents', {});
      location.assign('/documents/' + doc.id);
    } catch (cause) {
      if (errorKey(cause) === 'shared.expired') location.reload();
      setError(errorKey(cause));
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="library">
      <div className="heading">
        <h1>{intl.get('shared.space')}</h1>
        <button type="button" className="action" disabled={busy} onClick={create}>
          <span aria-hidden="true">＋</span>{intl.get('shared.create')}
        </button>
      </div>
      <p>{intl.get('shared.subtitle')}</p>
      {error && <p className="problem" role="alert">{intl.get(error)}</p>}
      <ul>
        {documents.map(doc => (
          <li key={doc.id}>
            <a href={'/documents/' + doc.id}>
              <i aria-hidden="true" />
              <strong>{doc.title.trim() || intl.get('shared.untitled')}</strong>
              <time dateTime={doc.updatedAt}>{new Date(doc.updatedAt).toLocaleString('zh-CN')}</time>
            </a>
          </li>
        ))}
      </ul>
      {!documents.length && <p className="empty">{intl.get('shared.empty')}</p>}
    </main>
  );
};

interface PageProps {user: User; doc?: DocumentInfo; documents?: DocumentInfo[]; error?: string}
const Page: FC<PageProps> = ({user, doc, documents, error}) => {
  const [logoutError, setLogoutError] = useState('');
  const problem = logoutError || error;
  async function logout() {
    try {
      await api('auth/logout', {});
      location.replace('/');
    } catch (cause) {
      setLogoutError(errorKey(cause));
    }
  }
  return (
    <>
      <header className="top">
        {brand}
        {!documents && <a href="/">{intl.get('shared.back')}</a>}
        <strong>{user.username}</strong>
        <button type="button" className="link" onClick={logout}>{intl.get('shared.logout')}</button>
      </header>
      {problem && <p role="alert" className="problem">{intl.get(problem)}</p>}
      {documents && <List documents={documents} />}
      {doc && <Suspense fallback={loading}><Room key={doc.id} id={doc.id} user={user} /></Suspense>}
    </>
  );
};

// A full navigation per document keeps the socket lifetime identical to the page lifetime.
async function loadPage() {
  let user: User | undefined;
  try {
    user = await api<User | undefined>('me');
    if (!user) return <Auth />;
    if (location.pathname === '/') return <Page user={user} documents={await api<DocumentInfo[]>('documents')} />;
    if (!/^\/documents\/[\da-f-]{36}$/.test(location.pathname)) return <Page user={user} error="shared.missing" />;
    return <Page user={user} doc={await api<DocumentInfo>(location.pathname.slice(1))} />;
  } catch (cause) {
    const key = errorKey(cause);
    if (key === 'shared.expired') return <Auth />;
    return user ? <Page user={user} error={key} /> : <p role="alert" className="problem">{intl.get(key)}</p>;
  }
}

root.render(loading);
void loadPage().then(page => root.render(<StrictMode>{page}</StrictMode>));
