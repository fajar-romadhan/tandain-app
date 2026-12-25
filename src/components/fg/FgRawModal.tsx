import React from 'react';
import { Modal } from '../Modal';
import { SmartRawUtility } from '../tools/SmartRawUtility';

interface FgRawModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedFileNames: string[];
  clientName: string;
}

export const FgRawModal: React.FC<FgRawModalProps> = ({
  isOpen,
  onClose,
  selectedFileNames,
  clientName,
}) => {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Ambil File RAW · ${clientName || 'Pilihan Klien'}`}
      maxWidth="660px"
    >
      <SmartRawUtility
        mode="project"
        presetFileNames={selectedFileNames}
        defaultFolderLabel={clientName}
        onClose={onClose}
      />
    </Modal>
  );
};
