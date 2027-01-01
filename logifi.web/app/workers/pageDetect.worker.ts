/// <reference lib="webworker" />
import { findPageCornersInImageData } from '~/utils/pageCornerDetectionCore'
import { detectionWithSideAwareness } from '~/utils/pageCornerSide'
import type { PageDetectSide } from '~/utils/pageCornerSide'
import type { PageCornersDetection } from '~/utils/pageCorners'

export type PageDetectWorkerRequest = {
  id: number
  imageData: ImageData
  pageSide?: PageDetectSide
}

export type PageDetectWorkerResponse =
  | { id: number; ok: true; detection: PageCornersDetection }
  | { id: number; ok: false }

declare const self: DedicatedWorkerGlobalScope & { cv?: unknown }

let cvReady: Promise<unknown> | null = null

function loadOpenCv(): Promise<unknown> {
  if (cvReady) return cvReady
  cvReady = new Promise((resolve, reject) => {
    try {
      self.importScripts('/opencv/opencv.js')
    } catch (err) {
      reject(err)
      return
    }
    const cv = self.cv as { onRuntimeInitialized?: () => void; Mat?: unknown } | undefined
    if (cv?.Mat) {
      resolve(cv)
      return
    }
    if (cv?.onRuntimeInitialized !== undefined) {
      cv.onRuntimeInitialized = () => resolve(cv)
      return
    }
    const started = Date.now()
    const poll = () => {
      const current = self.cv as { Mat?: unknown } | undefined
      if (current?.Mat) resolve(current)
      else if (Date.now() - started > 8000) reject(new Error('OpenCV worker init timeout'))
      else setTimeout(poll, 40)
    }
    poll()
  })
  return cvReady
}

self.onmessage = async (event: MessageEvent<PageDetectWorkerRequest>) => {
  const { id, imageData, pageSide = 'unknown' } = event.data
  try {
    const cv = await loadOpenCv()
    const ordered = findPageCornersInImageData(cv as never, imageData)
    if (!ordered) {
      const response: PageDetectWorkerResponse = { id, ok: false }
      self.postMessage(response)
      return
    }
    const detection = detectionWithSideAwareness(ordered, imageData, pageSide)
    if (!detection) {
      const response: PageDetectWorkerResponse = { id, ok: false }
      self.postMessage(response)
      return
    }
    const response: PageDetectWorkerResponse = { id, ok: true, detection }
    self.postMessage(response)
  } catch {
    const response: PageDetectWorkerResponse = { id, ok: false }
    self.postMessage(response)
  }
}