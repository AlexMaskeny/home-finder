/**
 * Hosts that Zillow serves listing media from. The widget's CSP allows
 * exactly these origins (lib/widget.ts), and lib/zillow/normalize.ts drops
 * image URLs from anywhere else, since the host would block them anyway.
 */
export const IMAGE_HOSTS = [
  "photos.zillowstatic.com", // listing photos
  "www.zillowstatic.com", // floor plan drawings
];

export const IMAGE_ORIGINS = IMAGE_HOSTS.map((host) => `https://${host}`);
