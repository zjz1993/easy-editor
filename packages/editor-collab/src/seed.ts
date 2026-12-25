import {createNodeFromContent, type Editor, type JSONContent} from '@tiptap/core';
import {Node, type Schema} from '@tiptap/pm/model';
import {prosemirrorToYXmlFragment} from '@tiptap/y-tiptap';
import * as Y from 'yjs';
import {insertTitle} from './title';
import {titleKey} from './derive';
import type {UseCollaborationOptions} from './types';

interface SeedOptions {
  field?: string;
  idAttribute?: string;
  generateId?: ((context: {node: Node; pos: number}) => string) | null;
  transformContent?: UseCollaborationOptions['transformContent'];
}

function defaultParagraph(schema: Schema, attrs: Record<string, unknown>, id: string) {
  const defaults = schema.nodes.paragraph?.create().attrs;
  return (
    defaults &&
    Object.keys(attrs).every(
      (key) => key === id || (Object.hasOwnProperty.call(defaults, key) && attrs[key] === defaults[key]),
    )
  );
}

export function isBlank(doc: Y.Doc, schema: Schema, field: string, id = 'id') {
  return (
    !doc.getText(titleKey).length &&
    doc
      .getXmlFragment(field)
      .toArray()
      .every(
        (child) =>
          child instanceof Y.XmlElement &&
          child.nodeName === 'paragraph' &&
          !child.length &&
          defaultParagraph(schema, child.getAttributes(), id),
      )
  );
}

export function buildSeedUpdate(
  seed: {content?: string | JSONContent; title?: string},
  schema: Schema,
  {
    field = 'default',
    idAttribute = 'id',
    generateId = () => crypto.randomUUID(),
    transformContent,
  }: SeedOptions = {},
): Uint8Array {
  const temp = new Y.Doc();
  try {
    if (seed.content !== undefined) {
      const content =
        typeof seed.content === 'object' && transformContent ? transformContent(seed.content) : seed.content;
      const root = createNodeFromContent(content, schema, {slice: false, errorOnInvalidContent: true});
      if (!(root instanceof Node) || root.type !== schema.topNodeType) throw Error('Invalid seed root');
      root.check();
      if (
        root.children.every(
          (n) =>
            n.type.name === 'paragraph' && !n.childCount && defaultParagraph(schema, n.attrs, idAttribute),
        )
      )
        throw Error('Empty seed content');
      if (generateId) {
        // Replace attributes on a fresh JSON tree. Default Node.attrs can be shared by the schema.
        const json = root.toJSON() as JSONContent;
        const visit = (node: Node, target: JSONContent, offset: number) => {
          node.forEach((child, pos, index) => {
            if (child.isText) return;
            const next = target.content![index];
            if (!child.attrs[idAttribute] && idAttribute in child.attrs) {
              const id = generateId({node: child, pos: offset + pos});
              if (!id) throw Error('Invalid generated ID');
              next.attrs = {...next.attrs, [idAttribute]: id};
            }
            visit(child, next, offset + pos + 1);
          });
        };
        visit(root, json, 0);
        prosemirrorToYXmlFragment(schema.nodeFromJSON(json), temp.getXmlFragment(field));
      } else {
        prosemirrorToYXmlFragment(root, temp.getXmlFragment(field));
      }
    }
    if (seed.title) insertTitle(temp.getText(titleKey), 0, seed.title);
    temp.getMap('textory').set('initialized', true);
    return Y.encodeStateAsUpdate(temp);
  } finally {
    temp.destroy();
  }
}

export class Initializer {
  private failed?: string;
  private version?: string;
  private pending = false;
  private candidate = false;

  constructor(private current: () => UseCollaborationOptions, private ready: () => Editor | undefined) {}

  private get initialized() {
    return this.current().doc.getMap('textory').get('initialized') === true;
  }

  setSeed() {
    const {seedContent, seedTitle} = this.current();
    const version = JSON.stringify([seedContent, seedTitle]);
    if (this.version === version) return;
    if (this.version && this.initialized) console.warn('[Textory] Seed ignored after initialization');
    this.version = version;
    this.failed = undefined;
    this.schedule();
  }

  schedule = () => {
    if (this.pending || !this.ready() || (this.initialized && !this.candidate)) return;
    this.pending = true;
    queueMicrotask(() => {
      this.pending = false;
      this.resolve();
    });
  };

  withdraw() {
    this.candidate = false;
  }

  private declare(value: boolean) {
    if (value === this.candidate) return;
    this.candidate = value;
    this.current().provider.awareness.setLocalStateField('seed', value);
  }

  private elected() {
    const {awareness} = this.current().provider;
    for (const [id, state] of awareness.getStates()) {
      if (id < awareness.clientID && state.editable && state.seed) return false;
    }
    return true;
  }

  private resolve() {
    const editor = this.ready();
    if (!editor) return;
    if (this.initialized) return this.declare(false);
    const {doc, field = 'default', seedContent, seedTitle, transformContent, onSeedError} = this.current();
    const unique = editor.extensionManager.extensions.find((ext) => ext.name === 'uniqueID')?.options;
    const blank = () => isBlank(doc, editor.schema, field, unique?.attributeName);
    if (!blank()) {
      this.declare(false);
      doc.getMap('textory').set('initialized', true);
      return;
    }
    const version = this.version;
    if (version === this.failed || (seedContent === undefined && seedTitle === undefined)) {
      return this.declare(false);
    }
    if (!this.candidate) {
      // Allow all peers discovered in this event turn to announce eligibility first.
      this.declare(true);
      return this.schedule();
    }
    if (!this.elected()) return;
    let update: Uint8Array;
    try {
      update = buildSeedUpdate({content: seedContent, title: seedTitle}, editor.schema, {
        field,
        transformContent,
        idAttribute: unique?.attributeName,
        generateId: unique?.generateID ?? null,
      });
    } catch (error) {
      this.failed = version;
      this.declare(false);
      console.warn('[Textory] Invalid collaboration seed', error);
      onSeedError?.(error instanceof Error ? error : Error(String(error)));
      return;
    }
    if (
      editor !== this.ready() ||
      version !== this.version ||
      this.initialized ||
      !blank() ||
      !this.elected()
    ) {
      return this.schedule();
    }
    const body = doc.getXmlFragment(field);
    doc.transact(() => {
      if (body.length) body.delete(0, body.length);
      Y.applyUpdate(doc, update);
    }, 'textory-collab-seed');
    this.declare(false);
  }
}
