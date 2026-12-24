# Douyin customer guide

Share the [English and Chinese PDF](olano-douyin-connection-kit.pdf) with the
account owner. Send their private authorization link separately. The first page
covers the hosted flow, and the last page is for the customer's app administrator.

The [HTML source](olano-douyin-connection-kit.html) also opens directly in a
browser and stacks the two languages on small screens. Keep both languages in
sync. Check the outcome messages in `src/http.ts` and the permission, reconnect
and expiry handling in `src/connections/` when changing the instructions.

## Rebuild the PDF

From the repository root, install the optional print tools locally under
`docs/kit`. The renderer uses installed Google Chrome by default. To use another
Chromium executable, set `CHROMIUM_PATH` to its path.

```sh
npm install --prefix docs/kit --no-save --package-lock=false --ignore-scripts \
  playwright@1.66.1 @fontsource/inter@5.3.2 @fontsource/noto-sans-sc@5.3.2
node docs/kit/render.mjs
```

The build runs offline using local fonts. It checks section links, page numbering,
footer clearance and horizontal overflow on two screen sizes. Review the
rendered pages, confirm that the Chinese text is selectable and test the links.
Commit the edited HTML and regenerated PDF together. The guide is linked from
the package README and kept out of the npm tarball.

## References

- [Hosted authorization flow](../customer-oauth.md)
- [Application setup](../douyin-app-setup.md)
- [Douyin website authorization](https://developer.open-douyin.com/docs/resource/zh-CN/dop/develop/sdk/web-app/web/permission)
- [Douyin login and revocation](https://developer.open-douyin.com/docs/resource/zh-CN/dop/develop/sdk/mobile-app/permission/overall-permission)
