import { IntlComponent as intl } from '@textory/editor-common';
import { Link } from 'react-router-dom';
import type { FC } from 'react';

const Nav: FC = () => {
  return (
    <nav className="intro-nav">
      <div className="intro-nav__brand">
        <span className="intro-nav__logo">EE</span>
        <span>Textory</span>
      </div>
      <div className="intro-nav__links">
        <a href="#features">特性</a>
        <a href="#demo">演示</a>
        <a href="#quickstart">{intl.get('collab.home.start')}</a>
        <a href="#architecture">架构</a>
        <Link className="intro-nav__link" to="/docs">
          文档
        </Link>
        <Link className="intro-nav__link" to="/playground">
          演练场
        </Link>
        <Link className="intro-nav__tag" to="/collab">
          {intl.get('collab.home.nav')}
        </Link>
      </div>
    </nav>
  );
};

export default Nav;
