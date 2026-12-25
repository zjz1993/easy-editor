import ClassNames from 'classnames';
import React, {useState} from 'react';
import type {CSSProperties} from 'react';

const ScalableTextArea = (props: {
  className?: string;
  style?: CSSProperties;
  value?: string;
  controlled?: boolean;
  autoFocus?: boolean;
  onChange?: (value: string, displayedBefore: string) => void;
  placeholder?: string;
  disabled?: boolean;
  maxLength?: number;
  onFocus?: () => void
  onBlur?: () => void
}) => {
  const {className, style, value = '', controlled, onChange, ...textAreaProps} = props;
  const [draft, setDraft] = useState({source: value, text: value});
  // 回显与输入回调在同一次提交中对齐，避免 effect 执行前读到上一版标题。
  if (draft.source !== value) setDraft({source: value, text: value});
  const text = controlled ? value : draft.text;
  const cls = ClassNames('textory-scalable-textarea', className);

  return (
    <div className={cls} style={style}>
      <div className="invisible-placeholder">{text}{'\n'}</div>
      <textarea
        value={text}
        {...textAreaProps}
        onChange={(e) => {
          const str = e.target.value;
          if (!controlled) setDraft({source: value, text: str});
          onChange?.(str, text);
        }}
      />
    </div>
  );
};

export default React.memo(ScalableTextArea);
