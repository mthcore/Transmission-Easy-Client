import type { ReactNode } from 'react';
import React from 'react';
import ReactDOM from 'react-dom';
import { useDialog } from '../../hooks/useDialog';

interface DialogProps {
  onClose: () => void;
  className?: string;
  children?: ReactNode;
  isAlert?: boolean;
}

const Dialog = ({ onClose, className, children, isAlert, ...props }: DialogProps) => {
  const refDialog = useDialog(onClose);

  const classList = ['dialog__body'];
  if (className) {
    classList.push(className);
  }

  const dialog = (
    <div
      {...props}
      ref={refDialog}
      className={classList.join(' ')}
      role={isAlert ? 'alertdialog' : 'dialog'}
      aria-modal="true"
    >
      {children}
    </div>
  );

  return ReactDOM.createPortal(dialog, document.body);
};

export default Dialog;
