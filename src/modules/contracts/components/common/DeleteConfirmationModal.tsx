import React from 'react';
import { ConfirmModal } from '../../../../components/ui/Modal';

interface DeleteConfirmationModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title?: string;
  message?: string;
  itemName?: string;
}

const DeleteConfirmationModal: React.FC<DeleteConfirmationModalProps> = ({
  isOpen,
  onClose,
  onConfirm,
  title = 'Confirm Deletion',
  message = 'Are you sure you want to delete this record? This action cannot be undone and may affect active contracts.',
  itemName
}) => {
  return <ConfirmModal isOpen={isOpen} onClose={onClose} onConfirm={onConfirm} title={title} message={itemName ? `"${itemName}". ${message}` : message} confirmText="Delete" />;
};

export default DeleteConfirmationModal;
