export type ImageOptions = {
  lockWhenReadonly?: boolean;
  inline: boolean;

  allowBase64: boolean;

  HTMLAttributes: Record<string, any>;
  minWidth: number;
};
