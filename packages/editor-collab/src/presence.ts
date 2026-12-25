import {initIntl, IntlComponent as intl} from '@textory/editor-common';
import type {Awareness} from 'y-protocols/awareness';
import type {CollabPeer, CollabUser} from './types';

initIntl();

function colorFor(id: number, color?: string) {
  if (color && /^#[0-9a-f]{6}$/i.test(color)) return color;
  const palette = getComputedStyle(document.documentElement)
    .getPropertyValue('--textory-peer-' + (id % 6))
    .trim();
  if (/^#[0-9a-f]{6}$/i.test(palette)) return palette;
  // The CSS may still be loading when the provider connects.
  return '#' + (((id * 2654435761) & 0x777777) + 0x303030).toString(16);
}

export function profile(id: number, user?: CollabUser): CollabUser {
  const name = (typeof user?.name === 'string' && user.name) || intl.get('collab.user.anonymous');
  return {name, avatarUrl: user?.avatarUrl, color: colorFor(id, user?.color)};
}

export function peersOf(awareness: Awareness): CollabPeer[] {
  const peers = Array.from(awareness.getStates(), ([clientId, state]) => ({
    clientId,
    user: profile(clientId, state.user),
    isCurrentUser: clientId === awareness.clientID,
    canEdit: !!state.editable,
  }));
  return peers.sort((a, b) => Number(b.isCurrentUser) - Number(a.isCurrentUser) || a.clientId - b.clientId);
}

export function gatedAwareness(source: Awareness, canPublish: () => boolean): Awareness {
  // Only yCursorPlugin receives this adapter. Never replace methods on the provider.
  return Object.assign(Object.create(source), {
    getStates: source.getStates.bind(source),
    getLocalState: source.getLocalState.bind(source),
    on: source.on.bind(source),
    off: source.off.bind(source),
    setLocalState(state: ReturnType<Awareness['getLocalState']>) {
      if (canPublish()) source.setLocalState(state);
    },
    setLocalStateField(field: string, value: unknown) {
      if (canPublish()) source.setLocalStateField(field, value);
    },
  });
}

export function cursorBuilder(user: CollabUser, id: number) {
  const caret = document.createElement('span');
  const label = document.createElement('span');
  caret.className = 'textory-collab-caret';
  caret.style.setProperty('--peer', colorFor(id, user.color));
  label.className = 'textory-collab-caret__label';
  label.append(document.createTextNode(user.name));
  caret.append('\u2060', label, '\u2060');
  return caret;
}

export function selectionBuilder(user: CollabUser, id: number) {
  return {class: 'textory-collab-selection', style: '--peer:' + colorFor(id, user.color)};
}
