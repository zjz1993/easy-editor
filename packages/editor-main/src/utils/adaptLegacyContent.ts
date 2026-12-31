import type {JSONContent} from '@tiptap/core';

/**
 * 旧编辑器（@digit-fe/digit-editor-new）JSON → 本编辑器 schema 的兼容层。
 *
 * 旧编辑器的节点名是 snake_case（quote / hard_break / check_list / table_row …），
 * mark 用 underlined，段落对齐写在 attrs.align；本编辑器的 schema 是 Tiptap 风格
 * （blockquote / hardBreak / checkList / tableRow / underline / textAlign）。
 * 名字对不上时 ProseMirror 的 Node.fromJSON 会直接抛错，Tiptap 的 setContent
 * 捕获后把整篇文档替换成空段落——内容静默丢失，这是历史数据迁移的硬阻断。
 *
 * 设计约束：
 * - 「无改动返回原引用」：深遍历后没动过任何节点就不新建对象，
 *   useTiptapWithSync 里的 isEqual 引用比较因此还能短路（见 P3-1）。
 * - 不做善意修正：只换名字 / 换键，不猜测内容；表外的类型原样保留，
 *   让 schema 校验去报告。
 * - HTML 字符串不经过这里（parseHTML 路径由各扩展自己兼容）。
 */

/** 旧节点名 → 本编辑器节点名 */
const NODE_NAME_MAP: Record<string, string> = {
  quote: 'blockquote',
  hard_break: 'hardBreak',
  unordered_list: 'unorderedList',
  ordered_list: 'orderedList',
  check_list: 'checkList',
  check_item: 'checkListItem',
  table_row: 'tableRow',
  table_cell: 'tableCell',
  table_header: 'tableHeader',
};

/**
 * 列表项按父节点决定去留：unorderedList（本编辑器自定义列表体系，BLOCK_TYPES.LI）
 * 的 content 要 list_item，原样保留；其余列表（StarterKit 的 orderedList/bulletList，
 * content 要 listItem）下的 list_item 转成 listItem。schema 不动，只转换旧数据。
 */
const LIST_ITEM_PARENTS_KEEP = new Set(['unorderedList']);

/** 旧 mark 名 → 本编辑器 mark 名（只换名不动 attrs） */
const MARK_NAME_MAP: Record<string, string> = {
  underlined: 'underline',
};

/** 旧段落对齐键 → TextAlign 扩展的键 */
const ATTR_NAME_MAP: Record<string, string> = {
  align: 'textAlign',
};

interface AdaptResult {
  node: JSONContent;
  changed: boolean;
}

function adaptMarks(marks: unknown): AdaptResult | null {
  if (!Array.isArray(marks) || !marks.length) return null;
  let changed = false;
  const out = marks.map(mark => {
    if (!isJsonNode(mark)) return mark;
    const attrs = isJsonNode(mark.attrs) ? mark.attrs : undefined;
    // 旧编辑器的下划线 mark 叫 underlined
    if (typeof mark.type === 'string' && MARK_NAME_MAP[mark.type]) {
      changed = true;
      return {...mark, type: MARK_NAME_MAP[mark.type]};
    }
    // 旧编辑器的字体颜色是独立 color mark；本编辑器是 textStyle.attrs.color
    if (mark.type === 'color' && attrs && typeof attrs.color === 'string') {
      changed = true;
      return {type: 'textStyle', attrs: {color: attrs.color}};
    }
    // 旧编辑器的链接地址在 attrs.link；本编辑器是 attrs.href。
    // （CustomLink 的 parseHTML 兼容只覆盖 HTML 路径，JSON 路径在这里转换）
    if (mark.type === 'link' && attrs && typeof attrs.link === 'string' && !('href' in attrs)) {
      changed = true;
      const {link, ...rest} = attrs;
      return {...mark, attrs: {...rest, href: link}};
    }
    return mark;
  });
  return changed ? {node: out as JSONContent[], changed} : null;
}

function adaptAttrs(attrs: unknown): AdaptResult | null {
  if (!isJsonNode(attrs)) return null;
  let changed = false;
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(attrs)) {
    const mapped = ATTR_NAME_MAP[key];
    if (mapped && !(mapped in attrs)) {
      out[mapped] = value;
      changed = true;
    } else {
      out[key] = value;
    }
  }
  return changed ? {node: out as JSONContent, changed} : null;
}

function isJsonNode(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function adaptNode(node: JSONContent, parentType?: string): AdaptResult {
  const raw = node as Record<string, unknown>;
  let changed = false;
  const out: Record<string, unknown> = {...raw};

  const mappedType = typeof raw.type === 'string' ? NODE_NAME_MAP[raw.type] : undefined;
  if (mappedType) {
    out.type = mappedType;
    changed = true;
  } else if (
    raw.type === 'list_item' &&
    parentType &&
    !LIST_ITEM_PARENTS_KEEP.has(parentType)
  ) {
    out.type = 'listItem';
    changed = true;
  }

  const attrs = adaptAttrs(raw.attrs);
  if (attrs) {
    out.attrs = attrs.node;
    changed = true;
  }

  const marks = adaptMarks(raw.marks);
  if (marks) {
    out.marks = marks.node;
    changed = true;
  }

  // 旧空文档（{type:'doc',content:[]}）会让 ProseMirror 造出违反 block+ 的真空 doc
  if (raw.type === 'doc' && Array.isArray(raw.content) && raw.content.length === 0) {
    out.content = [{type: 'paragraph'}];
    changed = true;
  }

  if (Array.isArray(raw.content)) {
    const children: unknown[] = [];
    let childChanged = false;
    for (const child of raw.content) {
      if (!isJsonNode(child) || typeof child.type !== 'string') {
        children.push(child);
        continue;
      }
      const adapted = adaptNode(child as JSONContent, typeof out.type === 'string' ? out.type : undefined);
      childChanged ||= adapted.changed;
      children.push(adapted.node);
    }
    if (childChanged) {
      out.content = children;
      changed = true;
    }
  }

  return {node: changed ? (out as JSONContent) : node, changed};
}

/**
 * 把旧编辑器产出的 JSON 文档转换成本编辑器的 schema 形态。
 * 没有任何可转换特征时返回原对象（引用相等）。
 */
export function adaptLegacyContent(content: JSONContent): JSONContent {
  if (!isJsonNode(content) || typeof content.type !== 'string') return content;
  return adaptNode(content).node;
}
