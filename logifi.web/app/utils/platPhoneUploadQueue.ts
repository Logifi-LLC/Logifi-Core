export type PlatPhoneUploadJobStatus = 'queued' | 'uploading' | 'done' | 'error'

export type PlatPhoneUploadJob = {
  name: string
  status: PlatPhoneUploadJobStatus
  progress: number
  error: string | null
}

export function platPhoneUploadJobsFromNames(names: string[]): PlatPhoneUploadJob[] {
  return names.map((name) => ({
    name,
    status: 'queued',
    progress: 0,
    error: null,
  }))
}

export async function runPlatPhoneUploadQueue<T>(
  files: T[],
  upload: (file: T, index: number) => Promise<void>
): Promise<{ attempted: number; errors: number }> {
  let errors = 0
  for (let index = 0; index < files.length; index++) {
    try {
      await upload(files[index]!, index)
    } catch {
      errors += 1
    }
  }
  return { attempted: files.length, errors }
}
