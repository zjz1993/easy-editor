import {forwardRef, memo, useLayoutEffect, useState, useSyncExternalStore} from 'react';
import Editor, {type EditorRef} from '@textory/editor';
import {IntlComponent as intl} from '@textory/editor-common';
import {Session} from './session';
import type {CollabEditorProps, UseCollaborationOptions, UseCollaborationResult} from './types';

function useSession(options: UseCollaborationOptions & {canEditTitle?: boolean}) {
  const {doc, field = 'default', provider} = options;
  const [identity, setIdentity] = useState(() => ({doc, field, provider, session: new Session(options)}));
  if (doc !== identity.doc || field !== identity.field || provider !== identity.provider) {
    if (process.env.NODE_ENV !== 'production')
      console.warn('[Textory] Collaboration identity changed. Remount Editor with key={collab.editorKey}.');
    setIdentity({doc, field, provider, session: new Session(options)});
  }
  const {session} = identity;
  useLayoutEffect(() => session.start(), [session]);
  useLayoutEffect(() => session.configure(options), [session, options]);
  return useSyncExternalStore(session.subscribe, session.getSnapshot);
}

export function useCollaboration(options: UseCollaborationOptions): UseCollaborationResult {
  return useSession(options);
}

export const PresenceBar = memo(function PresenceBar({
  peers,
  status,
}: Pick<UseCollaborationResult, 'peers' | 'status'>) {
  return (
    <div className="textory-presence">
      <ul aria-label={intl.get('collab.user.online')}>
        {peers.slice(0, 5).map(({user, clientId, canEdit}) => (
          <li key={clientId} title={user.name} style={{backgroundColor: user.color}}>
            {user.avatarUrl ? <img alt={user.name} src={user.avatarUrl} /> : Array.from(user.name)[0]}
            {!canEdit && <small>{intl.get('collab.user.readonly')}</small>}
          </li>
        ))}
        {peers.length > 5 && <li>+{peers.length - 5}</li>}
      </ul>
      <span role="status" data-status={status}>
        {intl.get('collab.status.' + status)}
      </span>
    </div>
  );
});

export const CollabEditor = forwardRef<EditorRef, CollabEditorProps>(function CollabEditor(
  {
    presence = true,
    doc,
    provider,
    user,
    field,
    editable,
    seedContent,
    seedTitle,
    transformContent,
    onSeedError,
    titleProps,
    ...props
  },
  ref,
) {
  const collab = useSession({
    doc,
    provider,
    user,
    field,
    editable,
    seedContent,
    seedTitle,
    onSeedError,
    transformContent,
    canEditTitle: titleProps?.canEditTitle,
  });
  return (
    <>
      {presence && <PresenceBar peers={collab.peers} status={collab.status} />}
      {collab.pendingTitle !== undefined && (
        <label role="alert">
          {intl.get('collab.title.retry')}
          <textarea readOnly value={collab.pendingTitle} />
        </label>
      )}
      <Editor
        {...props}
        key={collab.editorKey}
        ref={ref}
        editable={collab.canEdit}
        extensions={collab.extensions}
        title={collab.title}
        titleProps={{
          ...titleProps,
          canEditTitle: collab.canEdit && titleProps?.canEditTitle !== false,
          onTitleInput(value, before) {
            collab.applyTitleInput(value, before);
            titleProps?.onTitleInput?.(value, before);
          },
        }}
      />
    </>
  );
});
