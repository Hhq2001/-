# VOC Fingerprint WeChat Mini Program Wrapper

This is a minimal WeChat Mini Program wrapper for the hosted VOC recognition web app.

## Setup

1. Upload the web app folder to an HTTPS domain.
2. Configure that domain as a Mini Program business domain in the WeChat Mini Program admin console.
3. Replace the URL in `pages/index/index.js`.
4. Replace the AppID in `project.config.json`.
5. Open this folder with WeChat Developer Tools.
6. Preview and submit for review.

The current web app remains the recognition engine. This wrapper only opens it inside the Mini Program `web-view` component.
