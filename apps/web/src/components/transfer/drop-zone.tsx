'use client';

import * as React from 'react';
import { motion } from 'framer-motion';
import { FolderOpen, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

interface DropZoneProps {
  onFiles: (files: File[]) => void;
  disabled?: boolean;
  className?: string;
}

/**
 * Drag-and-drop target plus file/folder pickers.
 *
 * Drag tracking uses a counter rather than a boolean: dragenter/dragleave fire
 * for every child element the pointer crosses, so a boolean flickers the
 * highlight off the moment the cursor moves over the inner text.
 */
export function DropZone({ onFiles, disabled = false, className }: DropZoneProps) {
  const [dragging, setDragging] = React.useState(false);
  const depth = React.useRef(0);
  const fileInput = React.useRef<HTMLInputElement>(null);
  const folderInput = React.useRef<HTMLInputElement>(null);

  const emit = React.useCallback(
    (files: File[]) => {
      // Directory picks include zero-byte placeholder entries for the folders
      // themselves on some platforms; a folder has no type and no size.
      const usable = files.filter((file) => file.size > 0 || file.type !== '');
      if (usable.length > 0) onFiles(usable);
    },
    [onFiles],
  );

  const handleDrop = React.useCallback(
    async (event: React.DragEvent) => {
      event.preventDefault();
      depth.current = 0;
      setDragging(false);
      if (disabled) return;

      const items = Array.from(event.dataTransfer.items ?? []);
      const canWalk = items.some((item) => typeof item.webkitGetAsEntry === 'function');

      if (canWalk) {
        // Walking the entry tree is what makes dragging a *folder* work; the
        // plain `files` list would only contain the folder stub.
        const entries = items
          .map((item) => item.webkitGetAsEntry())
          .filter((entry): entry is FileSystemEntry => entry !== null);

        const collected: File[] = [];
        await Promise.all(entries.map((entry) => walkEntry(entry, collected)));
        if (collected.length > 0) {
          emit(collected);
          return;
        }
      }

      emit(Array.from(event.dataTransfer.files ?? []));
    },
    [disabled, emit],
  );

  return (
    <div
      onDragEnter={(event) => {
        event.preventDefault();
        depth.current += 1;
        if (!disabled) setDragging(true);
      }}
      onDragOver={(event) => event.preventDefault()}
      onDragLeave={(event) => {
        event.preventDefault();
        depth.current = Math.max(0, depth.current - 1);
        if (depth.current === 0) setDragging(false);
      }}
      onDrop={(event) => void handleDrop(event)}
      className={cn('relative', className)}
    >
      <motion.div
        animate={dragging ? { scale: 1.01 } : { scale: 1 }}
        transition={{ type: 'spring', stiffness: 400, damping: 30 }}
        className={cn(
          'flex flex-col items-center justify-center gap-5 rounded-3xl border-2 border-dashed p-8 text-center sm:p-12',
          'transition-colors duration-200',
          dragging
            ? 'border-[var(--primary)] bg-[var(--primary)]/8'
            : 'border-[var(--border)] bg-transparent',
          disabled && 'pointer-events-none opacity-50',
        )}
      >
        <div
          className={cn(
            'grid size-14 place-items-center rounded-2xl transition-colors',
            dragging ? 'bg-[var(--primary)] text-white' : 'bg-primary/10 text-primary',
          )}
        >
          <Upload className="size-6" aria-hidden="true" />
        </div>

        <div>
          <p className="text-base font-semibold tracking-tight">
            {dragging ? 'Drop to send' : 'Drag files here'}
          </p>
          <p className="mt-1.5 text-sm text-muted-foreground">
            Any size, any type. Folders work too.
          </p>
        </div>

        <div className="flex w-full flex-col gap-2.5 sm:w-auto sm:flex-row">
          <Button
            type="button"
            size="lg"
            onClick={() => fileInput.current?.click()}
            disabled={disabled}
          >
            <Upload aria-hidden="true" />
            Choose files
          </Button>
          <Button
            type="button"
            size="lg"
            variant="glass"
            onClick={() => folderInput.current?.click()}
            disabled={disabled}
            // Directory pickers exist only on desktop browsers; on a phone the
            // control would open an empty picker, so it is hidden there.
            className="hidden sm:inline-flex"
          >
            <FolderOpen aria-hidden="true" />
            Choose folder
          </Button>
        </div>
      </motion.div>

      <input
        ref={fileInput}
        type="file"
        multiple
        className="sr-only"
        aria-label="Choose files to send"
        onChange={(event) => {
          emit(Array.from(event.target.files ?? []));
          // Reset so picking the same file twice in a row still fires change.
          event.target.value = '';
        }}
      />
      <input
        ref={folderInput}
        type="file"
        multiple
        className="sr-only"
        aria-label="Choose a folder to send"
        // Non-standard but universally supported for directory selection.
        {...({ webkitdirectory: '', directory: '' } as Record<string, string>)}
        onChange={(event) => {
          emit(Array.from(event.target.files ?? []));
          event.target.value = '';
        }}
      />
    </div>
  );
}

/**
 * Recursively collects every file under a dropped directory entry.
 *
 * `readEntries` returns at most 100 entries per call and signals completion
 * with an empty batch, so a large folder needs repeated reads — a single call
 * silently truncates.
 */
async function walkEntry(entry: FileSystemEntry, collected: File[], path = ''): Promise<void> {
  if (entry.isFile) {
    const file = await new Promise<File | null>((resolve) => {
      (entry as FileSystemFileEntry).file(resolve, () => resolve(null));
    });
    if (!file) return;

    const relativePath = path ? `${path}/${file.name}` : file.name;
    if (path) {
      Object.defineProperty(file, 'webkitRelativePath', {
        value: relativePath,
        configurable: true,
      });
    }
    collected.push(file);
    return;
  }

  if (!entry.isDirectory) return;

  const reader = (entry as FileSystemDirectoryEntry).createReader();
  const nextPath = path ? `${path}/${entry.name}` : entry.name;

  for (;;) {
    const batch = await new Promise<FileSystemEntry[]>((resolve) => {
      reader.readEntries(resolve, () => resolve([]));
    });
    if (batch.length === 0) break;
    await Promise.all(batch.map((child) => walkEntry(child, collected, nextPath)));
  }
}
