import * as Y from 'yjs';

// Relative positions alone collapse when a remote UndoManager restores text as
// new Yjs items. An opaque format attribute survives undo, unlike an item ID.
export function insertTitle(text: Y.Text, index: number, value: string) {
  const id = crypto.randomUUID();
  text.applyDelta(
    [
      ...(index ? [{retain: index}] : []),
      ...Array.from(value, (insert, i) => ({insert, attributes: {textoryChar: id + '/' + i}})),
    ],
    {sanitize: false},
  );
}

function identities(text: Y.Text) {
  const at = new Map<number, string>();
  const positions = new Map<string, number>();
  let index = 0;
  for (const part of text.toDelta()) {
    const id = part.attributes?.textoryChar;
    if (typeof id === 'string') {
      at.set(index, id);
      // Plain inserts by other clients may inherit adjacent formatting.
      positions.set(id, positions.has(id) || Array.from(part.insert).length !== 1 ? -1 : index);
    }
    index += part.insert.length;
  }
  return {at, positions};
}

function anchors(text: Y.Text, value: string, offset = 0) {
  const {at} = identities(text);
  return Array.from(value, (char) => {
    const id = at.get(offset);
    const start = Y.createRelativePositionFromTypeIndex(text, offset, 0);
    offset += char.length;
    const end = Y.createRelativePositionFromTypeIndex(text, offset, -1);
    return {char, id, start, end};
  });
}

type Anchors = ReturnType<typeof anchors>;

function differences(before: Anchors, after: string) {
  const chars = Array.from(after);
  const limit = Math.min(chars.length, before.length);
  let prefix = 0;
  let suffix = 0;
  while (prefix < limit && before[prefix].char === chars[prefix]) prefix++;
  while (suffix < limit && before[before.length - 1 - suffix].char === chars[chars.length - 1 - suffix])
    suffix++;
  const keep = Math.min(prefix + suffix, limit);
  return {first: keep - suffix, last: prefix, remove: before.length - keep, add: chars.length - keep, chars};
}

// Each callback belongs to one displayed version. Remote observers create new callbacks,
// while consecutive inputs before the next React commit advance this one synchronously.
export function bindTitle(text: Y.Text, allowed: () => boolean, pending: (draft?: string) => void) {
  let displayed = text.toString();
  let previous = anchors(text, displayed);
  const tail = Y.createRelativePositionFromTypeIndex(text, text.length, 0);

  function locate(anchor: Y.RelativePosition) {
    const point = Y.createAbsolutePositionFromRelativePosition(anchor, text.doc!);
    return point?.type === text ? point.index : -1;
  }

  return (value: string, before: string) => {
    if (!allowed()) return;
    if (before !== displayed) return pending(value);
    if (before === value) return;
    const diff = differences(previous, value);
    const current = text.toString();
    const {positions} = identities(text);
    function span(item: Anchors[number]) {
      const start = locate(item.start);
      const end = locate(item.end);
      if (start < 0 || end < start) return;
      if (start !== end || !item.id) return {start, end};
      const restored = positions.get(item.id);
      if (restored === undefined) return {start, end};
      if (restored < 0) return;
      return {start: restored, end: restored + item.char.length};
    }
    function plan(from: number) {
      const to = from + diff.remove;
      const insert = diff.chars.slice(from, from + diff.add).join('');
      const index = previous[from] ? span(previous[from])?.start : locate(tail);
      if (index === undefined || index < 0) return;
      const ranges: {start: number; end: number}[] = [];
      for (let i = from; i < to; i++) {
        const range = span(previous[i]);
        if (!range) return;
        const {start, end} = range;
        const {char} = previous[i];
        if (start === end) continue;
        const last = ranges[ranges.length - 1];
        if (start < (last?.end ?? index) || current.slice(start, end) !== char) return;
        if (last?.end === start) last.end = end;
        else ranges.push({start, end});
      }
      let result = current;
      ranges.reverse();
      for (const {start, end} of ranges) result = result.slice(0, start) + result.slice(end);
      result = result.slice(0, index) + insert + result.slice(index);
      return {ranges, index, insert, result};
    }

    const edit = plan(diff.last);
    if (!edit) return pending(value);
    for (let i = diff.first; i < diff.last; i++) {
      if (plan(i)?.result !== edit.result) return pending(value);
    }
    text.doc!.transact(() => {
      for (const {start, end} of edit.ranges) text.delete(start, end - start);
      if (edit.insert) insertTitle(text, edit.index, edit.insert);
      previous = [
        ...previous.slice(0, diff.last),
        ...anchors(text, edit.insert, edit.index),
        ...previous.slice(diff.last + diff.remove),
      ];
      displayed = value;
    }, 'textory-title');
    pending();
  };
}
