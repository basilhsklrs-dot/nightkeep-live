// Ιδιωτικό link λήψης APK: /<μυστικό>/frostbound-X.Y.Z.apk
// Το μυστικό είναι μέρος του κλειδιού στο KV και δεν υπάρχει στο repo.
export default {
  async fetch(req, env) {
    const key = decodeURIComponent(new URL(req.url).pathname.slice(1));
    if (!/^[A-Za-z0-9_-]{20,}\/frostbound-\d+\.\d+\.\d+\.apk$/.test(key)) return new Response('Not found', { status: 404 });
    const body = await env.APK.get(key, { type: 'stream' });
    if (!body) return new Response('Not found', { status: 404 });
    return new Response(body, { headers: {
      'content-type': 'application/vnd.android.package-archive',
      'content-disposition': `attachment; filename="${key.split('/')[1]}"`,
      'cache-control': 'private, no-store',
      'x-robots-tag': 'noindex',
    } });
  },
};
