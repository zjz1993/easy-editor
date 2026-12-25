import {Extension, type Editor} from '@tiptap/core';
import {Collaboration} from '@tiptap/extension-collaboration';
import {Plugin} from '@tiptap/pm/state';
import {yCursorPlugin, yCursorPluginKey, ySyncPluginKey} from '@tiptap/y-tiptap';
import type {Awareness} from 'y-protocols/awareness';
import {titleKey} from './derive';
import {Initializer} from './seed';
import {cursorBuilder, gatedAwareness, peersOf, profile, selectionBuilder} from './presence';
import {bindTitle} from './title';
import type {UseCollaborationOptions, UseCollaborationResult} from './types';

const owners = new WeakMap<Awareness, Session>();
let sequence = 0;
type Options = UseCollaborationOptions & {canEditTitle?: boolean};

export class Session {
  private editor?: Editor;
  private listening = false;
  private state: UseCollaborationResult;
  private listeners = new Set<() => void>();
  private initializer = new Initializer(
    () => this.options,
    () => (this.writable() && !this.editor?.isDestroyed ? this.editor : undefined),
  );
  private get awareness() {
    return this.options.provider.awareness;
  }
  private get text() {
    return this.options.doc.getText(titleKey);
  }
  private active = () => owners.get(this.awareness) === this;
  private writable = () => this.active() && this.state.canEdit;

  constructor(private options: Options) {
    const {doc, provider, field = 'default', editable = true} = options;
    const session = this;
    const gate = Extension.create({
      name: 'textoryCollab',
      onBeforeCreate() {
        session.editor = this.editor;
        session.initializer.schedule();
      },
      onCreate() {
        if (session.active() && session.editor === this.editor) session.initializer.schedule();
      },
      onDestroy() {
        if (session.editor === this.editor) {
          session.editor = undefined;
          session.stop();
        }
      },
      addProseMirrorPlugins() {
        return [
          new Plugin({
            props: {editable: () => session.state.canEdit, attributes: {class: 'textory-collab-body'}},
            filterTransaction: (tr) => !tr.docChanged || !!tr.getMeta(ySyncPluginKey) || session.writable(),
          }),
          yCursorPlugin(gatedAwareness(provider.awareness, session.writable), {
            awarenessStateFilter: (me, them) => me !== them && session.state.canEdit,
            cursorBuilder,
            selectionBuilder,
          }),
        ];
      },
    });
    this.state = {
      extensions: [
        Collaboration.extend({
          addCommands() {
            const commands = this.parent!();
            // Yjs undo mutates the shared document directly, bypassing PM transaction filters.
            return {
              undo: () => (context) => session.writable() && commands.undo!()(context),
              redo: () => (context) => session.writable() && commands.redo!()(context),
            };
          },
        }).configure({document: doc, provider, field}),
        gate,
      ],
      editorKey: 'textory-collab-' + ++sequence,
      hasSynced: provider.synced,
      canEdit: provider.synced && editable,
      status: provider.synced ? 'synced' : 'connecting',
      peers: [],
      ...this.titleState(),
    };
  }

  getSnapshot = () => this.state;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  private patch(patch: Partial<UseCollaborationResult>) {
    this.state = {...this.state, ...patch};
    this.listeners.forEach((fn) => fn());
  }

  private titleState() {
    return {
      title: this.text.toString(),
      applyTitleInput: bindTitle(
        this.text,
        () => this.writable() && this.options.canEditTitle !== false,
        (pendingTitle) => {
          if (this.state.pendingTitle !== pendingTitle) this.patch({pendingTitle});
        },
      ),
    };
  }

  private titleChanged = () => this.patch(this.titleState());

  private membersChanged = () => {
    if (!this.active()) return;
    const peers = peersOf(this.awareness);
    if (JSON.stringify(peers) !== JSON.stringify(this.state.peers)) this.patch({peers});
    this.initializer.schedule();
  };

  private sync = (payload: unknown) => {
    const synced = typeof payload === 'boolean' ? payload : (payload as {state?: boolean})?.state;
    if (synced) {
      this.patch({hasSynced: true, status: 'synced'});
      this.permission();
    } else if (this.state.status === 'synced') this.patch({status: 'reconnecting'});
  };

  private status = (payload: unknown) => {
    const status = (payload as {status?: string})?.status;
    if (status === 'disconnected') this.patch({status});
    else if (status === 'connecting' || status === 'reconnecting' || status === 'connected') {
      if (status === 'connected' && this.options.provider.synced) this.sync(true);
      else this.patch({status: this.state.hasSynced ? 'reconnecting' : 'connecting'});
    }
  };

  private permission(force = false) {
    if (!this.active()) return;
    const {editable = true, field = 'default', user} = this.options;
    const canEdit = editable && this.state.hasSynced;
    const changed = this.state.canEdit !== canEdit;
    if (changed) this.patch({canEdit});
    if (changed || force) {
      const current = this.awareness.getLocalState() ?? {};
      const lastSelection = {...current.lastSelection};
      delete lastSelection[field];
      this.initializer.withdraw();
      this.awareness.setLocalState({
        ...current,
        user: profile(this.awareness.clientID, user),
        editable: canEdit,
        cursor: null,
        lastSelection,
        seed: false,
      });
      const editor = this.editor;
      if (editor && !editor.isDestroyed) {
        if (editor.options.editable !== canEdit) editor.setEditable(canEdit, false);
        editor.view.dispatch(
          editor.state.tr.setMeta(yCursorPluginKey, {awarenessUpdated: true}).setMeta('addToHistory', false),
        );
      }
    }
    this.initializer.schedule();
  }

  configure(options: Options) {
    const prev = this.options;
    this.options = options;
    if (prev.editable !== options.editable) this.permission();
    if (prev.seedContent !== options.seedContent || prev.seedTitle !== options.seedTitle)
      this.initializer.setSeed();
    if (
      this.active() &&
      (prev.user?.name !== options.user?.name ||
        prev.user?.color !== options.user?.color ||
        prev.user?.avatarUrl !== options.user?.avatarUrl)
    ) {
      this.awareness.setLocalStateField('user', profile(this.awareness.clientID, options.user));
    }
  }

  start = () => {
    const {doc, provider} = this.options;
    if (process.env.NODE_ENV !== 'production' && this.awareness.doc !== doc)
      console.warn('[Textory] provider.awareness.doc differs from doc');
    this.listening = true;
    owners.set(this.awareness, this);
    provider.on('synced', this.sync);
    provider.on('status', this.status);
    this.awareness.on('change', this.membersChanged);
    this.text.observe(this.titleChanged);
    doc.on('update', this.initializer.schedule);
    if (provider.synced && !this.state.hasSynced) this.patch({hasSynced: true, status: 'synced'});
    this.titleChanged();
    this.permission(true);
    this.membersChanged();
    this.initializer.setSeed();
    return this.stop;
  };

  private stop = () => {
    if (!this.listening) return;
    this.listening = false;
    const {doc, provider} = this.options;
    provider.off('synced', this.sync);
    provider.off('status', this.status);
    this.awareness.off('change', this.membersChanged);
    this.text.unobserve(this.titleChanged);
    doc.off('update', this.initializer.schedule);
    if (this.active()) {
      owners.delete(this.awareness);
      this.initializer.withdraw();
      this.awareness.setLocalState(null);
    }
  };
}
