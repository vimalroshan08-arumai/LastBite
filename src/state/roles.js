export function frontendRole(role) {
  if (role === 'ADMIN' || role === 'admin') return 'admin'
  if (role === 'SHOP_OWNER' || role === 'shop') return 'shop'
  return 'shopper'
}
