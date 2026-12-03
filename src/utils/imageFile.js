const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/avif'])

export function validateImageFile(file) {
  if (!IMAGE_TYPES.has(file.type)) return 'Choose a JPG, PNG, WebP, or AVIF image.'
  if (file.size < 1 || file.size > 5_242_880) return 'Images must be between 1 byte and 5 MB.'
  return ''
}
