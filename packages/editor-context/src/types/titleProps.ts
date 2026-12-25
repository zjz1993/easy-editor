export interface ITitleProps {
  onTitleChange: (title: string | undefined) => void;
  canEditTitle?: boolean;
  onTitleInput?: (title: string, displayedBefore: string) => void;
  showTitle: boolean;
  maxLength: number;
  autoFocus: boolean;
  onFocus: () => void;
  onBlur: () => void;
  titlePlaceholder: string;
}
