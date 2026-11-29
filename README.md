# Standoff Portfolio

Android app for manually tracking Standoff 2 skin inventory and portfolio value. Data is stored locally on the device using WebView localStorage. APK is built by GitHub Actions.


## Catalog quality checks

The offline catalog is checked in CI for a minimum record count, unique item IDs/codes,
required names and categories, and known placeholder labels. Generic placeholder sticker
entries are excluded from the user-facing catalog. Prices remain entirely user-entered.

## Price entry validation

Purchase prices and subsequent manual price updates must be explicitly entered; an empty
field is not silently interpreted as zero.
