import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import type { Request, Response } from 'express';
import JSZip from 'jszip';
import { build as viteBuild, createServer as createViteServer } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = __dirname;
const PORT = 3000;
const PHOTO_STORE_FILE = path.join(ROOT_DIR, '.profile-photo-data.txt');
const GUESTBOOK_STORE_FILE = path.join(ROOT_DIR, '.guestbook-entries.json');

const IGNORED_NAMES = new Set([
  'node_modules',
  'dist',
  '.git',
  '.DS_Store',
  'server.js',
  '.profile-photo-data.txt',
  '.guestbook-entries.json',
]);

interface ButtonPositionExport {
  align: 'left' | 'center' | 'right';
  x: number;
  y: number;
}

interface StaticExportOptions {
  ytPos?: ButtonPositionExport;
  photoDataUrl?: string | null;
}

function parseImageDataUrl(dataUrl: string): { ext: string; buffer: Buffer } | null {
  const match = /^data:image\/(jpeg|jpg|png|webp|gif);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!match) {
    return null;
  }
  const rawExt = match[1] === 'jpeg' ? 'jpg' : match[1];
  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length === 0 || buffer.length > 2 * 1024 * 1024) {
    return null;
  }
  return { ext: rawExt, buffer };
}

async function readStoredPhoto(): Promise<string | null> {
  try {
    const content = (await fs.readFile(PHOTO_STORE_FILE, 'utf8')).trim();
    if (content.startsWith('data:image/')) {
      return content;
    }
    return null;
  } catch {
    return null;
  }
}

async function writeStoredPhoto(photoUrl: string | null): Promise<void> {
  if (!photoUrl) {
    await fs.rm(PHOTO_STORE_FILE, { force: true });
    return;
  }
  await fs.writeFile(PHOTO_STORE_FILE, photoUrl, 'utf8');
}

async function addDirectoryToZip(
  zip: JSZip,
  dirPath: string,
  relativePrefix = ''
): Promise<void> {
  const entries = await fs.readdir(dirPath, { withFileTypes: true });
  for (const entry of entries) {
    if (IGNORED_NAMES.has(entry.name)) {
      continue;
    }
    const fullPath = path.join(dirPath, entry.name);
    const zipPath = relativePrefix ? `${relativePrefix}/${entry.name}` : entry.name;

    if (entry.isDirectory()) {
      await addDirectoryToZip(zip, fullPath, zipPath);
    } else if (entry.isFile() && !entry.name.endsWith('.zip')) {
      const content = await fs.readFile(fullPath);
      zip.file(zipPath, content);
    }
  }
}

async function createStaticExportZip(options: StaticExportOptions = {}): Promise<Buffer> {
  const tempOutDir = await fs.mkdtemp(path.join(os.tmpdir(), 'encyclopedia-export-'));
  const serializedPos = JSON.stringify(
    options.ytPos ?? { align: 'left', x: 0, y: 0 }
  );

  const parsedPhoto = options.photoDataUrl ? parseImageDataUrl(options.photoDataUrl) : null;
  const photoAssetFilename = parsedPhoto ? `saved-profile-photo.${parsedPhoto.ext}` : '';

  try {
    await viteBuild({
      root: ROOT_DIR,
      base: './',
      mode: 'production',
      logLevel: 'silent',
      define: {
        'import.meta.env.VITE_STATIC_EXPORT': JSON.stringify('true'),
        'import.meta.env.VITE_DEFAULT_YT_POS': JSON.stringify(serializedPos),
        'import.meta.env.VITE_DEFAULT_PHOTO_PATH': JSON.stringify(
          photoAssetFilename ? `./${photoAssetFilename}` : ''
        ),
      },
      build: {
        outDir: tempOutDir,
        emptyOutDir: true,
      },
    });

    if (parsedPhoto && photoAssetFilename) {
      await fs.writeFile(path.join(tempOutDir, photoAssetFilename), parsedPhoto.buffer);
    }

    const zip = new JSZip();
    await addDirectoryToZip(zip, tempOutDir);
    return await zip.generateAsync({
      type: 'nodebuffer',
      compression: 'DEFLATE',
      compressionOptions: { level: 6 },
    });
  } finally {
    await fs.rm(tempOutDir, { recursive: true, force: true });
  }
}

async function createSourceProjectZip(): Promise<Buffer> {
  const zip = new JSZip();
  await addDirectoryToZip(zip, ROOT_DIR);

  const guideText = [
    '구멍난 백과사전 - 웹서버 배포 안내',
    '====================================',
    '',
    '1. 개발 환경 실행',
    '   npm install',
    '   npm run dev',
    '',
    '2. 다른 웹서버(정적 호스팅)에 올릴 파일 만들기',
    '   npm install',
    '   npm run build',
    '   -> 생성된 dist 폴더 안의 파일(index.html, assets 등)을 웹서버에 업로드하세요.',
    '',
    '3. Node.js 서버로 실행하기',
    '   npm install',
    '   npm run build',
    '   npm start',
    '',
  ].join('\n');

  zip.file('배포_안내.txt', guideText);

  return await zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });
}

function sanitizeYtPos(raw: { align?: unknown; x?: unknown; y?: unknown }): ButtonPositionExport {
  const align =
    raw.align === 'center' || raw.align === 'right' ? raw.align : 'left';
  const rawX = Number(raw.x);
  const rawY = Number(raw.y);
  return {
    align,
    x: Number.isFinite(rawX) ? Math.max(-600, Math.min(600, rawX)) : 0,
    y: Number.isFinite(rawY) ? Math.max(-400, Math.min(400, rawY)) : 0,
  };
}

