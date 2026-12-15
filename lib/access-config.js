// Cloudflare Access settings for the website editor (not secret).
// Zero Trust → Access → Applications → "ASOC Website Editor" → Overview shows the AUD tag.
// The Zero Trust team domain (Zero Trust → Settings → Team name). Sign-ins from any listed domain are accepted,
// so the team can be renamed without locking anyone out; drop the old one once the rename is done.
export const ACCESS_TEAM_DOMAINS = ['anuasoc.cloudflareaccess.com', 'twilight-wind-1c04.cloudflareaccess.com'];
export const ACCESS_AUD = '06ea65a24fd830b65602a3a647f87f8c732c6c5c92877dfcfbf5d2632338802c';
export const REPO = 'devkapa/anuasoc-site';
