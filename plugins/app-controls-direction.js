// The app lays itself out right to left when the person picks Arabic inside Lango.
// Android would otherwise also mirror everything on its own when the phone language is Arabic,
// flipping the layout twice. This keeps the phone setting out of it, so the in-app choice decides.
const { withAndroidManifest } = require('expo/config-plugins');

module.exports = function appControlsDirection(config) {
  return withAndroidManifest(config, (c) => {
    const app = c.modResults.manifest.application?.[0];
    if (app) app.$['android:supportsRtl'] = 'false';
    return c;
  });
};
