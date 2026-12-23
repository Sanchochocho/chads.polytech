import { useEffect, useRef } from "react";

// Всплывающее окно. Внутрь (children) кладём любую форму.
export default function Dialog({ children, onClose }) {
  const dialog = useRef(null);

  useEffect(() => {
    dialog.current.showModal();
  }, []);

  return (
    <dialog ref={dialog} onClose={onClose}>
      {children}
    </dialog>
  );
}