interface GuestbookEntry {
  id: string;
  name: string;
  message: string;
  createdAt: string;
}

async function readGuestbook(): Promise<GuestbookEntry[]> {
  try {
    const raw = await fs.readFile(GUESTBOOK_STORE_FILE, 'utf8');
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed.filter(
      (item): item is GuestbookEntry =>
        typeof item === 'object' &&
        item !== null &&
        typeof (item as GuestbookEntry).id === 'string' &&
        typeof (item as GuestbookEntry).name === 'string' &&
        typeof (item as GuestbookEntry).message === 'string' &&
        typeof (item as GuestbookEntry).createdAt === 'string'
    );
  } catch {
    return [];
  }
}

async function writeGuestbook(entries: GuestbookEntry[]): Promise<void> {
  await fs.writeFile(
    GUESTBOOK_STORE_FILE,
    JSON.stringify(entries.slice(0, 100), null, 2),
    'utf8'
  );
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '3mb' }));

  app.get('/api/guestbook', async (_req: Request, res: Response) => {
    const entries = await readGuestbook();
    res.setHeader('Cache-Control', 'no-store');
    res.json({ entries });
  });

  app.post('/api/guestbook', async (req: Request, res: Response) => {
    try {
      const body = (req.body ?? {}) as { name?: unknown; message?: unknown };
      const rawMessage = typeof body.message === 'string' ? body.message.trim() : '';
      if (!rawMessage || rawMessage.length > 120) {
        res.status(400).json({ error: '한 줄 방명록 내용을 1~120자로 입력해 주세요.' });
        return;
      }

      const rawName = typeof body.name === 'string' ? body.name.trim() : '';
      const safeName = (rawName || '지나가던 손님').slice(0, 16);

      const newEntry: GuestbookEntry = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        name: safeName,
        message: rawMessage,
        createdAt: new Date().toISOString(),
      };

      const existing = await readGuestbook();
      const updated = [newEntry, ...existing];
      await writeGuestbook(updated);
      res.status(201).json({ entry: newEntry });
    } catch (error) {
      console.error('Failed to save guestbook entry:', error);
      res.status(500).json({ error: '방명록을 저장하지 못했습니다.' });
    }
  });

  app.delete('/api/guestbook/:id', async (req: Request, res: Response) => {
    try {
      const targetId = req.params.id;
      const existing = await readGuestbook();
      const updated = existing.filter((item) => item.id !== targetId);
      await writeGuestbook(updated);
      res.json({ ok: true });
    } catch (error) {
      console.error('Failed to delete guestbook entry:', error);
      res.status(500).json({ error: '방명록을 삭제하지 못했습니다.' });
    }
  });

  app.get('/api/profile-photo', async (_req: Request, res: Response) => {
    const photoUrl = await readStoredPhoto();
    res.setHeader('Cache-Control', 'no-store');
    res.json({ photoUrl });
  });

  app.post('/api/profile-photo', async (req: Request, res: Response) => {
    try {
      const { photoUrl } = (req.body ?? {}) as { photoUrl?: unknown };
      if (photoUrl === null || photoUrl === '') {
        await writeStoredPhoto(null);
        res.json({ ok: true });
        return;
      }
      if (typeof photoUrl !== 'string' || !parseImageDataUrl(photoUrl)) {
        res.status(400).json({ error: '올바른 이미지 형식이 아닙니다.' });
        return;
      }
      await writeStoredPhoto(photoUrl);
      res.json({ ok: true });
    } catch (error) {
      console.error('Failed to persist profile photo:', error);
      res.status(500).json({ error: '사진을 저장하지 못했습니다.' });
    }
  });

  app.post('/api/download-static.zip', async (req: Request, res: Response) => {
    try {
      const body = (req.body ?? {}) as {
        align?: unknown;
        x?: unknown;
        y?: unknown;
        photoUrl?: unknown;
      };
      const ytPos = sanitizeYtPos(body);
      const photoDataUrl =
        typeof body.photoUrl === 'string' && parseImageDataUrl(body.photoUrl)
          ? body.photoUrl
          : await readStoredPhoto();

      const buffer = await createStaticExportZip({ ytPos, photoDataUrl });
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', 'attachment; filename="encyclopedia-web.zip"');
      res.setHeader('Cache-Control', 'no-store');
      res.send(buffer);
    } catch (error) {
      console.error('Failed to build static export zip:', error);
      res.status(500).json({ error: '웹서버용 압축파일을 만드는 중 문제가 발생했습니다.' });
    }
  });

  app.get('/api/download-static.zip', async (req: Request, res: Response) => {
    try {
      const ytPos = sanitizeYtPos(req.query);
      const photoDataUrl = await readStoredPhoto();
      const buffer = await createStaticExportZip({ ytPos, photoDataUrl });
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', 'attachment; filename="encyclopedia-web.zip"');
      res.setHeader('Cache-Control', 'no-store');
      res.send(buffer);
    } catch (error) {
      console.error('Failed to build static export zip:', error);
      res.status(500).json({ error: '웹서버용 압축파일을 만드는 중 문제가 발생했습니다.' });
    }
  });

  app.get('/api/download-source.zip', async (_req: Request, res: Response) => {
    try {
      const buffer = await createSourceProjectZip();
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', 'attachment; filename="encyclopedia-source.zip"');
      res.setHeader('Cache-Control', 'no-store');
      res.send(buffer);
    } catch (error) {
      console.error('Failed to create source project zip:', error);
      res.status(500).json({ error: '전체 소스 압축파일을 만드는 중 문제가 발생했습니다.' });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(ROOT_DIR, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Server startup failed:', err);
  process.exit(1);
});
