/**
 * Copies pinned @techstark/opencv-js build into public/ for lazy load on capture pages
 * (Capacitor iOS webview and mobile browsers load same-origin /opencv/opencv.js).
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const src = path.join(root, 'node_modules', '@techstark', 'opencv-js', 'dist', 'opencv.js')
const destDir = path.join(root, 'public', 'opencv')
const dest = path.join(destDir, 'opencv.js')

if (!fs.existsSync(src)) {
  console.warn('[copy-opencv-public] skipped: install @techstark/opencv-js first')
  process.exit(0)
}

fs.mkdirSync(destDir, { recursive: true })
fs.copyFileSync(src, dest)
const mb = (fs.statSync(dest).size / (1024 * 1024)).toFixed(2)
console.log(`[copy-opencv-public] wrote public/opencv/opencv.js (${mb} MB)`)