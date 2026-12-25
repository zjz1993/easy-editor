import type {JSONContent} from '@tiptap/core';
import {yDocToProsemirrorJSON} from '@tiptap/y-tiptap';
import type {Doc} from 'yjs';

export const titleKey = 'textory:title';
export function collabDocTitle(doc: Doc): string {
  return doc.getText(titleKey).toString();
}

export function collabDocToJSON(doc: Doc, field = 'default'): JSONContent {
  return yDocToProsemirrorJSON(doc, field) as JSONContent;
}

function textOf(node: JSONContent): string {
  return node.text ?? node.content?.map(textOf).join('') ?? '';
}

export function collabDocToText(doc: Doc, field = 'default'): string {
  return collabDocToJSON(doc, field).content?.map(textOf).join('\n\n') ?? '';
}
