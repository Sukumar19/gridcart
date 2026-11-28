import { randomUUID } from 'node:crypto';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { env } from '../../config/env';
import { HttpError } from '../../utils/http-error';

export const privateRoot = path.resolve(process.cwd(), env.PRIVATE_UPLOAD_DIR);

const FORMATS: Record<string, { ext: string; mime: string }> = {
  jpeg: { ext: 'jpg', mime: 'image/jpeg' },
  png: { ext: 'png', mime: 'image/png' },
  webp: { ext: 'webp', mime: 'image/webp' },
};

const FILE_NAME = /^[0-9a-f-]{36}\.(jpg|png|webp)$/;
const MAX_INPUT_PIXELS = 100_000_000;

export interface PrivatePhoto {
  publicId: string;
  mimeType: string;
  sizeBytes: number;
  width: number;
  height: number;
}

const invalid = () => new HttpError(400, 'INVALID_IMAGE', 'The file is not a valid JPG, PNG or WebP photo');

// Customers' photos are never served from /media. They are kept exactly as uploaded because the owner prints from them,
// but the file must really decode as JPEG, PNG or WebP, and its name is random so nothing from the upload is trusted.
export async function savePrivatePhoto(buffer: Buffer): Promise<PrivatePhoto> {
  let width: number;
  let height: number;
  let format: { ext: string; mime: string } | undefined;
  try {
    const image = sharp(buffer, { limitInputPixels: MAX_INPUT_PIXELS });
    const meta = await image.metadata();
    format = meta.format ? FORMATS[meta.format] : undefined;
    // A tiny decode catches truncated or corrupt files that still have a valid header.
    await image.clone().resize({ width: 32, height: 32, fit: 'inside' }).toBuffer();
    width = meta.width ?? 0;
    height = meta.height ?? 0;
  } catch {
    throw invalid();
  }
  if (!format || width < 1 || height < 1) throw invalid();

  const publicId = `${randomUUID()}.${format.ext}`;
  await mkdir(privateRoot, { recursive: true });
  await writeFile(path.join(privateRoot, publicId), buffer, { flag: 'wx' });
  return { publicId, mimeType: format.mime, sizeBytes: buffer.length, width, height };
}

// Returns null for anything that is not a name this module generated, so a stored value can never point outside the folder.
export function privatePhotoPath(publicId: string): string | null {
  return FILE_NAME.test(publicId) ? path.join(privateRoot, publicId) : null;
}

export async function removePrivatePhoto(publicId: string): Promise<void> {
  const target = privatePhotoPath(publicId);
  if (target) await rm(target, { force: true });
}
