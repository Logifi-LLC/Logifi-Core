import { OPENCV_LOAD_TIMEOUT_MS } from '~/utils/pageCorners'

type CvModule = {
  Mat?: unknown
  onRuntimeInitialized?: () => void
}

let loadPromise: Promise<CvModule> | null = null
let scriptEl: HTMLScriptElement | null = null

function waitForCvOnWindow(timeoutMs: number): Promise<CvModule> {
  return new Promise((resolve, reject) => {
    const started = Date.now()
    const tick = () => {
      const cv = (globalThis as { cv?: CvModule }).cv
      if (cv?.Mat) {
        resolve(cv)
        return
      }
      if (Date.now() - started > timeoutMs) {
        reject(new Error('OpenCV load timeout'))
        return
      }
      setTimeout(tick, 40)
    }
    tick()
  })
}

/** Lazy-load same-origin OpenCV.js (public/opencv). Safe to call multiple times. */
export function primeOpenCvLoad(): void {
  if (!import.meta.client) return
  if (loadPromise) return
  if ((globalThis as { cv?: CvModule }).cv?.Mat) {
    loadPromise = Promise.resolve((globalThis as { cv: CvModule }).cv)
    return
  }

  loadPromise = new Promise<CvModule>((resolve, reject) => {
    scriptEl = document.createElement('script')
    scriptEl.src = '/opencv/opencv.js'
    scriptEl.async = true
    scriptEl.onload = () => {
      const cv = (globalThis as { cv?: CvModule }).cv
      if (cv?.onRuntimeInitialized && !cv.Mat) {
        cv.onRuntimeInitialized = () => resolve((globalThis as { cv: CvModule }).cv)
      } else {
        void waitForCvOnWindow(OPENCV_LOAD_TIMEOUT_MS).then(resolve).catch(reject)
      }
    }
    scriptEl.onerror = () => reject(new Error('OpenCV script failed'))
    document.head.appendChild(scriptEl)
  })
}

export async function getOpenCv(): Promise<CvModule> {
  primeOpenCvLoad()
  if (!loadPromise) throw new Error('OpenCV unavailable')
  return await Promise.race([
    loadPromise,
    new Promise<CvModule>((_, reject) =>
      setTimeout(() => reject(new Error('OpenCV load timeout')), OPENCV_LOAD_TIMEOUT_MS)
    ),
  ])
}