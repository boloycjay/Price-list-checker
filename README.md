# Grocery Price Checker

Tablet-friendly grocery price list with product management, stock alerts, CSV import/export, and a shopping list with a running total.

## Use

Open `index.html` in a browser or visit the GitHub Pages site:

https://boloycjay.github.io/Price-list-checker/

No sample products are preloaded. Add your store's products and prices to get started. Product and shopping-list data are saved in the current browser on the current device and are not synchronized between devices.

## Deploy

The GitHub Actions workflow publishes the app files to GitHub Pages whenever changes are pushed to `main`.

## Android APK

The app can be installed on an Android tablet running Android 8.0 or later as a standalone APK. A debug APK is built by the **Build Android APK** GitHub Actions workflow on pushes that change app or Android files, or when the workflow is run manually. Download `price-checker-android-debug` from the completed workflow run's **Artifacts** section, transfer the APK to the tablet, and install it. Android may ask you to allow installs from the app used to open the APK.

The APK contains the app's web files and works offline. Its product and shopping-list data are stored on that tablet and are separate from browser or other-device data.
