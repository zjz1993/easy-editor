import {useEffect, useState, type FC} from 'react';
import {CollabEditor} from '@textory/editor-collab';
import {IntlComponent as intl} from '@textory/editor-common';
import '@textory/editor/theme/normal.css';
import '@textory/editor-collab/style.css';
import {SpringProvider} from './provider';
import type {User} from './api';

interface RoomProps {
  id: string;
  user: User;
}

const Room: FC<RoomProps> = ({id, user}) => {
  const [provider, setProvider] = useState<SpringProvider>();
  const [notice, setNotice] = useState('');
  useEffect(() => {
    let active = true;
    let connection: SpringProvider | undefined;
    queueMicrotask(() => {
      if (!active) return;
      connection = new SpringProvider(id, setNotice);
      setProvider(connection);
    });
    return () => {
      active = false;
      connection?.destroy();
    };
  }, [id]);

  return (
    <main className="room">
      {notice && <p className="problem" role="alert">{intl.get(notice)}</p>}
      {provider && (
        <CollabEditor
          doc={provider.doc}
          provider={provider}
          user={{name: user.username}}
          editable={!notice || notice === 'shared.pending'}
          autoFocus={false}
          features={{fileUpload: false, videoUpload: false, importWord: false}}
          titleProps={{showTitle: true, titlePlaceholder: intl.get('shared.untitled')}}
        />
      )}
    </main>
  );
};

export default Room;
