import { useRef } from 'react';

export interface FileButtonProps {
  label: string;
  accept?: string;
  onFile: (file: File) => void;
}

/** Shared file-upload button reused across behavioral diagram toolbars. */
export function FileButton({ label, accept = '.json,application/json', onFile }: FileButtonProps) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button type="button" onClick={() => input.current?.click()}>
        {label}
      </button>
      <input
        ref={input}
        type="file"
        accept={accept}
        aria-label={label}
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) onFile(file);
        }}
      />
    </>
  );
}
