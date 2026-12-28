// Starts the receipt reader with its word list stored as plain text (eng.txt), a kind of file every host will serve.
const get = self.fetch.bind(self);
self.fetch = async (url, options) => {
  if (!String(url).includes('eng.traineddata')) return get(url, options);
  const list = await get(new URL('eng.txt', self.location.href));
  if (!list.ok) return list;
  return new Response(Uint8Array.from(atob((await list.text()).trim()), c => c.charCodeAt(0)));
};
importScripts('worker.min.js');
