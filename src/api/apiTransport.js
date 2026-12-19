export class ApiError extends Error {
  constructor(message, status, errors) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.errors = errors
  }
}

export async function fetchApi(url, options, timeoutMs = 60000) {
  const controller = new AbortController()
  const callerSignal = options.signal
  const abortFromCaller = () => controller.abort()
  if (callerSignal?.aborted) abortFromCaller()
  else callerSignal?.addEventListener('abort', abortFromCaller, { once: true })
  const timeout = setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await fetch(url, { ...options, signal: controller.signal })
  } catch (error) {
    if (callerSignal?.aborted) throw error
    const message = controller.signal.aborted
      ? 'The LastBite API did not respond in time. Please try again.'
      : 'Unable to reach the LastBite API. Check your connection and try again.'
    throw new ApiError(message, 0)
  } finally {
    clearTimeout(timeout)
    callerSignal?.removeEventListener('abort', abortFromCaller)
  }
}
