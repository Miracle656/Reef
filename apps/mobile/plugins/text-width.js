const { AndroidConfig, withAndroidStyles } = require("expo/config-plugins");

/**
 * Android 15 and later measure a line of text by the ink of its letters, not by
 * how far each moves the pen, and React Native (0.81) still measures the other
 * way. ReeF's heavy type is set tight, so the two disagree by a pixel, and the
 * last word of a button wraps to a line nobody sees ("Send 25.00" for "Send
 * 25.00 USDC"). This keeps Android's older way for the whole app.
 */
module.exports = (config) =>
  withAndroidStyles(config, (c) => {
    const styles = c.modResults;
    styles.resources.$ = { ...styles.resources.$, "xmlns:tools": "http://schemas.android.com/tools" };
    styles.resources.style = (styles.resources.style ?? []).filter((s) => s.$.name !== "ReefTextView");
    styles.resources.style.push({
      $: { name: "ReefTextView", parent: "android:Widget.Material.TextView" },
      item: [{ $: { name: "android:useBoundsForWidth", "tools:targetApi": "35" }, _: "false" }],
    });
    c.modResults = AndroidConfig.Styles.assignStylesValue(styles, { add: true, parent: AndroidConfig.Styles.getAppThemeGroup(), name: "android:textViewStyle", value: "@style/ReefTextView" });
    return c;
  });
