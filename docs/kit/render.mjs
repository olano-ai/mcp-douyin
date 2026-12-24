// Optional documentation build. See README.md in this directory.
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import process from 'node:process';
import { URL, fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

const resolve = createRequire(import.meta.url).resolve;
const name = 'olano-douyin-connection-kit';
const source = new URL(name + '.html', import.meta.url);
const output = new URL(name + '.pdf', import.meta.url);
const browser = await chromium.launch(
  process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : { channel: 'chrome' },
);
try {
  const page = await browser.newPage({ offline: true });
  await page.emulateMedia({ media: 'print' });
  await page.goto(source.href);
  // The HTML works with system fonts. Pin the print faces without fetching fonts at render time.
  for (const spec of ['inter/latin', 'noto-sans-sc/chinese-simplified']) {
    for (const weight of [400, 600, 700]) {
      const path = resolve('@fontsource/' + spec + '-' + weight + '.css');
      const css = await readFile(path, 'utf8');
      const data = await readFile(
        new URL(css.match(/url\(([^)]+\.woff2)\)/)[1], pathToFileURL(path)),
      );
      await page.addStyleTag({
        content: css.replace(
          /src: [^;]+;/,
          'src: url(data:font/woff2;base64,' + data.toString('base64') + ') format("woff2");',
        ),
      });
    }
  }
  const report = await page.evaluate(async () => {
    const doc = globalThis.document;
    await doc.fonts.ready;
    const errors = [];
    for (const link of doc.querySelectorAll('a[href^="#"]')) {
      if (!doc.getElementById(link.hash.slice(1))) errors.push('Broken link ' + link.hash);
    }
    const pages = [...doc.querySelectorAll('section')];
    const gaps = pages.map((section, i) => {
      const footer = section.querySelector('footer');
      const space =
        ((footer.getBoundingClientRect().top -
          section.querySelector('main').lastElementChild.getBoundingClientRect().bottom) *
          25.4) /
        96;
      if (space < 3 || section.scrollWidth > section.clientWidth)
        errors.push('Overflow on page ' + (i + 1));
      if (
        footer.querySelector('strong').textContent.trim() !==
        [i + 1, pages.length].map((n) => String(n).padStart(2, '0')).join(' / ')
      )
        errors.push('Incorrect footer on page ' + (i + 1));
      return space.toFixed(1);
    });
    for (const font of doc.fonts) {
      if (font.status === 'error') errors.push('Could not load ' + font.family);
    }
    return { gaps, errors };
  });
  process.stdout.write('Clearance above footers (mm) ' + report.gaps.join(', ') + '\n');
  if (report.errors.length) throw new Error(report.errors.join('\n'));
  const pdf = await page.pdf({
    printBackground: true,
    preferCSSPageSize: true,
    tagged: true,
    outline: true,
  });
  await page.emulateMedia({ media: 'screen' });
  for (const width of [375, 768]) {
    await page.setViewportSize({ width, height: 900 });
    if (
      await page.evaluate(
        () => globalThis.document.documentElement.scrollWidth > globalThis.innerWidth,
      )
    )
      throw new Error('Horizontal overflow at ' + width + 'px');
  }
  await writeFile(output, pdf);
  process.stdout.write('Wrote ' + fileURLToPath(output) + '\n');
} finally {
  await browser.close();
}
