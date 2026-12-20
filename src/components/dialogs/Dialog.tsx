import type { ReactNode } from 'react';
import React, { useId } from 'react';
import ReactDOM from 'react-dom';
import { useDialog } from '../../hooks/useDialog';
import { getMessage } from '../../tools/i18n';

interface DialogProps {
  onClose: () => void;
  title: string;
  className?: string;
  children?: ReactNode;
  isAlert?: boolean;
}

/**
 * The frame of every window: the veil, the title with its close button, and
 * whatever the window is made of. The panel has to stay the first child of the
 * wrapper, which is where useDialog looks for it.
 */
const Dialog = ({ onClose, title, className, children, isAlert }: DialogProps) => {
  const refDialog = useDialog(onClose);
  const titleId = useId();

  const dialog = (
    <div
      ref={refDialog}
      className={className ? `dialog__body ${className}` : 'dialog__body'}
      role={isAlert ? 'alertdialog' : 'dialog'}
      aria-modal="true"
      aria-labelledby={titleId}
    >
      <div className="nf-notifi">
        <div className="dialog-head" data-dialog-head>
          <h2 id={titleId} title={title}>
            {title}
          </h2>
          <button
            type="button"
            className="dialog-close"
            onClick={onClose}
            title={getMessage('DLG_BTN_CLOSE')}
            aria-label={getMessage('DLG_BTN_CLOSE')}
          />
        </div>
        {children}
      </div>
    </div>
  );

  return ReactDOM.createPortal(dialog, document.body);
};

export default Dialog;
