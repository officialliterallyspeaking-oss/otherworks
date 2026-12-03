/* Private settings for the A New Spark admin tool.
 *
 * passwordSha256 is the SHA-256 hash of the password. The default password is
 * written in README.md ("spark2026"). To change it, put the SHA-256 hash of your
 * new password here, e.g. run this in a terminal and copy the output:
 *     printf '%s' 'YourNewPassword' | sha256sum
 *
 * This is a light lock that keeps curious guests out of the sorting screen. It is
 * not real security: the page is a normal web page, and nothing secret is stored
 * in it (the photos themselves are public on the gallery).
 */
window.ANS_ADMIN_CONFIG = {
  passwordSha256: "99f23d6b45c872f7d3237de6121da6e4225b9da34960d9327b4d2e743100110e",
  event: {
    name: "A New Spark",
    tagline: "Rekindle the love. Reignite the fire.",
    date: "2026-11-28",
    dateLabel: "28 November 2026",
    venue: "RCCG City of Grace Youth Church, Lokongoma, Lokoja"
  },
  modelPath: "vendor/model",
  referenceManifest: "references/manifest.json",
  defaults: { threshold: 60, detector: "ssd" },
  webMax: 2048,
  thumbMax: 640,
  detectMax: 1280,
  minFacePx: 36
};
