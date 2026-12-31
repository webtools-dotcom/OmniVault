import { FOLDER_TINTS, TINT_SHOWN } from "../../utils/folderTint";
import React, { useState, useEffect, useRef } from "react";
import { X } from "lucide-react";
import { Folder } from "../../types";
import { errorText } from "../../utils/errorText";
import { useEscape } from "../../hooks/useEscape";
import { folderPathLabel } from "../../utils/folderTree";
import { Button } from "../common/Button";

export interface CreateFolderModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreate: (name: string, parentId: string | null, color: string | null) => Promise<void> | void;
  initialParentId?: string | null;
  folders: Folder[];
}

const PRESET_COLORS = [
  { label: "Green", value: FOLDER_TINTS[0] },
  { label: "Blue", value: FOLDER_TINTS[1] },
  { label: "Purple", value: FOLDER_TINTS[2] },
];

export const CreateFolderModal: React.FC<CreateFolderModalProps> = ({
  isOpen,
  onClose,
  onCreate,
  initialParentId = null,
  folders,
}) => {
  const [name, setName] = useState("");
  const [parentId, setParentId] = useState<string | null>(initialParentId);
  const [selectedColor, setSelectedColor] = useState<string | null>(FOLDER_TINTS[1]);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setName("");
      setParentId(initialParentId);
      setSelectedColor(FOLDER_TINTS[1]);
      setError(null);
      setIsSubmitting(false);
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [isOpen, initialParentId]);

  useEscape(isOpen, onClose);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError("Folder name is required.");
      return;
    }

    try {
      setIsSubmitting(true);
      await onCreate(trimmed, parentId, selectedColor);
      onClose();
    } catch (err) {
      setError(errorText(err, "Failed to create folder"));
    } finally {
      setIsSubmitting(false);
    }
  };

  const activeFolders = folders.filter((f) => !f.is_deleted);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 select-none">
      <div
        className="w-full max-w-md bg-vault-card border border-vault-border rounded-2xl shadow-xl overflow-hidden animate-in fade-in zoom-in-95 duration-150"
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-folder-title"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-vault-border flex items-center justify-between bg-vault-card">
          <div className="flex items-center gap-2.5 text-vault-primary font-semibold text-base">
            <span id="create-folder-title">Create a folder</span>
          </div>
          <button
            onClick={onClose}
            className="w-7 h-7 flex items-center justify-center text-vault-muted hover:text-vault-primary hover:bg-vault-elevated rounded-lg transition-colors cursor-pointer"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {/* Folder Name */}
          <div>
            <label className="block text-[0.8125rem] font-medium text-vault-secondary mb-1.5">
              Name
            </label>
            <input
              ref={inputRef}
              type="text"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (error) setError(null);
              }}
              placeholder="e.g. Market Research, Daily Logs"
              className="w-full h-9 px-3 bg-vault-bg border border-vault-border rounded-xl text-[0.8125rem] sm:text-sm text-vault-primary placeholder-vault-muted focus:outline-none focus:border-vault-accent/50 transition-colors"
              disabled={isSubmitting}
            />
            {error && <p className="text-[0.8125rem] text-vault-error mt-1.5">{error}</p>}
          </div>

          {/* Parent Folder */}
          <div>
            <label className="block text-[0.8125rem] font-medium text-vault-secondary mb-1.5">
              Inside
            </label>
            <select
              value={parentId || ""}
              onChange={(e) => setParentId(e.target.value ? e.target.value : null)}
              className="w-full h-9 px-3 bg-vault-bg border border-vault-border rounded-xl text-[0.8125rem] text-vault-primary focus:outline-none focus:border-vault-accent/50 transition-colors cursor-pointer"
              disabled={isSubmitting}
            >
              <option value="">Top level</option>
              {activeFolders.map((folder) => (
                <option key={folder.id} value={folder.id}>
                  {folderPathLabel(folder.id, folders)}
                </option>
              ))}
            </select>
          </div>

          {/* Color Selector */}
          <div>
            <label className="block text-[0.8125rem] font-medium text-vault-secondary mb-1.5">
              Colour
            </label>
            <div className="flex items-center gap-2.5 pt-1">
              {PRESET_COLORS.map((c) => {
                const isSelected = selectedColor === c.value;
                return (
                  <button
                    key={c.value}
                    type="button"
                    onClick={() => setSelectedColor(c.value)}
                    className="w-7 h-7 rounded-full flex items-center justify-center cursor-pointer ring-offset-2 ring-offset-vault-card"
                    style={{
                      backgroundColor: TINT_SHOWN[c.value],
                    }}
                    title={c.label}
                    aria-label={c.label}
                    aria-pressed={isSelected}
                  >
                    {isSelected && <span className="w-2.5 h-2.5 rounded-full bg-vault-bg" />}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Actions */}
          <div className="pt-3 flex items-center justify-end gap-2 border-t border-vault-border">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onClose}
              disabled={isSubmitting}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              disabled={isSubmitting || !name.trim()}
            >
              {isSubmitting ? "Creating…" : "Create folder"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
};
