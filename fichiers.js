import express from 'express';
import { randomUUID } from 'node:crypto';

// Pièces jointes des messageries : mêmes contrôles que la correspondance confidentielle.
const TYPES = { pdf: '25504446', png: '89504e47', jpg: 'ffd8ff', docx: '504b0304', xlsx: '504b0304' };
export const raw = express.raw({ type: 'application/octet-stream', limit: '10mb' });

export async function store(db, must, req, folder) {
  const name = String(req.query.name ?? '').replace(/[^\p{L}\p{N} ._-]/gu, '_').slice(-100);
  const ext = name.split('.').pop().toLowerCase();
  if (!Buffer.isBuffer(req.body) || !Object.hasOwn(TYPES, ext) || !req.body.toString('hex', 0, 4).startsWith(TYPES[ext])) return null;
  const path = `${folder}/${randomUUID()}.${ext}`;
  must(await db.storage.from('pieces').upload(path, req.body, { contentType: 'application/octet-stream' }));
  return { body: name, file_name: name, file_path: path };
}

// Lien privé valable 60 secondes.
export async function send(db, must, res, row) {
  if (!row?.file_path) return res.status(404).json({ error: 'Fichier introuvable' });
  res.redirect(must(await db.storage.from('pieces').createSignedUrl(row.file_path, 60, { download: row.file_name })).signedUrl);
}
