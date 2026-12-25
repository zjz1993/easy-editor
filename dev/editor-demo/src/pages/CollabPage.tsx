import {useEffect, useState, type FC} from 'react';
import {Link} from 'react-router-dom';
import {CollabEditor} from '@textory/editor-collab';
import {IntlComponent as intl} from '@textory/editor-common';
import {createPeer, link} from '../utils/localPeers';
import '@textory/editor-collab/style.css';
import '../styles/collab.scss';

const CollabPage: FC = () => {
  const [editable, setEditable] = useState(true);
  const [pair, setPair] = useState<ReturnType<typeof createPeer>[]>();
  useEffect(() => {
    const left = createPeer();
    const right = createPeer();
    link(left, right);
    setPair([left, right]);
    return () => {
      left.doc.destroy();
      right.doc.destroy();
    };
  }, []);
  return (
    <main className="collab-demo">
      <header>
        <div>
          <h1>{intl.get('collab.demo.heading')}</h1>
          <p>{intl.get('collab.demo.hint')}</p>
          {import.meta.env.DEV && <Link to="/collab/live/demo">{intl.get('collab.live.open')}</Link>}
        </div>
        <label>
          <input type="checkbox" checked={editable} onChange={(e) => setEditable(e.target.checked)} />
          {intl.get('collab.demo.grant')}
        </label>
      </header>
      <div className="collab-demo__pair">
        {pair?.map(({doc, provider}, index) => (
          <section key={doc.guid}>
            <CollabEditor
              doc={doc}
              provider={provider}
              autoFocus={false}
              user={{
                name: intl.get(index ? 'collab.demo.right' : 'collab.demo.left'),
                color: getComputedStyle(document.documentElement)
                  .getPropertyValue('--textory-peer-' + index)
                  .trim(),
              }}
              editable={!index || editable}
              features={{outline: false}}
              seedTitle={index ? undefined : intl.get('collab.demo.title')}
              seedContent={index ? undefined : intl.get('collab.demo.body')}
            />
          </section>
        ))}
      </div>
    </main>
  );
};

export default CollabPage;
