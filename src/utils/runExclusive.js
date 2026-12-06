export async function runExclusive(lock, setPending, action) {
  if (lock.current) return

  lock.current = true
  setPending(true)
  try {
    return await action()
  } finally {
    lock.current = false
    setPending(false)
  }
}
