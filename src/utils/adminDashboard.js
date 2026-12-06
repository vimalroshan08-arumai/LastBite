export function adminDashboardState({ loading, error, data }) {
  if (loading) return 'loading'
  if (error) return 'error'
  if (!data) return 'empty'
  return 'ready'
}

export function adminAnalyticsParams(filters) {
  return {
    from: filters.from,
    to: filters.to,
    shop: filters.shop.trim(),
    listing: filters.listing.trim(),
    status: filters.status,
  }
}
