import React, { useState } from "react";
import { X } from "lucide-react";
import { errorText } from "../../utils/errorText";
import { useEscape } from "../../hooks/useEscape";
import { Button } from "../common/Button";

export interface ConfirmDeleteModalProps {
  /** The name of the action: the dialog's title and its red button. */
  action: string;
  question: React.ReactNode;
  /** What goes and what stays. */
  detail: string;
  onClose: () => void;
  onDelete: () => Promise<void> | void;
}

export const ConfirmDeleteModal: React.FC<ConfirmDeleteModalProps> = ({
  action,
  question,
  detail,
  onClose,
  onDelete,
}) => {
  const [isDeleting, setIsDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEscape(!isDeleting, onClose);

  const handleConfirm = async () => {
    try {
      setIsDeleting(true);
      setError(null);
      await onDelete();
      onClose();
    } catch (err) {
      setError(errorText(err, "That could not be deleted."));
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 select-none">
      <div
        className="w-full max-w-sm bg-vault-card border border-vault-border rounded-2xl shadow-xl overflow-hidden animate-in fade-in zoom-in-95 duration-150"
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-delete-title"
      >
        <div className="px-5 py-4 border-b border-vault-border flex items-center justify-between bg-vault-card">
          <div className="flex items-center gap-2.5 text-vault-error font-semibold text-base">
            <span id="confirm-delete-title">{action}</span>
          </div>
          <button
            onClick={onClose}
            disabled={isDeleting}
            className="w-7 h-7 flex items-center justify-center text-vault-muted hover:text-vault-primary hover:bg-vault-elevated rounded-lg transition-colors cursor-pointer"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-3">
          <p className="text-[0.8125rem] text-vault-primary leading-relaxed">{question}</p>
          <p className="text-[0.8125rem] text-vault-muted leading-relaxed">{detail}</p>
          {error && <p className="text-[0.8125rem] text-vault-error mt-2">{error}</p>}
        </div>

        <div className="px-5 py-3.5 bg-vault-bg/60 border-t border-vault-border flex items-center justify-end gap-2">
          <Button type="button" variant="ghost" size="sm" onClick={onClose} disabled={isDeleting}>
            Cancel
          </Button>
          <Button
            type="button"
            variant="danger"
            size="sm"
            onClick={handleConfirm}
            disabled={isDeleting}
          >
            {isDeleting ? "Deleting…" : action}
          </Button>
        </div>
      </div>
    </div>
  );
};
