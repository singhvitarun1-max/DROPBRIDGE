import {
  Archive,
  FileAudio,
  FileCode,
  FileImage,
  FileSpreadsheet,
  FileText,
  FileVideo,
  File as FileIcon,
  type LucideIcon,
} from 'lucide-react';

export type FileCategory =
  | 'image'
  | 'video'
  | 'audio'
  | 'document'
  | 'spreadsheet'
  | 'archive'
  | 'code'
  | 'other';

const EXTENSION_MAP: Record<string, FileCategory> = {
  // Deliberately extension-driven rather than MIME-driven: browsers report an
  // empty `type` for a great many files picked from Android and from folders,
  // and an icon is not worth getting wrong.
  jpg: 'image', jpeg: 'image', png: 'image', gif: 'image', webp: 'image', avif: 'image',
  svg: 'image', bmp: 'image', ico: 'image', heic: 'image', heif: 'image', tiff: 'image',

  mp4: 'video', mkv: 'video', mov: 'video', avi: 'video', webm: 'video', flv: 'video',
  wmv: 'video', m4v: 'video', mpg: 'video', mpeg: 'video', '3gp': 'video',

  mp3: 'audio', wav: 'audio', flac: 'audio', aac: 'audio', ogg: 'audio', m4a: 'audio',
  wma: 'audio', opus: 'audio', aiff: 'audio',

  pdf: 'document', doc: 'document', docx: 'document', odt: 'document', rtf: 'document',
  txt: 'document', md: 'document', epub: 'document', pages: 'document',

  xls: 'spreadsheet', xlsx: 'spreadsheet', csv: 'spreadsheet', ods: 'spreadsheet',
  tsv: 'spreadsheet', numbers: 'spreadsheet',

  zip: 'archive', rar: 'archive', '7z': 'archive', tar: 'archive', gz: 'archive',
  bz2: 'archive', xz: 'archive', iso: 'archive', dmg: 'archive',

  js: 'code', ts: 'code', jsx: 'code', tsx: 'code', json: 'code', html: 'code', css: 'code',
  py: 'code', java: 'code', c: 'code', cpp: 'code', cs: 'code', go: 'code', rs: 'code',
  rb: 'code', php: 'code', sh: 'code', yml: 'code', yaml: 'code', xml: 'code', sql: 'code',
};

const ICONS: Record<FileCategory, LucideIcon> = {
  image: FileImage,
  video: FileVideo,
  audio: FileAudio,
  document: FileText,
  spreadsheet: FileSpreadsheet,
  archive: Archive,
  code: FileCode,
  other: FileIcon,
};

/** Tailwind classes per category, so a queue of mixed files stays scannable. */
const TINTS: Record<FileCategory, string> = {
  image: 'text-violet-500 bg-violet-500/10',
  video: 'text-rose-500 bg-rose-500/10',
  audio: 'text-amber-500 bg-amber-500/10',
  document: 'text-sky-500 bg-sky-500/10',
  spreadsheet: 'text-emerald-500 bg-emerald-500/10',
  archive: 'text-orange-500 bg-orange-500/10',
  code: 'text-cyan-500 bg-cyan-500/10',
  other: 'text-slate-500 bg-slate-500/10',
};

export function categorise(fileName: string, mime = ''): FileCategory {
  const extension = fileName.split('.').pop()?.toLowerCase() ?? '';
  const byExtension = EXTENSION_MAP[extension];
  if (byExtension) return byExtension;

  if (mime.startsWith('image/')) return 'image';
  if (mime.startsWith('video/')) return 'video';
  if (mime.startsWith('audio/')) return 'audio';
  if (mime.startsWith('text/')) return 'document';

  return 'other';
}

export function iconForFile(fileName: string, mime = ''): LucideIcon {
  return ICONS[categorise(fileName, mime)];
}

export function tintForFile(fileName: string, mime = ''): string {
  return TINTS[categorise(fileName, mime)];
}

/** Only these can be previewed cheaply from an object URL. */
export function isPreviewable(fileName: string, mime = ''): boolean {
  const category = categorise(fileName, mime);
  return category === 'image' && !/\.(heic|heif|tiff)$/i.test(fileName);
}
