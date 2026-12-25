import React from 'react';
import { Modal } from '../Modal';
import { SmartRawUtility } from './SmartRawUtility';

interface StandaloneRawMatcherModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreateGallery?: () => void;
}

export const StandaloneRawMatcherModal: React.FC<StandaloneRawMatcherModalProps> = ({
  isOpen,
  onClose,
  onCreateGallery,
}) => {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Sortir & Salin RAW dari Chat WA"
      maxWidth="660px"
    >
      <SmartRawUtility
        mode="wa"
        onCreateGallery={onCreateGallery}
        onClose={onClose}
      />
    </Modal>
  );
};
