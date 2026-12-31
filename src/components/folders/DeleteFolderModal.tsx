import React from "react";
import { Folder } from "../../types";
import { ConfirmDeleteModal } from "../common/ConfirmDeleteModal";

export interface DeleteFolderModalProps {
  folder: Folder | null;
  isOpen: boolean;
  onClose: () => void;
  onDelete: (folderId: string) => Promise<void> | void;
}

export const DeleteFolderModal: React.FC<DeleteFolderModalProps> = ({
  folder,
  isOpen,
  onClose,
  onDelete,
}) => {
  if (!isOpen || !folder) return null;
  return (
    <ConfirmDeleteModal
      action="Delete folder"
      question={
        <>
          Are you sure you want to delete <span className="font-semibold">"{folder.name}"</span>?
        </>
      }
      detail="Its subfolders go with it. Everything filed inside is kept and moves to Quick Inbox, here and on your other devices."
      onClose={onClose}
      onDelete={() => onDelete(folder.id)}
    />
  );
};
