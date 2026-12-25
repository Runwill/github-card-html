export function tokenDetailUrl(collection: string, id: string, sourcePanel = 'panel_tokens') {
  return '/token_detail.html?' + new URLSearchParams({ collection, id, sourcePanel });
}
