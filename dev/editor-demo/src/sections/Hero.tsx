import { IntlComponent as intl } from '@textory/editor-common';
import type { FC } from 'react';
import { Link } from 'react-router-dom';
import { STATS } from '../data/features';

const CollaborationPreview: FC = () => {
  const left = intl.get('collab.demo.left');
  const right = intl.get('collab.demo.right');
  return (
    <figure className="intro-preview">
      <figcaption>
        <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round">
          <path d="M5 3h9l5 5v13H5zM14 3v5h5M8 12h8m-8 4h5" />
        </svg>
        {intl.get('collab.home.example')}
        <span className="intro-preview__avatars" aria-hidden="true">
          <span>{left.slice(0, 1)}</span>
          <span>{right.slice(0, 1)}</span>
        </span>
      </figcaption>
      <div className="intro-preview__body">
        <strong>{intl.get('collab.demo.title')}</strong>
        <ul>
          <li>{intl.get('collab.home.done')}</li>
          <li>
            {intl.get('collab.home.review')}
            <mark>{intl.get('collab.home.design')}<span>{left}</span></mark>
          </li>
          <li>
            {intl.get('collab.home.confirm')}
            <mark>{intl.get('collab.home.release')}<span>{right}</span></mark>
          </li>
        </ul>
      </div>
    </figure>
  );
};

const Hero: FC = () => (
  <header className="intro-hero">
    <div className="intro-hero__main">
      <div>
        <p className="intro-hero__eyebrow">{intl.get('collab.home.product')}</p>
        <h1>{intl.get('collab.home.heading')}</h1>
        <p className="intro-hero__subtitle">{intl.get('collab.home.description')}</p>
        <p className="intro-hero__hint">{intl.get('collab.home.hint')}</p>
        <div className="intro-hero__cta">
          <Link className="intro-hero__btn intro-hero__btn--primary" to="/collab">
            {intl.get('collab.home.try')}
            <svg aria-hidden="true" width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 10h14m-6-6 6 6-6 6" />
            </svg>
          </Link>
          <a className="intro-hero__btn" href="#demo">{intl.get('collab.home.solo')}</a>
          <a href="#quickstart">{intl.get('collab.home.start')}</a>
        </div>
        {import.meta.env.DEV && (
          <p className="intro-hero__live">
            <Link to="/collab/live/demo">{intl.get('collab.home.live')}</Link>
            {intl.get('collab.home.liveHint')}
          </p>
        )}
      </div>
      <CollaborationPreview />
    </div>
    <div className="intro-hero__stats">
      {STATS.map(({ label, value }) => (
        <div key={label}>
          <strong>{value}</strong>
          {label}
        </div>
      ))}
    </div>
  </header>
);

export default Hero;
