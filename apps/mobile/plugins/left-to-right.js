const { AndroidConfig, withAndroidManifest } = require("expo/config-plugins");

/**
 * ReeF is written in English only. On a phone set to Arabic, Hebrew, Persian or
 * Urdu, Android would still mirror every row, and with it the order of the
 * digits in a balance: $1,250.00 would read 00.052,1$. (An iPhone mirrors only
 * an app that is translated into one of those languages.)
 */
module.exports = (config) =>
  withAndroidManifest(config, (c) => {
    AndroidConfig.Manifest.getMainApplicationOrThrow(c.modResults).$["android:supportsRtl"] = "false";
    return c;
  });
